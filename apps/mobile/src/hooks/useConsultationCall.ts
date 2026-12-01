import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Toast from 'react-native-toast-message';
import { extractApiErrorContext } from '@healthcare/api-client';
import {
  connectConsultationsSocket,
  consultationsSocket,
  generateIdempotencyKey,
  mobileApi,
  SOCKET_EVENTS,
  useSharedAuthStore,
  type FeTypes,
} from '@repo/shared-hooks';
import { extractApiErrorMessage } from '@/utils/apiError';
import {
  createRtcCallSession,
  openAppPermissionSettings,
  type RtcCallSessionController,
} from '@/services/rtcCallManager';

export type ConsultationCallPhase =
  | 'idle'
  | 'creating'
  | 'ringing'
  | 'joining'
  | 'waiting_peer'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'ended'
  | 'error';

export function unwrapCallInvitationResponse(
  res: FeTypes.CallInvitationApiResponse | FeTypes.ActiveCallInvitationApiResponse | unknown,
): FeTypes.RtcCallInvitation | null {
  if (!res || typeof res !== 'object') return null;
  const candidate =
    'data' in res ? (res as { data?: FeTypes.RtcCallInvitation | null }).data : res;
  if (!candidate || typeof candidate !== 'object') return null;
  const inv = candidate as Partial<FeTypes.RtcCallInvitation>;
  if (typeof inv.id !== 'string' || typeof inv.consultationId !== 'string') {
    return null;
  }
  return inv as FeTypes.RtcCallInvitation;
}

export interface UseConsultationCallOptions {
  consultationId: string;
  initialCallId?: string;
  initialMode?: FeTypes.RtcCallMode;
  role: 'patient' | 'doctor';
  isCallerParam?: boolean;
  enabled: boolean;
}

