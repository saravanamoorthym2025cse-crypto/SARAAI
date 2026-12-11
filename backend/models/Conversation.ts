import mongoose, { Schema, type Document } from 'mongoose';

export interface IConversation {
  _id: string;
  userId: string;
  title: string;
  channel: 'chat' | 'voice';
  lastMessagePreview: string;
  messageCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConversationDocument extends Omit<IConversation, '_id' | 'userId'>, Document {
  userId: mongoose.Types.ObjectId;
}

const conversationSchema = new Schema<ConversationDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    channel: { type: String, enum: ['chat', 'voice'], default: 'chat' },
    lastMessagePreview: { type: String, default: '', maxlength: 300 },
    messageCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

conversationSchema.index({ userId: 1, updatedAt: -1 });

export const ConversationModel =
  mongoose.models.Conversation || mongoose.model<ConversationDocument>('Conversation', conversationSchema);
