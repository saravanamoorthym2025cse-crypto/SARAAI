import { Behavior, Type, type FunctionDeclaration } from '@google/genai';
import { MEMORY_CATEGORIES, type MemoryCategory } from '../../models/Memory.ts';
import type { ToolActionLog } from '../../models/Message.ts';
import { RECURRENCE_TYPES, type RecurrenceType } from '../../models/Reminder.ts';
import {
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  type TaskCategory,
  type TaskPriority,
} from '../../models/Task.ts';
import type { IUser } from '../../models/User.ts';
import { db } from '../store.ts';

const SENSITIVE_PATTERN =
  /\b(password|passcode|pin\b|ssn|social security|credit card|cvv|secret key|api key|private key|bank account|routing number|passport)\b/i;

export interface ToolParamSpec {
  type: 'string' | 'number' | 'boolean' | 'array';
  description?: string;
  itemsType?: 'string';
}

export interface AssistantToolSpec {
  name: string;
  description: string;
  properties: Record<string, ToolParamSpec>;
  required?: string[];
}

export const SARA_TOOL_SPECS: AssistantToolSpec[] = [
  {
    name: 'createTask',
    description:
      'Create a new task for the user in the database. Use when the user asks to add a task, assignment, to-do, or action item.',
    properties: {
      title: { type: 'string', description: 'Short, clear task title.' },
      description: { type: 'string', description: 'Optional detailed notes.' },
      category: {
        type: 'string',
        description: `One of: ${TASK_CATEGORIES.join(', ')}. Default Personal.`,
      },
      priority: {
        type: 'string',
        description: `One of: ${TASK_PRIORITIES.join(', ')}. Default Medium.`,
      },
      dueDateISO: {
        type: 'string',
        description: 'Optional ISO-8601 date/time string for the task deadline.',
      },
    },
    required: ['title'],
  },
  {
    name: 'updateTask',
    description: 'Update an existing task (title, status, priority, category, or due date).',
    properties: {
      taskId: { type: 'string', description: 'The ID of the task to update.' },
      title: { type: 'string' },
      description: { type: 'string' },
      status: { type: 'string', description: 'pending or completed' },
      priority: { type: 'string', description: TASK_PRIORITIES.join(', ') },
      category: { type: 'string', description: TASK_CATEGORIES.join(', ') },
      dueDateISO: { type: 'string' },
    },
    required: ['taskId'],
  },
  {
    name: 'deleteTask',
    description:
      'Delete a task. Destructive action: set confirmed=true ONLY if the user explicitly confirmed deletion.',
    properties: {
      taskId: { type: 'string', description: 'The ID of the task to delete.' },
      confirmed: {
        type: 'boolean',
        description: 'Must be true only when the user has explicitly confirmed deletion.',
      },
    },
    required: ['taskId'],
  },
  {
    name: 'getTasks',
    description: 'Retrieve the user tasks filtered by status or search text.',
    properties: {
      status: { type: 'string', description: 'Optional: pending or completed' },
      category: { type: 'string', description: 'Optional category filter' },
      search: { type: 'string', description: 'Optional keyword search' },
    },
  },
  {
    name: 'createReminder',
    description: 'Create a scheduled reminder with optional recurrence (none, daily, weekly, custom).',
    properties: {
      title: { type: 'string', description: 'Reminder title.' },
      notes: { type: 'string', description: 'Optional reminder notes.' },
      remindAtISO: {
        type: 'string',
        description: 'ISO-8601 timestamp when the reminder should trigger.',
      },
      recurrence: {
        type: 'string',
        description: `One of: ${RECURRENCE_TYPES.join(', ')}. Default none.`,
      },
      customIntervalDays: {
        type: 'number',
        description: 'Number of days if recurrence is custom.',
      },
    },
    required: ['title', 'remindAtISO'],
  },
  {
    name: 'updateReminder',
    description: 'Update an existing reminder (title, time, recurrence, or status).',
    properties: {
      reminderId: { type: 'string', description: 'The ID of the reminder.' },
      title: { type: 'string' },
      notes: { type: 'string' },
      remindAtISO: { type: 'string' },
      status: { type: 'string', description: 'pending, snoozed, or completed' },
      recurrence: { type: 'string', description: RECURRENCE_TYPES.join(', ') },
    },
    required: ['reminderId'],
  },
  {
    name: 'deleteReminder',
    description:
      'Delete a reminder. Destructive action: set confirmed=true ONLY if the user explicitly confirmed deletion.',
    properties: {
      reminderId: { type: 'string', description: 'The ID of the reminder to delete.' },
      confirmed: {
        type: 'boolean',
        description: 'Must be true only when user explicitly confirmed deletion.',
      },
    },
    required: ['reminderId'],
  },
  {
    name: 'getUpcomingReminders',
    description: 'Get upcoming pending or snoozed reminders for the user.',
    properties: {
      limit: { type: 'number', description: 'Max number of reminders to return (default 10).' },
    },
  },
  {
    name: 'saveMemory',
    description:
      'Save a helpful personal memory about the user (preferences, goals, projects, important notes). Never save sensitive secrets unless userConfirmed=true.',
    properties: {
      title: { type: 'string', description: 'Short label for the memory.' },
      content: { type: 'string', description: 'The factual detail to remember.' },
      category: {
        type: 'string',
        description: `One of: ${MEMORY_CATEGORIES.join(', ')}`,
      },
      tags: {
        type: 'array',
        itemsType: 'string',
        description: 'Optional short keyword tags.',
      },
      isSensitive: {
        type: 'boolean',
        description: 'Set true if the content contains private, financial, health, or credential data.',
      },
      userConfirmed: {
        type: 'boolean',
        description: 'True only if the user explicitly asked or consented to store sensitive information.',
      },
    },
    required: ['title', 'content'],
  },
  {
    name: 'searchMemory',
    description: 'Search stored personal memories by keyword or category.',
    properties: {
      query: { type: 'string', description: 'Keyword to search memories.' },
      category: { type: 'string', description: 'Optional memory category.' },
    },
  },
  {
    name: 'getCurrentDateTime',
    description: 'Get the current date, day of week, and time in the user timezone.',
    properties: {},
  },
];

