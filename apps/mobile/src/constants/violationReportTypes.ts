import type { FeTypes } from '@repo/shared-hooks';

export type UserViolationReportType = Exclude<
  FeTypes.ViolationsCreateRequest['report_type'],
  'ai_hallucination'
>;

export interface ViolationReportTypeOption {
  value: UserViolationReportType;
  labelKey: string;
  defaultLabel: string;
}

export const USER_VIOLATION_REPORT_TYPES: readonly ViolationReportTypeOption[] = [
  {
    value: 'inappropriate_content',
    labelKey: 'mobile.report_type_inappropriate',
    defaultLabel: 'Inappropriate content',
  },
  {
    value: 'harassment',
    labelKey: 'mobile.report_type_harassment',
    defaultLabel: 'Harassment',
  },
  {
    value: 'misinformation',
    labelKey: 'mobile.report_type_misinformation',
    defaultLabel: 'Misinformation',
  },
  {
    value: 'spam',
    labelKey: 'mobile.report_type_spam',
    defaultLabel: 'Spam',
  },
  {
    value: 'impersonation',
    labelKey: 'mobile.report_type_impersonation',
    defaultLabel: 'Impersonation',
  },
  {
    value: 'fraud',
    labelKey: 'mobile.report_type_fraud',
    defaultLabel: 'Fraud',
  },
  {
    value: 'other',
    labelKey: 'mobile.report_type_other',
    defaultLabel: 'Other',
  },
];

