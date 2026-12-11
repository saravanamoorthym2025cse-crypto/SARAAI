import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Edit3, Plus, Search, ShieldCheck, Trash2 } from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { api } from '../services/api.ts';
import type { MemoryCategory, MemoryItem, UserPreferences, UserProfile } from '../types/index.ts';

interface MemoryPageProps {
  user: UserProfile;
  onUpdatePreferences: (prefs: Partial<UserPreferences>) => Promise<UserProfile>;
}

const MEMORY_CATEGORIES: MemoryCategory[] = [
  'Personal preferences',
  'Important notes',
  'Learning goals',
  'Project information',
  'Frequently used information',
];

export function MemoryPage({ user, onUpdatePreferences }: MemoryPageProps) {
  const { pushToast } = useToast();

  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MemoryItem | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<MemoryCategory>('Important notes');
  const [tagsText, setTagsText] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const loadMemories = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.memory.list({
        category: categoryFilter !== 'all' ? (categoryFilter as MemoryCategory) : undefined,
        search: search.trim() || undefined,
      });
      setMemories(Array.isArray(res?.memories) ? res.memories : []);
    } catch (err) {
      pushToast({
        title: 'Failed to load memories',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, pushToast, search]);

  useEffect(() => {
    void loadMemories();
  }, [loadMemories]);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setContent('');
    setCategory('Important notes');
    setTagsText('');
    setModalOpen(true);
  };

  const openEdit = (mem: MemoryItem) => {
    setEditing(mem);
    setTitle(mem.title);
    setContent(mem.content);
    setCategory(mem.category);
    setTagsText(mem.tags.join(', '));
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setSaving(true);
    const tags = tagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      if (editing) {
        await api.memory.update(editing._id, {
          title: title.trim(),
          content: content.trim(),
          category,
          tags,
        });
        pushToast({ title: 'Memory updated', variant: 'success' });
      } else {
        await api.memory.create({
          title: title.trim(),
          content: content.trim(),
          category,
          tags,
          userConfirmed: true,
        });
        pushToast({ title: 'Memory saved', variant: 'success' });
      }
      setModalOpen(false);
      await loadMemories();
    } catch (err) {
      pushToast({
        title: 'Failed to save memory',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      await api.memory.remove(deleteId);
      pushToast({ title: 'Memory deleted', variant: 'info' });
      await loadMemories();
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

  const toggleMemoryEnabled = async () => {
    const next = !user.preferences.memoryEnabled;
    await onUpdatePreferences({ memoryEnabled: next });
    pushToast({
      title: next ? 'Personal memory enabled' : 'Personal memory paused',
      variant: 'info',
    });
  };

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 p-4 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
            Personal Memory Vault
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Manage what SARA remembers about your preferences, goals, and active projects.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void toggleMemoryEnabled()}
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              user.preferences.memoryEnabled
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
                : 'border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400'
            }`}
          >
            Memory: {user.preferences.memoryEnabled ? 'Enabled' : 'Disabled'}
          </button>
          <button
            type="button"
            disabled={!user.preferences.memoryEnabled}
            onClick={openCreate}
            className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Add Memory</span>
          </button>
        </div>
      </div>

      {/* Privacy Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/80 p-4 text-xs text-slate-600 dark:text-slate-300">
        <ShieldCheck className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
        <p>
          Sensitive credentials, passwords, and private financial or health records are never saved automatically. SARA always asks for explicit permission before storing sensitive entries.
        </p>
      </div>

      {/* Search & Category Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search stored memories..."
            className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424] py-2 pl-9 pr-3 text-xs text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424] px-3 py-2 text-xs text-slate-900 dark:text-white"
        >
          <option value="all">All Categories</option>
          {MEMORY_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Memory Entries */}
      <div className="grid gap-4 md:grid-cols-2">
        {loading ? (
          <p className="col-span-2 py-8 text-center text-sm text-slate-400">Loading memories...</p>
        ) : memories.length === 0 ? (
          <div className="col-span-2 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 p-12 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No saved memories yet.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add personal preferences, project context, or learning goals for personalized assistance.
            </p>
          </div>
        ) : (
          memories.map((mem) => (
            <div
              key={mem._id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 p-5 space-y-3"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    {mem.title}
                  </h3>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(mem)}
                      className="rounded p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-700 dark:hover:text-white"
                      aria-label="Edit memory"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteId(mem._id)}
                      className="rounded p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                      aria-label="Delete memory"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {mem.content}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-white/8 pt-3 text-xs text-slate-500 dark:text-slate-400">
                <span>{mem.category}</span>
                {mem.isSensitive && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-500">Sensitive (Confirmed)</span>
                  </>
                )}
                {mem.tags.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{mem.tags.join(', ')}</span>
                  </>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#0E1525] p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              {editing ? 'Edit Memory' : 'Add Personal Memory'}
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
                placeholder="Preferred tech stack"
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as MemoryCategory)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                {MEMORY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Detail to Remember
              </label>
              <textarea
                rows={3}
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="I build full-stack web apps using TypeScript, React, Express, and MongoDB."
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Tags (comma separated)
              </label>
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="typescript, workflow, preferences"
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
                {saving ? 'Saving...' : editing ? 'Update Memory' : 'Save Memory'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteId)}
        title="Delete memory"
        description="SARA will no longer use this entry in future conversations."
        confirmLabel="Delete"
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
