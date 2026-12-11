import mongoose, { Schema, type Document } from 'mongoose';

export const TASK_CATEGORIES = ['Personal', 'College', 'Work', 'Projects', 'Learning', 'Others'] as const;
export type TaskCategory = (typeof TASK_CATEGORIES)[number];

export const TASK_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_STATUSES = ['pending', 'completed'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface ITask {
  _id: string;
  userId: string;
  title: string;
  description: string;
  category: TaskCategory;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TaskDocument extends Omit<ITask, '_id' | 'userId'>, Document {
  userId: mongoose.Types.ObjectId;
}

const taskSchema = new Schema<TaskDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', trim: true, maxlength: 2000 },
    category: { type: String, enum: TASK_CATEGORIES, default: 'Personal' },
    priority: { type: String, enum: TASK_PRIORITIES, default: 'Medium' },
    status: { type: String, enum: TASK_STATUSES, default: 'pending', index: true },
    dueDate: { type: Date, default: null, index: true },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

taskSchema.index({ userId: 1, status: 1, dueDate: 1 });

export const TaskModel = mongoose.models.Task || mongoose.model<TaskDocument>('Task', taskSchema);
