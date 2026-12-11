import { env } from '../../config/env.ts';
import { AppError } from '../../middleware/errorHandler.ts';
import type { ToolActionLog } from '../../models/Message.ts';
import type { AIProviderPreference, IUser } from '../../models/User.ts';
import { db } from '../store.ts';
import {
  GEMINI_SUPPORTED_MODELS,
  runGeminiChat,
  synthesizeWithGemini,
  transcribeWithGemini,
} from './geminiProvider.ts';
import { GROQ_SUPPORTED_MODELS, runGroqChat, transcribeWithGroq } from './groqProvider.ts';
import { buildSystemPrompt } from './tools.ts';

export type ActiveAIProvider = 'groq' | 'gemini';

let geminiCooldownUntil = 0;

export function isGeminiInCooldown(): boolean {
  return Date.now() < geminiCooldownUntil;
}

export function resetProviderCooldowns(): void {
  geminiCooldownUntil = 0;
}

export function markGeminiRestricted(err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err);
  if (/403|PERMISSION_DENIED|free.?tier.*not available|not available in your country|billing|API_KEY_INVALID/i.test(msg)) {
    geminiCooldownUntil = Date.now() + 60 * 60_000;
  } else if (/429|RESOURCE_EXHAUSTED|quota|rate|not configured|404/i.test(msg)) {
    geminiCooldownUntil = Date.now() + 5 * 60_000;
  }
}

function toFriendlyProviderError(err: unknown, provider?: ActiveAIProvider): AppError {
  const raw = err instanceof Error ? err.message : String(err);

  if (/not configured/i.test(raw)) {
    return new AppError(503, raw);
  }
  if (/API_KEY_INVALID/i.test(raw)) {
    return new AppError(400, 'API key appears invalid. Please verify your server secrets.');
  }
  if (/403|PERMISSION_DENIED|free.?tier.*not available|not available in your country/i.test(raw)) {
    return new AppError(
      403,
      provider === 'gemini'
        ? 'Gemini API access is restricted for this key or region (403). Use Groq or Auto mode in Settings.'
        : 'AI provider access was denied (403). Please verify your API key in Settings > Secrets.'
    );
  }
  if (/429|RESOURCE_EXHAUSTED|quota|rate/i.test(raw)) {
    return new AppError(429, 'AI provider rate limit or quota exceeded (429). Please retry shortly.');
  }
  return new AppError(502, raw.replace(/\{[\s\S]*\}/g, '').trim() || 'AI provider request failed.');
}

export function getProviderStatus() {
  return {
    geminiConfigured: Boolean(env.geminiApiKey),
    groqConfigured: Boolean(env.groqApiKey),
    geminiInCooldown: isGeminiInCooldown(),
    defaultGeminiModel: env.geminiModel,
    supportedGeminiModels: [...GEMINI_SUPPORTED_MODELS],
    defaultGroqModel: env.groqModel,
    supportedGroqModels: [...GROQ_SUPPORTED_MODELS],
  };
}

function resolveProviderOrder(preference: AIProviderPreference): ActiveAIProvider[] {
  const hasGroq = Boolean(env.groqApiKey);
  const hasGemini = Boolean(env.geminiApiKey);

  if (preference === 'groq') {
    return hasGroq ? ['groq'] : hasGemini ? ['gemini'] : ['groq'];
  }
  if (preference === 'gemini') {
    return hasGemini ? ['gemini'] : hasGroq ? ['groq'] : ['gemini'];
  }

  // 'auto' mode: prioritize Groq when GROQ_API_KEY is configured, falling back to Gemini if available.
  if (hasGroq && hasGemini) {
    return isGeminiInCooldown() ? ['groq'] : ['groq', 'gemini'];
  }
  if (hasGroq) return ['groq'];
  if (hasGemini) return ['gemini'];
  return ['groq', 'gemini'];
}

