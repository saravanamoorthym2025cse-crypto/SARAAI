import { useState } from 'react';
import { Bell, CheckCheck, Menu, Mic } from 'lucide-react';
import type { AppSection, NotificationItem } from '../types/index.ts';

interface TopBarProps {
  activeSection: AppSection;
  assistantName: string;
  notifications: NotificationItem[];
  unreadCount: number;
  onOpenMobileMenu: () => void;
  onNavigate: (section: AppSection) => void;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
}

const SECTION_TITLES: Record<AppSection, string> = {
  dashboard: 'Command Center',
  chat: 'AI Conversation',
  voice: 'Voice Studio',
  tasks: 'Task Management',
  reminders: 'Smart Reminders',
  memory: 'Memory Vault',
  settings: 'System Settings',
};

export function TopBar({
  activeSection,
  assistantName,
  notifications,
  unreadCount,
  onOpenMobileMenu,
  onNavigate,
  onMarkRead,
  onMarkAllRead,
}: TopBarProps) {
  const [notifOpen, setNotifOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-8 border-b border-slate-200 dark:border-white/8 bg-white/80 dark:bg-[#070B14]/85 px-4 sm:px-6 py-3.5 backdrop-blur-xl">
      {/* Zone 1: Title / Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <h1 className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 truncate">
          {assistantName} · {SECTION_TITLES[activeSection]}
        </h1>
      </div>

      {/* Zone 2: Concise Quick Links (Desktop) */}
      <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className={`transition-colors whitespace-nowrap shrink-0 hover:text-slate-900 dark:hover:text-white ${
            activeSection === 'dashboard' ? 'text-slate-900 dark:text-white' : ''
          }`}
        >
          Overview
        </button>
        <button
          type="button"
          onClick={() => onNavigate('chat')}
          className={`transition-colors whitespace-nowrap shrink-0 hover:text-slate-900 dark:hover:text-white ${
            activeSection === 'chat' ? 'text-slate-900 dark:text-white' : ''
          }`}
        >
          Chat
        </button>
        <button
          type="button"
          onClick={() => onNavigate('tasks')}
          className={`transition-colors whitespace-nowrap shrink-0 hover:text-slate-900 dark:hover:text-white ${
            activeSection === 'tasks' ? 'text-slate-900 dark:text-white' : ''
          }`}
        >
          Tasks
        </button>
        <button
          type="button"
          onClick={() => onNavigate('reminders')}
          className={`transition-colors whitespace-nowrap shrink-0 hover:text-slate-900 dark:hover:text-white ${
            activeSection === 'reminders' ? 'text-slate-900 dark:text-white' : ''
          }`}
        >
          Reminders
        </button>
      </nav>

      {/* Zone 3: Notification Bell + Primary Action */}
      <div className="flex items-center gap-3 shrink-0">
        <div className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
            aria-label="Toggle notifications"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 font-mono text-[10px] font-semibold text-white tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E1525] shadow-2xl p-3 z-50">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2 mb-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  Notifications
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void onMarkAllRead()}
                    className="flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-72 overflow-y-auto space-y-2">
                {notifications.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No notifications yet.
                  </p>
                ) : (
                  notifications.slice(0, 10).map((n) => (
                    <button
                      key={n._id}
                      type="button"
                      onClick={() => void onMarkRead(n._id)}
                      className={`w-full text-left rounded-lg p-2.5 transition-colors border ${
                        n.read
                          ? 'border-transparent bg-transparent text-slate-500 dark:text-slate-400'
                          : 'border-blue-500/20 bg-blue-500/8 text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium truncate">{n.title}</span>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                          {new Date(n.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        {n.message}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => onNavigate('voice')}
          className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
        >
          <Mic className="h-3.5 w-3.5" />
          <span>Voice Mode</span>
        </button>
      </div>
    </header>
  );
}
