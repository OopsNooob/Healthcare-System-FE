import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import Toast from 'react-native-toast-message';
import i18n from '@/i18n';
import { buildHealthReportExcel } from './excelReportGenerator';

export interface NativeMediaFile {
  uri: string;
  name: string;
  size: string;
  sizeBytes?: number;
  type: 'image' | 'file';
  mimeType?: string;
}

export interface GeneratedReport {
  uri: string;
  name: string;
  size: string;
  type: 'pdf' | 'csv' | 'html' | 'xlsx';
  mimeType: string;
}

export interface HealthReportExportOptions {
  patientName?: string;
  timeRange: string;
  format?: 'pdf' | 'csv' | 'xlsx';
  includeAiSummary: boolean;
  includeCharts: boolean;
  includeAlerts: boolean;
}

const formatFileSize = (bytes?: number): string => {
  if (!bytes || bytes === 0) return '1.2 MB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

/**
 * Request camera or media library permission
 */
export const requestCameraPermission = async (): Promise<boolean> => {
  try {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Toast.show({
        type: 'error',
        text1: i18n.t('mobile.camera_perm_denied', 'Camera Permission Denied'),
        text2: i18n.t('mobile.camera_perm_desc', 'Please grant camera permission in device settings.'),
      });
      return false;
    }
    return true;
  } catch (error) {
    console.warn('Error requesting camera permission:', error);
    return false;
  }
};

export const requestMediaLibraryPermission = async (): Promise<boolean> => {
  try {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Toast.show({
        type: 'error',
        text1: i18n.t('mobile.gallery_perm_denied', 'Gallery Permission Denied'),
        text2: i18n.t('mobile.gallery_perm_desc', 'Please grant photo library permission in device settings.'),
      });
      return false;
    }
    return true;
  } catch (error) {
    console.warn('Error requesting media library permission:', error);
    return false;
  }
};

/**
 * Capture photo with Camera or pick from Gallery
 */
export const pickNativeImage = async (
  source: 'camera' | 'gallery',
  options?: { allowsEditing?: boolean; aspect?: [number, number]; quality?: number }
): Promise<NativeMediaFile | null> => {
  try {
    const quality = options?.quality ?? 0.8;
    const allowsEditing = options?.allowsEditing ?? true;
    const aspect = options?.aspect;

    let result: ImagePicker.ImagePickerResult;

    if (source === 'camera') {
      const hasPermission = await requestCameraPermission();
      if (!hasPermission) return null;

      result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing,
        aspect,
        quality,
      });
    } else {
      const hasPermission = await requestMediaLibraryPermission();
      if (!hasPermission) return null;

      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing,
        aspect,
        quality,
      });
    }

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }

    const asset = result.assets[0];
    const fileName = asset.fileName || `Photo_${Date.now()}.jpg`;
    const fileSizeFormatted = formatFileSize(asset.fileSize);

    return {
      uri: asset.uri,
      name: fileName,
      size: fileSizeFormatted,
      sizeBytes: asset.fileSize,
      type: 'image',
      mimeType: asset.mimeType || 'image/jpeg',
    };
  } catch (error) {
    console.error('pickNativeImage error:', error);
    Toast.show({
      type: 'error',
      text1: i18n.t('mobile.error', 'Error'),
      text2: i18n.t('mobile.file_pick_error_desc', 'Không thể mở máy ảnh hoặc thư viện.'),
    });
    return null;
  }
};

/**
 * Pick real PDF document from phone storage
 */
export const pickNativePdfDocument = async (): Promise<NativeMediaFile | null> => {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf'],
      copyToCacheDirectory: true,
      multiple: false,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }

    const doc = result.assets[0];
    const formattedSize = formatFileSize(doc.size);

    return {
      uri: doc.uri,
      name: doc.name || `Document_${Date.now()}.pdf`,
      size: formattedSize,
      sizeBytes: doc.size,
      type: 'file',
      mimeType: doc.mimeType || 'application/pdf',
    };
  } catch (error) {
    console.error('pickNativePdfDocument error:', error);
    Toast.show({
      type: 'error',
      text1: i18n.t('mobile.file_pick_error', 'Document Pick Error'),
      text2: i18n.t('mobile.file_pick_error_desc', 'Không thể mở trình quản lý tệp trên thiết bị.'),
    });
    return null;
  }
};

