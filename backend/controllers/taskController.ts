import type { NextFunction, Response } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import {
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type TaskCategory,
  type TaskPriority,
  type TaskStatus,
} from '../models/Task.ts';
import { db } from '../services/store.ts';

const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required').max(200),
  description: z.string().trim().max(2000).optional(),
  category: z.enum(TASK_CATEGORIES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  dueDate: z.string().nullable().optional(),
});

const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  category: z.enum(TASK_CATEGORIES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  status: z.enum(TASK_STATUSES).optional(),
  dueDate: z.string().nullable().optional(),
});

export async function getTasks(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.userId!;
    const status = TASK_STATUSES.includes(req.query.status as TaskStatus)
      ? (req.query.status as TaskStatus)
      : undefined;
    const category = TASK_CATEGORIES.includes(req.query.category as TaskCategory)
      ? (req.query.category as TaskCategory)
      : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;

    const tasks = await db.listTasks(userId, { status, category, search });

    const priorityWeight: Record<TaskPriority, number> = {
      Urgent: 4,
      High: 3,
      Medium: 2,
      Low: 1,
    };

    const sortBy = typeof req.query.sort === 'string' ? req.query.sort : 'deadline';
    tasks.sort((a, b) => {
      if (sortBy === 'priority') {
        return priorityWeight[b.priority] - priorityWeight[a.priority];
      }
      const aTime = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      const bTime = b.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      if (aTime !== bTime) return aTime - bTime;
      return priorityWeight[b.priority] - priorityWeight[a.priority];
    });

    res.json({ tasks });
  } catch (err) {
    next(err);
  }
}

export async function createTask(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = createTaskSchema.parse(req.body);
    let dueDate: Date | null = null;
    if (parsed.dueDate) {
      const d = new Date(parsed.dueDate);
      if (Number.isNaN(d.getTime())) {
        throw new AppError(400, 'Invalid dueDate format');
      }
      dueDate = d;
    }

    const task = await db.createTask({
      userId: req.userId!,
      title: parsed.title,
      description: parsed.description,
      category: parsed.category,
      priority: parsed.priority,
      dueDate,
    });
    res.status(201).json({ task });
  } catch (err) {
    next(err);
  }
}

export async function updateTask(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = updateTaskSchema.parse(req.body);
    const id = String(req.params.id || '');
    const updates: Parameters<typeof db.updateTask>[2] = {};

    if (parsed.title !== undefined) updates.title = parsed.title;
    if (parsed.description !== undefined) updates.description = parsed.description;
    if (parsed.category !== undefined) updates.category = parsed.category;
    if (parsed.priority !== undefined) updates.priority = parsed.priority;
    if (parsed.status !== undefined) updates.status = parsed.status;
    if (parsed.dueDate !== undefined) {
      if (parsed.dueDate === null || parsed.dueDate === '') {
        updates.dueDate = null;
      } else {
        const d = new Date(parsed.dueDate);
        if (Number.isNaN(d.getTime())) throw new AppError(400, 'Invalid dueDate format');
        updates.dueDate = d;
      }
    }

    const task = await db.updateTask(req.userId!, id, updates);
    if (!task) {
      throw new AppError(404, 'Task not found');
    }
    res.json({ task });
  } catch (err) {
    next(err);
  }
}

export async function deleteTask(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = String(req.params.id || '');
    const deleted = await db.deleteTask(req.userId!, id);
    if (!deleted) {
      throw new AppError(404, 'Task not found');
    }
    res.json({ ok: true, id });
  } catch (err) {
    next(err);
  }
}
