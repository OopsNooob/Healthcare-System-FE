import { useFonts } from 'expo-font';
import * as Linking from 'expo-linking';
import {
  Stack,
  ThemeProvider as NavigationThemeProvider,
  DarkTheme,
  DefaultTheme,
  usePathname,
  useRouter,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Toast from 'react-native-toast-message';
import { useTranslation } from 'react-i18next';
import "../global.css";
import '../i18n';
import { useDeviceContext } from 'twrnc';
import { twInstance } from '@/tw';
import { ThemeProvider as AppThemeProvider, useThemeContext } from '@/context/ThemeContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  SOCKET_EVENTS,
  connectConsultationsSocket,
  connectNotificationsSocket,
  connectPresenceSocket,
  consultationsSocket,
  disconnectAllSockets,
  mobileApi,
  notificationsSocket,
  onSessionExpired,
  presenceSocket,
  reconnectActiveSockets,
  setApiBaseUrl as setSharedHooksApiBaseUrl,
  setStorageProvider,
  triggerSessionRevoked,
  useSharedAuthStore,
  type FeTypes,
} from '@repo/shared-hooks';
import { setApiBaseUrl as setClientApiBaseUrl, setTokenGetter } from '@healthcare/api-client';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SessionExpiredModal } from '@/components/modals';
import { AppToast } from '@/components/ui/AppToast';
import { unwrapCallInvitationResponse } from '@/hooks/useConsultationCall';
import {
  subscribeForegroundPushHandlers,
  subscribePushEvents,
  syncCurrentDevicePushToken,
} from '@/services/pushNotifications';
import { forceTeardownActiveCall } from '@/services/rtcCallManager';
import { resolveMobileApiBaseUrl } from '@/utils/apiUrl';

const resolvedApiBaseUrl = resolveMobileApiBaseUrl();

setStorageProvider(AsyncStorage);
setTokenGetter(() => AsyncStorage.getItem('accessToken'));
setSharedHooksApiBaseUrl(resolvedApiBaseUrl);
setClientApiBaseUrl(resolvedApiBaseUrl);

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const CustomDarkTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    card: '#0f172a',
    border: '#1e293b',
  },
};

const CustomDefaultTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    card: '#ffffff',
    border: '#f1f5f9',
  },
};

const PUBLIC_AUTH_PATHS = new Set([
  '/',
  '/login',
  '/register',
  '/verify-email',
  '/oauth-callback',
  '/oauth/callback',
  '/forgot-password',
  '/confirm-otp',
]);

function isPublicAuthPath(path: string | null | undefined): boolean {
  if (!path) return true;
  const normalized = path.replace(/^\/\(auth\)(?=\/|$)/, '').replace(/\/+$/, '') || '/';
  return PUBLIC_AUTH_PATHS.has(normalized);
}

