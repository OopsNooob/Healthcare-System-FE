import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSafeRouter as useRouter } from '@/utils/useSafeRouter';
import Toast from 'react-native-toast-message';
import {
  ArrowLeft,
  LineChart,
  Sparkles,
  Activity,
  FileSpreadsheet,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react-native';
import { tw, twInstance } from '@/tw';
import { useThemeContext } from '@/context/ThemeContext';
import { Skeleton } from '@/components/ui/Skeleton';
import { extractApiErrorMessage } from '@/utils/apiError';
import { formatHealthMetricUnit } from '@/utils/healthMetricUnit';
import {
  REPORT_METRIC_CONFIGS,
  REPORT_METRIC_CONFIG_MAP,
  buildMetricSummaries,
  evaluateMetricForReport,
  filterMetricsByDays,
  formatNormalizedMetricValue,
  isValidHealthMetricRecord,
  normalizeRawHealthMetrics,
  type MetricReportSummary,
  type ReportMetricType,
} from '@/utils/healthMetricReport';
import { ReportExportModal } from '@/components/modals';
import { mobileApi, normalizePaginatedList, type FeTypes } from '@repo/shared-hooks';

interface ParsedSummaryContent {
  overview: string;
  observations: string[];
  missingData: string[];
  alertsToMention: string[];
  questionsForDoctor: string[];
  disclaimer: string;
}

const AiSummaryAccordion = ({
  title,
  content,
  isEmpty,
}: {
  title: string;
  content: string;
  isEmpty?: boolean;
}) => {
  const [expanded, setExpanded] = useState(false);
  const { t } = useTranslation();

  if (isEmpty) {
    return (
      <View
        style={tw(
          'bg-slate-50 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-200 dark:border-slate-800 mb-3 opacity-60 flex-row justify-between items-center'
        )}
      >
        <Text style={tw('font-semibold text-slate-500 dark:text-slate-400 flex-1 mr-2')}>
          {title}
        </Text>
        <Text style={tw('text-slate-400 dark:text-slate-500 text-sm')}>
          {t('mobile.ai_no_data', 'Không có dữ liệu')}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={tw(
        'bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 mb-3 overflow-hidden'
      )}
    >
      <TouchableOpacity
        style={tw('p-4 flex-row justify-between items-center')}
        onPress={() => setExpanded(!expanded)}
      >
        <Text style={tw('font-semibold text-slate-800 dark:text-slate-200 flex-1 mr-2')}>
          {title}
        </Text>
        {expanded ? (
          <ChevronUp color={twInstance.color('text-slate-400')} size={20} />
        ) : (
          <ChevronDown color={twInstance.color('text-slate-400')} size={20} />
        )}
      </TouchableOpacity>
      {expanded && (
        <View style={tw('px-4 pb-4')}>
          <Text style={tw('text-slate-600 dark:text-slate-300 leading-5')}>{content}</Text>
        </View>
      )}
    </View>
  );
};

function getObjectId(obj: Record<string, unknown> | null | undefined): string {
  return String(obj?.id ?? obj?._id ?? '');
}

function parseSummary(
  res: FeTypes.CareReportGenerateSummaryResponse | null
): ParsedSummaryContent | null {
  const raw = res?.content as Record<string, unknown> | undefined;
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

export default function ReportsScreen() {
  const { t, i18n } = useTranslation();
  useThemeContext();
  const router = useRouter();
  const apiLanguage: 'vi' | 'en' = i18n.language?.toLowerCase().startsWith('en')
    ? 'en'
    : 'vi';

  const [timeRange, setTimeRange] = useState<'7d' | '30d' | '90d'>('7d');
  const [selectedMetricType, setSelectedMetricType] =
    useState<ReportMetricType>('blood_pressure');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isRefreshingAi, setIsRefreshingAi] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exportModalVisible, setExportModalVisible] = useState(false);

  const [patientName, setPatientName] = useState<string>('');
  const [patientCode, setPatientCode] = useState<string>('');
  const [validRawMetrics90d, setValidRawMetrics90d] = useState<Array<Record<string, unknown>>>([]);
  const [activeReport, setActiveReport] = useState<Record<string, unknown> | null>(null);
  const [liveTaskRate, setLiveTaskRate] = useState<{
    expected: number;
    completed: number;
    completionRate: number;
  } | null>(null);
  const [summaryRes, setSummaryRes] =
    useState<FeTypes.CareReportGenerateSummaryResponse | null>(null);
  const reqSeqRef = useRef(0);

  const dateLocale = t('mobile.date_locale', 'vi-VN');

  const loadReportsData = useCallback(
    async (opts?: { silent?: boolean }) => {
      const seq = ++reqSeqRef.current;
      if (!opts?.silent) {
        setLoading(true);
      }
      setLoadError(null);

      try {
        const now = new Date();
        // Always collect the last 90 days of valid metrics so switching 7d/30d/90d
        // and exporting inside ReportExportModal stay consistent without missing data.
        const startDate90d = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
        const endDate = now.toISOString();

        const [meResult, metricsResult, enrollmentsResult] = await Promise.allSettled([
          mobileApi.usersGetMe(),
          mobileApi.healthMetricsFindAll({
            query: {
              page: 1,
              limit: 100,
              startDate: startDate90d,
              endDate,
              sortBy: 'recordedAt',
              sortOrder: -1,
            },
          }),
          mobileApi.careEnrollmentList({ query: { page: 1, limit: 20 } }),
        ]);

        if (seq !== reqSeqRef.current) return;

        if (meResult.status === 'fulfilled' && meResult.value) {
          const me = meResult.value as unknown as Record<string, unknown>;
          setPatientName(String(me.fullName || ''));
          setPatientCode(getObjectId(me).slice(-8).toUpperCase());
        }

        if (metricsResult.status === 'fulfilled') {
          let pageData = normalizePaginatedList<Record<string, unknown>>(
            metricsResult.value,
            1,
            100
          );
          const collected = [...pageData.items];
          let nextPage = 2;
          while (pageData.hasNextPage && nextPage <= 5) {
            const nextRes = await mobileApi
              .healthMetricsFindAll({
                query: {
                  page: nextPage,
                  limit: 100,
                  startDate: startDate90d,
                  endDate,
                  sortBy: 'recordedAt',
                  sortOrder: -1,
                },
              })
              .catch(() => null);
            if (seq !== reqSeqRef.current) return;
            if (!nextRes) break;
            pageData = normalizePaginatedList<Record<string, unknown>>(nextRes, nextPage, 100);
            if (pageData.items.length === 0) break;
            collected.push(...pageData.items);
            nextPage += 1;
          }
          const seenMetricKeys = new Set<string>();
          const dedupedValidMetrics = collected.filter((m, idx) => {
            if (!isValidHealthMetricRecord(m)) return false;
            const key =
              getObjectId(m) ||
              `${String(m.metricType ?? m.type ?? '')}:${String(m.recordedAt ?? m.createdAt ?? idx)}`;
            if (seenMetricKeys.has(key)) return false;
            seenMetricKeys.add(key);
            return true;
          });
          setValidRawMetrics90d(dedupedValidMetrics);
        }

        if (
          metricsResult.status === 'rejected' &&
          enrollmentsResult.status === 'rejected'
        ) {
          setLoadError(extractApiErrorMessage(metricsResult.reason, 'mobile.reports_load_failed'));
        }

        if (enrollmentsResult.status === 'fulfilled') {
          const enrollments = normalizePaginatedList<FeTypes.CareEnrollmentListResponse['items'][number]>(
            enrollmentsResult.value,
            1,
            20
          ).items;
          const targetEnrollment =
            enrollments.find((e) => e.status === 'active') ?? enrollments[0] ?? null;

          if (targetEnrollment?.id) {
            const reportTypeQuery =
              timeRange === '7d'
                ? { reportType: 'weekly' as const }
                : timeRange === '30d'
                  ? { reportType: 'thirty_day' as const }
                  : {};
            const [reportsListResult, completionResult] = await Promise.allSettled([
              mobileApi.careReportList({
                params: { id: String(targetEnrollment.id) },
                query: reportTypeQuery,
              }),
              mobileApi.careTaskCompletionRate({
                params: { id: String(targetEnrollment.id) },
              }),
            ]);

            if (completionResult.status === 'fulfilled' && completionResult.value) {
              const cVal = completionResult.value;
              setLiveTaskRate({
                expected: Number(cVal.expected ?? 0),
                completed: Number(cVal.completed ?? 0),
                completionRate: Number(cVal.completionRate ?? 0),
              });
            } else {
              setLiveTaskRate(null);
            }

            const reports =
              reportsListResult.status === 'fulfilled' && Array.isArray(reportsListResult.value)
                ? reportsListResult.value
                : [];
            const firstId = reports[0] ? getObjectId(reports[0]) : '';
            if (seq !== reqSeqRef.current) return;
            if (firstId) {
              const reportDetail = await mobileApi.careReportGet({ params: { id: firstId } });
              if (seq !== reqSeqRef.current) return;
              setActiveReport(reportDetail);
              try {
                const summary = await mobileApi.careReportGenerateSummary({
                  params: { id: firstId },
                  body: { audience: 'patient', language: apiLanguage },
                });
                if (seq !== reqSeqRef.current) return;
                setSummaryRes(summary);
              } catch {
                if (seq !== reqSeqRef.current) return;
                setSummaryRes(null);
              }
            } else {
              setActiveReport(null);
              setSummaryRes(null);
            }
          } else {
            setActiveReport(null);
            setLiveTaskRate(null);
            setSummaryRes(null);
          }
        }
      } catch (err) {
        if (seq !== reqSeqRef.current) return;
        setLoadError(extractApiErrorMessage(err, 'mobile.reports_load_failed'));
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [timeRange, apiLanguage]
  );

  useEffect(() => {
    void loadReportsData();
  }, [loadReportsData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void loadReportsData({ silent: true });
  }, [loadReportsData]);

  const handleRegenerateAiSummary = async () => {
    const reportId = getObjectId(activeReport);
    if (!reportId || isRefreshingAi) return;
    setIsRefreshingAi(true);
    try {
      const summary = await mobileApi.careReportGenerateSummary({
        params: { id: reportId },
        body: { audience: 'patient', language: apiLanguage, force: true },
      });
      setSummaryRes(summary);
      Toast.show({
        type: 'success',
        text1: t('mobile.success', 'Thành công'),
        text2: t('mobile.ai_summary_updated', 'Đã cập nhật tóm tắt từ AI.'),
      });
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: t('mobile.error', 'Lỗi'),
        text2: extractApiErrorMessage(err, 'mobile.ai_summary_load_failed'),
      });
    } finally {
      setIsRefreshingAi(false);
    }
  };

  const normalizedMetrics90d = useMemo(
    () => normalizeRawHealthMetrics(validRawMetrics90d),
    [validRawMetrics90d]
  );

  const activeDays: 7 | 30 | 90 = timeRange === '7d' ? 7 : timeRange === '30d' ? 30 : 90;

  const filteredMetrics = useMemo(
    () => filterMetricsByDays(normalizedMetrics90d, activeDays),
    [normalizedMetrics90d, activeDays]
  );

  const metricSummaries = useMemo(
    () => buildMetricSummaries(filteredMetrics, (k, def) => t(k, def)),
    [filteredMetrics, t]
  );

  const summaryByType = useMemo(() => {
    const map = new Map<ReportMetricType, MetricReportSummary>();
    for (const item of metricSummaries) {
      map.set(item.metricType, item);
    }
    return map;
  }, [metricSummaries]);

  useEffect(() => {
    if (metricSummaries.length === 0) return;
    const hasCurrent = summaryByType.has(selectedMetricType);
    if (!hasCurrent) {
      setSelectedMetricType(metricSummaries[0].metricType);
    }
  }, [metricSummaries, summaryByType, selectedMetricType]);

  const orderedMetricConfigs = useMemo(() => {
    const withData = REPORT_METRIC_CONFIGS.filter((cfg) => summaryByType.has(cfg.type));
    const withoutData = REPORT_METRIC_CONFIGS.filter((cfg) => !summaryByType.has(cfg.type));
    return [...withData, ...withoutData];
  }, [summaryByType]);

  const selectedConfig = REPORT_METRIC_CONFIG_MAP[selectedMetricType];
  const selectedLabel = t(selectedConfig.labelKey, selectedConfig.fallbackLabel);
  const selectedSummary = summaryByType.get(selectedMetricType) ?? null;
  const selectedDisplayUnit =
    selectedSummary?.unit ||
    formatHealthMetricUnit(selectedConfig.defaultUnit, t, selectedMetricType);

  const selectedChartPoints = useMemo(() => {
    return filteredMetrics
      .filter((m) => m.metricType === selectedMetricType)
      .sort((a, b) => a.timestamp - b.timestamp)
      .slice(-14)
      .map((m) => {
        const dt = new Date(m.recordedAt);
        const dateLabel = Number.isNaN(dt.getTime())
          ? '—'
          : dt.toLocaleDateString(dateLocale, { day: '2-digit', month: '2-digit' });
        const evaluation = evaluateMetricForReport(m, (k, def) => t(k, def));
        return {
          metric: m,
          valueText: formatNormalizedMetricValue(m),
          dateLabel,
          evaluation,
        };
      });
  }, [filteredMetrics, selectedMetricType, dateLocale, t]);

  const singleMetricBounds = useMemo(() => {
    if (selectedChartPoints.length === 0) return { min: 0, max: 100 };
    const values = selectedChartPoints.map((p) => p.metric.primaryValue);
    return {
      min: Math.min(...values),
      max: Math.max(...values),
    };
  }, [selectedChartPoints]);

  const maxBpValue = useMemo(() => {
    if (selectedMetricType !== 'blood_pressure') return 160;
    return Math.max(160, ...selectedChartPoints.map((p) => p.metric.primaryValue));
  }, [selectedMetricType, selectedChartPoints]);

  const parsedSummary = useMemo(() => parseSummary(summaryRes), [summaryRes]);
  const activeReportId = getObjectId(activeReport) || null;
  const reportStats = (activeReport?.statistics as Record<string, unknown> | undefined) ?? null;
  const reportTaskStats = (reportStats?.tasks as Record<string, unknown> | undefined) ?? null;

  return (
    <SafeAreaView style={tw('flex-1 bg-slate-50 dark:bg-slate-950')}>
      {/* Header */}
      <View
        style={tw(
          'flex-row items-center px-6 pt-6 pb-4 border-b border-slate-200 dark:border-slate-800'
        )}
      >
        <TouchableOpacity
          onPress={() => router.back('/(patient)/health-metric')}
          style={tw('p-2 -ml-2 mr-2')}
        >
          <ArrowLeft color={twInstance.color('text-slate-900 dark:text-white')} size={24} />
        </TouchableOpacity>
        <Text style={tw('text-xl font-bold text-slate-900 dark:text-white')}>
          {t('mobile.health_reports', 'Báo cáo sức khỏe')}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={tw('p-6 pb-20')}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#10b981" />
        }
      >
        {/* Time Range Selector */}
        <View style={tw('flex-row bg-slate-200 dark:bg-slate-800 rounded-xl p-1 mb-4')}>
          {(['7d', '30d', '90d'] as const).map((range) => (
            <TouchableOpacity
              key={range}
              onPress={() => setTimeRange(range)}
              style={tw(
                `flex-1 py-2.5 px-1 items-center justify-center rounded-lg ${
                  timeRange === range ? 'bg-white dark:bg-slate-900 shadow-sm' : ''
                }`
              )}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit={true}
                minimumFontScale={0.75}
                style={tw(
                  `font-semibold text-center ${
                    timeRange === range
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`
                )}
              >
                {range === '7d'
                  ? t('mobile.range_7d_short', '7\u00A0Ngày')
                  : range === '30d'
                    ? t('mobile.range_30d_short', '30\u00A0Ngày')
                    : t('mobile.range_90d_short', '90\u00A0Ngày')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Horizontal 11-Metric Selector Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={tw('gap-2 pb-5')}
        >
          {orderedMetricConfigs.map((cfg) => {
            const active = selectedMetricType === cfg.type;
            const summaryItem = summaryByType.get(cfg.type);
            const label = t(cfg.labelKey, cfg.fallbackLabel);
            return (
              <TouchableOpacity
                key={cfg.type}
                onPress={() => setSelectedMetricType(cfg.type)}
                style={tw(
                  `px-3.5 py-2 rounded-full border flex-row items-center gap-1.5 ${
                    active
                      ? 'bg-slate-900 dark:bg-white border-slate-900 dark:border-white'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  }`
                )}
              >
                <Text
                  style={tw(
                    `text-xs font-bold ${
                      active ? 'text-white dark:text-slate-900' : 'text-slate-700 dark:text-slate-300'
                    }`
                  )}
                >
                  {label}
                </Text>
                {summaryItem ? (
                  <View
                    style={tw(
                      `px-1.5 py-0.5 rounded-full ${
                        active ? 'bg-emerald-500/20 dark:bg-emerald-100' : 'bg-slate-100 dark:bg-slate-800'
                      }`
                    )}
                  >
                    <Text
                      style={tw(
                        `text-[10px] font-bold ${
                          active
                            ? 'text-emerald-300 dark:text-emerald-700'
                            : 'text-slate-500 dark:text-slate-400'
                        }`
                      )}
                    >
                      {summaryItem.count}
                    </Text>
                  </View>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {loadError && !loading ? (
          <View
            style={tw(
              'bg-red-50 dark:bg-red-900/20 p-4 rounded-2xl border border-red-200 dark:border-red-800 mb-6'
            )}
          >
            <Text style={tw('text-xs font-semibold text-red-700 dark:text-red-300')}>
              {loadError}
            </Text>
            <TouchableOpacity
              onPress={() => void loadReportsData()}
              style={tw('mt-3 self-start bg-red-600 px-3.5 py-2 rounded-xl flex-row items-center')}
            >
              <RefreshCw size={14} color="#ffffff" />
              <Text style={tw('text-xs font-bold text-white ml-1.5')}>
                {t('mobile.retry', 'Thử lại')}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Dynamic Multi-Metric Trend Card */}
        <View
          style={tw(
            'bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm mb-6'
          )}
        >
          <View style={tw('flex-row justify-between items-center mb-4')}>
            <View style={tw('flex-row items-center gap-2 flex-1 mr-2')}>
              <Activity color={selectedConfig.accentColor} size={20} />
              <Text
                style={tw('font-bold text-slate-900 dark:text-white text-lg flex-1')}
                numberOfLines={1}
              >
                {t('mobile.metric_chart_title', {
                  metric: selectedLabel,
                  defaultValue: 'Biểu đồ {{metric}}',
                })}
              </Text>
            </View>
            <View style={tw('flex-row items-center gap-2')}>
              {selectedSummary && selectedSummary.abnormalCount > 0 ? (
                <View style={tw('bg-amber-100 dark:bg-amber-900/40 px-2.5 py-1 rounded-full')}>
                  <Text style={tw('text-[11px] font-bold text-amber-800 dark:text-amber-300')}>
                    {t('mobile.abnormal_readings_badge', {
                      count: selectedSummary.abnormalCount,
                      defaultValue: '{{count}} vượt ngưỡng',
                    })}
                  </Text>
                </View>
              ) : (
                <LineChart color={twInstance.color('text-slate-400')} size={20} />
              )}
            </View>
          </View>

          {loading ? (
            <Skeleton className="h-44 w-full rounded-2xl" />
          ) : selectedChartPoints.length === 0 || !selectedSummary ? (
            <View
              style={tw(
                'h-40 bg-slate-50 dark:bg-slate-950 rounded-xl items-center justify-center border border-slate-100 dark:border-slate-800 px-4'
              )}
            >
              <Text style={tw('text-slate-500 dark:text-slate-400 font-medium text-center text-xs')}>
                {t('mobile.no_metric_trend_data', {
                  metric: selectedLabel,
                  defaultValue: 'Chưa có bản ghi {{metric}} nào trong khoảng thời gian này.',
                })}
              </Text>
            </View>
          ) : (
            <>
              <View style={tw('flex-row flex-wrap justify-between gap-y-2 mb-4')}>
                <View style={tw('w-[48.5%] bg-slate-50 dark:bg-slate-800/70 p-2.5 rounded-xl')}>
                  <Text style={tw('text-[10px] text-slate-500 dark:text-slate-400')}>
                    {t('mobile.avg_bp_label', 'Trung bình')}
                  </Text>
                  <Text style={tw('text-sm font-bold text-slate-900 dark:text-white mt-0.5')}>
                    {selectedSummary.avgDisplay} {selectedDisplayUnit}
                  </Text>
                </View>
                <View style={tw('w-[48.5%] bg-slate-50 dark:bg-slate-800/70 p-2.5 rounded-xl')}>
                  <Text style={tw('text-[10px] text-slate-500 dark:text-slate-400')}>
                    {t('mobile.readings_count_label', 'Số lần đo')}
                  </Text>
                  <Text style={tw('text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5')}>
                    {selectedSummary.count}
                  </Text>
                </View>
                <View style={tw('w-[48.5%] bg-slate-50 dark:bg-slate-800/70 p-2.5 rounded-xl')}>
                  <Text style={tw('text-[10px] text-slate-500 dark:text-slate-400')}>
                    {t('mobile.min_max_label', 'Thấp – Cao')}
                  </Text>
                  <Text style={tw('text-sm font-bold text-slate-900 dark:text-white mt-0.5')}>
                    {selectedSummary.minMaxDisplay} {selectedDisplayUnit}
                  </Text>
                </View>
                <View style={tw('w-[48.5%] bg-slate-50 dark:bg-slate-800/70 p-2.5 rounded-xl')}>
                  <Text style={tw('text-[10px] text-slate-500 dark:text-slate-400')}>
                    {t('mobile.latest_label', 'Gần nhất')}
                  </Text>
                  <Text style={tw('text-sm font-bold text-slate-900 dark:text-white mt-0.5')}>
                    {selectedSummary.latestDisplay} {selectedDisplayUnit}
                  </Text>
                </View>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View
                  style={tw(
                    'flex-row items-end gap-3 h-40 px-3 pt-4 pb-1.5 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-100 dark:border-slate-800 min-w-full'
                  )}
                >
                  {selectedChartPoints.map((pt, idx) => {
                    const barColor =
                      pt.evaluation.severity === 'critical'
                        ? '#ef4444'
                        : pt.evaluation.severity === 'warning'
                          ? '#f59e0b'
                          : selectedConfig.accentColor;

                    if (selectedConfig.isDual && pt.metric.secondaryValue !== null) {
                      const sysHeight = Math.max(
                        16,
                        Math.round((pt.metric.primaryValue / maxBpValue) * 92)
                      );
                      const diaHeight = Math.max(
                        12,
                        Math.round((pt.metric.secondaryValue / maxBpValue) * 92)
                      );
                      return (
                        <View key={pt.metric.id || idx} style={tw('items-center w-14')}>
                          <Text
                            numberOfLines={1}
                            style={tw(
                              `text-[10px] font-bold mb-1 ${
                                pt.evaluation.severity === 'critical'
                                  ? 'text-red-600 dark:text-red-400'
                                  : pt.evaluation.severity === 'warning'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-slate-700 dark:text-slate-300'
                              }`
                            )}
                          >
                            {pt.valueText}
                          </Text>
                          <View style={tw('flex-row items-end gap-1')}>
                            <View
                              style={{
                                width: 10,
                                height: sysHeight,
                                borderRadius: 4,
                                backgroundColor: barColor,
                              }}
                            />
                            <View
                              style={{
                                width: 10,
                                height: diaHeight,
                                borderRadius: 4,
                                backgroundColor: selectedConfig.secondaryColor || '#6366f1',
                              }}
                            />
                          </View>
                          <Text style={tw('text-[9px] text-slate-400 mt-1')}>{pt.dateLabel}</Text>
                        </View>
                      );
                    }

                    const span = singleMetricBounds.max - singleMetricBounds.min;
                    const singleHeight =
                      span <= 0
                        ? 64
                        : Math.round(
                            28 + ((pt.metric.primaryValue - singleMetricBounds.min) / span) * 64
                          );

                    return (
                      <View key={pt.metric.id || idx} style={tw('items-center w-14')}>
                        <Text
                          numberOfLines={1}
                          style={tw(
                            `text-[10px] font-bold mb-1 ${
                              pt.evaluation.severity === 'critical'
                                ? 'text-red-600 dark:text-red-400'
                                : pt.evaluation.severity === 'warning'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-700 dark:text-slate-300'
                            }`
                          )}
                        >
                          {pt.valueText}
                        </Text>
                        <View
                          style={{
                            width: 14,
                            height: singleHeight,
                            borderRadius: 5,
                            backgroundColor: barColor,
                          }}
                        />
                        <Text style={tw('text-[9px] text-slate-400 mt-1')}>{pt.dateLabel}</Text>
                      </View>
                    );
                  })}
                </View>
              </ScrollView>
            </>
          )}
        </View>

        {/* Quick Overview Grid of All Logged Metrics */}
        {!loading && metricSummaries.length > 1 ? (
          <View style={tw('mb-6')}>
            <Text style={tw('text-sm font-bold text-slate-800 dark:text-slate-200 mb-3')}>
              {t('mobile.other_metrics_overview', 'Tổng quan các chỉ số đã ghi nhận')}
            </Text>
            <View style={tw('flex-row flex-wrap justify-between gap-y-3')}>
              {metricSummaries.map((item) => {
                const isSelected = item.metricType === selectedMetricType;
                return (
                  <TouchableOpacity
                    key={item.metricType}
                    onPress={() => setSelectedMetricType(item.metricType)}
                    style={tw(
                      `w-[48.5%] p-3.5 rounded-2xl border ${
                        isSelected
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-500'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                      }`
                    )}
                  >
                    <View style={tw('flex-row items-center justify-between mb-1')}>
                      <Text
                        numberOfLines={1}
                        style={tw('text-xs font-bold text-slate-700 dark:text-slate-300 flex-1 mr-1')}
                      >
                        {item.label}
                      </Text>
                      {item.abnormalCount > 0 ? (
                        <View style={tw('w-2 h-2 rounded-full bg-amber-500')} />
                      ) : null}
                    </View>
                    <Text
                      numberOfLines={1}
                      style={tw('text-base font-bold text-slate-900 dark:text-white')}
                    >
                      {item.latestDisplay}{' '}
                      <Text style={tw('text-xs font-medium text-slate-500 dark:text-slate-400')}>
                        {item.unit}
                      </Text>
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={tw('text-[11px] text-slate-500 dark:text-slate-400 mt-1')}
                    >
                      {t('mobile.metric_overview_subline', {
                        avg: item.avgDisplay,
                        count: item.count,
                        defaultValue: 'TB {{avg}} · {{count}} lần',
                      })}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Care Report Task Adherence (shows live today progress on Day 1 before midnight cutoff) */}
        {(() => {
          const reportExpected = Number(reportTaskStats?.expected ?? 0);
          const reportCompleted = Number(reportTaskStats?.completed ?? 0);
          const rawReportRate =
            typeof reportTaskStats?.adherence === 'number'
              ? reportTaskStats.adherence
              : typeof reportTaskStats?.completionRate === 'number'
                ? reportTaskStats.completionRate
                : null;
          const useLiveDay1 =
            reportExpected === 0 && Boolean(liveTaskRate && liveTaskRate.expected > 0);
          const displayExpected = useLiveDay1
            ? (liveTaskRate?.expected ?? 0)
            : reportExpected;
          const displayCompleted = useLiveDay1
            ? (liveTaskRate?.completed ?? 0)
            : reportCompleted;
          const rawDisplayRate = useLiveDay1
            ? (liveTaskRate?.completionRate ?? null)
            : rawReportRate;
          if (!reportTaskStats && !(liveTaskRate && liveTaskRate.expected > 0)) {
            return null;
          }
          const pctText =
            typeof rawDisplayRate === 'number' && (displayExpected > 0 || rawDisplayRate > 0)
              ? `${Math.round(rawDisplayRate * (rawDisplayRate <= 1 ? 100 : 1))}%`
              : displayExpected > 0
                ? `${Math.round((displayCompleted / displayExpected) * 100)}%`
                : '—';

          return (
            <View
              style={tw(
                'bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 mb-6'
              )}
            >
              <View style={tw('flex-row justify-between items-center')}>
                <View style={tw('flex-1 mr-3')}>
                  <Text style={tw('text-xs text-slate-500 dark:text-slate-400')}>
                    {t('mobile.care_report_adherence', 'Mức độ hoàn thành nhiệm vụ theo dõi')}
                  </Text>
                  <Text style={tw('text-base font-bold text-slate-900 dark:text-white mt-0.5')}>
                    {String(displayCompleted)} / {String(displayExpected)}{' '}
                    {t('mobile.tasks_unit', 'nhiệm vụ')}
                  </Text>
                </View>
                <View style={tw('bg-emerald-100 dark:bg-emerald-900/40 px-3 py-1.5 rounded-full')}>
                  <Text style={tw('text-xs font-bold text-emerald-700 dark:text-emerald-300')}>
                    {pctText}
                  </Text>
                </View>
              </View>
              {useLiveDay1 ? (
                <Text style={tw('text-[11px] text-slate-500 dark:text-slate-400 mt-2 leading-4')}>
                  {t(
                    'mobile.care_report_day1_live_note',
                    'Đang hiển thị tiến độ nhiệm vụ hôm nay (báo cáo định kỳ tổng hợp các ngày đã chốt trước 00:00).'
                  )}
                </Text>
              ) : null}
            </View>
          );
        })()}

        {/* AI Summary Section */}
        <View
          style={tw(
            'bg-indigo-50 dark:bg-indigo-900/20 p-5 rounded-3xl border border-indigo-100 dark:border-indigo-800/50 shadow-sm'
          )}
        >
          <View style={tw('flex-row items-center justify-between mb-3')}>
            <View style={tw('flex-row items-center gap-2 flex-1 mr-2')}>
              <Sparkles
                color={twInstance.color('text-indigo-600 dark:text-indigo-400')}
                size={20}
              />
              <Text style={tw('font-bold text-indigo-900 dark:text-indigo-100 text-lg')} numberOfLines={1}>
                {t('mobile.ai_health_summary', 'Tóm tắt sức khỏe AI')}
              </Text>
            </View>
            {activeReportId ? (
              <TouchableOpacity
                onPress={() => void handleRegenerateAiSummary()}
                disabled={isRefreshingAi}
                style={tw(
                  'bg-indigo-100 dark:bg-indigo-800/60 px-3 py-1.5 rounded-full flex-row items-center'
                )}
              >
                {isRefreshingAi ? (
                  <ActivityIndicator size="small" color={twInstance.color('text-indigo-600')} />
                ) : (
                  <RefreshCw
                    size={13}
                    color={twInstance.color('text-indigo-700 dark:text-indigo-300')}
                  />
                )}
                <Text style={tw('text-xs font-bold text-indigo-700 dark:text-indigo-200 ml-1')}>
                  {t('mobile.refresh', 'Làm mới')}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {summaryRes?.status ? (
            <View style={tw('self-start mb-3')}>
              <View
                style={tw(
                  `px-2.5 py-0.5 rounded-full ${
                    summaryRes.status === 'generated'
                      ? 'bg-emerald-100 dark:bg-emerald-900/50'
                      : summaryRes.status === 'fallback'
                        ? 'bg-amber-100 dark:bg-amber-900/50'
                        : 'bg-red-100 dark:bg-red-900/50'
                  }`
                )}
              >
                <Text
                  style={tw(
                    `text-[11px] font-bold ${
                      summaryRes.status === 'generated'
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : summaryRes.status === 'fallback'
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-red-700 dark:text-red-300'
                    }`
                  )}
                >
                  {summaryRes.status === 'generated'
                    ? t('mobile.ai_summary_status_generated', 'Đã tạo bởi AI')
                    : summaryRes.status === 'fallback'
                      ? t('mobile.ai_summary_status_fallback', 'Tổng hợp từ dữ liệu')
                      : t('mobile.ai_summary_status_failed', 'Tạm gián đoạn')}
                </Text>
              </View>
            </View>
          ) : null}

          {!loading &&
          Number(reportTaskStats?.expected ?? 0) === 0 &&
          Object.keys((reportStats?.metrics as Record<string, unknown> | undefined) ?? {}).length === 0 &&
          ((liveTaskRate && liveTaskRate.expected > 0) || filteredMetrics.length > 0) ? (
            <View
              style={tw(
                'bg-white/75 dark:bg-slate-900/60 p-3 rounded-xl border border-indigo-200/70 dark:border-indigo-800/50 mb-4'
              )}
            >
              <Text style={tw('text-xs text-indigo-800 dark:text-indigo-200 leading-4')}>
                {t(
                  'mobile.ai_summary_day1_cutoff_note',
                  'Lưu ý: Báo cáo chăm sóc định kỳ tổng hợp các ngày đã chốt trước 00:00. Các chỉ số và nhiệm vụ bạn vừa ghi nhận hôm nay sẽ tự động xuất hiện trong bản tóm tắt AI của kỳ tiếp theo.'
                )}
              </Text>
            </View>
          ) : null}

          {loading ? (
            <View style={tw('gap-3 py-2')}>
              <Skeleton className="h-20 w-full rounded-2xl" />
              <Skeleton className="h-12 w-full rounded-xl" />
              <Skeleton className="h-12 w-full rounded-xl" />
            </View>
          ) : parsedSummary ? (
            <View>
              <Text style={tw('text-slate-700 dark:text-slate-300 leading-6 mb-5')}>
                {parsedSummary.overview}
              </Text>

              <AiSummaryAccordion
                title={t('mobile.ai_observations', 'Nhận xét nổi bật')}
                content={parsedSummary.observations.map((item) => `• ${item}`).join('\n')}
                isEmpty={parsedSummary.observations.length === 0}
              />
              <AiSummaryAccordion
                title={t('mobile.ai_missing_data', 'Dữ liệu còn thiếu')}
                content={parsedSummary.missingData.map((item) => `• ${item}`).join('\n')}
                isEmpty={parsedSummary.missingData.length === 0}
              />
              <AiSummaryAccordion
                title={t('mobile.ai_alerts_to_mention', 'Cảnh báo cần lưu ý')}
                content={parsedSummary.alertsToMention.map((item) => `• ${item}`).join('\n')}
                isEmpty={parsedSummary.alertsToMention.length === 0}
              />
              <AiSummaryAccordion
                title={t('mobile.ai_questions_for_doctor', 'Câu hỏi gợi ý cho bác sĩ')}
                content={parsedSummary.questionsForDoctor.map((item) => `• ${item}`).join('\n')}
                isEmpty={parsedSummary.questionsForDoctor.length === 0}
              />

              <View
                style={tw(
                  'bg-amber-50 dark:bg-amber-900/20 p-4 rounded-xl border border-amber-200 dark:border-amber-800/50 flex-row mt-2 mb-5'
                )}
              >
                <AlertTriangle
                  color={twInstance.color('text-amber-500')}
                  size={20}
                  style={tw('mr-3 mt-0.5')}
                />
                <Text style={tw('text-amber-800 dark:text-amber-200 text-sm flex-1 leading-5')}>
                  {parsedSummary.disclaimer ||
                    t(
                      'mobile.ai_disclaimer',
                      'Phân tích do AI hỗ trợ mang tính tham khảo và không thay thế tư vấn y tế chuyên môn.'
                    )}
                </Text>
              </View>
            </View>
          ) : (
            <View
              style={tw(
                'bg-white/80 dark:bg-slate-900/70 p-4 rounded-2xl border border-indigo-100 dark:border-indigo-800/40 mb-5'
              )}
            >
              <Text style={tw('text-sm text-slate-600 dark:text-slate-300 leading-5')}>
                {t(
                  'mobile.no_care_summary_available',
                  'Chưa có báo cáo chăm sóc định kỳ cho khoảng thời gian này. Bạn vẫn có thể xuất dữ liệu chỉ số sức khỏe thực tế của mình bên dưới.'
                )}
              </Text>
            </View>
          )}

          <TouchableOpacity
            onPress={() => setExportModalVisible(true)}
            style={tw(
              'flex-row items-center justify-center gap-2 bg-emerald-100 dark:bg-emerald-900/40 px-4 py-3.5 rounded-xl active:opacity-80'
            )}
          >
            <FileSpreadsheet
              color={twInstance.color('text-emerald-600 dark:text-emerald-400')}
              size={18}
            />
            <Text style={tw('text-emerald-700 dark:text-emerald-300 font-bold')}>
              {t('mobile.export_excel_report', 'Xuất báo cáo Excel')}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <ReportExportModal
        visible={exportModalVisible}
        onClose={() => setExportModalVisible(false)}
        defaultTimeRange={timeRange}
        activeMetricType={selectedMetricType}
        defaultMetricScope="all"
        allowedFormats={['xlsx']}
        reportId={activeReportId}
        patientName={patientName}
        patientCode={patientCode}
        aiSummaryText={parsedSummary?.overview}
        rawMetrics={validRawMetrics90d}
      />
    </SafeAreaView>
  );
}
