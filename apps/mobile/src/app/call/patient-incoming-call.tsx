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
import Toast from 'react-native-toast-message';
import { extractApiErrorContext } from '@healthcare/api-client';
import { MessageCircle, Phone, PhoneIncoming, PhoneOff, Video } from 'lucide-react-native';
import {
  connectConsultationsSocket,
  consultationsSocket,
  mobileApi,
  SOCKET_EVENTS,
  useSharedAuthStore,
  type FeTypes,
} from '@repo/shared-hooks';
import { tw, twInstance } from '@/tw';
import { useThemeContext } from '@/context/ThemeContext';
import { useSafeRouter as useRouter } from '@/utils/useSafeRouter';
import { extractApiErrorMessage } from '@/utils/apiError';
import { unwrapCallInvitationResponse } from '@/hooks/useConsultationCall';
import { useIncomingCallRinger } from '@/hooks/useIncomingCallRinger';
import { stopIncomingCallRinging } from '@/services/incomingCallRinger';
import { Skeleton } from '@/components/ui/Skeleton';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export default function PatientIncomingCallScreen() {
  const { t } = useTranslation();
  const { isDark } = useThemeContext();
  const router = useRouter();
  const token = useSharedAuthStore((s) => s.token);
  const params = useLocalSearchParams<{
    consultationId?: string;
    doctorId?: string;
    callId?: string;
    mode?: string;
    fromPush?: string;
    callerName?: string;
    specialty?: string;
    avatarUrl?: string;
  }>();

  const [consultationId, setConsultationId] = useState(String(params.consultationId ?? ''));
  const [callId, setCallId] = useState(String(params.callId ?? ''));
  const [callMode, setCallMode] = useState<FeTypes.RtcCallMode>(
    params.mode === 'audio' ? 'audio' : 'video',
  );
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(30);
  const [callerName, setCallerName] = useState(params.callerName || '');
  const [specialty, setSpecialty] = useState(params.specialty || '');
  const [avatarUrl, setAvatarUrl] = useState(params.avatarUrl || '');
  const [resolvedDoctorId, setResolvedDoctorId] = useState(params.doctorId || '');
  const [isLoading, setIsLoading] = useState(Boolean(params.callId || params.consultationId));
  const [isBusy, setIsBusy] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [focusCycle, setFocusCycle] = useState(0);

  const isFocusedRef = useRef(false);
  isFocusedRef.current = isFocused;
  const dismissedRef = useRef(false);
  const reconcilingExpiryRef = useRef(false);

  const shouldRing = isFocused && !isLoading && !isBusy && Boolean(callId || consultationId);
  const { stopImmediately: stopRinger } = useIncomingCallRinger(shouldRing);

  const dismissCallScreen = useCallback(() => {
    stopRinger();
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    setIsBusy(false);
    if (router.canDismiss()) {
      router.dismiss();
    } else {
      router.replace('/(patient)/appointments');
    }
  }, [router, stopRinger]);

  useFocusEffect(
    useCallback(() => {
      isFocusedRef.current = true;
      dismissedRef.current = false;
      reconcilingExpiryRef.current = false;
      setIsBusy(false);
      setIsFocused(true);
      setFocusCycle((c) => c + 1);

      return () => {
        stopIncomingCallRinging();
        isFocusedRef.current = false;
        reconcilingExpiryRef.current = false;
        setIsFocused(false);
        setIsBusy(false);
        setExpiresAt(null);
        setRemainingSeconds(30);
      };
    }, []),
  );

  useEffect(() => {
    if (!isFocused) return;
    let active = true;

    const nextConsultationId = String(params.consultationId ?? '');
    const nextCallId = String(params.callId ?? '');
    const nextDoctorId = String(params.doctorId ?? '');
    const nextMode: FeTypes.RtcCallMode = params.mode === 'audio' ? 'audio' : 'video';
    const initialCallerName = params.callerName || '';

    setConsultationId(nextConsultationId);
    setCallId(nextCallId);
    setCallMode(nextMode);
    setExpiresAt(null);
    setRemainingSeconds(30);
    setCallerName(initialCallerName);
    setSpecialty(params.specialty || '');
    setAvatarUrl(params.avatarUrl || '');
    setResolvedDoctorId(nextDoctorId);
    reconcilingExpiryRef.current = false;

    if (!nextCallId && !nextConsultationId) {
      setIsLoading(false);
      dismissCallScreen();
      return;
    }

    setIsLoading(true);

    const hydrate = async () => {
      try {
        let inv: FeTypes.RtcCallInvitation | null = null;

        if (nextCallId && (params.fromPush === '1' || !nextConsultationId)) {
          const res = await mobileApi
            .callInvitationsGetFromPush({ params: { callId: nextCallId } })
            .catch(() => null);
          inv = unwrapCallInvitationResponse(res);
        } else if (nextCallId && nextConsultationId) {
          const res = await mobileApi
            .callInvitationsGet({
              params: { id: nextConsultationId, callId: nextCallId },
            })
            .catch(() => null);
          inv = unwrapCallInvitationResponse(res);
        } else if (nextConsultationId) {
          const res = await mobileApi
            .callInvitationsGetActive({ params: { id: nextConsultationId } })
            .catch(() => null);
          inv = unwrapCallInvitationResponse(res);
        }

        if (!active || !isFocusedRef.current) return;

        if (!inv) {
          Toast.show({
            type: 'info',
            text1: t('mobile.call_status_ended', 'Call has ended.'),
          });
          dismissCallScreen();
          return;
        }

        setCallId(inv.id);
        setConsultationId(inv.consultationId);
        setCallMode(inv.mode);
        setExpiresAt(inv.expiresAt);
        let resolvedName = initialCallerName || inv.callerName || '';
        if (inv.callerName) setCallerName((prev) => prev || inv.callerName || '');
        const activeConsultationId = inv.consultationId;

        if (inv.status !== 'ringing') {
          Toast.show({
            type: 'info',
            text1: t(`mobile.call_status_${inv.status}`, {
              defaultValue: 'Call invitation is no longer ringing.',
            }),
          });
          dismissCallScreen();
          return;
        }

        let docId = nextDoctorId;
        if (activeConsultationId && !docId) {
          const cRes = await mobileApi
            .consultationsFindOne({ params: { id: activeConsultationId } })
            .catch(() => null);
          if (!active || !isFocusedRef.current) return;
          const data = (cRes?.data ?? {}) as Record<string, unknown>;
          const dRaw = data.doctorId;
          if (dRaw && typeof dRaw === 'object') {
            const dObj = dRaw as Record<string, unknown>;
            const dp = (dObj.doctorProfile ?? {}) as Record<string, unknown>;
            const fetchedName = String(dObj.fullName ?? '');
            if (fetchedName) resolvedName = resolvedName || fetchedName;
            setCallerName((prev) => prev || fetchedName);
            setSpecialty((prev) => prev || String(dp.specialty ?? ''));
            setAvatarUrl((prev) => prev || String(dObj.avatarUrl ?? ''));
            docId = String(dObj._id ?? dObj.id ?? '');
          } else {
            docId = String(dRaw ?? '');
          }
        }

        if (docId && active && isFocusedRef.current) {
          setResolvedDoctorId(docId);
          if (!resolvedName) {
            const u = (await mobileApi
              .usersFindOne({ params: { id: docId } })
              .catch(() => null)) as Record<string, unknown> | null;
            if (u && active && isFocusedRef.current) {
              const dp = (u.doctorProfile ?? {}) as Record<string, unknown>;
              setCallerName((prev) => prev || String(u.fullName ?? ''));
              setSpecialty((prev) => prev || String(dp.specialty ?? ''));
              setAvatarUrl((prev) => prev || String(u.avatarUrl ?? ''));
            }
          }
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void hydrate();
    return () => {
      active = false;
    };
  }, [
    dismissCallScreen,
    focusCycle,
    isFocused,
    params.avatarUrl,
    params.callId,
    params.callerName,
    params.consultationId,
    params.doctorId,
    params.fromPush,
    params.mode,
    params.specialty,
    t,
  ]);

  useEffect(() => {
    if (!isFocused || !expiresAt) return;
    let active = true;
    const expiresAtMs = new Date(expiresAt).getTime();

    const reconcileOnExpiry = async () => {
      if (reconcilingExpiryRef.current) return;
      reconcilingExpiryRef.current = true;
      try {
        let latest: FeTypes.RtcCallInvitation | null = null;
        if (callId && (params.fromPush === '1' || !consultationId)) {
          const res = await mobileApi
            .callInvitationsGetFromPush({ params: { callId } })
            .catch(() => null);
          latest = unwrapCallInvitationResponse(res);
        } else if (callId && consultationId) {
          const res = await mobileApi
            .callInvitationsGet({ params: { id: consultationId, callId } })
            .catch(() => null);
          latest = unwrapCallInvitationResponse(res);
        } else if (consultationId) {
          const res = await mobileApi
            .callInvitationsGetActive({ params: { id: consultationId } })
            .catch(() => null);
          latest = unwrapCallInvitationResponse(res);
        }

        if (!active || !isFocusedRef.current || dismissedRef.current) return;

        if (latest && latest.status === 'ringing') {
          setExpiresAt(latest.expiresAt);
          setTimeout(() => {
            reconcilingExpiryRef.current = false;
          }, 1500);
          return;
        }

        Toast.show({
          type: 'info',
          text1: t(
            latest ? `mobile.call_status_${latest.status}` : 'mobile.call_status_expired',
            { defaultValue: 'Call invitation expired.' },
          ),
        });
        dismissCallScreen();
      } catch {
        if (!active || !isFocusedRef.current || dismissedRef.current) return;
        if (Date.now() >= expiresAtMs) {
          Toast.show({
            type: 'info',
            text1: t('mobile.call_status_expired', 'Call invitation expired.'),
          });
          dismissCallScreen();
        }
      }
    };

    const updateCountdown = () => {
      const diff = Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000));
      setRemainingSeconds(diff);
      if (diff === 0) {
        void reconcileOnExpiry();
      }
    };
    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [
    callId,
    consultationId,
    dismissCallScreen,
    expiresAt,
    isFocused,
    params.fromPush,
    t,
  ]);

  useEffect(() => {
    if (!isFocused) return;
    if (token && !consultationsSocket.connected) {
      void connectConsultationsSocket(token).catch(() => {});
    }
    const handleChanged = (evt: FeTypes.RtcCallInvitationChanged) => {
      if (!isFocusedRef.current || dismissedRef.current || !evt) return;
      if (callId && evt.callId !== callId) return;
      if (consultationId && evt.consultationId !== consultationId) return;
      if (
        evt.status === 'cancelled' ||
        evt.status === 'expired' ||
        evt.status === 'rejected' ||
        evt.status === 'ended' ||
        evt.status === 'accepted'
      ) {
        Toast.show({
          type: 'info',
          text1: t(`mobile.call_status_${evt.status}`, {
            defaultValue: 'Call invitation state changed.',
          }),
        });
        dismissCallScreen();
      }
    };

    const sock = consultationsSocket as unknown as {
      on: (e: string, cb: (p: FeTypes.RtcCallInvitationChanged) => void) => void;
      off: (e: string, cb: (p: FeTypes.RtcCallInvitationChanged) => void) => void;
    };
    sock.on(SOCKET_EVENTS.CALL_INVITATION_CHANGED, handleChanged);
    return () => {
      sock.off(SOCKET_EVENTS.CALL_INVITATION_CHANGED, handleChanged);
    };
  }, [callId, consultationId, dismissCallScreen, isFocused, t, token]);

  const handleDecline = async () => {
    stopRinger();
    if (isBusy) return;
    setIsBusy(true);
    try {
      if (consultationId && callId) {
        await mobileApi
          .callInvitationsAct({
            params: { id: consultationId, callId },
            body: { action: 'reject' },
          })
          .catch((err) => {
            const ctx = extractApiErrorContext(err);
            if (
              ctx.code !== 'CALL_STATE_CHANGED' &&
              ctx.code !== 'CALL_INVITATION_EXPIRED' &&
              ctx.code !== 'CALL_NOT_FOUND'
            ) {
              throw err;
            }
          });
      }
      dismissCallScreen();
    } catch (err) {
      Toast.show({ type: 'error', text1: extractApiErrorMessage(err) });
      setIsBusy(false);
    }
  };

  const handleAccept = async () => {
    stopRinger();
    if (isBusy || isLoading) return;
    if (!consultationId) {
      dismissCallScreen();
      return;
    }
    setIsBusy(true);
    try {
      let acceptedMode = callMode;
      if (callId) {
        const res = await mobileApi.callInvitationsAct({
          params: { id: consultationId, callId },
          body: { action: 'accept' },
        });
        const updated = unwrapCallInvitationResponse(res);
        if (updated?.mode) acceptedMode = updated.mode;
      }

      dismissedRef.current = true;
      setIsBusy(false);
      router.replace({
        pathname: '/call/patient-video-call',
        params: {
          consultationId,
          ...(resolvedDoctorId ? { doctorId: resolvedDoctorId } : {}),
          ...(callId ? { callId } : {}),
          mode: acceptedMode,
          isCaller: '0',
        },
      });
    } catch (err) {
      const ctx = extractApiErrorContext(err);
      if (
        [
          'CALL_ALREADY_ACCEPTED',
          'CALL_INVITATION_EXPIRED',
          'CALL_STATE_CHANGED',
          'CALL_NOT_FOUND',
          'CALL_ACTION_NOT_ALLOWED',
          'CALL_NOT_AUTHORIZED',
        ].includes(ctx.code ?? '') ||
        [403, 404, 409].includes(ctx.status ?? 0)
      ) {
        Toast.show({ type: 'info', text1: extractApiErrorMessage(err) });
        dismissCallScreen();
        return;
      }
      Toast.show({ type: 'error', text1: extractApiErrorMessage(err) });
      setIsBusy(false);
    }
  };

  const displayName = callerName || t('mobile.specialist_doctor', 'Specialist Doctor');
  const displaySubtitle =
    specialty ||
    (callMode === 'audio'
      ? t('mobile.audio_consultation', 'Audio Consultation')
      : t('mobile.video_consultation', 'Video Consultation'));

  return (
    <SafeAreaView
      style={tw('flex-1 bg-slate-50 dark:bg-slate-950 justify-between items-center py-12 px-8')}
    >
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      <View style={tw('items-center mt-6 w-full')}>
        <View
          style={tw(
            'flex-row items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-2 rounded-full mb-8',
          )}
        >
          <PhoneIncoming color="#65a30d" size={16} />
          <Text style={tw('text-slate-700 dark:text-slate-200 font-bold text-xs tracking-wider uppercase')}>
            {callMode === 'audio'
              ? t('mobile.incoming_audio_call', 'Incoming Audio Call')
              : t('mobile.incoming_video_call', 'Incoming Video Call')}
          </Text>
          {expiresAt ? (
            <View style={tw('ml-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40')}>
              <Text style={tw('text-[11px] font-bold text-amber-700 dark:text-amber-300')}>
                {remainingSeconds}s
              </Text>
            </View>
          ) : null}
        </View>

        {isLoading ? (
          <View style={tw('items-center gap-4 mt-4')}>
            <Skeleton className="w-36 h-36 rounded-full" />
            <Skeleton className="w-48 h-7 rounded-xl" />
            <Skeleton className="w-36 h-5 rounded-xl" />
          </View>
        ) : (
          <>
            <View
              style={tw(
                'w-36 h-36 rounded-full border-4 border-brand/40 p-1 items-center justify-center mb-6 bg-white dark:bg-slate-900',
              )}
            >
              {avatarUrl ? (
                <Image
                  source={{ uri: avatarUrl }}
                  style={tw('w-full h-full rounded-full bg-slate-200 dark:bg-slate-800')}
                />
              ) : (
                <View
                  style={tw(
                    'w-full h-full rounded-full bg-slate-200 dark:bg-slate-800 items-center justify-center',
                  )}
                >
                  <Text style={tw('text-3xl font-bold text-slate-800 dark:text-white')}>
                    {getInitials(displayName)}
                  </Text>
                </View>
              )}
            </View>

            <Text style={tw('text-3xl font-bold text-slate-900 dark:text-white mb-2 text-center')}>
              {displayName}
            </Text>
            <Text style={tw('text-emerald-700 dark:text-brand font-semibold text-base text-center')}>
              {displaySubtitle}
            </Text>
          </>
        )}
      </View>

      <View style={tw('w-full mb-4')}>
        {Boolean(consultationId) && (
          <TouchableOpacity
            disabled={isBusy}
            onPress={() => {
              stopRinger();
              dismissedRef.current = true;
              setIsBusy(false);
              router.dismissTo(
                resolvedDoctorId
                  ? `/(patient)/doctor-chat?consultationId=${consultationId}&doctorId=${resolvedDoctorId}`
                  : `/(patient)/doctor-chat?consultationId=${consultationId}`,
              );
            }}
            style={tw(
              'self-center flex-row items-center gap-2 px-4 py-2 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 mb-8',
            )}
          >
            <MessageCircle size={15} color={twInstance.color('text-slate-700 dark:text-slate-200')} />
            <Text style={tw('text-xs font-semibold text-slate-700 dark:text-slate-200')}>
              {t('mobile.reply_with_message', 'Send a message instead')}
            </Text>
          </TouchableOpacity>
        )}

        <View style={tw('w-full flex-row justify-around items-center px-4')}>
          <TouchableOpacity
            disabled={isBusy}
            onPress={() => void handleDecline()}
            style={tw(`items-center gap-3 ${isBusy ? 'opacity-50' : ''}`)}
          >
            <View
              style={[
                tw('w-[72px] h-[72px] bg-red-500/15 dark:bg-red-500/20 items-center justify-center'),
                { borderRadius: 36 },
              ]}
            >
              <View
                style={[
                  tw('w-16 h-16 bg-red-500 items-center justify-center'),
                  { borderRadius: 32 },
                ]}
              >
                <PhoneOff color="#ffffff" size={26} />
              </View>
            </View>
            <Text style={tw('text-slate-700 dark:text-slate-300 font-semibold text-sm')}>
              {t('mobile.decline', 'Decline')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            disabled={isBusy || isLoading}
            onPress={() => void handleAccept()}
            style={tw(`items-center gap-3 ${isBusy || isLoading ? 'opacity-50' : ''}`)}
          >
            <View
              style={[
                tw('w-[72px] h-[72px] bg-brand/25 dark:bg-brand/20 items-center justify-center'),
                { borderRadius: 36 },
              ]}
            >
              <View
                style={[
                  tw('w-16 h-16 bg-brand items-center justify-center'),
                  { borderRadius: 32 },
                ]}
              >
                {isBusy ? (
                  <ActivityIndicator size="small" color="#0f172a" />
                ) : callMode === 'audio' ? (
                  <Phone color="#0f172a" size={25} />
                ) : (
                  <Video color="#0f172a" size={26} />
                )}
              </View>
            </View>
            <Text style={tw('text-slate-900 dark:text-brand font-bold text-sm')}>
              {t('mobile.accept', 'Accept')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

