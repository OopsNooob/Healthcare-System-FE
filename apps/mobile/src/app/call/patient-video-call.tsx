import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Image,
  StatusBar,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { RTCView } from 'react-native-webrtc';
import {
  ArrowLeft,
  Lock,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  SwitchCamera,
  Video,
  VideoOff,
} from 'lucide-react-native';
import Toast from 'react-native-toast-message';
import { tw, twInstance } from '@/tw';
import { useThemeContext } from '@/context/ThemeContext';
import { useSafeRouter as useRouter } from '@/utils/useSafeRouter';
import { Skeleton } from '@/components/ui/Skeleton';
import { extractApiErrorMessage } from '@/utils/apiError';
import { evaluateConsultationAccess } from '@/utils/consultationAccess';
import { useConsultationCall } from '@/hooks/useConsultationCall';
import {
  connectConsultationsSocket,
  consultationsSocket,
  mobileApi,
  SOCKET_EVENTS,
  useSharedAuthStore,
  type FeTypes,
} from '@repo/shared-hooks';

function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export default function PatientVideoCallScreen() {
  const { t } = useTranslation();
  const { isDark } = useThemeContext();
  const router = useRouter();
  const params = useLocalSearchParams<{
    consultationId?: string;
    doctorId?: string;
    callId?: string;
    launchId?: string;
    mode?: string;
    isCaller?: string;
  }>();
  const consultationId = String(params.consultationId ?? '');
  const initialMode: FeTypes.RtcCallMode = params.mode === 'audio' ? 'audio' : 'video';
  const isCallerParam = params.isCaller === '0' ? false : true;

  const token = useSharedAuthStore((s) => s.token);
  const authUser = useSharedAuthStore((s) => s.user);

  const [isFocused, setIsFocused] = useState(false);
  const [focusCycle, setFocusCycle] = useState(0);
  const isFocusedRef = useRef(false);
  isFocusedRef.current = isFocused;
  const doctorIdParamRef = useRef(params.doctorId || '');
  doctorIdParamRef.current = params.doctorId || '';
  const hasAutoClosedRef = useRef(false);
  const endedToastShownRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [refreshingSession, setRefreshingSession] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [doctorId, setDoctorId] = useState(params.doctorId || '');
  const [doctorName, setDoctorName] = useState('');
  const [doctorAvatar, setDoctorAvatar] = useState('');
  const [mode, setMode] = useState<string>('');
  const [requestStatus, setRequestStatus] = useState<string>('');
  const [sessionStatus, setSessionStatus] = useState<string>('');
  const [queueJoinedAt, setQueueJoinedAt] = useState<string | null>(null);
  const [calledAt, setCalledAt] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      hasAutoClosedRef.current = false;
      endedToastShownRef.current = false;
      setIsFocused(true);
      setIsLoaded(false);
      setLoading(true);
      setMode('');
      setRequestStatus('');
      setSessionStatus('');
      setQueueJoinedAt(null);
      setCalledAt(null);
      setDoctorId(doctorIdParamRef.current);
      setDoctorName('');
      setDoctorAvatar('');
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
      router.replace('/(patient)/appointments');
    }
  }, [router]);

  const loadSession = useCallback(
    async (silent = false) => {
      if (!consultationId) {
        setLoading(false);
        return;
      }
      if (silent) {
        setRefreshingSession(true);
      } else {
        setLoading(true);
      }
      try {
        const res = await mobileApi.consultationsFindOne({
          params: { id: consultationId },
        });
        if (!isFocusedRef.current) return;
        const data = (res?.data ?? {}) as Record<string, unknown>;
        const resolvedMode = String(data.mode ?? '');
        const resolvedReq = String(data.requestStatus ?? '');
        const resolvedSes = String(data.sessionStatus ?? '');
        const resolvedQueueJoined =
          typeof data.queueJoinedAt === 'string' ? data.queueJoinedAt : null;
        const resolvedCalledAt = typeof data.calledAt === 'string' ? data.calledAt : null;

        setMode(resolvedMode);
        setRequestStatus(resolvedReq);
        setSessionStatus(resolvedSes);
        setQueueJoinedAt(resolvedQueueJoined);
        setCalledAt(resolvedCalledAt);
        setIsLoaded(true);

        const docRaw = data.doctorId;
        let docIdStr = params.doctorId || '';
        let resolvedName = '';
        if (docRaw && typeof docRaw === 'object') {
          const dObj = docRaw as Record<string, unknown>;
          docIdStr = String(dObj._id ?? dObj.id ?? docIdStr);
          resolvedName = String(dObj.fullName ?? '');
          setDoctorName(resolvedName);
          setDoctorAvatar(String(dObj.avatarUrl ?? ''));
        } else {
          docIdStr = String(docRaw ?? docIdStr);
        }

        if (docIdStr) {
          setDoctorId(docIdStr);
          if (!resolvedName) {
            const docUser = (await mobileApi
              .usersFindOne({ params: { id: docIdStr } })
              .catch(() => null)) as unknown as Record<string, unknown> | null;
            if (!isFocusedRef.current) return;
            if (docUser) {
              setDoctorName(String(docUser.fullName ?? ''));
              setDoctorAvatar(String(docUser.avatarUrl ?? ''));
            }
          }
        }

        const accessCheck = evaluateConsultationAccess({
          mode: resolvedMode,
          requestStatus: resolvedReq,
          sessionStatus: resolvedSes,
          queueJoinedAt: resolvedQueueJoined,
          calledAt: resolvedCalledAt,
        });
        if (accessCheck.isAccepted && !accessCheck.isClosed && accessCheck.isWaiting) {
          await mobileApi
            .consultationsRecordWaitingRoomPresence({ params: { id: consultationId } })
            .catch(() => null);
        }
      } catch (err) {
        if (!isFocusedRef.current) return;
        Toast.show({
          type: 'error',
          text1: t('mobile.error_generic', 'Unable to join consultation'),
          text2: extractApiErrorMessage(err),
        });
      } finally {
        if (isFocusedRef.current) {
          setLoading(false);
          setRefreshingSession(false);
        }
      }
    },
    [consultationId, params.doctorId, t],
  );

  useEffect(() => {
    if (!isFocused) return;
    void loadSession(false);
  }, [focusCycle, isFocused, loadSession]);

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
    role: 'patient',
    isCallerParam,
    enabled: Boolean(isFocused && consultationId && isVideoAllowed),
    active: isFocused,
  });

  const cancelCallRef = useRef(call.cancelOrEndCall);
  cancelCallRef.current = call.cancelOrEndCall;

  useEffect(() => {
    if (!isFocused || !consultationId) return;
    if (token) {
      void connectConsultationsSocket(token);
    }

    const heartbeatInterval = setInterval(() => {
      if (loading) return;
      if (access.isWaiting && access.isAccepted && !access.isClosed) {
        void mobileApi
          .consultationsRecordWaitingRoomPresence({
            params: { id: consultationId },
          })
          .catch(() => null);
      }
      if (isVideoAllowed && access.isInConsultation) {
        consultationsSocket.emit(SOCKET_EVENTS.CONSULTATION_HEARTBEAT, {
          consultationId,
        });
      }
    }, 25_000);

    const onConsultationChanged = (payload: FeTypes.RealtimeConsultationChanged) => {
      if (!isFocusedRef.current || hasAutoClosedRef.current) return;
      if (payload?.consultationId && payload.consultationId !== consultationId) return;
      if (
        payload?.action === 'completed' ||
        payload?.action === 'cancelled' ||
        payload?.action === 'no_show'
      ) {
        hasAutoClosedRef.current = true;
        endedToastShownRef.current = true;
        void cancelCallRef.current();
        Toast.show({
          type: 'info',
          text1: t('mobile.consultation_ended', 'Consultation ended'),
        });
        exitToSafeScreen();
        return;
      }
      void loadSession(true);
    };

    const onQueueCalled = () => {
      if (!isFocusedRef.current) return;
      void loadSession(true);
    };

    consultationsSocket.on(SOCKET_EVENTS.CONSULTATIONS_CHANGED, onConsultationChanged);
    consultationsSocket.on(SOCKET_EVENTS.QUEUE_CALLED, onQueueCalled);
    return () => {
      clearInterval(heartbeatInterval);
      consultationsSocket.off(SOCKET_EVENTS.CONSULTATIONS_CHANGED, onConsultationChanged);
      consultationsSocket.off(SOCKET_EVENTS.QUEUE_CALLED, onQueueCalled);
    };
  }, [
    access.isAccepted,
    access.isClosed,
    access.isInConsultation,
    access.isWaiting,
    consultationId,
    exitToSafeScreen,
    isFocused,
    isVideoAllowed,
    loadSession,
    loading,
    t,
    token,
  ]);

  useEffect(() => {
    if (!isFocused || call.phase !== 'ended') return;
    if (!endedToastShownRef.current) {
      endedToastShownRef.current = true;
      Toast.show({
        type: 'info',
        text1: call.endReason || t('mobile.call_ended', 'Call ended'),
      });
    }
    if (hasAutoClosedRef.current) return;
    const timer = setTimeout(() => {
      if (!hasAutoClosedRef.current && isFocusedRef.current) {
        hasAutoClosedRef.current = true;
        exitToSafeScreen();
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [call.endReason, call.phase, exitToSafeScreen, isFocused, t]);

  const handleHangup = async () => {
    if (call.isBusyAction) return;
    hasAutoClosedRef.current = true;
    endedToastShownRef.current = true;
    await call.cancelOrEndCall();
    exitToSafeScreen();
  };

  const displayDoctorName = doctorName || t('mobile.specialist_doctor', 'Specialist Doctor');
  const patientName = authUser?.name || t('mobile.you', 'You');
  const lockedReasonMessage =
    access.callLockReason === 'waiting_start'
      ? t(
          'mobile.call_locked_waiting_start_patient',
          'The doctor has not started the consultation session yet. Video and audio calls unlock as soon as the session starts.',
        )
      : access.chatLockReason === 'pending'
        ? t(
            'mobile.chat_locked_pending_patient',
            'Waiting for the doctor to accept your request. Chat and video call unlock once accepted.',
          )
        : access.chatLockReason === 'scheduled_not_checked_in'
          ? t(
              'mobile.chat_locked_scheduled_not_checked_in_patient',
              'You have not checked in for this appointment yet. Check in during the window and wait for the doctor to call you to unlock chat and video.',
            )
          : access.chatLockReason === 'scheduled_waiting_call'
            ? t(
                'mobile.chat_locked_scheduled_waiting_call_patient',
                'You are in the waiting queue. Chat and video call will unlock once the doctor calls your turn.',
              )
            : t(
                'mobile.consultation_chat_readonly',
                'This consultation is closed. History is read-only.',
              );

  if (!loading && (!consultationId || (isLoaded && !isVideoAllowed))) {
    return (
      <SafeAreaView style={tw('flex-1 bg-slate-50 dark:bg-slate-950 items-center justify-center px-8')}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <View style={tw('w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-500/40 items-center justify-center')}>
          <Lock size={28} color="#d97706" />
        </View>
        <Text style={tw('text-lg font-bold text-slate-900 dark:text-white mt-4 text-center')}>
          {t('mobile.video_room_locked_title', 'Video room not ready yet')}
        </Text>
        <Text style={tw('text-xs text-slate-600 dark:text-slate-300 mt-2 text-center leading-5')}>
          {!consultationId
            ? t('mobile.missing_consultation_id', 'Missing consultation identifier')
            : lockedReasonMessage}
        </Text>
        <View style={tw('flex-row gap-3 mt-6')}>
          {Boolean(consultationId) && (
            <TouchableOpacity
              disabled={refreshingSession}
              onPress={() => void loadSession(true)}
              style={tw('px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex-row items-center gap-2')}
            >
              {refreshingSession ? (
                <ActivityIndicator size="small" color={twInstance.color('text-slate-700')} />
              ) : (
                <RefreshCw size={15} color={twInstance.color('text-slate-700 dark:text-slate-200')} />
              )}
              <Text style={tw('text-sm font-semibold text-slate-700 dark:text-slate-200')}>
                {t('mobile.refresh', 'Refresh')}
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={exitToSafeScreen}
            style={tw('px-5 py-2.5 rounded-xl bg-brand flex-row items-center gap-2')}
          >
            <ArrowLeft size={16} color="#0f172a" />
            <Text style={tw('text-sm font-bold text-slate-900')}>{t('mobile.back', 'Back')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const showRemoteVideoStream =
    call.callMode === 'video' && call.hasRemoteVideo && Boolean(call.remoteStreamUrl);
  const showLocalPipStream =
    call.callMode === 'video' && call.hasLocalVideo && call.isCameraOn && Boolean(call.localStreamUrl);

  const statusLabel = (() => {
    switch (call.phase) {
      case 'creating':
        return t('mobile.call_creating', 'Starting call...');
      case 'ringing':
        return `${t('mobile.call_ringing', 'Ringing')} (${call.remainingRingSeconds}s)`;
      case 'joining':
        return t('mobile.call_joining', 'Joining call room...');
      case 'waiting_peer':
        return t('mobile.waiting_for_doctor_video', 'Waiting for doctor to connect...');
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
        return t('mobile.waiting_for_doctor_video', 'Waiting in consultation room...');
    }
  })();

  const isAudioStage = call.callMode === 'audio' && !showRemoteVideoStream;

  return (
    <View style={tw(isAudioStage ? 'flex-1 bg-slate-50 dark:bg-slate-950' : 'flex-1 bg-slate-950')}>
      <StatusBar barStyle={isAudioStage && !isDark ? 'dark-content' : 'light-content'} />

      {/* Remote Stage */}
      <View
        style={tw(
          isAudioStage
            ? 'w-full h-full bg-slate-50 dark:bg-slate-950 items-center justify-center'
            : 'w-full h-full bg-slate-900 items-center justify-center',
        )}
      >
        {loading ? (
          <View style={tw('items-center gap-4')}>
            <Skeleton className="w-28 h-28 rounded-full" />
            <Skeleton className="w-40 h-5 rounded" />
          </View>
        ) : showRemoteVideoStream ? (
          <RTCView
            streamURL={call.remoteStreamUrl ?? undefined}
            objectFit="cover"
            zOrder={0}
            style={tw('w-full h-full')}
          />
        ) : (
          <View style={tw('items-center px-6')}>
            {doctorAvatar ? (
              <Image
                source={{ uri: doctorAvatar }}
                style={tw('w-32 h-32 rounded-full border-4 border-brand/50 mb-4 bg-slate-200 dark:bg-slate-800')}
              />
            ) : (
              <View
                style={tw(
                  'w-32 h-32 rounded-full border-4 border-brand/50 mb-4 bg-slate-200 dark:bg-slate-800 items-center justify-center',
                )}
              >
                <Text style={tw('text-3xl font-bold text-slate-800 dark:text-white')}>
                  {getInitials(displayDoctorName)}
                </Text>
              </View>
            )}

            {call.callMode === 'audio' ? (
              <View style={tw('flex-row items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 mb-2')}>
                <Phone size={12} color="#059669" />
                <Text style={tw('text-xs font-bold text-emerald-700 dark:text-emerald-300')}>
                  {t('mobile.call_mode_audio', 'Audio Call')}
                </Text>
              </View>
            ) : null}

            <Text
              style={tw(
                `text-xl font-bold text-center ${
                  isAudioStage ? 'text-slate-900 dark:text-white' : 'text-white'
                }`,
              )}
            >
              {displayDoctorName}
            </Text>
            <Text
              style={tw(
                `text-sm mt-1.5 text-center ${
                  call.phase === 'error'
                    ? 'text-rose-500'
                    : isAudioStage
                      ? 'text-slate-500 dark:text-slate-400'
                      : 'text-slate-300'
                }`,
              )}
            >
              {statusLabel}
            </Text>

            {call.phase === 'error' && (
              <TouchableOpacity
                disabled={call.isBusyAction}
                onPress={call.retryConnection}
                style={tw('mt-4 px-5 py-2.5 rounded-full bg-brand flex-row items-center gap-2')}
              >
                <RefreshCw size={15} color="#0f172a" />
                <Text style={tw('text-xs font-bold text-slate-900')}>
                  {t('mobile.retry', 'Retry')}
                </Text>
              </TouchableOpacity>
            )}

            {call.phase === 'ended' && (
              <TouchableOpacity
                onPress={exitToSafeScreen}
                style={tw('mt-4 px-5 py-2.5 rounded-full bg-slate-800 dark:bg-slate-700 flex-row items-center gap-2')}
              >
                <ArrowLeft size={15} color="#ffffff" />
                <Text style={tw('text-xs font-bold text-white')}>
                  {t('mobile.back', 'Back')}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>

      <SafeAreaView style={tw('absolute inset-0 justify-between pointer-events-box-none')}>
        {/* Top Overlay */}
        <View style={tw('p-5 flex-row justify-between items-start')}>
          <View
            style={tw(
              isAudioStage
                ? 'bg-white/90 dark:bg-slate-900/90 px-4 py-2 rounded-2xl border border-slate-200 dark:border-slate-800'
                : 'bg-black/55 px-4 py-2 rounded-2xl border border-white/15',
            )}
          >
            <Text
              style={tw(
                `font-bold text-base ${isAudioStage ? 'text-slate-900 dark:text-white' : 'text-white'}`,
              )}
            >
              {displayDoctorName}
            </Text>
            <View style={tw('flex-row items-center mt-1 gap-2')}>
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
                  `text-xs font-medium ${
                    isAudioStage ? 'text-slate-600 dark:text-slate-300' : 'text-slate-200'
                  }`,
                )}
              >
                {call.phase === 'connected' ? formatElapsed(call.elapsedSeconds) : statusLabel}
              </Text>
            </View>
          </View>

          {/* Local Camera Tile (Video mode only) */}
          {call.callMode === 'video' ? (
            <View style={tw('w-28 h-36 bg-white/30 p-0.5 items-center justify-center')}>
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
                  <View style={tw('items-center px-2')}>
                    <VideoOff color="#94a3b8" size={22} />
                    <Text style={tw('text-[10px] text-slate-300 mt-1 text-center font-medium')}>
                      {!call.isCaller && !call.isCalleeCameraConfirmed
                        ? call.canEnableCamera
                          ? t('mobile.call_tap_camera_prompt', 'Tap camera to turn on')
                          : t('mobile.call_waiting_connection_short', 'Connecting...')
                        : t('mobile.camera_off', 'Camera off')}
                    </Text>
                    <Text style={tw('text-[10px] text-slate-400 mt-0.5')}>
                      {getInitials(patientName)}
                    </Text>
                  </View>
                )}
              </View>
            </View>
          ) : null}
        </View>

        {/* Bottom Controls */}
        <View style={tw('pb-8 px-5 gap-3')}>
          {call.canEnableCamera &&
            !call.isCaller &&
            !call.isCalleeCameraConfirmed && (
              <TouchableOpacity
                disabled={call.isBusyAction}
                onPress={() => void call.toggleCamera()}
                style={tw('self-center px-4 py-2 rounded-full bg-brand flex-row items-center gap-2')}
              >
                <Video size={14} color="#0f172a" />
                <Text style={tw('text-xs font-bold text-slate-900')}>
                  {t('mobile.call_enable_my_camera', 'Turn On My Camera')}
                </Text>
              </TouchableOpacity>
            )}

          {call.phase === 'ended' ? (
            <View
              style={tw(
                'bg-slate-900/90 border border-white/10 rounded-full py-3 px-5 flex-row justify-center items-center gap-2 self-center',
              )}
            >
              <ActivityIndicator size="small" color="#94a3b8" />
              <Text style={tw('text-xs font-semibold text-slate-300')}>
                {t('mobile.call_closing_screen', 'Closing call room...')}
              </Text>
            </View>
          ) : (
            <View
              style={tw(
                'bg-slate-900/90 border border-white/10 rounded-full py-3.5 px-5 flex-row justify-between items-center',
              )}
            >
              <TouchableOpacity
                disabled={call.isBusyAction}
                style={tw(
                  `w-12 h-12 rounded-full items-center justify-center ${
                    call.isMuted ? 'bg-red-500' : 'bg-slate-800'
                  }`,
                )}
                onPress={call.toggleMute}
              >
                {call.isMuted ? <MicOff color="#ffffff" size={22} /> : <Mic color="#ffffff" size={22} />}
              </TouchableOpacity>

              {call.callMode === 'video' ? (
                <TouchableOpacity
                  disabled={call.isBusyAction || !call.canToggleCamera}
                  style={tw(
                    `w-12 h-12 rounded-full items-center justify-center ${
                      call.isCameraOn ? 'bg-slate-800' : 'bg-red-500'
                    } ${!call.canToggleCamera ? 'opacity-50' : ''}`,
                  )}
                  onPress={() => void call.toggleCamera()}
                >
                  {call.isCameraOn ? (
                    <Video color="#ffffff" size={22} />
                  ) : (
                    <VideoOff color="#ffffff" size={22} />
                  )}
                </TouchableOpacity>
              ) : null}

              {call.callMode === 'video' && call.isCameraOn ? (
                <TouchableOpacity
                  disabled={call.isBusyAction}
                  style={tw('w-12 h-12 rounded-full bg-slate-800 items-center justify-center')}
                  onPress={call.switchCamera}
                >
                  <SwitchCamera color="#ffffff" size={21} />
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                disabled={call.isBusyAction}
                style={[
                  tw('w-14 h-14 bg-red-500 items-center justify-center'),
                  { borderRadius: 28 },
                ]}
                onPress={() => void handleHangup()}
              >
                {call.isBusyAction ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <PhoneOff color="#ffffff" size={24} />
                )}
              </TouchableOpacity>
            </View>
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

