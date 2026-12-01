import { Bell, CheckCheck, RefreshCw, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ThemeLanguageToggle } from "../components/ThemeLanguageToggle";
import {
  NotificationDetailCard,
  type NotificationType,
  notificationTypeMap,
} from "../components/ui/noti-detail-card";
import { Skeleton } from "../components/ui/skeleton";

type NotificationItem = {
  id: string;
  title: string;
  message: string;
  time?: string;
  createdAt: string;
  read: boolean;
  type: NotificationType;
  primaryActionLabel?: string;
};

type TopHeaderProps = {
  showNotifications?: boolean;
  notifications?: NotificationItem[];
  unreadCount?: number;
  isLoading?: boolean;
  isRefreshing?: boolean;
  isMarkingAll?: boolean;
  error?: string | null;
  onRefresh?: () => void;
  onMarkAllAsRead?: () => void;
  onMarkAsRead?: (id: string) => void;
  onDelete?: (id: string) => void;
  onPrimaryAction?: (id: string) => void;
};

function formatNotificationTime(createdAt: string | undefined, locale: string) {
  if (!createdAt) return "";
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(locale);
}

export function TopHeader({
  showNotifications = true,
  notifications = [],
  unreadCount,
  isLoading = false,
  isRefreshing = false,
  isMarkingAll = false,
  error,
  onRefresh,
  onMarkAllAsRead,
  onMarkAsRead,
  onDelete,
  onPrimaryAction,
}: TopHeaderProps) {
  const { t } = useTranslation();
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [showAllNoti, setShowAllNoti] = useState(false);
  const [selectedNotificationId, setSelectedNotificationId] = useState<
    string | null
  >(null);
  const dateLocale = t("notifications.dateLocale", "en-US");

  const handleShowAllNoti = () => {
    setShowAllNoti((show) => !show);
  };

  const handleToggleNotificationDropdown = () => {
    setNotificationOpen((prev) => {
      const next = !prev;
      if (!next) {
        setShowAllNoti(false);
      }
      return next;
    });
  };

  const resolvedUnreadCount = useMemo(() => {
    if (typeof unreadCount === "number") return unreadCount;
    return notifications.filter((item) => !item.read).length;
  }, [notifications, unreadCount]);

  const selectedNotification = notifications.find(
    (item) => item.id === selectedNotificationId,
  );

  const handleOpenNotificationDetail = (id: string) => {
    onMarkAsRead?.(id);
    setSelectedNotificationId(id);
    setNotificationOpen(false);
    setShowAllNoti(false);
  };

  const visibleNotifications = showAllNoti
    ? notifications
    : notifications.slice(0, 5);

  return (
    <header className="h-16 bg-white dark:bg-slate-900 shadow-sm border-b border-transparent dark:border-slate-800 flex items-center justify-between px-6">
      <div className="flex items-center gap-4">
        <h3 className="text-xlg font-semibold text-gray-800 dark:text-slate-100" />
      </div>

      <div className="flex items-center gap-4">
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 dark:text-slate-400" />
          <input
            type="text"
            placeholder={t("topHeader.searchPlaceholder", "Search...")}
            className="pl-10 pr-4 py-2 border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-gray-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#84cc16] w-64"
          />
        </div>

        {/* Theme & Language Toggle */}
        <ThemeLanguageToggle />

        {/* Notification */}
        {showNotifications && (
          <div className="relative">
          <button
            type="button"
            onClick={handleToggleNotificationDropdown}
            className="relative flex items-center justify-center text-[#6B7280] dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 p-2 rounded-lg transition-colors"
            aria-label={t("topHeader.notifications", "Notifications")}
          >
            <Bell className="w-5 h-5" />
            {resolvedUnreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-red-600 text-white text-[11px] leading-5 text-center font-semibold">
                {resolvedUnreadCount > 9 ? "9+" : resolvedUnreadCount}
              </span>
            )}
          </button>

          {notificationOpen && (
            <div className="absolute right-0 top-12 w-96 max-w-[90vw] rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl z-50">
              <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-gray-100 dark:border-slate-800">
                <p className="text-sm font-semibold text-gray-900 dark:text-slate-100">
                  {t("topHeader.notifications", "Notifications")}
                </p>
                <div className="flex items-center gap-2">
                  {onRefresh && (
                    <button
                      type="button"
                      onClick={onRefresh}
                      disabled={isRefreshing || isLoading}
                      className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                      title={t("topHeader.refreshNotifications", "Refresh")}
                      aria-label={t("topHeader.refreshNotifications", "Refresh")}
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                      />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onMarkAllAsRead}
                    disabled={isMarkingAll || resolvedUnreadCount === 0}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#3B7BF8] dark:text-sky-400 hover:opacity-80 disabled:opacity-40"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    {t("topHeader.markAsRead", "Mark all read")}
                  </button>
                </div>
              </div>

              {error && (
                <div className="px-4 py-2 text-xs text-rose-600 dark:text-rose-400 bg-rose-50/70 dark:bg-rose-950/30">
                  {error}
                </div>
              )}

              {isLoading ? (
                <div className="p-3 space-y-2.5">
                  {[1, 2, 3].map((row) => (
                    <div key={row} className="flex items-start gap-3 p-2">
                      <Skeleton className="h-9 w-9 rounded-xl shrink-0" />
                      <div className="flex-1 space-y-1.5">
                        <Skeleton className="h-3.5 w-3/4 rounded" />
                        <Skeleton className="h-3 w-full rounded" />
                        <Skeleton className="h-2.5 w-1/3 rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : visibleNotifications.length === 0 ? (
                <div className="px-4 py-8 text-center">
                  <Bell className="mx-auto mb-2 h-6 w-6 text-slate-300 dark:text-slate-600" />
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t("topHeader.noNotifications", "You have no notifications yet.")}
                  </p>
                </div>
              ) : (
                <ul
                  className={`py-1 ${showAllNoti ? "max-h-[32rem] overflow-y-auto" : ""}`}
                >
                  {visibleNotifications.map((item) => {
                    const currentType =
                      notificationTypeMap[item.type] ?? notificationTypeMap.info;
                    const ItemIcon = currentType.icon;
                    const displayTime =
                      item.time ||
                      formatNotificationTime(item.createdAt, dateLocale);

                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => handleOpenNotificationDetail(item.id)}
                          className={`w-full text-left px-4 py-3 hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors ${
                            item.read
                              ? "bg-white dark:bg-slate-900"
                              : "bg-[#F9FAFB] dark:bg-slate-800/50"
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <div className="relative mt-0.5">
                              <div
                                className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${currentType.iconBg}`}
                              >
                                <ItemIcon
                                  className={`h-4.5 w-4.5 ${currentType.iconColor}`}
                                />
                              </div>
                              {!item.read && (
                                <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-brand" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-gray-900 dark:text-slate-100 truncate">
                                {item.title}
                              </p>
                              <p className="text-xs text-gray-500 dark:text-slate-400 mt-1 line-clamp-2">
                                {item.message}
                              </p>
                              {displayTime && (
                                <p className="text-[11px] text-gray-400 dark:text-slate-500 mt-1">
                                  {displayTime}
                                </p>
                              )}
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {notifications.length > 5 && (
                <div className="border-t border-gray-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={handleShowAllNoti}
                    className="w-full py-2.5 text-xs text-center text-[#3B7BF8] dark:text-sky-400 font-medium hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors rounded-b-xl"
                  >
                    {showAllNoti
                      ? t("topHeader.showLess", "Show less")
                      : t("topHeader.viewAllNotifications", "View all notifications")}
                  </button>
                </div>
              )}
            </div>
          )}
          </div>
        )}
      </div>

      {showNotifications && selectedNotification && (
        <NotificationDetailCard
          id={selectedNotification.id}
          title={selectedNotification.title}
          message={selectedNotification.message}
          isRead={selectedNotification.read}
          createdAt={selectedNotification.createdAt}
          type={selectedNotification.type}
          isOpen={true}
          onClose={() => setSelectedNotificationId(null)}
          onDismiss={
            onDelete
              ? () => {
                  onDelete(selectedNotification.id);
                  setSelectedNotificationId(null);
                }
              : undefined
          }
          onPrimaryAction={
            onPrimaryAction
              ? () => {
                  onPrimaryAction(selectedNotification.id);
                  setSelectedNotificationId(null);
                }
              : undefined
          }
          primaryActionLabel={selectedNotification.primaryActionLabel}
        />
      )}
    </header>
  );
}
