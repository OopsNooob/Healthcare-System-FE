import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  X,
  Sparkles,
  AlertTriangle,
  TrendingUp,
  CheckCircle,
  ShieldCheck,
  Info,
  RefreshCw,
  FileText,
  FileSpreadsheet,
} from 'lucide-react-native';
import Toast from 'react-native-toast-message';
import { tw, twInstance } from '@/tw';
import { AppModalToast } from '@/components/ui/AppToast';
import { Skeleton } from '@/components/ui/Skeleton';
import { extractApiErrorMessage } from '@/utils/apiError';
import { ReportExportModal } from './ReportExportModal';
import type {
  ExcelHealthAlertRow,
  ExcelHealthReadingRow,
} from '@/services/excelReportGenerator';
import {
  mobileApi,
  normalizePaginatedList,
  type FeTypes,
} from '@repo/shared-hooks';

interface ParsedSummaryContent {
  overview: string;
  observations: string[];
  missingData: string[];
  alertsToMention: string[];
  questionsForDoctor: string[];
  disclaimer: string;
}

interface AiSummaryModalProps {
  visible: boolean;
  onClose: () => void;
  enrollmentId?: string;
  reportId?: string;
  patientId?: string;
  patientName?: string;
  programName?: string;
  baseline?: string;
  current?: string;
  adherence?: number;
  audience?: 'doctor' | 'patient';
}

function getId(item: Record<string, unknown> | null | undefined): string {
  return String(item?.id ?? item?._id ?? '');
}

function parseSummaryContent(
  summary: FeTypes.CareReportGenerateSummaryResponse | null
): ParsedSummaryContent | null {
  const raw = summary?.content as Record<string, unknown> | undefined;
  if (!raw || typeof raw !== 'object') return null;
  const toList = (val: unknown) =>
    Array.isArray(val) ? val.filter((v): v is string => typeof v === 'string') : [];
  return {
    overview: typeof raw.overview === 'string' ? raw.overview : '',
    observations: toList(raw.observations),
    missingData: toList(raw.missingData),
    alertsToMention: toList(raw.alertsToMention),
    questionsForDoctor: toList(raw.questionsForDoctor),
    disclaimer: typeof raw.disclaimer === 'string' ? raw.disclaimer : '',
  };
}

