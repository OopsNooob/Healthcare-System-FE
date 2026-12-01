import { useState } from "react";
import { useTranslation } from "react-i18next";
import { RefreshCw, X, Ban } from "lucide-react";
import { showToast } from "@repo/ui/components/ui/toasts";
import { type FeTypes } from "@/lib/api";
import {
  notificationCampaignsService,
  parseCampaignError,
} from "../services/notification-campaigns.service";

type CampaignDetailModalProps = {
  campaign: FeTypes.NotificationCampaign | null;
  onClose: () => void;
  onUpdated: (campaign: FeTypes.NotificationCampaign) => void;
};

export function CampaignDetailModal({
  campaign,
  onClose,
  onUpdated,
}: CampaignDetailModalProps) {
  const { t } = useTranslation();
  const [refreshing, setRefreshing] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  if (!campaign) return null;

  const dateLocale = t("notifications.dateLocale", "en-US");
  const fmt = (value: string | null | undefined) => {
    if (!value) return "--";
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? value : d.toLocaleString(dateLocale);
  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const fresh = await notificationCampaignsService.getCampaign(campaign.id);
      onUpdated(fresh);
    } catch (err) {
      showToast.error(parseCampaignError(err).message);
    } finally {
      setRefreshing(false);
    }
  };

  const handleCancel = async () => {
    if (cancelling) return;
    setCancelling(true);
    try {
      const updated = await notificationCampaignsService.cancelCampaign(
        campaign.id,
        campaign.revision,
      );
      showToast.success(
        t("notificationCampaigns.cancelledSuccess", "Campaign cancelled."),
      );
      onUpdated(updated);
    } catch (err) {
      showToast.error(parseCampaignError(err).message);
    } finally {
      setCancelling(false);
    }
  };

  const canCancel =
    campaign.status === "draft" || campaign.status === "scheduled";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 dark:bg-black/70 p-4">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div className="min-w-0 pr-3">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
              {campaign.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ID: {campaign.id} • v{campaign.revision}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              title={t("notificationCampaigns.refreshBtn", "Refresh")}
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="space-y-4 p-6 text-sm">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1.5">
              {t("notificationCampaigns.fieldMessage", "Message Content")}
            </p>
            <p className="whitespace-pre-line text-slate-700 dark:text-slate-200 leading-relaxed">
              {campaign.message}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("notificationCampaigns.colStatus", "Status")}
              </p>
              <p className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                {t(
                  `notificationCampaigns.status_${campaign.status}`,
                  campaign.status,
                )}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {campaign.status === "draft" || campaign.status === "scheduled"
                  ? t(
                      "notificationCampaigns.estimatedRecipientsLabel",
                      "Estimated recipients",
                    )
                  : t("notificationCampaigns.recipientsProcessed", "Recipients")}
              </p>
              <p className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                {campaign.status === "draft" || campaign.status === "scheduled"
                  ? typeof campaign.estimatedRecipients === "number"
                    ? `~${campaign.estimatedRecipients}`
                    : "—"
                  : campaign.status === "cancelled" &&
                      campaign.totalRecipients === 0
                    ? t("notificationCampaigns.progressNotSent", "Not sent")
                    : campaign.totalRecipients}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("notificationCampaigns.statProcessed", "Sent")}
              </p>
              <p className="mt-1 font-semibold text-emerald-600 dark:text-emerald-400">
                {campaign.stats?.processed ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("notificationCampaigns.statFailed", "Failed")}
              </p>
              <p className="mt-1 font-semibold text-rose-600 dark:text-rose-400">
                {campaign.stats?.failed ?? 0}
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            {campaign.status === "draft" || campaign.status === "scheduled"
              ? t(
                  "notificationCampaigns.estimatedRecipientsNote",
                  "Note: Estimated recipients reflects currently eligible accounts matching the target filter and is finalized when the campaign starts sending.",
                )
              : t(
                  "notificationCampaigns.totalRecipientsNote",
                  "Note: Total recipients shows the count processed up to the worker checkpoint until the campaign completes.",
                )}
          </p>

          {campaign.failureReasonCode && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300">
              {t("notificationCampaigns.failureReason", "Failure reason")}:{" "}
              {t(
                `apiErrors.${campaign.failureReasonCode}`,
                campaign.failureReasonCode,
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600 dark:text-slate-300">
            <div>
              <span className="text-slate-400 dark:text-slate-500">
                {t("notificationCampaigns.fieldTargetType", "Target")}:
              </span>{" "}
              {campaign.targetType === "all"
                ? t(
                    "notificationCampaigns.targetAll",
                    "All active patients & approved doctors",
                  )
                : campaign.targetType === "segment"
                  ? (campaign.targetFilter?.roles ?? [])
                      .map((role) =>
                        role === "patient"
                          ? t("notificationCampaigns.rolePatient", "Patients")
                          : role === "doctor"
                            ? t("notificationCampaigns.roleDoctor", "Approved Doctors")
                            : role,
                      )
                      .join(", ")
                  : `${campaign.targetFilter?.userIds?.length ?? 0} ${t(
                      "notificationCampaigns.usersUnit",
                      "users",
                    )}`}
            </div>
            <div>
              <span className="text-slate-400 dark:text-slate-500">
                {t("notificationCampaigns.pushColumn", "Mobile Push")}:
              </span>{" "}
              {campaign.pushEnabled
                ? t("notificationCampaigns.pushOn", "Enabled")
                : t("notificationCampaigns.pushOff", "Inbox only")}
            </div>
            <div>
              <span className="text-slate-400 dark:text-slate-500">
                {t("notificationCampaigns.scheduledAtLabel", "Scheduled")}:
              </span>{" "}
              {fmt(campaign.scheduledAt)}
            </div>
            <div>
              <span className="text-slate-400 dark:text-slate-500">
                {t("notificationCampaigns.completedAtLabel", "Completed")}:
              </span>{" "}
              {fmt(campaign.completedAt)}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 dark:border-slate-800 px-6 py-4">
          {canCancel && (
            <button
              type="button"
              onClick={() => void handleCancel()}
              disabled={cancelling}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-800 px-4 py-2 text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50"
            >
              <Ban className="h-4 w-4" />
              {cancelling
                ? t("notificationCampaigns.cancelling", "Cancelling...")
                : t("notificationCampaigns.cancelCampaignBtn", "Cancel Campaign")}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {t("notificationCampaigns.closeBtn", "Close")}
          </button>
        </div>
      </div>
    </div>
  );
}
