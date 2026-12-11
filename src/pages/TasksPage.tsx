import { useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Circle,
  Edit3,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { api } from '../services/api.ts';
import type { TaskCategory, TaskItem, TaskPriority } from '../types/index.ts';

interface TasksPageProps {
  tasks: TaskItem[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

const CATEGORIES: TaskCategory[] = ['Personal', 'College', 'Work', 'Projects', 'Learning', 'Others'];
const PRIORITIES: TaskPriority[] = ['Low', 'Medium', 'High', 'Urgent'];

type StatusTab = 'all' | 'today' | 'upcoming' | 'overdue' | 'completed';

export function TasksPage({ tasks, loading, onRefresh }: TasksPageProps) {
  const { pushToast } = useToast();

  const [tab, setTab] = useState<StatusTab>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'deadline' | 'priority'>('deadline');
  const [search, setSearch] = useState('');

  // Natural language AI task creator
  const [nlInput, setNlInput] = useState('');
  const [nlLoading, setNlLoading] = useState(false);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TaskCategory>('Personal');
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteId, setDeleteId] = useState<string | null>(null);

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  const stats = useMemo(() => {
    const completed = tasks.filter((t) => t.status === 'completed').length;
    const pending = tasks.filter((t) => t.status === 'pending').length;
    const overdue = tasks.filter(
      (t) => t.status === 'pending' && t.dueDate && new Date(t.dueDate) < startOfToday
    ).length;
    return { total: tasks.length, pending, overdue, completed };
  }, [startOfToday, tasks]);

  const filteredTasks = useMemo(() => {
    const priorityWeight: Record<TaskPriority, number> = {
      Urgent: 4,
      High: 3,
      Medium: 2,
      Low: 1,
    };

    const list = tasks.filter((t) => {
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!t.title.toLowerCase().includes(q) && !t.description.toLowerCase().includes(q)) {
          return false;
        }
      }
      if (tab === 'completed') return t.status === 'completed';
      if (tab === 'today') {
        return (
          t.status === 'pending' &&
          (!t.dueDate || (new Date(t.dueDate) >= startOfToday && new Date(t.dueDate) <= endOfToday))
        );
      }
      if (tab === 'upcoming') {
        return t.status === 'pending' && t.dueDate && new Date(t.dueDate) > endOfToday;
      }
      if (tab === 'overdue') {
        return t.status === 'pending' && t.dueDate && new Date(t.dueDate) < startOfToday;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'priority') {
        return priorityWeight[b.priority] - priorityWeight[a.priority];
      }
      const aTime = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      const bTime = b.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      return aTime - bTime;
    });
  }, [categoryFilter, endOfToday, search, sortBy, startOfToday, tab, tasks]);

  const openCreateModal = () => {
    setEditingTask(null);
    setTitle('');
    setDescription('');
    setCategory('Personal');
    setPriority('Medium');
    setDueDate('');
    setModalOpen(true);
  };

  const openEditModal = (task: TaskItem) => {
    setEditingTask(task);
    setTitle(task.title);
    setDescription(task.description);
    setCategory(task.category);
    setPriority(task.priority);
    setDueDate(task.dueDate ? new Date(task.dueDate).toISOString().slice(0, 16) : '');
    setModalOpen(true);
  };

  const handleSaveTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        category,
        priority,
        dueDate: dueDate ? new Date(dueDate).toISOString() : null,
      };
      if (editingTask) {
        await api.tasks.update(editingTask._id, payload);
        pushToast({ title: 'Task updated', variant: 'success' });
      } else {
        await api.tasks.create(payload);
        pushToast({ title: 'Task created', variant: 'success' });
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      pushToast({
        title: 'Failed to save task',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleNaturalLanguageCreate = async (e: FormEvent) => {
    e.preventDefault();
    const prompt = nlInput.trim();
    if (!prompt || nlLoading) return;
    setNlLoading(true);
    try {
      let reply = '';
      await api.ai.streamChat(
        { message: `Create a task from this request (use createTask tool): ${prompt}`, source: 'text' },
        {
          onDone: (done) => {
            reply = done.replyText;
          },
        }
      );
      setNlInput('');
      await onRefresh();
      pushToast({ title: 'Task Assistant', message: reply.slice(0, 120), variant: 'info' });
    } catch (err) {
      pushToast({
        title: 'Assistant could not parse task',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setNlLoading(false);
    }
  };

  const toggleStatus = async (task: TaskItem) => {
    try {
      await api.tasks.update(task._id, {
        status: task.status === 'completed' ? 'pending' : 'completed',
      });
      await onRefresh();
    } catch (err) {
      pushToast({
        title: 'Status update failed',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const confirmDelete = async () => {
    if (!deleteId) return;
    try {
      await api.tasks.remove(deleteId);
      pushToast({ title: 'Task deleted', variant: 'info' });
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

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 p-4 sm:p-6">
      {/* Header + Stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
            Task Management
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Organize deadlines manually or create tasks via natural language.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          <span>New Task</span>
        </button>
      </div>

      {/* Productivity Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 p-5">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Tasks</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {stats.total}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Pending</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-blue-500 tabular-nums">
            {stats.pending}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Overdue</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-rose-500 tabular-nums">
            {stats.overdue}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Completed</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-emerald-500 tabular-nums">
            {stats.completed}
          </p>
        </div>
      </div>

      {/* Natural Language Quick Add */}
      <form
        onSubmit={handleNaturalLanguageCreate}
        className="flex flex-col sm:flex-row gap-2.5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 p-4"
      >
        <div className="flex flex-1 items-center gap-2.5">
          <Sparkles className="h-4 w-4 text-blue-500 shrink-0" />
          <input
            type="text"
            value={nlInput}
            onChange={(e) => setNlInput(e.target.value)}
            placeholder='Try natural language: "Complete DSA assignment tomorrow at 6 PM under College, High priority"'
            className="w-full bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={nlLoading || !nlInput.trim()}
          className="rounded-lg bg-slate-900 dark:bg-white/10 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-white/15 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          {nlLoading ? 'Parsing...' : 'Add with AI'}
        </button>
      </form>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424] p-1">
          {(['all', 'today', 'upcoming', 'overdue', 'completed'] as StatusTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                tab === t
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks..."
              className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424] py-2 pl-8 pr-3 text-xs text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
          >
            <option value="all">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'deadline' | 'priority')}
            className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424] px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
          >
            <option value="deadline">Sort by Deadline</option>
            <option value="priority">Sort by Priority</option>
          </select>
        </div>
      </div>

      {/* Tasks List */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 divide-y divide-slate-100 dark:divide-white/8">
        {loading ? (
          <p className="p-8 text-center text-sm text-slate-400">Loading tasks...</p>
        ) : filteredTasks.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No tasks match this filter.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Create a new task above or adjust your search criteria.
            </p>
          </div>
        ) : (
          filteredTasks.map((task) => {
            const isOverdue =
              task.status === 'pending' && task.dueDate && new Date(task.dueDate) < startOfToday;
            return (
              <div
                key={task._id}
                className="flex items-start justify-between gap-4 p-4 hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => void toggleStatus(task)}
                    className="mt-0.5 text-slate-400 hover:text-blue-500 transition-colors shrink-0"
                    aria-label={
                      task.status === 'completed' ? 'Mark task pending' : 'Mark task completed'
                    }
                  >
                    {task.status === 'completed' ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                    ) : (
                      <Circle className="h-5 w-5" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm font-medium ${
                        task.status === 'completed'
                          ? 'line-through text-slate-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {task.title}
                    </p>
                    {task.description && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {task.description}
                      </p>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span
                        className={
                          task.priority === 'Urgent'
                            ? 'font-medium text-rose-500'
                            : task.priority === 'High'
                              ? 'font-medium text-amber-500'
                              : ''
                        }
                      >
                        {task.priority} Priority
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{task.category}</span>
                      {task.dueDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className={`font-mono tabular-nums ${isOverdue ? 'text-rose-500' : ''}`}>
                            {isOverdue ? 'Overdue · ' : ''}
                            {new Date(task.dueDate).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditModal(task)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-700 dark:hover:text-white"
                    aria-label="Edit task"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteId(task._id)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                    aria-label="Delete task"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Create/Edit Task Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
          <form
            onSubmit={handleSaveTask}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#0E1525] p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              {editingTask ? 'Edit Task' : 'Create Task'}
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
                placeholder="Complete system architecture review"
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Description
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional notes or checklist details..."
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as TaskCategory)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Due Date & Time
              </label>
              <input
                type="datetime-local"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
              />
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
                {saving ? 'Saving...' : editingTask ? 'Update Task' : 'Create Task'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteId)}
        title="Delete task"
        description="Are you sure you want to delete this task? This action cannot be undone."
        confirmLabel="Delete"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
