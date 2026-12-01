import { useCallback, useEffect, useRef, useState } from "react";
import { useAuthStore } from "@repo/ui/store/useAuthStore";
import {
  connectNotificationsSocket,
  extractApiErrorMessage,
  notificationsSocket,
  SOCKET_EVENTS,
  type FeTypes,
} from "@/lib/api";
import {
  deleteNotification,
  getNotifications,
  getUnreadNotificationCount,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  type NotificationItem,
  type NotificationType,
} from "../services/notifications.service";

export { useNotificationSync } from "./useNotificationSync";

export const CARE_ALERTS_INVALIDATED_EVENT = "care:alerts-invalidated";

type SocketNotificationPayload = {
  userId?: string;
  action?:
    | "send"
    | "mark_read"
    | "mark_all_read"
    | "deleted"
    | "care_alerts_invalidated"
    | "care_alert_consultation_linked";
  notification?: {
    id?: string;
    title?: string;
    message?: string;
    category?: string;
    isRead?: boolean;
    createdAt?: string;
    severity?: NotificationType;
    type?: NotificationType;
  };
};

function playNotificationSound() {
  if (typeof window === "undefined") return;

  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.1);

    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Autoplay restrictions or audio disabled
  }
}

export async function unlockNotificationSound() {
  if (typeof window === "undefined") return;
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (AudioContextClass) {
      const ctx = new AudioContextClass();
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
    }
  } catch {
    // ignore
  }
}

export type UseNotificationsOptions = {
  enabled?: boolean;
};

