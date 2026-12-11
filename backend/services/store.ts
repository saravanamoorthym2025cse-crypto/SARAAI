import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { isMongoConnected } from '../config/db.ts';
import { ConversationModel, type IConversation } from '../models/Conversation.ts';
import { MemoryModel, type IMemory, type MemoryCategory } from '../models/Memory.ts';
import { MessageModel, type IMessage, type ToolActionLog } from '../models/Message.ts';
import { NotificationModel, type INotification } from '../models/Notification.ts';
import {
  ReminderModel,
  type IReminder,
  type RecurrenceType,
  type ReminderStatus,
} from '../models/Reminder.ts';
import {
  TaskModel,
  type ITask,
  type TaskCategory,
  type TaskPriority,
  type TaskStatus,
} from '../models/Task.ts';
import { UserModel, type IUser, type UserPreferences } from '../models/User.ts';

interface LocalStoreData {
  users: IUser[];
  tasks: ITask[];
  reminders: IReminder[];
  conversations: IConversation[];
  messages: IMessage[];
  memories: IMemory[];
  notifications: INotification[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'sara-store.json');

const DEFAULT_PREFERENCES: UserPreferences = {
  assistantName: 'SARA',
  aiProvider: 'auto',
  geminiModel: 'gemini-2.5-flash',
  groqModel: 'llama-3.3-70b-versatile',
  voiceName: 'Zephyr',
  speechSpeed: 1.0,
  responseStyle: 'balanced',
  customSystemPrompt: '',
  themeMode: 'dark',
  accentColor: 'blue',
  timezone: 'UTC',
  notifications: {
    inApp: true,
    browser: true,
    email: false,
  },
  memoryEnabled: true,
};

function newId(): string {
  return crypto.randomBytes(12).toString('hex');
}

function loadLocalStore(): LocalStoreData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    const empty: LocalStoreData = {
      users: [],
      tasks: [],
      reminders: [],
      conversations: [],
      messages: [],
      memories: [],
      notifications: [],
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(empty, null, 2), 'utf-8');
    return empty;
  }
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<LocalStoreData>;
    return {
      users: parsed.users ?? [],
      tasks: parsed.tasks ?? [],
      reminders: parsed.reminders ?? [],
      conversations: parsed.conversations ?? [],
      messages: parsed.messages ?? [],
      memories: parsed.memories ?? [],
      notifications: parsed.notifications ?? [],
    };
  } catch {
    return {
      users: [],
      tasks: [],
      reminders: [],
      conversations: [],
      messages: [],
      memories: [],
      notifications: [],
    };
  }
}

let cache: LocalStoreData | null = null;

function getStore(): LocalStoreData {
  if (!cache) {
    cache = loadLocalStore();
  }
  return cache;
}

function persistStore(): void {
  if (!cache) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(cache, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DATA_FILE);
}

function normalizeDoc<T>(doc: unknown): T {
  const obj = typeof (doc as { toObject?: () => unknown })?.toObject === 'function'
    ? (doc as { toObject: () => Record<string, unknown> }).toObject()
    : (doc as Record<string, unknown>);
  const result: Record<string, unknown> = { ...obj };
  if (result._id !== undefined) result._id = String(result._id);
  if (result.userId !== undefined) result.userId = String(result.userId);
  if (result.conversationId !== undefined) result.conversationId = String(result.conversationId);
  if (result.reminderId !== undefined && result.reminderId !== null) {
    result.reminderId = String(result.reminderId);
  }
  return result as unknown as T;
}

