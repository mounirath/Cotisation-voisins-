import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type AppNotificationKind = 'chat' | 'inbox' | 'announcement' | 'social' | 'cotisation';

export interface AppNotification {
  id: string;
  kind: AppNotificationKind;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  senderName?: string;
  targetId?: string;
}

const MAX_NOTIFICATIONS = 40;
const SOUND_KEY = 'r54_notif_sound';
const ITEMS_KEY_PREFIX = 'r54_notif_items_';

function getBrowserPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

function loadSoundPref(): boolean {
  try {
    const raw = window.localStorage.getItem(SOUND_KEY);
    if (raw === null) return true;
    return raw === '1';
  } catch {
    return true;
  }
}

function loadStoredItems(userId: string | undefined): AppNotification[] {
  if (!userId) return [];
  try {
    const raw = window.localStorage.getItem(ITEMS_KEY_PREFIX + userId);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_NOTIFICATIONS);
  } catch {
    return [];
  }
}

function playNotificationChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.09);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.07, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);

    osc.onended = () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    // Browser autoplay policy may block audio until user interaction.
  }
}

async function sendBrowserNotification(title: string, body: string, tag: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const options: NotificationOptions = {
    body: body.slice(0, 140),
    icon: '/pwa-192x192.png',
    badge: '/favicon-64x64.png',
    tag,
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return;
      }
    }
    new Notification(title, options);
  } catch {
    // Ignore notification display failures in restricted browser contexts.
  }
}

export function useNotifications(userId: string | undefined) {
  const [items, setItems] = useState<AppNotification[]>(() => loadStoredItems(userId));
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getBrowserPermission()
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => loadSoundPref());
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  // Reload per-user notifications when user changes
  useEffect(() => {
    setItems(loadStoredItems(userId));
  }, [userId]);

  // Persist notifications per user
  useEffect(() => {
    if (!userId) return;
    try {
      window.localStorage.setItem(
        ITEMS_KEY_PREFIX + userId,
        JSON.stringify(items.slice(0, MAX_NOTIFICATIONS))
      );
    } catch {
      // Ignore storage quota failures.
    }
  }, [items, userId]);

  // Sync browser notification permission when window regains focus
  useEffect(() => {
    const syncPerm = () => setPermission(getBrowserPermission());
    window.addEventListener('focus', syncPerm);
    return () => window.removeEventListener('focus', syncPerm);
  }, []);

  const unreadCount = useMemo(
    () => items.reduce((acc, n) => acc + (n.read ? 0 : 1), 0),
    [items]
  );

  const requestPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermission('unsupported');
      return 'unsupported' as const;
    }
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      return result;
    } catch {
      const current = getBrowserPermission();
      setPermission(current);
      return current;
    }
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SOUND_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors.
      }
      if (next) {
        playNotificationChime();
      }
      return next;
    });
  }, []);

  const pushNotification = useCallback(
    (
      payload: Omit<AppNotification, 'createdAt' | 'read'> & {
        createdAt?: string;
        showSystemAlert?: boolean;
        playSound?: boolean;
      }
    ) => {
      const entry: AppNotification = {
        id: payload.id,
        kind: payload.kind,
        title: payload.title,
        body: payload.body,
        createdAt: payload.createdAt || new Date().toISOString(),
        read: false,
        senderName: payload.senderName,
        targetId: payload.targetId,
      };

      setItems((prev) => {
        if (prev.some((n) => n.id === entry.id)) return prev;
        return [entry, ...prev].slice(0, MAX_NOTIFICATIONS);
      });

      if (payload.playSound !== false && soundRef.current) {
        playNotificationChime();
      }

      if (payload.showSystemAlert !== false && document.visibilityState === 'hidden') {
        void sendBrowserNotification(entry.title, entry.body, entry.kind + '-' + entry.id);
      } else if (payload.showSystemAlert === true) {
        void sendBrowserNotification(entry.title, entry.body, entry.kind + '-' + entry.id);
      }
    },
    []
  );

  const markRead = useCallback((id: string) => {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }, []);

  const markAllRead = useCallback(() => {
    setItems((prev) => prev.map((n) => (n.read ? n : { ...n, read: true })));
  }, []);

  const clearAll = useCallback(() => {
    setItems([]);
  }, []);

  const markKindRead = useCallback((kind: AppNotificationKind) => {
    setItems((prev) => prev.map((n) => (n.kind === kind ? { ...n, read: true } : n)));
  }, []);

  return {
    notifications: items,
    unreadCount,
    permission,
    soundEnabled,
    requestPermission,
    toggleSound,
    pushNotification,
    markRead,
    markAllRead,
    markKindRead,
    clearAll,
  };
}
