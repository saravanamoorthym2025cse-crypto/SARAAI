import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

// Ephemeral in-memory JWT secret fallback if JWT_SECRET is not provided in environment
const fallbackJwtSecret = crypto.randomBytes(32).toString('hex');

function normalizeGeminiModelEnv(raw?: string): string {
  const normalized = (raw || '').trim().toLowerCase().replace(/\s+/g, '-');
  if (normalized === 'gemini-4-hydrogen' || normalized === 'gemini-3.5-flash-lite' || normalized === 'gemini-2.5-flash') {
    return normalized;
  }
  return 'gemini-2.5-flash';
}

function normalizeGroqModelEnv(raw?: string): string {
  const val = (raw || '').trim();
  if (!val || /gpt-oss/i.test(val)) {
    return 'llama-3.3-70b-versatile';
  }
  return val;
}

export const env = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  appUrl: process.env.APP_URL || 'http://localhost:3000',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: normalizeGeminiModelEnv(process.env.GEMINI_MODEL),
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: normalizeGroqModelEnv(process.env.GROQ_MODEL),
  mongodbUri: process.env.MONGODB_URI || '',
  jwtSecret: process.env.JWT_SECRET || fallbackJwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  emailFrom: process.env.EMAIL_FROM || 'SARA AI <noreply@sara-ai.local>',
};
