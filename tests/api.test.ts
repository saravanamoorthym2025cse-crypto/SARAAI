import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../server.ts';
import { executeAssistantTool } from '../backend/services/geminiService.ts';
import { processDueReminders } from '../backend/services/reminderScheduler.ts';
import { db } from '../backend/services/store.ts';

let server: http.Server;
let baseUrl = '';

before(async () => {
  const app = await createApp();
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind test server');
  }
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

async function apiFetch(path: string, options: RequestInit & { token?: string } = {}) {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (options.token) {
    headers.set('Authorization', `Bearer ${options.token}`);
  }
  const res = await fetch(`${baseUrl}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

describe('SARA AI Backend Integration Suite', () => {
  const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const userAEmail = `usera-${uniqueSuffix}@example.com`;
  const userBEmail = `userb-${uniqueSuffix}@example.com`;
  let tokenA = '';
  let tokenB = '';
  let userAId = '';
  let createdTaskId = '';
  let createdReminderId = '';
  let createdMemoryId = '';

  it('rejects unauthenticated requests to protected routes', async () => {
    const res = await apiFetch('/api/tasks');
    assert.equal(res.status, 401);
  });

  it('registers User A and User B with hashed passwords and returns JWT', async () => {
    const resA = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Alice Architect',
        email: userAEmail,
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(resA.status, 201);
    assert.ok(resA.data.token);
    assert.equal(resA.data.user.email, userAEmail);
    assert.equal(resA.data.user.passwordHash, undefined);
    tokenA = resA.data.token;
    userAId = resA.data.user._id;

    const resB = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Bob Reviewer',
        email: userBEmail,
        password: 'AnotherPassword123!',
      }),
    });
    assert.equal(resB.status, 201);
    tokenB = resB.data.token;
  });

  it('prevents duplicate registration and logs in existing user', async () => {
    const dup = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Alice Duplicate',
        email: userAEmail,
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(dup.status, 409);

    const loginRes = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: userAEmail,
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.data.token);
  });

  it('creates, reads, updates, and isolates tasks per user', async () => {
    const createRes = await apiFetch('/api/tasks', {
      method: 'POST',
      token: tokenA,
      body: JSON.stringify({
        title: 'Finish DBMS Assignment',
        category: 'College',
        priority: 'High',
        dueDate: new Date(Date.now() + 86_400_000).toISOString(),
      }),
    });
    assert.equal(createRes.status, 201);
    createdTaskId = createRes.data.task._id;

    // User B must not be able to update or see User A's task
    const crossUpdate = await apiFetch(`/api/tasks/${createdTaskId}`, {
      method: 'PUT',
      token: tokenB,
      body: JSON.stringify({ status: 'completed' }),
    });
    assert.equal(crossUpdate.status, 404);

    const updateRes = await apiFetch(`/api/tasks/${createdTaskId}`, {
      method: 'PUT',
      token: tokenA,
      body: JSON.stringify({ status: 'completed' }),
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.task.status, 'completed');
  });

  it('creates, snoozes, and triggers due reminders via backend scheduler', async () => {
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    const createRem = await apiFetch('/api/reminders', {
      method: 'POST',
      token: tokenA,
      body: JSON.stringify({
        title: 'Daily Standup',
        remindAt: pastIso,
        recurrence: 'daily',
      }),
    });
    assert.equal(createRem.status, 201);
    createdReminderId = createRem.data.reminder._id;

    const triggeredCount = await processDueReminders();
    assert.ok(triggeredCount >= 1);

    const notifsRes = await apiFetch('/api/profile/notifications', { token: tokenA });
    assert.equal(notifsRes.status, 200);
    assert.ok(notifsRes.data.notifications.some((n: { title: string }) => n.title === 'Daily Standup'));
    assert.equal(notifsRes.data.emailNotifications.configured, false);
    assert.equal(notifsRes.data.emailNotifications.message, 'Email notifications are not configured.');

    const snoozeRes = await apiFetch(`/api/reminders/${createdReminderId}`, {
      method: 'PUT',
      token: tokenA,
      body: JSON.stringify({ snoozeMinutes: 15 }),
    });
    assert.equal(snoozeRes.status, 200);
    assert.equal(snoozeRes.data.reminder.status, 'snoozed');
  });

  it('enforces AI tool confirmation guard on destructive delete and sensitive memory', async () => {
    const userA = await db.findUserById(userAId);
    assert.ok(userA);

    const unconfirmedDelete = await executeAssistantTool(userA, 'deleteTask', {
      taskId: createdTaskId,
      confirmed: false,
    });
    assert.equal(unconfirmedDelete.log.status, 'requires_confirmation');
    assert.equal(unconfirmedDelete.result.requiresConfirmation, true);

    const sensitiveSave = await executeAssistantTool(userA, 'saveMemory', {
      title: 'Bank PIN',
      content: 'My bank PIN is 4321',
      isSensitive: true,
      userConfirmed: false,
    });
    assert.equal(sensitiveSave.log.status, 'requires_confirmation');
  });

  it('manages personal memory and profile updates', async () => {
    const memRes = await apiFetch('/api/memory', {
      method: 'POST',
      token: tokenA,
      body: JSON.stringify({
        title: 'Editor Preference',
        content: 'Prefers dark mode and TypeScript strict mode',
        category: 'Personal preferences',
        tags: ['typescript', 'ui'],
      }),
    });
    assert.equal(memRes.status, 201);
    createdMemoryId = memRes.data.memory._id;

    const listMem = await apiFetch('/api/memory?search=TypeScript', { token: tokenA });
    assert.equal(listMem.status, 200);
    assert.equal(listMem.data.memories.length, 1);

    const profRes = await apiFetch('/api/profile', {
      method: 'PUT',
      token: tokenA,
      body: JSON.stringify({
        preferences: {
          assistantName: 'JARVIS',
          responseStyle: 'concise',
          aiProvider: 'auto',
          groqModel: 'llama-3.3-70b-versatile',
          geminiModel: 'gemini-2.5-flash',
          notifications: {
            inApp: true,
            browser: true,
            email: true,
          },
        },
      }),
    });
    assert.equal(profRes.status, 200);
    assert.equal(profRes.data.user.preferences.assistantName, 'JARVIS');
    assert.equal(profRes.data.user.preferences.aiProvider, 'auto');
    assert.equal(profRes.data.user.preferences.groqModel, 'llama-3.3-70b-versatile');
    assert.equal(profRes.data.user.preferences.geminiModel, 'gemini-2.5-flash');
    assert.equal(profRes.data.user.preferences.notifications.inApp, true);
    assert.equal(profRes.data.user.preferences.notifications.email, false);
    assert.equal(profRes.data.emailNotifications.configured, false);
    assert.equal(profRes.data.emailNotifications.message, 'Email notifications are not configured.');
    assert.equal('smtpUser' in profRes.data, false);
    assert.equal('smtpPass' in profRes.data, false);

    const providersRes = await apiFetch('/api/ai/providers', { token: tokenA });
    assert.equal(providersRes.status, 200);
    assert.equal(providersRes.data.defaultGroqModel, 'llama-3.3-70b-versatile');
    assert.ok(Array.isArray(providersRes.data.supportedGroqModels));
    assert.ok(providersRes.data.supportedGroqModels.includes('llama-3.3-70b-versatile'));
    assert.ok(providersRes.data.supportedGroqModels.includes('qwen/qwen3.8-27b'));
    assert.ok(providersRes.data.supportedGroqModels.includes('llama-3.1-8b-instant'));
    assert.equal(providersRes.data.supportedGroqModels.includes('openai/gpt-oss-120b'), false);
    assert.equal(providersRes.data.defaultGeminiModel, 'gemini-2.5-flash');
    assert.ok(Array.isArray(providersRes.data.supportedGeminiModels));
    assert.ok(providersRes.data.supportedGeminiModels.includes('gemini-2.5-flash'));
    assert.ok(providersRes.data.supportedGeminiModels.includes('gemini-4-hydrogen'));
    assert.ok(providersRes.data.supportedGeminiModels.includes('gemini-3.5-flash-lite'));
  });

  it('prioritizes Groq in Auto mode, executes tool calls, and falls back across allowed Groq models', async () => {
    const { env } = await import('../backend/config/env.ts');
    const prevGroqKey = env.groqApiKey;
    const prevGeminiKey = env.geminiApiKey;
    env.groqApiKey = 'test-groq-key';
    env.geminiApiKey = 'test-gemini-key';

    const originalFetch = globalThis.fetch;
    let groqCalls = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('https://api.groq.com/openai/v1/chat/completions')) {
        groqCalls += 1;
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        assert.notEqual(body.model, 'openai/gpt-oss-120b');

        if (groqCalls === 1) {
          // Simulate first model blocked at project level -> should auto-fallback to next supported Groq model
          return new Response(
            JSON.stringify({
              error: { message: `The model ${body.model} is blocked at the project level.` },
            }),
            { status: 403, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (groqCalls === 2) {
          return new Response(
            JSON.stringify({
              model: body.model,
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: null,
                    tool_calls: [
                      {
                        id: 'call_groq_1',
                        type: 'function',
                        function: {
                          name: 'createTask',
                          arguments: JSON.stringify({
                            title: 'Verify Groq Multi-Provider Pipeline',
                            category: 'Work',
                            priority: 'High',
                          }),
                        },
                      },
                    ],
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        return new Response(
          JSON.stringify({
            model: body.model,
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: 'Added "Verify Groq Multi-Provider Pipeline" to your Work tasks.',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return originalFetch(input, init);
    }) as typeof fetch;

    try {
      const chatRes = await apiFetch('/api/ai/chat', {
        method: 'POST',
        token: tokenA,
        body: JSON.stringify({
          message: 'Add a high priority Work task to Verify Groq Multi-Provider Pipeline',
          stream: false,
        }),
      });
      assert.equal(chatRes.status, 200);
      assert.equal(chatRes.data.providerUsed, 'groq');
      assert.equal(chatRes.data.modelUsed, 'qwen/qwen3.8-27b');
      assert.equal(chatRes.data.toolActions[0].toolName, 'createTask');
      assert.equal(chatRes.data.toolActions[0].status, 'executed');

      const createdByToolId = chatRes.data.toolActions[0].result.task._id;
      await apiFetch(`/api/tasks/${createdByToolId}`, { method: 'DELETE', token: tokenA });
      await apiFetch(`/api/ai/conversations/${chatRes.data.conversationId}`, {
        method: 'DELETE',
        token: tokenA,
      });
    } finally {
      globalThis.fetch = originalFetch;
      env.groqApiKey = prevGroqKey;
      env.geminiApiKey = prevGeminiKey;
    }
  });

  it('executes Gemini 2.5 Flash chat with tool calling and surfaces clear restriction errors', async () => {
    const { env } = await import('../backend/config/env.ts');
    const { ai } = await import('../backend/config/gemini.ts');
    const { resetProviderCooldowns } = await import('../backend/services/ai/aiService.ts');
    const prevGeminiKey = env.geminiApiKey;
    env.geminiApiKey = 'test-gemini-key';
    resetProviderCooldowns();

    await apiFetch('/api/profile', {
      method: 'PUT',
      token: tokenA,
      body: JSON.stringify({ preferences: { aiProvider: 'gemini' } }),
    });

    const originalGenerateContent = ai.models.generateContent.bind(ai.models);
    let geminiTurn = 0;

    (ai.models as unknown as { generateContent: (...args: unknown[]) => Promise<unknown> }).generateContent =
      async () => {
        geminiTurn += 1;
        if (geminiTurn === 1) {
          return {
            candidates: [
              {
                content: {
                  role: 'model',
                  parts: [
                    {
                      functionCall: {
                        id: 'call_gem_1',
                        name: 'createTask',
                        args: {
                          title: 'Review Gemini Architecture',
                          category: 'Projects',
                          priority: 'High',
                        },
                      },
                    },
                  ],
                },
              },
            ],
            functionCalls: [
              {
                id: 'call_gem_1',
                name: 'createTask',
                args: {
                  title: 'Review Gemini Architecture',
                  category: 'Projects',
                  priority: 'High',
                },
              },
            ],
            text: '',
          };
        }
        if (geminiTurn === 2) {
          return {
            candidates: [
              {
                content: {
                  role: 'model',
                  parts: [{ text: 'I have added "Review Gemini Architecture" to your Projects tasks.' }],
                },
              },
            ],
            functionCalls: undefined,
            text: 'I have added "Review Gemini Architecture" to your Projects tasks.',
          };
        }
        throw new Error('{"error":{"code":403,"message":"PERMISSION_DENIED: Gemini API free tier is not available"}}');
      };

    try {
      const chatRes = await apiFetch('/api/ai/chat', {
        method: 'POST',
        token: tokenA,
        body: JSON.stringify({
          message: 'Add a high priority project task to Review Gemini Architecture',
          stream: false,
        }),
      });
      assert.equal(chatRes.status, 200);
      assert.equal(chatRes.data.providerUsed, 'gemini');
      assert.equal(chatRes.data.modelUsed, 'gemini-2.5-flash');
      assert.ok(chatRes.data.reply.includes('Review Gemini Architecture'));
      assert.equal(chatRes.data.toolActions[0].toolName, 'createTask');
      assert.equal(chatRes.data.toolActions[0].status, 'executed');

      const convRes = await apiFetch(`/api/ai/conversations/${chatRes.data.conversationId}`, {
        token: tokenA,
      });
      assert.equal(convRes.status, 200);
      assert.equal(convRes.data.messages.length, 2);
      assert.equal(convRes.data.messages[1].providerUsed, 'gemini');

      // Verify clear error propagation on Gemini 403 access restriction
      const restrictedRes = await apiFetch('/api/ai/chat', {
        method: 'POST',
        token: tokenA,
        body: JSON.stringify({
          conversationId: chatRes.data.conversationId,
          message: 'Hello again',
          stream: false,
        }),
      });
      assert.equal(restrictedRes.status, 403);
      assert.ok(String(restrictedRes.data.error).includes('403'));

      // Clean up the created conversation and task
      const createdByToolId = chatRes.data.toolActions[0].result.task._id;
      await apiFetch(`/api/tasks/${createdByToolId}`, { method: 'DELETE', token: tokenA });
      await apiFetch(`/api/ai/conversations/${chatRes.data.conversationId}`, {
        method: 'DELETE',
        token: tokenA,
      });
    } finally {
      (ai.models as unknown as { generateContent: typeof originalGenerateContent }).generateContent =
        originalGenerateContent;
      env.geminiApiKey = prevGeminiKey;
      resetProviderCooldowns();
      await apiFetch('/api/profile', {
        method: 'PUT',
        token: tokenA,
        body: JSON.stringify({ preferences: { aiProvider: 'auto' } }),
      });
    }
  });

  it('falls back to local-store cleanly when MongoDB is unreachable', async () => {
    const { env } = await import('../backend/config/env.ts');
    const { connectDB, isMongoConnected } = await import('../backend/config/db.ts');
    const prevUri = env.mongodbUri;
    env.mongodbUri = 'mongodb://127.0.0.1:27999/unreachable_test?serverSelectionTimeoutMS=250';
    try {
      const mode = await connectDB();
      assert.equal(mode, 'local-store');
      assert.equal(isMongoConnected(), false);
    } finally {
      env.mongodbUri = prevUri;
    }
  });

  it('cleans up created resources', async () => {
    const delTask = await apiFetch(`/api/tasks/${createdTaskId}`, { method: 'DELETE', token: tokenA });
    assert.equal(delTask.status, 200);
    const delRem = await apiFetch(`/api/reminders/${createdReminderId}`, { method: 'DELETE', token: tokenA });
    assert.equal(delRem.status, 200);
    const delMem = await apiFetch(`/api/memory/${createdMemoryId}`, { method: 'DELETE', token: tokenA });
    assert.equal(delMem.status, 200);
  });
});
