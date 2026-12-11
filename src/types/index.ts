export type TaskCategory = 'Personal' | 'College' | 'Work' | 'Projects' | 'Learning' | 'Others';
export type TaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent';
export type TaskStatus = 'pending' | 'completed';

export type RecurrenceType = 'none' | 'daily' | 'weekly' | 'custom';
export type ReminderStatus = 'pending' | 'triggered' | 'snoozed' | 'completed';

export type MemoryCategory =
  | 'Personal preferences'
  | 'Important notes'
  | 'Learning goals'
  | 'Project information'
  | 'Frequently used information';

export type AppSection =
  | 'dashboard'
  | 'chat'
  | 'voice'
  | 'tasks'
  | 'reminders'
  | 'memory'
  | 'settings';

export type AIProviderPreference = 'auto' | 'groq' | 'gemini';

export interface AIProviderStatus {
  geminiConfigured: boolean;
  groqConfigured: boolean;
  geminiInCooldown: boolean;
  defaultGeminiModel?: string;
  supportedGeminiModels?: string[];
  defaultGroqModel?: string;
  supportedGroqModels?: string[];
}

export interface UserPreferences {
  assistantName: string;
  aiProvider: AIProviderPreference;
  geminiModel?: string;
  groqModel?: string;
  voiceName: string;
  speechSpeed: number;
  responseStyle: 'concise' | 'balanced' | 'detailed';
  customSystemPrompt: string;
  themeMode: 'dark' | 'light';
  accentColor: 'blue' | 'purple';
  timezone: string;
  notifications: {
    inApp: boolean;
    browser: boolean;
    email: boolean;
  };
  memoryEnabled: boolean;
}

export interface UserProfile {
  _id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  avatarUrl?: string;
  preferences: UserPreferences;
  createdAt: string;
  updatedAt: string;
}

export interface TaskItem {
  _id: string;
  userId: string;
  title: string;
  description: string;
  category: TaskCategory;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReminderItem {
  _id: string;
  userId: string;
  title: string;
  notes: string;
  remindAt: string;
  timezone: string;
  recurrence: RecurrenceType;
  customIntervalDays?: number;
  status: ReminderStatus;
  snoozedUntil: string | null;
  lastTriggeredAt: string | null;
  notifyChannels: {
    inApp: boolean;
    browser: boolean;
    email: boolean;
  };
  createdAt: string;
  updatedAt: string;
}

export interface ConversationItem {
  _id: string;
  userId: string;
  title: string;
  channel: 'chat' | 'voice';
  lastMessagePreview: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ToolActionLog {
  toolName: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  status: 'executed' | 'requires_confirmation' | 'cancelled' | 'error';
}

export interface MessageItem {
  _id: string;
  conversationId: string;
  userId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  source: 'text' | 'voice-standard' | 'voice-live';
  providerUsed?: 'groq' | 'gemini';
  modelUsed?: string;
  toolActions?: ToolActionLog[];
  createdAt: string;
}

export interface MemoryItem {
  _id: string;
  userId: string;
  title: string;
  content: string;
  category: MemoryCategory;
  tags: string[];
  isSensitive: boolean;
  userConfirmed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  _id: string;
  userId: string;
  reminderId?: string | null;
  title: string;
  message: string;
  type: 'reminder' | 'task' | 'system';
  read: boolean;
  deliveredEmail: boolean;
  createdAt: string;
}

export interface VoicePreset {
  id: string;
  display_name: string;
  gender: string;
  description: string;
}

export interface EmailNotificationStatus {
  configured: boolean;
  message: string;
}
