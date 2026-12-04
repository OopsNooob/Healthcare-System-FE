import { DEFAULT_METRIC_UNIT, formatHealthMetricUnit } from '@/utils/healthMetricUnit';
import type {
  ExcelHealthAlertRow,
  ExcelHealthMetricSummaryRow,
  ExcelHealthReadingRow,
} from '@/services/excelReportGenerator';

export type ReportMetricType =
  | 'blood_pressure'
  | 'heart_rate'
  | 'blood_glucose'
  | 'oxygen_saturation'
  | 'body_temperature'
  | 'respiratory_rate'
  | 'bmi'
  | 'weight'
  | 'height'
  | 'water_intake'
  | 'kcal_intake';

export type ReportTranslateFn = (key: string, defaultValue: string) => string;

export interface ReportMetricConfig {
  type: ReportMetricType;
  labelKey: string;
  fallbackLabel: string;
  defaultUnit: string;
  accentColor: string;
  secondaryColor?: string;
  isDual?: boolean;
  decimals: number;
}

export const REPORT_METRIC_CONFIGS: ReportMetricConfig[] = [
  {
    type: 'blood_pressure',
    labelKey: 'mobile.metric_blood_pressure',
    fallbackLabel: 'Blood Pressure',
    defaultUnit: DEFAULT_METRIC_UNIT.blood_pressure,
    accentColor: '#10b981',
    secondaryColor: '#6366f1',
    isDual: true,
    decimals: 0,
  },
  {
    type: 'blood_glucose',
    labelKey: 'mobile.metric_blood_glucose',
    fallbackLabel: 'Blood Glucose',
    defaultUnit: DEFAULT_METRIC_UNIT.blood_glucose,
    accentColor: '#f59e0b',
    decimals: 0,
  },
  {
    type: 'heart_rate',
    labelKey: 'mobile.metric_heart_rate',
    fallbackLabel: 'Heart Rate',
    defaultUnit: DEFAULT_METRIC_UNIT.heart_rate,
    accentColor: '#f43f5e',
    decimals: 0,
  },
  {
    type: 'oxygen_saturation',
    labelKey: 'mobile.metric_oxygen_saturation',
    fallbackLabel: 'SpO2',
    defaultUnit: DEFAULT_METRIC_UNIT.oxygen_saturation,
    accentColor: '#0ea5e9',
    decimals: 0,
  },
  {
    type: 'body_temperature',
    labelKey: 'mobile.metric_body_temperature',
    fallbackLabel: 'Temperature',
    defaultUnit: DEFAULT_METRIC_UNIT.body_temperature,
    accentColor: '#f97316',
    decimals: 1,
  },
  {
    type: 'weight',
    labelKey: 'mobile.metric_weight',
    fallbackLabel: 'Weight',
    defaultUnit: DEFAULT_METRIC_UNIT.weight,
    accentColor: '#10b981',
    decimals: 1,
  },
  {
    type: 'bmi',
    labelKey: 'mobile.metric_bmi',
    fallbackLabel: 'BMI',
    defaultUnit: DEFAULT_METRIC_UNIT.bmi,
    accentColor: '#8b5cf6',
    decimals: 1,
  },
  {
    type: 'respiratory_rate',
    labelKey: 'mobile.metric_respiratory_rate',
    fallbackLabel: 'Respiratory Rate',
    defaultUnit: DEFAULT_METRIC_UNIT.respiratory_rate,
    accentColor: '#14b8a6',
    decimals: 0,
  },
  {
    type: 'height',
    labelKey: 'mobile.metric_height',
    fallbackLabel: 'Height',
    defaultUnit: DEFAULT_METRIC_UNIT.height,
    accentColor: '#64748b',
    decimals: 1,
  },
  {
    type: 'water_intake',
    labelKey: 'mobile.metric_water_intake',
    fallbackLabel: 'Water Intake',
    defaultUnit: DEFAULT_METRIC_UNIT.water_intake,
    accentColor: '#0284c7',
    decimals: 1,
  },
  {
    type: 'kcal_intake',
    labelKey: 'mobile.metric_kcal_intake',
    fallbackLabel: 'Calories',
    defaultUnit: DEFAULT_METRIC_UNIT.kcal_intake,
    accentColor: '#ec4899',
    decimals: 0,
  },
];

