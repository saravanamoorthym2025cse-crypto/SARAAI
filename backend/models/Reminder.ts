import mongoose, { Schema, type Document } from 'mongoose';

export const RECURRENCE_TYPES = ['none', 'daily', 'weekly', 'custom'] as const;
export type RecurrenceType = (typeof RECURRENCE_TYPES)[number];

export const REMINDER_STATUSES = ['pending', 'triggered', 'snoozed', 'completed'] as const;
export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

export interface IReminder {
  _id: string;
  userId: string;
  title: string;
  notes: string;
  remindAt: Date;
  timezone: string;
  recurrence: RecurrenceType;
  customIntervalDays?: number;
  status: ReminderStatus;
  snoozedUntil: Date | null;
  lastTriggeredAt: Date | null;
  notifyChannels: {
    inApp: boolean;
    browser: boolean;
    email: boolean;
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface ReminderDocument extends Omit<IReminder, '_id' | 'userId'>, Document {
  userId: mongoose.Types.ObjectId;
}

const reminderSchema = new Schema<ReminderDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    notes: { type: String, default: '', trim: true, maxlength: 1000 },
    remindAt: { type: Date, required: true, index: true },
    timezone: { type: String, default: 'UTC' },
    recurrence: { type: String, enum: RECURRENCE_TYPES, default: 'none' },
    customIntervalDays: { type: Number, min: 1, max: 365 },
    status: { type: String, enum: REMINDER_STATUSES, default: 'pending', index: true },
    snoozedUntil: { type: Date, default: null },
    lastTriggeredAt: { type: Date, default: null },
    notifyChannels: {
      inApp: { type: Boolean, default: true },
      browser: { type: Boolean, default: true },
      email: { type: Boolean, default: false },
    },
  },
  { timestamps: true }
);

reminderSchema.index({ status: 1, remindAt: 1 });
reminderSchema.index({ userId: 1, status: 1 });

export const ReminderModel = mongoose.models.Reminder || mongoose.model<ReminderDocument>('Reminder', reminderSchema);