export function buildGeminiToolDeclarations(nonBlocking = false): FunctionDeclaration[] {
  const behaviorProp = nonBlocking ? { behavior: Behavior.NON_BLOCKING } : {};

  return SARA_TOOL_SPECS.map((spec) => {
    const properties: Record<string, Record<string, unknown>> = {};
    for (const [key, prop] of Object.entries(spec.properties)) {
      if (prop.type === 'array') {
        properties[key] = {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          ...(prop.description ? { description: prop.description } : {}),
        };
      } else {
        const mappedType =
          prop.type === 'number'
            ? Type.NUMBER
            : prop.type === 'boolean'
              ? Type.BOOLEAN
              : Type.STRING;
        properties[key] = {
          type: mappedType,
          ...(prop.description ? { description: prop.description } : {}),
        };
      }
    }

    return {
      name: spec.name,
      description: spec.description,
      ...behaviorProp,
      parameters: {
        type: Type.OBJECT,
        properties,
        ...(spec.required ? { required: spec.required } : {}),
      },
    };
  });
}

export interface OpenAIToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: {
      type: 'object';
      properties: Record<string, unknown>;
      required?: string[];
    };
  };
}

export function buildOpenAIToolDefinitions(): OpenAIToolDefinition[] {
  return SARA_TOOL_SPECS.map((spec) => {
    const properties: Record<string, unknown> = {};
    for (const [key, prop] of Object.entries(spec.properties)) {
      if (prop.type === 'array') {
        properties[key] = {
          type: 'array',
          items: { type: prop.itemsType || 'string' },
          ...(prop.description ? { description: prop.description } : {}),
        };
      } else {
        properties[key] = {
          type: prop.type,
          ...(prop.description ? { description: prop.description } : {}),
        };
      }
    }

    return {
      type: 'function',
      function: {
        name: spec.name,
        description: spec.description,
        parameters: {
          type: 'object',
          properties,
          ...(spec.required ? { required: spec.required } : {}),
        },
      },
    };
  });
}

