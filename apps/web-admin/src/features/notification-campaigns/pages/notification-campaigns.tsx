import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Ban,
  CalendarClock,
  Edit,
  Eye,
  Megaphone,
  Plus,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { Skeleton } from "@repo/ui/components/ui/skeleton";
import { ConfirmationModal } from "@repo/ui/components/complex-modal/ConfirmationModal";
import { showToast } from "@repo/ui/components/ui/toasts";
import { type FeTypes } from "@/lib/api";
import { useNotificationCampaigns } from "../hooks/useNotificationCampaigns";
import {
  notificationCampaignsService,
  parseCampaignError,
} from "../services/notification-campaigns.service";
import { CampaignFormModal } from "../components/campaign-form-modal";
import { CampaignScheduleModal } from "../components/campaign-schedule-modal";
import { CampaignDetailModal } from "../components/campaign-detail-modal";

const STATUS_BADGE_MAP: Record<FeTypes.CampaignStatus, string> = {
  draft:
    "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  scheduled:
    "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
  processing:
    "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
  completed:
    "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  failed: "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
  cancelled:
    "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400",
};

const SEVERITY_BADGE_MAP: Record<FeTypes.NotificationSeverity, string> = {
  info: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800",
  success:
    "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800",
  warning:
    "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800",
  critical:
    "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800",
};

const STATUS_FILTERS: Array<"all" | FeTypes.CampaignStatus> = [
  "all",
  "draft",
  "scheduled",
  "processing",
  "completed",
  "failed",
  "cancelled",
];

