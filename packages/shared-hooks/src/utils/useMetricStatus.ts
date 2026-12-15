import { useMemo } from "react";

export type MetricsTypes =
  | "blood_pressure"
  | "heart_rate"
  | "bmi"
  | "height"
  | "weight"
  | "water_intake"
  | "kcal_intake"
  | "blood_glucose"
  | "oxygen_saturation"
  | "body_temperature"
  | "respiratory_rate";

export type TableStatus = "normal" | "high" | "low";

type EvaluatorMetricType = Exclude<MetricsTypes, "height" | "weight">;
type DailyTotalMetricType = Extract<
  EvaluatorMetricType,
  "water_intake" | "kcal_intake"
>;
export type Gender = "male" | "female";
type GenderScope = Gender | "all";
type AgeRange = "all" | "child" | "adult";
type MetricKey = "value" | "systolic" | "diastolic";
type ConditionOp = "lt" | "lte" | "gt" | "gte" | "between";
type RuleLogic = "all" | "any";
export type AlertSeverity = "none" | "warning" | "critical";
export type MetricAlertLevel = "none" | "warning" | "high" | "urgent";

type ThresholdCondition = {
  key: MetricKey;
  op: ConditionOp;
  min?: number;
  max?: number;
};

type ThresholdRule = {
  status: string;
  severity: AlertSeverity;
  logic: RuleLogic;
  conditions: ThresholdCondition[];
};

type ThresholdProfile = {
  gender: GenderScope;
  ageRange: AgeRange;
  notes?: string;
  rules: ThresholdRule[];
};

type HealthThresholds = Record<EvaluatorMetricType, ThresholdProfile[]>;
type MetricEvaluationInput = Partial<Record<MetricKey, number>>;

export type MetricReading = {
  id: string;
  recordedAt: string;
  primaryValue: number;
  secondaryValue?: number;
  status: TableStatus;
};

export type EvaluateOptions = {
  gender?: Gender;
  birthDay?: Date | string;
};

export type HealthMetricAlertEvaluation = {
  metricType: MetricsTypes;
  severity: AlertSeverity;
  alertLevel: MetricAlertLevel;
  status: string;
  shouldTriggerAlert: boolean;
  isUrgent: boolean;
};

export type HealthMetricAlertInput = {
  primaryValue?: number;
  secondaryValue?: number;
  values?: Record<string, unknown>;
  unit?: string;
  recordedAt?: string;
  isDailyTotal?: boolean;
};

export type HealthMetricAlertLike = {
  type?: MetricsTypes;
  metricType?: MetricsTypes;
  unit?: string;
  meta?: {
    metricType?: MetricsTypes;
    unit?: string;
  };
  values?: Record<string, unknown>;
  recordedAt?: string;
  validationStatus?: string;
};

type UseMetricStatusParams = {
  metricType: MetricsTypes;
  entries: MetricReading[];
  options?: EvaluateOptions;
};

