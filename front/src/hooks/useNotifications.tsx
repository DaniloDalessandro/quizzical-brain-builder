'use client';

import { useState, useEffect, useCallback, useRef, createContext, useContext } from 'react';
import { API } from '@/lib/api';

export interface Notification {
  id:              string;
  type:            string;
  title:           string;
  body:            string;
  is_read:         boolean;
  link:            string;
  invite_id:       string | null;
  invite_quiz_id:  string | null;
  created_at:      string;
}

interface NotificationState {
  notifications: Notification[];
  unread_count:  number;
}

interface NotificationsContextValue {
  notifications: Notification[];
  unreadCount:   number;
  loading:       boolean;
  markRead:      (id: string) => Promise<void>;
  markAllRead:   () => Promise<void>;
  refetch:       () => Promise<void>;
}

export const NotificationsContext = createContext<NotificationsContextValue | null>(null);

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const [state,   setState]   = useState<NotificationState>({ notifications: [], unread_count: 0 });
  const [loading, setLoading] = useState(false);
  const intervalRef    = useRef<ReturnType<typeof setInterval> | null>(null);
  const initialFetched = useRef(false);

  const fetch_ = useCallback(async () => {
    // Só mostra loading no primeiro fetch; polls subsequentes são silenciosos
    const isFirst = !initialFetched.current;
    if (isFirst) setLoading(true);
    try {
      const res = await fetch(`${API}/simulados/notifications/`, { credentials: 'include' });
      if (res.status === 401) {
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setState({ notifications: data.notifications ?? [], unread_count: data.unread_count ?? 0 });
      }
    } catch { /* silencioso */ } finally {
      if (isFirst) {
        setLoading(false);
        initialFetched.current = true;
      }
    }
  }, []);

  useEffect(() => {
    fetch_();
    intervalRef.current = setInterval(fetch_, 30_000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [fetch_]);

  const markRead = useCallback(async (id: string) => {
    setState(s => ({
      ...s,
      notifications: s.notifications.map(n => n.id === id ? { ...n, is_read: true } : n),
      unread_count:  Math.max(0, s.unread_count - 1),
    }));
    try {
      await fetch(`${API}/simulados/notifications/${id}/read/`, {
        method: 'POST', credentials: 'include',
      });
    } catch { /* silencioso */ }
  }, []);

  const markAllRead = useCallback(async () => {
    setState(s => ({
      notifications: s.notifications.map(n => ({ ...n, is_read: true })),
      unread_count: 0,
    }));
    try {
      await fetch(`${API}/simulados/notifications/read-all/`, {
        method: 'POST', credentials: 'include',
      });
    } catch { /* silencioso */ }
  }, []);

  return (
    <NotificationsContext.Provider value={{
      notifications: state.notifications,
      unreadCount:   state.unread_count,
      loading,
      markRead,
      markAllRead,
      refetch: fetch_,
    }}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications(): NotificationsContextValue {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error('useNotifications must be used inside NotificationsProvider');
  return ctx;
}
