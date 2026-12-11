import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Circle,
  MessageSquare,
  Mic,
  Plus,
  Send,
  Sparkles,
} from 'lucide-react';
import { AssistantOrb } from '../components/AssistantOrb.tsx';
import { MarkdownRenderer } from '../components/MarkdownRenderer.tsx';
import type { useVoiceAssistant } from '../hooks/useVoiceAssistant.ts';
import { api } from '../services/api.ts';
import type {
  AppSection,
  ConversationItem,
  ReminderItem,
  TaskItem,
  UserProfile,
} from '../types/index.ts';

interface DashboardPageProps {
  user: UserProfile;
  tasks: TaskItem[];
  reminders: ReminderItem[];
  conversations: ConversationItem[];
  loading: boolean;
  voice: ReturnType<typeof useVoiceAssistant>;
  onNavigate: (section: AppSection, conversationId?: string) => void;
  onToggleTask: (task: TaskItem) => Promise<void>;
  onSnoozeReminder: (id: string, minutes: number) => Promise<void>;
  onCompleteReminder: (id: string) => Promise<void>;
  onDataMutated: () => Promise<void>;
}

function getGreeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function DashboardPage({
  user,
  tasks,
  reminders,
  conversations,
  loading,
  voice,
  onNavigate,
  onToggleTask,
  onSnoozeReminder,
  onCompleteReminder,
  onDataMutated,
}: DashboardPageProps) {
  const [now, setNow] = useState(() => new Date());
  const [quickPrompt, setQuickPrompt] = useState('');
  const [sendingPrompt, setSendingPrompt] = useState(false);
  const [quickReply, setQuickReply] = useState<{ text: string; conversationId?: string } | null>(
    null
  );

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const assistantName = user.preferences.assistantName || 'SARA';
  const greeting = getGreeting(now.getHours());

  const todayBounds = useMemo(() => {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }, [now]);

  const todaysTasks = useMemo(
    () =>
      tasks.filter((t) => {
        if (t.status === 'completed') return false;
        if (!t.dueDate) return true;
        const d = new Date(t.dueDate);
        return d <= todayBounds.end;
      }),
    [tasks, todayBounds]
  );

  const completedTasks = useMemo(
    () => tasks.filter((t) => t.status === 'completed'),
    [tasks]
  );

  const overdueCount = useMemo(
    () =>
      tasks.filter(
        (t) => t.status === 'pending' && t.dueDate && new Date(t.dueDate) < todayBounds.start
      ).length,
    [tasks, todayBounds]
  );

  const upcomingReminders = useMemo(
    () =>
      reminders.filter((r) => r.status === 'pending' || r.status === 'snoozed').slice(0, 5),
    [reminders]
  );

  const completionRate = useMemo(() => {
    if (tasks.length === 0) return 0;
    return Math.round((completedTasks.length / tasks.length) * 100);
  }, [completedTasks.length, tasks.length]);

  const handleQuickSend = async (e: FormEvent) => {
    e.preventDefault();
    const prompt = quickPrompt.trim();
    if (!prompt || sendingPrompt) return;
    setSendingPrompt(true);
    setQuickReply({ text: '' });

    try {
      let accumulated = '';
      let convId = '';
      await api.ai.streamChat(
        { message: prompt, source: 'text' },
        {
          onMeta: (m) => {
            convId = m.conversationId;
          },
          onToken: (tok) => {
            accumulated += tok;
            setQuickReply({ text: accumulated, conversationId: convId });
          },
          onDone: async (done) => {
            setQuickReply({ text: done.replyText, conversationId: done.conversationId });
            setQuickPrompt('');
            await onDataMutated();
          },
        }
      );
    } catch (err) {
      setQuickReply({
        text: err instanceof Error ? err.message : 'Unable to reach SARA AI right now.',
      });
    } finally {
      setSendingPrompt(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 p-4 sm:p-6">
      {/* Hero Command Deck */}
      <section className="grid gap-6 lg:grid-cols-12 items-stretch">
        {/* Left: Greeting + Orb + Command Input */}
        <div className="lg:col-span-8 flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 p-6 backdrop-blur-xl">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                {assistantName} Operating System · Active
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
                {greeting}, {user.name.split(' ')[0]}
              </h2>
              <p className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {now.toLocaleDateString('en-US', {
                  weekday: 'long',
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}{' '}
                ·{' '}
                {now.toLocaleTimeString('en-US', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={voice.toggleVoice}
                className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  voice.voiceState !== 'idle'
                    ? 'bg-violet-600 text-white hover:bg-violet-500'
                    : 'bg-blue-600 text-white hover:bg-blue-500'
                }`}
              >
                <Mic className="h-3.5 w-3.5" />
                <span>{voice.voiceState === 'idle' ? 'Speak to SARA' : 'Stop Voice'}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('chat')}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/10 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>Full Chat</span>
              </button>
            </div>
          </div>

          {/* Center Orb & Waveform */}
          <div className="my-6 flex flex-col items-center justify-center py-2">
            <AssistantOrb
              state={voice.voiceState}
              amplitudeRef={voice.amplitudeRef}
              size="md"
              accentColor={user.preferences.accentColor}
              assistantName={assistantName}
              onToggle={voice.toggleVoice}
            />
            {voice.interimTranscript && (
              <p className="mt-2 max-w-md text-center text-xs text-blue-500 dark:text-blue-300">
                “{voice.interimTranscript}”
              </p>
            )}
          </div>

          {/* Quick Text Command Bar */}
          <div className="space-y-3">
            {quickReply && (
              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14]/80 p-4">
                <div className="flex items-center justify-between gap-2 pb-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{assistantName} Response</span>
                  {quickReply.conversationId && (
                    <button
                      type="button"
                      onClick={() => onNavigate('chat', quickReply.conversationId)}
                      className="flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      <span>Continue in Chat</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="text-sm text-slate-800 dark:text-slate-200">
                  {quickReply.text ? (
                    <MarkdownRenderer content={quickReply.text} />
                  ) : (
                    <span className="text-xs text-slate-400">Thinking...</span>
                  )}
                </div>
              </div>
            )}

            <form onSubmit={handleQuickSend} className="flex items-center gap-2">
              <input
                type="text"
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                placeholder={`Ask ${assistantName} anything, or say "Remind me to finish DSA tomorrow at 6 PM"...`}
                className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-4 py-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sendingPrompt || !quickPrompt.trim()}
                className="flex h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">{sendingPrompt ? 'Sending...' : 'Send'}</span>
              </button>
            </form>
          </div>
        </div>

        {/* Right: Quick Actions & Daily Productivity Summary */}
        <div className="lg:col-span-4 flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 p-6 backdrop-blur-xl space-y-6">
          <div className="space-y-4">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Daily Productivity
            </h3>
            <div className="grid grid-cols-2 gap-4 border-y border-slate-200 dark:border-white/8 py-4">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Active Today</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                  {todaysTasks.length}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Completed</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-emerald-500 tabular-nums">
                  {completedTasks.length}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Overdue</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-rose-500 tabular-nums">
                  {overdueCount}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Completion Rate</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-blue-500 tabular-nums">
                  {completionRate}%
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Quick Actions
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5 text-blue-500" />
                <span>New Task</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('reminders')}
                className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
              >
                <Bell className="h-3.5 w-3.5 text-violet-500" />
                <span>Add Reminder</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('memory')}
                className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5 text-blue-500" />
                <span>Memory Vault</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('voice')}
                className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
              >
                <Mic className="h-3.5 w-3.5 text-violet-500" />
                <span>Live Voice</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Main 3-Column Operational Grid */}
      <section className="grid gap-6 lg:grid-cols-3">
        {/* Today's Tasks */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-white/8">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Today’s Tasks
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              View all
            </button>
          </div>

          <div className="mt-3 divide-y divide-slate-100 dark:divide-white/6">
            {loading ? (
              <p className="py-8 text-center text-xs text-slate-400">Loading tasks...</p>
            ) : todaysTasks.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No pending tasks for today.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('tasks')}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Create a task
                </button>
              </div>
            ) : (
              todaysTasks.slice(0, 5).map((task) => (
                <div key={task._id} className="flex items-start gap-3 py-3">
                  <button
                    type="button"
                    onClick={() => void onToggleTask(task)}
                    className="mt-0.5 text-slate-400 hover:text-blue-500 transition-colors"
                    aria-label={`Mark ${task.title} complete`}
                  >
                    <Circle className="h-4 w-4" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {task.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span
                        className={
                          task.priority === 'Urgent'
                            ? 'text-rose-500'
                            : task.priority === 'High'
                              ? 'text-amber-500'
                              : ''
                        }
                      >
                        {task.priority}
                      </span>{' '}
                      · {task.category}
                      {task.dueDate
                        ? ` · ${new Date(task.dueDate).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : ''}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Upcoming Reminders */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-white/8">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Upcoming Reminders
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('reminders')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              Manage
            </button>
          </div>

          <div className="mt-3 divide-y divide-slate-100 dark:divide-white/6">
            {loading ? (
              <p className="py-8 text-center text-xs text-slate-400">Loading reminders...</p>
            ) : upcomingReminders.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No upcoming reminders scheduled.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('reminders')}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Schedule reminder
                </button>
              </div>
            ) : (
              upcomingReminders.map((rem) => (
                <div key={rem._id} className="py-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {rem.title}
                    </p>
                    <span className="font-mono text-xs text-blue-600 dark:text-blue-400 tabular-nums shrink-0">
                      {new Date(rem.remindAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {new Date(rem.remindAt).toLocaleDateString()} · {rem.recurrence}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void onSnoozeReminder(rem._id, 15)}
                        className="hover:text-slate-900 dark:hover:text-white"
                      >
                        Snooze 15m
                      </button>
                      <button
                        type="button"
                        onClick={() => void onCompleteReminder(rem._id)}
                        className="text-emerald-500 hover:underline"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Completed & Recent Conversations */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 p-5 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-white/8">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Recent Conversations
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('chat')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
              >
                Open chat
              </button>
            </div>
            <div className="mt-3 divide-y divide-slate-100 dark:divide-white/6">
              {conversations.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Start a conversation above or open AI Chat.
                </p>
              ) : (
                conversations.slice(0, 4).map((conv) => (
                  <button
                    key={conv._id}
                    type="button"
                    onClick={() => onNavigate('chat', conv._id)}
                    className="w-full py-2.5 text-left hover:bg-slate-50 dark:hover:bg-white/4 rounded-lg px-2 transition-colors"
                  >
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {conv.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                      {conv.channel === 'voice' ? 'Voice' : 'Chat'} · {conv.messageCount} messages
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-white/8 pt-4">
            <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              Recently Completed Tasks
            </h4>
            {completedTasks.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No completed tasks yet.</p>
            ) : (
              <div className="space-y-2">
                {completedTasks.slice(0, 3).map((t) => (
                  <div key={t._id} className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                    <span className="line-through truncate">{t.title}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
