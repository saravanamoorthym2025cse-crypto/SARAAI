import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  Mic,
  Plus,
  Search,
  Send,
  Trash2,
  Volume2,
  Wrench,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal.tsx';
import { MarkdownRenderer } from '../components/MarkdownRenderer.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import type { useVoiceAssistant } from '../hooks/useVoiceAssistant.ts';
import { api } from '../services/api.ts';
import type {
  AIProviderPreference,
  ConversationItem,
  MessageItem,
  ToolActionLog,
} from '../types/index.ts';

interface ChatPageProps {
  assistantName: string;
  aiProvider: AIProviderPreference;
  initialConversationId?: string;
  voice: ReturnType<typeof useVoiceAssistant>;
  onChangeProvider: (provider: AIProviderPreference) => Promise<void>;
  onDataMutated: () => Promise<void>;
}

export function ChatPage({
  assistantName,
  aiProvider,
  initialConversationId,
  voice,
  onChangeProvider,
  onDataMutated,
}: ChatPageProps) {
  const { pushToast } = useToast();

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [search, setSearch] = useState('');
  const [activeId, setActiveId] = useState<string | undefined>(initialConversationId);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [input, setInput] = useState('');
  const [streamingText, setStreamingText] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [handledConfirmations, setHandledConfirmations] = useState<Record<string, string>>({});

  const endRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = useCallback(async (query?: string) => {
    try {
      const res = await api.ai.listConversations(query);
      setConversations(Array.isArray(res?.conversations) ? res.conversations : []);
    } catch (err) {
      pushToast({
        title: 'Failed to load conversations',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  }, [pushToast]);

  const loadMessages = useCallback(async (id: string) => {
    try {
      const res = await api.ai.getConversation(id);
      setMessages(Array.isArray(res?.messages) ? res.messages : []);
    } catch (err) {
      pushToast({
        title: 'Could not load chat history',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  }, [pushToast]);

  useEffect(() => {
    void loadConversations(search);
  }, [loadConversations, search]);

  useEffect(() => {
    if (initialConversationId) {
      setActiveId(initialConversationId);
    }
  }, [initialConversationId]);

  useEffect(() => {
    if (activeId) {
      void loadMessages(activeId);
    } else {
      setMessages([]);
    }
  }, [activeId, loadMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  const handleSend = async (e?: FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || sending) return;

    setSending(true);
    setChatError(null);
    setInput('');
    setStreamingText('');

    const tempUserMsg: MessageItem = {
      _id: `temp-u-${Date.now()}`,
      conversationId: activeId || 'pending',
      userId: 'me',
      role: 'user',
      content: text,
      source: 'text',
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    let resolvedConvId = activeId;
    let accumulated = '';

    try {
      await api.ai.streamChat(
        { conversationId: activeId, message: text, source: 'text' },
        {
          onMeta: (meta) => {
            resolvedConvId = meta.conversationId;
            setActiveId(meta.conversationId);
          },
          onToken: (tok) => {
            accumulated += tok;
            setStreamingText(accumulated);
          },
          onDone: async (done) => {
            setStreamingText('');
            resolvedConvId = done.conversationId;
            setActiveId(done.conversationId);
            if (done.fallbackReason) {
              pushToast({
                title: 'AI Provider Switched',
                message: done.fallbackReason,
                variant: 'info',
              });
            }
            await loadMessages(done.conversationId);
            await loadConversations(search);
            await onDataMutated();
          },
        }
      );
    } catch (err) {
      setStreamingText('');
      const errMessage = err instanceof Error ? err.message : 'Unable to send message.';
      setChatError(errMessage);
      pushToast({
        title: 'AI Service Error',
        message: errMessage,
        variant: 'error',
      });
      if (resolvedConvId) {
        await loadMessages(resolvedConvId);
      }
    } finally {
      setSending(false);
    }
  };

  const handleConfirmTool = async (key: string, log: ToolActionLog) => {
    try {
      const actionType = String(log.result.actionType || '') as
        | 'deleteTask'
        | 'deleteReminder'
        | 'saveSensitiveMemory';
      await api.ai.confirmAction({
        actionType,
        targetId: log.result.targetId ? String(log.result.targetId) : undefined,
        payload: log.result.pendingPayload as Record<string, unknown> | undefined,
      });
      setHandledConfirmations((prev) => ({ ...prev, [key]: 'Confirmed' }));
      pushToast({ title: 'Action confirmed', variant: 'success' });
      await onDataMutated();
    } catch (err) {
      pushToast({
        title: 'Confirmation failed',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const handleDeleteConversation = async () => {
    if (!deleteTargetId) return;
    try {
      await api.ai.deleteConversation(deleteTargetId);
      if (activeId === deleteTargetId) {
        setActiveId(undefined);
        setMessages([]);
      }
      await loadConversations(search);
      pushToast({ title: 'Conversation deleted', variant: 'info' });
    } catch (err) {
      pushToast({
        title: 'Delete failed',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setDeleteTargetId(null);
    }
  };

  const handleMicCapture = () => {
    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; start: () => void } }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; start: () => void } }).webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      pushToast({
        title: 'Browser speech recognition unavailable',
        message: 'Use Voice Studio for server audio transcription.',
        variant: 'warning',
      });
      return;
    }

    const rec = new SpeechRecCtor();
    rec.lang = 'en-US';
    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript || '';
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.start();
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-65px)] max-w-[1440px]">
      {/* Left Conversation History Panel */}
      <aside className="hidden md:flex w-72 shrink-0 flex-col border-r border-slate-200 dark:border-white/8 bg-white dark:bg-[#0B1120] p-4">
        <button
          type="button"
          onClick={() => {
            setActiveId(undefined);
            setMessages([]);
          }}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>New Conversation</span>
        </button>

        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations..."
            className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] py-2 pl-9 pr-3 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="mt-4 flex-1 overflow-y-auto space-y-1">
          {conversations.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No saved sessions yet.
            </p>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv._id}
                className={`group flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 transition-colors ${
                  activeId === conv._id
                    ? 'bg-blue-600/12 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveId(conv._id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-xs font-medium">{conv.title}</p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {conv.channel === 'voice' ? 'Voice' : 'Chat'} · {conv.messageCount} turns
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTargetId(conv._id)}
                  className="opacity-0 group-hover:opacity-100 rounded p-1 text-slate-400 hover:text-rose-500 transition-opacity"
                  aria-label={`Delete conversation ${conv.title}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Main Chat Viewport */}
      <div className="flex flex-1 flex-col bg-slate-50 dark:bg-[#070B14]">
        {/* Mobile Session Bar */}
        <div className="flex md:hidden items-center justify-between border-b border-slate-200 dark:border-white/8 px-4 py-2.5">
          <select
            value={activeId || ''}
            onChange={(e) => setActiveId(e.target.value || undefined)}
            className="max-w-[200px] rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424] px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
          >
            <option value="">New Conversation</option>
            {conversations.map((c) => (
              <option key={c._id} value={c._id}>
                {c.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setActiveId(undefined);
              setMessages([]);
            }}
            className="text-xs font-medium text-blue-600 dark:text-blue-400"
          >
            + New
          </button>
        </div>

        {/* Provider Bar */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/8 px-4 sm:px-8 py-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">
            Session {activeId ? 'Active' : 'Ready'}
          </span>
          <div className="flex items-center gap-2">
            <label htmlFor="chat-ai-provider" className="text-slate-500 dark:text-slate-400">
              AI Engine:
            </label>
            <select
              id="chat-ai-provider"
              value={aiProvider}
              onChange={(e) => void onChangeProvider(e.target.value as AIProviderPreference)}
              className="rounded-md border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424] px-2 py-1 text-xs text-slate-800 dark:text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="auto">Auto (Smart Fallback)</option>
              <option value="groq">Groq</option>
              <option value="gemini">Gemini</option>
            </select>
          </div>
        </div>

        {chatError && (
          <div className="mx-4 sm:mx-8 mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-300">
            {chatError}
          </div>
        )}

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 space-y-5">
          {messages.length === 0 && !streamingText ? (
            <div className="mx-auto max-w-xl py-16 text-center space-y-4">
              <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                How can {assistantName} help today?
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Ask questions, generate code, summarize notes, or delegate tasks and reminders using natural language.
              </p>
              <div className="grid sm:grid-cols-2 gap-2.5 pt-2 text-left">
                {[
                  'Schedule my DBMS revision tomorrow at 7 PM',
                  'Summarize my pending high-priority tasks',
                  'Remember that I prefer TypeScript and concise answers',
                  'Write a clean binary search function in TypeScript',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => setInput(prompt)}
                    className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424] p-3 text-xs text-slate-700 dark:text-slate-300 hover:border-blue-500/50 transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg._id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-3xl rounded-2xl px-4 py-3.5 ${
                    msg.role === 'user'
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424] text-slate-900 dark:text-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4 pb-1.5 text-[11px] opacity-75">
                    <span>
                      {msg.role === 'user'
                        ? 'You'
                        : msg.providerUsed
                          ? `${assistantName} · ${msg.providerUsed === 'groq' ? 'Groq' : 'Gemini'}${
                              msg.modelUsed ? ` · ${msg.modelUsed}` : ''
                            }`
                          : assistantName}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono tabular-nums">
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      {msg.role === 'assistant' && (
                        <button
                          type="button"
                          onClick={() => voice.speakFallbackBrowser(msg.content)}
                          className="hover:text-blue-400 transition-colors"
                          aria-label="Read message aloud"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {msg.role === 'user' ? (
                    <p className="text-sm whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                  ) : (
                    <div className="text-sm">
                      <MarkdownRenderer content={msg.content} />
                    </div>
                  )}

                  {/* Tool Action Logs & Confirmation Guards */}
                  {msg.toolActions && msg.toolActions.length > 0 && (
                    <div className="mt-3 space-y-2 border-t border-slate-200 dark:border-white/10 pt-2.5">
                      {msg.toolActions.map((log, idx) => {
                        const key = `${msg._id}-${idx}`;
                        const statusText = handledConfirmations[key];
                        return (
                          <div
                            key={key}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-100 dark:bg-[#070B14] px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                              <Wrench className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                              <span className="font-mono">{log.toolName}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {statusText ||
                                  (log.status === 'executed'
                                    ? 'Completed'
                                    : log.status === 'requires_confirmation'
                                      ? 'Confirmation needed'
                                      : 'Not completed')}
                              </span>
                            </div>

                            {log.status === 'requires_confirmation' && !statusText && (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleConfirmTool(key, log)}
                                  className="flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-500"
                                >
                                  <Check className="h-3 w-3" />
                                  <span>Confirm</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setHandledConfirmations((prev) => ({
                                      ...prev,
                                      [key]: 'Cancelled',
                                    }))
                                  }
                                  className="rounded border border-slate-300 dark:border-white/15 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300"
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {streamingText && (
            <div className="flex justify-start">
              <div className="max-w-3xl rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424] px-4 py-3.5 text-sm text-slate-900 dark:text-slate-100">
                <p className="pb-1.5 text-[11px] opacity-75">{assistantName}</p>
                <MarkdownRenderer content={streamingText} />
              </div>
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSend}
          className="border-t border-slate-200 dark:border-white/8 bg-white/85 dark:bg-[#0B1120]/90 p-4 backdrop-blur-xl"
        >
          <div className="mx-auto flex max-w-4xl items-center gap-2.5">
            <button
              type="button"
              onClick={handleMicCapture}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
              aria-label="Dictate message"
            >
              <Mic className="h-4 w-4" />
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Message ${assistantName}...`}
              className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-4 py-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="flex h-11 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="h-4 w-4" />
              <span>{sending ? 'Thinking...' : 'Send'}</span>
            </button>
          </div>
        </form>
      </div>

      <ConfirmModal
        open={Boolean(deleteTargetId)}
        title="Delete conversation"
        description="This permanently removes all messages in this session. Continue?"
        confirmLabel="Delete"
        onConfirm={() => void handleDeleteConversation()}
        onCancel={() => setDeleteTargetId(null)}
      />
    </div>
  );
}