export async function executeAssistantTool(
  user: IUser,
  name: string,
  args: Record<string, unknown>
): Promise<{ result: Record<string, unknown>; log: ToolActionLog }> {
  try {
    switch (name) {
      case 'getCurrentDateTime': {
        const tz = user.preferences.timezone || 'UTC';
        const now = new Date();
        let formatted = now.toISOString();
        try {
          formatted = now.toLocaleString('en-US', {
            timeZone: tz,
            dateStyle: 'full',
            timeStyle: 'long',
          });
        } catch {
          // fallback to ISO
        }
        const result = { ok: true, iso: now.toISOString(), timezone: tz, formatted };
        return { result, log: { toolName: name, args, result, status: 'executed' } };
      }

      case 'createTask': {
        const title = String(args.title || '').trim();
        if (!title) {
          const result = { ok: false, error: 'Task title is required. Ask the user for a title.' };
          return { result, log: { toolName: name, args, result, status: 'error' } };
        }
        const category = TASK_CATEGORIES.includes(args.category as TaskCategory)
          ? (args.category as TaskCategory)
          : 'Personal';
        const priority = TASK_PRIORITIES.includes(args.priority as TaskPriority)
          ? (args.priority as TaskPriority)
          : 'Medium';
        const dueDate = args.dueDateISO ? new Date(String(args.dueDateISO)) : null;
        const validDueDate = dueDate && !Number.isNaN(dueDate.getTime()) ? dueDate : null;

        const task = await db.createTask({
          userId: user._id,
          title,
          description: args.description ? String(args.description) : '',
          category,
          priority,
          dueDate: validDueDate,
        });
        const result = { ok: true, task };
        return { result, log: { toolName: name, args, result, status: 'executed' } };
      }

      case 'updateTask': {
        const taskId = String(args.taskId || '').trim();
        if (!taskId) {
          const result = { ok: false, error: 'taskId is required.' };
          return { result, log: { toolName: name, args, result, status: 'error' } };
        }
        const updates: Parameters<typeof db.updateTask>[2] = {};
        if (args.title !== undefined) updates.title = String(args.title);
        if (args.description !== undefined) updates.description = String(args.description);
        if (args.status === 'pending' || args.status === 'completed') updates.status = args.status;
        if (TASK_CATEGORIES.includes(args.category as TaskCategory)) {
          updates.category = args.category as TaskCategory;
        }
        if (TASK_PRIORITIES.includes(args.priority as TaskPriority)) {
          updates.priority = args.priority as TaskPriority;
        }
        if (args.dueDateISO) {
          const d = new Date(String(args.dueDateISO));
          if (!Number.isNaN(d.getTime())) updates.dueDate = d;
        }

        const updated = await db.updateTask(user._id, taskId, updates);
        if (!updated) {
          const result = { ok: false, error: 'Task not found.' };
          return { result, log: { toolName: name, args, result, status: 'error' } };
        }
        const result = { ok: true, task: updated };
        return { result, log: { toolName: name, args, result, status: 'executed' } };
      }

      case 'deleteTask': {
        const taskId = String(args.taskId || '').trim();
        const existing = await db.findTaskById(user._id, taskId);
        if (!existing) {
          const result = { ok: false, error: 'Task not found.' };
          return { result, log: { toolName: name, args, result, status: 'error' } };
        }
        if (args.confirmed !== true) {
          const result = {
            ok: false,
            requiresConfirmation: true,
            actionType: 'deleteTask',
            targetId: existing._id,
            targetTitle: existing.title,
            message: `Confirmation required before deleting task "${existing.title}". Ask the user to confirm.`,
          };
          return {
            result,
            log: { toolName: name, args, result, status: 'requires_confirmation' },
          };
        }
        await db.deleteTask(user._id, taskId);
        const result = { ok: true, deletedTaskId: taskId, deletedTitle: existing.title };
        return { result, log: { toolName: name, args, result, status: 'executed' } };
      }

      case 'getTasks': {
        const status = args.status === 'pending' || args.status === 'completed' ? args.status : undefined;
        const category = TASK_CATEGORIES.includes(args.category as TaskCategory)
          ? (args.category as TaskCategory)
          : undefined;
        const search = args.search ? String(args.search) : undefined;
        const tasks = await db.listTasks(user._id, { status, category, search });
        const result = { ok: true, count: tasks.length, tasks: tasks.slice(0, 25) };
        return { result, log: { toolName: name, args, result, status: 'executed' } };
      }

      case 'createReminder': {
        const title = String(args.title || '').trim();
        const remindAt = args.remindAtISO ? new Date(String(args.remindAtISO)) : null;
        if (!title || !remindAt || Number.isNaN(remindAt.getTime())) {
          const result = {
            ok: false,
            error:
              'Both title and a valid ISO remindAtISO timestamp are required. Ask the user for missing details.',
          };
          return { result, log: { toolName: name, args, result, status: 'error' } };
        }
        const recurrence = RECURRENCE_TYPES.includes(args.recurrence as RecurrenceType)
          ? (args.recurrence as RecurrenceType)
          : 'none';
        const reminder = await db.createReminder({
          userId: user._id,
          title,
          notes: args.notes ? String(args.notes) : '',
          remindAt,
          timezone: user.preferences.timezone || 'UTC',
          recurrence,
          customIntervalDays: args.customIntervalDays ? Number(args.customIntervalDays) : undefined,
          notifyChannels: { ...user.preferences.notifications },
        });
        const result = { ok: true, reminder };
        return { result, log: { toolName: name, args, result, status: 'executed' } };
      }

      case 'updateReminder': {
        const reminderId = String(args.reminderId || '').trim();
        const updates: Parameters<typeof db.updateReminder>[2] = {};
        if (args.title !== undefined) updates.title = String(args.title);
        if (args.notes !== undefined) updates.notes = String(args.notes);
        if (args.remindAtISO) {
          const d = new Date(String(args.remindAtISO));
          if (!Number.isNaN(d.getTime())) updates.remindAt = d;
        }
        if (args.status === 'pending' || args.status === 'snoozed' || args.status === 'completed') {
          updates.status = args.status;
        }
        if (RECURRENCE_TYPES.includes(args.recurrence as RecurrenceType)) {
          updates.recurrence = args.recurrence as RecurrenceType;
        }
        const updated = await db.updateReminder(user._id, reminderId, updates);
        if (!updated) {
          const result = { ok: false, error: 'Reminder not found.' };
          return { result, log: { toolName: name, args, result, status: 'error' } };
        }
        const result = { ok: true, reminder: updated };
        return { result, log: { toolName: name, args, result, status: 'executed' } };
      }

      case 'deleteReminder': {
        const reminderId = String(args.reminderId || '').trim();
        const existing = await db.findReminderById(user._id, reminderId);
        if (!existing) {
          const result = { ok: false, error: 'Reminder not found.' };
          return { result, log: { toolName: name, args, result, status: 'error' } };
        }
        if (args.confirmed !== true) {
          const result = {
            ok: false,
            requiresConfirmation: true,
            actionType: 'deleteReminder',
            targetId: existing._id,
            targetTitle: existing.title,
            message: `Confirmation required before deleting reminder "${existing.title}". Ask the user to confirm.`,
          };
          return {
            result,
            log: { toolName: name, args, result, status: 'requires_confirmation' },
          };
        }
        await db.deleteReminder(user._id, reminderId);
        const result = { ok: true, deletedReminderId: reminderId, deletedTitle: existing.title };
        return { result, log: { toolName: name, args, result, status: 'executed' } };
      }

      case 'getUpcomingReminders': {
        const reminders = await db.listReminders(user._id);
        const upcoming = reminders
          .filter((r) => r.status === 'pending' || r.status === 'snoozed')
          .slice(0, Number(args.limit || 10));
        const result = { ok: true, count: upcoming.length, reminders: upcoming };
        return { result, log: { toolName: name, args, result, status: 'executed' } };
      }

      case 'saveMemory': {
        if (!user.preferences.memoryEnabled) {
          const result = {
            ok: false,
            error: 'Personal memory is currently disabled in user settings. Do not save memory.',
          };
          return { result, log: { toolName: name, args, result, status: 'error' } };
        }
        const title = String(args.title || '').trim();
        const content = String(args.content || '').trim();
        if (!title || !content) {
          const result = { ok: false, error: 'Memory title and content are required.' };
          return { result, log: { toolName: name, args, result, status: 'error' } };
        }
        const looksSensitive = Boolean(args.isSensitive) || SENSITIVE_PATTERN.test(`${title} ${content}`);
        if (looksSensitive && args.userConfirmed !== true) {
          const result = {
            ok: false,
            requiresConfirmation: true,
            actionType: 'saveSensitiveMemory',
            pendingPayload: {
              title,
              content,
              category: args.category || 'Important notes',
              tags: Array.isArray(args.tags) ? args.tags.map(String) : [],
            },
            message:
              'This information appears sensitive. Ask the user for explicit permission before saving it to memory.',
          };
          return {
            result,
            log: { toolName: name, args, result, status: 'requires_confirmation' },
          };
        }
        const category = MEMORY_CATEGORIES.includes(args.category as MemoryCategory)
          ? (args.category as MemoryCategory)
          : 'Important notes';
        const tags = Array.isArray(args.tags) ? args.tags.map((t) => String(t).slice(0, 40)) : [];
        const memory = await db.createMemory({
          userId: user._id,
          title,
          content,
          category,
          tags,
          isSensitive: looksSensitive,
          userConfirmed: true,
        });
        const result = { ok: true, memory };
        return { result, log: { toolName: name, args, result, status: 'executed' } };
      }

      case 'searchMemory': {
        if (!user.preferences.memoryEnabled) {
          const result = { ok: true, memories: [], note: 'Memory is disabled by user.' };
          return { result, log: { toolName: name, args, result, status: 'executed' } };
        }
        const category = MEMORY_CATEGORIES.includes(args.category as MemoryCategory)
          ? (args.category as MemoryCategory)
          : undefined;
        const memories = await db.listMemories(user._id, {
          category,
          search: args.query ? String(args.query) : undefined,
        });
        const result = { ok: true, count: memories.length, memories: memories.slice(0, 15) };
        return { result, log: { toolName: name, args, result, status: 'executed' } };
      }

      default: {
        const result = { ok: false, error: `Unknown tool: ${name}` };
        return { result, log: { toolName: name, args, result, status: 'error' } };
      }
    }
  } catch (err) {
    const result = { ok: false, error: err instanceof Error ? err.message : 'Tool execution error' };
    return { result, log: { toolName: name, args, result, status: 'error' } };
  }
}

