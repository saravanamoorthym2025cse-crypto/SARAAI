import { GoogleGenAI } from '@google/genai';
import { env } from './env.ts';

function createClient(apiVersion?: 'v1' | 'v1beta') {
  return new GoogleGenAI({
    apiKey: env.geminiApiKey || 'MISSING_GEMINI_API_KEY',
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Primary client for text, reasoning, chat, function calling, and transcription
export const ai = createClient();

// Dedicated v1beta client for Gemini 3.8 TTS (speechConfig / speechMetadata)
export const ttsAi = createClient('v1beta');

// Dedicated v1beta client for Gemini Live API (gemini-4-live) and voices.list
export const liveAi = createClient('v1beta');
