import mongoose, { Schema, type Document } from 'mongoose';

export type AIProviderPreference = 'auto' | 'groq' | 'gemini';

export interface UserPreferences {
  assistantName: string;
  aiProvider: AIProviderPreference;
  geminiModel: string;
  groqModel: string;
  voiceName: string;
  speechSpeed: number;
  responseStyle: 'concise' | 'balanced' | 'detailed';
  customSystemPrompt: string;
  themeMode: 'dark' | 'light';
  accentColor: 'blue' | 'purple';
  timezone: string;
  notifications: {
    inApp: boolean;
    browser: boolean;
    email: boolean;
  };
  memoryEnabled: boolean;
}

export interface IUser {
  _id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: 'user' | 'admin';
  avatarUrl?: string;
  preferences: UserPreferences;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserDocument extends Omit<IUser, '_id'>, Document {}

const userSchema = new Schema<UserDocument>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    avatarUrl: { type: String, default: '' },
    preferences: {
      assistantName: { type: String, default: 'SARA', maxlength: 32 },
      aiProvider: { type: String, enum: ['auto', 'groq', 'gemini'], default: 'auto' },
      geminiModel: { type: String, default: 'gemini-2.5-flash', maxlength: 80 },
      groqModel: { type: String, default: 'llama-3.3-70b-versatile', maxlength: 80 },
      voiceName: { type: String, default: 'Zephyr', maxlength: 64 },
      speechSpeed: { type: Number, default: 1.0, min: 0.5, max: 2.0 },
      responseStyle: { type: String, enum: ['concise', 'balanced', 'detailed'], default: 'balanced' },
      customSystemPrompt: { type: String, default: '', maxlength: 2000 },
      themeMode: { type: String, enum: ['dark', 'light'], default: 'dark' },
      accentColor: { type: String, enum: ['blue', 'purple'], default: 'blue' },
      timezone: { type: String, default: 'UTC' },
      notifications: {
        inApp: { type: Boolean, default: true },
        browser: { type: Boolean, default: true },
        email: { type: Boolean, default: false },
      },
      memoryEnabled: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

export const UserModel = mongoose.models.User || mongoose.model<UserDocument>('User', userSchema);
