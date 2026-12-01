import {
  normalizeCursorList,
  webAdminApi,
  type CursorPaginatedResult,
  type FeTypes,
} from "@/lib/api";

export type NotificationType = "critical" | "warning" | "info" | "success";

export type NotificationItem = {
  id: string;
  title: string;
  message: string;
  type: NotificationType;
  category?: string;
  resourceType?: string;
  resourceId?: string;
  data?: Record<string, unknown>;
  isRead: boolean;
  createdAt: string;
  readAt?: string | null;
};

type ApiNotificationItem = Partial<FeTypes.NotificationInboxItem> & {
  id?: string;
  type?: string;
};

function normalizeSeverity(raw: unknown): NotificationType {
  const val = String(raw ?? "info").toLowerCase();
  if (val === "critical" || val === "warning" || val === "success") return val;
  return "info";
}

function mapNotification(item: ApiNotificationItem): NotificationItem {
  return {
    id: item._id ?? item.id ?? "",
    title: item.title ?? "",
    message: item.message ?? "",
    type: normalizeSeverity(item.severity ?? item.type),
    category: item.category,
    resourceType: item.resourceType,
    resourceId: item.resourceId,
    data: item.data,
    isRead: Boolean(item.isRead),
    createdAt: item.createdAt ?? "",
    readAt: item.readAt ?? null,
  };
}

export async function getNotifications(query?: {
  page?: number;
  limit?: number;
  cursor?: string;
  unreadOnly?: boolean;
  severity?: FeTypes.NotificationSeverity;
}): Promise<NotificationItem[]> {
  const res = await webAdminApi.notificationsFindAll({
    query: {
      sortBy: "createdAt",
      sortOrder: -1,
      limit: 20,
      ...(query ?? {}),
    },
  });
  const dataObj = res?.data as Record<string, unknown> | undefined;
  const rawList = Array.isArray(dataObj?.notifications)
    ? dataObj.notifications
    : res;
  const normalized = normalizeCursorList<ApiNotificationItem>(rawList);
  return normalized.items.map(mapNotification).filter((x) => x.id.length > 0);
}

export async function getNotificationsPage(query?: {
  page?: number;
  limit?: number;
  cursor?: string;
  unreadOnly?: boolean;
  severity?: FeTypes.NotificationSeverity;
}): Promise<CursorPaginatedResult<NotificationItem>> {
  const res = await webAdminApi.notificationsFindAll({
    query: {
      sortBy: "createdAt",
      sortOrder: -1,
      limit: 20,
      ...(query ?? {}),
    },
  });
  const dataObj = res?.data as Record<string, unknown> | undefined;
  const rawList = Array.isArray(dataObj?.notifications)
    ? dataObj.notifications
    : res;
  const normalized = normalizeCursorList<ApiNotificationItem>(rawList);
  return {
    ...normalized,
    items: normalized.items.map(mapNotification).filter((x) => x.id.length > 0),
  };
}

export async function getUnreadNotificationCount(): Promise<number> {
  const res = await webAdminApi.notificationsCountUnread();
  return res.data?.unreadCount ?? 0;
}

export async function getNotificationById(
  notificationId: string,
): Promise<NotificationItem> {
  const res = await webAdminApi.notificationsFindOne({
    params: { id: notificationId },
  });
  return mapNotification(res.data as ApiNotificationItem);
}

export async function markAllNotificationsAsRead(): Promise<{
  modifiedCount: number;
}> {
  const res = await webAdminApi.notificationsMarkAllAsRead();
  return res.data;
}

export async function markNotificationAsRead(
  notificationId: string,
): Promise<NotificationItem> {
  const res = await webAdminApi.notificationsUpdate({
    params: { id: notificationId },
    body: { read: true },
  });
  return mapNotification(res.data as ApiNotificationItem);
}

export async function deleteNotification(
  notificationId: string,
): Promise<{ statusCode: number; message: string }> {
  return webAdminApi.notificationsDelete({
    params: { id: notificationId },
  });
}
