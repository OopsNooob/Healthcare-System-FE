import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, Modal, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  X,
  FileSpreadsheet,
  Download,
  CheckCircle,
  Sparkles,
  LineChart,
  ShieldCheck,
  Share2,
  CheckCircle2,
  Eye,
} from 'lucide-react-native';
import Toast from 'react-native-toast-message';
import { tw, twInstance } from '@/tw';
import { AppModalToast } from '@/components/ui/AppToast';
import { extractApiErrorMessage } from '@/utils/apiError';
import {
  REPORT_METRIC_CONFIG_MAP,
  buildExcelExportPayload,
  type ReportMetricType,
} from '@/utils/healthMetricReport';
import {
  generateHealthReport,
  saveReportToDevice,
  shareReportFile,
  type GeneratedReport,
} from '@/services/nativeMedia';
import type {
  DynamicHealthReportExportOptions,
  ExcelHealthMetricSummaryRow,
  ExcelHealthReadingRow,
  ExcelHealthAlertRow,
} from '@/services/excelReportGenerator';

interface ReportExportModalProps {
  visible: boolean;
  onClose: () => void;
  onExportReport?: (options: {
    timeRange: string;
    format: 'xlsx' | 'csv' | 'pdf';
    includeAiSummary: boolean;
    includeCharts: boolean;
    includeAlerts: boolean;
  }) => void;
  defaultTimeRange?: '7d' | '30d' | '90d';
  activeMetricType?: ReportMetricType;
  defaultMetricScope?: 'all' | ReportMetricType;
  reportId?: string | null;
  patientName?: string;
  patientCode?: string;
  aiSummaryText?: string;
  rawMetrics?: Array<Record<string, unknown>>;
  realCareAlerts?: Array<Record<string, unknown>>;
  readings?: ExcelHealthReadingRow[];
  alerts?: ExcelHealthAlertRow[];
  allowedFormats?: Array<'xlsx' | 'pdf' | 'csv'>;
}

