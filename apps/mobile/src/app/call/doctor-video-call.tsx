import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import Toast from 'react-native-toast-message';
import { RTCView } from 'react-native-webrtc';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  FileText,
  LineChart,
  Lock,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Play,
  RefreshCw,
  Save,
  SwitchCamera,
  Video,
  VideoOff,
} from 'lucide-react-native';
import {
  connectConsultationsSocket,
  consultationsSocket,
  mobileApi,
  normalizePaginatedList,
  SOCKET_EVENTS,
  useSharedAuthStore,
  type FeTypes,
} from '@repo/shared-hooks';
import { tw, twInstance } from '@/tw';
import { AppModalToast } from '@/components/ui/AppToast';
import { useThemeContext } from '@/context/ThemeContext';
import { useSafeRouter } from '@/utils/useSafeRouter';
import { extractApiErrorMessage } from '@/utils/apiError';
import { evaluateConsultationAccess } from '@/utils/consultationAccess';
import { useConsultationCall } from '@/hooks/useConsultationCall';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  AiSummaryModal,
  CareAlertsModal,
  HealthChartModal,
} from '@/components/modals';

type RawRecord = Record<string, unknown>;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60)
    .toString()
    .padStart(2, '0');
  const secs = (seconds % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
}

export default function DoctorVideoCallScreen() {
  const params = useLocalSearchParams<{
    consultationId?: string;
    id?: string;
    callId?: string;
    launchId?: string;
    mode?: string;
    isCaller?: string;
  }>();
  const consultationId = String(params.consultationId ?? params.id ?? '');
  const initialMode: FeTypes.RtcCallMode = params.mode === 'audio' ? 'audio' : 'video';
  const isCallerParam = params.isCaller === '0' ? false : true;

  const { t } = useTranslation();
  const { isDark } = useThemeContext();
  const router = useSafeRouter();
  const token = useSharedAuthStore((s) => s.token);

  const [isFocused, setIsFocused] = useState(false);
  const [focusCycle, setFocusCycle] = useState(0);
  const isFocusedRef = useRef(false);
  isFocusedRef.current = isFocused;
  const hasAutoClosedRef = useRef(false);
  const endedToastShownRef = useRef(false);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  const [patientId, setPatientId] = useState('');
  const [patientName, setPatientName] = useState(() => t('mobile.patient_fallback', 'Patient'));
  const [patientAvatar, setPatientAvatar] = useState<string | undefined>(undefined);
  const [mode, setMode] = useState('');
  const [sessionStatus, setSessionStatus] = useState('');
  const [requestStatus, setRequestStatus] = useState('');
  const [queueJoinedAt, setQueueJoinedAt] = useState<string | null>(null);
  const [calledAt, setCalledAt] = useState<string | null>(null);
  const [latestBpLabel, setLatestBpLabel] = useState<string | null>(null);
  const [latestHrLabel, setLatestHrLabel] = useState<string | null>(null);

  const [enrollmentId, setEnrollmentId] = useState<string | undefined>(undefined);
  const [programName, setProgramName] = useState<string | undefined>(undefined);
  const [openAlertsCount, setOpenAlertsCount] = useState(0);

  const [clinicalNotes, setClinicalNotes] = useState('');
  const [isNotesModalVisible, setIsNotesModalVisible] = useState(false);
  const [isAiSummaryVisible, setIsAiSummaryVisible] = useState(false);
  const [isChartVisible, setIsChartVisible] = useState(false);
  const [isAlertsVisible, setIsAlertsVisible] = useState(false);

  const [isStartingSession, setIsStartingSession] = useState(false);
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [isEndingCall, setIsEndingCall] = useState(false);
  const [isCompleteModalVisible, setIsCompleteModalVisible] = useState(false);

  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      hasAutoClosedRef.current = false;
      endedToastShownRef.current = false;
      setIsFocused(true);
      setIsLoaded(false);
      setIsLoading(true);
      setLoadError(null);
      setMode('');
      setSessionStatus('');
      setRequestStatus('');
      setQueueJoinedAt(null);
      setCalledAt(null);
      setIsNotesModalVisible(false);
      setIsCompleteModalVisible(false);
      setIsAiSummaryVisible(false);
      setIsChartVisible(false);
      setIsAlertsVisible(false);
      setFocusCycle((c) => c + 1);

      return () => {
        isFocusedRef.current = false;
        setIsFocused(false);
        setIsLoaded(false);
      };
    }, []),
  );

  const exitToSafeScreen = useCallback(() => {
    if (router.canDismiss()) {
      router.dismiss();
    } else {
      router.replace('/(doctor)/consultations');
    }
  }, [router]);

  const loadCallContext = useCallback(async () => {
    if (!consultationId) {
      setLoadError(t('mobile.missing_consultation_id', 'Missing consultation identifier'));
      return;
    }

    try {
      setLoadError(null);
      const consultRes = await mobileApi.consultationsFindOne({
        params: { id: consultationId },
      });
      if (!isFocusedRef.current) return;
      const raw = (consultRes?.data ?? consultRes) as RawRecord;
      if (!raw || typeof raw !== 'object') {
        setLoadError(t('mobile.consultation_not_found', 'Consultation not found'));
        return;
      }

      const rawPatient = raw.patientId;
      let resolvedPatientId = '';
      let resolvedName = t('mobile.patient_fallback', 'Patient');
      let resolvedAvatar: string | undefined;

      if (typeof rawPatient === 'string') {
        resolvedPatientId = rawPatient;
        try {
          const profRes = await mobileApi.usersFindProfile({ params: { id: rawPatient } });
          if (!isFocusedRef.current) return;
          const prof = ((profRes as unknown as { data?: RawRecord })?.data ?? profRes) as RawRecord;
          const full =
            (typeof prof?.fullName === 'string' && prof.fullName.trim()) ||
            [prof?.firstName, prof?.lastName]
              .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
              .join(' ')
              .trim();
          if (full) resolvedName = full;
          if (typeof prof?.avatarUrl === 'string' && prof.avatarUrl.startsWith('http')) {
            resolvedAvatar = prof.avatarUrl;
          }
        } catch {
          // Keep fallback patient label
        }
      } else if (rawPatient && typeof rawPatient === 'object') {
        const p = rawPatient as RawRecord;
        resolvedPatientId = String(p._id ?? p.id ?? '');
        const full =
          (typeof p.fullName === 'string' && p.fullName.trim()) ||
          [p.firstName, p.lastName]
            .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
            .join(' ')
            .trim();
        if (full) resolvedName = full;
        if (typeof p.avatarUrl === 'string' && p.avatarUrl.startsWith('http')) {
          resolvedAvatar = p.avatarUrl;
        }
      }

      if (!isFocusedRef.current) return;
      setPatientId(resolvedPatientId);
      setPatientName(resolvedName);
      setPatientAvatar(resolvedAvatar);
      setMode(String(raw.mode ?? ''));
      setSessionStatus(String(raw.sessionStatus ?? ''));
      setRequestStatus(String(raw.requestStatus ?? ''));
      setQueueJoinedAt(typeof raw.queueJoinedAt === 'string' ? raw.queueJoinedAt : null);
      setCalledAt(typeof raw.calledAt === 'string' ? raw.calledAt : null);
      setIsLoaded(true);
      if (typeof raw.doctorNotes === 'string') {
        setClinicalNotes(raw.doctorNotes);
      }

      if (resolvedPatientId) {
        const [metricsRes, enrollRes, alertsRes] = await Promise.all([
          mobileApi
            .healthMetricsFindAll({ query: { patientId: resolvedPatientId, limit: 6, sortOrder: -1 } })
            .catch(() => null),
          mobileApi
            .careEnrollmentList({ query: { patientId: resolvedPatientId, status: 'active', limit: 1 } })
            .catch(() => null),
          mobileApi
            .careAlertInbox({ query: { limit: 20, status: 'open' } })
            .catch(() => null),
        ]);

        if (!isFocusedRef.current) return;

        if (metricsRes) {
          const items = normalizePaginatedList<RawRecord>(metricsRes).items;
          const bp = items.find((m) => m.type === 'blood_pressure');
          const hr = items.find((m) => m.type === 'heart_rate');
          setLatestBpLabel(bp ? `${bp.systolic ?? '—'}/${bp.diastolic ?? '—'} mmHg` : null);
          setLatestHrLabel(
            hr && (typeof hr.value === 'number' || typeof hr.value === 'string')
              ? `${hr.value} bpm`
              : null,
          );
        }

        if (enrollRes) {
          const eItem = normalizePaginatedList<RawRecord>(enrollRes).items[0];
          const eid = String(eItem?._id ?? eItem?.id ?? '');
          setEnrollmentId(eid || undefined);
          const programObj = eItem?.programId as RawRecord | undefined;
          const pname =
            (typeof eItem?.programName === 'string' && eItem.programName) ||
            (typeof programObj?.name === 'string' && programObj.name) ||
            undefined;
          setProgramName(pname);
        }

        if (alertsRes && Array.isArray((alertsRes as RawRecord).data)) {
          const allOpen = (alertsRes as { data: RawRecord[] }).data;
          const mine = allOpen.filter((a) => String(a.patientId ?? '') === resolvedPatientId);
          setOpenAlertsCount(mine.length);
        }
      }
    } catch (err) {
      if (!isFocusedRef.current) return;
      setLoadError(extractApiErrorMessage(err));
    }
  }, [consultationId, t]);

  const access = evaluateConsultationAccess({
    mode,
    requestStatus,
    sessionStatus,
    queueJoinedAt,
    calledAt,
  });
  const isVideoAllowed = isLoaded && access.canVideoCall;

  const call = useConsultationCall({
    consultationId,
    initialCallId: params.callId,
    launchId: params.launchId,
    initialMode,
    role: 'doctor',
    isCallerParam,
    enabled: Boolean(isFocused && consultationId && isVideoAllowed && !loadError),
    active: isFocused,
  });

  const cancelCallRef = useRef(call.cancelOrEndCall);
  cancelCallRef.current = call.cancelOrEndCall;

  useEffect(() => {
    if (!isFocused) return;
    let active = true;
    setIsLoading(true);
    loadCallContext().finally(() => {
      if (active && isFocusedRef.current) setIsLoading(false);
    });
    return () => {
      active = false;
    };
  }, [focusCycle, isFocused, loadCallContext]);

  useEffect(() => {
    if (!isFocused || !consultationId) return;
    if (token) {
      void connectConsultationsSocket(token);
    }

    const heartbeat = setInterval(() => {
      if (isVideoAllowed && access.isInConsultation) {
        consultationsSocket.emit(SOCKET_EVENTS.CONSULTATION_HEARTBEAT, { consultationId });
      }
    }, 15000);

    const onConsultationChanged = (event: unknown) => {
      if (!isFocusedRef.current || hasAutoClosedRef.current) return;
      if (!event || typeof event !== 'object') {
        void loadCallContext();
        return;
      }
      const e = event as RawRecord;
      const cid = String(e.consultationId ?? e._id ?? e.id ?? '');
      if (cid && cid !== consultationId) return;
      const act = String(e.action ?? '');
      const ses = String(e.sessionStatus ?? '');
      const req = String(e.requestStatus ?? '');
      if (
        ['completed', 'cancelled', 'no_show', 'declined', 'expired'].includes(act) ||
        ['completed', 'no_show'].includes(ses) ||
        ['cancelled', 'declined', 'expired'].includes(req)
      ) {
        hasAutoClosedRef.current = true;
        endedToastShownRef.current = true;
        void cancelCallRef.current();
        Toast.show({
          type: 'info',
          text1: t('mobile.consultation_ended', 'Consultation ended'),
        });
        router.dismissTo('/(doctor)/consultations');
        return;
      }
      void loadCallContext();
    };

    consultationsSocket.on(SOCKET_EVENTS.CONSULTATIONS_CHANGED, onConsultationChanged);
    consultationsSocket.on(SOCKET_EVENTS.QUEUE_CALLED, onConsultationChanged);
    return () => {
      clearInterval(heartbeat);
      consultationsSocket.off(SOCKET_EVENTS.CONSULTATIONS_CHANGED, onConsultationChanged);
      consultationsSocket.off(SOCKET_EVENTS.QUEUE_CALLED, onConsultationChanged);
    };
  }, [access.isInConsultation, consultationId, isFocused, isVideoAllowed, loadCallContext, router, t, token]);

  useEffect(() => {
    if (!isFocused || call.phase !== 'ended') return;
    if (!endedToastShownRef.current) {
      endedToastShownRef.current = true;
      Toast.show({
        type: 'info',
        text1: call.endReason || t('mobile.call_ended', 'Call ended'),
      });
    }
    if (isNotesModalVisible || isCompleteModalVisible || hasAutoClosedRef.current) {
      return;
    }
    const timer = setTimeout(() => {
      if (!hasAutoClosedRef.current && isFocusedRef.current) {
        hasAutoClosedRef.current = true;
        exitToSafeScreen();
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [
    call.endReason,
    call.phase,
    exitToSafeScreen,
    isCompleteModalVisible,
    isFocused,
    isNotesModalVisible,
    t,
  ]);

  const handleStartSession = useCallback(async () => {
    if (!consultationId || isStartingSession) return;
    setIsStartingSession(true);
    try {
      await mobileApi.consultationsStart({ params: { id: consultationId } });
      setSessionStatus('in_consultation');
      Toast.show({
        type: 'success',
        text1: t('mobile.consultation_started', 'Consultation session started'),
      });
    } catch (err) {
      Toast.show({ type: 'error', text1: extractApiErrorMessage(err) });
    } finally {
      setIsStartingSession(false);
    }
  }, [consultationId, isStartingSession, t]);

  const handleSaveNotes = useCallback(async () => {
    if (!consultationId || isSavingNotes) return;
    const isReadonly =
      sessionStatus === 'completed' ||
      sessionStatus === 'no_show' ||
      requestStatus === 'cancelled' ||
      requestStatus === 'declined';
    if (isReadonly) {
      Toast.show({
        type: 'info',
        text1: t('mobile.clinical_notes_readonly', 'Notes cannot be edited on closed sessions'),
      });
      return;
    }
    setIsSavingNotes(true);
    try {
      await mobileApi.consultationsUpdate({
        params: { id: consultationId },
        body: { doctorNotes: clinicalNotes.trim() },
      });
      Toast.show({
        type: 'success',
        text1: t('mobile.notes_saved', 'Clinical notes saved'),
      });
      setIsNotesModalVisible(false);
    } catch (err) {
      Toast.show({ type: 'error', text1: extractApiErrorMessage(err) });
    } finally {
      setIsSavingNotes(false);
    }
  }, [clinicalNotes, consultationId, isSavingNotes, requestStatus, sessionStatus, t]);

  const handleLeaveCall = useCallback(async () => {
    if (call.isBusyAction) return;
    hasAutoClosedRef.current = true;
    endedToastShownRef.current = true;
    await call.cancelOrEndCall();
    exitToSafeScreen();
  }, [call, exitToSafeScreen]);

  const handleConfirmCompleteSession = useCallback(async () => {
    if (!consultationId || isEndingCall || sessionStatus !== 'in_consultation') return;
    setIsEndingCall(true);
    hasAutoClosedRef.current = true;
    endedToastShownRef.current = true;
    try {
      await call.cancelOrEndCall();
      await mobileApi.consultationsComplete({
        params: { id: consultationId },
        body: clinicalNotes.trim() ? { doctorNotes: clinicalNotes.trim() } : {},
      });
      setIsCompleteModalVisible(false);
      Toast.show({
        type: 'success',
        text1: t('mobile.consultation_completed', 'Consultation marked as completed'),
      });
      router.dismissTo('/(doctor)/consultations');
    } catch (err) {
      hasAutoClosedRef.current = false;
      Toast.show({ type: 'error', text1: extractApiErrorMessage(err) });
    } finally {
      setIsEndingCall(false);
    }
  }, [call, clinicalNotes, consultationId, isEndingCall, router, sessionStatus, t]);

  const canStart = isLoaded && access.canStart;
  const isClosed = access.isClosed;
  const lockedReasonMessage =
    access.callLockReason === 'waiting_start'
      ? t(
          'mobile.call_locked_waiting_start_doctor',
          'Start the consultation session before placing a video or audio call.',
        )
      : access.chatLockReason === 'pending'
        ? t(
            'mobile.chat_locked_pending_doctor',
            'Accept this consultation request before messaging or video calling the patient.',
          )
        : access.chatLockReason === 'scheduled_not_checked_in'
          ? t(
              'mobile.chat_locked_scheduled_not_checked_in_doctor',
              'This scheduled appointment is confirmed, but the patient has not checked in yet. Chat and video unlock after check-in and calling the patient.',
            )
          : access.chatLockReason === 'scheduled_waiting_call'
            ? t(
                'mobile.chat_locked_scheduled_waiting_call_doctor',
                'The patient has checked into the waiting queue. Use Call Next in the queue to unlock chat and the video room.',
              )
            : t(
                'mobile.chat_locked_closed',
                'This consultation has ended or was cancelled. History is read-only.',
              );

  const showRemoteVideoStream =
    call.callMode === 'video' && call.hasRemoteVideo && Boolean(call.remoteStreamUrl);
  const showLocalPipStream =
    call.callMode === 'video' && call.hasLocalVideo && call.isCameraOn && Boolean(call.localStreamUrl);
  const isAudioStage = call.callMode === 'audio' && !showRemoteVideoStream;

  const callStatusLabel = (() => {
    switch (call.phase) {
      case 'creating':
        return t('mobile.call_creating', 'Starting call...');
      case 'ringing':
        return `${t('mobile.call_ringing', 'Ringing')} (${call.remainingRingSeconds}s)`;
      case 'joining':
        return t('mobile.call_joining', 'Joining call room...');
      case 'waiting_peer':
        return t('mobile.call_waiting_patient', 'Waiting for patient to connect...');
      case 'connecting':
        return t('mobile.call_connecting', 'Connecting media...');
      case 'reconnecting':
        return t('mobile.call_reconnecting', 'Reconnecting...');
      case 'connected':
        return call.callMode === 'audio'
          ? t('mobile.call_connected_audio', 'Audio call connected')
          : t('mobile.consultation_active_audio_video', 'Connected in consultation room');
      case 'ended':
        return call.endReason || t('mobile.call_ended', 'Call ended');
      case 'error':
        return call.errorMessage || t('mobile.call_error', 'Connection error');
      default:
        return t('mobile.ready_to_connect', 'Consultation Room');
    }
  })();

  return (
    <SafeAreaView
      style={tw(
        isLoading || Boolean(loadError) || (isLoaded && !isVideoAllowed) || isAudioStage
          ? 'flex-1 bg-slate-50 dark:bg-slate-950'
          : 'flex-1 bg-slate-950',
      )}
      edges={['top', 'bottom']}
    >
      <StatusBar
        barStyle={
          (isLoading || Boolean(loadError) || (isLoaded && !isVideoAllowed) || isAudioStage) &&
          !isDark
            ? 'dark-content'
            : 'light-content'
        }
      />

      {/* Top Overlay */}
      <View style={tw('px-4 pt-2 pb-3 flex-row items-center justify-between')}>
        <TouchableOpacity
          onPress={() => {
            if (isVideoAllowed && call.phase !== 'ended' && call.phase !== 'error' && call.phase !== 'idle') {
              void handleLeaveCall();
            } else {
              exitToSafeScreen();
            }
          }}
          style={tw('p-2.5 rounded-full bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700')}
        >
          <ChevronDown size={20} color={twInstance.color('text-slate-800 dark:text-white')} />
        </TouchableOpacity>

        <View style={tw('items-center flex-1 px-3')}>
          <Text
            style={tw(
              `text-base font-bold ${
                isAudioStage && !isDark ? 'text-slate-900' : 'text-white'
              } dark:text-white`,
            )}
            numberOfLines={1}
          >
            {patientName}
          </Text>
          <View style={tw('flex-row items-center gap-1.5 mt-0.5')}>
            <View
              style={tw(
                `w-2 h-2 rounded-full ${
                  call.phase === 'connected'
                    ? 'bg-emerald-400'
                    : call.phase === 'error' || call.phase === 'ended'
                      ? 'bg-rose-400'
                      : 'bg-amber-400'
                }`,
              )}
            />
            <Text
              style={tw(
                `text-xs font-semibold ${
                  isAudioStage && !isDark ? 'text-slate-600' : 'text-slate-300'
                } dark:text-slate-300`,
              )}
              numberOfLines={1}
            >
              {call.phase === 'connected'
                ? `${t('mobile.live', 'Live')} • ${formatDuration(call.elapsedSeconds)}`
                : callStatusLabel}
            </Text>
          </View>
        </View>

        {isVideoAllowed ? (
          <TouchableOpacity
            onPress={() => setIsNotesModalVisible(true)}
            style={tw('px-3 py-2 rounded-full bg-slate-800/90 border border-slate-700 flex-row items-center gap-1.5')}
          >
            <FileText size={15} color="#5eead4" />
            <Text style={tw('text-xs font-bold text-white')}>
              {t('mobile.notes', 'Notes')}
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={tw('w-10')} />
        )}
      </View>

      {isLoading ? (
        <View style={tw('flex-1 px-6 justify-center gap-4')}>
          <Skeleton className="h-32 w-32 rounded-full self-center" />
          <Skeleton className="h-8 w-48 rounded-xl self-center" />
          <Skeleton className="h-20 w-full rounded-2xl" />
        </View>
      ) : loadError ? (
        <View style={tw('flex-1 items-center justify-center px-8')}>
          <AlertCircle size={40} color="#ef4444" />
          <Text style={tw('text-base font-bold text-slate-900 dark:text-white mt-3 text-center')}>
            {t('mobile.load_error_title', 'Unable to open video room')}
          </Text>
          <Text style={tw('text-xs text-slate-500 dark:text-slate-400 mt-1 text-center')}>{loadError}</Text>
          <TouchableOpacity
            onPress={() => {
              setIsLoading(true);
              loadCallContext().finally(() => setIsLoading(false));
            }}
            style={tw('mt-4 px-5 py-2.5 rounded-xl bg-teal-600 flex-row items-center gap-2')}
          >
            <RefreshCw size={15} color="#ffffff" />
            <Text style={tw('text-sm font-bold text-white')}>{t('mobile.retry', 'Retry')}</Text>
          </TouchableOpacity>
        </View>
      ) : isLoaded && !isVideoAllowed ? (
        <View style={tw('flex-1 items-center justify-center px-8')}>
          <View style={tw('w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-500/40 items-center justify-center')}>
            <Lock size={28} color="#d97706" />
          </View>
          <Text style={tw('text-lg font-bold text-slate-900 dark:text-white mt-4 text-center')}>
            {t('mobile.video_room_locked_title', 'Video room not ready yet')}
          </Text>
          <Text style={tw('text-xs text-slate-600 dark:text-slate-300 mt-2 text-center leading-5')}>
            {lockedReasonMessage}
          </Text>
          <View style={tw('mt-6 flex-row flex-wrap items-center justify-center gap-3')}>
            {canStart && (
              <TouchableOpacity
                disabled={isStartingSession}
                onPress={handleStartSession}
                style={tw('px-5 py-2.5 rounded-xl bg-emerald-600 flex-row items-center gap-2')}
              >
                {isStartingSession ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Play size={16} color="#ffffff" />
                )}
                <Text style={tw('text-sm font-bold text-white')}>
                  {t('mobile.start_consultation_now', 'Start Consultation Session')}
                </Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={exitToSafeScreen}
              style={tw('px-5 py-2.5 rounded-xl bg-teal-600 flex-row items-center gap-2')}
            >
              <ArrowLeft size={16} color="#ffffff" />
              <Text style={tw('text-sm font-bold text-white')}>{t('mobile.back', 'Back')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={tw('flex-1 justify-between px-4 pb-4')}>
          {/* Main Video Stage + Vitals Telemetry */}
          <View
            style={tw(
              `flex-1 rounded-3xl border items-center justify-center p-5 relative overflow-hidden ${
                isAudioStage
                  ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  : 'bg-slate-900 border-slate-800'
              }`,
            )}
          >
            {showRemoteVideoStream ? (
              <RTCView
                streamURL={call.remoteStreamUrl ?? undefined}
                objectFit="cover"
                zOrder={0}
                style={tw('absolute inset-0')}
              />
            ) : null}

            {/* Local Doctor PiP Tile (Video mode only) */}
            {call.callMode === 'video' ? (
              <View
                style={tw(
                  'absolute top-3 right-3 w-24 h-32 bg-white/30 p-0.5 items-center justify-center z-10',
                )}
              >
                <View style={tw('w-full h-full bg-slate-800 items-center justify-center')}>
                  {showLocalPipStream ? (
                    <RTCView
                      streamURL={call.localStreamUrl ?? undefined}
                      mirror
                      objectFit="cover"
                      zOrder={1}
                      style={tw('w-full h-full')}
                    />
                  ) : (
                    <View style={tw('items-center px-1.5')}>
                      <VideoOff size={18} color="#94a3b8" />
                      <Text style={tw('text-[9px] text-slate-300 mt-1 text-center')}>
                        {!call.isCaller && !call.isCalleeCameraConfirmed
                          ? t('mobile.call_tap_camera_prompt', 'Tap camera to turn on')
                          : t('mobile.camera_off', 'Camera off')}
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            ) : null}

            {!showRemoteVideoStream ? (
              <>
                {patientAvatar ? (
                  <Image
                    source={{ uri: patientAvatar }}
                    style={tw('w-28 h-28 rounded-full border-4 border-teal-500/40 bg-slate-200 dark:bg-slate-800')}
                  />
                ) : (
                  <View style={tw('w-28 h-28 rounded-full bg-teal-100 dark:bg-teal-900/70 border-4 border-teal-500/40 items-center justify-center')}>
                    <Text style={tw('text-3xl font-bold text-teal-800 dark:text-teal-200')}>
                      {getInitials(patientName)}
                    </Text>
                  </View>
                )}

                {call.callMode === 'audio' ? (
                  <View style={tw('flex-row items-center gap-1.5 px-3 py-1 rounded-full bg-teal-100 dark:bg-teal-950/60 mt-3')}>
                    <Phone size={12} color="#0d9488" />
                    <Text style={tw('text-xs font-bold text-teal-700 dark:text-teal-300')}>
                      {t('mobile.call_mode_audio', 'Audio Call')}
                    </Text>
                  </View>
                ) : null}

                <Text
                  style={tw(
                    `text-xl font-bold mt-3 text-center ${
                      isAudioStage ? 'text-slate-900 dark:text-white' : 'text-white'
                    }`,
                  )}
                >
                  {patientName}
                </Text>
                <Text
                  style={tw(
                    `text-xs mt-1 text-center ${
                      call.phase === 'error'
                        ? 'text-rose-500'
                        : isAudioStage
                          ? 'text-slate-500 dark:text-slate-400'
                          : 'text-slate-400'
                    }`,
                  )}
                >
                  {callStatusLabel}
                </Text>

                {call.phase === 'error' && (
                  <TouchableOpacity
                    disabled={call.isBusyAction}
                    onPress={call.retryConnection}
                    style={tw('mt-3 px-4 py-2 rounded-full bg-teal-600 flex-row items-center gap-1.5')}
                  >
                    <RefreshCw size={14} color="#ffffff" />
                    <Text style={tw('text-xs font-bold text-white')}>{t('mobile.retry', 'Retry')}</Text>
                  </TouchableOpacity>
                )}
              </>
            ) : null}

            {/* Real Telemetry Strip */}
            {(latestBpLabel || latestHrLabel) && (
              <View style={tw('flex-row items-center gap-2 mt-4 flex-wrap justify-center z-10')}>
                {latestBpLabel && (
                  <View style={tw('flex-row items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-800/90 border border-slate-700')}>
                    <Activity size={13} color="#34d399" />
                    <Text style={tw('text-xs font-bold text-white')}>{latestBpLabel}</Text>
                  </View>
                )}
                {latestHrLabel && (
                  <View style={tw('flex-row items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-800/90 border border-slate-700')}>
                    <Activity size={13} color="#38bdf8" />
                    <Text style={tw('text-xs font-bold text-white')}>{latestHrLabel}</Text>
                  </View>
                )}
              </View>
            )}

            {canStart && (
              <TouchableOpacity
                disabled={isStartingSession}
                onPress={handleStartSession}
                style={tw('mt-4 px-5 py-3 rounded-2xl bg-emerald-600 flex-row items-center gap-2 z-10')}
              >
                {isStartingSession ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Play size={16} color="#ffffff" />
                )}
                <Text style={tw('text-sm font-bold text-white')}>
                  {t('mobile.start_consultation_now', 'Start Consultation Session')}
                </Text>
              </TouchableOpacity>
            )}

            {call.phase !== 'ended' &&
              call.phase !== 'error' &&
              call.phase !== 'idle' &&
              !call.isCaller &&
              call.callMode === 'video' &&
              !call.isCalleeCameraConfirmed && (
                <TouchableOpacity
                  disabled={call.isBusyAction}
                  onPress={() => void call.toggleCamera()}
                  style={tw('mt-3 px-4 py-2 rounded-full bg-teal-600 flex-row items-center gap-1.5 z-10')}
                >
                  <Video size={14} color="#ffffff" />
                  <Text style={tw('text-xs font-bold text-white')}>
                    {t('mobile.call_enable_my_camera', 'Turn On My Camera')}
                  </Text>
                </TouchableOpacity>
              )}

            {/* Quick Clinical Tools Row */}
            <View style={tw('flex-row flex-wrap justify-center gap-2 mt-5 z-10')}>
              <TouchableOpacity
                onPress={() => {
                  if (!enrollmentId) {
                    Toast.show({
                      type: 'info',
                      text1: t('mobile.no_active_program_for_ai', 'No active care program for pre-visit summary'),
                    });
                    return;
                  }
                  setIsAiSummaryVisible(true);
                }}
                style={tw('flex-row items-center gap-1.5 px-3 py-2 rounded-xl bg-violet-950/85 border border-violet-800')}
              >
                <BrainCircuit size={15} color="#c4b5fd" />
                <Text style={tw('text-xs font-semibold text-violet-200')}>
                  {t('mobile.ai_summary', 'AI Summary')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setIsChartVisible(true)}
                style={tw('flex-row items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-950/85 border border-sky-800')}
              >
                <LineChart size={15} color="#7dd3fc" />
                <Text style={tw('text-xs font-semibold text-sky-200')}>
                  {t('mobile.health_chart', 'Health Chart')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setIsAlertsVisible(true)}
                style={tw('flex-row items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-950/85 border border-amber-800')}
              >
                <AlertTriangle size={15} color="#fcd34d" />
                <Text style={tw('text-xs font-semibold text-amber-200')}>
                  {t('mobile.care_alerts', 'Alerts')}
                  {openAlertsCount > 0 ? ` (${openAlertsCount})` : ''}
                </Text>
              </TouchableOpacity>

              {sessionStatus === 'in_consultation' && (
                <TouchableOpacity
                  onPress={() => setIsCompleteModalVisible(true)}
                  style={tw('flex-row items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 border border-emerald-500')}
                >
                  <CheckCircle2 size={15} color="#ffffff" />
                  <Text style={tw('text-xs font-bold text-white')}>
                    {t('mobile.complete_session_btn', 'Complete Session')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Bottom Controls */}
          {call.phase === 'ended' ? (
            <View style={tw('mt-4 px-4 py-3.5 rounded-3xl bg-slate-900 border border-slate-800 flex-row items-center justify-between')}>
              <View style={tw('flex-row items-center gap-2')}>
                <ActivityIndicator size="small" color="#94a3b8" />
                <Text style={tw('text-xs font-semibold text-slate-300')}>
                  {t('mobile.call_closing_screen', 'Closing call room...')}
                </Text>
              </View>
              <TouchableOpacity
                onPress={exitToSafeScreen}
                style={tw('px-4 py-2 rounded-full bg-slate-800 border border-slate-700')}
              >
                <Text style={tw('text-xs font-bold text-white')}>
                  {t('mobile.close_room', 'Close Room')}
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={tw('mt-4 px-4 py-3.5 rounded-3xl bg-slate-900 border border-slate-800 flex-row items-center justify-around')}>
              <TouchableOpacity
                disabled={call.isBusyAction}
                onPress={call.toggleMute}
                style={tw(
                  `w-12 h-12 rounded-full items-center justify-center ${
                    call.isMuted ? 'bg-red-600' : 'bg-slate-800'
                  }`,
                )}
              >
                {call.isMuted ? <MicOff size={20} color="#ffffff" /> : <Mic size={20} color="#ffffff" />}
              </TouchableOpacity>

              {call.callMode === 'video' ? (
                <TouchableOpacity
                  disabled={call.isBusyAction}
                  onPress={() => void call.toggleCamera()}
                  style={tw(
                    `w-12 h-12 rounded-full items-center justify-center ${
                      call.isCameraOn ? 'bg-slate-800' : 'bg-red-600'
                    }`,
                  )}
                >
                  {call.isCameraOn ? <Video size={20} color="#ffffff" /> : <VideoOff size={20} color="#ffffff" />}
                </TouchableOpacity>
              ) : null}

              {call.callMode === 'video' && call.isCameraOn ? (
                <TouchableOpacity
                  disabled={call.isBusyAction}
                  onPress={call.switchCamera}
                  style={tw('w-12 h-12 rounded-full bg-slate-800 items-center justify-center')}
                >
                  <SwitchCamera size={19} color="#ffffff" />
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                disabled={call.isBusyAction}
                onPress={() => void handleLeaveCall()}
                style={tw('px-5 h-12 rounded-full bg-red-600 flex-row items-center justify-center gap-2')}
              >
                {call.isBusyAction ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <PhoneOff size={18} color="#ffffff" />
                )}
                <Text style={tw('text-xs font-bold text-white')}>
                  {call.phase === 'ringing'
                    ? t('mobile.call_cancel_btn', 'Cancel')
                    : t('mobile.leave_call', 'Leave Call')}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}

      {/* Clinical Notes Modal */}
      <Modal
        visible={isNotesModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setIsNotesModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={tw('flex-1 bg-black/60 justify-end')}
        >
          <View
            style={[
              tw('bg-white dark:bg-slate-900 rounded-t-3xl p-5 border-t border-slate-100 dark:border-slate-800'),
              {
                shadowColor: '#0f172a',
                shadowOffset: { width: 0, height: -2 },
                shadowOpacity: 0.12,
                shadowRadius: 12,
                elevation: 6,
              },
            ]}
          >
            <View style={tw('flex-row items-center justify-between mb-3')}>
              <Text style={tw('text-base font-bold text-slate-900 dark:text-white')}>
                {t('mobile.clinical_notes', 'Clinical Notes')}
              </Text>
              <TouchableOpacity onPress={() => setIsNotesModalVisible(false)}>
                <ChevronDown size={22} color="#94a3b8" />
              </TouchableOpacity>
            </View>
            <ScrollView style={tw('max-h-72')}>
              <TextInput
                value={clinicalNotes}
                onChangeText={setClinicalNotes}
                editable={!isClosed}
                multiline
                placeholder={t('mobile.clinical_notes_placeholder', 'Record symptoms, observations, and plan...')}
                placeholderTextColor={isDark ? '#64748b' : '#94a3b8'}
                style={tw(
                  'p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white min-h-[140px]',
                )}
                textAlignVertical="top"
              />
            </ScrollView>
            <View style={tw('flex-row justify-end gap-2 mt-4')}>
              <TouchableOpacity
                onPress={() => setIsNotesModalVisible(false)}
                style={tw('px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800')}
              >
                <Text style={tw('text-xs font-bold text-slate-600 dark:text-slate-300')}>
                  {t('mobile.close', 'Close')}
                </Text>
              </TouchableOpacity>
              {!isClosed && (
                <TouchableOpacity
                  disabled={isSavingNotes}
                  onPress={handleSaveNotes}
                  style={tw('px-4 py-2.5 rounded-xl bg-teal-600 flex-row items-center gap-1.5')}
                >
                  {isSavingNotes ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Save size={14} color="#ffffff" />
                  )}
                  <Text style={tw('text-xs font-bold text-white')}>{t('mobile.save', 'Save')}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
          <AppModalToast visible={isNotesModalVisible} />
        </KeyboardAvoidingView>
      </Modal>

      {/* Complete Session Confirmation Modal */}
      <Modal
        visible={isCompleteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!isEndingCall) setIsCompleteModalVisible(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={tw('flex-1 bg-black/60 justify-center px-5')}
        >
          <View style={tw('bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-100 dark:border-slate-800')}>
            <View style={tw('flex-row items-center gap-2.5 mb-2')}>
              <View style={tw('w-9 h-9 rounded-full bg-emerald-100 dark:bg-emerald-950/60 items-center justify-center')}>
                <CheckCircle2 size={18} color="#059669" />
              </View>
              <Text style={tw('text-base font-bold text-slate-900 dark:text-white flex-1')}>
                {t('mobile.complete_session_confirm_title', 'Complete Consultation?')}
              </Text>
            </View>
            <Text style={tw('text-xs text-slate-600 dark:text-slate-300 leading-5 mb-3')}>
              {t(
                'mobile.complete_session_confirm_desc',
                'Once completed, this consultation will close and chat will become read-only. If you only want to hang up video, tap Leave Call instead.',
              )}
            </Text>

            <Text style={tw('text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5')}>
              {t('mobile.clinical_notes', 'Clinical Notes')}
            </Text>
            <TextInput
              value={clinicalNotes}
              onChangeText={setClinicalNotes}
              multiline
              placeholder={t('mobile.clinical_notes_placeholder', 'Record symptoms, observations, and plan...')}
              placeholderTextColor={isDark ? '#64748b' : '#94a3b8'}
              style={tw(
                'p-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white min-h-[100px]',
              )}
              textAlignVertical="top"
            />

            <View style={tw('flex-row justify-end gap-2 mt-4')}>
              <TouchableOpacity
                disabled={isEndingCall}
                onPress={() => setIsCompleteModalVisible(false)}
                style={tw('px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800')}
              >
                <Text style={tw('text-xs font-bold text-slate-600 dark:text-slate-300')}>
                  {t('mobile.cancel', 'Cancel')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={isEndingCall}
                onPress={handleConfirmCompleteSession}
                style={tw('px-4 py-2.5 rounded-xl bg-emerald-600 flex-row items-center gap-1.5')}
              >
                {isEndingCall ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <CheckCircle2 size={14} color="#ffffff" />
                )}
                <Text style={tw('text-xs font-bold text-white')}>
                  {t('mobile.complete_session_btn', 'Complete Session')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
          <AppModalToast visible={isCompleteModalVisible} />
        </KeyboardAvoidingView>
      </Modal>

      <AiSummaryModal
        visible={isAiSummaryVisible}
        onClose={() => setIsAiSummaryVisible(false)}
        enrollmentId={enrollmentId}
        patientId={patientId}
        patientName={patientName}
        programName={programName}
        audience="doctor"
      />

      <HealthChartModal
        visible={isChartVisible}
        onClose={() => setIsChartVisible(false)}
        patientId={patientId}
        patientName={patientName}
      />

      <CareAlertsModal
        visible={isAlertsVisible}
        onClose={() => setIsAlertsVisible(false)}
        patientId={patientId}
        patientName={patientName}
        onChanged={loadCallContext}
      />
    </SafeAreaView>
  );
}

