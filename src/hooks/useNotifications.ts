import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api.ts';
import type { NotificationItem } from '../types/index.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';

export function useNotifications() {
  const { isAuthenticated, user } = useAuth();
  const { pushToast } = useToast();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const seenIdsRef = useRef<Set<string>>(new Set());

  const inAppEnabled = Boolean(user?.preferences?.notifications?.inApp);
  const browserEnabled = Boolean(user?.preferences?.notifications?.browser);

  const fetchNotifications = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await api.profile.listNotifications(false);
      const list = Array.isArray(res?.notifications) ? res.notifications : [];
      setNotifications(list);

      for (const notif of list) {
        if (!notif.read && !seenIdsRef.current.has(notif._id)) {
          seenIdsRef.current.add(notif._id);

          if (inAppEnabled) {
            pushToast({
              title: notif.title,
              message: notif.message,
              variant: 'info',
            });
          }

          if (
            browserEnabled &&
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted'
          ) {
            new Notification(notif.title, { body: notif.message });
          }
        }
      }
    } catch {
      // ignore background poll failures
    }
  }, [browserEnabled, inAppEnabled, isAuthenticated, pushToast]);

  useEffect(() => {
    if (!isAuthenticated) {
      setNotifications([]);
      seenIdsRef.current.clear();
      return;
    }
    void fetchNotifications();
    const timer = setInterval(() => {
      void fetchNotifications();
    }, 15_000);
    return () => clearInterval(timer);
  }, [fetchNotifications, isAuthenticated]);

  const markRead = useCallback(async (id: string) => {
    await api.profile.markNotificationRead(id);
    setNotifications((prev) =>
      (Array.isArray(prev) ? prev : []).map((n) => (n._id === id ? { ...n, read: true } : n))
    );
  }, []);

  const markAllRead = useCallback(async () => {
    await api.profile.markAllNotificationsRead();
    setNotifications((prev) => (Array.isArray(prev) ? prev : []).map((n) => ({ ...n, read: true })));
  }, []);

  const requestBrowserPermission = useCallback(async () => {
    if (typeof Notification === 'undefined') return 'denied';
    return await Notification.requestPermission();
  }, []);

  const safeNotifications = Array.isArray(notifications) ? notifications : [];
  const unreadCount = safeNotifications.filter((n) => !n.read).length;

  return {
    notifications: safeNotifications,
    unreadCount,
    fetchNotifications,
    markRead,
    markAllRead,
    requestBrowserPermission,
  };
}