function RootNavigator() {
  const { isDark } = useThemeContext();
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  const incomingUrl = Linking.useURL();
  const handledDeepLinkRef = useRef<string | null>(null);
  const handledIncomingCallIdsRef = useRef<Set<string>>(new Set());
  const appStateRef = useRef(AppState.currentState);
  const [sessionExpiredVisible, setSessionExpiredVisible] = useState(false);
  const token = useSharedAuthStore((s) => s.token);
  const user = useSharedAuthStore((s) => s.user);
  const isAuthenticated = useSharedAuthStore((s) => s.isAuthenticated);
  const logout = useSharedAuthStore((s) => s.logout);

  useEffect(() => {
    pathnameRef.current = pathname;
    if (isPublicAuthPath(pathname)) {
      setSessionExpiredVisible(false);
    }
  }, [pathname]);

  useEffect(() => {
    return onSessionExpired(() => {
      if (!isPublicAuthPath(pathnameRef.current)) {
        setSessionExpiredVisible(true);
      }
    });
  }, []);

  const handleSessionExpiredConfirm = useCallback(async () => {
    setSessionExpiredVisible(false);
    forceTeardownActiveCall();
    disconnectAllSockets();
    queryClient.clear();
    logout();
    await Promise.all([
      AsyncStorage.removeItem('accessToken'),
      AsyncStorage.removeItem('refreshToken'),
    ]).catch(() => {});
    router.replace('/(auth)/login');
  }, [logout, router]);

  useEffect(() => {
    if (!incomingUrl || handledDeepLinkRef.current === incomingUrl) return;
    const parsed = Linking.parse(incomingUrl);
    const normalizedHost = (parsed.hostname || '').replace(/^\/+/, '').toLowerCase();
    const normalizedPath = (parsed.path || '').replace(/^\/+/, '').toLowerCase();
    const routeTarget = normalizedPath || normalizedHost;

    const isOAuthCallback =
      (normalizedHost === 'oauth' && normalizedPath === 'callback') ||
      routeTarget === 'oauth/callback' ||
      routeTarget === 'oauth-callback';

    if (isOAuthCallback) {
      handledDeepLinkRef.current = incomingUrl;
      const ticket = typeof parsed.queryParams?.ticket === 'string' ? parsed.queryParams.ticket.trim() : '';
      const error = typeof parsed.queryParams?.error === 'string' ? parsed.queryParams.error.trim() : '';
      const navTimer = setTimeout(() => {
        const current = (pathnameRef.current || '').replace(/\/+$/, '');
        if (current !== '/oauth-callback' && current !== '/oauth/callback') {
          router.replace({
            pathname: '/(auth)/oauth-callback',
            params: {
              ...(ticket ? { ticket } : {}),
              ...(error ? { error } : {}),
            },
          });
        }
      }, 120);
      return () => clearTimeout(navTimer);
    }

    const isFamilyRedeem =
      (normalizedHost === 'family-links' && normalizedPath.startsWith('redeem')) ||
      routeTarget === 'family-links/redeem' ||
      routeTarget.startsWith('family-links/redeem');

    if (isFamilyRedeem && isAuthenticated && user?.role === 'patient') {
      handledDeepLinkRef.current = incomingUrl;
      const inviteToken =
        typeof parsed.queryParams?.token === 'string' ? parsed.queryParams.token.trim() : '';
      const inviteCode =
        typeof parsed.queryParams?.code === 'string'
          ? parsed.queryParams.code.trim()
          : typeof parsed.queryParams?.shortCode === 'string'
            ? parsed.queryParams.shortCode.trim()
            : '';
      router.replace({
        pathname: '/(patient)/family',
        params: {
          ...(inviteToken ? { inviteToken } : {}),
          ...(inviteCode ? { inviteCode } : {}),
        },
      });
      return;
    }

    if (
      (routeTarget === 'premium' || Boolean(parsed.queryParams?.vnpay)) &&
      isAuthenticated &&
      user?.role === 'patient'
    ) {
      handledDeepLinkRef.current = incomingUrl;
      if (pathname !== '/premium') {
        router.replace({
          pathname: '/(patient)/premium',
          params: { vnpay: 'return' },
        });
      }
    }
  }, [incomingUrl, isAuthenticated, user?.role, pathname, router]);

  const tryRouteIncomingCall = useCallback(
    async (callId: string, preferredConsultationId?: string, fromPush = false) => {
      if (!isAuthenticated || !user?.id || !callId) return;
      if (user.role !== 'patient' && user.role !== 'doctor') return;
      if (handledIncomingCallIdsRef.current.has(callId)) return;

      const currentPath = pathnameRef.current || '';
      if (currentPath.includes('incoming-call') || currentPath.includes('video-call')) {
        return;
      }

      try {
        const res = fromPush || !preferredConsultationId
          ? await mobileApi.callInvitationsGetFromPush({ params: { callId } })
          : await mobileApi.callInvitationsGet({
              params: { id: preferredConsultationId, callId },
            });
        const inv = unwrapCallInvitationResponse(res);
        if (!inv || inv.status !== 'ringing' || inv.calleeId !== user.id) {
          return;
        }
        if (handledIncomingCallIdsRef.current.has(inv.id)) return;
        handledIncomingCallIdsRef.current.add(inv.id);
        if (handledIncomingCallIdsRef.current.size > 50) {
          handledIncomingCallIdsRef.current.clear();
          handledIncomingCallIdsRef.current.add(inv.id);
        }

        const targetPath =
          user.role === 'doctor'
            ? '/call/doctor-incoming-call'
            : '/call/patient-incoming-call';
        router.push({
          pathname: targetPath,
          params: {
            consultationId: inv.consultationId,
            callId: inv.id,
            mode: inv.mode,
            ...(fromPush ? { fromPush: '1' } : {}),
            ...(inv.callerName ? { callerName: inv.callerName } : {}),
          },
        });
      } catch {
        // Ignore stale or revoked call verification errors
      }
    },
    [isAuthenticated, router, user?.id, user?.role],
  );

  useEffect(() => {
    if (isAuthenticated && token) {
      void connectNotificationsSocket(token);
      void connectPresenceSocket(token);
      void connectConsultationsSocket(token);
      void syncCurrentDevicePushToken({
        requestPermission: false,
        promptOnceIfUndetermined: true,
      });
    } else {
      void connectNotificationsSocket(undefined);
      void connectPresenceSocket(undefined);
      void connectConsultationsSocket(undefined);
    }
  }, [isAuthenticated, token]);

  useEffect(() => {
    if (!isAuthenticated || !token) return;
    appStateRef.current = AppState.currentState;
    const subscription = AppState.addEventListener('change', (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;
      if ((prevState === 'background' || prevState === 'inactive') && nextState === 'active') {
        void reconnectActiveSockets(token);
        void queryClient.invalidateQueries();
      }
    });
    return () => {
      subscription.remove();
    };
  }, [isAuthenticated, token]);

  useEffect(() => {
    if (!isAuthenticated || !token) return;
    const unsubForeground = subscribeForegroundPushHandlers();
    const unsubPushEvents = subscribePushEvents((evt) => {
      if (evt.kind === 'call_state' && evt.callId) {
        void tryRouteIncomingCall(evt.callId, evt.consultationId, true);
      }
    });

    const handleCallInvitationChanged = (evt: FeTypes.RtcCallInvitationChanged) => {
      if (evt?.status === 'ringing' && evt.callId) {
        void tryRouteIncomingCall(evt.callId, evt.consultationId, false);
      }
    };

    const handleSessionRevoked = () => {
      forceTeardownActiveCall();
      disconnectAllSockets();
      Toast.show({
        type: 'error',
        text1: t('mobile.session_revoked_title', 'Session Revoked'),
        text2: t('mobile.session_revoked_desc', 'Your session was revoked. Please sign in again.'),
      });
      triggerSessionRevoked();
    };

    const sock = consultationsSocket as unknown as {
      on: (event: string, cb: (payload: never) => void) => void;
      off: (event: string, cb: (payload: never) => void) => void;
    };
    const nSock = notificationsSocket as unknown as {
      on: (event: string, cb: (payload: never) => void) => void;
      off: (event: string, cb: (payload: never) => void) => void;
    };

    sock.on(
      SOCKET_EVENTS.CALL_INVITATION_CHANGED,
      handleCallInvitationChanged as (payload: never) => void,
    );
    sock.on(SOCKET_EVENTS.SESSION_REVOKED, handleSessionRevoked as (payload: never) => void);
    nSock.on(SOCKET_EVENTS.SESSION_REVOKED, handleSessionRevoked as (payload: never) => void);

    return () => {
      unsubForeground();
      unsubPushEvents();
      sock.off(
        SOCKET_EVENTS.CALL_INVITATION_CHANGED,
        handleCallInvitationChanged as (payload: never) => void,
      );
      sock.off(SOCKET_EVENTS.SESSION_REVOKED, handleSessionRevoked as (payload: never) => void);
      nSock.off(SOCKET_EVENTS.SESSION_REVOKED, handleSessionRevoked as (payload: never) => void);
    };
  }, [isAuthenticated, t, token, tryRouteIncomingCall]);

  useEffect(() => {
    const handleAccountBanned = (payload?: { reason?: string }) => {
      setSessionExpiredVisible(false);
      forceTeardownActiveCall();
      disconnectAllSockets();
      queryClient.clear();
      void Promise.all([
        AsyncStorage.removeItem('accessToken'),
        AsyncStorage.removeItem('refreshToken'),
      ]);
      logout();
      Toast.show({
        type: 'error',
        text1: t('mobile.account_banned', 'Account Suspended'),
        text2:
          payload?.reason ||
          t('mobile.account_banned_desc', 'Your account has been suspended by an administrator.'),
      });
      router.replace('/(auth)/login');
    };

    notificationsSocket.on(
      SOCKET_EVENTS.notifications.server.accountBanned,
      handleAccountBanned,
    );
    return () => {
      notificationsSocket.off(
        SOCKET_EVENTS.notifications.server.accountBanned,
        handleAccountBanned,
      );
    };
  }, [logout, router, t]);

  return (
    <NavigationThemeProvider value={isDark ? CustomDarkTheme : CustomDefaultTheme}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(patient)" options={{ headerShown: false }} />
        <Stack.Screen name="(doctor)" options={{ headerShown: false }} />
        <Stack.Screen
          name="call/patient-incoming-call"
          options={{ headerShown: false, animation: 'fade' }}
        />
        <Stack.Screen
          name="call/patient-video-call"
          options={{ headerShown: false, animation: 'fade' }}
        />
        <Stack.Screen
          name="call/doctor-incoming-call"
          options={{ headerShown: false, animation: 'fade' }}
        />
        <Stack.Screen
          name="call/doctor-video-call"
          options={{ headerShown: false, animation: 'fade' }}
        />
        <Stack.Screen name="+not-found" />
      </Stack>
      <SessionExpiredModal
        visible={sessionExpiredVisible}
        onConfirm={() => void handleSessionExpiredConfirm()}
      />
      <StatusBar style={isDark ? 'light' : 'dark'} />
    </NavigationThemeProvider>
  );
}

export default function RootLayout() {
  useDeviceContext(twInstance);
  const [loaded] = useFonts({
    // We can add custom fonts here later if needed
  });

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <KeyboardProvider>
        <QueryClientProvider client={queryClient}>
          <AppThemeProvider>
            <RootNavigator />
            <AppToast />
          </AppThemeProvider>
        </QueryClientProvider>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}
