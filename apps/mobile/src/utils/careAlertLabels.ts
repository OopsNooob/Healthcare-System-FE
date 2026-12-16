import type { TFunction, i18n as I18nInstance } from 'i18next';

const SUBJECT_PREFIXES: ReadonlyArray<readonly [prefix: string, subjectId: string]> = [
  ['shortness_of_breath_reported', 'shortness_of_breath'],
  ['symptom_severity_rank', 'symptom_severity'],
  ['waist_circumference', 'waist'],
  ['chest_pain_reported', 'chest_pain'],
  ['dizziness_reported', 'dizziness'],
  ['oxygen_saturation', 'spo2'],
  ['shortness_of_breath', 'shortness_of_breath'],
  ['body_temperature', 'temperature'],
  ['respiratory_rate', 'respiratory_rate'],
  ['fasting_glucose', 'glucose'],
  ['blood_pressure', 'blood_pressure'],
  ['blood_glucose', 'glucose'],
  ['severity_rank', 'symptom_severity'],
  ['systolic_bp', 'systolic'],
  ['diastolic_bp', 'diastolic'],
  ['water_intake', 'water_intake'],
  ['cholesterol', 'cholesterol'],
  ['kcal_intake', 'kcal_intake'],
  ['temperature', 'temperature'],
  ['heart_rate', 'heart_rate'],
  ['heartrate', 'heart_rate'],
  ['resp_rate', 'respiratory_rate'],
  ['chest_pain', 'chest_pain'],
  ['dizziness', 'dizziness'],
  ['uric_acid', 'uric_acid'],
  ['diastolic', 'diastolic'],
  ['systolic', 'systolic'],
  ['symptoms', 'symptom'],
  ['calories', 'kcal_intake'],
  ['symptom', 'symptom'],
  ['glucose', 'glucose'],
  ['weight', 'weight'],
  ['height', 'height'],
  ['pulse', 'heart_rate'],
  ['water', 'water_intake'],
  ['waist', 'waist'],
  ['spo2', 'spo2'],
  ['temp', 'temperature'],
  ['kcal', 'kcal_intake'],
  ['bmi', 'bmi'],
  ['bp', 'blood_pressure'],
];

const LEVEL_SUFFIXES: ReadonlyArray<readonly [suffix: string, levelId: string]> = [
  ['critical_low', 'low_urgent'],
  ['low_critical', 'low_urgent'],
  ['low_urgent', 'low_urgent'],
  ['critical_high', 'high_urgent'],
  ['high_critical', 'high_urgent'],
  ['high_urgent', 'high_urgent'],
  ['out_of_range', 'abnormal'],
  ['attention', 'attention'],
  ['critical', 'urgent'],
  ['elevated', 'elevated'],
  ['moderate', 'moderate'],
  ['abnormal', 'abnormal'],
  ['warning', 'warning'],
  ['urgent', 'urgent'],
  ['crisis', 'urgent'],
  ['severe', 'severe'],
  ['alert', 'abnormal'],
  ['warn', 'warning'],
  ['high', 'high'],
  ['mild', 'mild'],
  ['low', 'low'],
];

function humanizeCodeFallback(raw: string): string {
  return raw
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Resolves a localized CareAlert / rule `reasonCode` across Doctor and Admin-preview views.
 * Priority:
 * 1. Exact key `mobile.reason_code_<normalized>`
 * 2. Composable `<subject>_<level>` match (handles custom Admin rules & 11 metric variants)
 * 3. Humanized fallback for completely arbitrary admin codes
 */
export function formatCareReasonCode(
  code: string,
  t: TFunction,
  i18n: I18nInstance
): string {
  const trimmed = String(code ?? '').trim();
  if (!trimmed) return '';

  const normalized = trimmed
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/^_+|_+$/g, '');

  const exactKey = `mobile.reason_code_${normalized}`;
  if (i18n.exists(exactKey)) {
    return t(exactKey);
  }

  for (const [prefix, subjectId] of SUBJECT_PREFIXES) {
    if (normalized === prefix) {
      const subjectKey = `mobile.care_alert_subject_${subjectId}`;
      return i18n.exists(subjectKey) ? t(subjectKey) : humanizeCodeFallback(trimmed);
    }
    if (normalized.startsWith(`${prefix}_`)) {
      const remainder = normalized.slice(prefix.length + 1);
      const subjectKey = `mobile.care_alert_subject_${subjectId}`;
      const matchedLevel = LEVEL_SUFFIXES.find(([suffix]) => suffix === remainder);
      if (matchedLevel && i18n.exists(subjectKey)) {
        const levelKey = `mobile.care_alert_level_${matchedLevel[1]}`;
        if (i18n.exists(levelKey)) {
          return `${t(subjectKey)} – ${t(levelKey)}`;
        }
      }
    }
  }

  return humanizeCodeFallback(trimmed);
}

function resolveInputFieldLabel(key: string, t: TFunction, i18n: I18nInstance): string {
  let clean = key.trim().toLowerCase();
  if (clean.startsWith('check_in.symptom.')) {
    clean = clean.slice('check_in.symptom.'.length);
  } else if (clean.startsWith('check_in.')) {
    clean = clean.slice('check_in.'.length);
  }
  const normalized = clean.replace(/[\s.-]+/g, '_');

  const directInputKey = `mobile.care_alert_input_${normalized}`;
  if (i18n.exists(directInputKey)) {
    return t(directInputKey);
  }

  const matchedSubject = SUBJECT_PREFIXES.find(([prefix]) => prefix === normalized);
  if (matchedSubject) {
    const subjectKey = `mobile.care_alert_subject_${matchedSubject[1]}`;
    if (i18n.exists(subjectKey)) {
      return t(subjectKey);
    }
  }

  return humanizeCodeFallback(clean);
}

function resolveInputValueLabel(
  val: unknown,
  t: TFunction,
  i18n: I18nInstance
): string {
  if (typeof val === 'boolean') {
    return val ? t('mobile.common_yes') : t('mobile.common_no');
  }
  if (typeof val === 'string') {
    const normalized = val.trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (normalized === 'normal' && i18n.exists('mobile.care_alert_input_normal')) {
      return t('mobile.care_alert_input_normal');
    }
    if (i18n.exists(`mobile.care_alert_level_${normalized}`)) {
      return t(`mobile.care_alert_level_${normalized}`);
    }
  }
  return String(val);
}

/**
 * Formats an alert evaluation's `inputData` map into concise bilingual summary items.
 */
export function formatEvaluationInputSummary(
  inputData: Record<string, unknown> | undefined,
  t: TFunction,
  i18n: I18nInstance
): string {
  if (!inputData) return '';
  const parts: string[] = [];
  for (const [k, v] of Object.entries(inputData)) {
    if (v === null || v === undefined || typeof v === 'object') continue;
    const label = resolveInputFieldLabel(k, t, i18n);
    const formattedValue = resolveInputValueLabel(v, t, i18n);
    parts.push(`${label}: ${formattedValue}`);
  }
  return parts.slice(0, 4).join(' • ');
}