export const REPORT_METRIC_CONFIG_MAP: Record<ReportMetricType, ReportMetricConfig> =
  REPORT_METRIC_CONFIGS.reduce(
    (acc, cfg) => {
      acc[cfg.type] = cfg;
      return acc;
    },
    {} as Record<ReportMetricType, ReportMetricConfig>,
  );

export interface NormalizedHealthMetric {
  id: string;
  metricType: ReportMetricType;
  primaryValue: number;
  secondaryValue: number | null;
  unit: string;
  recordedAt: string;
  timestamp: number;
  source: string;
}

export interface MetricEvaluationOutput {
  severity: 'normal' | 'warning' | 'critical';
  isWarning: boolean;
  isHigh: boolean;
  label: string;
}

export interface MetricReportSummary {
  metricType: ReportMetricType;
  label: string;
  unit: string;
  count: number;
  avgDisplay: string;
  minDisplay: string;
  maxDisplay: string;
  minMaxDisplay: string;
  latestDisplay: string;
  abnormalCount: number;
  accentColor: string;
}

const INVALID_VALIDATION_STATUSES = new Set(['voided', 'superseded', 'rejected']);

export function isValidHealthMetricRecord(raw: Record<string, unknown>): boolean {
  const status = String(raw.validationStatus ?? '').trim().toLowerCase();
  if (status && INVALID_VALIDATION_STATUSES.has(status)) {
    return false;
  }
  return true;
}

function resolveMetricType(rawType: unknown): ReportMetricType | null {
  const normalized = String(rawType ?? '').trim().toLowerCase();
  if (!normalized) return null;
  if (normalized === 'blood_sugar') return 'blood_glucose';
  if (normalized in REPORT_METRIC_CONFIG_MAP) {
    return normalized as ReportMetricType;
  }
  return null;
}

function extractNumericField(rawField: unknown): number | null {
  if (typeof rawField === 'number' && Number.isFinite(rawField)) {
    return rawField;
  }
  if (rawField && typeof rawField === 'object' && 'value' in rawField) {
    const nested = (rawField as { value?: unknown }).value;
    if (typeof nested === 'number' && Number.isFinite(nested)) {
      return nested;
    }
  }
  return null;
}

export function normalizeRawHealthMetric(
  raw: Record<string, unknown>,
): NormalizedHealthMetric | null {
  if (!raw || typeof raw !== 'object' || !isValidHealthMetricRecord(raw)) {
    return null;
  }

  const metaObj =
    raw.meta && typeof raw.meta === 'object' ? (raw.meta as Record<string, unknown>) : undefined;
  const metricType = resolveMetricType(raw.metricType ?? raw.type ?? metaObj?.metricType);
  if (!metricType) return null;

  const valuesObj = (
    raw.values && typeof raw.values === 'object'
      ? raw.values
      : raw.value && typeof raw.value === 'object'
        ? raw.value
        : {}
  ) as Record<string, unknown>;

  let primaryValue: number | null = null;
  let secondaryValue: number | null = null;

  if (metricType === 'blood_pressure') {
    const sys = extractNumericField(valuesObj.systolic ?? valuesObj.sys);
    const dia = extractNumericField(valuesObj.diastolic ?? valuesObj.dia);
    if (sys === null || dia === null || sys <= 0 || dia <= 0) {
      return null;
    }
    primaryValue = sys;
    secondaryValue = dia;
  } else {
    const candidate =
      extractNumericField(valuesObj.value) ??
      extractNumericField(valuesObj.amount) ??
      extractNumericField(valuesObj.glucose) ??
      extractNumericField(valuesObj.bpm) ??
      extractNumericField(valuesObj.heartRate) ??
      extractNumericField(Object.values(valuesObj)[0]);
    if (candidate === null || candidate <= 0) {
      return null;
    }
    primaryValue = candidate;
  }

  const recordedAt = String(raw.recordedAt ?? raw.createdAt ?? '');
  const parsedMs = Date.parse(recordedAt);
  const timestamp = Number.isFinite(parsedMs) ? parsedMs : 0;

  const cfg = REPORT_METRIC_CONFIG_MAP[metricType];
  const rawUnit = String(raw.unit ?? metaObj?.unit ?? '').trim();
  const unit = rawUnit || cfg.defaultUnit;
  const source = String(raw.source ?? 'manual').trim().toLowerCase() || 'manual';
  const rawId = String(raw.id ?? raw._id ?? '').trim();
  const id = rawId || `${metricType}:${recordedAt}:${primaryValue}:${secondaryValue ?? ''}`;

  return {
    id,
    metricType,
    primaryValue,
    secondaryValue,
    unit,
    recordedAt,
    timestamp,
    source,
  };
}

