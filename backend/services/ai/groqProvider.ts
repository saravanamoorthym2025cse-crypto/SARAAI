import { env } from '../../config/env.ts';
import type { IMessage, ToolActionLog } from '../../models/Message.ts';
import type { IUser } from '../../models/User.ts';
import { executeAssistantTool, SARA_TOOL_SPECS, type AssistantToolSpec } from './tools.ts';

export const GROQ_SUPPORTED_MODELS = [
  'llama-3.3-70b-versatile',
  'qwen/qwen3.8-27b',
  'llama-3.1-8b-instant',
] as const;

export type GroqSupportedModel = (typeof GROQ_SUPPORTED_MODELS)[number];

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODELS_URL = 'https://api.groq.com/openai/v1/models';
const GROQ_TRANSCRIPTION_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const GROQ_WHISPER_MODEL = 'whisper-large-v3-turbo';

interface ChatMessagePayload {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: {
      name: string;
      arguments: string;
    };
  }>;
}

interface GroqChoiceMessage {
  role?: string;
  content?: string | null;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: {
      name: string;
      arguments: string;
    };
  }>;
}

interface GroqCompletionResponse {
  id?: string;
  model?: string;
  choices?: Array<{
    message?: GroqChoiceMessage;
    finish_reason?: string;
  }>;
  error?: {
    message?: string;
    code?: string;
    type?: string;
  };
}

function buildGroqTools(specs: AssistantToolSpec[]) {
  return specs.map((spec) => ({
    type: 'function' as const,
    function: {
      name: spec.name,
      description: spec.description,
      parameters: {
        type: 'object',
        properties: Object.fromEntries(
          Object.entries(spec.properties).map(([key, prop]) => [
            key,
            prop.type === 'array'
              ? {
                  type: 'array',
                  items: { type: prop.itemsType || 'string' },
                  description: prop.description,
                }
              : {
                  type: prop.type,
                  description: prop.description,
                },
          ])
        ),
        required: spec.required || [],
      },
    },
  }));
}

async function callGroqCompletion(payload: {
  model: string;
  messages: ChatMessagePayload[];
  tools?: ReturnType<typeof buildGroqTools>;
}): Promise<GroqCompletionResponse> {
  const res = await fetch(GROQ_CHAT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.groqApiKey}`,
    },
    body: JSON.stringify({
      model: payload.model,
      messages: payload.messages,
      ...(payload.tools ? { tools: payload.tools, tool_choice: 'auto' } : {}),
      temperature: 0.6,
      max_tokens: 2048,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as GroqCompletionResponse;
  if (!res.ok) {
    const msg = data?.error?.message || `Groq API failed with status ${res.status}`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}

async function fetchAllowedGroqModels(): Promise<string[]> {
  try {
    const res = await fetch(GROQ_MODELS_URL, {
      headers: {
        Authorization: `Bearer ${env.groqApiKey}`,
      },
    });
    if (!res.ok) return [];
    const data = (await res.json().catch(() => ({}))) as { data?: Array<{ id?: string }> };
    const ids = (data.data || [])
      .map((m) => m.id || '')
      .filter(
        (id) =>
          Boolean(id) &&
          !/whisper|guard|tts|orpheus|safeguard|openai\/gpt-oss/i.test(id)
      );
    return ids;
  } catch {
    return [];
  }
}

function isModelBlockedOrUnavailable(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    status === 403 ||
    status === 404 ||
    status === 400 ||
    /blocked at the project level|decommissioned|model_not_found|does not exist|not found|access/i.test(
      msg
    )
  );
}

export async function runGroqChat(params: {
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
  if (!env.groqApiKey) {
    throw new Error('GROQ_API_KEY is not configured in server secrets.');
  }

  const tools = buildGroqTools(SARA_TOOL_SPECS);
  const requested =
    params.model && !/gpt-oss/i.test(params.model) ? params.model : env.groqModel || 'llama-3.3-70b-versatile';
  const candidateModels: string[] = Array.from(
    new Set([requested, ...GROQ_SUPPORTED_MODELS])
  );

  let activeModelIndex = 0;
  let discoveredInjected = false;

  const messages: ChatMessagePayload[] = [
    { role: 'system', content: params.systemInstruction },
    ...params.history.map((m) => ({
      role: (m.role === 'assistant' ? 'assistant' : 'user') as 'assistant' | 'user',
      content: m.content,
    })),
  ];

  const toolActions: ToolActionLog[] = [];
  let finalText = '';
  let loopCount = 0;
  const maxToolLoops = 5;

  while (loopCount < maxToolLoops) {
    loopCount += 1;
    let completion: GroqCompletionResponse;
    const currentModel = candidateModels[activeModelIndex];

    try {
      completion = await callGroqCompletion({
        model: currentModel,
        messages,
        tools,
      });
    } catch (err) {
      if (isModelBlockedOrUnavailable(err)) {
        if (activeModelIndex === candidateModels.length - 1 && !discoveredInjected) {
          discoveredInjected = true;
          const liveModels = await fetchAllowedGroqModels();
          for (const m of liveModels) {
            if (!candidateModels.includes(m)) {
              candidateModels.push(m);
            }
          }
        }
        if (activeModelIndex < candidateModels.length - 1) {
          activeModelIndex += 1;
          loopCount -= 1;
          continue;
        }
      }
      throw err;
    }

    const assistantMessage = completion.choices?.[0]?.message;
    const toolCalls = assistantMessage?.tool_calls;

    if (toolCalls && toolCalls.length > 0) {
      messages.push({
        role: 'assistant',
        content: assistantMessage?.content ?? null,
        tool_calls: toolCalls,
      });

      for (const call of toolCalls) {
        const toolName = call.function?.name || 'unknown';
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = call.function?.arguments ? JSON.parse(call.function.arguments) : {};
        } catch {
          parsedArgs = {};
        }

        const { result, log } = await executeAssistantTool(params.user, toolName, parsedArgs);
        toolActions.push(log);

        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify(result),
        });
      }
      continue;
    }

    finalText = (assistantMessage?.content || '').trim();
    break;
  }

  if (!finalText) {
    finalText = 'I processed your request, though I have nothing further to add.';
  }

  if (params.onToken) {
    const tokens = finalText.match(/\S+\s*/g) || [finalText];
    for (const token of tokens) {
      params.onToken(token);
    }
  }

  return {
    replyText: finalText,
    toolActions,
    modelUsed: candidateModels[activeModelIndex],
  };
}

export async function transcribeWithGroq(base64Audio: string, mimeType: string): Promise<string> {
  if (!env.groqApiKey) {
    throw new Error('GROQ_API_KEY is not configured in server secrets.');
  }

  const ext = mimeType.includes('mp4')
    ? 'mp4'
    : mimeType.includes('ogg')
      ? 'ogg'
      : mimeType.includes('wav')
        ? 'wav'
        : 'webm';

  const buffer = Buffer.from(base64Audio, 'base64');
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimeType || 'audio/webm' }), `voice.${ext}`);
  form.append('model', GROQ_WHISPER_MODEL);
  form.append('response_format', 'json');

  const res = await fetch(GROQ_TRANSCRIPTION_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.groqApiKey}`,
    },
    body: form,
  });

  const data = (await res.json().catch(() => ({}))) as {
    text?: string;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(data?.error?.message || `Groq audio transcription failed with status ${res.status}`);
  }
  return (data.text || '').trim();
}