export async function buildSystemPrompt(user: IUser): Promise<string> {
  const assistantName = user.preferences.assistantName || 'SARA';
  const style = user.preferences.responseStyle || 'balanced';
  const tz = user.preferences.timezone || 'UTC';
  const now = new Date();

  const memories = user.preferences.memoryEnabled
    ? (await db.listMemories(user._id)).slice(0, 12)
    : [];
  const memoryBlock =
    memories.length > 0
      ? memories.map((m) => `- [${m.category}] ${m.title}: ${m.content}`).join('\n')
      : 'No saved memories yet.';

  const styleDirective =
    style === 'concise'
      ? 'Keep responses crisp, direct, and concise unless the user requests deep detail.'
      : style === 'detailed'
        ? 'Provide thorough, well-structured explanations with clear examples when helpful.'
        : 'Adapt response length naturally: concise for quick actions, detailed for technical or complex questions.';

  return [
    `You are ${assistantName}, a friendly, intelligent, reliable personal AI assistant inspired by an advanced personal AI operating system.`,
    `User's name: ${user.name}. User's timezone: ${tz}. Current UTC time: ${now.toISOString()}.`,
    styleDirective,
    user.preferences.customSystemPrompt
      ? `User custom instructions: ${user.preferences.customSystemPrompt}`
      : '',
    'Core Rules:',
    '1. Understand user intent naturally, remember conversation context, and ask brief clarifying questions when essential details (like reminder date/time) are missing or ambiguous.',
    '2. Use your backend function tools for tasks, reminders, and memory. NEVER claim a task, reminder, or memory was created, updated, or deleted unless the tool returned ok: true.',
    '3. If a tool returns requiresConfirmation: true, clearly ask the user to confirm before performing the destructive deletion or storing sensitive data.',
    '4. Never save sensitive information (passwords, keys, financial numbers, private health records) to memory automatically.',
    '5. Format structured answers cleanly using Markdown.',
    '',
    'Relevant User Memory Context (use subtly without exposing private details unnecessarily):',
    memoryBlock,
  ]
    .filter(Boolean)
    .join('\n');
}
