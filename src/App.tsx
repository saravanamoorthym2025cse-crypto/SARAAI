import { useCallback, useEffect, useState } from 'react';
import { Sidebar } from './components/Sidebar.tsx';
import { ToastContainer } from './components/ToastContainer.tsx';
import { TopBar } from './components/TopBar.tsx';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { ToastProvider, useToast } from './contexts/ToastContext.tsx';
import { useNotifications } from './hooks/useNotifications.ts';
import { useVoiceAssistant } from './hooks/useVoiceAssistant.ts';
import { AuthPage } from './pages/AuthPage.tsx';
import { ChatPage } from './pages/ChatPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { MemoryPage } from './pages/MemoryPage.tsx';
import { RemindersPage } from './pages/RemindersPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { TasksPage } from './pages/TasksPage.tsx';
import { VoicePage } from './pages/VoicePage.tsx';
import { api } from './services/api.ts';
import type { AppSection, ConversationItem, ReminderItem, TaskItem } from './types/index.ts';

function WorkspaceShell() {
  const { user, isAuthenticated, logout, updatePreferences } = useAuth();
  const { pushToast } = useToast();
  const {
    notifications,
    unreadCount,
    markRead,
    markAllRead,
    requestBrowserPermission,
  } = useNotifications();

  const [section, setSection] = useState<AppSection>('dashboard');
  const [selectedConversationId, setSelectedConversationId] = useState<string | undefined>(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const loadWorkspaceData = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingData(true);
    try {
      const [tasksRes, remindersRes, convsRes] = await Promise.all([
        api.tasks.list(),
        api.reminders.list(),
        api.ai.listConversations(),
      ]);
      setTasks(Array.isArray(tasksRes?.tasks) ? tasksRes.tasks : []);
      setReminders(Array.isArray(remindersRes?.reminders) ? remindersRes.reminders : []);
      setConversations(Array.isArray(convsRes?.conversations) ? convsRes.conversations : []);
    } catch (err) {
      pushToast({
        title: 'Sync error',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setLoadingData(false);
    }
  }, [isAuthenticated, pushToast]);

  useEffect(() => {
    if (isAuthenticated) {
      void loadWorkspaceData();
    } else {
      setTasks([]);
      setReminders([]);
      setConversations([]);
    }
  }, [isAuthenticated, loadWorkspaceData]);

  const voice = useVoiceAssistant({
    speechSpeed: user?.preferences.speechSpeed ?? 1.0,
    voiceName: user?.preferences.voiceName ?? 'Zephyr',
    onToolAction: () => {
      void loadWorkspaceData();
    },
    onError: (msg) => {
      pushToast({ title: 'Voice Assistant', message: msg, variant: 'warning' });
    },
  });

  if (!isAuthenticated || !user) {
    return <AuthPage />;
  }

  const handleNavigate = (nextSection: AppSection, conversationId?: string) => {
    setSection(nextSection);
    if (conversationId) setSelectedConversationId(conversationId);
  };

  const handleToggleTask = async (task: TaskItem) => {
    try {
      await api.tasks.update(task._id, {
        status: task.status === 'completed' ? 'pending' : 'completed',
      });
      await loadWorkspaceData();
    } catch (err) {
      pushToast({
        title: 'Could not update task',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const handleSnoozeReminder = async (id: string, minutes: number) => {
    try {
      await api.reminders.update(id, { snoozeMinutes: minutes });
      pushToast({ title: `Reminder snoozed ${minutes}m`, variant: 'info' });
      await loadWorkspaceData();
    } catch (err) {
      pushToast({
        title: 'Snooze failed',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const handleCompleteReminder = async (id: string) => {
    try {
      await api.reminders.update(id, { status: 'completed' });
      await loadWorkspaceData();
    } catch (err) {
      pushToast({
        title: 'Update failed',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-[#070B14] dark:text-slate-100">
      <Sidebar
        activeSection={section}
        onSelect={(s) => handleNavigate(s)}
        user={user}
        unreadNotifications={unreadCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex flex-1 flex-col min-w-0">
        <TopBar
          activeSection={section}
          assistantName={user.preferences.assistantName || 'SARA'}
          notifications={notifications}
          unreadCount={unreadCount}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onNavigate={(s) => handleNavigate(s)}
          onMarkRead={markRead}
          onMarkAllRead={markAllRead}
        />

        <main className="flex-1">
          {section === 'dashboard' && (
            <DashboardPage
              user={user}
              tasks={tasks}
              reminders={reminders}
              conversations={conversations}
              loading={loadingData}
              voice={voice}
              onNavigate={handleNavigate}
              onToggleTask={handleToggleTask}
              onSnoozeReminder={handleSnoozeReminder}
              onCompleteReminder={handleCompleteReminder}
              onDataMutated={loadWorkspaceData}
            />
          )}

          {section === 'chat' && (
            <ChatPage
              assistantName={user.preferences.assistantName || 'SARA'}
              aiProvider={user.preferences.aiProvider || 'auto'}
              initialConversationId={selectedConversationId}
              voice={voice}
              onChangeProvider={async (aiProvider) => {
                await updatePreferences({ aiProvider });
              }}
              onDataMutated={loadWorkspaceData}
            />
          )}

          {section === 'voice' && (
            <VoicePage user={user} voice={voice} onUpdatePreferences={updatePreferences} />
          )}

          {section === 'tasks' && (
            <TasksPage tasks={tasks} loading={loadingData} onRefresh={loadWorkspaceData} />
          )}

          {section === 'reminders' && (
            <RemindersPage
              reminders={reminders}
              loading={loadingData}
              defaultTimezone={user.preferences.timezone}
              onRefresh={loadWorkspaceData}
              onRequestBrowserPermission={requestBrowserPermission}
            />
          )}

          {section === 'memory' && (
            <MemoryPage user={user} onUpdatePreferences={updatePreferences} />
          )}

          {section === 'settings' && (
            <SettingsPage
              user={user}
              onUpdatePreferences={updatePreferences}
              onLogout={logout}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <WorkspaceShell />
        <ToastContainer />
      </AuthProvider>
    </ToastProvider>
  );
}
