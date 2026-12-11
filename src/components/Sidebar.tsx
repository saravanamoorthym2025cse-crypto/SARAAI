import {
  Bell,
  Brain,
  CheckSquare,
  LayoutDashboard,
  MessageSquare,
  Mic,
  Settings,
  X,
} from 'lucide-react';
import type { AppSection, UserProfile } from '../types/index.ts';

interface SidebarProps {
  activeSection: AppSection;
  onSelect: (section: AppSection) => void;
  user: UserProfile;
  unreadNotifications: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{ id: AppSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'chat', label: 'AI Chat', icon: MessageSquare },
  { id: 'voice', label: 'Voice Studio', icon: Mic },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'reminders', label: 'Reminders', icon: Bell },
  { id: 'memory', label: 'Memory Vault', icon: Brain },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeSection,
  onSelect,
  user,
  unreadNotifications,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const assistantName = user.preferences.assistantName || 'SARA';

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-white dark:bg-[#0B1120] border-r border-slate-200 dark:border-white/8 px-4 py-5">
      <div className="space-y-6">
        {/* Brand Header */}
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-slate-200 dark:border-white/15 bg-slate-900">
              <img
                src="/src/assets/images/sara_assistant_emblem_1796964446239.jpg"
                alt={`${assistantName} emblem`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {assistantName} AI
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item.id);
                  onCloseMobile();
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-blue-600/12 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'reminders' && unreadNotifications > 0 && (
                  <span className="font-mono text-xs tabular-nums text-blue-600 dark:text-blue-400">
                    {unreadNotifications}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Account Footer */}
      <div className="border-t border-slate-200 dark:border-white/8 pt-4 px-2">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 font-display text-sm font-semibold text-white">
            {user.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
              {user.name}
            </p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user.email}</p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">{navContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-64 max-w-[80vw] h-full">{navContent}</div>
        </div>
      )}
    </>
  );
}