export function normalizeRawHealthMetrics(
  rawMetrics: Array<Record<string, unknown>>,
): NormalizedHealthMetric[] {
  const seen = new Set<string>();
  const normalized: NormalizedHealthMetric[] = [];
  for (const raw of rawMetrics) {
    const item = normalizeRawHealthMetric(raw);
    if (!item) continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    normalized.push(item);
  }
  return normalized;
}

export function filterMetricsByDays(
  metrics: NormalizedHealthMetric[],
  days: 7 | 30 | 90,
): NormalizedHealthMetric[] {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  return metrics.filter((m) => (m.timestamp > 0 ? m.timestamp >= cutoff : true));
}

export function evaluateMetricForReport(
  metric: NormalizedHealthMetric,
  t: ReportTranslateFn,
): MetricEvaluationOutput {
  const v = metric.primaryValue;
  const dia = metric.secondaryValue ?? 0;
  let severity: 'normal' | 'warning' | 'critical' = 'normal';

  switch (metric.metricType) {
    case 'blood_pressure':
      if (v >= 140 || dia >= 90) {
        severity = 'critical';
      } else if ((v >= 130 && v < 140) || (dia > 80 && dia < 90)) {
        severity = 'warning';
      }
      break;
    case 'heart_rate':
      if (v >= 101) {
        severity = 'critical';
      } else if (v <= 59) {
        severity = 'warning';
      }
      break;
    case 'blood_glucose':
      if (v <= 69 || v >= 126) {
        severity = 'critical';
      } else if (v >= 100 && v <= 125) {
        severity = 'warning';
      }
      break;
    case 'oxygen_saturation':
      if (v <= 89) {
        severity = 'critical';
      } else if (v >= 90 && v <= 94) {
        severity = 'warning';
      }
      break;
    case 'body_temperature':
      if (v <= 34.9 || v >= 38.0) {
        severity = 'critical';
      } else if (v >= 37.6 && v <= 37.9) {
        severity = 'warning';
      }
      break;
    case 'respiratory_rate':
      if (v >= 21) {
        severity = 'critical';
      } else if (v <= 11) {
        severity = 'warning';
      }
      break;
    case 'bmi':
      if (v >= 30.0) {
        severity = 'critical';
      } else if (v <= 18.4 || (v >= 25.0 && v <= 29.9)) {
        severity = 'warning';
      }
      break;
    case 'weight':
    case 'height':
    case 'water_intake':
    case 'kcal_intake':
    default:
      severity = 'normal';
      break;
  }

  const label =
    severity === 'critical'
      ? t('mobile.eval_critical', 'Nguy cơ cao')
      : severity === 'warning'
        ? t('mobile.eval_elevated', 'Cần chú ý')
        : t('mobile.eval_normal', 'Bình thường');

  return {
    severity,
    isWarning: severity === 'warning' || severity === 'critical',
    isHigh: severity === 'critical',
    label,
  };
}

function roundMetricNumber(value: number, decimals: number): number {
  const factor = decimals > 0 ? Math.pow(10, decimals) : 1;
  return Math.round(value * factor) / factor;
}

export function formatMetricNumber(value: number, decimals: number): string {
  return String(roundMetricNumber(value, decimals));
}

export function formatNormalizedMetricValue(metric: NormalizedHealthMetric): string {
  const cfg = REPORT_METRIC_CONFIG_MAP[metric.metricType];
  if (cfg.isDual && metric.secondaryValue !== null) {
    return `${Math.round(metric.primaryValue)}/${Math.round(metric.secondaryValue)}`;
  }
  return formatMetricNumber(metric.primaryValue, cfg.decimals);
}

