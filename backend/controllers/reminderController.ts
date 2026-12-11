import type { NextFunction, Response } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import { RECURRENCE_TYPES, REMINDER_STATUSES, type ReminderStatus } from '../models/Reminder.ts';
import { isSmtpConfigured } from '../services/emailService.ts';
import { db } from '../services/store.ts';

const createReminderSchema = z.object({
  title: z.string().trim().min(1, 'Reminder title is required').max(200),
  notes: z.string().trim().max(1000).optional(),
  remindAt: z.string().min(1, 'Reminder date/time is required'),
  timezone: z.string().trim().max(80).optional(),
  recurrence: z.enum(RECURRENCE_TYPES).optional(),
  customIntervalDays: z.number().int().min(1).max(365).optional(),
  notifyChannels: z
    .object({
      inApp: z.boolean(),
      browser: z.boolean(),
      email: z.boolean(),
    })
    .optional(),
});

const updateReminderSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  notes: z.string().trim().max(1000).optional(),
  remindAt: z.string().optional(),
  timezone: z.string().trim().max(80).optional(),
  recurrence: z.enum(RECURRENCE_TYPES).optional(),
  customIntervalDays: z.number().int().min(1).max(365).optional(),
  status: z.enum(REMINDER_STATUSES).optional(),
  snoozeMinutes: z.number().int().min(1).max(1440).optional(),
  notifyChannels: z
    .object({
      inApp: z.boolean(),
      browser: z.boolean(),
      email: z.boolean(),
    })
    .optional(),
});

export async function getReminders(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const status = REMINDER_STATUSES.includes(req.query.status as ReminderStatus)
      ? (req.query.status as ReminderStatus)
      : undefined;
    const reminders = await db.listReminders(req.userId!, status);
    res.json({ reminders });
  } catch (err) {
    next(err);
  }
}

export async function createReminder(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = createReminderSchema.parse(req.body);
    const remindDate = new Date(parsed.remindAt);
    if (Number.isNaN(remindDate.getTime())) {
      throw new AppError(400, 'Invalid remindAt date/time');
    }

    const baseChannels = parsed.notifyChannels || req.user?.preferences.notifications || {
      inApp: true,
      browser: true,
      email: false,
    };

    const reminder = await db.createReminder({
      userId: req.userId!,
      title: parsed.title,
      notes: parsed.notes,
      remindAt: remindDate,
      timezone: parsed.timezone || req.user?.preferences.timezone || 'UTC',
      recurrence: parsed.recurrence,
      customIntervalDays: parsed.customIntervalDays,
      notifyChannels: {
        ...baseChannels,
        email: isSmtpConfigured() ? baseChannels.email : false,
      },
    });
    res.status(201).json({ reminder });
  } catch (err) {
    next(err);
  }
}

export async function updateReminder(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = updateReminderSchema.parse(req.body);
    const id = String(req.params.id || '');
    const updates: Parameters<typeof db.updateReminder>[2] = {};

    if (parsed.title !== undefined) updates.title = parsed.title;
    if (parsed.notes !== undefined) updates.notes = parsed.notes;
    if (parsed.timezone !== undefined) updates.timezone = parsed.timezone;
    if (parsed.recurrence !== undefined) updates.recurrence = parsed.recurrence;
    if (parsed.customIntervalDays !== undefined) updates.customIntervalDays = parsed.customIntervalDays;
    if (parsed.notifyChannels !== undefined) {
      updates.notifyChannels = {
        ...parsed.notifyChannels,
        email: isSmtpConfigured() ? parsed.notifyChannels.email : false,
      };
    }
    if (parsed.status !== undefined) updates.status = parsed.status;
    if (parsed.remindAt !== undefined) {
      const d = new Date(parsed.remindAt);
      if (Number.isNaN(d.getTime())) throw new AppError(400, 'Invalid remindAt date/time');
      updates.remindAt = d;
    }
    if (parsed.snoozeMinutes !== undefined) {
      const snoozeUntil = new Date(Date.now() + parsed.snoozeMinutes * 60_000);
      updates.status = 'snoozed';
      updates.snoozedUntil = snoozeUntil;
      updates.remindAt = snoozeUntil;
    }

    const reminder = await db.updateReminder(req.userId!, id, updates);
    if (!reminder) {
      throw new AppError(404, 'Reminder not found');
    }
    res.json({ reminder });
  } catch (err) {
    next(err);
  }
}

export async function deleteReminder(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = String(req.params.id || '');
    const deleted = await db.deleteReminder(req.userId!, id);
    if (!deleted) {
      throw new AppError(404, 'Reminder not found');
    }
    res.json({ ok: true, id });
  } catch (err) {
    next(err);
  }
}
