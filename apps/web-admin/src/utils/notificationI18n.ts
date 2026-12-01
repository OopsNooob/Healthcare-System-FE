import type { TFunction } from "i18next";

export interface LocalizedNotification {
  title: string;
  message: string;
}

const METRIC_KEY_MAP: Record<string, { key: string; fallback: string }> = {
  "blood pressure": {
    key: "notifications.tplMetricBloodPressure",
    fallback: "Blood Pressure",
  },
  "heart rate": {
    key: "notifications.tplMetricHeartRate",
    fallback: "Heart Rate",
  },
  "blood glucose": {
    key: "notifications.tplMetricBloodGlucose",
    fallback: "Blood Glucose",
  },
  "o2 saturation": {
    key: "notifications.tplMetricO2Saturation",
    fallback: "O2 Saturation",
  },
  "oxygen saturation": {
    key: "notifications.tplMetricO2Saturation",
    fallback: "O2 Saturation",
  },
  "blood oxygen": {
    key: "notifications.tplMetricO2Saturation",
    fallback: "O2 Saturation",
  },
  spo2: {
    key: "notifications.tplMetricO2Saturation",
    fallback: "O2 Saturation",
  },
  "body temperature": {
    key: "notifications.tplMetricBodyTemperature",
    fallback: "Body Temperature",
  },
  temperature: {
    key: "notifications.tplMetricBodyTemperature",
    fallback: "Body Temperature",
  },
  "respiratory rate": {
    key: "notifications.tplMetricRespiratoryRate",
    fallback: "Respiratory Rate",
  },
  bmi: { key: "notifications.tplMetricBmi", fallback: "BMI" },
  weight: { key: "notifications.tplMetricWeight", fallback: "Weight" },
  height: { key: "notifications.tplMetricHeight", fallback: "Height" },
  "water intake": {
    key: "notifications.tplMetricWaterIntake",
    fallback: "Water Intake",
  },
  calories: { key: "notifications.tplMetricCalories", fallback: "Calories" },
};

const STATUS_KEY_MAP: Record<string, { key: string; fallback: string }> = {
  normal: { key: "notifications.tplStatusNormal", fallback: "Normal" },
  "hypertensive crisis": {
    key: "notifications.tplStatusHypertensiveCrisis",
    fallback: "Hypertensive Crisis",
  },
  "hypertension stage 2": {
    key: "notifications.tplStatusHypertensionStage2",
    fallback: "Hypertension Stage 2",
  },
  "hypertension stage 1": {
    key: "notifications.tplStatusHypertensionStage1",
    fallback: "Hypertension Stage 1",
  },
  elevated: { key: "notifications.tplStatusElevated", fallback: "Elevated" },
  "bradycardia (low)": {
    key: "notifications.tplStatusBradycardiaLow",
    fallback: "Bradycardia (Low)",
  },
  "tachycardia (high)": {
    key: "notifications.tplStatusTachycardiaHigh",
    fallback: "Tachycardia (High)",
  },
  hypoglycemia: {
    key: "notifications.tplStatusHypoglycemia",
    fallback: "Hypoglycemia",
  },
  prediabetes: {
    key: "notifications.tplStatusPrediabetes",
    fallback: "Prediabetes",
  },
  diabetes: { key: "notifications.tplStatusDiabetes", fallback: "Diabetes" },
  "severe hypoxemia (critical)": {
    key: "notifications.tplStatusSevereHypoxemiaCritical",
    fallback: "Severe Hypoxemia (Critical)",
  },
  "mild hypoxemia": {
    key: "notifications.tplStatusMildHypoxemia",
    fallback: "Mild Hypoxemia",
  },
  hypothermia: {
    key: "notifications.tplStatusHypothermia",
    fallback: "Hypothermia",
  },
  fever: { key: "notifications.tplStatusFever", fallback: "Fever" },
  "bradypnea (low)": {
    key: "notifications.tplStatusBradypneaLow",
    fallback: "Bradypnea (Low)",
  },
  "tachypnea (high)": {
    key: "notifications.tplStatusTachypneaHigh",
    fallback: "Tachypnea (High)",
  },
  underweight: {
    key: "notifications.tplStatusUnderweight",
    fallback: "Underweight",
  },
  overweight: {
    key: "notifications.tplStatusOverweight",
    fallback: "Overweight",
  },
  obesity: { key: "notifications.tplStatusObesity", fallback: "Obesity" },
  "below recommended": {
    key: "notifications.tplStatusBelowRecommended",
    fallback: "Below Recommended",
  },
  "above recommended": {
    key: "notifications.tplStatusAboveRecommended",
    fallback: "Above Recommended",
  },
  "below maintenance range": {
    key: "notifications.tplStatusBelowMaintenanceRange",
    fallback: "Below Maintenance Range",
  },
  "above maintenance range": {
    key: "notifications.tplStatusAboveMaintenanceRange",
    fallback: "Above Maintenance Range",
  },
  "outside safe threshold": {
    key: "notifications.tplStatusOutsideSafeThreshold",
    fallback: "Outside safe threshold",
  },
};

