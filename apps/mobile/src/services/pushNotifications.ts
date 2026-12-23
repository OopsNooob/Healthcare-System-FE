import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AuthorizationStatus,
  getInitialNotification,
  getMessaging,
  getToken,
  hasPermission,
  isDeviceRegisteredForRemoteMessages,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  registerDeviceForRemoteMessages,
  requestPermission,
  type Messaging,
  type RemoteMessage,
} from '@react-native-firebase/messaging';
import { PermissionsAndroid, Platform } from 'react-native';
import { extractApiErrorContext } from '@healthcare/api-client';
import { mobileApi, type FeTypes } from '@repo/shared-hooks';
import i18n from '@/i18n';

const PUSH_DEVICE_CACHE_KEY = 'push_device_registration_v1';
const PUSH_PERMISSION_PROMPTED_KEY = 'push_permission_prompted_v1';

export type PushPermissionStatus = 'granted' | 'denied' | 'blocked' | 'unavailable';

export interface CachedPushDevice {
  id: string;
  platform: 'ios' | 'android' | 'web';
  version: string;
  tokenFingerprint: string;
}

export type PushDispatchEvent =
  | {
      kind: 'call_state';
      callId: string;
      consultationId?: string;
      status?: string;
      source: 'foreground' | 'opened' | 'initial';
    }
  | {
      kind: 'inbox';
      notificationId?: string;
      category?: string;
      resourceType?: string;
      resourceId?: string;
      source: 'foreground' | 'opened' | 'initial';
    };

type PushEventListener = (event: PushDispatchEvent) => void;

const listeners = new Set<PushEventListener>();
let syncInFlight: Promise<FeTypes.DeviceTokenResponse | null> | null = null;

function hashTokenFingerprint(token: string): string {
  let hash = 2166136261;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function getSafeMessaging(): Messaging | null {
  if (Platform.OS === 'web') return null;
  try {
    return getMessaging();
  } catch {
    return null;
  }
}

export function isNativePushAvailable(): boolean {
  return getSafeMessaging() !== null;
}

export async function getCachedRegisteredDevice(): Promise<CachedPushDevice | null> {
  try {
    const raw = await AsyncStorage.getItem(PUSH_DEVICE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedPushDevice>;
    if (!parsed || typeof parsed.id !== 'string' || typeof parsed.version !== 'string') {
      return null;
    }
    return {
      id: parsed.id,
      platform: parsed.platform ?? (Platform.OS === 'ios' ? 'ios' : 'android'),
      version: parsed.version,
      tokenFingerprint: typeof parsed.tokenFingerprint === 'string' ? parsed.tokenFingerprint : '',
    };
  } catch {
    return null;
  }
}

export async function saveCachedRegisteredDevice(
  device: FeTypes.DeviceTokenResponse,
  tokenFingerprint = '',
): Promise<void> {
  const payload: CachedPushDevice = {
    id: device.id,
    platform: device.platform,
    version: String(device.version),
    tokenFingerprint,
  };
  await AsyncStorage.setItem(PUSH_DEVICE_CACHE_KEY, JSON.stringify(payload)).catch(() => {});
}

export async function clearCachedRegisteredDevice(): Promise<void> {
  await AsyncStorage.removeItem(PUSH_DEVICE_CACHE_KEY).catch(() => {});
}

export async function getPushNotificationPermissionStatus(): Promise<PushPermissionStatus> {
  if (Platform.OS === 'web') return 'unavailable';
  const messaging = getSafeMessaging();
  if (!messaging) return 'unavailable';
  try {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
      if (permission) {
        const granted = await PermissionsAndroid.check(permission);
        return granted ? 'granted' : 'denied';
      }
    }
    const status = await hasPermission(messaging);
    return status === AuthorizationStatus.AUTHORIZED ||
      status === AuthorizationStatus.PROVISIONAL
      ? 'granted'
      : 'denied';
  } catch {
    return 'denied';
  }
}

export async function requestPushNotificationPermissionDetailed(): Promise<PushPermissionStatus> {
  if (Platform.OS === 'web') return 'unavailable';
  try {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
      if (permission) {
        const alreadyGranted = await PermissionsAndroid.check(permission);
        if (!alreadyGranted) {
          const result = await PermissionsAndroid.request(permission);
          await AsyncStorage.setItem(PUSH_PERMISSION_PROMPTED_KEY, '1').catch(() => {});
          if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
            return 'blocked';
          }
          if (result !== PermissionsAndroid.RESULTS.GRANTED) {
            return 'denied';
          }
        }
      }
    }

    const messaging = getSafeMessaging();
    if (!messaging) return 'unavailable';

    const status = await requestPermission(messaging);
    return status === AuthorizationStatus.AUTHORIZED ||
      status === AuthorizationStatus.PROVISIONAL
      ? 'granted'
      : 'denied';
  } catch {
    return 'denied';
  }
}

export async function requestPushNotificationPermission(): Promise<boolean> {
  return (await requestPushNotificationPermissionDetailed()) === 'granted';
}

async function resolveDeviceLocale(explicit?: 'vi' | 'en'): Promise<'vi' | 'en'> {
  if (explicit === 'vi' || explicit === 'en') return explicit;
  const saved = await AsyncStorage.getItem('app_language').catch(() => null);
  const raw = (saved || i18n.language || 'vi').toLowerCase();
  return raw.startsWith('en') ? 'en' : 'vi';
}