const HEALTH_METRIC_THRESHOLDS: HealthThresholds = {
  blood_pressure: [
    {
      gender: "all",
      ageRange: "adult",
      rules: [
        {
          status: "Hypertensive Crisis",
          severity: "critical",
          logic: "any",
          conditions: [
            { key: "systolic", op: "gte", min: 180 },
            { key: "diastolic", op: "gte", min: 120 },
          ],
        },
        {
          status: "Severe Hypotension",
          severity: "critical",
          logic: "any",
          conditions: [
            { key: "systolic", op: "lt", max: 70 },
            { key: "diastolic", op: "lt", max: 40 },
          ],
        },
        {
          status: "Hypertension Stage 2",
          severity: "critical",
          logic: "any",
          conditions: [
            { key: "systolic", op: "gte", min: 140 },
            { key: "diastolic", op: "gte", min: 90 },
          ],
        },
        {
          status: "Hypotension (High Risk)",
          severity: "critical",
          logic: "any",
          conditions: [
            { key: "systolic", op: "lt", max: 80 },
            { key: "diastolic", op: "lt", max: 50 },
          ],
        },
        {
          status: "Hypertension Stage 1",
          severity: "warning",
          logic: "any",
          conditions: [
            { key: "systolic", op: "gte", min: 130 },
            { key: "diastolic", op: "gte", min: 80 },
          ],
        },
        {
          status: "Hypotension (Low)",
          severity: "warning",
          logic: "any",
          conditions: [
            { key: "systolic", op: "lt", max: 90 },
            { key: "diastolic", op: "lt", max: 60 },
          ],
        },
        {
          status: "Elevated",
          severity: "warning",
          logic: "all",
          conditions: [
            { key: "systolic", op: "gte", min: 120 },
            { key: "systolic", op: "lt", max: 130 },
            { key: "diastolic", op: "lt", max: 80 },
          ],
        },
        {
          status: "Normal",
          severity: "none",
          logic: "all",
          conditions: [
            { key: "systolic", op: "gte", min: 90 },
            { key: "systolic", op: "lt", max: 120 },
            { key: "diastolic", op: "gte", min: 60 },
            { key: "diastolic", op: "lt", max: 80 },
          ],
        },
      ],
    },
  ],
  heart_rate: [
    {
      gender: "all",
      ageRange: "adult",
      rules: [
        {
          status: "Bradycardia (Low)",
          severity: "warning",
          logic: "all",
          conditions: [{ key: "value", op: "lt", max: 60 }],
        },
        {
          status: "Normal",
          severity: "none",
          logic: "all",
          conditions: [{ key: "value", op: "between", min: 60, max: 100 }],
        },
        {
          status: "Tachycardia (High)",
          severity: "critical",
          logic: "all",
          conditions: [{ key: "value", op: "gt", min: 100 }],
        },
      ],
    },
    {
      gender: "all",
      ageRange: "child",
      rules: [
        {
          status: "Normal",
          severity: "none",
          logic: "all",
          conditions: [{ key: "value", op: "between", min: 70, max: 100 }],
        },
      ],
    },
  ],
  blood_glucose: [
    {
      gender: "all",
      ageRange: "adult",
      rules: [
        {
          status: "Hypoglycemia",
          severity: "critical",
          logic: "all",
          conditions: [{ key: "value", op: "lt", max: 70 }],
        },
        {
          status: "Prediabetes",
          severity: "warning",
          logic: "all",
          conditions: [
            { key: "value", op: "gte", min: 100 },
            { key: "value", op: "lt", max: 126 },
          ],
        },
        {
          status: "Diabetes",
          severity: "critical",
          logic: "all",
          conditions: [{ key: "value", op: "gte", min: 126 }],
        },
      ],
    },
  ],
  oxygen_saturation: [
    {
      gender: "all",
      ageRange: "all",
      rules: [
        {
          status: "Severe Hypoxemia (Critical)",
          severity: "critical",
          logic: "all",
          conditions: [{ key: "value", op: "lt", max: 90 }],
        },
        {
          status: "Mild Hypoxemia",
          severity: "warning",
          logic: "all",
          conditions: [
            { key: "value", op: "gte", min: 90 },
            { key: "value", op: "lt", max: 95 },
          ],
        },
      ],
    },
  ],
  body_temperature: [
    {
      gender: "all",
      ageRange: "all",
      rules: [
        {
          status: "Hypothermia",
          severity: "critical",
          logic: "all",
          conditions: [{ key: "value", op: "lt", max: 35.0 }],
        },
        {
          status: "Elevated",
          severity: "warning",
          logic: "all",
          conditions: [
            { key: "value", op: "gt", min: 37.5 },
            { key: "value", op: "lt", max: 38.0 },
          ],
        },
        {
          status: "Fever",
          severity: "critical",
          logic: "all",
          conditions: [{ key: "value", op: "gte", min: 38.0 }],
        },
      ],
    },
  ],
  respiratory_rate: [
    {
      gender: "all",
      ageRange: "adult",
      rules: [
        {
          status: "Bradypnea (Low)",
          severity: "warning",
          logic: "all",
          conditions: [{ key: "value", op: "lt", max: 12 }],
        },
        {
          status: "Tachypnea (High)",
          severity: "critical",
          logic: "all",
          conditions: [{ key: "value", op: "gt", min: 20 }],
        },
      ],
    },
  ],
  bmi: [
    {
      gender: "all",
      ageRange: "adult",
      rules: [
        {
          status: "Underweight",
          severity: "warning",
          logic: "all",
          conditions: [{ key: "value", op: "lt", max: 18.5 }],
        },
        {
          status: "Overweight",
          severity: "warning",
          logic: "all",
          conditions: [
            { key: "value", op: "gte", min: 25.0 },
            { key: "value", op: "lt", max: 30.0 },
          ],
        },
        {
          status: "Obesity",
          severity: "critical",
          logic: "all",
          conditions: [{ key: "value", op: "gte", min: 30.0 }],
        },
      ],
    },
  ],
  water_intake: [
    {
      gender: "male",
      ageRange: "adult",
      rules: [
        {
          status: "Below Recommended",
          severity: "warning",
          logic: "all",
          conditions: [{ key: "value", op: "lt", max: 3.7 }],
        },
        {
          status: "Recommended Range",
          severity: "none",
          logic: "all",
          conditions: [{ key: "value", op: "between", min: 3.7, max: 5.5 }],
        },
        {
          status: "Above Recommended",
          severity: "warning",
          logic: "all",
          conditions: [{ key: "value", op: "gt", min: 5.5 }],
        },
      ],
    },
    {
      gender: "female",
      ageRange: "adult",
      rules: [
        {
          status: "Below Recommended",
          severity: "warning",
          logic: "all",
          conditions: [{ key: "value", op: "lt", max: 2.7 }],
        },
        {
          status: "Recommended Range",
          severity: "none",
          logic: "all",
          conditions: [{ key: "value", op: "between", min: 2.7, max: 4.5 }],
        },
        {
          status: "Above Recommended",
          severity: "warning",
          logic: "all",
          conditions: [{ key: "value", op: "gt", min: 4.5 }],
        },
      ],
    },
  ],
  kcal_intake: [
    {
      gender: "male",
      ageRange: "adult",
      rules: [
        {
          status: "Below Maintenance Range",
          severity: "warning",
          logic: "all",
          conditions: [{ key: "value", op: "lt", max: 2000 }],
        },
        {
          status: "Maintenance Range",
          severity: "none",
          logic: "all",
          conditions: [{ key: "value", op: "between", min: 2000, max: 2600 }],
        },
        {
          status: "Above Maintenance Range",
          severity: "warning",
          logic: "all",
          conditions: [{ key: "value", op: "gt", min: 2600 }],
        },
      ],
    },
    {
      gender: "female",
      ageRange: "adult",
      rules: [
        {
          status: "Below Maintenance Range",
          severity: "warning",
          logic: "all",
          conditions: [{ key: "value", op: "lt", max: 1600 }],
        },
        {
          status: "Maintenance Range",
          severity: "none",
          logic: "all",
          conditions: [{ key: "value", op: "between", min: 1600, max: 2000 }],
        },
        {
          status: "Above Maintenance Range",
          severity: "warning",
          logic: "all",
          conditions: [{ key: "value", op: "gt", min: 2000 }],
        },
      ],
    },
  ],
};

