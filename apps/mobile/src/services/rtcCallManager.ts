import { Linking, PermissionsAndroid, Platform } from 'react-native';
import {
  mediaDevices,
  MediaStream,
  MediaStreamTrack,
  RTCIceCandidate,
  RTCPeerConnection,
  RTCSessionDescription,
} from 'react-native-webrtc';
import { connectConsultationsSocket, consultationsSocket, SOCKET_EVENTS, type FeTypes } from '@repo/shared-hooks';

const MAX_SDP_LENGTH = 20_000;
const MAX_ICE_CANDIDATE_LENGTH = 4_000;
const MAX_SDP_MID_LENGTH = 32;
const CALL_HEARTBEAT_INTERVAL_MS = 25_000;

let activeCallTeardown: (() => void) | null = null;

export function registerActiveCallTeardown(fn: (() => void) | null): void {
  activeCallTeardown = fn;
}

export function forceTeardownActiveCall(): void {
  const fn = activeCallTeardown;
  activeCallTeardown = null;
  if (!fn) return;
  try {
    fn();
  } catch {
    // Teardown must stay exception-safe during session revocation
  }
}

export async function requestCallPermissions(includeCamera: boolean): Promise<{
  audioGranted: boolean;
  cameraGranted: boolean;
}> {
  if (Platform.OS !== 'android') {
    return { audioGranted: true, cameraGranted: includeCamera };
  }

  const requested = includeCamera
    ? [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, PermissionsAndroid.PERMISSIONS.CAMERA]
    : [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];

  const result = await PermissionsAndroid.requestMultiple(requested);
  const audioGranted =
    result[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === PermissionsAndroid.RESULTS.GRANTED;
  const cameraGranted = includeCamera
    ? result[PermissionsAndroid.PERMISSIONS.CAMERA] === PermissionsAndroid.RESULTS.GRANTED
    : false;

  return { audioGranted, cameraGranted };
}

export function openAppPermissionSettings(): void {
  void Linking.openSettings().catch(() => {});
}

type RawSocketLike = {
  connected?: boolean;
  on: (event: string, listener: (...args: unknown[]) => void) => void;
  off: (event: string, listener: (...args: unknown[]) => void) => void;
  emit: (...args: unknown[]) => void;
};

export function emitCallWithAck<T>(
  event: string,
  payload: unknown,
  timeoutMs = 10_000,
): Promise<T> {
  const sock = consultationsSocket as unknown as RawSocketLike;
  if (!sock.connected) {
    return Promise.reject(new Error('Consultation signaling socket is disconnected.'));
  }

  return new Promise<T>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      sock.off('exception', onException);
    };

    const onException = (errPayload: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (errPayload && typeof errPayload === 'object') {
        const msg = (errPayload as { message?: unknown }).message;
        if (typeof msg === 'string' && msg.trim()) {
          reject(new Error(msg));
          return;
        }
      }
      if (typeof errPayload === 'string' && errPayload.trim()) {
        reject(new Error(errPayload));
        return;
      }
      reject(new Error('Call signaling error.'));
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Call signaling request timed out.'));
    }, timeoutMs);

    sock.on('exception', onException);

    sock.emit(event, payload, (ack: T) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(ack);
    });
  });
}

export type RtcMediaConnectionState = 'joining' | 'waiting_peer' | 'connecting' | 'connected' | 'reconnecting';

export interface RtcCallSessionCallbacks {
  onStateChange: (state: RtcMediaConnectionState) => void;
  onLocalStream: (streamUrl: string | null, hasVideo: boolean) => void;
  onRemoteStream: (streamUrl: string | null, hasVideo: boolean) => void;
  onRemoteEnd: (reason?: string) => void;
  onPeerLeft?: (reason?: string) => void;
  onError: (message: string) => void;
}

export interface RtcCallSessionOptions {
  consultationId: string;
  token?: string;
  mode: FeTypes.RtcCallMode;
  isCaller: boolean;
  startWithVideo: boolean;
  fallbackIceServers?: FeTypes.ConsultationIceServer[];
  callbacks: RtcCallSessionCallbacks;
}

export interface RtcCallSessionController {
  start: () => Promise<{ joined: boolean; peerReady: boolean }>;
  setMuted: (muted: boolean) => boolean;
  setCameraEnabled: (enabled: boolean) => Promise<boolean>;
  switchCamera: () => boolean;
  end: (emitSocketEnd: boolean) => Promise<void>;
  isJoined: () => boolean;
}