export async function syncCurrentDevicePushToken(opts?: {
  requestPermission?: boolean;
  promptOnceIfUndetermined?: boolean;
  locale?: 'vi' | 'en';
}): Promise<FeTypes.DeviceTokenResponse | null> {
  if (syncInFlight) {
    if (!opts?.locale) {
      return syncInFlight;
    }
    await syncInFlight.catch(() => null);
  }

  const run = async (): Promise<FeTypes.DeviceTokenResponse | null> => {
    const messaging = getSafeMessaging();
    if (!messaging) return null;

    if (opts?.requestPermission) {
      const granted = await requestPushNotificationPermission();
      if (!granted) return null;
    } else {
      const currentStatus = await getPushNotificationPermissionStatus();
      if (currentStatus !== 'granted') {
        if (opts?.promptOnceIfUndetermined) {
          const alreadyPrompted = await AsyncStorage.getItem(
            PUSH_PERMISSION_PROMPTED_KEY,
          ).catch(() => null);
          if (!alreadyPrompted) {
            await AsyncStorage.setItem(PUSH_PERMISSION_PROMPTED_KEY, '1').catch(() => {});
            const granted = await requestPushNotificationPermission();
            if (!granted) return null;
          } else {
            return null;
          }
        } else {
          return null;
        }
      }
    }

    try {
      if (Platform.OS === 'ios' && !isDeviceRegisteredForRemoteMessages(messaging)) {
        await registerDeviceForRemoteMessages(messaging).catch(() => {});
      }

      const fcmToken = await getToken(messaging);
      if (!fcmToken || typeof fcmToken !== 'string') {
        return null;
      }

      const platform: 'ios' | 'android' = Platform.OS === 'ios' ? 'ios' : 'android';
      const locale = await resolveDeviceLocale(opts?.locale);
      const res = await mobileApi.notificationDevicesRegister({
        body: {
          token: fcmToken,
          platform,
          locale,
        },
      });

      const device = res?.data;
      if (device?.id) {
        await saveCachedRegisteredDevice(device, hashTokenFingerprint(fcmToken));
        return device;
      }
      return null;
    } catch (err) {
      const ctx = extractApiErrorContext(err);
      if (
        ctx.code === 'DEVICE_ACCOUNT_NOT_ELIGIBLE' ||
        ctx.code === 'DEVICE_ACTIVE_SESSION_REQUIRED' ||
        ctx.status === 401 ||
        ctx.status === 403
      ) {
        return null;
      }
      return null;
    }
  };

  syncInFlight = run().finally(() => {
    syncInFlight = null;
  });

  return syncInFlight;
}

export async function unregisterCurrentDevicePushToken(): Promise<void> {
  const cached = await getCachedRegisteredDevice();
  if (!cached?.id) {
    await clearCachedRegisteredDevice();
    return;
  }

  try {
    await mobileApi.notificationDevicesRemove({
      params: { id: cached.id },
      headers: { 'X-Device-Version': cached.version },
    });
  } catch (err) {
    const ctx = extractApiErrorContext(err);
    if (ctx.code === 'DEVICE_NOT_FOUND_OR_STALE_VERSION' || ctx.status === 409) {
      try {
        const listRes = await mobileApi.notificationDevicesList({
          query: { page: 1, limit: 20 },
        });
        const match = (listRes?.data ?? []).find((d) => d.id === cached.id);
        if (match) {
          await mobileApi.notificationDevicesRemove({
            params: { id: match.id },
            headers: { 'X-Device-Version': String(match.version) },
          });
        }
      } catch {
        // Logout must never hang or fail on best-effort push cleanup
      }
    }
  } finally {
    await clearCachedRegisteredDevice();
  }
}

export function subscribePushEvents(listener: PushEventListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emitPushEvent(event: PushDispatchEvent): void {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      // Keep independent push subscribers isolated
    }
  }
}

function dispatchRemoteMessage(
  remoteMessage: RemoteMessage | null | undefined,
  source: 'foreground' | 'opened' | 'initial',
): void {
  const data = remoteMessage?.data;
  if (!data || typeof data !== 'object') return;

  const rawType = typeof data.type === 'string' ? data.type : '';
  const callId = typeof data.callId === 'string' ? data.callId.trim() : '';

  if (
    (rawType === 'consultation_call_state.v1' ||
      rawType === 'consultation_call_invitation.v1') &&
    callId
  ) {
    emitPushEvent({
      kind: 'call_state',
      callId,
      consultationId:
        typeof data.consultationId === 'string' ? data.consultationId.trim() : undefined,
      status: typeof data.status === 'string' ? data.status.trim() : undefined,
      source,
    });
    return;
  }

  emitPushEvent({
    kind: 'inbox',
    notificationId:
      typeof data.notificationId === 'string' ? data.notificationId.trim() : undefined,
    category: typeof data.category === 'string' ? data.category.trim() : undefined,
    resourceType:
      typeof data.resourceType === 'string' ? data.resourceType.trim() : undefined,
    resourceId: typeof data.resourceId === 'string' ? data.resourceId.trim() : undefined,
    source,
  });
}

export function subscribeForegroundPushHandlers(): () => void {
  const messaging = getSafeMessaging();
  if (!messaging) {
    return () => {};
  }

  let active = true;
  const unsubMessage = onMessage(messaging, (remoteMessage) => {
    if (active) dispatchRemoteMessage(remoteMessage, 'foreground');
  });

  const unsubOpened = onNotificationOpenedApp(messaging, (remoteMessage) => {
    if (active) dispatchRemoteMessage(remoteMessage, 'opened');
  });

  const unsubTokenRefresh = onTokenRefresh(messaging, () => {
    if (active) {
      void syncCurrentDevicePushToken({ requestPermission: false });
    }
  });

  void getInitialNotification(messaging)
    .then((initialMessage) => {
      if (active && initialMessage) {
        dispatchRemoteMessage(initialMessage, 'initial');
      }
    })
    .catch(() => {});

  return () => {
    active = false;
    unsubMessage();
    unsubOpened();
    unsubTokenRefresh();
  };
}