const LOW_STATUS_KEYWORDS = ["low", "hypo", "under", "below"];
const WATER_INTAKE_CUTOFF_HOUR = 21;

function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function toDateKeyFromRecordedAt(recordedAt: string): string {
  // Keep the source calendar day from ISO string to avoid UTC/local rollover.
  if (/^\d{4}-\d{2}-\d{2}/.test(recordedAt)) {
    return recordedAt.slice(0, 10);
  }

  return toDateKey(new Date(recordedAt));
}

function isDailyTotalMetricType(
  metricType: MetricsTypes,
): metricType is DailyTotalMetricType {
  return metricType === "water_intake" || metricType === "kcal_intake";
}

function normalizeDailyTotal(
  _metricType: DailyTotalMetricType,
  total: number,
): number {
  return total;
}

function hasReachedWaterCutoff(recordedDateKey: string, now: Date): boolean {
  const todayKey = toDateKey(now);

  if (recordedDateKey < todayKey) {
    return true;
  }

  if (recordedDateKey > todayKey) {
    return false;
  }

  return now.getHours() >= WATER_INTAKE_CUTOFF_HOUR;
}

function isEvaluatorMetricType(
  metricType: MetricsTypes,
): metricType is EvaluatorMetricType {
  return metricType !== "height" && metricType !== "weight";
}

