import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { useTranslation } from 'react-i18next';
import Toast from 'react-native-toast-message';
import { extractApiErrorContext } from '@healthcare/api-client';
import { MessageSquare, Phone, PhoneIncoming, PhoneOff, Video } from 'lucide-react-native';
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
import { useSafeRouter } from '@/utils/useSafeRouter';
import { extractApiErrorMessage } from '@/utils/apiError';
import { unwrapCallInvitationResponse } from '@/hooks/useConsultationCall';
import { Skeleton } from '@/components/ui/Skeleton';

type RawRecord = Record<string, unknown>;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export default function DoctorIncomingCallScreen() {
  const params = useLocalSearchParams<{
    consultationId?: string;
    id?: string;
    callId?: string;
    mode?: string;
    fromPush?: string;
    callerName?: string;
    reason?: string;
  }>();

  const { t } = useTranslation();
  const { isDark } = useThemeContext();
  const router = useSafeRouter();
  const token = useSharedAuthStore((s) => s.token);

  const [consultationId, setConsultationId] = useState(
    String(params.consultationId ?? params.id ?? ''),
  );
  const [callId, setCallId] = useState(String(params.callId ?? ''));
  const [callMode, setCallMode] = useState<FeTypes.RtcCallMode>(
    params.mode === 'audio' ? 'audio' : 'video',
  );
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(30);

  const [isLoading, setIsLoading] = useState(
    Boolean(params.consultationId || params.id || params.callId),
  );
  const [patientName, setPatientName] = useState(
    params.callerName || t('mobile.patient_fallback', 'Patient'),
  );
  const [patientAvatar, setPatientAvatar] = useState<string | undefined>(undefined);
  const [subtitle, setSubtitle] = useState(
    params.reason || t('mobile.incoming_consultation_request', 'Incoming consultation call'),
  );
  const [requestStatus, setRequestStatus] = useState('accepted');
  const [isBusy, setIsBusy] = useState(false);

  const dismissedRef = useRef(false);

  const dismissBack = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    router.back('/(doctor)');
  }, [router]);

  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      try {
        let inv: FeTypes.RtcCallInvitation | null = null;
        let activeConsultationId = String(params.consultationId ?? params.id ?? '');

        if (params.callId && (params.fromPush === '1' || !activeConsultationId)) {
          const res = await mobileApi
            .callInvitationsGetFromPush({ params: { callId: params.callId } })
            .catch(() => null);
          inv = unwrapCallInvitationResponse(res);
        } else if (params.callId && activeConsultationId) {
          const res = await mobileApi
            .callInvitationsGet({
              params: { id: activeConsultationId, callId: params.callId },
            })
            .catch(() => null);
          inv = unwrapCallInvitationResponse(res);
        } else if (activeConsultationId) {
          const res = await mobileApi
            .callInvitationsGetActive({ params: { id: activeConsultationId } })
            .catch(() => null);
          inv = unwrapCallInvitationResponse(res);
        }

        if (!active) return;

        if (inv) {
          setCallId(inv.id);
          setConsultationId(inv.consultationId);
          setCallMode(inv.mode);
          setExpiresAt(inv.expiresAt);
          if (inv.callerName) setPatientName(inv.callerName);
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

        if (!activeConsultationId) {
          return;
        }

        const res = await mobileApi.consultationsFindOne({
          params: { id: activeConsultationId },
        });
        const raw = (res?.data ?? res) as RawRecord;
        if (!active || !raw || typeof raw !== 'object') return;

        setRequestStatus(String(raw.requestStatus ?? 'accepted'));
        if (typeof raw.reason === 'string' && raw.reason.trim()) {
          setSubtitle(raw.reason.trim());
        }

        const rawPatient = raw.patientId;
        if (typeof rawPatient === 'string') {
          const profRes = await mobileApi
            .usersFindProfile({ params: { id: rawPatient } })
            .catch(() => mobileApi.usersFindOne({ params: { id: rawPatient } }));
          const prof = ((profRes as unknown as { data?: RawRecord })?.data ?? profRes) as RawRecord;
          if (!active) return;
          const full =
            (typeof prof?.fullName === 'string' && prof.fullName.trim()) ||
            [prof?.firstName, prof?.lastName]
              .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
              .join(' ')
              .trim();
          if (full) setPatientName(full);
          if (typeof prof?.avatarUrl === 'string' && prof.avatarUrl.startsWith('http')) {
            setPatientAvatar(prof.avatarUrl);
          }
        } else if (rawPatient && typeof rawPatient === 'object') {
          const p = rawPatient as RawRecord;
          const full =
            (typeof p.fullName === 'string' && p.fullName.trim()) ||
            [p.firstName, p.lastName]
              .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
              .join(' ')
              .trim();
          if (full) setPatientName(full);
          if (typeof p.avatarUrl === 'string' && p.avatarUrl.startsWith('http')) {
            setPatientAvatar(p.avatarUrl);
          }
        }
      } catch {
        // Keep query params if detail fetch fails
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void hydrate();
    return () => {
      active = false;
    };
  }, [params.callId, params.consultationId, params.fromPush, params.id]);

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

  const handleDecline = useCallback(async () => {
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
      } else if (consultationId && requestStatus === 'pending') {
        await mobileApi.consultationsDecline({
          params: { id: consultationId },
          body: {},
        });
      }
      dismissBack();
    } catch (err) {
      Toast.show({ type: 'error', text1: extractApiErrorMessage(err) });
      setIsBusy(false);
    }
  }, [callId, consultationId, dismissBack, isBusy, requestStatus]);

  const handleAccept = useCallback(async () => {
    if (isBusy) return;
    if (!consultationId) {
      dismissedRef.current = true;
      router.replace('/(doctor)/consultations');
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
      } else if (requestStatus === 'pending') {
        await mobileApi.consultationsAccept({ params: { id: consultationId } });
      }

      dismissedRef.current = true;
      router.replace({
        pathname: '/(doctor)/video-call',
        params: {
          consultationId,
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
  }, [callId, callMode, consultationId, dismissBack, isBusy, requestStatus, router]);

  return (
    <SafeAreaView style={tw('flex-1 bg-slate-50 dark:bg-slate-950 justify-between px-6 py-10')}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      <View style={tw('items-center pt-6')}>
        <View
          style={tw(
            'flex-row items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-2 rounded-full',
          )}
        >
          <PhoneIncoming size={15} color="#0d9488" />
          <Text style={tw('text-xs font-bold uppercase tracking-widest text-teal-700 dark:text-teal-400')}>
            {callMode === 'audio'
              ? t('mobile.incoming_audio_call', 'Incoming Audio Call')
              : t('mobile.incoming_call_header', 'Incoming Consultation')}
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
          <View style={tw('items-center mt-10 gap-4')}>
            <Skeleton className="w-32 h-32 rounded-full" />
            <Skeleton className="w-48 h-7 rounded-xl" />
            <Skeleton className="w-60 h-5 rounded-xl" />
          </View>
        ) : (
          <View style={tw('items-center mt-10')}>
            {patientAvatar ? (
              <Image
                source={{ uri: patientAvatar }}
                style={tw('w-32 h-32 rounded-full border-4 border-teal-500/50 bg-slate-200 dark:bg-slate-800')}
              />
            ) : (
              <View
                style={tw(
                  'w-32 h-32 rounded-full bg-teal-100 dark:bg-teal-900/70 border-4 border-teal-500/50 items-center justify-center',
                )}
              >
                <Text style={tw('text-4xl font-bold text-teal-800 dark:text-teal-200')}>
                  {getInitials(patientName)}
                </Text>
              </View>
            )}

            <Text style={tw('text-2xl font-bold text-slate-900 dark:text-white mt-6 text-center')}>
              {patientName}
            </Text>
            <Text style={tw('text-sm text-slate-600 dark:text-slate-300 mt-2 text-center max-w-xs')}>
              {subtitle}
            </Text>
          </View>
        )}
      </View>

      <View style={tw('pb-6')}>
        {Boolean(consultationId) && (
          <TouchableOpacity
            disabled={isBusy}
            onPress={() => router.replace(`/(doctor)/chat/${consultationId}`)}
            style={tw(
              'self-center flex-row items-center gap-2 px-4 py-2 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 mb-8',
            )}
          >
            <MessageSquare size={15} color={twInstance.color('text-teal-600 dark:text-teal-300')} />
            <Text style={tw('text-xs font-semibold text-slate-700 dark:text-slate-200')}>
              {t('mobile.reply_with_message', 'Send a message instead')}
            </Text>
          </TouchableOpacity>
        )}

        <View style={tw('flex-row items-center justify-around')}>
          <TouchableOpacity
            disabled={isBusy}
            onPress={() => void handleDecline()}
            style={tw(`items-center gap-2.5 ${isBusy ? 'opacity-50' : ''}`)}
          >
            <View style={tw('w-16 h-16 rounded-full bg-red-600 items-center justify-center shadow-lg')}>
              <PhoneOff size={26} color="#ffffff" />
            </View>
            <Text style={tw('text-xs font-bold text-slate-700 dark:text-slate-300')}>
              {t('mobile.decline', 'Decline')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            disabled={isBusy || isLoading}
            onPress={() => void handleAccept()}
            style={tw(`items-center gap-2.5 ${isBusy || isLoading ? 'opacity-50' : ''}`)}
          >
            <View style={tw('w-16 h-16 rounded-full bg-emerald-600 items-center justify-center shadow-lg')}>
              {isBusy ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : callMode === 'audio' ? (
                <Phone size={25} color="#ffffff" />
              ) : (
                <Video size={26} color="#ffffff" />
              )}
            </View>
            <Text style={tw('text-xs font-bold text-slate-800 dark:text-slate-200')}>
              {t('mobile.accept_video', 'Accept Call')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}