export function NotificationCampaigns() {
  const { t } = useTranslation();
  const dateLocale = t("notifications.dateLocale", "en-US");

  const {
    campaigns,
    statusFilter,
    setStatusFilter,
    page,
    setPage,
    hasNextPage,
    isLoading,
    isRefreshing,
    featureDisabled,
    forbidden,
    loadError,
    busyAction,
    setBusyAction,
    loadCampaigns,
    refreshDetail,
  } = useNotificationCampaigns();

  const [formOpen, setFormOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] =
    useState<FeTypes.NotificationCampaign | null>(null);
  const [schedulingCampaign, setSchedulingCampaign] =
    useState<FeTypes.NotificationCampaign | null>(null);
  const [detailCampaign, setDetailCampaign] =
    useState<FeTypes.NotificationCampaign | null>(null);
  const [cancelTarget, setCancelTarget] =
    useState<FeTypes.NotificationCampaign | null>(null);

  useEffect(() => {
    void loadCampaigns("initial", page, statusFilter);
  }, [loadCampaigns, page, statusFilter]);

  const handleOpenDetail = async (item: FeTypes.NotificationCampaign) => {
    setDetailCampaign(item);
    try {
      const fresh = await refreshDetail(item.id);
      setDetailCampaign(fresh);
    } catch {
      // Keep snapshot if background refresh fails
    }
  };

  const handleQuickCancel = async (item: FeTypes.NotificationCampaign) => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      await notificationCampaignsService.cancelCampaign(item.id, item.revision);
      showToast.success(
        t("notificationCampaigns.cancelledSuccess", "Campaign cancelled."),
      );
      await loadCampaigns("refresh");
    } catch (err) {
      showToast.error(parseCampaignError(err).message);
    } finally {
      setBusyAction(false);
    }
  };

  const fmtDate = (iso: string | null | undefined) => {
    if (!iso) return "--";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(dateLocale);
  };

  if (forbidden) {
    return (
      <div className="p-6">
        <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 p-8 text-center">
          <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-rose-500" />
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {t("notificationCampaigns.forbiddenTitle", "Super Admin Only")}
          </h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            {t(
              "notificationCampaigns.forbiddenDesc",
              "Only super administrators can manage notification campaigns.",
            )}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
              <Megaphone className="h-6 w-6 text-[#65a30d] shrink-0" />
              <span>
                {t(
                  "notificationCampaigns.pageTitle",
                  "Notification Campaigns",
                )}
              </span>
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {t(
                "notificationCampaigns.pageSubtitle",
                "Create, schedule, and monitor in-app and FCM broadcast campaigns for patients and doctors.",
              )}
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadCampaigns("refresh")}
              disabled={isRefreshing || isLoading}
              className="whitespace-nowrap shrink-0 inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`}
              />
              {t("notificationCampaigns.refreshBtn", "Refresh")}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingCampaign(null);
                setFormOpen(true);
              }}
              disabled={featureDisabled || busyAction}
              className="whitespace-nowrap shrink-0 inline-flex items-center gap-2 rounded-xl bg-[#a3e635] hover:bg-[#84cc16] px-4 py-2 text-sm font-semibold text-slate-900 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {t("notificationCampaigns.createBtn", "New Campaign")}
            </button>
          </div>
        </div>

        {featureDisabled && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                  {t(
                    "notificationCampaigns.disabledTitle",
                    "Campaign feature is disabled",
                  )}
                </p>
                <p className="text-xs text-amber-700 dark:text-amber-300 mt-0.5">
                  {t(
                    "notificationCampaigns.disabledDesc",
                    "The backend has NOTIFICATION_CAMPAIGNS_ENABLED disabled (503). Enable it in server configuration and retry.",
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadCampaigns("refresh")}
              className="rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-200"
            >
              {t("notificationCampaigns.retryBtn", "Retry")}
            </button>
          </div>
        )}

        {loadError && !featureDisabled && (
          <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-4 text-sm text-rose-700 dark:text-rose-300">
            {loadError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {STATUS_FILTERS.map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setStatusFilter(st);
                  setPage(1);
                }}
                className={`whitespace-nowrap shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-slate-900 text-white dark:bg-[#a3e635] dark:text-slate-900"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                }`}
              >
                {t(`notificationCampaigns.filter_${st}`, st)}
              </button>
            );
          })}
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/70">
              <tr>
                <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                  {t("notificationCampaigns.colCampaign", "Campaign")}
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                  {t("notificationCampaigns.colAudience", "Audience")}
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                  {t("notificationCampaigns.colStatus", "Status")}
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                  {t("notificationCampaigns.colProgress", "Progress")}
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                  {t("notificationCampaigns.colSchedule", "Scheduled")}
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                  {t("notificationCampaigns.colActions", "Actions")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
              {isLoading ? (
                [1, 2, 3, 4].map((row) => (
                  <tr key={row}>
                    <td className="px-4 py-4">
                      <Skeleton className="h-4 w-48 rounded" />
                      <Skeleton className="mt-2 h-3 w-32 rounded" />
                    </td>
                    <td className="px-4 py-4">
                      <Skeleton className="h-4 w-24 rounded" />
                    </td>
                    <td className="px-4 py-4">
                      <Skeleton className="h-5 w-20 rounded-full" />
                    </td>
                    <td className="px-4 py-4">
                      <Skeleton className="h-4 w-20 rounded" />
                    </td>
                    <td className="px-4 py-4">
                      <Skeleton className="h-4 w-28 rounded" />
                    </td>
                    <td className="px-4 py-4 text-right">
                      <Skeleton className="ml-auto h-7 w-24 rounded" />
                    </td>
                  </tr>
                ))
              ) : campaigns.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-12 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    {t(
                      "notificationCampaigns.emptyList",
                      "No notification campaigns found.",
                    )}
                  </td>
                </tr>
              ) : (
                campaigns.map((item) => {
                  const canEdit = item.status === "draft";
                  const canCancel =
                    item.status === "draft" || item.status === "scheduled";
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3.5 max-w-xs">
                        <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {item.title}
                        </p>
                        <div className="mt-1 flex items-center gap-2">
                          <span
                            className={`inline-flex whitespace-nowrap shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                              SEVERITY_BADGE_MAP[item.severity]
                            }`}
                          >
                            {t(
                              `notificationCampaigns.severity_${item.severity}`,
                              item.severity,
                            )}
                          </span>
                          <span className="whitespace-nowrap shrink-0 text-xs text-slate-400 dark:text-slate-500">
                            {item.pushEnabled
                              ? t(
                                  "notificationCampaigns.pushOn",
                                  "Inbox + FCM",
                                )
                              : t(
                                  "notificationCampaigns.pushOff",
                                  "Inbox only",
                                )}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">
                        {item.targetType === "all"
                          ? t(
                              "notificationCampaigns.targetAll",
                              "All active patients & approved doctors",
                            )
                          : item.targetType === "segment"
                            ? (item.targetFilter?.roles ?? [])
                                .map((role) =>
                                  role === "patient"
                                    ? t(
                                        "notificationCampaigns.rolePatient",
                                        "Patients",
                                      )
                                    : role === "doctor"
                                      ? t(
                                          "notificationCampaigns.roleDoctor",
                                          "Approved Doctors",
                                        )
                                      : role,
                                )
                                .join(", ")
                            : `${item.targetFilter?.userIds?.length ?? 0} ${t(
                                "notificationCampaigns.usersUnit",
                                "users",
                              )}`}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span
                          className={`inline-flex whitespace-nowrap shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            STATUS_BADGE_MAP[item.status]
                          }`}
                        >
                          {t(
                            `notificationCampaigns.status_${item.status}`,
                            item.status,
                          )}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                        {item.status === "draft" ||
                        item.status === "scheduled" ? (
                          <div>
                            <span>
                              0 /{" "}
                              {typeof item.estimatedRecipients === "number"
                                ? `~${item.estimatedRecipients}`
                                : "—"}
                            </span>
                            {typeof item.estimatedRecipients === "number" && (
                              <span className="ml-1 text-[11px] text-slate-400 dark:text-slate-500">
                                ({t("notificationCampaigns.estimatedLabel", "est.")})
                              </span>
                            )}
                          </div>
                        ) : item.status === "cancelled" &&
                          item.totalRecipients === 0 ? (
                          <span className="text-slate-400 dark:text-slate-500">
                            {t("notificationCampaigns.progressNotSent", "Not sent")}
                          </span>
                        ) : (
                          <>
                            {item.stats?.processed ?? 0} / {item.totalRecipients}
                            {(item.stats?.failed ?? 0) > 0 && (
                              <span className="ml-1.5 text-rose-600 dark:text-rose-400">
                                ({item.stats.failed}{" "}
                                {t("notificationCampaigns.failedUnit", "err")})
                              </span>
                            )}
                          </>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400">
                        {fmtDate(item.scheduledAt)}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <div className="inline-flex flex-nowrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleOpenDetail(item)}
                            className="whitespace-nowrap shrink-0 inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Eye className="h-3.5 w-3.5 shrink-0" />
                            {t("notificationCampaigns.viewBtn", "View")}
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCampaign(item);
                                  setFormOpen(true);
                                }}
                                className="whitespace-nowrap shrink-0 inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                <Edit className="h-3.5 w-3.5 shrink-0" />
                                {t("notificationCampaigns.editBtn", "Edit")}
                              </button>
                              <button
                                type="button"
                                onClick={() => setSchedulingCampaign(item)}
                                className="whitespace-nowrap shrink-0 inline-flex items-center gap-1 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 px-2.5 py-1 text-xs font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50"
                              >
                                <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                                {t(
                                  "notificationCampaigns.scheduleBtn",
                                  "Schedule",
                                )}
                              </button>
                            </>
                          )}
                          {canCancel && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => setCancelTarget(item)}
                              className="whitespace-nowrap shrink-0 inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-900 px-2.5 py-1 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50"
                            >
                              <Ban className="h-3.5 w-3.5 shrink-0" />
                              {t(
                                "notificationCampaigns.cancelAction",
                                "Cancel",
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {(page > 1 || hasNextPage) && (
          <div className="flex items-center justify-between pt-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t("notificationCampaigns.pageLabel", "Page")} {page}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || isLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
              >
                {t("notificationCampaigns.prevPage", "Previous")}
              </button>
              <button
                type="button"
                disabled={!hasNextPage || isLoading}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
              >
                {t("notificationCampaigns.nextPage", "Next")}
              </button>
            </div>
          </div>
        )}
      </div>

      <CampaignFormModal
        isOpen={formOpen}
        editingCampaign={editingCampaign}
        onClose={() => {
          setFormOpen(false);
          setEditingCampaign(null);
        }}
        onSaved={() => {
          setFormOpen(false);
          setEditingCampaign(null);
          void loadCampaigns("refresh");
        }}
      />

      <CampaignScheduleModal
        campaign={schedulingCampaign}
        onClose={() => setSchedulingCampaign(null)}
        onScheduled={() => {
          setSchedulingCampaign(null);
          void loadCampaigns("refresh");
        }}
      />

      <CampaignDetailModal
        campaign={detailCampaign}
        onClose={() => setDetailCampaign(null)}
        onUpdated={(updated) => {
          setDetailCampaign(updated);
          void loadCampaigns("refresh");
        }}
      />

      <ConfirmationModal
        isOpen={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => {
          if (cancelTarget) {
            void handleQuickCancel(cancelTarget);
          }
        }}
        variant="danger"
        title={t("notificationCampaigns.cancelConfirmTitle", "Cancel Campaign")}
        message={t(
          "notificationCampaigns.cancelConfirmMessage",
          'Are you sure you want to cancel "{{title}}"? This action cannot be undone.',
          { title: cancelTarget?.title ?? "" },
        )}
        confirmText={t("notificationCampaigns.cancelAction", "Cancel")}
        cancelText={t("notificationCampaigns.keepCampaignBtn", "Keep")}
      />
    </div>
  );
}
