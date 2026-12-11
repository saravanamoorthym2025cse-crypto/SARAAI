import type { NextFunction, Response } from 'express';
import { z } from 'zod';
import { liveAi } from '../config/gemini.ts';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';
import {
  getProviderStatus,
  runChatTurn,
  synthesizeSpeechWav,
  transcribeAudioBase64,
} from '../services/ai/aiService.ts';
import { executeAssistantTool as execTool } from '../services/ai/tools.ts';
import { db } from '../services/store.ts';

const chatSchema = z.object({
  conversationId: z.string().optional(),
  message: z.string().trim().min(1, 'Message cannot be empty').max(8000),
  stream: z.boolean().optional(),
  source: z.enum(['text', 'voice-standard', 'voice-live']).optional(),
});

const voiceSchema = z.object({
  conversationId: z.string().optional(),
  transcript: z.string().trim().max(8000).optional(),
  audioBase64: z.string().optional(),
  mimeType: z.string().optional(),
  includeTts: z.boolean().optional(),
});

const confirmActionSchema = z.object({
  actionType: z.enum(['deleteTask', 'deleteReminder', 'saveSensitiveMemory']),
  targetId: z.string().optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
});

export async function providers(_req: AuthenticatedRequest, res: Response): Promise<void> {
  res.json(getProviderStatus());
}

export async function chat(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = chatSchema.parse(req.body);
    const user = req.user!;

    let conversationId = parsed.conversationId;
    if (conversationId) {
      const existing = await db.findConversationById(user._id, conversationId);
      if (!existing) throw new AppError(404, 'Conversation not found');
    } else {
      const conv = await db.createConversation({
        userId: user._id,
        title: parsed.message.slice(0, 60) || 'New Conversation',
        channel: parsed.source === 'text' || !parsed.source ? 'chat' : 'voice',
      });
      conversationId = conv._id;
    }

    if (parsed.stream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const sendEvent = (event: string, data: unknown) => {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      sendEvent('meta', { conversationId });

      try {
        const result = await runChatTurn({
          user,
          conversationId,
          userMessage: parsed.message,
          source: parsed.source || 'text',
          onToken: (chunk) => sendEvent('token', { text: chunk }),
        });

        sendEvent('done', {
          conversationId,
          replyText: result.replyText,
          toolActions: result.toolActions,
          userMsgId: result.userMsgId,
          assistantMsgId: result.assistantMsgId,
          providerUsed: result.providerUsed,
          modelUsed: result.modelUsed,
          fallbackReason: result.fallbackReason,
        });
      } catch (streamErr) {
        sendEvent('error', {
          message: streamErr instanceof Error ? streamErr.message : 'AI generation failed.',
        });
      } finally {
        res.end();
      }
      return;
    }

    const result = await runChatTurn({
      user,
      conversationId,
      userMessage: parsed.message,
      source: parsed.source || 'text',
    });

    res.json({
      conversationId,
      reply: result.replyText,
      toolActions: result.toolActions,
      userMsgId: result.userMsgId,
      assistantMsgId: result.assistantMsgId,
      providerUsed: result.providerUsed,
      modelUsed: result.modelUsed,
      fallbackReason: result.fallbackReason,
    });
  } catch (err) {
    next(err);
  }
}