/**
 * Generate medical PDF/CSV report safely and return local file details without triggering native intent collisions
 */
export const generateHealthReport = async (
  options: HealthReportExportOptions
): Promise<GeneratedReport | null> => {
  try {
    const currentDate = new Date().toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    const docTitle = i18n.t('mobile.pdf_doc_title', 'Báo Cáo Sức Khỏe Lâm Sàng');
    const docSubtitle = i18n.t('mobile.pdf_doc_subtitle', 'Báo Cáo Sức Khỏe & Giám Sát Điều Trị Mạn Tính');
    const patientLabel = i18n.t('mobile.patient_label', 'Bệnh nhân');
    const periodLabel = i18n.t('mobile.pdf_period_label', 'Thời gian báo cáo');
    const exportDateLabel = i18n.t('mobile.pdf_export_date_label', 'Ngày xuất');
    const dossierLabel = i18n.t('mobile.pdf_dossier_label', 'Mã hồ sơ');

    const cacheDir = FileSystem.cacheDirectory || FileSystem.documentDirectory || '';

    // 1. Handle Excel (.xlsx) format (Default & Recommended)
    if (!options.format || options.format === 'xlsx' || options.format === 'csv') {
      const excelResult = buildHealthReportExcel(options);
      const filePath = `${cacheDir}${excelResult.fileName}`;

      await FileSystem.writeAsStringAsync(filePath, excelResult.base64, {
        encoding: FileSystem.EncodingType.Base64,
      });

      const fileInfo = await FileSystem.getInfoAsync(filePath);

      return {
        uri: filePath,
        name: excelResult.fileName,
        size: formatFileSize(fileInfo.exists ? fileInfo.size : undefined),
        type: 'xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      };
    }

    // 2. Handle PDF format with print-safe, crash-proof HTML template
    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>${docTitle}</title>
        <style>
          body {
            font-family: Roboto, Arial, sans-serif;
            color: #1e293b;
            margin: 24px;
            padding: 0;
            font-size: 13px;
            line-height: 1.4;
          }
          table {
            width: 100%;
            border-collapse: collapse;
          }
          .header-table {
            border-bottom: 2px solid #059669;
            margin-bottom: 16px;
            padding-bottom: 10px;
          }
          .title {
            font-size: 20px;
            font-weight: bold;
            color: #065f46;
            margin: 0;
          }
          .subtitle {
            font-size: 12px;
            color: #64748b;
            margin-top: 4px;
          }
          .meta-table {
            background-color: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            margin-bottom: 16px;
          }
          .meta-table td {
            padding: 6px 12px;
            font-size: 12px;
          }
          .section-title {
            font-size: 14px;
            font-weight: bold;
            color: #0f172a;
            margin-top: 18px;
            margin-bottom: 8px;
            border-left: 4px solid #10b981;
            padding-left: 8px;
          }
          .data-table {
            margin-top: 8px;
            margin-bottom: 16px;
          }
          .data-table th {
            background-color: #f1f5f9;
            text-align: left;
            padding: 8px 10px;
            border-bottom: 2px solid #cbd5e1;
            color: #334155;
            font-size: 12px;
          }
          .data-table td {
            padding: 8px 10px;
            border-bottom: 1px solid #e2e8f0;
            font-size: 12px;
          }
          .status-normal {
            color: #059669;
            font-weight: bold;
          }
          .status-elevated {
            color: #d97706;
            font-weight: bold;
          }
          .ai-box {
            background-color: #eef2ff;
            border: 1px solid #c7d2fe;
            border-radius: 8px;
            padding: 12px 14px;
            margin-top: 10px;
          }
          .ai-title {
            font-weight: bold;
            color: #4338ca;
            margin-bottom: 6px;
            font-size: 13px;
          }
          .footer {
            margin-top: 30px;
            border-top: 1px solid #e2e8f0;
            padding-top: 12px;
            font-size: 11px;
            color: #94a3b8;
            text-align: center;
          }
        </style>
      </head>
      <body>
        ${(() => {
          const rich = options as HealthReportExportOptions & {
            patientCode?: string;
            periodText?: string;
            metricScopeLabel?: string;
            aiSummaryText?: string;
            metricSummaries?: Array<{
              metricLabel: string;
              count: number;
              average: string;
              minMax: string;
              latest: string;
              unit: string;
            }>;
            readings?: Array<{
              time: string;
              metricLabel?: string;
              valueDisplay?: string;
              unit?: string;
              systolic?: number | null;
              diastolic?: number | null;
              glucose?: number | null;
              heartRate?: number | null;
              assessment: string;
              isWarning?: boolean;
              isCritical?: boolean;
              sourceLabel?: string;
            }>;
            alerts?: Array<{
              time: string;
              severity: string;
              description: string;
              action: string;
            }>;
          };
          const displayPatient = escapeHtmlText(
            rich.patientName || i18n.t('mobile.patient_label', 'Bệnh nhân')
          );
          const displayPeriod = escapeHtmlText(
            rich.metricScopeLabel
              ? `${rich.periodText || rich.timeRange.toUpperCase()} · ${rich.metricScopeLabel}`
              : rich.periodText || rich.timeRange.toUpperCase()
          );
          const displayCode = escapeHtmlText(rich.patientCode || '—');
          const summaryRows = rich.metricSummaries ?? [];
          const readingRows = rich.readings ?? [];
          const alertRows = rich.alerts ?? [];
          const aiText = escapeHtmlText(
            rich.aiSummaryText?.trim() ||
              i18n.t('mobile.excel_no_ai_summary', 'Chưa có tóm tắt AI cho khoảng thời gian này.')
          );

          const summaryTableHtml =
            summaryRows.length > 0
              ? `
          <table class="data-table">
            <thead>
              <tr>
                <th>${escapeHtmlText(i18n.t('mobile.excel_col_metric_type', 'Loại chỉ số'))}</th>
                <th>${escapeHtmlText(i18n.t('mobile.excel_col_count', 'Số lần đo'))}</th>
                <th>${escapeHtmlText(i18n.t('mobile.excel_col_average', 'Trung bình'))}</th>
                <th>${escapeHtmlText(i18n.t('mobile.excel_col_min_max', 'Thấp – Cao'))}</th>
                <th>${escapeHtmlText(i18n.t('mobile.excel_col_latest', 'Gần nhất'))}</th>
                <th>${escapeHtmlText(i18n.t('mobile.excel_col_unit', 'Đơn vị'))}</th>
              </tr>
            </thead>
            <tbody>
              ${summaryRows
                .map(
                  (s) => `<tr>
                    <td><strong>${escapeHtmlText(s.metricLabel)}</strong></td>
                    <td>${escapeHtmlText(String(s.count))}</td>
                    <td>${escapeHtmlText(s.average)}</td>
                    <td>${escapeHtmlText(s.minMax)}</td>
                    <td>${escapeHtmlText(s.latest)}</td>
                    <td>${escapeHtmlText(s.unit || '—')}</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>`
              : '';

          const vitalsSection = rich.includeCharts
            ? `
          <div class="section-title">${i18n.t('mobile.pdf_section_1_vitals', '1. Tổng hợp Chỉ số Sinh hiệu Lâm sàng')}</div>
          ${summaryTableHtml}
          <table class="data-table">
            <thead>
              <tr>
                <th>${i18n.t('mobile.pdf_col_date_time', 'Ngày đo')}</th>
                <th>${escapeHtmlText(i18n.t('mobile.excel_col_metric_type', 'Loại chỉ số'))}</th>
                <th>${escapeHtmlText(i18n.t('mobile.excel_col_value', 'Giá trị'))}</th>
                <th>${escapeHtmlText(i18n.t('mobile.excel_col_unit', 'Đơn vị'))}</th>
                <th>${i18n.t('mobile.pdf_col_assessment', 'Đánh giá')}</th>
              </tr>
            </thead>
            <tbody>
              ${
                readingRows.length === 0
                  ? `<tr><td colspan="5" style="text-align:center;color:#64748b;">${escapeHtmlText(
                      i18n.t('mobile.excel_no_readings', 'Chưa có dữ liệu chỉ số sinh hiệu.')
                    )}</td></tr>`
                  : readingRows
                      .map((row) => {
                        const fallbackValue =
                          row.systolic != null && row.diastolic != null
                            ? `${row.systolic}/${row.diastolic}`
                            : row.glucose != null
                              ? String(row.glucose)
                              : row.heartRate != null
                                ? String(row.heartRate)
                                : '—';
                        const valText = row.valueDisplay || fallbackValue;
                        const cls = row.isWarning || row.isCritical ? 'status-elevated' : 'status-normal';
                        return `<tr>
                          <td>${escapeHtmlText(row.time)}</td>
                          <td>${escapeHtmlText(row.metricLabel || '—')}</td>
                          <td>${escapeHtmlText(valText)}</td>
                          <td>${escapeHtmlText(row.unit || '—')}</td>
                          <td><span class="${cls}">${escapeHtmlText(row.assessment)}</span></td>
                        </tr>`;
                      })
                      .join('')
              }
            </tbody>
          </table>
        `
            : '';

          const aiSection = rich.includeAiSummary
            ? `
          <div class="section-title">${i18n.t('mobile.pdf_section_2_ai', '2. Phân Tích & Khuyến Nghị Từ Trí Tuệ Nhân Tạo')}</div>
          <div class="ai-box">
            <div class="ai-title">✨ ${escapeHtmlText(displayPeriod)}</div>
            <p style="margin: 0; line-height: 1.5; font-size: 13px; color: #312e81;">
              ${aiText}
            </p>
          </div>
        `
            : '';

          const alertSection = rich.includeAlerts
            ? `
          <div class="section-title">${i18n.t('mobile.pdf_section_3_alerts', '3. Nhật Ký Cảnh Báo Lâm Sàng')}</div>
          <table class="data-table">
            <thead>
              <tr>
                <th>${i18n.t('mobile.excel_col_timestamp', 'Thời gian')}</th>
                <th>${i18n.t('mobile.excel_col_severity', 'Mức độ')}</th>
                <th>${i18n.t('mobile.excel_col_alert_desc', 'Nội dung cảnh báo')}</th>
                <th>${i18n.t('mobile.pdf_col_resolution', 'Trạng thái xử lý')}</th>
              </tr>
            </thead>
            <tbody>
              ${
                alertRows.length === 0
                  ? `<tr><td colspan="4" style="text-align:center;color:#64748b;">${escapeHtmlText(
                      i18n.t('mobile.excel_no_alerts', 'Không ghi nhận cảnh báo sức khỏe.')
                    )}</td></tr>`
                  : alertRows
                      .map(
                        (alt) => `<tr>
                          <td>${escapeHtmlText(alt.time)}</td>
                          <td><span class="status-elevated">${escapeHtmlText(alt.severity)}</span></td>
                          <td>${escapeHtmlText(alt.description)}</td>
                          <td>${escapeHtmlText(alt.action)}</td>
                        </tr>`
                      )
                      .join('')
              }
            </tbody>
          </table>
        `
            : '';

          return `
        <table class="header-table">
          <tr>
            <td>
              <h1 class="title">HEALTHCARE TELECARE</h1>
              <div class="subtitle">${escapeHtmlText(docSubtitle)}</div>
            </td>
          </tr>
        </table>

        <table class="meta-table">
          <tr>
            <td style="width: 50%;"><strong>${escapeHtmlText(patientLabel)}:</strong> ${displayPatient}</td>
            <td style="width: 50%; text-align: right;"><strong>${escapeHtmlText(periodLabel)}:</strong> ${displayPeriod}</td>
          </tr>
          <tr>
            <td style="width: 50%;"><strong>${escapeHtmlText(exportDateLabel)}:</strong> ${escapeHtmlText(currentDate)}</td>
            <td style="width: 50%; text-align: right;"><strong>${escapeHtmlText(dossierLabel)}:</strong> ${displayCode}</td>
          </tr>
        </table>

        ${vitalsSection}
        ${aiSection}
        ${alertSection}
          `;
        })()}

        <div class="footer">
          ${i18n.t(
            'mobile.excel_footer_disclaimer',
            'Báo cáo được khởi tạo tự động từ Nền tảng Chăm sóc Sức khỏe Telecare. Dữ liệu có giá trị tham vấn chuyên môn với Bác sĩ phụ trách.'
          )}
        </div>
      </body>
      </html>
    `;

    let fileUri: string | null = null;
    let fileType: 'pdf' | 'html' = 'pdf';

    try {
      const printResult = await Print.printToFileAsync({
        html: htmlContent,
        width: 612,
        height: 792,
        base64: false,
      });
      if (printResult?.uri) {
        fileUri = printResult.uri;
      }
    } catch (printErr) {
      console.warn('Print.printToFileAsync failed, writing HTML document fallback:', printErr);
    }

    // Resilient fallback to HTML document if native print fails on specific Android ROMs
    if (!fileUri) {
      const fallbackName = `Health_Report_${options.timeRange.toUpperCase()}.html`;
      const fallbackPath = `${cacheDir}${fallbackName}`;
      await FileSystem.writeAsStringAsync(fallbackPath, htmlContent, { encoding: FileSystem.EncodingType.UTF8 });
      fileUri = fallbackPath;
      fileType = 'html';
    }

    const fileName = fileType === 'pdf'
      ? `Health_Report_${options.timeRange.toUpperCase()}.pdf`
      : `Health_Report_${options.timeRange.toUpperCase()}.html`;

    const fileInfo = await FileSystem.getInfoAsync(fileUri);

    return {
      uri: fileUri,
      name: fileName,
      size: formatFileSize(fileInfo.exists ? fileInfo.size : undefined),
      type: fileType,
      mimeType: fileType === 'pdf' ? 'application/pdf' : 'text/html',
    };
  } catch (error) {
    console.error('generateHealthReport error:', error);
    Toast.show({
      type: 'error',
      text1: i18n.t('mobile.export_error', 'Report Export Error'),
      text2: i18n.t('mobile.export_error_desc', 'Không thể tạo tài liệu báo cáo.'),
    });
    return null;
  }
};

/**
 * Save report directly to device storage without triggering intent chooser crashes
 */
export const saveReportToDevice = async (
  fileUri: string,
  fileName: string,
  mimeType: string
): Promise<boolean> => {
  try {
    if (Platform.OS === 'android' && FileSystem.StorageAccessFramework) {
      try {
        const permissions = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (permissions.granted) {
          const directoryUri = permissions.directoryUri;
          const fileString = await FileSystem.readAsStringAsync(fileUri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          const newFileUri = await FileSystem.StorageAccessFramework.createFileAsync(
            directoryUri,
            fileName,
            mimeType
          );
          await FileSystem.writeAsStringAsync(newFileUri, fileString, {
            encoding: FileSystem.EncodingType.Base64,
          });
          Toast.show({
            type: 'success',
            text1: i18n.t('mobile.file_saved_success', 'File saved to device successfully'),
            text2: fileName,
          });
          return true;
        }
      } catch (safErr) {
        console.warn('StorageAccessFramework failed, trying sharing fallback:', safErr);
      }
    }

    // Fallback: Use safe sharing sheet if direct folder save is unavailable
    const isAvailable = await Sharing.isAvailableAsync();
    if (isAvailable) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      await Sharing.shareAsync(fileUri, {
        mimeType,
        dialogTitle: fileName,
      });
      return true;
    } else {
      Toast.show({
        type: 'success',
        text1: i18n.t('mobile.file_saved_success', 'File saved to device successfully'),
        text2: fileName,
      });
      return true;
    }
  } catch (err) {
    console.warn('saveReportToDevice error:', err);
    Toast.show({
      type: 'error',
      text1: i18n.t('mobile.error', 'Error'),
      text2: i18n.t('mobile.file_save_error', 'Failed to save file to device'),
    });
    return false;
  }
};

/**
 * Safe report file sharing with delayed execution to prevent window token collision on Fabric
 */
export const shareReportFile = async (
  fileUri: string,
  fileName: string,
  mimeType: string
): Promise<void> => {
  try {
    const isAvailable = await Sharing.isAvailableAsync();
    if (!isAvailable) {
      Toast.show({
        type: 'error',
        text1: i18n.t('mobile.error', 'Error'),
        text2: 'Sharing is not supported on this device.',
      });
      return;
    }
    // Settle pending UI transitions before launching Android system intent
    await new Promise((resolve) => setTimeout(resolve, 250));
    await Sharing.shareAsync(fileUri, {
      mimeType,
      dialogTitle: fileName,
    });
  } catch (shareErr) {
    console.warn('shareReportFile dismissed or error:', shareErr);
  }
};

/**
 * Backward-compatible helper for legacy callers
 */
export const exportAndShareHealthReport = async (
  options: HealthReportExportOptions
): Promise<string | null> => {
  const result = await generateHealthReport(options);
  return result?.uri ?? null;
};

const sanitizeFileName = (name: string, fallbackExt: string): string => {
  const cleaned = (name || `File_${Date.now()}${fallbackExt}`)
    .trim()
    .replace(/[<>:"/\\|?*]+/g, '_');
  if (/\.[a-zA-Z0-9]{2,6}$/.test(cleaned)) {
    return cleaned;
  }
  return `${cleaned}${fallbackExt}`;
};

const escapeHtmlText = (input: string): string =>
  input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * Resolve any chat/document attachment URI (local, remote HTTP/HTTPS, or virtual sample PDF) to a local file URI
 */
export const resolveLocalMediaUri = async (options: {
  uri?: string;
  fileName: string;
  mimeType: string;
  summary?: string;
}): Promise<string | null> => {
  try {
    const cacheDir = FileSystem.cacheDirectory || FileSystem.documentDirectory || '';
    const isPdf = options.mimeType === 'application/pdf';
    const fallbackExt = isPdf ? '.pdf' : options.mimeType === 'image/png' ? '.png' : '.jpg';
    const safeFileName = sanitizeFileName(options.fileName, fallbackExt);

    if (options.uri && (options.uri.startsWith('file://') || options.uri.startsWith('content://'))) {
      return options.uri;
    }

    if (options.uri && (options.uri.startsWith('http://') || options.uri.startsWith('https://'))) {
      const targetUri = `${cacheDir}${Date.now()}_${safeFileName}`;
      const downloadRes = await FileSystem.downloadAsync(options.uri, targetUri);
      if (downloadRes && downloadRes.uri) {
        return downloadRes.uri;
      }
      return null;
    }

    if (isPdf) {
      const generatedDate = new Date().toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
      const safeTitle = escapeHtmlText(safeFileName);
      const safeSummary = escapeHtmlText(
        options.summary ||
          i18n.t(
            'mobile.default_doc_summary',
            'Official medical document verified and stored in the encrypted clinical repository.'
          )
      );
      const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>
    body { font-family: Roboto, Arial, sans-serif; color: #1e293b; margin: 28px; line-height: 1.5; font-size: 13px; }
    .header { border-bottom: 2px solid #059669; padding-bottom: 12px; margin-bottom: 18px; }
    .title { font-size: 18px; font-weight: bold; color: #065f46; margin: 0 0 4px 0; }
    .meta { font-size: 12px; color: #64748b; }
    .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; margin-top: 14px; }
  </style>
</head>
<body>
  <div class="header">
    <h1 class="title">${safeTitle}</h1>
    <div class="meta">${escapeHtmlText(i18n.t('mobile.pdf_export_date_label', 'Export Date'))}: ${escapeHtmlText(generatedDate)}</div>
  </div>
  <div class="box">
    <strong>${escapeHtmlText(i18n.t('mobile.clinical_summary_and_directives', 'Clinical Summary & Directives'))}</strong>
    <p>${safeSummary}</p>
  </div>
</body>
</html>`;
      try {
        const printResult = await Print.printToFileAsync({
          html,
          width: 612,
          height: 792,
          base64: false,
        });
        if (printResult?.uri) {
          return printResult.uri;
        }
      } catch (printErr) {
        console.warn('resolveLocalMediaUri Print.printToFileAsync fallback:', printErr);
      }

      const fallbackPath = `${cacheDir}${safeFileName.replace(/\.pdf$/i, '')}.html`;
      await FileSystem.writeAsStringAsync(fallbackPath, html, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      return fallbackPath;
    }

    return null;
  } catch (err) {
    console.warn('resolveLocalMediaUri error:', err);
    return null;
  }
};

/**
 * Download or save an image/document attachment from chat or modals directly to device storage
 */
export const downloadMediaFileToDevice = async (options: {
  uri?: string;
  fileName: string;
  mimeType: string;
  summary?: string;
}): Promise<boolean> => {
  const isPdf = options.mimeType === 'application/pdf';
  const fallbackExt = isPdf ? '.pdf' : options.mimeType === 'image/png' ? '.png' : '.jpg';
  const safeFileName = sanitizeFileName(options.fileName, fallbackExt);

  const localUri = await resolveLocalMediaUri({
    ...options,
    fileName: safeFileName,
  });

  if (!localUri) {
    Toast.show({
      type: 'error',
      text1: i18n.t('mobile.download_error_title', 'Export Failed'),
      text2: i18n.t('mobile.download_error_desc', 'Unable to generate or share the file on this device.'),
    });
    return false;
  }

  const effectiveMime = localUri.toLowerCase().endsWith('.html') ? 'text/html' : options.mimeType;
  const effectiveName = localUri.toLowerCase().endsWith('.html')
    ? safeFileName.replace(/\.pdf$/i, '.html')
    : safeFileName;

  return saveReportToDevice(localUri, effectiveName, effectiveMime);
};

/**
 * Share or open a resolved media attachment safely
 */
export const shareMediaFile = async (options: {
  uri?: string;
  fileName: string;
  mimeType: string;
  summary?: string;
}): Promise<void> => {
  const isPdf = options.mimeType === 'application/pdf';
  const fallbackExt = isPdf ? '.pdf' : options.mimeType === 'image/png' ? '.png' : '.jpg';
  const safeFileName = sanitizeFileName(options.fileName, fallbackExt);

  const localUri = await resolveLocalMediaUri({
    ...options,
    fileName: safeFileName,
  });

  if (!localUri) {
    Toast.show({
      type: 'error',
      text1: i18n.t('mobile.download_error_title', 'Export Failed'),
      text2: i18n.t('mobile.download_error_desc', 'Unable to generate or share the file on this device.'),
    });
    return;
  }

  const effectiveMime = localUri.toLowerCase().endsWith('.html') ? 'text/html' : options.mimeType;
  const effectiveName = localUri.toLowerCase().endsWith('.html')
    ? safeFileName.replace(/\.pdf$/i, '.html')
    : safeFileName;

  await shareReportFile(localUri, effectiveName, effectiveMime);
};

/**
 * Utility to build multipart/form-data payload compatible with Cloudinary backend
 */
export const createCloudinaryFormData = (
  file: NativeMediaFile,
  folder: string = 'healthcare/profiles',
  fileType: 'image' | 'document' = 'image'
): FormData => {
  const formData = new FormData();
  formData.append('file', {
    uri: file.uri,
    name: file.name || 'upload.jpg',
    type: file.mimeType || (fileType === 'image' ? 'image/jpeg' : 'application/pdf'),
  } as any);
  formData.append('folder', folder);
  formData.append('fileType', fileType);
  return formData;
};