export function buildMetricSummaries(
  metrics: NormalizedHealthMetric[],
  t: ReportTranslateFn,
): MetricReportSummary[] {
  const grouped = new Map<ReportMetricType, NormalizedHealthMetric[]>();
  for (const m of metrics) {
    const existing = grouped.get(m.metricType);
    if (existing) {
      existing.push(m);
    } else {
      grouped.set(m.metricType, [m]);
    }
  }

  const summaries: MetricReportSummary[] = [];
  for (const cfg of REPORT_METRIC_CONFIGS) {
    const items = grouped.get(cfg.type);
    if (!items || items.length === 0) continue;

    const ordered = [...items].sort((a, b) => a.timestamp - b.timestamp);
    const latest = ordered[ordered.length - 1];
    const primaryValues = ordered.map((item) => item.primaryValue);
    const avgPrimary = primaryValues.reduce((sum, val) => sum + val, 0) / primaryValues.length;
    const minPrimary = Math.min(...primaryValues);
    const maxPrimary = Math.max(...primaryValues);

    let avgDisplay = formatMetricNumber(avgPrimary, cfg.decimals);
    let minDisplay = formatMetricNumber(minPrimary, cfg.decimals);
    let maxDisplay = formatMetricNumber(maxPrimary, cfg.decimals);
    let minMaxDisplay = `${minDisplay} – ${maxDisplay}`;
    const latestDisplay = formatNormalizedMetricValue(latest);

    if (cfg.isDual) {
      const secondaryValues = ordered
        .map((item) => item.secondaryValue)
        .filter((val): val is number => typeof val === 'number' && Number.isFinite(val));
      if (secondaryValues.length > 0) {
        const avgSec =
          secondaryValues.reduce((sum, val) => sum + val, 0) / secondaryValues.length;
        const minSec = Math.min(...secondaryValues);
        const maxSec = Math.max(...secondaryValues);
        avgDisplay = `${Math.round(avgPrimary)}/${Math.round(avgSec)}`;
        minDisplay = `${Math.round(minPrimary)}/${Math.round(minSec)}`;
        maxDisplay = `${Math.round(maxPrimary)}/${Math.round(maxSec)}`;
        minMaxDisplay = `${minDisplay} – ${maxDisplay}`;
      }
    }

    const abnormalCount = ordered.filter(
      (item) => evaluateMetricForReport(item, t).severity !== 'normal',
    ).length;

    summaries.push({
      metricType: cfg.type,
      label: t(cfg.labelKey, cfg.fallbackLabel),
      unit: formatHealthMetricUnit(latest.unit || cfg.defaultUnit, t, cfg.type),
      count: ordered.length,
      avgDisplay,
      minDisplay,
      maxDisplay,
      minMaxDisplay,
      latestDisplay,
      abnormalCount,
      accentColor: cfg.accentColor,
    });
  }

  return summaries;
}

