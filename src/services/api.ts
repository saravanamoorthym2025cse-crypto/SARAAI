import type {
  AIProviderStatus,
  ConversationItem,
  EmailNotificationStatus,
  MemoryCategory,
  MemoryItem,
  MessageItem,
  NotificationItem,
  RecurrenceType,
  ReminderItem,
  ReminderStatus,
  TaskCategory,
  TaskItem,
  TaskPriority,
  TaskStatus,
  ToolActionLog,
  UserPreferences,
  UserProfile,
  VoicePreset,
} from '../types/index.ts';

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const errObj = (data && typeof data === 'object' ? data : {}) as {
      error?: string;
      details?: string[];
    };
    const details = Array.isArray(errObj.details) ? ` (${errObj.details.join(', ')})` : '';
    throw new Error((errObj.error || `Request failed with status ${res.status}`) + details);
  }
  if (!data || (!contentType.includes('application/json') && typeof data !== 'object')) {
    throw new Error('Unexpected response format from server.');
  }
  return data as T;
}

export const api = {
  auth: {
    register: (payload: { name: string; email: string; password: string; timezone?: string }) =>
      request<{ token: string; user: UserProfile }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    login: (payload: { email: string; password: string }) =>
      request<{ token: string; user: UserProfile }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    me: () => request<{ user: UserProfile }>('/auth/me'),
    logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  },

  tasks: {
    list: (params?: { status?: TaskStatus; category?: TaskCategory; search?: string; sort?: string }) => {
      const qs = new URLSearchParams();
      if (params?.status) qs.set('status', params.status);
      if (params?.category) qs.set('category', params.category);
      if (params?.search) qs.set('search', params.search);
      if (params?.sort) qs.set('sort', params.sort);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return request<{ tasks: TaskItem[] }>(`/tasks${suffix}`);
    },
    create: (payload: {
      title: string;
      description?: string;
      category?: TaskCategory;
      priority?: TaskPriority;
      dueDate?: string | null;
    }) =>
      request<{ task: TaskItem }>('/tasks', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (
      id: string,
      payload: Partial<{
        title: string;
        description: string;
        category: TaskCategory;
        priority: TaskPriority;
        status: TaskStatus;
        dueDate: string | null;
      }>
    ) =>
      request<{ task: TaskItem }>(`/tasks/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    remove: (id: string) => request<{ ok: boolean; id: string }>(`/tasks/${id}`, { method: 'DELETE' }),
  },

  reminders: {
    list: (status?: ReminderStatus) =>
      request<{ reminders: ReminderItem[] }>(status ? `/reminders?status=${status}` : '/reminders'),
    create: (payload: {
      title: string;
      notes?: string;
      remindAt: string;
      timezone?: string;
      recurrence?: RecurrenceType;
      customIntervalDays?: number;
      notifyChannels?: { inApp: boolean; browser: boolean; email: boolean };
    }) =>
      request<{ reminder: ReminderItem }>('/reminders', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (
      id: string,
      payload: Partial<{
        title: string;
        notes: string;
        remindAt: string;
        timezone: string;
        recurrence: RecurrenceType;
        customIntervalDays: number;
        status: ReminderStatus;
        snoozeMinutes: number;
        notifyChannels: { inApp: boolean; browser: boolean; email: boolean };
      }>
    ) =>
      request<{ reminder: ReminderItem }>(`/reminders/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    remove: (id: string) =>
      request<{ ok: boolean; id: string }>(`/reminders/${id}`, { method: 'DELETE' }),
  },

  memory: {
    list: (params?: { category?: MemoryCategory; search?: string }) => {
      const qs = new URLSearchParams();
      if (params?.category) qs.set('category', params.category);
      if (params?.search) qs.set('search', params.search);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return request<{ memories: MemoryItem[] }>(`/memory${suffix}`);
    },
    create: (payload: {
      title: string;
      content: string;
      category?: MemoryCategory;
      tags?: string[];
      isSensitive?: boolean;
      userConfirmed?: boolean;
    }) =>
      request<{ memory: MemoryItem }>('/memory', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (
      id: string,
      payload: Partial<{
        title: string;
        content: string;
        category: MemoryCategory;
        tags: string[];
      }>
    ) =>
      request<{ memory: MemoryItem }>(`/memory/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    remove: (id: string) =>
      request<{ ok: boolean; id: string }>(`/memory/${id}`, { method: 'DELETE' }),
  },

  ai: {
    getProviders: () => request<AIProviderStatus>('/ai/providers'),
    listConversations: (search?: string) =>
      request<{ conversations: ConversationItem[] }>(
        search ? `/ai/conversations?search=${encodeURIComponent(search)}` : '/ai/conversations'
      ),
    getConversation: (id: string) =>
      request<{ conversation: ConversationItem; messages: MessageItem[] }>(`/ai/conversations/${id}`),
    deleteConversation: (id: string) =>
      request<{ ok: boolean; id: string }>(`/ai/conversations/${id}`, { method: 'DELETE' }),
    listVoices: () => request<{ voices: VoicePreset[] }>('/ai/voices'),
    voiceTurn: (payload: {
      conversationId?: string;
      transcript?: string;
      audioBase64?: string;
      mimeType?: string;
      includeTts?: boolean;
    }) =>
      request<{
        conversationId: string;
        transcript: string;
        reply: string;
        toolActions: ToolActionLog[];
        providerUsed?: 'groq' | 'gemini';
        modelUsed?: string;
        fallbackReason?: string;
        audioBase64: string | null;
        audioMimeType: string | null;
      }>('/ai/voice', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    confirmAction: (payload: {
      actionType: 'deleteTask' | 'deleteReminder' | 'saveSensitiveMemory';
      targetId?: string;
      payload?: Record<string, unknown>;
    }) =>
      request<Record<string, unknown>>('/ai/confirm-action', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    streamChat: async (
      payload: { conversationId?: string; message: string; source?: 'text' | 'voice-standard' },
      handlers: {
        onMeta?: (meta: { conversationId: string }) => void;
        onToken?: (text: string) => void;
        onDone?: (done: {
          conversationId: string;
          replyText: string;
          toolActions: ToolActionLog[];
          userMsgId: string;
          assistantMsgId: string;
          providerUsed?: 'groq' | 'gemini';
          modelUsed?: string;
          fallbackReason?: string;
        }) => void;
      }
    ) => {
      const headers = new Headers({ 'Content-Type': 'application/json' });
      if (inMemoryToken) headers.set('Authorization', `Bearer ${inMemoryToken}`);

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...payload, stream: true }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to connect to SARA AI stream.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const lines = frame.split('\n');
          let eventName = 'message';
          let dataRaw = '';
          for (const line of lines) {
            if (line.startsWith('event: ')) eventName = line.slice(7).trim();
            else if (line.startsWith('data: ')) dataRaw += line.slice(6);
          }
          if (!dataRaw) continue;
          const parsed = JSON.parse(dataRaw);
          if (eventName === 'meta') handlers.onMeta?.(parsed);
          else if (eventName === 'token') handlers.onToken?.(parsed.text || '');
          else if (eventName === 'done') handlers.onDone?.(parsed);
          else if (eventName === 'error') throw new Error(parsed.message || 'Stream error');
        }
      }
    },
  },

  profile: {
    get: () => request<{ user: UserProfile; emailNotifications?: EmailNotificationStatus }>('/profile'),
    update: (payload: {
      name?: string;
      avatarUrl?: string;
      preferences?: Partial<UserPreferences>;
    }) =>
      request<{ user: UserProfile; emailNotifications?: EmailNotificationStatus }>('/profile', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    changePassword: (payload: { currentPassword: string; newPassword: string }) =>
      request<{ ok: boolean; message: string }>('/profile/password', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    listNotifications: (unreadOnly = false) =>
      request<{ notifications: NotificationItem[]; emailNotifications?: EmailNotificationStatus }>(
        unreadOnly ? '/profile/notifications?unreadOnly=true' : '/profile/notifications'
      ),
    markNotificationRead: (id: string) =>
      request<{ notification: NotificationItem }>(`/profile/notifications/${id}/read`, {
        method: 'PUT',
      }),
    markAllNotificationsRead: () =>
      request<{ ok: boolean }>('/profile/notifications/read-all', { method: 'PUT' }),
  },
};