export async function runChatTurn(params: {
  user: IUser;
  conversationId: string;
  userMessage: string;
  source?: 'text' | 'voice-standard' | 'voice-live';
  onToken?: (chunk: string) => void;
}): Promise<{
  replyText: string;
  toolActions: ToolActionLog[];
  userMsgId: string;
  assistantMsgId: string;
  providerUsed: ActiveAIProvider;
  modelUsed: string;
  fallbackReason?: string;
}> {
  const { user, conversationId, userMessage, source = 'text', onToken } = params;

  if (!env.geminiApiKey && !env.groqApiKey) {
    throw new AppError(
      503,
      'No AI provider is configured. Set GROQ_API_KEY or GEMINI_API_KEY in Settings > Secrets.'
    );
  }

  const userMsg = await db.addMessage({
    userId: user._id,
    conversationId,
    role: 'user',
    content: userMessage,
    source,
  });

  const allMessages = await db.listMessages(user._id, conversationId);
  const recentMessages = allMessages.slice(-20);
  const systemInstruction = await buildSystemPrompt(user);

  const preference: AIProviderPreference = user.preferences.aiProvider || 'auto';
  const order = resolveProviderOrder(preference);

  let lastError: unknown = null;
  let lastProvider: ActiveAIProvider = order[0];
  let fallbackReason: string | undefined;

  for (let i = 0; i < order.length; i++) {
    const provider = order[i];
    lastProvider = provider;
    try {
      const result =
        provider === 'groq'
          ? await runGroqChat({
              user,
              history: recentMessages,
              systemInstruction,
              model: user.preferences.groqModel || env.groqModel,
              onToken,
            })
          : await runGeminiChat({
              user,
              history: recentMessages,
              systemInstruction,
              model: user.preferences.geminiModel || env.geminiModel,
              onToken,
            });

      const assistantMsg = await db.addMessage({
        userId: user._id,
        conversationId,
        role: 'assistant',
        content: result.replyText,
        source,
        providerUsed: provider,
        modelUsed: result.modelUsed,
        toolActions: result.toolActions,
      });

      return {
        replyText: result.replyText,
        toolActions: result.toolActions,
        userMsgId: userMsg._id,
        assistantMsgId: assistantMsg._id,
        providerUsed: provider,
        modelUsed: result.modelUsed,
        fallbackReason,
      };
    } catch (err) {
      lastError = err;
      if (provider === 'gemini') {
        markGeminiRestricted(err);
      }
      if (i < order.length - 1) {
        fallbackReason = `${provider} unavailable; switched to ${order[i + 1]}.`;
        console.log(`[AI Service] ${fallbackReason}`);
        continue;
      }
    }
  }

  throw toFriendlyProviderError(lastError, lastProvider);
}

export async function transcribeAudioBase64(
  base64Audio: string,
  mimeType: string,
  preference: AIProviderPreference = 'auto'
): Promise<string> {
  const order = resolveProviderOrder(preference);
  let lastError: unknown = null;
  let lastProvider: ActiveAIProvider = order[0];

  for (const provider of order) {
    lastProvider = provider;
    try {
      if (provider === 'groq') {
        return await transcribeWithGroq(base64Audio, mimeType);
      }
      return await transcribeWithGemini(base64Audio, mimeType);
    } catch (err) {
      lastError = err;
      if (provider === 'gemini') {
        markGeminiRestricted(err);
      }
    }
  }

  throw toFriendlyProviderError(lastError, lastProvider);
}

export async function synthesizeSpeechWav(
  text: string,
  voiceName = 'Zephyr',
  preference: AIProviderPreference = 'auto'
): Promise<string | null> {
  if (preference === 'groq' || !env.geminiApiKey || isGeminiInCooldown()) {
    return null;
  }

  try {
    return await synthesizeWithGemini(text, voiceName);
  } catch (err) {
    markGeminiRestricted(err);
    console.log('[TTS] Using browser SpeechSynthesis fallback.');
    return null;
  }
}