function matchCondition(
  input: MetricEvaluationInput,
  condition: ThresholdCondition,
): boolean {
  const actualValue = input[condition.key];

  if (!Number.isFinite(actualValue)) {
    return false;
  }

  const value = actualValue as number;

  switch (condition.op) {
    case "lt":
      return condition.max !== undefined ? value < condition.max : false;
    case "lte":
      return condition.max !== undefined ? value <= condition.max : false;
    case "gt":
      return condition.min !== undefined ? value > condition.min : false;
    case "gte":
      return condition.min !== undefined ? value >= condition.min : false;
    case "between":
      return (
        condition.min !== undefined &&
        condition.max !== undefined &&
        value >= condition.min &&
        value <= condition.max
      );
    default:
      return false;
  }
}

function matchRule(input: MetricEvaluationInput, rule: ThresholdRule): boolean {
  if (rule.conditions.length === 0) {
    return false;
  }

  if (rule.logic === "all") {
    return rule.conditions.every((condition) =>
      matchCondition(input, condition),
    );
  }

  return rule.conditions.some((condition) => matchCondition(input, condition));
}

function calculateAge(
  birthDate: Date | string | null | undefined,
): number | null {
  if (!birthDate) {
    return null;
  }

  const today = new Date();
  const birthDateObj = new Date(birthDate);

  if (Number.isNaN(birthDateObj.getTime())) {
    return null;
  }

  if (birthDateObj.getTime() > today.getTime()) {
    return null;
  }

  let age = today.getFullYear() - birthDateObj.getFullYear();
  const monthDifference = today.getMonth() - birthDateObj.getMonth();
  const dayDifference = today.getDate() - birthDateObj.getDate();

  if (monthDifference < 0 || (monthDifference === 0 && dayDifference < 0)) {
    age -= 1;
  }

  if (age < 0) {
    return null;
  }

  return age;
}

function convertBirthdayToAgeRange(birthDate?: Date | string | null): AgeRange {
  const age = calculateAge(birthDate);
  if (age === null) {
    return "adult";
  }
  return age <= 16 ? "child" : "adult";
}

function selectProfile(
  metricType: EvaluatorMetricType,
  gender: Gender,
  ageRange: AgeRange,
): ThresholdProfile | null {
  const profiles = HEALTH_METRIC_THRESHOLDS[metricType] ?? [];

  if (profiles.length === 0) {
    return null;
  }

  return (
    profiles.find(
      (profile) => profile.gender === gender && profile.ageRange === ageRange,
    ) ??
    profiles.find(
      (profile) => profile.gender === "all" && profile.ageRange === ageRange,
    ) ??
    profiles.find(
      (profile) => profile.gender === gender && profile.ageRange === "all",
    ) ??
    profiles.find(
      (profile) => profile.gender === "all" && profile.ageRange === "all",
    ) ??
    null
  );
}

function mapRuleToTableStatus(rule: ThresholdRule): TableStatus {
  if (rule.severity === "none") {
    return "normal";
  }

  const normalizedStatus = rule.status.toLowerCase();
  if (
    LOW_STATUS_KEYWORDS.some((keyword) => normalizedStatus.includes(keyword))
  ) {
    return "low";
  }

  return "high";
}

function evaluateMetricStatus(
  metricType: MetricsTypes,
  entry: MetricReading,
  options?: EvaluateOptions,
): TableStatus {
  if (!isEvaluatorMetricType(metricType)) {
    return entry.status ?? "normal";
  }

  const gender = options?.gender ?? "male";
  const ageRange = convertBirthdayToAgeRange(options?.birthDay);
  const profile = selectProfile(metricType, gender, ageRange);

  if (!profile) {
    return entry.status ?? "normal";
  }

  const input: MetricEvaluationInput =
    metricType === "blood_pressure"
      ? {
          systolic: entry.primaryValue,
          diastolic: entry.secondaryValue,
        }
      : {
          value: entry.primaryValue,
        };

  const matchedRule = profile.rules.find((rule) => matchRule(input, rule));

  if (!matchedRule) {
    return entry.status ?? "normal";
  }

  return mapRuleToTableStatus(matchedRule);
}