function formatDateTimeForReport(iso: string, dateLocale: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso || '—';
  return dt.toLocaleString(dateLocale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatSourceLabel(source: string, t: ReportTranslateFn): string {
  switch (source) {
    case 'device':
      return t('mobile.metric_source_device', 'Thiết bị đo');
    case 'clinician':
      return t('mobile.metric_source_clinician', 'Bác sĩ ghi nhận');
    case 'import':
      return t('mobile.metric_source_import', 'Nhập / Tự động');
    case 'manual':
    default:
      return t('mobile.metric_source_manual', 'Tự nhập');
  }
}

export function buildExcelExportPayload(input: {
  rawMetrics: Array<Record<string, unknown>>;
  days: 7 | 30 | 90;
  metricScope?: 'all' | ReportMetricType;
  realCareAlerts?: Array<Record<string, unknown>>;
  dateLocale: string;
  t: ReportTranslateFn;
}): {
  metricSummaries: ExcelHealthMetricSummaryRow[];
  readings: ExcelHealthReadingRow[];
  alerts: ExcelHealthAlertRow[];
} {
  const { rawMetrics, days, metricScope = 'all', realCareAlerts, dateLocale, t } = input;
  const normalized = filterMetricsByDays(normalizeRawHealthMetrics(rawMetrics), days);
  const scoped =
    metricScope === 'all'
      ? normalized
      : normalized.filter((item) => item.metricType === metricScope);

  const sortedDesc = [...scoped].sort((a, b) => b.timestamp - a.timestamp).slice(0, 500);
  const summaries = buildMetricSummaries(scoped, t);

  const metricSummaries: ExcelHealthMetricSummaryRow[] = summaries.map((s) => ({
    metricLabel: s.label,
    count: s.count,
    average: s.avgDisplay,
    minMax: s.minMaxDisplay,
    latest: s.latestDisplay,
    unit: s.unit,
  }));

  const readings: ExcelHealthReadingRow[] = [];
  const derivedAlerts: ExcelHealthAlertRow[] = [];

  for (const m of sortedDesc) {
    const cfg = REPORT_METRIC_CONFIG_MAP[m.metricType];
    const metricLabel = t(cfg.labelKey, cfg.fallbackLabel);
    const valueDisplay = formatNormalizedMetricValue(m);
    const unit = formatHealthMetricUnit(m.unit || cfg.defaultUnit, t, m.metricType);
    const evaluation = evaluateMetricForReport(m, t);
    const time = formatDateTimeForReport(m.recordedAt, dateLocale);

    readings.push({
      time,
      metricType: m.metricType,
      metricLabel,
      valueDisplay,
      unit,
      assessment: evaluation.label,
      isWarning: evaluation.isWarning,
      isCritical: evaluation.isHigh,
      sourceLabel: formatSourceLabel(m.source, t),
      systolic: m.metricType === 'blood_pressure' ? m.primaryValue : null,
      diastolic: m.metricType === 'blood_pressure' ? m.secondaryValue : null,
      glucose: m.metricType === 'blood_glucose' ? m.primaryValue : null,
      heartRate: m.metricType === 'heart_rate' ? m.primaryValue : null,
    });

    if (evaluation.severity !== 'normal' && derivedAlerts.length < 50) {
      derivedAlerts.push({
        time,
        severity: evaluation.isHigh
          ? t('mobile.severity_urgent', 'Khẩn cấp')
          : t('mobile.severity_attention', 'Cần chú ý'),
        isHigh: evaluation.isHigh,
        description: `${metricLabel}: ${valueDisplay} ${unit}`,
        action: `${evaluation.label} — ${t(
          'mobile.alert_threshold_exceeded_note',
          'Cần theo dõi & tham vấn bác sĩ',
        )}`,
      });
    }
  }

  let alerts: ExcelHealthAlertRow[] = derivedAlerts;
  if (realCareAlerts && realCareAlerts.length > 0) {
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const windowFiltered = realCareAlerts.filter((a) => {
      const ts = String(a.triggeredAt ?? a.detectedAt ?? a.recordedAt ?? a.createdAt ?? '');
      const ms = Date.parse(ts);
      return Number.isFinite(ms) ? ms >= cutoff : true;
    });
    if (windowFiltered.length > 0) {
      alerts = windowFiltered.slice(0, 50).map((a) => {
        const ts = String(a.triggeredAt ?? a.detectedAt ?? a.recordedAt ?? a.createdAt ?? '');
        const sev = String(a.severity ?? a.alertLevel ?? 'attention').toLowerCase();
        const isHigh = sev === 'critical' || sev === 'urgent' || sev === 'high';
        const rawMetric = resolveMetricType(a.metricType);
        const fallbackDesc = rawMetric
          ? t(
              REPORT_METRIC_CONFIG_MAP[rawMetric].labelKey,
              REPORT_METRIC_CONFIG_MAP[rawMetric].fallbackLabel,
            )
          : t('mobile.alert_detected', 'Chỉ số vượt ngưỡng');
        return {
          time: formatDateTimeForReport(ts, dateLocale),
          severity: isHigh
            ? t('mobile.severity_urgent', 'Khẩn cấp')
            : t('mobile.severity_attention', 'Cần chú ý'),
          isHigh,
          description: String(a.title || a.alertMessage || fallbackDesc),
          action: String(a.status || t('mobile.alert_recorded', 'Đã ghi nhận')),
        };
      });
    }
  }

  return {
    metricSummaries,
    readings,
    alerts,
  };
}
