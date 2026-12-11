import type { NextFunction, Response } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { MEMORY_CATEGORIES, type MemoryCategory } from '../models/Memory.ts';
import { db } from '../services/store.ts';

const createMemorySchema = z.object({
  title: z.string().trim().min(1, 'Memory title is required').max(160),
  content: z.string().trim().min(1, 'Memory content is required').max(2000),
  category: z.enum(MEMORY_CATEGORIES).optional(),
  tags: z.array(z.string().trim().max(40)).max(12).optional(),
  isSensitive: z.boolean().optional(),
  userConfirmed: z.boolean().optional(),
});

const updateMemorySchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  content: z.string().trim().min(1).max(2000).optional(),
  category: z.enum(MEMORY_CATEGORIES).optional(),
  tags: z.array(z.string().trim().max(40)).max(12).optional(),
});

export async function getMemories(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const category = MEMORY_CATEGORIES.includes(req.query.category as MemoryCategory)
      ? (req.query.category as MemoryCategory)
      : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
    const memories = await db.listMemories(req.userId!, { category, search });
    res.json({ memories });
  } catch (err) {
    next(err);
  }
}

export async function createMemory(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = createMemorySchema.parse(req.body);
    if (!req.user?.preferences.memoryEnabled) {
      throw new AppError(400, 'Memory is currently disabled in your settings.');
    }
    const memory = await db.createMemory({
      userId: req.userId!,
      title: parsed.title,
      content: parsed.content,
      category: parsed.category,
      tags: parsed.tags,
      isSensitive: parsed.isSensitive,
      userConfirmed: parsed.userConfirmed ?? true,
    });
    res.status(201).json({ memory });
  } catch (err) {
    next(err);
  }
}

export async function updateMemory(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = updateMemorySchema.parse(req.body);
    const id = String(req.params.id || '');
    const memory = await db.updateMemory(req.userId!, id, parsed);
    if (!memory) {
      throw new AppError(404, 'Memory entry not found');
    }
    res.json({ memory });
  } catch (err) {
    next(err);
  }
}

export async function deleteMemory(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = String(req.params.id || '');
    const deleted = await db.deleteMemory(req.userId!, id);
    if (!deleted) {
      throw new AppError(404, 'Memory entry not found');
    }
    res.json({ ok: true, id });
  } catch (err) {
    next(err);
  }
}