function translateMetricLabel(rawMetric: string, t: TFunction): string {
  const mapped = METRIC_KEY_MAP[rawMetric.trim().toLowerCase()];
  return mapped ? t(mapped.key, mapped.fallback).trim() : rawMetric.trim();
}

function translateStatusLabel(rawStatus: string, t: TFunction): string {
  const mapped = STATUS_KEY_MAP[rawStatus.trim().toLowerCase()];
  return mapped ? t(mapped.key, mapped.fallback).trim() : rawStatus.trim();
}

const EXACT_TEMPLATE_PAIRS: Array<{
  titleMatch: RegExp;
  messageMatch?: RegExp;
  requireMessageMatch?: boolean;
  titleKey: string;
  titleFallback: string;
  messageKey: string;
  messageFallback: string;
}> = [
  {
    titleMatch: /^Consultation accepted$/i,
    messageMatch: /^Consultation accepted successfully\.?$/i,
    titleKey: "notifications.tplConsultationAcceptedTitle",
    titleFallback: "Consultation Accepted",
    messageKey: "notifications.tplConsultationAcceptedMsg",
    messageFallback: "Your consultation request has been accepted.",
  },
  {
    titleMatch: /^Consultation declined$/i,
    messageMatch: /^Consultation declined successfully\.?$/i,
    titleKey: "notifications.tplConsultationDeclinedTitle",
    titleFallback: "Consultation Declined",
    messageKey: "notifications.tplConsultationDeclinedMsg",
    messageFallback: "Your consultation request has been declined.",
  },
  {
    titleMatch: /^(?:Immediate health attention needed|Cần chú ý sức khỏe ngay)$/i,
    titleKey: "notifications.tplCareAlertUrgentTitle",
    titleFallback: "Immediate health attention needed",
    messageKey: "notifications.tplCareAlertUrgentMsg",
    messageFallback:
      "A monitoring activity needs immediate attention. This is not a diagnosis. If you have severe symptoms or feel unsafe, contact local emergency services or an appropriate healthcare facility.",
  },
  {
    titleMatch: /^(?:Monitoring activity needs attention|Có hoạt động theo dõi cần chú ý)$/i,
    titleKey: "notifications.tplCareAlertAttentionTitle",
    titleFallback: "Monitoring activity needs attention",
    messageKey: "notifications.tplCareAlertAttentionMsg",
    messageFallback:
      "A monitoring activity needs review. This is not a diagnosis. See the details in the app or contact a healthcare professional if you have concerning symptoms.",
  },
  {
    titleMatch: /^Monitoring task reminder$/i,
    messageMatch: /incomplete health monitoring task/i,
    requireMessageMatch: true,
    titleKey: "notifications.tplCareTaskReminderTitle",
    titleFallback: "Monitoring task reminder",
    messageKey: "notifications.tplCareTaskIncompleteMsg",
    messageFallback:
      "You have an incomplete health monitoring task. See the details in the app.",
  },
  {
    titleMatch: /^(?:Monitoring task reminder|Nhắc nhiệm vụ theo dõi)$/i,
    titleKey: "notifications.tplCareTaskReminderTitle",
    titleFallback: "Monitoring task reminder",
    messageKey: "notifications.tplCareTaskReminderMsg",
    messageFallback:
      "You have a health monitoring task to complete. See the details in the app.",
  },
  {
    titleMatch: /^(?:Consultation may be cancelled|Lịch tư vấn sắp tự hủy)$/i,
    titleKey: "notifications.tplConsultTimeoutWarningTitle",
    titleFallback: "Consultation may be cancelled",
    messageKey: "notifications.tplConsultTimeoutWarningMsg",
    messageFallback:
      "The waiting consultation will be cancelled automatically if it does not start in time.",
  },
  {
    titleMatch: /^(?:Consultation waiting time extended|Lịch tư vấn được gia hạn chờ)$/i,
    titleKey: "notifications.tplConsultTimeoutExtendedTitle",
    titleFallback: "Consultation waiting time extended",
    messageKey: "notifications.tplConsultTimeoutExtendedMsg",
    messageFallback:
      "A waiting room connection was detected and the waiting time was extended once.",
  },
  {
    titleMatch: /^(?:Consultation cancelled automatically|Lịch tư vấn đã tự hủy)$/i,
    titleKey: "notifications.tplConsultTimeoutCancelledTitle",
    titleFallback: "Consultation cancelled automatically",
    messageKey: "notifications.tplConsultTimeoutCancelledMsg",
    messageFallback:
      "The consultation was cancelled because it did not start; any reserved usage was returned.",
  },
  {
    titleMatch: /^(?:Consultation review needed|Cần rà soát lịch tư vấn)$/i,
    titleKey: "notifications.tplConsultReviewNeededTitle",
    titleFallback: "Consultation review needed",
    messageKey: "notifications.tplConsultReviewNeededMsg",
    messageFallback:
      "The appointment is over 24 hours old and has not ended. Please review it.",
  },
  {
    titleMatch: /^Family support reminder$/i,
    titleKey: "notifications.tplFamilyReminderTitle",
    titleFallback: "Family support reminder",
    messageKey: "notifications.tplFamilyReminderMsg",
    messageFallback:
      "The person you support has an incomplete monitoring task today.",
  },
  {
    titleMatch: /^Family support update$/i,
    titleKey: "notifications.tplFamilyUpdateTitle",
    titleFallback: "Family support update",
    messageKey: "notifications.tplFamilyUpdateMsg",
    messageFallback: "A general weekly update is available in the app.",
  },
  {
    titleMatch: /^Health metric access$/i,
    titleKey: "notifications.tplFamilyHealthAccessTitle",
    titleFallback: "Health metric access",
    messageKey: "notifications.tplFamilyHealthAccessMsg",
    messageFallback:
      "The person you support updated access to their health metrics.",
  },
];

