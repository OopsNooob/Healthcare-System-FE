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
import { useLocalSearchParams } from 'expo-router';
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

  const dismissedRef = useRef(false);

  const dismissBack = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    router.back('/(patient)');
  }, [router]);

  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      try {
        let inv: FeTypes.RtcCallInvitation | null = null;

        if (params.callId && (params.fromPush === '1' || !params.consultationId)) {
          const res = await mobileApi
            .callInvitationsGetFromPush({ params: { callId: params.callId } })
            .catch(() => null);
          inv = unwrapCallInvitationResponse(res);
        } else if (params.callId && params.consultationId) {
          const res = await mobileApi
            .callInvitationsGet({
              params: { id: params.consultationId, callId: params.callId },
            })
            .catch(() => null);
          inv = unwrapCallInvitationResponse(res);
        } else if (params.consultationId) {
          const res = await mobileApi
            .callInvitationsGetActive({ params: { id: params.consultationId } })
            .catch(() => null);
          inv = unwrapCallInvitationResponse(res);
        }

        if (!active) return;

        let activeConsultationId = params.consultationId || '';
        if (inv) {
          setCallId(inv.id);
          setConsultationId(inv.consultationId);
          setCallMode(inv.mode);
          setExpiresAt(inv.expiresAt);
          if (inv.callerName) setCallerName((prev) => prev || inv.callerName || '');
          activeConsultationId = inv.consultationId;

          if (inv.status !== 'ringing') {
            Toast.show({
              type: 'info',
              text1: t(`mobile.call_status_${inv.status}`, {
                defaultValue: 'Call invitation is no longer ringing.',
              }),
            });
            dismissBack();
            return;
          }
        }

        let docId = params.doctorId || '';
        if (activeConsultationId && !docId) {
          const cRes = await mobileApi
            .consultationsFindOne({ params: { id: activeConsultationId } })
            .catch(() => null);
          const data = (cRes?.data ?? {}) as Record<string, unknown>;
          const dRaw = data.doctorId;
          if (dRaw && typeof dRaw === 'object') {
            const dObj = dRaw as Record<string, unknown>;
            const dp = (dObj.doctorProfile ?? {}) as Record<string, unknown>;
            if (active) {
              setCallerName((prev) => prev || String(dObj.fullName ?? ''));
              setSpecialty((prev) => prev || String(dp.specialty ?? ''));
              setAvatarUrl((prev) => prev || String(dObj.avatarUrl ?? ''));
            }
            docId = String(dObj._id ?? dObj.id ?? '');
          } else {
            docId = String(dRaw ?? '');
          }
        }

        if (docId && active) {
          setResolvedDoctorId(docId);
          if (!callerName) {
            const u = (await mobileApi
              .usersFindOne({ params: { id: docId } })
              .catch(() => null)) as Record<string, unknown> | null;
            if (u && active) {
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
  }, [params.callId, params.consultationId, params.doctorId, params.fromPush]);

  useEffect(() => {
    if (!expiresAt) return;
    const updateCountdown = () => {
      const diff = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000));
      setRemainingSeconds(diff);
    };
    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  useEffect(() => {
    if (token && !consultationsSocket.connected) {
      void connectConsultationsSocket(token).catch(() => {});
    }
    const handleChanged = (evt: FeTypes.RtcCallInvitationChanged) => {
      if (!evt) return;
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
        dismissBack();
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
  }, [callId, consultationId, dismissBack, t, token]);

  const handleDecline = async () => {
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
            if (ctx.code !== 'CALL_STATE_CHANGED' && ctx.code !== 'CALL_INVITATION_EXPIRED') {
              throw err;
            }
          });
      }
      dismissBack();
    } catch (err) {
      Toast.show({ type: 'error', text1: extractApiErrorMessage(err) });
      setIsBusy(false);
    }
  };

  const handleAccept = async () => {
    if (isBusy) return;
    if (!consultationId) {
      dismissBack();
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
      router.replace({
        pathname: '/(patient)/video-call',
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
      if (ctx.code === 'CALL_ALREADY_ACCEPTED' || ctx.code === 'CALL_INVITATION_EXPIRED') {
        Toast.show({ type: 'info', text1: extractApiErrorMessage(err) });
        dismissBack();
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
            'flex-row items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-2 rounded-full mb-8 shadow-sm',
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
            onPress={() =>
              router.replace(
                resolvedDoctorId
                  ? `/(patient)/doctor-chat?consultationId=${consultationId}&doctorId=${resolvedDoctorId}`
                  : `/(patient)/doctor-chat?consultationId=${consultationId}`,
              )
            }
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
            <View style={tw('w-16 h-16 rounded-full bg-red-500 items-center justify-center shadow-lg')}>
              <PhoneOff color="#ffffff" size={28} />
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
            <View style={tw('w-16 h-16 rounded-full bg-brand items-center justify-center shadow-lg')}>
              {isBusy ? (
                <ActivityIndicator size="small" color="#0f172a" />
              ) : callMode === 'audio' ? (
                <Phone color="#0f172a" size={26} />
              ) : (
                <Video color="#0f172a" size={28} />
              )}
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