export function deriveMetricStatuses({
  metricType,
  entries,
  options,
}: UseMetricStatusParams): MetricReading[] {
  const gender = options?.gender;
  const birthDay = options?.birthDay;

  if (!isDailyTotalMetricType(metricType)) {
    return entries.map((entry) => ({
      ...entry,
      status: evaluateMetricStatus(metricType, entry, { gender, birthDay }),
    }));
  }

  const now = new Date();
  const dailyTotals = new Map<string, number>();

  for (const entry of entries) {
    const dateKey = toDateKeyFromRecordedAt(entry.recordedAt);
    const currentTotal = dailyTotals.get(dateKey) ?? 0;
    dailyTotals.set(dateKey, currentTotal + entry.primaryValue);
  }

  return entries.map((entry) => {
    const dateKey = toDateKeyFromRecordedAt(entry.recordedAt);
    const rawDailyTotal = dailyTotals.get(dateKey) ?? entry.primaryValue;
    const normalizedDailyTotal = normalizeDailyTotal(metricType, rawDailyTotal);

    const dailyStatus = evaluateMetricStatus(
      metricType,
      {
        ...entry,
        primaryValue: normalizedDailyTotal,
        secondaryValue: undefined,
      },
      { gender, birthDay },
    );

    if (
      metricType === "water_intake" &&
      dailyStatus === "low" &&
      !hasReachedWaterCutoff(dateKey, now)
    ) {
      return {
        ...entry,
        status: "normal",
      };
    }

    return {
      ...entry,
      status: dailyStatus,
    };
  });
}

export function useMetricStatus({
  metricType,
  entries,
  options,
}: UseMetricStatusParams): MetricReading[] {
  const birthDay = options?.birthDay;
  const gender = options?.gender;
  return useMemo(
    () => deriveMetricStatuses({ metricType, entries, options: { birthDay, gender } }),
    [entries, metricType, birthDay, gender],
  );
}

export function normalizeEvaluationGender(
  gender?: string | null,
): Gender | undefined {
  const normalized = typeof gender === "string" ? gender.trim().toLowerCase() : "";
  if (normalized === "male" || normalized === "female") {
    return normalized;
  }
  return undefined;
}

function extractNumericField(
  values: Record<string, unknown> | undefined,
  key: string,
): number | undefined {
  if (!values) return undefined;
  const raw = values[key];
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw;
  }
  if (
    typeof raw === "object" &&
    raw !== null &&
    typeof (raw as { value?: unknown }).value === "number" &&
    Number.isFinite((raw as { value: number }).value)
  ) {
    return (raw as { value: number }).value;
  }
  return undefined;
}

function resolveWaterIntakeMax(gender?: Gender): number {
  return gender === "female" ? 4.5 : 5.5;
}

function normalizeWaterValue(value: number, unit?: string): number {
  const normalizedUnit = (unit ?? "").trim().toLowerCase();
  if (
    normalizedUnit === "ml" ||
    normalizedUnit === "milliliter" ||
    normalizedUnit === "milliliters"
  ) {
    return value / 1000;
  }
  return value;
}

function isUrgentMetricReading(
  metricType: MetricsTypes,
  input: MetricEvaluationInput,
): boolean {
  switch (metricType) {
    case "blood_pressure":
      return (
        (input.systolic !== undefined &&
          (input.systolic >= 180 || input.systolic < 70)) ||
        (input.diastolic !== undefined &&
          (input.diastolic >= 120 || input.diastolic < 40))
      );
    case "blood_glucose":
      return (
        input.value !== undefined && (input.value < 70 || input.value >= 250)
      );
    case "oxygen_saturation":
      return input.value !== undefined && input.value < 90;
    case "body_temperature":
      return (
        input.value !== undefined && (input.value < 35.0 || input.value >= 39.5)
      );
    case "heart_rate":
      return (
        input.value !== undefined && (input.value <= 40 || input.value >= 150)
      );
    case "respiratory_rate":
      return (
        input.value !== undefined && (input.value <= 8 || input.value >= 30)
      );
    default:
      return false;
  }
}

