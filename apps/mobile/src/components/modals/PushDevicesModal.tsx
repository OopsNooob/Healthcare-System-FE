import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import Toast from 'react-native-toast-message';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  RefreshCw,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react-native';
import { extractApiErrorContext } from '@healthcare/api-client';
import { mobileApi, type FeTypes } from '@repo/shared-hooks';
import { tw, twInstance } from '@/tw';
import { AppModalToast } from '@/components/ui/AppToast';
import { ListPaginationFooter } from '@/components/ui/ListPaginationFooter';
import { Skeleton } from '@/components/ui/Skeleton';
import { useThemeContext } from '@/context/ThemeContext';
import { extractApiErrorMessage } from '@/utils/apiError';
import {
  clearCachedRegisteredDevice,
  getCachedRegisteredDevice,
  getPushNotificationPermissionStatus,
  isNativePushAvailable,
  requestPushNotificationPermissionDetailed,
  syncCurrentDevicePushToken,
  type PushPermissionStatus,
} from '@/services/pushNotifications';

interface PushDevicesModalProps {
  visible: boolean;
  onClose: () => void;
}

const PAGE_LIMIT = 20;

export const PushDevicesModal: React.FC<PushDevicesModalProps> = ({ visible, onClose }) => {
  const { t } = useTranslation();
  useThemeContext();

  const [devices, setDevices] = useState<FeTypes.DeviceTokenResponse[]>([]);
  const [currentDeviceId, setCurrentDeviceId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState<number | undefined>(undefined);
  const [hasNextPage, setHasNextPage] = useState(false);

  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dateLocale = t('mobile.date_locale', 'vi-VN');
  const nativePushReady = isNativePushAvailable();
  const [permissionStatus, setPermissionStatus] = useState<PushPermissionStatus>(
    nativePushReady ? 'denied' : 'unavailable',
  );
  const reqSeqRef = useRef(0);
  const loadMoreLockRef = useRef(false);
  const pageRef = useRef(1);
  const hasNextPageRef = useRef(false);
  const loadingRef = useRef(false);
  const loadingMoreRef = useRef(false);

  const loadDevices = useCallback(
    async (mode: 'initial' | 'refresh' | 'more' = 'initial', currentPage = pageRef.current) => {
      if (
        mode === 'more' &&
        (loadingRef.current ||
          loadingMoreRef.current ||
          loadMoreLockRef.current ||
          !hasNextPageRef.current)
      ) {
        return;
      }

      const seq = ++reqSeqRef.current;
      if (mode === 'initial') {
        loadingRef.current = true;
        setLoading(true);
      }
      if (mode === 'refresh') setRefreshing(true);
      if (mode === 'more') {
        loadMoreLockRef.current = true;
        loadingMoreRef.current = true;
        setLoadingMore(true);
      } else {
        loadMoreLockRef.current = false;
        setError(null);
      }

      const targetPage = mode === 'more' ? currentPage + 1 : 1;

      try {
        const [res, cached, perm] = await Promise.all([
          mobileApi.notificationDevicesList({
            query: { page: targetPage, limit: PAGE_LIMIT },
          }),
          getCachedRegisteredDevice(),
          getPushNotificationPermissionStatus(),
        ]);

        if (seq !== reqSeqRef.current) return;

        setPermissionStatus(perm);
        setCurrentDeviceId(cached?.id ?? null);
        const rows = Array.isArray(res?.data) ? res.data : [];
        const remoteHasNext = Boolean(res?.pagination?.hasNextPage);
        const remoteTotal = (res?.pagination as { total?: number } | undefined)?.total;

        setDevices((prev) => {
          if (mode !== 'more') return rows;
          const seen = new Set(prev.map((d) => d.id));
          return [...prev, ...rows.filter((d) => !seen.has(d.id))];
        });
        pageRef.current = targetPage;
        setPage(targetPage);
        hasNextPageRef.current = remoteHasNext;
        setHasNextPage(remoteHasNext);
        if (typeof remoteTotal === 'number') {
          setTotalCount(remoteTotal);
        } else if (mode !== 'more') {
          setTotalCount(undefined);
        }
      } catch (err) {
        if (seq !== reqSeqRef.current) return;
        const msg = extractApiErrorMessage(err, 'mobile.push_devices_load_error');
        if (mode === 'more') {
          Toast.show({
            type: 'error',
            text1: t('mobile.error', 'Error'),
            text2: msg,
          });
        } else {
          setError(msg);
        }
      } finally {
        if (mode === 'more') {
          loadMoreLockRef.current = false;
        }
        if (seq === reqSeqRef.current) {
          loadingRef.current = false;
          loadingMoreRef.current = false;
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [t],
  );

  useEffect(() => {
    if (!visible) return;
    void loadDevices('initial', 1);
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void loadDevices('refresh', 1);
      }
    });
    return () => {
      sub.remove();
    };
  }, [loadDevices, visible]);

  const handleRegisterCurrent = async () => {
    if (isRegistering || removingId) return;

    if (!nativePushReady) {
      Toast.show({
        type: 'info',
        text1: t('mobile.push_devices_unavailable_title', 'Native Push Unavailable'),
        text2: t(
          'mobile.push_devices_unavailable_desc',
          'Push alerts require a native Android or iOS app build.',
        ),
      });
      return;
    }

    setIsRegistering(true);
    try {
      const perm = await requestPushNotificationPermissionDetailed();
      setPermissionStatus(perm);
      if (perm !== 'granted') {
        Toast.show({
          type: 'error',
          text1: t('mobile.push_devices_sync_failed_title', 'Could Not Register Device'),
          text2: t(
            'mobile.push_devices_permission_denied',
            'Please grant notification permission and make sure this account can use push alerts.',
          ),
        });
        return;
      }

      const synced = await syncCurrentDevicePushToken({ requestPermission: false });
      if (!synced) {
        Toast.show({
          type: 'error',
          text1: t('mobile.push_devices_sync_failed_title', 'Could Not Register Device'),
          text2: t(
            'mobile.push_devices_permission_denied',
            'Please grant notification permission and make sure this account can use push alerts.',
          ),
        });
        return;
      }

      Toast.show({
        type: 'success',
        text1: t('mobile.push_devices_synced_title', 'Device Registered'),
        text2: t(
          'mobile.push_devices_synced_desc',
          'This device is ready to receive alerts and incoming call notifications.',
        ),
      });
      await loadDevices('refresh', 1);
    } catch (err) {
      Toast.show({
        type: 'error',
        text1: t('mobile.error', 'Error'),
        text2: extractApiErrorMessage(err),
      });
    } finally {
      setIsRegistering(false);
    }
  };

  const confirmRemoveDevice = (device: FeTypes.DeviceTokenResponse) => {
    if (removingId || isRegistering) return;

    Alert.alert(
      t('mobile.push_devices_remove_confirm_title', 'Remove Push Device'),
      t(
        'mobile.push_devices_remove_confirm_body',
        'This device will stop receiving push notifications and incoming call alerts until signed in again.',
      ),
      [
        { text: t('mobile.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('mobile.push_devices_remove_btn', 'Remove'),
          style: 'destructive',
          onPress: () => {
            void executeRemoveDevice(device);
          },
        },
      ],
    );
  };

  const executeRemoveDevice = async (device: FeTypes.DeviceTokenResponse) => {
    if (removingId) return;
    setRemovingId(device.id);
    try {
      await mobileApi.notificationDevicesRemove({
        params: { id: device.id },
        headers: { 'X-Device-Version': String(device.version) },
      });

      const cached = await getCachedRegisteredDevice();
      if (cached?.id === device.id) {
        await clearCachedRegisteredDevice();
        setCurrentDeviceId(null);
      }

      setDevices((prev) => prev.filter((item) => item.id !== device.id));
      Toast.show({
        type: 'success',
        text1: t('mobile.push_devices_removed_title', 'Device Removed'),
      });
    } catch (err) {
      const ctx = extractApiErrorContext(err);
      if (ctx.code === 'DEVICE_NOT_FOUND_OR_STALE_VERSION' || ctx.status === 409) {
        Toast.show({
          type: 'info',
          text1: t('mobile.push_devices_version_changed', 'Device list updated'),
          text2: t(
            'mobile.push_devices_version_changed_desc',
            'Device registration version changed. List refreshed — please confirm removal again.',
          ),
        });
        await loadDevices('refresh', 1);
      } else {
        Toast.show({
          type: 'error',
          text1: t('mobile.error', 'Error'),
          text2: extractApiErrorMessage(err),
        });
      }
    } finally {
      setRemovingId(null);
    }
  };

  const formatDateTime = (iso?: string) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(dateLocale, {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  };

  const platformLabel = (platform: FeTypes.DeviceTokenResponse['platform']) => {
    if (platform === 'android') return t('mobile.push_devices_platform_android', 'Android');
    if (platform === 'ios') return t('mobile.push_devices_platform_ios', 'iPhone / iPad');
    return t('mobile.push_devices_platform_web', 'Web browser');
  };

  const isPermissionGranted = permissionStatus === 'granted';
  const isCurrentDeviceRegistered = Boolean(
    currentDeviceId && devices.some((d) => d.id === currentDeviceId),
  );
  const isPushFullyActive =
    nativePushReady && isPermissionGranted && isCurrentDeviceRegistered;

  const deviceStatusBadge = !nativePushReady
    ? {
        bg: 'bg-amber-100 dark:bg-amber-900/40',
        text: 'text-amber-700 dark:text-amber-300',
        label: t('mobile.push_devices_native_missing', 'Unsupported build'),
        hint: t(
          'mobile.push_devices_unavailable_desc',
          'Push alerts require a native Android or iOS app build.',
        ),
      }
    : !isPermissionGranted
      ? {
          bg: 'bg-rose-100 dark:bg-rose-900/40',
          text: 'text-rose-700 dark:text-rose-300',
          label: t('mobile.push_devices_permission_missing', 'Permission not granted'),
          hint: t(
            'mobile.push_devices_permission_needed_hint',
            'Notification permission is not granted yet, so push alerts and incoming calls cannot be delivered.',
          ),
        }
      : !isCurrentDeviceRegistered
        ? {
            bg: 'bg-amber-100 dark:bg-amber-900/40',
            text: 'text-amber-700 dark:text-amber-300',
            label: t('mobile.push_devices_not_registered', 'Not registered yet'),
            hint: t(
              'mobile.push_devices_sync_hint',
              'Tap below to grant notification permissions and sync this device with the server.',
            ),
          }
        : {
            bg: 'bg-emerald-100 dark:bg-emerald-900/40',
            text: 'text-emerald-700 dark:text-emerald-300',
            label: t('mobile.push_devices_native_ready', 'Push alerts ready'),
            hint: t(
              'mobile.push_devices_ready_hint',
              'This device has permission granted and is ready to receive medical alerts and incoming calls.',
            ),
          };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={tw('flex-1 justify-end bg-black/60')}>
        <View
          style={tw(
            'bg-white dark:bg-slate-900 rounded-t-3xl max-h-[88%] border-t border-slate-200 dark:border-slate-800',
          )}
        >
          {/* Header */}
          <View
            style={tw(
              'p-5 border-b border-slate-100 dark:border-slate-800 flex-row items-center justify-between',
            )}
          >
            <View style={tw('flex-row items-center flex-1 mr-3')}>
              <View
                style={tw(
                  'w-10 h-10 rounded-2xl bg-sky-100 dark:bg-sky-900/40 items-center justify-center mr-3',
                )}
              >
                <BellRing color={twInstance.color('text-sky-600 dark:text-sky-400')} size={20} />
              </View>
              <View style={tw('flex-1')}>
                <Text style={tw('text-lg font-bold text-slate-900 dark:text-white')}>
                  {t('mobile.push_devices_title', 'Push Notification Devices')}
                </Text>
                <Text style={tw('text-xs text-slate-500 dark:text-slate-400')}>
                  {t(
                    'mobile.push_devices_subtitle',
                    'Manage devices registered for alerts and incoming calls',
                  )}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              disabled={isRegistering || Boolean(removingId)}
              onPress={onClose}
              style={tw(
                'w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 items-center justify-center',
              )}
            >
              <X color={twInstance.color('text-slate-600 dark:text-slate-300')} size={18} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={tw('p-5 pb-10 gap-4')}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void loadDevices('refresh', 1)}
              />
            }
          >
            {/* Register / Sync current device card */}
            <View
              style={tw(
                'rounded-2xl p-4 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 gap-3',
              )}
            >
              <View style={tw('flex-row items-center justify-between')}>
                <Text style={tw('text-sm font-bold text-slate-900 dark:text-white flex-1 mr-2')}>
                  {t('mobile.push_devices_this_device_title', 'This Device')}
                </Text>
                <View style={tw(`px-2.5 py-1 rounded-full ${deviceStatusBadge.bg}`)}>
                  <Text style={tw(`text-[11px] font-bold ${deviceStatusBadge.text}`)}>
                    {deviceStatusBadge.label}
                  </Text>
                </View>
              </View>

              <Text style={tw('text-xs text-slate-600 dark:text-slate-300 leading-5')}>
                {deviceStatusBadge.hint}
              </Text>

              <TouchableOpacity
                disabled={isRegistering || Boolean(removingId)}
                onPress={() => void handleRegisterCurrent()}
                style={tw(
                  `bg-brand py-3 px-4 rounded-xl flex-row items-center justify-center ${
                    isRegistering ? 'opacity-60' : ''
                  }`,
                )}
              >
                {isRegistering ? (
                  <ActivityIndicator size="small" color="#0f172a" />
                ) : (
                  <RefreshCw size={16} color="#0f172a" />
                )}
                <Text style={tw('text-slate-900 font-bold text-sm ml-2')}>
                  {isRegistering
                    ? t('mobile.push_devices_syncing', 'Registering...')
                    : t('mobile.push_devices_sync_btn', 'Register / Refresh This Device')}
                </Text>
              </TouchableOpacity>

              {nativePushReady && !isPermissionGranted && !isPushFullyActive ? (
                <TouchableOpacity
                  onPress={() => void Linking.openSettings()}
                  style={tw(
                    'py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 flex-row items-center justify-center',
                  )}
                >
                  <Text style={tw('text-slate-700 dark:text-slate-200 font-semibold text-xs')}>
                    {t('mobile.push_devices_open_settings_btn', 'Open Notification Settings')}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Devices List */}
            {loading && devices.length === 0 ? (
              <View style={tw('gap-3')}>
                {[1, 2, 3].map((k) => (
                  <View
                    key={k}
                    style={tw(
                      'p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 gap-2',
                    )}
                  >
                    <Skeleton className="h-4 w-2/5 rounded-lg" />
                    <Skeleton className="h-3 w-3/4 rounded-lg" />
                  </View>
                ))}
              </View>
            ) : error && devices.length === 0 ? (
              <View style={tw('py-8 items-center px-4')}>
                <View
                  style={tw(
                    'w-12 h-12 rounded-full bg-rose-100 dark:bg-rose-900/40 items-center justify-center mb-3',
                  )}
                >
                  <AlertTriangle size={22} color={twInstance.color('text-rose-500')} />
                </View>
                <Text style={tw('text-sm font-bold text-slate-900 dark:text-white text-center')}>
                  {t('mobile.push_devices_load_error', 'Failed to load push devices')}
                </Text>
                <Text style={tw('text-xs text-slate-500 dark:text-slate-400 text-center mt-1 mb-4')}>
                  {error}
                </Text>
                <TouchableOpacity
                  onPress={() => void loadDevices('initial', 1)}
                  style={tw('bg-brand px-4 py-2 rounded-full flex-row items-center')}
                >
                  <RefreshCw size={14} color="#0f172a" />
                  <Text style={tw('text-slate-900 font-bold text-xs ml-1.5')}>
                    {t('mobile.retry', 'Retry')}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : devices.length === 0 ? (
              <View style={tw('py-10 items-center px-4')}>
                <View
                  style={tw(
                    'w-14 h-14 rounded-full bg-slate-100 dark:bg-slate-800 items-center justify-center mb-3',
                  )}
                >
                  <Smartphone size={24} color={twInstance.color('text-slate-400 dark:text-slate-500')} />
                </View>
                <Text style={tw('text-sm font-bold text-slate-800 dark:text-slate-100 text-center')}>
                  {t('mobile.push_devices_empty', 'No push devices registered')}
                </Text>
                <Text style={tw('text-xs text-slate-500 dark:text-slate-400 text-center mt-1')}>
                  {t(
                    'mobile.push_devices_empty_desc',
                    'Register this device so important medical alerts and incoming calls arrive on time.',
                  )}
                </Text>
              </View>
            ) : (
              <View style={tw('gap-3')}>
                {devices.map((device) => {
                  const isCurrent = currentDeviceId === device.id;
                  const isRemovingThis = removingId === device.id;
                  return (
                    <View
                      key={device.id}
                      style={tw(
                        'p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex-row items-center justify-between',
                      )}
                    >
                      <View style={tw('flex-row items-start flex-1 mr-3')}>
                        <View
                          style={tw(
                            'w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 items-center justify-center mr-3',
                          )}
                        >
                          <Smartphone
                            size={18}
                            color={twInstance.color('text-slate-700 dark:text-slate-200')}
                          />
                        </View>
                        <View style={tw('flex-1')}>
                          <View style={tw('flex-row items-center flex-wrap gap-1.5')}>
                            <Text style={tw('text-sm font-bold text-slate-900 dark:text-white')}>
                              {platformLabel(device.platform)}
                            </Text>
                            {isCurrent ? (
                              <View
                                style={tw(
                                  'flex-row items-center px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40',
                                )}
                              >
                                <CheckCircle2
                                  size={11}
                                  color={twInstance.color('text-emerald-700 dark:text-emerald-300')}
                                />
                                <Text
                                  style={tw(
                                    'text-[10px] font-bold text-emerald-700 dark:text-emerald-300 ml-1',
                                  )}
                                >
                                  {t('mobile.push_devices_current_badge', 'Current')}
                                </Text>
                              </View>
                            ) : null}
                            <View
                              style={tw(
                                'px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800',
                              )}
                            >
                              <Text style={tw('text-[10px] font-semibold text-slate-600 dark:text-slate-300')}>
                                v{device.version}
                              </Text>
                            </View>
                          </View>

                          <Text style={tw('text-xs text-slate-500 dark:text-slate-400 mt-1')}>
                            {t('mobile.push_devices_last_seen', 'Last seen')}:{' '}
                            {formatDateTime(device.lastSeenAt)}
                          </Text>
                        </View>
                      </View>

                      <TouchableOpacity
                        disabled={Boolean(removingId) || isRegistering}
                        onPress={() => confirmRemoveDevice(device)}
                        style={tw(
                          `px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 flex-row items-center ${
                            Boolean(removingId) || isRegistering ? 'opacity-50' : ''
                          }`,
                        )}
                      >
                        {isRemovingThis ? (
                          <ActivityIndicator size="small" color={twInstance.color('text-rose-600')} />
                        ) : (
                          <>
                            <Trash2
                              size={14}
                              color={twInstance.color('text-rose-600 dark:text-rose-400')}
                            />
                            <Text
                              style={tw('text-xs font-bold text-rose-600 dark:text-rose-400 ml-1')}
                            >
                              {t('mobile.push_devices_remove_btn', 'Remove')}
                            </Text>
                          </>
                        )}
                      </TouchableOpacity>
                    </View>
                  );
                })}

                <ListPaginationFooter
                  shownCount={devices.length}
                  totalCount={totalCount}
                  hasMore={hasNextPage}
                  loadingMore={loadingMore}
                  onLoadMore={() => void loadDevices('more', page)}
                  compact
                />
              </View>
            )}
          </ScrollView>
        </View>
      </View>
      <AppModalToast visible={visible} />
    </Modal>
  );
};