export const AiSummaryModal: React.FC<AiSummaryModalProps> = ({
  visible,
  onClose,
  enrollmentId,
  reportId,
  patientId,
  patientName,
  programName,
  baseline,
  current,
  adherence,
  audience = 'doctor',
}) => {
  const { t, i18n } = useTranslation();
  const apiLanguage: 'vi' | 'en' = i18n.language?.toLowerCase().startsWith('en')
    ? 'en'
    : 'vi';
  const dateLocale = t('mobile.date_locale', 'vi-VN');

  const [reportType, setReportType] = useState<'weekly' | 'thirty_day'>('weekly');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeReport, setActiveReport] = useState<Record<string, unknown> | null>(null);
  const [summaryRes, setSummaryRes] =
    useState<FeTypes.CareReportGenerateSummaryResponse | null>(null);
  const [isUpdatingReportAndAi, setIsUpdatingReportAndAi] = useState(false);
  const [isPreparingExcel, setIsPreparingExcel] = useState(false);
  const [excelModalVisible, setExcelModalVisible] = useState(false);
  const [excelReadings, setExcelReadings] = useState<ExcelHealthReadingRow[]>([]);
  const [excelAlerts, setExcelAlerts] = useState<ExcelHealthAlertRow[]>([]);

  const cancelledRef = useRef(false);

  const loadReportAndSummary = useCallback(async () => {
    if (!visible) return;
    if (!reportId && !enrollmentId) {
      setErrorMsg(
        t('mobile.no_enrollment_for_summary', 'Chưa có chương trình chăm sóc để tải tóm tắt AI.')
      );
      setActiveReport(null);
      setSummaryRes(null);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      let targetReportId = reportId || '';
      let fetchedReport: Record<string, unknown> | null = null;

      if (!targetReportId && enrollmentId) {
        const listRes = await mobileApi.careReportList({
          params: { id: enrollmentId },
          query: { reportType },
        });
        const list = Array.isArray(listRes) ? listRes : [];
        if (list.length > 0) {
          targetReportId = getId(list[0]);
          fetchedReport = list[0];
        }
      }

      if (targetReportId) {
        try {
          fetchedReport = await mobileApi.careReportGet({ params: { id: targetReportId } });
        } catch {
          // Keep list entry if get fails
        }
      }

      if (cancelledRef.current) return;
      setActiveReport(fetchedReport);

      if (targetReportId) {
        const sum = await mobileApi.careReportGenerateSummary({
          params: { id: targetReportId },
          body: { audience, language: apiLanguage },
        });
        if (!cancelledRef.current) {
          setSummaryRes(sum);
        }
      } else {
        setSummaryRes(null);
      }
    } catch (err) {
      if (!cancelledRef.current) {
        setErrorMsg(extractApiErrorMessage(err, 'mobile.ai_summary_load_failed'));
      }
    } finally {
      if (!cancelledRef.current) {
        setLoading(false);
      }
    }
  }, [visible, reportId, enrollmentId, reportType, audience, apiLanguage, t]);

  useEffect(() => {
    cancelledRef.current = false;
    if (visible) {
      void loadReportAndSummary();
    } else {
      setExcelModalVisible(false);
    }
    return () => {
      cancelledRef.current = true;
    };
  }, [visible, loadReportAndSummary]);

  const handleRefreshReportAndAi = async () => {
    if (isUpdatingReportAndAi) return;
    const fallbackTargetId = getId(activeReport) || reportId;
    if (!enrollmentId && !fallbackTargetId) return;

    setIsUpdatingReportAndAi(true);
    setErrorMsg(null);
    try {
      let targetId = fallbackTargetId;
      if (audience === 'doctor' && enrollmentId) {
        const created = await mobileApi.careReportGenerate({
          params: { id: enrollmentId },
          body: {
            reportType,
            dataUntil: new Date().toISOString(),
          },
        });
        const createdId = getId(created);
        if (createdId) {
          targetId = createdId;
        }
        setActiveReport(created);
      }

      if (targetId) {
        const sum = await mobileApi.careReportGenerateSummary({
          params: { id: targetId },
          body: { audience, language: apiLanguage, force: true },
        });
        setSummaryRes(sum);
      }

      Toast.show({
        type: 'success',
        text1: t('mobile.success', 'Thành công'),
        text2: t('mobile.ai_summary_updated', 'Đã cập nhật báo cáo & tóm tắt AI.'),
      });
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: t('mobile.error', 'Lỗi'),
        text2: extractApiErrorMessage(err, 'mobile.ai_summary_load_failed'),
      });
    } finally {
      setIsUpdatingReportAndAi(false);
    }
  };

  const resolvedPatientId = patientId || String(activeReport?.patientId ?? '');

  const handleOpenExcelExport = async () => {
    if (isPreparingExcel) return;
    setIsPreparingExcel(true);
    try {
      const [metricsResult, alertsResult] = await Promise.allSettled([
        mobileApi.healthMetricsFindAll({
          query: {
            limit: 100,
            ...(resolvedPatientId ? { patientId: resolvedPatientId } : {}),
          },
        }),
        mobileApi.careAlertInbox({
          query: { limit: 30 },
        }),
      ]);

      const rawMetrics =
        metricsResult.status === 'fulfilled'
          ? normalizePaginatedList<Record<string, unknown>>(metricsResult.value, 1, 100).items
          : [];
      const mappedReadings: ExcelHealthReadingRow[] = rawMetrics.slice(0, 50).map((m) => {
        const mType = String(m.metricType ?? m.type ?? '');
        const vals = (m.values || m.value || {}) as Record<string, unknown>;
        const recorded = String(m.recordedAt ?? m.createdAt ?? '');
        const d = new Date(recorded);
        const time = Number.isNaN(d.getTime())
          ? recorded
          : d.toLocaleString(dateLocale, {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            });
        const isAlert = Boolean(
          m.isAlertTriggered || m.severity === 'critical' || m.severity === 'warning'
        );
        return {
          time,
          systolic: mType === 'blood_pressure' ? Number(vals.systolic ?? 0) || null : null,
          diastolic: mType === 'blood_pressure' ? Number(vals.diastolic ?? 0) || null : null,
          glucose:
            mType === 'blood_glucose' || mType === 'blood_sugar'
              ? Number(vals.glucose ?? vals.value ?? 0) || null
              : null,
          heartRate:
            mType === 'heart_rate' ? Number(vals.bpm ?? vals.heartRate ?? vals.value ?? 0) || null : null,
          assessment: isAlert
            ? t('mobile.eval_elevated', 'Cần chú ý')
            : t('mobile.eval_normal', 'Bình thường'),
          isWarning: isAlert,
        };
      });

      const rawAlertsPayload =
        alertsResult.status === 'fulfilled' ? alertsResult.value : null;
      const alertItems = normalizePaginatedList<Record<string, unknown>>(
        rawAlertsPayload,
        1,
        30
      ).items;
      const patientFilteredAlerts = resolvedPatientId
        ? alertItems.filter(
            (a) => !a.patientId || String(a.patientId) === resolvedPatientId
          )
        : alertItems;

      const mappedAlerts: ExcelHealthAlertRow[] = patientFilteredAlerts.slice(0, 20).map((a) => {
        const ts = String(a.triggeredAt ?? a.detectedAt ?? a.recordedAt ?? a.createdAt ?? '');
        const d = new Date(ts);
        const time = Number.isNaN(d.getTime())
          ? ts || '—'
          : d.toLocaleString(dateLocale, {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            });
        const sev = String(a.severity || a.alertLevel || 'warning');
        const isHigh = sev === 'critical' || sev === 'urgent' || sev === 'high';
        return {
          time,
          severity: isHigh
            ? t('mobile.severity_urgent', 'Khẩn cấp')
            : t('mobile.severity_attention', 'Cần chú ý'),
          isHigh,
          description: String(
            a.title || a.alertMessage || a.metricType || t('mobile.alert_detected', 'Chỉ số vượt ngưỡng')
          ),
          action: String(a.status || t('mobile.alert_recorded', 'Đã ghi nhận')),
        };
      });

      setExcelReadings(mappedReadings);
      setExcelAlerts(mappedAlerts);
      setExcelModalVisible(true);
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: t('mobile.error', 'Lỗi'),
        text2: extractApiErrorMessage(err, 'mobile.export_error_desc'),
      });
    } finally {
      setIsPreparingExcel(false);
    }
  };

  const parsedContent = parseSummaryContent(summaryRes);
  const statistics = (activeReport?.statistics as Record<string, unknown> | undefined) ?? {};
  const taskStats = statistics.tasks as
    | { adherence?: number; completionRate?: number; completed?: number; expected?: number }
    | undefined;
  const rawTaskRate =
    typeof taskStats?.adherence === 'number'
      ? taskStats.adherence
      : typeof taskStats?.completionRate === 'number'
        ? taskStats.completionRate
        : undefined;
  const computedAdherence =
    typeof rawTaskRate === 'number'
      ? Math.round(rawTaskRate * (rawTaskRate <= 1 ? 100 : 1))
      : adherence;

  const statusBadgeInfo = (() => {
    switch (summaryRes?.status) {
      case 'generated':
        return {
          label: t('mobile.ai_summary_status_generated', 'Đã tạo bởi AI'),
          containerClass: 'bg-emerald-100 dark:bg-emerald-900/50',
          textClass: 'text-emerald-700 dark:text-emerald-300',
        };
      case 'fallback':
        return {
          label: t('mobile.ai_summary_status_fallback', 'Tổng hợp từ dữ liệu'),
          containerClass: 'bg-amber-100 dark:bg-amber-900/50',
          textClass: 'text-amber-700 dark:text-amber-300',
        };
      case 'failed':
        return {
          label: t('mobile.ai_summary_status_failed', 'Tạm gián đoạn'),
          containerClass: 'bg-red-100 dark:bg-red-900/50',
          textClass: 'text-red-700 dark:text-red-300',
        };
      default:
        return null;
    }
  })();

  return (
    <>
    <Modal
      visible={visible && !excelModalVisible}
      transparent={true}
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={tw('flex-1 justify-end bg-black/60')}>
        <View
          style={tw(
            'bg-white dark:bg-slate-900 rounded-t-3xl max-h-[88%] border-t border-slate-200 dark:border-slate-800'
          )}
        >
          {/* Header */}
          <View
            style={tw(
              'p-5 border-b border-slate-100 dark:border-slate-800 flex-row items-center justify-between'
            )}
          >
            <View style={tw('flex-row items-center flex-1 mr-2')}>
              <View
                style={tw(
                  'w-10 h-10 rounded-2xl bg-purple-100 dark:bg-purple-900/40 items-center justify-center mr-3'
                )}
              >
                <Sparkles
                  color={twInstance.color('text-purple-600 dark:text-purple-400')}
                  size={22}
                />
              </View>
              <View style={tw('flex-1')}>
                <Text style={tw('text-lg font-bold text-slate-900 dark:text-white')} numberOfLines={1}>
                  {t('mobile.ai_clinical_summary', 'Tóm tắt lâm sàng AI')}
                </Text>
                {(patientName || programName) ? (
                  <Text style={tw('text-xs text-slate-500 dark:text-slate-400')} numberOfLines={1}>
                    {[patientName, programName].filter(Boolean).join(' • ')}
                  </Text>
                ) : null}
              </View>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={tw('p-2 rounded-full bg-slate-100 dark:bg-slate-800')}
            >
              <X color={twInstance.color('text-slate-600 dark:text-slate-300')} size={20} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={tw('p-5 gap-4')} showsVerticalScrollIndicator={false}>
            {/* Window selector when enrollmentId is present */}
            {enrollmentId && !reportId ? (
              <View style={tw('flex-row bg-slate-100 dark:bg-slate-800 p-1 rounded-xl')}>
                {(
                  [
                    { id: 'weekly', label: t('mobile.report_weekly', 'Báo cáo 7 ngày') },
                    { id: 'thirty_day', label: t('mobile.report_30_day', 'Báo cáo 30 ngày') },
                  ] as const
                ).map((tab) => (
                  <TouchableOpacity
                    key={tab.id}
                    onPress={() => setReportType(tab.id)}
                    style={tw(
                      `flex-1 py-2 rounded-lg items-center ${
                        reportType === tab.id ? 'bg-white dark:bg-slate-900' : ''
                      }`
                    )}
                  >
                    <Text
                      style={tw(
                        `text-xs font-bold ${
                          reportType === tab.id
                            ? 'text-purple-600 dark:text-purple-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`
                      )}
                    >
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            {/* Quick Metrics Row */}
            {(baseline || current || computedAdherence !== undefined) ? (
              <View
                style={tw(
                  'bg-slate-50 dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex-row justify-between items-center'
                )}
              >
                <View>
                  <Text style={tw('text-xs text-slate-500 dark:text-slate-400')}>
                    {t('mobile.baseline', 'Mức nền')}
                  </Text>
                  <Text style={tw('font-bold text-sm text-slate-700 dark:text-slate-300')}>
                    {baseline || '—'}
                  </Text>
                </View>
                <View>
                  <Text style={tw('text-xs text-slate-500 dark:text-slate-400')}>
                    {t('mobile.current', 'Hiện tại')}
                  </Text>
                  <Text style={tw('font-bold text-sm text-slate-900 dark:text-white')}>
                    {current || '—'}
                  </Text>
                </View>
                <View>
                  <Text style={tw('text-xs text-slate-500 dark:text-slate-400')}>
                    {t('mobile.adherence', 'Tuân thủ')}
                  </Text>
                  <Text
                    style={tw(
                      `font-bold text-sm ${
                        (computedAdherence ?? 0) >= 80 ? 'text-emerald-500' : 'text-amber-500'
                      }`
                    )}
                  >
                    {computedAdherence !== undefined ? `${computedAdherence}%` : '—'}
                  </Text>
                </View>
              </View>
            ) : null}

            {loading ? (
              <View style={tw('gap-3')}>
                <Skeleton className="h-24 w-full rounded-2xl" />
                <Skeleton className="h-28 w-full rounded-2xl" />
                <Skeleton className="h-24 w-full rounded-2xl" />
              </View>
            ) : errorMsg ? (
              <View
                style={tw(
                  'bg-red-50 dark:bg-red-900/20 p-4 rounded-2xl border border-red-200 dark:border-red-800'
                )}
              >
                <Text style={tw('text-xs font-semibold text-red-700 dark:text-red-300')}>
                  {errorMsg}
                </Text>
                <TouchableOpacity
                  onPress={() => void loadReportAndSummary()}
                  style={tw(
                    'mt-3 self-start bg-red-600 px-3.5 py-2 rounded-xl flex-row items-center'
                  )}
                >
                  <RefreshCw size={14} color="#ffffff" />
                  <Text style={tw('text-xs font-bold text-white ml-1.5')}>
                    {t('mobile.retry', 'Thử lại')}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : !activeReport ? (
              <View
                style={tw(
                  'bg-slate-50 dark:bg-slate-950 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 items-center'
                )}
              >
                <FileText size={28} color={twInstance.color('text-slate-400')} />
                <Text style={tw('text-sm font-bold text-slate-800 dark:text-slate-200 mt-2 text-center')}>
                  {t('mobile.no_care_report_yet', 'Chưa có báo cáo chăm sóc định kỳ')}
                </Text>
                <Text style={tw('text-xs text-slate-500 dark:text-slate-400 mt-1 text-center')}>
                  {audience === 'doctor'
                    ? t(
                        'mobile.doctor_can_generate_report_hint',
                        'Nhấn nút bên dưới để tổng hợp báo cáo và phân tích AI cho kỳ này.'
                      )
                    : t(
                        'mobile.patient_waiting_report_hint',
                        'Báo cáo tổng hợp sẽ hiển thị sau khi được khởi tạo cho kỳ theo dõi.'
                      )}
                </Text>
                {audience === 'doctor' && enrollmentId ? (
                  <TouchableOpacity
                    onPress={() => void handleRefreshReportAndAi()}
                    disabled={isUpdatingReportAndAi}
                    style={tw(
                      `mt-4 bg-purple-600 px-4 py-2.5 rounded-xl flex-row items-center ${
                        isUpdatingReportAndAi ? 'opacity-70' : ''
                      }`
                    )}
                  >
                    {isUpdatingReportAndAi ? (
                      <ActivityIndicator size="small" color="#ffffff" />
                    ) : (
                      <Sparkles size={15} color="#ffffff" />
                    )}
                    <Text style={tw('text-xs font-bold text-white ml-1.5')}>
                      {isUpdatingReportAndAi
                        ? t('mobile.updating_report_and_ai', 'Đang cập nhật báo cáo & AI...')
                        : t('mobile.update_report_and_ai', 'Cập nhật báo cáo & AI')}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : (
              <>
                {/* Overview Card */}
                <View
                  style={tw(
                    'bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/50 p-4 rounded-2xl'
                  )}
                >
                  <View style={tw('flex-row items-center justify-between mb-2')}>
                    <View style={tw('flex-row items-center flex-1 mr-2')}>
                      <ShieldCheck
                        color={twInstance.color('text-purple-600 dark:text-purple-400')}
                        size={18}
                      />
                      <Text
                        style={tw('text-sm font-bold text-purple-900 dark:text-purple-200 ml-1.5')}
                        numberOfLines={1}
                      >
                        {t('mobile.ai_overview_title', 'Tổng quan từ báo cáo')}
                      </Text>
                    </View>
                    {statusBadgeInfo ? (
                      <View style={tw(`px-2.5 py-0.5 rounded-full ${statusBadgeInfo.containerClass}`)}>
                        <Text style={tw(`text-[10px] font-bold ${statusBadgeInfo.textClass}`)}>
                          {statusBadgeInfo.label}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={tw('text-xs text-purple-900 dark:text-purple-200 leading-5')}>
                    {parsedContent?.overview ||
                      t('mobile.ai_summary_unavailable', 'Tóm tắt AI đang được cập nhật.')}
                  </Text>
                </View>

                {/* Observations & Missing Data */}
                {parsedContent && parsedContent.observations.length > 0 ? (
                  <View
                    style={tw(
                      'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4'
                    )}
                  >
                    <View style={tw('flex-row items-center mb-3')}>
                      <TrendingUp color={twInstance.color('text-blue-500')} size={18} />
                      <Text style={tw('text-sm font-bold text-slate-800 dark:text-slate-200 ml-2')}>
                        {t('mobile.ai_observations', 'Nhận xét lâm sàng')}
                      </Text>
                    </View>
                    <View style={tw('gap-2')}>
                      {parsedContent.observations.map((obs, idx) => (
                        <View key={idx} style={tw('flex-row items-start')}>
                          <CheckCircle
                            color={twInstance.color('text-emerald-500')}
                            size={15}
                            style={tw('mt-0.5 mr-2')}
                          />
                          <Text style={tw('text-xs text-slate-600 dark:text-slate-300 flex-1 leading-5')}>
                            {obs}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}

                {/* Alerts to Mention */}
                {parsedContent && parsedContent.alertsToMention.length > 0 ? (
                  <View
                    style={tw(
                      'bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-2xl p-4'
                    )}
                  >
                    <View style={tw('flex-row items-center mb-2.5')}>
                      <AlertTriangle color={twInstance.color('text-amber-500')} size={18} />
                      <Text style={tw('text-sm font-bold text-amber-900 dark:text-amber-200 ml-2')}>
                        {t('mobile.ai_alerts_to_mention', 'Cảnh báo cần lưu ý')}
                      </Text>
                    </View>
                    <View style={tw('gap-1.5')}>
                      {parsedContent.alertsToMention.map((alt, idx) => (
                        <Text key={idx} style={tw('text-xs text-amber-800 dark:text-amber-300 leading-5')}>
                          • {alt}
                        </Text>
                      ))}
                    </View>
                  </View>
                ) : null}

                {/* Questions / Next Focus */}
                {parsedContent && parsedContent.questionsForDoctor.length > 0 ? (
                  <View
                    style={tw(
                      'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4'
                    )}
                  >
                    <View style={tw('flex-row items-center mb-2.5')}>
                      <Sparkles color={twInstance.color('text-amber-500')} size={18} />
                      <Text style={tw('text-sm font-bold text-slate-800 dark:text-slate-200 ml-2')}>
                        {t('mobile.ai_questions_for_doctor', 'Điểm cần trao đổi thêm')}
                      </Text>
                    </View>
                    <View style={tw('gap-1.5')}>
                      {parsedContent.questionsForDoctor.map((q, idx) => (
                        <Text key={idx} style={tw('text-xs text-slate-600 dark:text-slate-300 leading-5')}>
                          • {q}
                        </Text>
                      ))}
                    </View>
                  </View>
                ) : null}

                {/* Doctor & Export Actions */}
                <View style={tw('gap-2.5')}>
                  <TouchableOpacity
                    onPress={() => void handleRefreshReportAndAi()}
                    disabled={isUpdatingReportAndAi}
                    style={tw(
                      `bg-purple-600 py-3 rounded-xl flex-row items-center justify-center ${
                        isUpdatingReportAndAi ? 'opacity-70' : ''
                      }`
                    )}
                  >
                    {isUpdatingReportAndAi ? (
                      <ActivityIndicator size="small" color="#ffffff" />
                    ) : (
                      <RefreshCw size={15} color="#ffffff" />
                    )}
                    <Text style={tw('text-xs font-bold text-white ml-1.5')}>
                      {isUpdatingReportAndAi
                        ? t('mobile.updating_report_and_ai', 'Đang cập nhật báo cáo & AI...')
                        : t('mobile.update_report_and_ai', 'Cập nhật báo cáo & AI')}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => void handleOpenExcelExport()}
                    disabled={isPreparingExcel}
                    style={tw(
                      `bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 py-3 rounded-xl flex-row items-center justify-center ${
                        isPreparingExcel ? 'opacity-60' : ''
                      }`
                    )}
                  >
                    {isPreparingExcel ? (
                      <ActivityIndicator size="small" color="#059669" />
                    ) : (
                      <FileSpreadsheet
                        size={15}
                        color={twInstance.color('text-emerald-600 dark:text-emerald-400')}
                      />
                    )}
                    <Text style={tw('text-xs font-bold text-emerald-700 dark:text-emerald-300 ml-1.5')}>
                      {isPreparingExcel
                        ? t('mobile.processing', 'Đang chuẩn bị dữ liệu...')
                        : t('mobile.export_excel_report', 'Xuất báo cáo Excel')}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={tw('flex-row items-start bg-slate-100 dark:bg-slate-800/60 p-3 rounded-xl')}>
                  <Info color={twInstance.color('text-slate-400')} size={16} style={tw('mt-0.5 mr-2')} />
                  <Text style={tw('text-[11px] text-slate-500 dark:text-slate-400 flex-1 leading-4')}>
                    {parsedContent?.disclaimer ||
                      t(
                        'mobile.ai_disclaimer',
                        'Tóm tắt do AI hỗ trợ mang tính tham khảo và không thay thế tư vấn chuyên môn của bác sĩ.'
                      )}
                  </Text>
                </View>
              </>
            )}
          </ScrollView>

          <View style={tw('p-4 border-t border-slate-100 dark:border-slate-800')}>
            <TouchableOpacity onPress={onClose} style={tw('bg-brand py-3.5 rounded-xl items-center')}>
              <Text style={tw('text-slate-900 font-bold text-sm')}>
                {t('mobile.close', 'Đóng')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
        <AppModalToast visible={visible && !excelModalVisible} />
      </View>
    </Modal>

    <ReportExportModal
      visible={excelModalVisible}
      onClose={() => setExcelModalVisible(false)}
      allowedFormats={['xlsx']}
      defaultTimeRange={reportType === 'thirty_day' ? '30d' : '7d'}
      reportId={getId(activeReport) || reportId || null}
      patientName={patientName}
      patientCode={resolvedPatientId ? resolvedPatientId.slice(-8).toUpperCase() : undefined}
      aiSummaryText={parsedContent?.overview}
      readings={excelReadings}
      alerts={excelAlerts}
    />
    </>
  );
};