function resolveAlertLevel(
  severity: AlertSeverity,
  isUrgent: boolean,
): MetricAlertLevel {
  if (severity === "none") return "none";
  if (isUrgent) return "urgent";
  if (severity === "critical") return "high";
  return "warning";
}

export function evaluateHealthMetricAlert(
  metricType: MetricsTypes,
  input: HealthMetricAlertInput,
  options?: EvaluateOptions,
): HealthMetricAlertEvaluation {
  const normalResult: HealthMetricAlertEvaluation = {
    metricType,
    severity: "none",
    alertLevel: "none",
    status: "Normal",
    shouldTriggerAlert: false,
    isUrgent: false,
  };

  if (!isEvaluatorMetricType(metricType)) {
    return normalResult;
  }

  let evalInput: MetricEvaluationInput;
  if (metricType === "blood_pressure") {
    const systolic =
      typeof input.primaryValue === "number" && Number.isFinite(input.primaryValue)
        ? input.primaryValue
        : extractNumericField(input.values, "systolic");
    const diastolic =
      typeof input.secondaryValue === "number" &&
      Number.isFinite(input.secondaryValue)
        ? input.secondaryValue
        : extractNumericField(input.values, "diastolic");

    if (
      !Number.isFinite(systolic) ||
      !Number.isFinite(diastolic) ||
      (systolic as number) <= 0 ||
      (diastolic as number) <= 0
    ) {
      return normalResult;
    }

    evalInput = {
      systolic: systolic as number,
      diastolic: diastolic as number,
    };
  } else {
    const rawValue =
      typeof input.primaryValue === "number" && Number.isFinite(input.primaryValue)
        ? input.primaryValue
        : (extractNumericField(input.values, "value") ??
          extractNumericField(input.values, "amount"));

    if (!Number.isFinite(rawValue) || (rawValue as number) <= 0) {
      return normalResult;
    }

    const numericValue = rawValue as number;
    evalInput = {
      value:
        metricType === "water_intake"
          ? normalizeWaterValue(numericValue, input.unit)
          : numericValue,
    };
  }

  const gender: Gender = options?.gender ?? "male";
  const ageRange: AgeRange = options?.birthDay
    ? convertBirthdayToAgeRange(options.birthDay)
    : "adult";
  const profile =
    selectProfile(metricType, gender, ageRange) ??
    selectProfile(metricType, gender, "adult");

  if (!profile) {
    return normalResult;
  }

  const matchedRule = profile.rules.find((rule) => matchRule(evalInput, rule));
  const isOverWaterMax =
    metricType === "water_intake" &&
    (evalInput.value ?? 0) > resolveWaterIntakeMax(gender);

  if (matchedRule) {
    const isLow = LOW_STATUS_KEYWORDS.some((keyword) =>
      matchedRule.status.toLowerCase().includes(keyword),
    );

    if (isDailyTotalMetricType(metricType) && isLow) {
      if (!input.isDailyTotal) {
        return normalResult;
      }

      if (metricType === "water_intake" && input.recordedAt && !isOverWaterMax) {
        const dateKey = toDateKeyFromRecordedAt(input.recordedAt);
        if (!hasReachedWaterCutoff(dateKey, new Date())) {
          return normalResult;
        }
      }
    }

    if (matchedRule.severity !== "none") {
      const isUrgent = isUrgentMetricReading(metricType, evalInput);
      return {
        metricType,
        severity: matchedRule.severity,
        alertLevel: resolveAlertLevel(matchedRule.severity, isUrgent),
        status: matchedRule.status,
        shouldTriggerAlert: true,
        isUrgent,
      };
    }

    if (!isOverWaterMax) {
      return normalResult;
    }
  }

  if (isOverWaterMax) {
    return {
      metricType,
      severity: "warning",
      alertLevel: "warning",
      status: "Above Recommended",
      shouldTriggerAlert: true,
      isUrgent: false,
    };
  }

  return normalResult;
}

