import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Bell, Check, Clock, Edit3, Plus, Repeat, Trash2 } from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { api } from '../services/api.ts';
import type { EmailNotificationStatus, RecurrenceType, ReminderItem } from '../types/index.ts';

interface RemindersPageProps {
  reminders: ReminderItem[];
  loading: boolean;
  defaultTimezone: string;
  onRefresh: () => Promise<void>;
  onRequestBrowserPermission: () => Promise<string>;
}

export function RemindersPage({
  reminders,
  loading,
  defaultTimezone,
  onRefresh,
  onRequestBrowserPermission,
}: RemindersPageProps) {
  const { pushToast } = useToast();

  const [filter, setFilter] = useState<'upcoming' | 'completed' | 'all'>('upcoming');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ReminderItem | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [remindAt, setRemindAt] = useState('');
  const [timezone, setTimezone] = useState(defaultTimezone || 'UTC');
  const [recurrence, setRecurrence] = useState<RecurrenceType>('none');
  const [customIntervalDays, setCustomIntervalDays] = useState(3);
  const [inApp, setInApp] = useState(true);
  const [browser, setBrowser] = useState(true);
  const [email, setEmail] = useState(false);
  const [emailStatus, setEmailStatus] = useState<EmailNotificationStatus | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void api.profile
      .get()
      .then((res) => {
        if (res?.emailNotifications) {
          setEmailStatus(res.emailNotifications);
        }
      })
      .catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    return reminders.filter((r) => {
      if (filter === 'upcoming') return r.status === 'pending' || r.status === 'snoozed' || r.status === 'triggered';
      if (filter === 'completed') return r.status === 'completed';
      return true;
    });
  }, [filter, reminders]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setNotes('');
    const soon = new Date(Date.now() + 30 * 60_000);
    setRemindAt(new Date(soon.getTime() - soon.getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
    setTimezone(defaultTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    setRecurrence('none');
    setCustomIntervalDays(3);
    setInApp(true);
    setBrowser(true);
    setEmail(false);
    setModalOpen(true);
  };

  const openEdit = (rem: ReminderItem) => {
    setEditing(rem);
    setTitle(rem.title);
    setNotes(rem.notes);
    const d = new Date(rem.remindAt);
    setRemindAt(new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16));
    setTimezone(rem.timezone || defaultTimezone || 'UTC');
    setRecurrence(rem.recurrence);
    setCustomIntervalDays(rem.customIntervalDays || 3);
    setInApp(rem.notifyChannels?.inApp ?? true);
    setBrowser(rem.notifyChannels?.browser ?? true);
    setEmail(rem.notifyChannels?.email ?? false);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !remindAt) return;
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        notes: notes.trim(),
        remindAt: new Date(remindAt).toISOString(),
        timezone,
        recurrence,
        ...(recurrence === 'custom' ? { customIntervalDays } : {}),
        notifyChannels: {
          inApp,
          browser,
          email: emailStatus?.configured ? email : false,
        },
      };
      if (editing) {
        await api.reminders.update(editing._id, payload);
        pushToast({ title: 'Reminder updated', variant: 'success' });
      } else {
        await api.reminders.create(payload);
        pushToast({ title: 'Reminder scheduled', variant: 'success' });
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      pushToast({
        title: 'Failed to save reminder',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSnooze = async (id: string, minutes: number) => {
    try {
      await api.reminders.update(id, { snoozeMinutes: minutes });
      pushToast({ title: `Snoozed for ${minutes} minutes`, variant: 'info' });
      await onRefresh();
    } catch (err) {
      pushToast({
        title: 'Snooze failed',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const handleComplete = async (id: string) => {
    try {
      await api.reminders.update(id, { status: 'completed' });
      pushToast({ title: 'Reminder completed', variant: 'success' });
      await onRefresh();
    } catch (err) {
      pushToast({
        title: 'Failed to complete reminder',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      await api.reminders.remove(deleteId);
      pushToast({ title: 'Reminder deleted', variant: 'info' });
      await onRefresh();
    } catch (err) {
      pushToast({
        title: 'Delete failed',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setDeleteId(null);
    }
  };

  const handleEnableBrowserAlerts = async () => {
    const res = await onRequestBrowserPermission();
    pushToast({
      title: res === 'granted' ? 'Browser notifications enabled' : 'Notification permission declined',
      variant: res === 'granted' ? 'success' : 'warning',
    });
  };

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 p-4 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
            Smart Reminders
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Persistent server-scheduled alerts across time zones with daily, weekly, and custom recurrence.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleEnableBrowserAlerts()}
            className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap shrink-0"
          >
            <Bell className="h-3.5 w-3.5" />
            <span>Browser Alerts</span>
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>New Reminder</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424] p-1">
        {(['upcoming', 'completed', 'all'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
              filter === tab
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 divide-y divide-slate-100 dark:divide-white/8">
        {loading ? (
          <p className="p-8 text-center text-sm text-slate-400">Loading reminders...</p>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No reminders in this view.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Schedule a reminder manually or ask SARA in chat or voice mode.
            </p>
          </div>
        ) : (
          filtered.map((rem) => (
            <div
              key={rem._id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4"
            >
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p
                    className={`text-sm font-medium ${
                      rem.status === 'completed'
                        ? 'line-through text-slate-400'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {rem.title}
                  </p>
                </div>
                {rem.notes && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">{rem.notes}</p>
                )}
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums text-blue-600 dark:text-blue-400">
                    <Clock className="h-3 w-3" />
                    {new Date(rem.remindAt).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 capitalize">
                    <Repeat className="h-3 w-3" />
                    {rem.recurrence === 'custom'
                      ? `Every ${rem.customIntervalDays || 1} days`
                      : rem.recurrence}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{rem.status}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {rem.status !== 'completed' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleSnooze(rem._id, 10)}
                      className="rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
                    >
                      +10m
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSnooze(rem._id, 60)}
                      className="rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
                    >
                      +1h
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleComplete(rem._id)}
                      className="flex items-center gap-1 rounded-lg bg-emerald-600/15 px-2.5 py-1.5 text-xs font-medium text-emerald-500 hover:bg-emerald-600/25"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Done</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => openEdit(rem)}
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-700 dark:hover:text-white"
                  aria-label="Edit reminder"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteId(rem._id)}
                  className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                  aria-label="Delete reminder"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create/Edit Reminder Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#0E1525] p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              {editing ? 'Edit Reminder' : 'Schedule Reminder'}
            </h3>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Join architecture sync"
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Notes
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional context..."
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Date & Time
                </label>
                <input
                  type="datetime-local"
                  required
                  value={remindAt}
                  onChange={(e) => setRemindAt(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Recurrence
                </label>
                <select
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value as RecurrenceType)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  <option value="none">One-time</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="custom">Custom Interval</option>
                </select>
              </div>
            </div>

            {recurrence === 'custom' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Repeat Every (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={customIntervalDays}
                  onChange={(e) => setCustomIntervalDays(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>
            )}

            <div className="space-y-2 pt-1">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Notification Channels
              </span>
              <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-300">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={inApp} onChange={(e) => setInApp(e.target.checked)} />
                  <span>In-App Toast</span>
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={browser} onChange={(e) => setBrowser(e.target.checked)} />
                  <span>Browser Notification</span>
                </label>
                <label
                  className={`flex items-center gap-2 ${
                    emailStatus && !emailStatus.configured ? 'opacity-60 cursor-not-allowed' : ''
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={Boolean(emailStatus && !emailStatus.configured)}
                    checked={emailStatus && !emailStatus.configured ? false : email}
                    onChange={(e) => setEmail(e.target.checked)}
                    className="disabled:cursor-not-allowed"
                  />
                  <span>Email</span>
                </label>
              </div>
              {emailStatus && !emailStatus.configured && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {emailStatus.message || 'Email notifications are not configured.'}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-slate-200 dark:border-white/10 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
              >
                {saving ? 'Saving...' : editing ? 'Update Reminder' : 'Schedule'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteId)}
        title="Delete reminder"
        description="Are you sure you want to remove this scheduled reminder?"
        confirmLabel="Delete"
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
