import bcrypt from 'bcryptjs';
import type { NextFunction, Response } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import type { UserPreferences } from '../models/User.ts';
import { getEmailNotificationStatus, isSmtpConfigured } from '../services/emailService.ts';
import { db } from '../services/store.ts';
import { sanitizeUser } from './authController.ts';

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  avatarUrl: z.string().max(500).optional(),
  preferences: z
    .object({
      assistantName: z.string().trim().min(1).max(32).optional(),
      aiProvider: z.enum(['auto', 'groq', 'gemini']).optional(),
      geminiModel: z.enum(['gemini-2.5-flash', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite']).optional(),
      groqModel: z.string().trim().min(1).max(80).optional(),
      voiceName: z.string().trim().min(1).max(64).optional(),
      speechSpeed: z.number().min(0.5).max(2.0).optional(),
      responseStyle: z.enum(['concise', 'balanced', 'detailed']).optional(),
      customSystemPrompt: z.string().max(2000).optional(),
      themeMode: z.enum(['dark', 'light']).optional(),
      accentColor: z.enum(['blue', 'purple']).optional(),
      timezone: z.string().trim().max(80).optional(),
      notifications: z
        .object({
          inApp: z.boolean(),
          browser: z.boolean(),
          email: z.boolean(),
        })
        .optional(),
      memoryEnabled: z.boolean().optional(),
    })
    .optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

export async function getProfile(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json({
      user: sanitizeUser(req.user!),
      emailNotifications: getEmailNotificationStatus(),
    });
  } catch (err) {
    next(err);
  }
}

export async function updateProfile(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = updateProfileSchema.parse(req.body);
    const prefs = parsed.preferences
      ? {
          ...parsed.preferences,
          ...(parsed.preferences.notifications
            ? {
                notifications: {
                  ...parsed.preferences.notifications,
                  email: isSmtpConfigured() ? parsed.preferences.notifications.email : false,
                },
              }
            : {}),
        }
      : undefined;

    const updated = await db.updateUser(req.userId!, {
      name: parsed.name,
      avatarUrl: parsed.avatarUrl,
      preferences: prefs as Partial<UserPreferences> | undefined,
    });
    if (!updated) throw new AppError(404, 'User not found');
    res.json({
      user: sanitizeUser(updated),
      emailNotifications: getEmailNotificationStatus(),
    });
  } catch (err) {
    next(err);
  }
}

export async function changePassword(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = changePasswordSchema.parse(req.body);
    const user = req.user!;
    const valid = await bcrypt.compare(parsed.currentPassword, user.passwordHash);
    if (!valid) {
      throw new AppError(400, 'Current password is incorrect.');
    }
    const passwordHash = await bcrypt.hash(parsed.newPassword, 12);
    await db.updateUser(user._id, { passwordHash });
    res.json({ ok: true, message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
}

export async function getNotifications(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const unreadOnly = req.query.unreadOnly === 'true';
    const notifications = await db.listNotifications(req.userId!, unreadOnly);
    res.json({
      notifications,
      emailNotifications: getEmailNotificationStatus(),
    });
  } catch (err) {
    next(err);
  }
}

export async function markNotificationRead(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = String(req.params.id || '');
    const notif = await db.markNotificationRead(req.userId!, id);
    if (!notif) throw new AppError(404, 'Notification not found');
    res.json({ notification: notif });
  } catch (err) {
    next(err);
  }
}

export async function markAllNotificationsRead(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    await db.markAllNotificationsRead(req.userId!);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}
