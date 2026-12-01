import {
  Bell,
  CheckCircle2,
  Clock3,
  FileText,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "./button";

export type NotificationType = "info" | "success" | "warning" | "critical";

export type NotificationTypeMeta = {
  icon: typeof Bell;
  iconColor: string;
  iconBg: string;
  badgeTextKey: string;
  badgeFallback: string;
  badgeClass: string;
};

interface NotificationDetailCardProps {
  id: string | number;
  title?: string;
  message?: string;
  isRead?: boolean;
  createdAt?: Date | string;
  type?: NotificationType;
  isOpen: boolean;
  isBusy?: boolean;
  onClose: () => void;
  onDismiss?: () => void;
  onPrimaryAction?: () => void;
  primaryActionLabel?: string;
  dismissLabel?: string;
}

export const notificationTypeMap: Record<
  NotificationType,
  NotificationTypeMeta
> = {
  info: {
    icon: Bell,
    iconColor: "text-sky-600 dark:text-sky-400",
    iconBg: "bg-sky-50 dark:bg-sky-900/30",
    badgeTextKey: "notifications.typeInfo",
    badgeFallback: "Information",
    badgeClass:
      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300",
  },
  success: {
    icon: CheckCircle2,
    iconColor: "text-emerald-600 dark:text-emerald-400",
    iconBg: "bg-emerald-50 dark:bg-emerald-900/30",
    badgeTextKey: "notifications.typeSuccess",
    badgeFallback: "Completed",
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  warning: {
    icon: FileText,
    iconColor: "text-amber-500 dark:text-amber-400",
    iconBg: "bg-amber-50 dark:bg-amber-900/30",
    badgeTextKey: "notifications.typeWarning",
    badgeFallback: "Attention Required",
    badgeClass:
      "border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  },
  critical: {
    icon: ShieldAlert,
    iconColor: "text-red-600 dark:text-red-400",
    iconBg: "bg-red-50 dark:bg-red-900/30",
    badgeTextKey: "notifications.typeCritical",
    badgeFallback: "Critical",
    badgeClass:
      "border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300",
  },
};

function formatDateTime(value: Date | string, locale: string) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function NotificationDetailCard({
  id,
  title,
  message,
  isRead,
  createdAt = new Date(),
  type = "info",
  isOpen,
  isBusy = false,
  onClose,
  onDismiss,
  onPrimaryAction,
  primaryActionLabel,
  dismissLabel,
}: NotificationDetailCardProps) {
  const { t } = useTranslation();

  if (!isOpen) return null;

  const currentType = notificationTypeMap[type] ?? notificationTypeMap.info;
  const TypeIcon = currentType.icon;
  const dateLocale = t("notifications.dateLocale", "en-US");
  const resolvedTitle =
    title || t("notifications.untitled", "Untitled notification");
  const resolvedMessage =
    message ||
    t("notifications.emptyMessage", "No additional details for this notification.");
  const resolvedDismissLabel =
    dismissLabel || t("notifications.deleteNotification", "Delete");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <button
        type="button"
        aria-label={t("notifications.close", "Close notification detail")}
        onClick={onClose}
        className="absolute inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-[1px]"
      />

      <div className="relative z-10 w-full max-w-2xl overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="p-6 sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-4">
              <div
                className={`inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${currentType.iconBg}`}
              >
                <TypeIcon className={`h-7 w-7 ${currentType.iconColor}`} />
              </div>

              <div className="min-w-0">
                <h3 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                  {resolvedTitle}
                </h3>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock3 className="h-4 w-4" />
                    {formatDateTime(createdAt, dateLocale)}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-semibold ${currentType.badgeClass}`}
                  >
                    <span className="mr-1.5 h-2 w-2 rounded-full bg-current/70" />
                    {t(currentType.badgeTextKey, currentType.badgeFallback)}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 dark:text-slate-500 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-300"
              aria-label={t("notifications.close", "Close")}
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="my-5 border-t border-slate-200 dark:border-slate-800" />

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {t("notifications.details", "Details")}
            </p>
            <div className="mt-3 whitespace-pre-line rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              {resolvedMessage}
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between text-xs text-slate-400 dark:text-slate-500">
            <div className="inline-flex items-center gap-2">
              <Bell className="h-4 w-4" />
              <span>
                {t("notifications.idLabel", "Notification #")}
                {id}
              </span>
            </div>
            {typeof isRead === "boolean" && (
              <span
                className={`font-semibold ${
                  isRead
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-amber-600 dark:text-amber-400"
                }`}
              >
                {isRead
                  ? t("notifications.read", "Read")
                  : t("notifications.unread", "Unread")}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 px-6 py-4">
          {onDismiss && (
            <Button
              type="button"
              variant="outline"
              disabled={isBusy}
              className="rounded-xl border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              onClick={onDismiss}
            >
              <Trash2 className="mr-1.5 h-4 w-4" />
              {resolvedDismissLabel}
            </Button>
          )}
          {onPrimaryAction && primaryActionLabel && (
            <Button
              type="button"
              disabled={isBusy}
              className="rounded-xl bg-[var(--color-brand)] text-slate-950 hover:bg-[var(--color-brand-hover)]"
              onClick={onPrimaryAction}
            >
              {primaryActionLabel}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={isBusy}
            className="rounded-xl border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            onClick={onClose}
          >
            {t("notifications.close", "Close")}
          </Button>
        </div>
      </div>
    </div>
  );
}
