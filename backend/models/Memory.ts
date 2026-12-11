import mongoose, { Schema, type Document } from 'mongoose';

export const MEMORY_CATEGORIES = [
  'Personal preferences',
  'Important notes',
  'Learning goals',
  'Project information',
  'Frequently used information',
] as const;

export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

export interface IMemory {
  _id: string;
  userId: string;
  title: string;
  content: string;
  category: MemoryCategory;
  tags: string[];
  isSensitive: boolean;
  userConfirmed: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface MemoryDocument extends Omit<IMemory, '_id' | 'userId'>, Document {
  userId: mongoose.Types.ObjectId;
}

const memorySchema = new Schema<MemoryDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    content: { type: String, required: true, trim: true, maxlength: 2000 },
    category: { type: String, enum: MEMORY_CATEGORIES, default: 'Important notes' },
    tags: [{ type: String, trim: true, maxlength: 40 }],
    isSensitive: { type: Boolean, default: false },
    userConfirmed: { type: Boolean, default: true },
  },
  { timestamps: true }
);

memorySchema.index({ userId: 1, category: 1, updatedAt: -1 });

export const MemoryModel = mongoose.models.Memory || mongoose.model<MemoryDocument>('Memory', memorySchema);