export async function voice(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = voiceSchema.parse(req.body);
    const user = req.user!;
    const providerPref = user.preferences.aiProvider || 'auto';

    let userText = parsed.transcript?.trim() || '';
    if (!userText && parsed.audioBase64) {
      userText = await transcribeAudioBase64(
        parsed.audioBase64,
        parsed.mimeType || 'audio/webm',
        providerPref
      );
    }
    if (!userText) {
      throw new AppError(400, 'Please provide either transcript text or audio input.');
    }

    let conversationId = parsed.conversationId;
    if (conversationId) {
      const existing = await db.findConversationById(user._id, conversationId);
      if (!existing) throw new AppError(404, 'Conversation not found');
    } else {
      const conv = await db.createConversation({
        userId: user._id,
        title: `Voice · ${userText.slice(0, 48)}`,
        channel: 'voice',
      });
      conversationId = conv._id;
    }

    const result = await runChatTurn({
      user,
      conversationId,
      userMessage: userText,
      source: 'voice-standard',
    });

    let audioBase64: string | null = null;
    if (parsed.includeTts !== false) {
      audioBase64 = await synthesizeSpeechWav(
        result.replyText,
        user.preferences.voiceName || 'Zephyr',
        providerPref
      );
    }

    res.json({
      conversationId,
      transcript: userText,
      reply: result.replyText,
      toolActions: result.toolActions,
      providerUsed: result.providerUsed,
      modelUsed: result.modelUsed,
      fallbackReason: result.fallbackReason,
      audioBase64,
      audioMimeType: audioBase64 ? 'audio/wav' : null,
    });
  } catch (err) {
    next(err);
  }
}

export async function getConversations(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
    const conversations = await db.listConversations(req.userId!, search);
    res.json({ conversations });
  } catch (err) {
    next(err);
  }
}

export async function getConversation(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = String(req.params.id || '');
    const conversation = await db.findConversationById(req.userId!, id);
    if (!conversation) {
      throw new AppError(404, 'Conversation not found');
    }
    const messages = await db.listMessages(req.userId!, id);
    res.json({ conversation, messages });
  } catch (err) {
    next(err);
  }
}

export async function deleteConversation(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = String(req.params.id || '');
    const deleted = await db.deleteConversation(req.userId!, id);
    if (!deleted) {
      throw new AppError(404, 'Conversation not found');
    }
    res.json({ ok: true, id });
  } catch (err) {
    next(err);
  }
}

export async function confirmAction(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = confirmActionSchema.parse(req.body);
    const user = req.user!;

    if (parsed.actionType === 'deleteTask' && parsed.targetId) {
      const { result } = await execTool(user, 'deleteTask', {
        taskId: parsed.targetId,
        confirmed: true,
      });
      res.json(result);
      return;
    }

    if (parsed.actionType === 'deleteReminder' && parsed.targetId) {
      const { result } = await execTool(user, 'deleteReminder', {
        reminderId: parsed.targetId,
        confirmed: true,
      });
      res.json(result);
      return;
    }

    if (parsed.actionType === 'saveSensitiveMemory' && parsed.payload) {
      const { result } = await execTool(user, 'saveMemory', {
        ...parsed.payload,
        isSensitive: true,
        userConfirmed: true,
      });
      res.json(result);
      return;
    }

    throw new AppError(400, 'Invalid confirmation payload');
  } catch (err) {
    next(err);
  }
}

export async function listVoices(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const defaultVoices = [
    { id: 'Zephyr', display_name: 'Zephyr', gender: 'female', description: 'Warm, poised neural assistant' },
    { id: 'Kore', display_name: 'Kore', gender: 'female', description: 'Clear, crisp and expressive' },
    { id: 'Puck', display_name: 'Puck', gender: 'male', description: 'Energetic and conversational' },
    { id: 'Charon', display_name: 'Charon', gender: 'male', description: 'Calm, authoritative and steady' },
    { id: 'Fenrir', display_name: 'Fenrir', gender: 'male', description: 'Deep, resonant studio voice' },
  ];
  try {
    const { voices = [] } = await liveAi.voices.list({ type: ['prebuilt'], page_size: 25 });
    if (voices.length > 0) {
      res.json({
        voices: voices.map((v) => ({
          id: v.id,
          display_name: v.display_name || v.id,
          gender: v.gender || 'neutral',
          description: v.description || '',
        })),
      });
      return;
    }
  } catch {
    // Fallback to curated prebuilt voices if offline or quota-limited
  }
  res.json({ voices: defaultVoices });
}
