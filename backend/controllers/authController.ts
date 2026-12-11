import bcrypt from 'bcryptjs';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { signAuthToken, type AuthenticatedRequest } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import type { IUser } from '../models/User.ts';
import { db } from '../services/store.ts';

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  timezone: z.string().trim().max(80).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export function sanitizeUser(user: IUser) {
  const p = user.preferences;
  const rawGroqModel = p?.groqModel || '';
  const safeGroqModel =
    !rawGroqModel || /gpt-oss/i.test(rawGroqModel) ? 'llama-3.3-70b-versatile' : rawGroqModel;
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatarUrl: user.avatarUrl || '',
    preferences: {
      assistantName: p?.assistantName || 'SARA',
      aiProvider: p?.aiProvider || 'auto',
      geminiModel: p?.geminiModel || 'gemini-2.5-flash',
      groqModel: safeGroqModel,
      voiceName: p?.voiceName || 'Zephyr',
      speechSpeed: p?.speechSpeed ?? 1.0,
      responseStyle: p?.responseStyle || 'balanced',
      customSystemPrompt: p?.customSystemPrompt || '',
      themeMode: p?.themeMode || 'dark',
      accentColor: p?.accentColor || 'blue',
      timezone: p?.timezone || 'UTC',
      notifications: {
        inApp: p?.notifications?.inApp ?? true,
        browser: p?.notifications?.browser ?? true,
        email: p?.notifications?.email ?? false,
      },
      memoryEnabled: p?.memoryEnabled ?? true,
    },
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = registerSchema.parse(req.body);
    const existing = await db.findUserByEmail(parsed.email);
    if (existing) {
      throw new AppError(409, 'An account with this email already exists.');
    }

    const passwordHash = await bcrypt.hash(parsed.password, 12);
    const user = await db.createUser({
      name: parsed.name,
      email: parsed.email,
      passwordHash,
      timezone: parsed.timezone || 'UTC',
    });

    const token = signAuthToken(user);
    res.status(201).json({ token, user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = loginSchema.parse(req.body);
    const user = await db.findUserByEmail(parsed.email);
    if (!user) {
      throw new AppError(401, 'Invalid email or password.');
    }

    const valid = await bcrypt.compare(parsed.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'Invalid email or password.');
    }

    const token = signAuthToken(user);
    res.json({ token, user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
}

export async function me(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Unauthorized');
    }
    res.json({ user: sanitizeUser(req.user) });
  } catch (err) {
    next(err);
  }
}

export async function logout(_req: Request, res: Response): Promise<void> {
  res.json({ ok: true, message: 'Signed out successfully.' });
}
