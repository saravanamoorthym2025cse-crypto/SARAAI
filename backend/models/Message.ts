import mongoose, { Schema, type Document } from 'mongoose';

export interface ToolActionLog {
  toolName: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  status: 'executed' | 'requires_confirmation' | 'cancelled' | 'error';
}

export interface IMessage {
  _id: string;
  conversationId: string;
  userId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  source: 'text' | 'voice-standard' | 'voice-live';
  providerUsed?: 'groq' | 'gemini';
  modelUsed?: string;
  toolActions?: ToolActionLog[];
  createdAt: Date;
  updatedAt: Date;
}

export interface MessageDocument extends Omit<IMessage, '_id' | 'conversationId' | 'userId'>, Document {
  conversationId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
}

const messageSchema = new Schema<MessageDocument>(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    role: { type: String, enum: ['user', 'assistant', 'system'], required: true },
    content: { type: String, required: true },
    source: { type: String, enum: ['text', 'voice-standard', 'voice-live'], default: 'text' },
    providerUsed: { type: String, enum: ['groq', 'gemini'], required: false },
    modelUsed: { type: String, required: false },
    toolActions: [
      {
        toolName: { type: String, required: true },
        args: { type: Schema.Types.Mixed, default: {} },
        result: { type: Schema.Types.Mixed, default: {} },
        status: {
          type: String,
          enum: ['executed', 'requires_confirmation', 'cancelled', 'error'],
          default: 'executed',
        },
      },
    ],
  },
  { timestamps: true }
);

messageSchema.index({ conversationId: 1, createdAt: 1 });

export const MessageModel = mongoose.models.Message || mongoose.model<MessageDocument>('Message', messageSchema);
