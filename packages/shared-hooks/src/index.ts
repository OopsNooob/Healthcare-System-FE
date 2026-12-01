import {
  SOCKET_EVENTS as RAW_SOCKET_EVENTS,
  type FeTypes,
} from "@healthcare/api-client";

export * from "./storage";
export * from "./api";
export {
  createFeApiSdk,
  normalizePaginatedList,
  normalizeCursorList,
  buildPaginationParams,
  generateIdempotencyKey,
  SOCKET_NAMESPACES,
  type ApiExecutor,
  type FeApiSdk,
  type PaginatedResult,
  type CursorPaginatedResult,
} from "@healthcare/api-client";

export type { FeTypes };

export const SOCKET_EVENTS = {
  ...RAW_SOCKET_EVENTS,
  JOIN_CONSULTATION: RAW_SOCKET_EVENTS.chat.client.joinConsultation,
  LEAVE_CONSULTATION: RAW_SOCKET_EVENTS.chat.client.leaveConsultation,
  CONSULTATION_MESSAGE: RAW_SOCKET_EVENTS.chat.server.consultationMessage,
  USER_STATUS_CHANGED: RAW_SOCKET_EVENTS.presence.server.userStatusChanged,
  CONSULTATION_MESSAGE_NOTIFICATION:
    RAW_SOCKET_EVENTS.notifications.server.consultationMessageNotification,
  CONSULTATION_HEARTBEAT:
    RAW_SOCKET_EVENTS.consultations.client.consultationHeartbeat,
  CONSULTATIONS_CHANGED:
    RAW_SOCKET_EVENTS.consultations.server.consultationChanged,
  QUEUE_CHANGED: RAW_SOCKET_EVENTS.consultations.server.queueChanged,
  QUEUE_CALLED: RAW_SOCKET_EVENTS.consultations.server.queueCalled,
  NOTIFICATIONS_V1: RAW_SOCKET_EVENTS.notifications.server.notificationsV1,
  CALL_JOIN: RAW_SOCKET_EVENTS.consultations.client.callJoin,
  CALL_HEARTBEAT: RAW_SOCKET_EVENTS.consultations.client.callHeartbeat,
  CALL_READY: RAW_SOCKET_EVENTS.consultations.client.callReady,
  CALL_OFFER: RAW_SOCKET_EVENTS.consultations.client.callOffer,
  CALL_ANSWER: RAW_SOCKET_EVENTS.consultations.client.callAnswer,
  CALL_ICE: RAW_SOCKET_EVENTS.consultations.client.callIce,
  CALL_LEAVE: RAW_SOCKET_EVENTS.consultations.client.callLeave,
  CALL_END: RAW_SOCKET_EVENTS.consultations.client.callEnd,
  CALL_SIGNAL: RAW_SOCKET_EVENTS.consultations.server.callSignal,
  CALL_INVITATION_CHANGED:
    RAW_SOCKET_EVENTS.consultations.server.callInvitationChanged,
  SESSION_REVOKED: RAW_SOCKET_EVENTS.consultations.server.sessionRevoked,
} as const;
export * from "./hooks/auth/useLogin";
export * from "./hooks/auth/useLogout";
export * from "./hooks/auth/useAuthSessions";
export * from "./hooks/auth/useSignUp";
export * from "./hooks/auth/useVerifyEmail";
export * from "./hooks/auth/useRestoreDoctorReapplication";
export * from "./hooks/auth/useChangePassword";
export * from "./hooks/auth/useConfirmOtp";
export * from "./hooks/auth/useForgotPassword";
export * from "./hooks/auth/useDoctorPrefillData";
export * from "./store/useAuthStore";
export * from "./services/auth/login.service";
export * from "./services/auth/logout.service";
export * from "./services/auth/signup.service";
export * from "./services/auth/change-password.service";
export * from "./services/auth/confirm-otp.service";
export * from "./services/auth/forgot-password.service";
export * from "./services/health-metrics.service";
export * from "./hooks/useHealthMetrics";
export * from "./utils/useMetricStatus";