export function useConsultationCall({
  consultationId,
  initialCallId,
  initialMode = 'video',
  role,
  isCallerParam,
  enabled,
}: UseConsultationCallOptions) {
  const { t } = useTranslation();
  const token = useSharedAuthStore((s) => s.token);
  const currentUserId = useSharedAuthStore((s) => s.user?.id);

  const [phase, setPhase] = useState<ConsultationCallPhase>('idle');
  const [invitation, setInvitation] = useState<FeTypes.RtcCallInvitation | null>(null);
  const [callMode, setCallMode] = useState<FeTypes.RtcCallMode>(initialMode);
  const [isCaller, setIsCaller] = useState<boolean>(
    typeof isCallerParam === 'boolean' ? isCallerParam : true,
  );
  const [localStreamUrl, setLocalStreamUrl] = useState<string | null>(null);
  const [remoteStreamUrl, setRemoteStreamUrl] = useState<string | null>(null);
  const [hasLocalVideo, setHasLocalVideo] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState<boolean>(
    initialMode === 'video' && (typeof isCallerParam === 'boolean' ? isCallerParam : true),
  );
  const [isCalleeCameraConfirmed, setIsCalleeCameraConfirmed] = useState<boolean>(
    typeof isCallerParam === 'boolean' ? isCallerParam : true,
  );
  const [remainingRingSeconds, setRemainingRingSeconds] = useState<number>(30);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [endReason, setEndReason] = useState<string | null>(null);
  const [isBusyAction, setIsBusyAction] = useState(false);

  const sessionRef = useRef<RtcCallSessionController | null>(null);
  const mountedRef = useRef(true);
  const bootAttemptedKeyRef = useRef<string>('');
  const joiningRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const s = sessionRef.current;
      sessionRef.current = null;
      if (s) {
        void s.end(false);
      }
    };
  }, []);

  // Countdown while ringing
  useEffect(() => {
    if (phase !== 'ringing' || !invitation?.expiresAt) return;
    const updateRemaining = () => {
      const diff = Math.max(
        0,
        Math.ceil((new Date(invitation.expiresAt).getTime() - Date.now()) / 1000),
      );
      setRemainingRingSeconds(diff);
    };
    updateRemaining();
    const timer = setInterval(updateRemaining, 1000);
    return () => clearInterval(timer);
  }, [invitation?.expiresAt, phase]);

  // Call timer while connected
  useEffect(() => {
    if (phase !== 'connected') return;
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [phase]);

  const stopActiveSession = useCallback(async (emitEnd: boolean) => {
    const s = sessionRef.current;
    sessionRef.current = null;
    joiningRef.current = false;
    if (s) {
      await s.end(emitEnd);
    }
  }, []);

  const startWebRtcMedia = useCallback(
    async (resolvedMode: FeTypes.RtcCallMode, resolvedIsCaller: boolean) => {
      if (!consultationId || joiningRef.current || !mountedRef.current) return;
      joiningRef.current = true;

      await stopActiveSession(false);

      const shouldStartCamera = resolvedMode === 'video' && resolvedIsCaller;
      setCallMode(resolvedMode);
      setIsCaller(resolvedIsCaller);
      setIsCameraOn(shouldStartCamera);
      setIsCalleeCameraConfirmed(resolvedIsCaller);
      setIsMuted(false);
      setErrorMessage(null);
      setPhase('joining');

      let fallbackIce: FeTypes.ConsultationIceServer[] | undefined;
      try {
        const iceRes = await mobileApi.consultationsGetCallIceServers({
          params: { id: consultationId },
        });
        if (Array.isArray(iceRes?.data?.iceServers)) {
          fallbackIce = iceRes.data.iceServers;
        }
      } catch {
        // Primary ICE servers come from call.v1.join ack
      }

      const controller = createRtcCallSession({
        consultationId,
        token: token ?? undefined,
        mode: resolvedMode,
        isCaller: resolvedIsCaller,
        startWithVideo: shouldStartCamera,
        fallbackIceServers: fallbackIce,
        callbacks: {
          onStateChange: (nextState) => {
            if (!mountedRef.current) return;
            setPhase(nextState);
          },
          onLocalStream: (url, hasVid) => {
            if (!mountedRef.current) return;
            setLocalStreamUrl(url);
            setHasLocalVideo(hasVid);
            setIsCameraOn(hasVid);
          },
          onRemoteStream: (url, hasVid) => {
            if (!mountedRef.current) return;
            setRemoteStreamUrl(url);
            setHasRemoteVideo(hasVid);
          },
          onPeerLeft: () => {
            if (!mountedRef.current) return;
            Toast.show({
              type: 'info',
              text1: t('mobile.call_peer_left', 'The other participant temporarily left the call'),
            });
          },
          onRemoteEnd: (reason) => {
            if (!mountedRef.current) return;
            sessionRef.current = null;
            joiningRef.current = false;
            setEndReason(
              reason === 'session_revoked'
                ? t('mobile.call_ended_session_revoked', 'Call ended because the session expired')
                : t('mobile.call_ended_by_peer', 'Call has ended'),
            );
            setPhase('ended');
          },
          onError: (msg) => {
            if (!mountedRef.current) return;
            setErrorMessage(msg);
            setPhase('error');
          },
        },
      });

      sessionRef.current = controller;

      try {
        await controller.start();
      } catch (err) {
        if (!mountedRef.current) return;
        const msg = extractApiErrorMessage(err, 'mobile.call_join_failed');
        setErrorMessage(msg);
        setPhase('error');
        if (msg.toLowerCase().includes('permission')) {
          Toast.show({
            type: 'error',
            text1: t('mobile.permissions_needed_title', 'Camera & Microphone Access'),
            text2: t(
              'mobile.permissions_needed_body',
              'Grant camera and microphone permissions in Settings to stream audio and video.',
            ),
            onPress: openAppPermissionSettings,
          });
        }
      } finally {
        joiningRef.current = false;
      }
    },
    [consultationId, stopActiveSession, t, token],
  );

  const bootstrapCall = useCallback(
    async (forceRetry = false) => {
      if (!enabled || !consultationId) return;
      const bootKey = `${consultationId}:${initialCallId ?? 'auto'}:${role}`;
      if (!forceRetry && bootAttemptedKeyRef.current === bootKey) return;
      bootAttemptedKeyRef.current = bootKey;

      setErrorMessage(null);
      setEndReason(null);
      setPhase('creating');

      if (token && !consultationsSocket.connected) {
        await connectConsultationsSocket(token).catch(() => {});
      }

      try {
        let inv: FeTypes.RtcCallInvitation | null = null;

        if (initialCallId) {
          const getRes = await mobileApi
            .callInvitationsGet({
              params: { id: consultationId, callId: initialCallId },
            })
            .catch(() => null);
          inv = unwrapCallInvitationResponse(getRes);
        }

        if (!inv) {
          const activeRes = await mobileApi
            .callInvitationsGetActive({ params: { id: consultationId } })
            .catch(() => null);
          inv = unwrapCallInvitationResponse(activeRes);
        }

        if (!inv && (isCallerParam ?? true)) {
          const createdRes = await mobileApi.callInvitationsCreate({
            params: { id: consultationId },
            headers: { 'Idempotency-Key': generateIdempotencyKey('call-invite') },
            body: { mode: initialMode },
          });
          inv = unwrapCallInvitationResponse(createdRes);
        }

        if (!mountedRef.current) return;

        if (!inv) {
          // No active invitation and screen opened directly as callee or missing call
          setErrorMessage(t('mobile.call_not_active', 'No active call invitation found.'));
          setPhase('error');
          return;
        }

        setInvitation(inv);
        const resolvedCaller =
          typeof currentUserId === 'string' && currentUserId.length > 0
            ? inv.callerId === currentUserId
            : (isCallerParam ?? true);
        setIsCaller(resolvedCaller);
        setCallMode(inv.mode ?? initialMode);

        if (inv.status === 'accepted') {
          await startWebRtcMedia(inv.mode ?? initialMode, resolvedCaller);
        } else if (inv.status === 'ringing') {
          setPhase('ringing');
        } else {
          setEndReason(
            t(`mobile.call_status_${inv.status}`, {
              defaultValue: 'Call invitation is no longer active.',
            }),
          );
          setPhase('ended');
        }
      } catch (err) {
        if (!mountedRef.current) return;
        const ctx = extractApiErrorContext(err);
        if (ctx.code === 'CALL_INVITATIONS_DISABLED') {
          // Fallback to RTC-01 direct call join if RTC-02 is disabled on backend
          await startWebRtcMedia(initialMode, isCallerParam ?? true);
          return;
        }
        setErrorMessage(extractApiErrorMessage(err));
        setPhase('error');
      }
    },
    [
      consultationId,
      currentUserId,
      enabled,
      initialCallId,
      initialMode,
      isCallerParam,
      role,
      startWebRtcMedia,
      t,
      token,
    ],
  );

  useEffect(() => {
    if (!enabled || !consultationId) return;
    void bootstrapCall(false);
  }, [bootstrapCall, consultationId, enabled]);

  // Listen to RTC-02 invitation state transitions on /consultations socket
  useEffect(() => {
    if (!enabled || !consultationId) return;

    const handleInvitationChanged = (evt: FeTypes.RtcCallInvitationChanged) => {
      if (!evt || evt.consultationId !== consultationId) return;
      if (invitation?.id && evt.callId !== invitation.id) return;

      setInvitation((prev) =>
        prev
          ? { ...prev, status: evt.status, version: evt.version }
          : prev,
      );

      if (evt.status === 'accepted') {
        const resolvedCaller = invitation
          ? invitation.callerId === currentUserId
          : (isCallerParam ?? isCaller);
        void startWebRtcMedia(invitation?.mode ?? callMode, resolvedCaller);
        return;
      }

      if (
        evt.status === 'rejected' ||
        evt.status === 'cancelled' ||
        evt.status === 'expired' ||
        evt.status === 'ended'
      ) {
        void stopActiveSession(false);
        setEndReason(
          t(`mobile.call_status_${evt.status}`, {
            defaultValue: 'Call has ended.',
          }),
        );
        setPhase('ended');
      }
    };

    const sock = consultationsSocket as unknown as {
      on: (e: string, cb: (p: FeTypes.RtcCallInvitationChanged) => void) => void;
      off: (e: string, cb: (p: FeTypes.RtcCallInvitationChanged) => void) => void;
    };

    sock.on(SOCKET_EVENTS.CALL_INVITATION_CHANGED, handleInvitationChanged);
    return () => {
      sock.off(SOCKET_EVENTS.CALL_INVITATION_CHANGED, handleInvitationChanged);
    };
  }, [
    callMode,
    consultationId,
    currentUserId,
    enabled,
    invitation,
    isCaller,
    isCallerParam,
    startWebRtcMedia,
    stopActiveSession,
    t,
  ]);

  const toggleMute = useCallback(() => {
    if (!sessionRef.current) return;
    const nextMuted = !isMuted;
    sessionRef.current.setMuted(nextMuted);
    setIsMuted(nextMuted);
  }, [isMuted]);

  const toggleCamera = useCallback(async () => {
    if (!sessionRef.current || isBusyAction) return;
    if (callMode !== 'video') {
      Toast.show({
        type: 'info',
        text1: t('mobile.call_audio_only_mode', 'This session is an audio-only call'),
      });
      return;
    }

    const nextEnabled = !isCameraOn;
    setIsBusyAction(true);
    try {
      const result = await sessionRef.current.setCameraEnabled(nextEnabled);
      setIsCameraOn(result);
      if (result && !isCalleeCameraConfirmed) {
        setIsCalleeCameraConfirmed(true);
      }
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: extractApiErrorMessage(err),
      });
    } finally {
      setIsBusyAction(false);
    }
  }, [callMode, isBusyAction, isCalleeCameraConfirmed, isCameraOn, t]);

  const switchCamera = useCallback(() => {
    if (!sessionRef.current || !isCameraOn) return;
    sessionRef.current.switchCamera();
  }, [isCameraOn]);

  const retryConnection = useCallback(() => {
    if (isBusyAction) return;
    void bootstrapCall(true);
  }, [bootstrapCall, isBusyAction]);

  const cancelOrEndCall = useCallback(async () => {
    if (isBusyAction) return;
    setIsBusyAction(true);
    try {
      const wasJoined = Boolean(sessionRef.current?.isJoined());
      if (phase === 'ringing' && invitation?.id) {
        await mobileApi
          .callInvitationsAct({
            params: { id: consultationId, callId: invitation.id },
            body: { action: isCaller ? 'cancel' : 'reject' },
          })
          .catch((err) => {
            const ctx = extractApiErrorContext(err);
            if (ctx.code !== 'CALL_STATE_CHANGED') {
              throw err;
            }
          });
        await stopActiveSession(false);
      } else {
        // call.v1.end on backend already ends any linked RTC-02 invitation when callId is active
        await stopActiveSession(true);
        if (!wasJoined && invitation?.id && invitation.status === 'accepted') {
          await mobileApi
            .callInvitationsAct({
              params: { id: consultationId, callId: invitation.id },
              body: { action: 'end' },
            })
            .catch(() => {});
        }
      }
      setPhase('ended');
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: extractApiErrorMessage(err),
      });
    } finally {
      setIsBusyAction(false);
    }
  }, [consultationId, invitation, isBusyAction, isCaller, phase, stopActiveSession]);

  return {
    phase,
    invitation,
    callMode,
    isCaller,
    localStreamUrl,
    remoteStreamUrl,
    hasLocalVideo,
    hasRemoteVideo,
    isMuted,
    isCameraOn,
    isCalleeCameraConfirmed,
    remainingRingSeconds,
    elapsedSeconds,
    errorMessage,
    endReason,
    isBusyAction,
    toggleMute,
    toggleCamera,
    switchCamera,
    retryConnection,
    cancelOrEndCall,
  };
}