export function useNotifications(options: UseNotificationsOptions = {}) {
  const { enabled = true } = options;
  const accessToken = useAuthStore((state) => state.token);
  const currentUserId = useAuthStore((state) => state.user?.id);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [serverUnreadCount, setServerUnreadCount] = useState<number | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const seenRealtimeIdsRef = useRef<Set<string>>(new Set());
  const busyIdsRef = useRef<Set<string>>(new Set());
  const refreshingRef = useRef(false);

  const syncUnreadCount = useCallback(async () => {
    try {
      const count = await getUnreadNotificationCount();
      setServerUnreadCount(count);
    } catch {
      // Keep local derived unread count if count-unread fails transiently
    }
  }, []);

  const loadInbox = useCallback(
    async (mode: "initial" | "refresh" | "silent" = "initial") => {
      if (!enabled) return;
      if (mode === "refresh" && refreshingRef.current) return;

      if (mode === "initial") setIsLoading(true);
      if (mode === "refresh") {
        refreshingRef.current = true;
        setIsRefreshing(true);
      }
      if (mode !== "silent") setError(null);

      try {
        const [items, count] = await Promise.all([
          getNotifications(),
          getUnreadNotificationCount().catch(() => null),
        ]);
        const sorted = [...items].sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        );
        setNotifications(sorted);
        setServerUnreadCount(count);
      } catch (err) {
        if (mode !== "silent") {
          setError(extractApiErrorMessage(err));
        }
      } finally {
        if (mode === "initial") setIsLoading(false);
        if (mode === "refresh") {
          refreshingRef.current = false;
          setIsRefreshing(false);
        }
      }
    },
    [enabled],
  );

  const fetchNotifications = useCallback(
    () => loadInbox("refresh"),
    [loadInbox],
  );

  useEffect(() => {
    if (!enabled || !currentUserId) return;
    const timer = setTimeout(() => {
      void loadInbox("initial");
    }, 0);
    return () => clearTimeout(timer);
  }, [enabled, currentUserId, loadInbox]);

  useEffect(() => {
    if (!enabled || !currentUserId) return;

    const token = accessToken || localStorage.getItem("accessToken") || "";
    if (!token) return;

    if (!connectNotificationsSocket(token)) {
      return;
    }

    const handleNotificationV1 = (
      hint: FeTypes.RealtimeNotificationInboxHint,
    ) => {
      if (hint?.notificationId) {
        if (
          hint.action === "send" &&
          seenRealtimeIdsRef.current.has(hint.notificationId)
        ) {
          return;
        }
        seenRealtimeIdsRef.current.add(hint.notificationId);
      }
      if (hint?.action === "send" || hint?.type === "notification.realtime") {
        playNotificationSound();
      }
      void loadInbox("silent");
    };

    const handleNotificationEvent = (payload: SocketNotificationPayload) => {
      const action = payload.action;
      const notification = payload.notification;

      if (!action) return;

      if (action === "care_alerts_invalidated") {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent(CARE_ALERTS_INVALIDATED_EVENT));
        }
        return;
      }

      if (action === "mark_all_read") {
        setNotifications((prev) =>
          prev.map((item) => ({ ...item, isRead: true })),
        );
        setServerUnreadCount(0);
        return;
      }

      if (!notification?.id) {
        void loadInbox("silent");
        return;
      }

      if (action === "send") {
        const nextItem: NotificationItem = {
          id: notification.id,
          title: notification.title || "",
          message: notification.message || "",
          type: notification.severity || notification.type || "info",
          category: notification.category,
          isRead: Boolean(notification.isRead),
          createdAt: notification.createdAt || new Date().toISOString(),
        };

        setNotifications((prev) => {
          const exists = prev.some((item) => item.id === nextItem.id);
          if (exists) return prev;
          playNotificationSound();
          return [nextItem, ...prev];
        });
        void syncUnreadCount();
        return;
      }

      if (action === "mark_read") {
        setNotifications((prev) =>
          prev.map((item) =>
            item.id === notification.id
              ? { ...item, isRead: Boolean(notification.isRead) }
              : item,
          ),
        );
        void syncUnreadCount();
        return;
      }

      if (action === "deleted") {
        setNotifications((prev) =>
          prev.filter((item) => item.id !== notification.id),
        );
        void syncUnreadCount();
      }
    };

    notificationsSocket.on(
      SOCKET_EVENTS.notifications.server.notificationsV1,
      handleNotificationV1,
    );
    notificationsSocket.on(
      SOCKET_EVENTS.notifications.server.notifications,
      handleNotificationEvent,
    );

    return () => {
      notificationsSocket.off(
        SOCKET_EVENTS.notifications.server.notificationsV1,
        handleNotificationV1,
      );
      notificationsSocket.off(
        SOCKET_EVENTS.notifications.server.notifications,
        handleNotificationEvent,
      );
    };
  }, [accessToken, currentUserId, enabled, loadInbox, syncUnreadCount]);

  const markAllAsRead = useCallback(async () => {
    if (isMarkingAll) return;
    setIsMarkingAll(true);
    setError(null);
    try {
      await markAllNotificationsAsRead();
      setNotifications((prev) =>
        prev.map((item) => ({ ...item, isRead: true })),
      );
      setServerUnreadCount(0);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setIsMarkingAll(false);
    }
  }, [isMarkingAll]);

  const markAsRead = useCallback(
    async (notificationId: string) => {
      if (!notificationId || busyIdsRef.current.has(notificationId)) return;
      const target = notifications.find((item) => item.id === notificationId);
      if (target?.isRead) return;

      busyIdsRef.current.add(notificationId);
      setError(null);
      try {
        const updated = await markNotificationAsRead(notificationId);
        setNotifications((prev) =>
          prev.map((item) =>
            item.id === updated.id
              ? { ...item, isRead: updated.isRead, readAt: updated.readAt }
              : item,
          ),
        );
        void syncUnreadCount();
      } catch (err) {
        setError(extractApiErrorMessage(err));
      } finally {
        busyIdsRef.current.delete(notificationId);
      }
    },
    [notifications, syncUnreadCount],
  );

  const remove = useCallback(
    async (notificationId: string) => {
      if (!notificationId || busyIdsRef.current.has(notificationId)) return;
      busyIdsRef.current.add(notificationId);
      setError(null);
      try {
        await deleteNotification(notificationId);
        setNotifications((prev) =>
          prev.filter((item) => item.id !== notificationId),
        );
        void syncUnreadCount();
      } catch (err) {
        setError(extractApiErrorMessage(err));
      } finally {
        busyIdsRef.current.delete(notificationId);
      }
    },
    [syncUnreadCount],
  );

  const localUnreadCount = notifications.filter((item) => !item.isRead).length;
  const unreadCount = serverUnreadCount ?? localUnreadCount;

  return {
    notifications,
    unreadCount,
    isLoading,
    isRefreshing,
    isMarkingAll,
    error,
    refresh: fetchNotifications,
    markAllAsRead,
    markAsRead,
    remove,
  };
}
