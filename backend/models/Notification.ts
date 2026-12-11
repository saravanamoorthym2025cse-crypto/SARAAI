import mongoose, { Schema, type Document } from 'mongoose';

export interface INotification {
  _id: string;
  userId: string;
  reminderId?: string | null;
  title: string;
  message: string;
  type: 'reminder' | 'task' | 'system';
  read: boolean;
  deliveredEmail: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface NotificationDocument extends Omit<INotification, '_id' | 'userId' | 'reminderId'>, Document {
  userId: mongoose.Types.ObjectId;
  reminderId?: mongoose.Types.ObjectId | null;
}

const notificationSchema = new Schema<NotificationDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reminderId: { type: Schema.Types.ObjectId, ref: 'Reminder', default: null },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    message: { type: String, required: true, trim: true, maxlength: 500 },
    type: { type: String, enum: ['reminder', 'task', 'system'], default: 'reminder' },
    read: { type: Boolean, default: false, index: true },
    deliveredEmail: { type: Boolean, default: false },
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, read: 1, createdAt: -1 });

export const NotificationModel =
  mongoose.models.Notification || mongoose.model<NotificationDocument>('Notification', notificationSchema);
