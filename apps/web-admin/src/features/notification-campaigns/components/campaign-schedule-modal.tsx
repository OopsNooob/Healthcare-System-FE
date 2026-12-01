import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CalendarClock, X } from "lucide-react";
import { showToast } from "@repo/ui/components/ui/toasts";
import { generateIdempotencyKey, type FeTypes } from "@/lib/api";
import {
  notificationCampaignsService,
  parseCampaignError,
} from "../services/notification-campaigns.service";

type CampaignScheduleModalProps = {
  campaign: FeTypes.NotificationCampaign | null;
  onClose: () => void;
  onScheduled: (campaign: FeTypes.NotificationCampaign) => void;
};

function toLocalDatetimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function CampaignScheduleModal({
  campaign,
  onClose,
  onScheduled,
}: CampaignScheduleModalProps) {
  if (!campaign) return null;
  return (
    <CampaignScheduleModalBody
      key={`${campaign.id}-${campaign.revision}`}
      campaign={campaign}
      onClose={onClose}
      onScheduled={onScheduled}
    />
  );
}

function CampaignScheduleModalBody({
  campaign,
  onClose,
  onScheduled,
}: {
  campaign: FeTypes.NotificationCampaign;
  onClose: () => void;
  onScheduled: (campaign: FeTypes.NotificationCampaign) => void;
}) {
  const { t } = useTranslation();
  const [scheduledLocal, setScheduledLocal] = useState(() =>
    toLocalDatetimeInput(new Date(Date.now() + 5 * 60_000)),
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const idempotencyKeyRef = useRef<string>(
    generateIdempotencyKey("campaign-schedule"),
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const targetTime = new Date(scheduledLocal);
    if (Number.isNaN(targetTime.getTime())) {
      showToast.error(
        t(
          "notificationCampaigns.scheduleInvalidTime",
          "Please pick a valid date and time.",
        ),
      );
      return;
    }

    if (targetTime.getTime() < Date.now() + 60_000) {
      showToast.error(
        t(
          "notificationCampaigns.scheduleTooSoon",
          "Scheduled time must be at least 1 minute in the future.",
        ),
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const updated = await notificationCampaignsService.scheduleCampaign(
        campaign.id,
        {
          scheduledAt: targetTime.toISOString(),
          expectedRevision: campaign.revision,
        },
        idempotencyKeyRef.current,
      );
      showToast.success(
        t(
          "notificationCampaigns.scheduledSuccess",
          "Campaign scheduled for delivery.",
        ),
      );
      onScheduled(updated);
    } catch (err) {
      showToast.error(parseCampaignError(err).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 dark:bg-black/70 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-[#65a30d]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t("notificationCampaigns.scheduleModalTitle", "Schedule Campaign")}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
              {campaign.title}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {t("notificationCampaigns.revisionLabel", "Revision")}: v
              {campaign.revision}
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
              {t("notificationCampaigns.scheduleTimeLabel", "Send Date & Time")}
            </label>
            <input
              type="datetime-local"
              value={scheduledLocal}
              onChange={(e) => setScheduledLocal(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#84cc16]"
            />
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              {t(
                "notificationCampaigns.scheduleHint",
                "Backend requires the scheduled time to be at least 1 minute ahead.",
              )}
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {t("notificationCampaigns.cancelAction", "Cancel")}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-[#a3e635] hover:bg-[#84cc16] px-4 py-2 text-sm font-semibold text-slate-900 disabled:opacity-50"
            >
              {isSubmitting
                ? t("notificationCampaigns.scheduling", "Scheduling...")
                : t("notificationCampaigns.confirmSchedule", "Confirm Schedule")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