export const db = {
  // ---------------- USERS ----------------
  async findUserByEmail(email: string): Promise<IUser | null> {
    const normalized = email.toLowerCase().trim();
    if (isMongoConnected()) {
      const doc = await UserModel.findOne({ email: normalized });
      return doc ? normalizeDoc<IUser>(doc) : null;
    }
    const store = getStore();
    return store.users.find((u) => u.email === normalized) ?? null;
  },

  async findUserById(id: string): Promise<IUser | null> {
    if (isMongoConnected()) {
      const doc = await UserModel.findById(id);
      return doc ? normalizeDoc<IUser>(doc) : null;
    }
    const store = getStore();
    return store.users.find((u) => u._id === id) ?? null;
  },

  async createUser(input: {
    name: string;
    email: string;
    passwordHash: string;
    timezone?: string;
  }): Promise<IUser> {
    const prefs: UserPreferences = {
      ...DEFAULT_PREFERENCES,
      notifications: { ...DEFAULT_PREFERENCES.notifications },
      timezone: input.timezone || 'UTC',
    };
    if (isMongoConnected()) {
      const doc = await UserModel.create({
        name: input.name.trim(),
        email: input.email.toLowerCase().trim(),
        passwordHash: input.passwordHash,
        role: 'user',
        preferences: prefs,
      });
      return normalizeDoc<IUser>(doc);
    }
    const store = getStore();
    const now = new Date();
    const user: IUser = {
      _id: newId(),
      name: input.name.trim(),
      email: input.email.toLowerCase().trim(),
      passwordHash: input.passwordHash,
      role: 'user',
      avatarUrl: '',
      preferences: prefs,
      createdAt: now,
      updatedAt: now,
    };
    store.users.push(user);
    persistStore();
    return user;
  },

  async updateUser(
    id: string,
    updates: Partial<{
      name: string;
      avatarUrl: string;
      passwordHash: string;
      preferences: Partial<UserPreferences>;
    }>
  ): Promise<IUser | null> {
    if (isMongoConnected()) {
      const existing = await UserModel.findById(id);
      if (!existing) return null;
      if (updates.name !== undefined) existing.name = updates.name;
      if (updates.avatarUrl !== undefined) existing.avatarUrl = updates.avatarUrl;
      if (updates.passwordHash !== undefined) existing.passwordHash = updates.passwordHash;
      if (updates.preferences) {
        existing.preferences = {
          ...existing.preferences,
          ...updates.preferences,
          notifications: {
            ...existing.preferences.notifications,
            ...(updates.preferences.notifications || {}),
          },
        };
      }
      await existing.save();
      return normalizeDoc<IUser>(existing);
    }

    const store = getStore();
    const user = store.users.find((u) => u._id === id);
    if (!user) return null;
    if (updates.name !== undefined) user.name = updates.name;
    if (updates.avatarUrl !== undefined) user.avatarUrl = updates.avatarUrl;
    if (updates.passwordHash !== undefined) user.passwordHash = updates.passwordHash;
    if (updates.preferences) {
      user.preferences = {
        ...user.preferences,
        ...updates.preferences,
        notifications: {
          ...user.preferences.notifications,
          ...(updates.preferences.notifications || {}),
        },
      };
    }
    user.updatedAt = new Date();
    persistStore();
    return user;
  },

  // ---------------- TASKS ----------------
  async listTasks(
    userId: string,
    filters?: { status?: TaskStatus; category?: TaskCategory; search?: string }
  ): Promise<ITask[]> {
    if (isMongoConnected()) {
      const query: Record<string, unknown> = { userId };
      if (filters?.status) query.status = filters.status;
      if (filters?.category) query.category = filters.category;
      const docs = await TaskModel.find(query).sort({ dueDate: 1, createdAt: -1 });
      let items = docs.map((d) => normalizeDoc<ITask>(d));
      if (filters?.search) {
        const q = filters.search.toLowerCase();
        items = items.filter(
          (t) => t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q)
        );
      }
      return items;
    }

    const store = getStore();
    let items = store.tasks.filter((t) => t.userId === userId);
    if (filters?.status) items = items.filter((t) => t.status === filters.status);
    if (filters?.category) items = items.filter((t) => t.category === filters.category);
    if (filters?.search) {
      const q = filters.search.toLowerCase();
      items = items.filter(
        (t) => t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q)
      );
    }
    return items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  async findTaskById(userId: string, id: string): Promise<ITask | null> {
    if (isMongoConnected()) {
      const doc = await TaskModel.findOne({ _id: id, userId });
      return doc ? normalizeDoc<ITask>(doc) : null;
    }
    const store = getStore();
    return store.tasks.find((t) => t._id === id && t.userId === userId) ?? null;
  },

  async createTask(input: {
    userId: string;
    title: string;
    description?: string;
    category?: TaskCategory;
    priority?: TaskPriority;
    dueDate?: Date | null;
  }): Promise<ITask> {
    if (isMongoConnected()) {
      const doc = await TaskModel.create({
        userId: input.userId,
        title: input.title.trim(),
        description: input.description?.trim() ?? '',
        category: input.category ?? 'Personal',
        priority: input.priority ?? 'Medium',
        status: 'pending',
        dueDate: input.dueDate ?? null,
        completedAt: null,
      });
      return normalizeDoc<ITask>(doc);
    }

    const store = getStore();
    const now = new Date();
    const task: ITask = {
      _id: newId(),
      userId: input.userId,
      title: input.title.trim(),
      description: input.description?.trim() ?? '',
      category: input.category ?? 'Personal',
      priority: input.priority ?? 'Medium',
      status: 'pending',
      dueDate: input.dueDate ?? null,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    store.tasks.push(task);
    persistStore();
    return task;
  },

  async updateTask(
    userId: string,
    id: string,
    updates: Partial<{
      title: string;
      description: string;
      category: TaskCategory;
      priority: TaskPriority;
      status: TaskStatus;
      dueDate: Date | null;
    }>
  ): Promise<ITask | null> {
    if (isMongoConnected()) {
      const doc = await TaskModel.findOne({ _id: id, userId });
      if (!doc) return null;
      if (updates.title !== undefined) doc.title = updates.title.trim();
      if (updates.description !== undefined) doc.description = updates.description.trim();
      if (updates.category !== undefined) doc.category = updates.category;
      if (updates.priority !== undefined) doc.priority = updates.priority;
      if (updates.dueDate !== undefined) doc.dueDate = updates.dueDate;
      if (updates.status !== undefined) {
        doc.status = updates.status;
        doc.completedAt = updates.status === 'completed' ? new Date() : null;
      }
      await doc.save();
      return normalizeDoc<ITask>(doc);
    }

    const store = getStore();
    const task = store.tasks.find((t) => t._id === id && t.userId === userId);
    if (!task) return null;
    if (updates.title !== undefined) task.title = updates.title.trim();
    if (updates.description !== undefined) task.description = updates.description.trim();
    if (updates.category !== undefined) task.category = updates.category;
    if (updates.priority !== undefined) task.priority = updates.priority;
    if (updates.dueDate !== undefined) task.dueDate = updates.dueDate;
    if (updates.status !== undefined) {
      task.status = updates.status;
      task.completedAt = updates.status === 'completed' ? new Date() : null;
    }
    task.updatedAt = new Date();
    persistStore();
    return task;
  },

  async deleteTask(userId: string, id: string): Promise<boolean> {
    if (isMongoConnected()) {
      const res = await TaskModel.deleteOne({ _id: id, userId });
      return res.deletedCount > 0;
    }
    const store = getStore();
    const idx = store.tasks.findIndex((t) => t._id === id && t.userId === userId);
    if (idx === -1) return false;
    store.tasks.splice(idx, 1);
    persistStore();
    return true;
  },

  // ---------------- REMINDERS ----------------
  async listReminders(userId: string, status?: ReminderStatus): Promise<IReminder[]> {
    if (isMongoConnected()) {
      const query: Record<string, unknown> = { userId };
      if (status) query.status = status;
      const docs = await ReminderModel.find(query).sort({ remindAt: 1 });
      return docs.map((d) => normalizeDoc<IReminder>(d));
    }
    const store = getStore();
    let items = store.reminders.filter((r) => r.userId === userId);
    if (status) items = items.filter((r) => r.status === status);
    return items.sort((a, b) => new Date(a.remindAt).getTime() - new Date(b.remindAt).getTime());
  },

  async listDueReminders(now: Date): Promise<IReminder[]> {
    if (isMongoConnected()) {
      const docs = await ReminderModel.find({
        $or: [
          { status: 'pending', remindAt: { $lte: now } },
          { status: 'snoozed', snoozedUntil: { $lte: now } },
        ],
      });
      return docs.map((d) => normalizeDoc<IReminder>(d));
    }
    const store = getStore();
    const nowMs = now.getTime();
    return store.reminders.filter((r) => {
      if (r.status === 'pending' && new Date(r.remindAt).getTime() <= nowMs) return true;
      if (r.status === 'snoozed' && r.snoozedUntil && new Date(r.snoozedUntil).getTime() <= nowMs) {
        return true;
      }
      return false;
    });
  },

  async findReminderById(userId: string, id: string): Promise<IReminder | null> {
    if (isMongoConnected()) {
      const doc = await ReminderModel.findOne({ _id: id, userId });
      return doc ? normalizeDoc<IReminder>(doc) : null;
    }
    const store = getStore();
    return store.reminders.find((r) => r._id === id && r.userId === userId) ?? null;
  },

  async createReminder(input: {
    userId: string;
    title: string;
    notes?: string;
    remindAt: Date;
    timezone?: string;
    recurrence?: RecurrenceType;
    customIntervalDays?: number;
    notifyChannels?: { inApp: boolean; browser: boolean; email: boolean };
  }): Promise<IReminder> {
    if (isMongoConnected()) {
      const doc = await ReminderModel.create({
        userId: input.userId,
        title: input.title.trim(),
        notes: input.notes?.trim() ?? '',
        remindAt: input.remindAt,
        timezone: input.timezone ?? 'UTC',
        recurrence: input.recurrence ?? 'none',
        customIntervalDays: input.customIntervalDays,
        status: 'pending',
        snoozedUntil: null,
        lastTriggeredAt: null,
        notifyChannels: input.notifyChannels ?? { inApp: true, browser: true, email: false },
      });
      return normalizeDoc<IReminder>(doc);
    }

    const store = getStore();
    const now = new Date();
    const reminder: IReminder = {
      _id: newId(),
      userId: input.userId,
      title: input.title.trim(),
      notes: input.notes?.trim() ?? '',
      remindAt: input.remindAt,
      timezone: input.timezone ?? 'UTC',
      recurrence: input.recurrence ?? 'none',
      customIntervalDays: input.customIntervalDays,
      status: 'pending',
      snoozedUntil: null,
      lastTriggeredAt: null,
      notifyChannels: input.notifyChannels ?? { inApp: true, browser: true, email: false },
      createdAt: now,
      updatedAt: now,
    };
    store.reminders.push(reminder);
    persistStore();
    return reminder;
  },

  async updateReminder(
    userId: string,
    id: string,
    updates: Partial<{
      title: string;
      notes: string;
      remindAt: Date;
      timezone: string;
      recurrence: RecurrenceType;
      customIntervalDays: number;
      status: ReminderStatus;
      snoozedUntil: Date | null;
      lastTriggeredAt: Date | null;
      notifyChannels: { inApp: boolean; browser: boolean; email: boolean };
    }>
  ): Promise<IReminder | null> {
    if (isMongoConnected()) {
      const doc = await ReminderModel.findOne({ _id: id, userId });
      if (!doc) return null;
      Object.assign(doc, updates);
      await doc.save();
      return normalizeDoc<IReminder>(doc);
    }

    const store = getStore();
    const reminder = store.reminders.find((r) => r._id === id && r.userId === userId);
    if (!reminder) return null;
    Object.assign(reminder, updates);
    reminder.updatedAt = new Date();
    persistStore();
    return reminder;
  },

  async deleteReminder(userId: string, id: string): Promise<boolean> {
    if (isMongoConnected()) {
      const res = await ReminderModel.deleteOne({ _id: id, userId });
      return res.deletedCount > 0;
    }
    const store = getStore();
    const idx = store.reminders.findIndex((r) => r._id === id && r.userId === userId);
    if (idx === -1) return false;
    store.reminders.splice(idx, 1);
    persistStore();
    return true;
  },

  // ---------------- CONVERSATIONS & MESSAGES ----------------
  async listConversations(userId: string, search?: string): Promise<IConversation[]> {
    if (isMongoConnected()) {
      const docs = await ConversationModel.find({ userId }).sort({ updatedAt: -1 });
      let items = docs.map((d) => normalizeDoc<IConversation>(d));
      if (search) {
        const q = search.toLowerCase();
        items = items.filter(
          (c) => c.title.toLowerCase().includes(q) || c.lastMessagePreview.toLowerCase().includes(q)
        );
      }
      return items;
    }

    const store = getStore();
    let items = store.conversations.filter((c) => c.userId === userId);
    if (search) {
      const q = search.toLowerCase();
      items = items.filter(
        (c) => c.title.toLowerCase().includes(q) || c.lastMessagePreview.toLowerCase().includes(q)
      );
    }
    return items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  },

  async findConversationById(userId: string, id: string): Promise<IConversation | null> {
    if (isMongoConnected()) {
      const doc = await ConversationModel.findOne({ _id: id, userId });
      return doc ? normalizeDoc<IConversation>(doc) : null;
    }
    const store = getStore();
    return store.conversations.find((c) => c._id === id && c.userId === userId) ?? null;
  },

  async createConversation(input: {
    userId: string;
    title: string;
    channel?: 'chat' | 'voice';
  }): Promise<IConversation> {
    if (isMongoConnected()) {
      const doc = await ConversationModel.create({
        userId: input.userId,
        title: input.title.trim().slice(0, 160),
        channel: input.channel ?? 'chat',
        lastMessagePreview: '',
        messageCount: 0,
      });
      return normalizeDoc<IConversation>(doc);
    }

    const store = getStore();
    const now = new Date();
    const conv: IConversation = {
      _id: newId(),
      userId: input.userId,
      title: input.title.trim().slice(0, 160),
      channel: input.channel ?? 'chat',
      lastMessagePreview: '',
      messageCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    store.conversations.push(conv);
    persistStore();
    return conv;
  },

  async deleteConversation(userId: string, id: string): Promise<boolean> {
    if (isMongoConnected()) {
      const res = await ConversationModel.deleteOne({ _id: id, userId });
      if (res.deletedCount > 0) {
        await MessageModel.deleteMany({ conversationId: id, userId });
        return true;
      }
      return false;
    }

    const store = getStore();
    const idx = store.conversations.findIndex((c) => c._id === id && c.userId === userId);
    if (idx === -1) return false;
    store.conversations.splice(idx, 1);
    store.messages = store.messages.filter((m) => !(m.conversationId === id && m.userId === userId));
    persistStore();
    return true;
  },

  async listMessages(userId: string, conversationId: string): Promise<IMessage[]> {
    if (isMongoConnected()) {
      const docs = await MessageModel.find({ userId, conversationId }).sort({ createdAt: 1 });
      return docs.map((d) => normalizeDoc<IMessage>(d));
    }
    const store = getStore();
    return store.messages
      .filter((m) => m.userId === userId && m.conversationId === conversationId)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  },

  async addMessage(input: {
    userId: string;
    conversationId: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    source?: 'text' | 'voice-standard' | 'voice-live';
    providerUsed?: 'groq' | 'gemini';
    modelUsed?: string;
    toolActions?: ToolActionLog[];
  }): Promise<IMessage> {
    if (isMongoConnected()) {
      const doc = await MessageModel.create({
        userId: input.userId,
        conversationId: input.conversationId,
        role: input.role,
        content: input.content,
        source: input.source ?? 'text',
        providerUsed: input.providerUsed,
        modelUsed: input.modelUsed,
        toolActions: input.toolActions ?? [],
      });
      await ConversationModel.updateOne(
        { _id: input.conversationId, userId: input.userId },
        {
          $set: { lastMessagePreview: input.content.slice(0, 140), updatedAt: new Date() },
          $inc: { messageCount: 1 },
        }
      );
      return normalizeDoc<IMessage>(doc);
    }

    const store = getStore();
    const now = new Date();
    const msg: IMessage = {
      _id: newId(),
      userId: input.userId,
      conversationId: input.conversationId,
      role: input.role,
      content: input.content,
      source: input.source ?? 'text',
      providerUsed: input.providerUsed,
      modelUsed: input.modelUsed,
      toolActions: input.toolActions ?? [],
      createdAt: now,
      updatedAt: now,
    };
    store.messages.push(msg);
    const conv = store.conversations.find((c) => c._id === input.conversationId && c.userId === input.userId);
    if (conv) {
      conv.lastMessagePreview = input.content.slice(0, 140);
      conv.messageCount += 1;
      conv.updatedAt = now;
    }
    persistStore();
    return msg;
  },

  // ---------------- MEMORIES ----------------
  async listMemories(
    userId: string,
    filters?: { category?: MemoryCategory; search?: string }
  ): Promise<IMemory[]> {
    if (isMongoConnected()) {
      const query: Record<string, unknown> = { userId };
      if (filters?.category) query.category = filters.category;
      const docs = await MemoryModel.find(query).sort({ updatedAt: -1 });
      let items = docs.map((d) => normalizeDoc<IMemory>(d));
      if (filters?.search) {
        const q = filters.search.toLowerCase();
        items = items.filter(
          (m) =>
            m.title.toLowerCase().includes(q) ||
            m.content.toLowerCase().includes(q) ||
            m.tags.some((tag) => tag.toLowerCase().includes(q))
        );
      }
      return items;
    }

    const store = getStore();
    let items = store.memories.filter((m) => m.userId === userId);
    if (filters?.category) items = items.filter((m) => m.category === filters.category);
    if (filters?.search) {
      const q = filters.search.toLowerCase();
      items = items.filter(
        (m) =>
          m.title.toLowerCase().includes(q) ||
          m.content.toLowerCase().includes(q) ||
          m.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    }
    return items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  },

  async createMemory(input: {
    userId: string;
    title: string;
    content: string;
    category?: MemoryCategory;
    tags?: string[];
    isSensitive?: boolean;
    userConfirmed?: boolean;
  }): Promise<IMemory> {
    if (isMongoConnected()) {
      const doc = await MemoryModel.create({
        userId: input.userId,
        title: input.title.trim(),
        content: input.content.trim(),
        category: input.category ?? 'Important notes',
        tags: input.tags ?? [],
        isSensitive: Boolean(input.isSensitive),
        userConfirmed: input.userConfirmed ?? true,
      });
      return normalizeDoc<IMemory>(doc);
    }

    const store = getStore();
    const now = new Date();
    const mem: IMemory = {
      _id: newId(),
      userId: input.userId,
      title: input.title.trim(),
      content: input.content.trim(),
      category: input.category ?? 'Important notes',
      tags: input.tags ?? [],
      isSensitive: Boolean(input.isSensitive),
      userConfirmed: input.userConfirmed ?? true,
      createdAt: now,
      updatedAt: now,
    };
    store.memories.push(mem);
    persistStore();
    return mem;
  },

  async updateMemory(
    userId: string,
    id: string,
    updates: Partial<{
      title: string;
      content: string;
      category: MemoryCategory;
      tags: string[];
    }>
  ): Promise<IMemory | null> {
    if (isMongoConnected()) {
      const doc = await MemoryModel.findOne({ _id: id, userId });
      if (!doc) return null;
      if (updates.title !== undefined) doc.title = updates.title.trim();
      if (updates.content !== undefined) doc.content = updates.content.trim();
      if (updates.category !== undefined) doc.category = updates.category;
      if (updates.tags !== undefined) doc.tags = updates.tags;
      await doc.save();
      return normalizeDoc<IMemory>(doc);
    }

    const store = getStore();
    const mem = store.memories.find((m) => m._id === id && m.userId === userId);
    if (!mem) return null;
    if (updates.title !== undefined) mem.title = updates.title.trim();
    if (updates.content !== undefined) mem.content = updates.content.trim();
    if (updates.category !== undefined) mem.category = updates.category;
    if (updates.tags !== undefined) mem.tags = updates.tags;
    mem.updatedAt = new Date();
    persistStore();
    return mem;
  },

  async deleteMemory(userId: string, id: string): Promise<boolean> {
    if (isMongoConnected()) {
      const res = await MemoryModel.deleteOne({ _id: id, userId });
      return res.deletedCount > 0;
    }
    const store = getStore();
    const idx = store.memories.findIndex((m) => m._id === id && m.userId === userId);
    if (idx === -1) return false;
    store.memories.splice(idx, 1);
    persistStore();
    return true;
  },

  // ---------------- NOTIFICATIONS ----------------
  async listNotifications(userId: string, unreadOnly = false): Promise<INotification[]> {
    if (isMongoConnected()) {
      const query: Record<string, unknown> = { userId };
      if (unreadOnly) query.read = false;
      const docs = await NotificationModel.find(query).sort({ createdAt: -1 }).limit(40);
      return docs.map((d) => normalizeDoc<INotification>(d));
    }

    const store = getStore();
    let items = store.notifications.filter((n) => n.userId === userId);
    if (unreadOnly) items = items.filter((n) => !n.read);
    return items
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 40);
  },

  async createNotification(input: {
    userId: string;
    reminderId?: string | null;
    title: string;
    message: string;
    type?: 'reminder' | 'task' | 'system';
    deliveredEmail?: boolean;
  }): Promise<INotification> {
    if (isMongoConnected()) {
      const doc = await NotificationModel.create({
        userId: input.userId,
        reminderId: input.reminderId ?? null,
        title: input.title,
        message: input.message,
        type: input.type ?? 'reminder',
        read: false,
        deliveredEmail: Boolean(input.deliveredEmail),
      });
      return normalizeDoc<INotification>(doc);
    }

    const store = getStore();
    const now = new Date();
    const notif: INotification = {
      _id: newId(),
      userId: input.userId,
      reminderId: input.reminderId ?? null,
      title: input.title,
      message: input.message,
      type: input.type ?? 'reminder',
      read: false,
      deliveredEmail: Boolean(input.deliveredEmail),
      createdAt: now,
      updatedAt: now,
    };
    store.notifications.push(notif);
    persistStore();
    return notif;
  },

  async markNotificationRead(userId: string, id: string): Promise<INotification | null> {
    if (isMongoConnected()) {
      const doc = await NotificationModel.findOneAndUpdate(
        { _id: id, userId },
        { $set: { read: true } },
        { new: true }
      );
      return doc ? normalizeDoc<INotification>(doc) : null;
    }
    const store = getStore();
    const n = store.notifications.find((item) => item._id === id && item.userId === userId);
    if (!n) return null;
    n.read = true;
    n.updatedAt = new Date();
    persistStore();
    return n;
  },

  async markAllNotificationsRead(userId: string): Promise<void> {
    if (isMongoConnected()) {
      await NotificationModel.updateMany({ userId, read: false }, { $set: { read: true } });
      return;
    }
    const store = getStore();
    const now = new Date();
    for (const n of store.notifications) {
      if (n.userId === userId && !n.read) {
        n.read = true;
        n.updatedAt = now;
      }
    }
    persistStore();
  },
};