export function isHealthMetricAlert(
  metric: HealthMetricAlertLike,
  options?: EvaluateOptions,
): boolean {
  const validationStatus =
    typeof metric.validationStatus === "string"
      ? metric.validationStatus.trim().toLowerCase()
      : "";
  if (validationStatus && validationStatus !== "valid") {
    return false;
  }

  const metricType = metric.metricType ?? metric.type ?? metric.meta?.metricType;
  if (!metricType) {
    return false;
  }

  const unit = metric.unit ?? metric.meta?.unit;
  return evaluateHealthMetricAlert(
    metricType,
    {
      values: metric.values,
      unit,
      recordedAt: metric.recordedAt,
    },
    options,
  ).shouldTriggerAlert;
}

export type HealthMetricInputBounds = {
  min: number;
  max: number;
  secondaryMin?: number;
  secondaryMax?: number;
};

export type HealthMetricValidationReason =
  | "invalid_number"
  | "systolic_out_of_range"
  | "diastolic_out_of_range"
  | "systolic_not_greater_than_diastolic"
  | "out_of_range";

export type HealthMetricValidationResult = {
  valid: boolean;
  reason?: HealthMetricValidationReason;
  min?: number;
  max?: number;
};

export const HEALTH_METRIC_INPUT_BOUNDS: Record<
  MetricsTypes,
  HealthMetricInputBounds
> = {
  blood_pressure: { min: 40, max: 300, secondaryMin: 20, secondaryMax: 200 },
  heart_rate: { min: 20, max: 250 },
  blood_glucose: { min: 20, max: 600 },
  oxygen_saturation: { min: 50, max: 100 },
  body_temperature: { min: 30, max: 45 },
  respiratory_rate: { min: 4, max: 60 },
  bmi: { min: 10, max: 80 },
  weight: { min: 2, max: 300 },
  height: { min: 30, max: 250 },
  water_intake: { min: 0.05, max: 15 },
  kcal_intake: { min: 10, max: 10000 },
};

export function validateHealthMetricInput(
  metricType: MetricsTypes,
  input: {
    primaryValue: number;
    secondaryValue?: number;
    unit?: string;
  },
): HealthMetricValidationResult {
  const { primaryValue, secondaryValue, unit } = input;
  if (!Number.isFinite(primaryValue) || primaryValue <= 0) {
    return { valid: false, reason: "invalid_number" };
  }

  const bounds = HEALTH_METRIC_INPUT_BOUNDS[metricType];
  if (metricType === "blood_pressure") {
    if (
      typeof secondaryValue !== "number" ||
      !Number.isFinite(secondaryValue) ||
      secondaryValue <= 0
    ) {
      return { valid: false, reason: "invalid_number" };
    }
    if (primaryValue < bounds.min || primaryValue > bounds.max) {
      return {
        valid: false,
        reason: "systolic_out_of_range",
        min: bounds.min,
        max: bounds.max,
      };
    }
    const secMin = bounds.secondaryMin ?? 20;
    const secMax = bounds.secondaryMax ?? 200;
    if (secondaryValue < secMin || secondaryValue > secMax) {
      return {
        valid: false,
        reason: "diastolic_out_of_range",
        min: secMin,
        max: secMax,
      };
    }
    if (primaryValue <= secondaryValue) {
      return { valid: false, reason: "systolic_not_greater_than_diastolic" };
    }
    return { valid: true };
  }

  const normalizedUnit = (unit ?? "").trim().toLowerCase();
  const isWaterMl =
    metricType === "water_intake" &&
    (normalizedUnit === "ml" ||
      normalizedUnit === "milliliter" ||
      normalizedUnit === "milliliters");
  const min = isWaterMl ? bounds.min * 1000 : bounds.min;
  const max = isWaterMl ? bounds.max * 1000 : bounds.max;

  if (primaryValue < min || primaryValue > max) {
    return { valid: false, reason: "out_of_range", min, max };
  }

  return { valid: true };
}