/**
 * Translates backend system notification templates for web-admin topbar display
 * while preserving user-written campaign broadcasts verbatim.
 */
export function localizeAdminNotification(
  rawTitle: string,
  rawMessage: string,
  t: TFunction,
  category?: string,
): LocalizedNotification {
  if (category === "campaign") {
    return { title: rawTitle, message: rawMessage };
  }

  const titleTrimmed = rawTitle.trim();
  const messageTrimmed = rawMessage.trim();

  if (/^Consultation request$/i.test(titleTrimmed)) {
    const localizedTitle = t(
      "notifications.tplConsultationRequestTitle",
      "New Consultation Request",
    );
    if (
      /^You have a new consultation request\.\s*Open the app to review it\.?$/i.test(
        messageTrimmed,
      )
    ) {
      return {
        title: localizedTitle,
        message: t(
          "notifications.tplConsultationRequestNewMsg",
          "You have a new consultation request. Open the app to review it.",
        ),
      };
    }
    const withNote = messageTrimmed.match(
      /^New consultation request from (.+?)\.\s*Note:\s*(.*?)\.?$/i,
    );
    if (withNote) {
      const name = withNote[1].trim();
      const note = withNote[2].trim();
      return {
        title: localizedTitle,
        message: note
          ? t("notifications.tplConsultationRequestMsgWithNote", {
              name,
              note,
              defaultValue: `New consultation request from ${name}. Note: ${note}.`,
            })
          : t("notifications.tplConsultationRequestMsg", {
              name,
              defaultValue: `New consultation request from ${name}.`,
            }),
      };
    }
    const onlyName = messageTrimmed.match(
      /^New consultation request from (.+?)\.?$/i,
    );
    if (onlyName) {
      const name = onlyName[1].trim();
      return {
        title: localizedTitle,
        message: t("notifications.tplConsultationRequestMsg", {
          name,
          defaultValue: `New consultation request from ${name}.`,
        }),
      };
    }
    return { title: localizedTitle, message: rawMessage };
  }

  const criticalMatch = titleTrimmed.match(/^Critical (.+?) alert$/i);
  if (criticalMatch) {
    const localizedMetric = translateMetricLabel(criticalMatch[1], t);
    const localizedTitle = t("notifications.tplCriticalMetricTitle", {
      metric: localizedMetric,
      defaultValue: `Critical ${localizedMetric} Alert`,
    });
    const adviceMatch = messageTrimmed.match(
      /^([^:]+):\s*(.+?)\s*\(([^)]+)\)\s*is outside the configured safe threshold\./i,
    );
    if (adviceMatch) {
      const localizedStatus = translateStatusLabel(adviceMatch[1], t);
      const bodyMetric = translateMetricLabel(adviceMatch[2], t);
      const reading = adviceMatch[3].trim();
      return {
        title: localizedTitle,
        message: t("notifications.tplCriticalMetricMsg", {
          status: localizedStatus,
          metric: bodyMetric,
          value: reading,
          defaultValue: `${localizedStatus}: ${bodyMetric} (${reading}) is outside the configured safe threshold. This is an advisory notification, not a diagnosis. Please contact a healthcare professional if you have concerning symptoms.`,
        }),
      };
    }
    return { title: localizedTitle, message: rawMessage };
  }

  for (const pair of EXACT_TEMPLATE_PAIRS) {
    if (!pair.titleMatch.test(titleTrimmed)) continue;
    const messageMatches = pair.messageMatch
      ? pair.messageMatch.test(messageTrimmed)
      : true;
    if (pair.requireMessageMatch && !messageMatches) continue;
    const localizedTitle = t(pair.titleKey, pair.titleFallback);
    const localizedMessage = messageMatches
      ? t(pair.messageKey, pair.messageFallback)
      : rawMessage;
    return { title: localizedTitle, message: localizedMessage };
  }

  return { title: rawTitle, message: rawMessage };
}
