import { ThinkingLevel, type Content, type GenerateContentResponse, type Part } from '@google/genai';
import { env } from '../../config/env.ts';
import { ai, ttsAi } from '../../config/gemini.ts';
import type { IMessage, ToolActionLog } from '../../models/Message.ts';
import type { IUser } from '../../models/User.ts';
import { buildGeminiToolDeclarations, executeAssistantTool } from './tools.ts';

export const GEMINI_SUPPORTED_MODELS = [
  'gemini-2.5-flash',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
] as const;

export type GeminiSupportedModel = (typeof GEMINI_SUPPORTED_MODELS)[number];

export const GEMINI_CHAT_MODEL: GeminiSupportedModel = 'gemini-2.5-flash';

function resolveGeminiModel(requested?: string): GeminiSupportedModel {
  if (requested === 'gemini-4-hydrogen') return 'gemini-4-hydrogen';
  if (requested === 'gemini-3.5-flash-lite') return 'gemini-3.5-flash-lite';
  return 'gemini-2.5-flash';
}

function buildGeminiThinkingConfig(model: GeminiSupportedModel) {
  // thinkingLevel is only supported on Gemini 3 and Gemini 4 series models.
  // Do not pass thinkingConfig to gemini-2.5-flash.
  if (model === 'gemini-4-hydrogen') {
    return { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } };
  }
  return {};
}

async function runSingleGeminiModel(params: {
  model: GeminiSupportedModel;
  user: IUser;
  history: IMessage[];
  systemInstruction: string;
  onToken?: (chunk: string) => void;
}): Promise<{
  replyText: string;
  toolActions: ToolActionLog[];
  modelUsed: string;
}> {
  const { model, user, history, systemInstruction, onToken } = params;
  const contents: Content[] = history.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const tools = [{ functionDeclarations: buildGeminiToolDeclarations(false) }];
  const toolActions: ToolActionLog[] = [];
  const thinkingCfg = buildGeminiThinkingConfig(model);

  let finalText = '';
  let loopCount = 0;
  const maxToolLoops = 5;

  while (loopCount < maxToolLoops) {
    loopCount += 1;
    const response: GenerateContentResponse = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        tools,
        ...thinkingCfg,
      },
    });

    const candidateContent = response.candidates?.[0]?.content;
    const functionCalls = response.functionCalls;

    if (functionCalls && functionCalls.length > 0 && candidateContent) {
      contents.push(candidateContent);
      const responseParts: Part[] = [];

      for (const call of functionCalls) {
        const toolName = call.name || 'unknown';
        const args = (call.args || {}) as Record<string, unknown>;
        const { result, log } = await executeAssistantTool(user, toolName, args);
        toolActions.push(log);

        responseParts.push({
          functionResponse: {
            id: call.id,
            name: toolName,
            response: result,
          },
        });
      }

      contents.push({ role: 'user', parts: responseParts });
      continue;
    }

    finalText = (response.text || '').trim();
    break;
  }

  if (!finalText) {
    const stream = await ai.models.generateContentStream({
      model,
      contents,
      config: { systemInstruction, ...thinkingCfg },
    });
    for await (const chunk of stream) {
      const piece = chunk.text || '';
      if (piece) {
        finalText += piece;
        onToken?.(piece);
      }
    }
  } else if (onToken) {
    const tokens = finalText.match(/\S+\s*/g) || [finalText];
    for (const token of tokens) {
      onToken(token);
    }
  }

  if (!finalText) {
    finalText = 'I processed your request, though I have nothing further to add.';
  }

  return {
    replyText: finalText,
    toolActions,
    modelUsed: model,
  };
}

export async function runGeminiChat(params: {
  user: IUser;
  history: IMessage[];
  systemInstruction: string;
  model?: string;
  onToken?: (chunk: string) => void;
}): Promise<{
  replyText: string;
  toolActions: ToolActionLog[];
  modelUsed: string;
}> {
  if (!env.geminiApiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }

  const primary = resolveGeminiModel(params.model);
  const candidates: GeminiSupportedModel[] = Array.from(
    new Set<GeminiSupportedModel>([primary, 'gemini-2.5-flash', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'])
  );

  let lastError: unknown = null;
  for (let idx = 0; idx < candidates.length; idx++) {
    const model = candidates[idx];
    try {
      return await runSingleGeminiModel({
        model,
        user: params.user,
        history: params.history,
        systemInstruction: params.systemInstruction,
        onToken: params.onToken,
      });
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Do not silently mask key/access restriction errors (403/400 API_KEY_INVALID)
      if (/403|PERMISSION_DENIED|API_KEY_INVALID|free.?tier.*not available/i.test(msg)) {
        throw err;
      }
      // If a specific Gemini model ID is unavailable or rate-limited, try the next supported Gemini model
      if (idx < candidates.length - 1 && /404|NOT_FOUND|429|RESOURCE_EXHAUSTED|quota|rate/i.test(msg)) {
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Gemini request failed.');
}

export async function transcribeWithGemini(base64Audio: string, mimeType: string): Promise<string> {
  if (!env.geminiApiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  const models = ['gemini-3.5-transcribe', 'gemini-2.5-flash'];
  let lastError: unknown = null;
  for (let i = 0; i < models.length; i++) {
    try {
      const response = await ai.models.generateContent({
        model: models[i],
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mimeType || 'audio/webm',
                data: base64Audio,
              },
            },
            { text: 'Transcribe this spoken user command accurately without extra commentary.' },
          ],
        },
      });
      return (response.text || '').trim();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (i < models.length - 1 && /404|NOT_FOUND/i.test(msg)) {
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Audio transcription failed.');
}

export async function synthesizeWithGemini(text: string, voiceName = 'Zephyr'): Promise<string | null> {
  if (!env.geminiApiKey || !text.trim()) {
    return null;
  }
  const cleanText = text
    .replace(/```[\s\S]*?```/g, 'Code block omitted.')
    .replace(/[*_#`~>]/g, '')
    .slice(0, 1200);

  const response = await ttsAi.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: cleanText,
            speechMetadata: {
              style: 'Clear, warm, poised personal AI assistant',
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: voiceName || 'Zephyr' },
        },
      },
    },
  });

  return response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data ?? null;
}
