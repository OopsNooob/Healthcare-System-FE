import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Flag } from "lucide-react";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";

export type ReportType =
  | "harassment"
  | "spam"
  | "misinformation"
  | "inappropriate_content"
  | "impersonation"
  | "fraud"
  | "ai_hallucination"
  | "other";

export type ReportActorRole = "patient" | "doctor" | "ai" | "admin";

export interface ReportActor {
  id: string;
  name: string;
  role: ReportActorRole;
}

interface ReportModalProps {
  isOpen: boolean;
  target: ReportActor;
  reporter: ReportActor;
  reason?: string;
  reportType?: ReportType;
  onClose: () => void;
  onConfirm: (payload: {
    target: ReportActor;
    reporter: ReportActor;
    reportType: ReportType;
    reason: string;
  }) => void;
  isLoading?: boolean;
}

const REPORT_TYPE_OPTIONS: Array<{ value: ReportType; label: string }> = [
  { value: "harassment", label: "Harassment" },
  { value: "spam", label: "Spam" },
  { value: "misinformation", label: "Misinformation" },
  { value: "inappropriate_content", label: "Inappropriate content" },
  { value: "impersonation", label: "Impersonation" },
  { value: "fraud", label: "Fraud" },
  { value: "ai_hallucination", label: "AI hallucination" },
  { value: "other", label: "Other" },
];

const MAX_REASON_LENGTH = 1000;

export function ReportModal({
  isOpen,
  target,
  reporter,
  reason,
  reportType = "other",
  onClose,
  onConfirm,
  isLoading: externalLoading = false,
}: ReportModalProps) {
  const { t } = useTranslation();
  const [selectedType, setSelectedType] = useState<ReportType>(reportType);
  const [reportReason, setReportReason] = useState(reason ?? "");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSelectedType(reportType);
      setReportReason(reason ?? "");
    }
  }, [isOpen, reportType, reason]);

  const remaining = useMemo(
    () => MAX_REASON_LENGTH - reportReason.length,
    [reportReason],
  );
  const trimmedReason = reportReason.trim();
  const isReasonValid = trimmedReason.length >= 5;

  if (!isOpen) return null;

  const handleConfirm = async () => {
    if (isSubmitting || externalLoading) return;

    setIsSubmitting(true);
    try {
      await onConfirm({
        target,
        reporter,
        reportType: selectedType,
        reason: reportReason.trim(),
      });
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const defaultRoleLabel =
    target.role === "ai"
      ? "AI"
      : target.role.charAt(0).toUpperCase() + target.role.slice(1);
  const targetLabel = t(`reportModal.roles.${target.role}`, defaultRoleLabel);

  return (
    <div className="fixed inset-0 z-1100 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label={t("reportModal.closeAriaLabel", "Close report modal")}
        onClick={onClose}
        className="absolute inset-0 bg-black/55 backdrop-blur-xs"
      />

      <div className="relative w-full max-w-[640px] rounded-[28px] border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 shadow-2xl">
        <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-[24px] border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40">
          <Flag className="h-9 w-9 text-amber-500 dark:text-amber-400" />
        </div>

        <h2 className="text-center text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {t("reportModal.title", {
            role: targetLabel,
            defaultValue: `Report ${targetLabel}`,
          })}
        </h2>
        <p className="mx-auto mt-3 max-w-[540px] text-center text-medium leading-[1.45] text-slate-500 dark:text-slate-400">
          {t("reportModal.descriptionPrefix", "Submit a report for")}{" "}
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            {target.name}
          </span>
          {t(
            "reportModal.descriptionSuffix",
            ". This report will be reviewed by the moderation team.",
          )}
        </p>

        <div className="mt-7 space-y-4">
          <div>
            <label className="mb-2 block text-medium font-semibold text-slate-800 dark:text-slate-200">
              {t("reportModal.reportTypeLabel", "Report Type")}{" "}
              <span className="text-red-500">*</span>
            </label>
            <select
              value={selectedType}
              onChange={(event) =>
                setSelectedType(event.target.value as ReportType)
              }
              className="h-11 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm text-slate-700 dark:text-slate-200 outline-none focus:border-amber-400"
            >
              {REPORT_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {t(`reportModal.types.${option.value}`, option.label)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-medium font-semibold text-slate-800 dark:text-slate-200">
                {t("reportModal.reasonLabel", "Reason")}{" "}
                <span className="text-red-500">*</span>
              </label>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                {reportReason.length}/{MAX_REASON_LENGTH}
              </p>
            </div>

            <Textarea
              value={reportReason}
              maxLength={MAX_REASON_LENGTH}
              onChange={(event) => setReportReason(event.target.value)}
              placeholder={t(
                "reportModal.reasonPlaceholder",
                "Describe what happened and why this profile should be reviewed...",
              )}
              className="min-h-[160px] rounded-2xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-base leading-relaxed text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500"
            />

            {remaining === 0 && (
              <p className="mt-2 text-xs text-red-500">
                {t(
                  "reportModal.maxLengthReached",
                  "Maximum reason length reached.",
                )}
              </p>
            )}
          </div>
        </div>

        <div className="mt-7 grid grid-cols-2 gap-4">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={onClose}
            className="h-12 cursor-pointer rounded-2xl border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-200"
          >
            {t("common.cancel", "Cancel")}
          </Button>
          <Button
            type="button"
            size="lg"
            onClick={handleConfirm}
            className="h-12 cursor-pointer rounded-2xl bg-red-500 text-white hover:bg-red-600"
            disabled={!isReasonValid || isSubmitting || externalLoading}
          >
            {isSubmitting || externalLoading
              ? t("reportModal.submitting", "Submitting...")
              : t("reportModal.submit", "Submit Report")}
          </Button>
        </div>
      </div>
    </div>
  );
}
