import type { IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import {
  InteractionStatus,
  Modality,
  ThinkingLevel,
  type LiveServerMessage,
} from '@google/genai';
import { WebSocketServer, type WebSocket } from 'ws';
import { env } from '../config/env.ts';
import { liveAi } from '../config/gemini.ts';
import { verifyAuthToken } from '../middleware/auth.ts';
import { isGeminiInCooldown, markGeminiRestricted } from './ai/aiService.ts';
import { buildSystemPrompt, buildToolDeclarations, executeAssistantTool } from './geminiService.ts';
import { db } from './store.ts';

export function attachLiveVoiceWebSocket(server: {
  on: (event: string, listener: (req: IncomingMessage, socket: Duplex, head: Buffer) => void) => void;
}): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const url = req.url || '';
    if (!url.startsWith('/ws/live')) {
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', async (clientWs: WebSocket, req: IncomingMessage) => {
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let conversationId: string | null = null;
    let userId: string | null = null;
    let currentInputTranscript = '';
    let currentOutputTranscript = '';

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      const reqUrl = new URL(req.url || '/ws/live', 'http://localhost');
      const token = reqUrl.searchParams.get('token') || '';
      if (!token) {
        safeSend({ type: 'error', message: 'Authentication token required for Live Voice.' });
        clientWs.close(4001, 'Unauthorized');
        return;
      }

      const decoded = verifyAuthToken(token);
      const user = await db.findUserById(decoded.userId);
      if (!user) {
        safeSend({ type: 'error', message: 'User not found.' });
        clientWs.close(4001, 'Unauthorized');
        return;
      }
      userId = user._id;

      if (!env.geminiApiKey) {
        safeSend({
          type: 'error',
          message:
            'Real-Time Live audio requires GEMINI_API_KEY. Switch to Standard Voice mode to converse using Groq or browser speech.',
        });
        clientWs.close(4002, 'Missing Gemini Key');
        return;
      }

      if (user.preferences.aiProvider === 'groq') {
        safeSend({
          type: 'error',
          message:
            'AI Provider is set to Groq. Use Standard Voice mode for Groq voice conversations, or switch to Auto/Gemini for Real-Time Live.',
        });
        clientWs.close(4003, 'Groq Selected');
        return;
      }

      if (isGeminiInCooldown()) {
        safeSend({
          type: 'error',
          message:
            'Gemini Live is currently restricted for this key/region. Use Standard Voice mode powered by Groq + browser speech.',
        });
        clientWs.close(4003, 'Gemini Restricted');
        return;
      }

      const requestedConvId = reqUrl.searchParams.get('conversationId');
      if (requestedConvId) {
        const existing = await db.findConversationById(user._id, requestedConvId);
        if (existing) conversationId = existing._id;
      }
      if (!conversationId) {
        const conv = await db.createConversation({
          userId: user._id,
          title: `Live Voice · ${new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`,
          channel: 'voice',
        });
        conversationId = conv._id;
      }

      const systemInstruction = await buildSystemPrompt(user);
      const voiceName = user.preferences.voiceName || 'Zephyr';

      session = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [{ functionDeclarations: buildToolDeclarations(true) }],
          systemInstruction,
        },
        callbacks: {
          onopen: () => {
            safeSend({ type: 'ready', conversationId, voiceName });
          },
          onmessage: async (message: LiveServerMessage) => {
            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              currentInputTranscript += content.inputTranscription.text;
              safeSend({ type: 'inputTranscript', text: content.inputTranscription.text });
            }

            if (content?.outputTranscription?.text) {
              currentOutputTranscript += content.outputTranscription.text;
              safeSend({ type: 'outputTranscript', text: content.outputTranscription.text });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSend({ type: 'audio', data: part.inlineData.data });
              }
            }

            if (content?.interrupted) {
              safeSend({ type: 'interrupted' });
            }

            if (message.toolCall?.functionCalls?.length) {
              const responses = [];
              for (const call of message.toolCall.functionCalls) {
                const { result, log } = await executeAssistantTool(
                  user,
                  call.name || 'unknown',
                  (call.args || {}) as Record<string, unknown>
                );
                safeSend({ type: 'toolAction', log });
                responses.push({
                  id: call.id,
                  name: call.name,
                  response: result,
                });
              }
              session?.sendToolResponse({ functionResponses: responses });
            }

            const status = content?.interactionStatus;
            if (status === InteractionStatus.IN_PROGRESS) {
              safeSend({ type: 'status', state: 'thinking' });
            } else if (status === InteractionStatus.IDLE) {
              safeSend({ type: 'status', state: 'idle' });
              if (userId && conversationId) {
                if (currentInputTranscript.trim()) {
                  await db.addMessage({
                    userId,
                    conversationId,
                    role: 'user',
                    content: currentInputTranscript.trim(),
                    source: 'voice-live',
                  });
                  currentInputTranscript = '';
                }
                if (currentOutputTranscript.trim()) {
                  await db.addMessage({
                    userId,
                    conversationId,
                    role: 'assistant',
                    content: currentOutputTranscript.trim(),
                    source: 'voice-live',
                  });
                  currentOutputTranscript = '';
                }
              }
            }
          },
          onerror: (err: unknown) => {
            safeSend({
              type: 'error',
              message: err instanceof Error ? err.message : 'Live session encountered an error.',
            });
          },
          onclose: () => {
            safeSend({ type: 'closed' });
          },
        },
      });

      clientWs.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as { audio?: string; text?: string; endTurn?: boolean };
          if (msg.audio && session) {
            session.sendRealtimeInput({
              audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
            });
          } else if (msg.text && session) {
            session.sendRealtimeInput({ text: msg.text });
          }
        } catch {
          // ignore malformed frames
        }
      });

      clientWs.on('close', () => {
        try {
          session?.close();
        } catch {
          // ignore
        }
      });
    } catch (err) {
      markGeminiRestricted(err);
      const raw = err instanceof Error ? err.message : '';
      const friendly = /403|PERMISSION_DENIED|free.?tier/i.test(raw)
        ? 'Gemini Live API access is restricted (403). Please switch to Standard Voice mode (Groq + browser speech).'
        : raw || 'Failed to initialize Gemini Live session.';
      safeSend({
        type: 'error',
        message: friendly,
      });
      clientWs.close();
    }
  });
}