export function createRtcCallSession(options: RtcCallSessionOptions): RtcCallSessionController {
  const { consultationId, token, mode, isCaller, startWithVideo, fallbackIceServers, callbacks } =
    options;

  const isPolite = !isCaller;
  let pc: RTCPeerConnection | null = null;
  let localStream: MediaStream | null = null;
  let remoteStream: MediaStream | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let disposed = false;
  let joined = false;
  let localReady = false;
  let peerReady = false;
  let offerSent = false;
  let initialHandshakeCompleted = false;
  let mediaConnected = false;
  let makingOffer = false;
  let needsVideoRenegotiation = false;
  let remoteDescriptionSet = false;
  let isMutedState = false;
  let hasCameraState = false;
  let videoSendNegotiated = false;
  let pendingIceCandidates: Array<FeTypes.RealtimeCallIceCandidatePayload> = [];
  let signalingQueue: Promise<void> = Promise.resolve();

  const cleanupResources = () => {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }

    (consultationsSocket as unknown as RawSocketLike).off(SOCKET_EVENTS.CALL_SIGNAL, onCallSignal);

    if (localStream) {
      for (const track of localStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track cleanup failures
        }
      }
      localStream = null;
    }

    if (remoteStream) {
      for (const track of remoteStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore remote track cleanup failures
        }
      }
      remoteStream = null;
    }

    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.oniceconnectionstatechange = null;
        pc.close();
      } catch {
        // Ignore PeerConnection cleanup errors
      }
      pc = null;
    }

    callbacks.onLocalStream(null, false);
    callbacks.onRemoteStream(null, false);
  };

  const forceDispose = () => {
    if (disposed) return;
    disposed = true;
    joined = false;
    cleanupResources();
  };

  const emitRemoteStreamSnapshot = () => {
    if (!remoteStream || disposed) {
      callbacks.onRemoteStream(null, false);
      return;
    }
    const hasVideo = remoteStream
      .getVideoTracks()
      .some((track) => track.readyState !== 'ended' && track.enabled !== false);
    callbacks.onRemoteStream(remoteStream.toURL(), hasVideo);
  };

  const emitLocalStreamSnapshot = () => {
    if (!localStream || disposed) {
      callbacks.onLocalStream(null, false);
      return;
    }
    const hasVideo = localStream
      .getVideoTracks()
      .some((track) => track.readyState !== 'ended' && track.enabled !== false);
    hasCameraState = hasVideo;
    callbacks.onLocalStream(localStream.toURL(), hasVideo);
  };

  const flushPendingRemoteIce = async () => {
    if (!pc || !remoteDescriptionSet || pendingIceCandidates.length === 0) return;
    const queued = [...pendingIceCandidates];
    pendingIceCandidates = [];
    for (const candidate of queued) {
      if (disposed || !pc) break;
      try {
        await pc.addIceCandidate(
          new RTCIceCandidate({
            candidate: candidate.candidate,
            sdpMid: candidate.sdpMid ?? undefined,
            sdpMLineIndex: candidate.sdpMLineIndex ?? undefined,
          }),
        );
      } catch {
        // Ignore stale ICE candidates during negotiation
      }
    }
  };

  // Serialize peer connection SDP/ICE/transceiver mutations so async callbacks cannot interleave.
  const enqueueSignalingOp = <T>(op: () => Promise<T>): Promise<T> => {
    const run = signalingQueue.then(op, op);
    signalingQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };

  const rollbackLocalOfferIfNeeded = async () => {
    if (disposed || !pc || pc.signalingState !== 'have-local-offer') return;
    try {
      await pc.setLocalDescription({ type: 'rollback', sdp: '' });
    } catch {
      // Ignore rollback errors if PeerConnection already transitioned or closed
    }
  };

  const maybeSendOffer = () =>
    enqueueSignalingOp(async () => {
      if (
        disposed ||
        !isCaller ||
        offerSent ||
        initialHandshakeCompleted ||
        makingOffer ||
        !pc ||
        !localReady ||
        !peerReady ||
        pc.signalingState !== 'stable'
      ) {
        return;
      }
      offerSent = true;
      makingOffer = true;
      callbacks.onStateChange('connecting');

      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: mode === 'video',
        });
        const sdp = typeof offer?.sdp === 'string' ? offer.sdp : '';
        if (!sdp || sdp.length > MAX_SDP_LENGTH) {
          offerSent = false;
          callbacks.onError('SDP offer exceeded allowed signaling payload limit.');
          return;
        }
        if (disposed || !pc) return;

        await pc.setLocalDescription(new RTCSessionDescription({ type: 'offer', sdp }));
        await emitCallWithAck<FeTypes.RealtimeCallSignalAck>(SOCKET_EVENTS.CALL_OFFER, {
          consultationId,
          description: {
            type: 'offer',
            sdp,
          },
        });
      } catch (err) {
        await rollbackLocalOfferIfNeeded();
        offerSent = false;
        if (!disposed) {
          callbacks.onError(err instanceof Error ? err.message : 'Failed to send WebRTC offer.');
        }
      } finally {
        makingOffer = false;
      }
    });

  // Only called from inside enqueueSignalingOp so signaling operations stay strictly serialized.
  const renegotiateInternal = async (): Promise<boolean> => {
    if (
      disposed ||
      !pc ||
      !joined ||
      !peerReady ||
      !initialHandshakeCompleted ||
      makingOffer ||
      pc.signalingState !== 'stable'
    ) {
      return false;
    }
    makingOffer = true;
    try {
      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: mode === 'video',
      });
      const sdp = typeof offer?.sdp === 'string' ? offer.sdp : '';
      if (!sdp || sdp.length > MAX_SDP_LENGTH) return false;
      if (disposed || !pc) return false;

      await pc.setLocalDescription(new RTCSessionDescription({ type: 'offer', sdp }));
      await emitCallWithAck<FeTypes.RealtimeCallSignalAck>(SOCKET_EVENTS.CALL_OFFER, {
        consultationId,
        description: { type: 'offer', sdp },
      });
      videoSendNegotiated = true;
      needsVideoRenegotiation = false;
      return true;
    } catch {
      await rollbackLocalOfferIfNeeded();
      return false;
    } finally {
      makingOffer = false;
    }
  };

  const flushDeferredVideoRenegotiationInternal = async () => {
    if (needsVideoRenegotiation && !videoSendNegotiated && hasCameraState && mediaConnected) {
      await renegotiateInternal();
    }
  };

  const handleOfferSignal = (payload?: Record<string, unknown>) =>
    enqueueSignalingOp(async () => {
      if (disposed || !pc) return;
      const desc = payload?.description as { type?: unknown; sdp?: unknown } | undefined;
      const sdp = typeof desc?.sdp === 'string' ? desc.sdp : '';
      if (!sdp || sdp.length > MAX_SDP_LENGTH) return;

      const offerCollision = makingOffer || pc.signalingState !== 'stable';
      if (!isPolite && offerCollision) {
        return;
      }
      if (isPolite && offerCollision && pc.signalingState === 'have-local-offer') {
        await rollbackLocalOfferIfNeeded();
        if (disposed || !pc) return;
      }

      try {
        if (!remoteDescriptionSet) callbacks.onStateChange('connecting');
        await pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp }));
        if (disposed || !pc) return;
        remoteDescriptionSet = true;
        await flushPendingRemoteIce();
        if (disposed || !pc) return;

        if (mode === 'video') {
          for (const transceiver of pc.getTransceivers()) {
            const kind =
              transceiver.receiver?.track?.kind ?? transceiver.sender?.track?.kind ?? '';
            if (kind === 'video' && transceiver.direction === 'recvonly') {
              transceiver.direction = 'sendrecv';
            }
          }
        }

        const answer = await pc.createAnswer();
        const answerSdp = typeof answer?.sdp === 'string' ? answer.sdp : '';
        if (!answerSdp || answerSdp.length > MAX_SDP_LENGTH) {
          callbacks.onError('SDP answer exceeded allowed signaling payload limit.');
          return;
        }
        if (disposed || !pc) return;

        await pc.setLocalDescription(new RTCSessionDescription({ type: 'answer', sdp: answerSdp }));
        await emitCallWithAck<FeTypes.RealtimeCallSignalAck>(SOCKET_EVENTS.CALL_ANSWER, {
          consultationId,
          description: {
            type: 'answer',
            sdp: answerSdp,
          },
        });
        initialHandshakeCompleted = true;
        offerSent = true;
        await flushDeferredVideoRenegotiationInternal();
      } catch (err) {
        if (!disposed) {
          callbacks.onError(err instanceof Error ? err.message : 'Failed to handle incoming call offer.');
        }
      }
    });

  const handleAnswerSignal = (payload?: Record<string, unknown>) =>
    enqueueSignalingOp(async () => {
      if (disposed || !pc) return;
      const desc = payload?.description as { type?: unknown; sdp?: unknown } | undefined;
      const sdp = typeof desc?.sdp === 'string' ? desc.sdp : '';
      if (!sdp || sdp.length > MAX_SDP_LENGTH) return;

      // Guard against stale or duplicate answers arriving when no local offer is pending
      if (pc.signalingState !== 'have-local-offer') {
        return;
      }

      try {
        await pc.setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp }));
        if (disposed || !pc) return;
        remoteDescriptionSet = true;
        initialHandshakeCompleted = true;
        await flushPendingRemoteIce();
        await flushDeferredVideoRenegotiationInternal();
      } catch (err) {
        if (!disposed) {
          callbacks.onError(err instanceof Error ? err.message : 'Failed to apply remote answer.');
        }
      }
    });

  const handleIceSignal = (payload?: Record<string, unknown>) =>
    enqueueSignalingOp(async () => {
      if (disposed || !pc) return;
      const raw = payload?.candidate as FeTypes.RealtimeCallIceCandidatePayload | undefined;
      const candStr = typeof raw?.candidate === 'string' ? raw.candidate : '';
      if (!candStr || candStr.length > MAX_ICE_CANDIDATE_LENGTH) return;

      const normalized: FeTypes.RealtimeCallIceCandidatePayload = {
        candidate: candStr,
        ...(typeof raw?.sdpMid === 'string' ? { sdpMid: raw.sdpMid } : {}),
        ...(typeof raw?.sdpMLineIndex === 'number' ? { sdpMLineIndex: raw.sdpMLineIndex } : {}),
      };

      if (!remoteDescriptionSet) {
        pendingIceCandidates.push(normalized);
        return;
      }

      try {
        await pc.addIceCandidate(
          new RTCIceCandidate({
            candidate: normalized.candidate,
            sdpMid: normalized.sdpMid ?? undefined,
            sdpMLineIndex: normalized.sdpMLineIndex ?? undefined,
          }),
        );
      } catch {
        // Ignore late ICE candidates
      }
    });

  const onCallSignal = (...args: unknown[]) => {
    if (disposed) return;
    const signal = args[0] as FeTypes.RealtimeCallSignal | undefined;
    if (!signal || signal.consultationId !== consultationId) return;

    switch (signal.type) {
      case 'ready':
        peerReady = true;
        if (isCaller) {
          void maybeSendOffer();
        }
        break;
      case 'offer':
        void handleOfferSignal(signal.payload);
        break;
      case 'answer':
        void handleAnswerSignal(signal.payload);
        break;
      case 'ice':
        void handleIceSignal(signal.payload);
        break;
      case 'leave':
        mediaConnected = false;
        callbacks.onPeerLeft?.(signal.reason);
        callbacks.onStateChange('waiting_peer');
        break;
      case 'end':
        joined = false;
        disposed = true;
        cleanupResources();
        registerActiveCallTeardown(null);
        callbacks.onRemoteEnd(signal.reason);
        break;
      default:
        break;
    }
  };

  const start = async (): Promise<{ joined: boolean; peerReady: boolean }> => {
    callbacks.onStateChange('joining');
    registerActiveCallTeardown(forceDispose);

    if (token && !consultationsSocket.connected) {
      await connectConsultationsSocket(token);
    }

    const perms = await requestCallPermissions(startWithVideo);
    if (disposed) {
      return { joined: false, peerReady: false };
    }
    if (!perms.audioGranted) {
      forceDispose();
      throw new Error('Microphone permission is required for consultation calls.');
    }

    const useVideoAtStart = startWithVideo && perms.cameraGranted;
    const stream = await mediaDevices.getUserMedia({
      audio: true,
      video: useVideoAtStart
        ? {
            facingMode: 'user',
            width: { ideal: 640 },
            height: { ideal: 480 },
          }
        : false,
    });

    if (disposed) {
      for (const tr of stream.getTracks()) tr.stop();
      return { joined: false, peerReady: false };
    }

    localStream = stream;
    videoSendNegotiated = useVideoAtStart;
    emitLocalStreamSnapshot();

    (consultationsSocket as unknown as RawSocketLike).on(SOCKET_EVENTS.CALL_SIGNAL, onCallSignal);

    const joinAck = await emitCallWithAck<FeTypes.RealtimeCallJoinAck>(SOCKET_EVENTS.CALL_JOIN, {
      consultationId,
    });

    if (disposed) return { joined: false, peerReady: false };
    joined = true;

    const iceServers =
      Array.isArray(joinAck?.iceServers) && joinAck.iceServers.length > 0
        ? joinAck.iceServers
        : (fallbackIceServers ?? [{ urls: 'stun:stun.l.google.com:19302' }]);

    // NOTE: relayCredentialExpiresAt === null is valid for static Metered TURN credentials.
    const peerConn = new RTCPeerConnection({
      iceServers: iceServers.map((s) => ({
        urls: s.urls,
        ...(s.username ? { username: s.username } : {}),
        ...(s.credential ? { credential: s.credential } : {}),
      })),
    });
    pc = peerConn;
    remoteStream = new MediaStream([]);

    for (const track of (localStream ?? stream).getTracks()) {
      peerConn.addTrack(track, localStream ?? stream);
    }

    peerConn.addEventListener('icecandidate', (evt) => {
      if (disposed || !evt.candidate) return;
      const rawCand = evt.candidate.candidate ?? '';
      if (!rawCand || rawCand.length > MAX_ICE_CANDIDATE_LENGTH) return;
      const sdpMid =
        typeof evt.candidate.sdpMid === 'string' && evt.candidate.sdpMid.length <= MAX_SDP_MID_LENGTH
          ? evt.candidate.sdpMid
          : null;
      const sdpMLineIndex =
        typeof evt.candidate.sdpMLineIndex === 'number' &&
        Number.isInteger(evt.candidate.sdpMLineIndex) &&
        evt.candidate.sdpMLineIndex >= 0 &&
        evt.candidate.sdpMLineIndex <= 65_535
          ? evt.candidate.sdpMLineIndex
          : null;

      void emitCallWithAck(SOCKET_EVENTS.CALL_ICE, {
        consultationId,
        candidate: {
          candidate: rawCand,
          ...(sdpMid !== null ? { sdpMid } : {}),
          ...(sdpMLineIndex !== null ? { sdpMLineIndex } : {}),
        },
      }).catch(() => {
        // Ignore transient ICE relay error
      });
    });

    peerConn.addEventListener('track', (evt) => {
      if (disposed) return;
      if (evt.streams && evt.streams.length > 0) {
        remoteStream = evt.streams[0];
      } else if (evt.track) {
        const incoming = evt.track;
        const existing = remoteStream
          ? remoteStream.getTracks().filter((t) => t.id !== incoming.id)
          : [];
        // Rebuild the stream so the native renderer re-binds to the newly added track
        remoteStream = new MediaStream([...existing, incoming]);
      }

      if (evt.track) {
        evt.track.addEventListener('mute', emitRemoteStreamSnapshot);
        evt.track.addEventListener('unmute', emitRemoteStreamSnapshot);
        evt.track.addEventListener('ended', emitRemoteStreamSnapshot);
      }
      emitRemoteStreamSnapshot();
    });

    const handleConnChange = () => {
      if (disposed || !pc) return;
      const state = pc.connectionState;
      const iceState = pc.iceConnectionState;
      if (state === 'connected' || iceState === 'connected' || iceState === 'completed') {
        mediaConnected = true;
        callbacks.onStateChange('connected');
        if (needsVideoRenegotiation && !videoSendNegotiated && hasCameraState) {
          void enqueueSignalingOp(async () => {
            await renegotiateInternal();
          });
        }
      } else if (state === 'disconnected' || iceState === 'disconnected') {
        mediaConnected = false;
        callbacks.onStateChange('reconnecting');
      } else if (state === 'failed' || iceState === 'failed') {
        mediaConnected = false;
        callbacks.onError('Media connection could not be established across your network.');
      }
    };

    peerConn.addEventListener('connectionstatechange', handleConnChange);
    peerConn.addEventListener('iceconnectionstatechange', handleConnChange);

    heartbeatTimer = setInterval(() => {
      if (disposed || !joined) return;
      void emitCallWithAck<FeTypes.RealtimeCallHeartbeatAck>(SOCKET_EVENTS.CALL_HEARTBEAT, {
        consultationId,
      }).catch((err) => {
        if (!disposed) {
          callbacks.onError(err instanceof Error ? err.message : 'Call session heartbeat failed.');
        }
      });
    }, CALL_HEARTBEAT_INTERVAL_MS);

    localReady = true;
    const readyAck = await emitCallWithAck<FeTypes.RealtimeCallSignalAck>(SOCKET_EVENTS.CALL_READY, {
      consultationId,
    });

    if (readyAck?.peerReady) {
      peerReady = true;
    }

    if (peerReady && isCaller) {
      await maybeSendOffer();
    } else if (!disposed) {
      callbacks.onStateChange('waiting_peer');
    }

    return { joined: true, peerReady };
  };

  const setMuted = (muted: boolean): boolean => {
    isMutedState = muted;
    if (localStream) {
      for (const track of localStream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
    return isMutedState;
  };

  const setCameraEnabled = async (enabled: boolean): Promise<boolean> => {
    if (disposed || mode !== 'video') {
      return false;
    }

    if (!enabled) {
      if (localStream) {
        for (const vTrack of localStream.getVideoTracks()) {
          vTrack.enabled = false;
          try {
            localStream.removeTrack(vTrack);
          } catch {
            // Ignore removeTrack issues
          }
          try {
            vTrack.stop();
          } catch {
            // Ignore stop issues
          }
        }
      }
      hasCameraState = false;
      needsVideoRenegotiation = false;
      emitLocalStreamSnapshot();
      if (pc) {
        await enqueueSignalingOp(async () => {
          if (disposed || !pc) return;
          const videoTransceiver = pc.getTransceivers().find((tr) => {
            const kind = tr.sender?.track?.kind ?? tr.receiver?.track?.kind ?? '';
            return kind === 'video';
          });
          const videoSender =
            videoTransceiver?.sender ?? pc.getSenders().find((s) => s.track?.kind === 'video');
          if (videoSender) {
            await videoSender.replaceTrack(null).catch(() => {});
          }
        });
      }
      return false;
    }

    if (!joined || !pc) {
      return false;
    }

    // Request permissions and open camera outside the signaling queue so prompts never stall SDP.
    const perms = await requestCallPermissions(true);
    if (!perms.cameraGranted || disposed || !pc) {
      return false;
    }

    const camStream = await mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'user',
        width: { ideal: 640 },
        height: { ideal: 480 },
      },
    });
    const newVideoTrack: MediaStreamTrack | undefined = camStream.getVideoTracks()[0];
    if (!newVideoTrack) return false;

    if (disposed || !pc) {
      newVideoTrack.stop();
      return false;
    }

    return enqueueSignalingOp(async () => {
      if (disposed || !pc) {
        newVideoTrack.stop();
        return false;
      }

      const existingAudio = localStream ? localStream.getAudioTracks() : [];
      if (localStream) {
        for (const oldVideo of localStream.getVideoTracks()) {
          if (oldVideo.id !== newVideoTrack.id) {
            try {
              oldVideo.stop();
            } catch {
              // Ignore stop issues
            }
          }
        }
      }
      localStream = new MediaStream([...existingAudio, newVideoTrack]);

      const videoTransceiver = pc.getTransceivers().find((tr) => {
        const kind = tr.sender?.track?.kind ?? tr.receiver?.track?.kind ?? '';
        return kind === 'video';
      });
      if (videoTransceiver) {
        if (videoTransceiver.direction === 'recvonly') {
          videoTransceiver.direction = 'sendrecv';
        }
        await videoTransceiver.sender.replaceTrack(newVideoTrack);
      } else {
        pc.addTrack(newVideoTrack, localStream);
      }

      hasCameraState = true;
      emitLocalStreamSnapshot();

      if (!videoSendNegotiated) {
        needsVideoRenegotiation = true;
        await flushDeferredVideoRenegotiationInternal();
      }
      return true;
    });
  };

  const switchCamera = (): boolean => {
    if (!localStream || !hasCameraState) return false;
    const vTrack = localStream.getVideoTracks()[0];
    if (!vTrack || typeof vTrack._switchCamera !== 'function') return false;
    vTrack._switchCamera();
    return true;
  };

  const end = async (emitSocketEnd: boolean): Promise<void> => {
    const wasJoined = joined;
    disposed = true;
    joined = false;
    registerActiveCallTeardown(null);

    if (emitSocketEnd && wasJoined && consultationsSocket.connected) {
      await emitCallWithAck<FeTypes.RealtimeCallEndAck>(SOCKET_EVENTS.CALL_END, {
        consultationId,
      }).catch(() => {});
    }

    cleanupResources();
  };

  return {
    start,
    setMuted,
    setCameraEnabled,
    switchCamera,
    end,
    isJoined: () => joined,
  };
}