export const ReportExportModal: React.FC<ReportExportModalProps> = ({
  visible,
  onClose,
  onExportReport,
  defaultTimeRange = '7d',
  activeMetricType,
  defaultMetricScope = 'all',
  patientName,
  patientCode,
  aiSummaryText,
  rawMetrics,
  realCareAlerts,
  readings = [],
  alerts = [],
}) => {
  const { t } = useTranslation();
  const dateLocale = t('mobile.date_locale', 'vi-VN');

  const [timeRange, setTimeRange] = useState<'7d' | '30d' | '90d'>(defaultTimeRange);
  const [metricScope, setMetricScope] = useState<'all' | ReportMetricType>(defaultMetricScope);
  const [includeAiSummary, setIncludeAiSummary] = useState(true);
  const [includeCharts, setIncludeCharts] = useState(true);
  const [includeAlerts, setIncludeAlerts] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [exportedResult, setExportedResult] = useState<GeneratedReport | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    if (visible) {
      setTimeRange(defaultTimeRange);
      setMetricScope(defaultMetricScope);
    }
  }, [visible, defaultTimeRange, defaultMetricScope]);

  const ranges: Array<{ id: '7d' | '30d' | '90d'; label: string }> = [
    { id: '7d', label: t('mobile.days_7', '7 ngày') },
    { id: '30d', label: t('mobile.days_30', '30 ngày') },
    { id: '90d', label: t('mobile.days_90', '90 ngày') },
  ];

  const periodLabel =
    timeRange === '7d'
      ? t('mobile.days_7', '7 ngày')
      : timeRange === '30d'
        ? t('mobile.days_30', '30 ngày')
        : t('mobile.days_90', '90 ngày');

  const activeMetricConfig = activeMetricType ? REPORT_METRIC_CONFIG_MAP[activeMetricType] : null;
  const activeMetricLabel = activeMetricConfig
    ? t(activeMetricConfig.labelKey, activeMetricConfig.fallbackLabel)
    : '';

  const metricScopeLabel =
    metricScope === 'all'
      ? t('mobile.export_scope_all_metrics', 'Tất cả chỉ số')
      : (() => {
          const cfg = REPORT_METRIC_CONFIG_MAP[metricScope];
          return cfg ? t(cfg.labelKey, cfg.fallbackLabel) : t('mobile.export_scope_all_metrics', 'Tất cả chỉ số');
        })();

  const daysNum: 7 | 30 | 90 = timeRange === '7d' ? 7 : timeRange === '30d' ? 30 : 90;

  const computedPayload = useMemo<{
    metricSummaries: ExcelHealthMetricSummaryRow[];
    readings: ExcelHealthReadingRow[];
    alerts: ExcelHealthAlertRow[];
  }>(() => {
    if (rawMetrics !== undefined) {
      return buildExcelExportPayload({
        rawMetrics,
        days: daysNum,
        metricScope,
        realCareAlerts,
        dateLocale,
        t: (key, fallback) => t(key, fallback),
      });
    }
    return {
      metricSummaries: [],
      readings,
      alerts,
    };
  }, [rawMetrics, daysNum, metricScope, realCareAlerts, dateLocale, t, readings, alerts]);

  const effectiveSummaries = computedPayload.metricSummaries;
  const effectiveReadings = computedPayload.readings;
  const effectiveAlerts = computedPayload.alerts;
  const previewReadings = effectiveReadings.slice(0, 50);

  const handleExport = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const exportOptions: DynamicHealthReportExportOptions = {
        timeRange,
        format: 'xlsx',
        includeAiSummary,
        includeCharts,
        includeAlerts,
        patientName,
        patientCode,
        periodText: periodLabel,
        metricScopeLabel,
        aiSummaryText,
        metricSummaries: effectiveSummaries,
        readings: effectiveReadings,
        alerts: effectiveAlerts,
      };
      const result = await generateHealthReport(exportOptions);
      if (result) {
        setExportedResult(result);
        Toast.show({
          type: 'success',
          text1: t('mobile.report_exported', 'Xuất báo cáo thành công'),
          text2: result.name,
        });
      }

      if (onExportReport) {
        onExportReport({
          timeRange,
          format: 'xlsx',
          includeAiSummary,
          includeCharts,
          includeAlerts,
        });
      }
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: t('mobile.error', 'Lỗi'),
        text2: extractApiErrorMessage(err, 'mobile.export_error_desc'),
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleSaveToDevice = async () => {
    if (!exportedResult || isSaving) return;
    setIsSaving(true);
    try {
      await saveReportToDevice(exportedResult.uri, exportedResult.name, exportedResult.mimeType);
    } finally {
      setIsSaving(false);
    }
  };

  const handleShare = async () => {
    if (!exportedResult || isSharing) return;
    setIsSharing(true);
    try {
      await shareReportFile(exportedResult.uri, exportedResult.name, exportedResult.mimeType);
    } finally {
      setIsSharing(false);
    }
  };

  const handleClose = () => {
    setShowPreview(false);
    setExportedResult(null);
    onClose();
  };

  const displayName = patientName || t('mobile.patient_label', 'Bệnh nhân');

  return (
    <Modal visible={visible} transparent={true} animationType="slide" onRequestClose={handleClose}>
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
            <View style={tw('flex-row items-center flex-1 pr-2')}>
              <View
                style={tw(
                  'w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-900/40 items-center justify-center mr-3'
                )}
              >
                <FileSpreadsheet
                  color={twInstance.color('text-emerald-600 dark:text-emerald-400')}
                  size={22}
                />
              </View>
              <View style={tw('flex-1')}>
                <Text style={tw('text-lg font-bold text-slate-900 dark:text-white')} numberOfLines={1}>
                  {showPreview
                    ? t('mobile.spreadsheet_preview_title', 'Xem trước dữ liệu báo cáo')
                    : t('mobile.export_excel_title', 'Xuất báo cáo Excel')}
                </Text>
                <Text style={tw('text-xs text-slate-500 dark:text-slate-400 leading-4 mt-0.5')}>
                  {showPreview
                    ? t('mobile.spreadsheet_preview_subtitle', 'Dữ liệu thực tế từ hồ sơ sức khỏe của bạn')
                    : t('mobile.export_excel_desc', 'Chọn khoảng thời gian, phạm vi chỉ số và nội dung đi kèm')}
                </Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={handleClose}
              style={tw('p-2 rounded-full bg-slate-100 dark:bg-slate-800')}
            >
              <X color={twInstance.color('text-slate-600 dark:text-slate-300')} size={20} />
            </TouchableOpacity>
          </View>

          {exportedResult ? (
            showPreview ? (
              <View style={tw('p-5 max-h-[75%]')}>
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={tw('gap-4 pb-4')}>
                  <View
                    style={tw(
                      'p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800'
                    )}
                  >
                    <View style={tw('flex-row justify-between mb-1')}>
                      <Text style={tw('text-xs text-slate-500 dark:text-slate-400')}>
                        {t('mobile.patient_label_colon', 'Bệnh nhân:')}
                      </Text>
                      <Text style={tw('text-xs font-bold text-slate-800 dark:text-slate-200')}>
                        {displayName}
                        {patientCode ? ` (${patientCode})` : ''}
                      </Text>
                    </View>
                    <View style={tw('flex-row justify-between mb-1')}>
                      <Text style={tw('text-xs text-slate-500 dark:text-slate-400')}>
                        {t('mobile.period_label_colon', 'Khoảng thời gian:')}
                      </Text>
                      <Text style={tw('text-xs font-bold text-emerald-600 dark:text-emerald-400')}>
                        {periodLabel} · {metricScopeLabel}
                      </Text>
                    </View>
                    <View style={tw('flex-row justify-between')}>
                      <Text style={tw('text-xs text-slate-500 dark:text-slate-400')}>
                        {t('mobile.filename_label_colon', 'Tên tệp:')}
                      </Text>
                      <Text style={tw('text-xs font-mono text-slate-700 dark:text-slate-300 flex-1 text-right ml-2')} numberOfLines={1}>
                        {exportedResult.name}
                      </Text>
                    </View>
                  </View>

                  {includeAiSummary && (
                    <View
                      style={tw(
                        'p-3.5 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/40'
                      )}
                    >
                      <View style={tw('flex-row items-center gap-1.5 mb-1.5')}>
                        <Sparkles color="#10b981" size={15} />
                        <Text style={tw('text-xs font-bold text-emerald-800 dark:text-emerald-300')}>
                          {t('mobile.ai_clinical_summary', 'Tóm tắt tổng quan AI')}
                        </Text>
                      </View>
                      <Text style={tw('text-xs text-slate-700 dark:text-slate-300 leading-5')}>
                        {aiSummaryText?.trim() ||
                          t('mobile.excel_no_ai_summary', 'Chưa có tóm tắt AI cho khoảng thời gian này.')}
                      </Text>
                    </View>
                  )}

                  {includeCharts && effectiveSummaries.length > 0 ? (
                    <View>
                      <Text
                        style={tw(
                          'text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2'
                        )}
                      >
                        {t('mobile.excel_summary_section_title', 'Tóm tắt thống kê chỉ số')}
                      </Text>
                      <View style={tw('gap-2')}>
                        {effectiveSummaries.map((item) => (
                          <View
                            key={item.metricLabel}
                            style={tw(
                              'p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex-row items-center justify-between'
                            )}
                          >
                            <View style={tw('flex-1 mr-2')}>
                              <Text style={tw('text-xs font-bold text-slate-900 dark:text-white')}>
                                {item.metricLabel} ({item.count})
                              </Text>
                              <Text style={tw('text-[11px] text-slate-500 dark:text-slate-400 mt-0.5')}>
                                {t('mobile.min_max_label', 'Thấp – Cao')}: {item.minMax} {item.unit}
                              </Text>
                            </View>
                            <View style={tw('items-end')}>
                              <Text style={tw('text-xs font-bold text-emerald-600 dark:text-emerald-400')}>
                                {t('mobile.avg_bp_label', 'Trung bình')}: {item.average} {item.unit}
                              </Text>
                              <Text style={tw('text-[11px] text-slate-500 dark:text-slate-400 mt-0.5')}>
                                {t('mobile.latest_label', 'Gần nhất')}: {item.latest} {item.unit}
                              </Text>
                            </View>
                          </View>
                        ))}
                      </View>
                    </View>
                  ) : null}

                  <View>
                    <Text
                      style={tw(
                        'text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2'
                      )}
                    >
                      {t('mobile.detailed_vital_telemetry', 'Dữ liệu chỉ số sinh hiệu')}
                    </Text>
                    {previewReadings.length === 0 ? (
                      <View
                        style={tw(
                          'p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 items-center'
                        )}
                      >
                        <Text style={tw('text-xs text-slate-500 dark:text-slate-400 text-center')}>
                          {t(
                            'mobile.excel_no_readings',
                            'Chưa có dữ liệu chỉ số sinh hiệu trong khoảng thời gian đã chọn.'
                          )}
                        </Text>
                      </View>
                    ) : (
                      <>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                          <View
                            style={tw(
                              'rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden'
                            )}
                          >
                            <View
                              style={tw(
                                'flex-row bg-slate-100 dark:bg-slate-800 p-2.5 border-b border-slate-200 dark:border-slate-700'
                              )}
                            >
                              <Text style={tw('w-32 text-[11px] font-bold text-slate-700 dark:text-slate-300')}>
                                {t('mobile.table_col_time', 'Thời gian')}
                              </Text>
                              <Text style={tw('w-28 text-[11px] font-bold text-slate-700 dark:text-slate-300')}>
                                {t('mobile.excel_col_metric_type', 'Loại chỉ số')}
                              </Text>
                              <Text style={tw('w-28 text-[11px] font-bold text-slate-700 dark:text-slate-300')}>
                                {t('mobile.excel_col_value', 'Giá trị')}
                              </Text>
                              <Text style={tw('w-28 text-[11px] font-bold text-slate-700 dark:text-slate-300')}>
                                {t('mobile.table_col_assessment', 'Đánh giá')}
                              </Text>
                            </View>
                            {previewReadings.map((row, idx) => (
                              <View
                                key={`${row.time}-${row.metricLabel}-${idx}`}
                                style={tw(
                                  `flex-row p-2.5 border-b border-slate-100 dark:border-slate-800/60 ${
                                    idx % 2 === 0
                                      ? 'bg-white dark:bg-slate-900'
                                      : 'bg-slate-50/50 dark:bg-slate-950'
                                  }`
                                )}
                              >
                                <Text style={tw('w-32 text-[11px] text-slate-600 dark:text-slate-400 pr-2')}>
                                  {row.time}
                                </Text>
                                <Text style={tw('w-28 text-[11px] font-semibold text-slate-800 dark:text-slate-200 pr-2')}>
                                  {row.metricLabel}
                                </Text>
                                <Text style={tw('w-28 text-[11px] font-bold text-slate-900 dark:text-white pr-2')}>
                                  {row.valueDisplay} {row.unit}
                                </Text>
                                <Text
                                  style={tw(
                                    `w-28 text-[11px] font-bold ${
                                      row.isCritical
                                        ? 'text-red-600 dark:text-red-400'
                                        : row.isWarning
                                          ? 'text-amber-600 dark:text-amber-400'
                                          : 'text-emerald-600 dark:text-emerald-400'
                                    }`
                                  )}
                                >
                                  {row.assessment}
                                </Text>
                              </View>
                            ))}
                          </View>
                        </ScrollView>
                        {effectiveReadings.length > previewReadings.length ? (
                          <Text style={tw('text-[11px] text-slate-500 dark:text-slate-400 mt-1.5')}>
                            {t('mobile.preview_showing_first_n', {
                              shown: previewReadings.length,
                              total: effectiveReadings.length,
                              defaultValue:
                                'Đang xem trước {{shown}}/{{total}} bản ghi. File Excel chứa đầy đủ dữ liệu.',
                            })}
                          </Text>
                        ) : null}
                      </>
                    )}
                  </View>

                  <View style={tw('flex-row gap-3 pt-2')}>
                    <TouchableOpacity
                      onPress={() => setShowPreview(false)}
                      style={tw(
                        'flex-1 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 items-center justify-center'
                      )}
                    >
                      <Text style={tw('text-slate-700 dark:text-slate-300 font-bold text-sm')}>
                        {t('mobile.back', 'Quay lại')}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => void handleShare()}
                      disabled={isSharing}
                      style={tw(
                        'flex-1 py-3 rounded-xl bg-emerald-600 items-center flex-row justify-center active:opacity-80'
                      )}
                    >
                      <Share2 color="#ffffff" size={16} style={tw('mr-1.5')} />
                      <Text style={tw('text-white font-bold text-sm')}>
                        {t('mobile.share_report', 'Chia sẻ')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </ScrollView>
              </View>
            ) : (
              <View style={tw('p-6 items-center gap-4')}>
                <View
                  style={tw(
                    'w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-950/50 items-center justify-center border-4 border-emerald-50 dark:border-emerald-900/40'
                  )}
                >
                  <CheckCircle2 color="#10b981" size={32} />
                </View>

                <View style={tw('items-center')}>
                  <Text style={tw('text-lg font-bold text-slate-900 dark:text-white text-center')}>
                    {t('mobile.export_excel_success_title', 'Báo cáo đã sẵn sàng')}
                  </Text>
                  <Text style={tw('text-xs text-slate-500 dark:text-slate-400 text-center mt-1 px-4')}>
                    {t('mobile.export_excel_success_desc', 'Bạn có thể tải về máy hoặc chia sẻ cho bác sĩ.')}
                  </Text>
                </View>

                <View
                  style={tw(
                    'w-full p-4 rounded-2xl bg-emerald-50/50 dark:bg-slate-950 border border-emerald-200 dark:border-emerald-900/50 flex-row items-center gap-3 my-2'
                  )}
                >
                  <View
                    style={tw(
                      'w-12 h-12 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 items-center justify-center'
                    )}
                  >
                    <FileSpreadsheet
                      color={twInstance.color('text-emerald-600 dark:text-emerald-400')}
                      size={24}
                    />
                  </View>
                  <View style={tw('flex-1')}>
                    <Text
                      style={tw('text-xs font-bold text-slate-900 dark:text-white mb-0.5')}
                      numberOfLines={1}
                    >
                      {exportedResult.name}
                    </Text>
                    <Text style={tw('text-[11px] text-slate-500 dark:text-slate-400')}>
                      {exportedResult.size} • {t('mobile.excel_saved_desc', 'Sẵn sàng lưu hoặc gửi')}
                    </Text>
                  </View>
                </View>

                <View style={tw('w-full gap-2.5 pt-2')}>
                  <TouchableOpacity
                    onPress={() => setShowPreview(true)}
                    style={tw(
                      'w-full py-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-500 items-center flex-row justify-center active:opacity-80'
                    )}
                  >
                    <Eye
                      color={twInstance.color('text-emerald-600 dark:text-emerald-400')}
                      size={16}
                      style={tw('mr-1.5')}
                    />
                    <Text style={tw('text-emerald-700 dark:text-emerald-300 font-bold text-sm')}>
                      {t('mobile.preview_spreadsheet_data', 'Xem trước dữ liệu')}
                    </Text>
                  </TouchableOpacity>

                  <View style={tw('flex-row gap-3')}>
                    <TouchableOpacity
                      onPress={() => void handleSaveToDevice()}
                      disabled={isSaving}
                      style={tw(
                        'flex-1 py-3.5 rounded-xl bg-emerald-600 items-center flex-row justify-center active:opacity-80'
                      )}
                    >
                      {isSaving ? (
                        <ActivityIndicator color="#ffffff" size="small" />
                      ) : (
                        <>
                          <Download color="#ffffff" size={16} style={tw('mr-1.5')} />
                          <Text style={tw('text-white font-bold text-sm')}>
                            {t('mobile.save_to_device', 'Lưu về máy')}
                          </Text>
                        </>
                      )}
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => void handleShare()}
                      disabled={isSharing}
                      style={tw(
                        'flex-1 py-3.5 rounded-xl border border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 items-center flex-row justify-center active:opacity-80'
                      )}
                    >
                      {isSharing ? (
                        <ActivityIndicator color="#059669" size="small" />
                      ) : (
                        <>
                          <Share2
                            color={twInstance.color('text-emerald-600 dark:text-emerald-400')}
                            size={16}
                            style={tw('mr-1.5')}
                          />
                          <Text style={tw('text-emerald-700 dark:text-emerald-300 font-bold text-sm')}>
                            {t('mobile.share_report', 'Chia sẻ')}
                          </Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>

                  <TouchableOpacity
                    onPress={handleClose}
                    style={tw(
                      'w-full bg-slate-100 dark:bg-slate-800 py-3 rounded-xl items-center justify-center'
                    )}
                  >
                    <Text style={tw('text-slate-700 dark:text-slate-300 font-bold text-sm')}>
                      {t('mobile.done', 'Hoàn tất')}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )
          ) : (
            <>
              <ScrollView contentContainerStyle={tw('p-5 gap-4')} showsVerticalScrollIndicator={false}>
                {/* Time Period */}
                <View>
                  <Text
                    style={tw(
                      'text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2'
                    )}
                  >
                    {t('mobile.time_period', 'Khoảng thời gian')}
                  </Text>
                  <View style={tw('flex-row gap-2')}>
                    {ranges.map((r) => (
                      <TouchableOpacity
                        key={r.id}
                        onPress={() => setTimeRange(r.id)}
                        style={tw(
                          `flex-1 py-3 px-1 rounded-xl border items-center justify-center ${
                            timeRange === r.id
                              ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                          }`
                        )}
                      >
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit={true}
                          minimumFontScale={0.75}
                          style={tw(
                            `text-xs font-bold text-center ${
                              timeRange === r.id
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-600 dark:text-slate-400'
                            }`
                          )}
                        >
                          {r.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                {/* Metric Scope Selector (when viewing a specific metric on reports screen) */}
                {activeMetricType && activeMetricLabel ? (
                  <View>
                    <Text
                      style={tw(
                        'text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2'
                      )}
                    >
                      {t('mobile.export_metric_scope', 'Phạm vi chỉ số')}
                    </Text>
                    <View style={tw('flex-row gap-2')}>
                      <TouchableOpacity
                        onPress={() => setMetricScope('all')}
                        style={tw(
                          `flex-1 py-2.5 px-2 rounded-xl border items-center justify-center ${
                            metricScope === 'all'
                              ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                          }`
                        )}
                      >
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit={true}
                          minimumFontScale={0.8}
                          style={tw(
                            `text-xs font-bold text-center ${
                              metricScope === 'all'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-600 dark:text-slate-400'
                            }`
                          )}
                        >
                          {t('mobile.export_scope_all_metrics', 'Tất cả chỉ số')}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => setMetricScope(activeMetricType)}
                        style={tw(
                          `flex-1 py-2.5 px-2 rounded-xl border items-center justify-center ${
                            metricScope === activeMetricType
                              ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950'
                          }`
                        )}
                      >
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit={true}
                          minimumFontScale={0.8}
                          style={tw(
                            `text-xs font-bold text-center ${
                              metricScope === activeMetricType
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-600 dark:text-slate-400'
                            }`
                          )}
                        >
                          {t('mobile.export_scope_current_metric', {
                            metric: activeMetricLabel,
                            defaultValue: 'Chỉ {{metric}}',
                          })}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : null}

                {/* Selected Data Summary */}
                <View
                  style={tw(
                    'p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50'
                  )}
                >
                  <Text style={tw('text-xs text-emerald-800 dark:text-emerald-300 font-medium')}>
                    {effectiveReadings.length > 0
                      ? t('mobile.export_selected_summary', {
                          count: effectiveReadings.length,
                          metrics: Math.max(1, effectiveSummaries.length),
                          defaultValue: 'Sẽ xuất {{count}} lượt đo thuộc {{metrics}} loại chỉ số (.xlsx)',
                        })
                      : t(
                          'mobile.excel_no_readings',
                          'Chưa có dữ liệu chỉ số sinh hiệu trong khoảng thời gian đã chọn.'
                        )}
                  </Text>
                </View>

                {/* Inclusions */}
                <View>
                  <Text
                    style={tw(
                      'text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2'
                    )}
                  >
                    {t('mobile.report_inclusions', 'Thành phần báo cáo')}
                  </Text>
                  <View style={tw('gap-2')}>
                    <TouchableOpacity
                      onPress={() => setIncludeAiSummary(!includeAiSummary)}
                      style={tw(
                        'p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex-row items-center justify-between'
                      )}
                    >
                      <View style={tw('flex-row items-center flex-1 mr-3')}>
                        <Sparkles color="#10b981" size={16} style={tw('mr-2.5 shrink-0')} />
                        <Text style={tw('flex-1 text-xs font-semibold text-slate-800 dark:text-slate-200')}>
                          {t('mobile.include_ai_summary', 'Đính kèm tóm tắt AI')}
                        </Text>
                      </View>
                      <View
                        style={tw(
                          `w-5 h-5 rounded-md border items-center justify-center shrink-0 ${
                            includeAiSummary ? 'bg-emerald-600 border-emerald-600' : 'border-slate-400'
                          }`
                        )}
                      >
                        {includeAiSummary && <CheckCircle color="#ffffff" size={14} />}
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => setIncludeCharts(!includeCharts)}
                      style={tw(
                        'p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex-row items-center justify-between'
                      )}
                    >
                      <View style={tw('flex-row items-center flex-1 mr-3')}>
                        <LineChart color="#10b981" size={16} style={tw('mr-2.5 shrink-0')} />
                        <Text style={tw('flex-1 text-xs font-semibold text-slate-800 dark:text-slate-200')}>
                          {t('mobile.include_vital_data', 'Đính kèm bảng chỉ số chi tiết')}
                        </Text>
                      </View>
                      <View
                        style={tw(
                          `w-5 h-5 rounded-md border items-center justify-center shrink-0 ${
                            includeCharts ? 'bg-emerald-600 border-emerald-600' : 'border-slate-400'
                          }`
                        )}
                      >
                        {includeCharts && <CheckCircle color="#ffffff" size={14} />}
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => setIncludeAlerts(!includeAlerts)}
                      style={tw(
                        'p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex-row items-center justify-between'
                      )}
                    >
                      <View style={tw('flex-row items-center flex-1 mr-3')}>
                        <ShieldCheck color="#f59e0b" size={16} style={tw('mr-2.5 shrink-0')} />
                        <Text style={tw('flex-1 text-xs font-semibold text-slate-800 dark:text-slate-200')}>
                          {t('mobile.include_alerts_log', 'Đính kèm nhật ký cảnh báo')}
                        </Text>
                      </View>
                      <View
                        style={tw(
                          `w-5 h-5 rounded-md border items-center justify-center shrink-0 ${
                            includeAlerts ? 'bg-emerald-600 border-emerald-600' : 'border-slate-400'
                          }`
                        )}
                      >
                        {includeAlerts && <CheckCircle color="#ffffff" size={14} />}
                      </View>
                    </TouchableOpacity>
                  </View>
                </View>
              </ScrollView>

              <View
                style={tw(
                  'p-4 border-t border-slate-100 dark:border-slate-800 flex-row gap-3'
                )}
              >
                <TouchableOpacity
                  onPress={handleClose}
                  style={tw('flex-1 bg-slate-100 dark:bg-slate-800 py-3.5 rounded-xl items-center')}
                >
                  <Text style={tw('text-slate-700 dark:text-slate-300 font-bold text-sm')}>
                    {t('mobile.cancel', 'Hủy')}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => void handleExport()}
                  disabled={isExporting}
                  style={tw(
                    `flex-1 bg-emerald-600 py-3.5 rounded-xl items-center flex-row justify-center active:opacity-80 ${
                      isExporting ? 'opacity-70' : ''
                    }`
                  )}
                >
                  {isExporting ? (
                    <ActivityIndicator color="#ffffff" size="small" />
                  ) : (
                    <>
                      <FileSpreadsheet color="#ffffff" size={16} style={tw('mr-1.5')} />
                      <Text style={tw('text-white font-bold text-sm')}>
                        {t('mobile.export_excel', 'Xuất tệp Excel')}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
        <AppModalToast visible={visible} />
      </View>
    </Modal>
  );
};
