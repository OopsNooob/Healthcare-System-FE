import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Image,
  Modal,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Bot,
  ChevronRight,
  MessageSquareOff,
  Search,
  SlidersHorizontal,
  Sparkles,
  Stethoscope,
  X,
} from 'lucide-react-native';
import { tw } from '@/tw';
import { useSafeRouter as useRouter } from '@/utils/useSafeRouter';
import { useThemeContext } from '@/context/ThemeContext';
import { Skeleton } from '@/components/ui/Skeleton';
import { ListPaginationFooter } from '@/components/ui/ListPaginationFooter';
import { extractApiErrorMessage } from '@/utils/apiError';
import {
  mobileApi,
  normalizePaginatedList,
  notificationsSocket,
  presenceSocket,
  socket,
  SOCKET_EVENTS,
  type FeTypes,
} from '@repo/shared-hooks';

interface DoctorChatThread {
  consultationId: string;
  doctorId: string;
  name: string;
  specialty: string;
  avatarUrl: string;
  lastMsg: string;
  timeLabel: string;
  sortTs: number;
  online: boolean;
  statusLabel: string;
  mode: 'on_demand' | 'scheduled';
  statusKey: 'waiting' | 'in_consultation' | 'pending' | 'completed' | 'other';
}

type ChatStatusFilter = 'all' | 'active' | 'waiting' | 'in_consultation' | 'pending' | 'completed';
type ChatOnlineFilter = 'all' | 'online';
type ChatModeFilter = 'all' | 'scheduled' | 'on_demand';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function PatientChatHub() {
  const { t } = useTranslation();
  const { isDark } = useThemeContext();
  const dateLocale = t('mobile.date_locale', 'vi-VN');

  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [threads, setThreads] = useState<DoctorChatThread[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ChatStatusFilter>('all');
  const [onlineFilter, setOnlineFilter] = useState<ChatOnlineFilter>('all');
  const [modeFilter, setModeFilter] = useState<ChatModeFilter>('all');
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [draftStatus, setDraftStatus] = useState<ChatStatusFilter>('all');
  const [draftOnline, setDraftOnline] = useState<ChatOnlineFilter>('all');
  const [draftMode, setDraftMode] = useState<ChatModeFilter>('all');

  const reqSeqRef = useRef(0);
  const loadMoreLockRef = useRef(false);
  const latestMsgMapRef = useRef<
    Map<string, { content: string; sentAt: string; hasAttachment: boolean }>
  >(new Map());
  const socketReloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadThreads = useCallback(
    async (
      targetPage = 1,
      append = false,
      isRefresh = false,
      preserveLoadedPages = false,
    ) => {
      const reqSeq = ++reqSeqRef.current;
      if (append) {
        loadMoreLockRef.current = true;
        setLoadingMore(true);
      } else if (!isRefresh) {
        setLoading(true);
        setPage(1);
        setHasMore(false);
      }
      setErrorMsg(null);
      try {
        const [consultRes, chatsRes] = await Promise.all([
          mobileApi.consultationsFindAll({
            query: {
              page: targetPage,
              limit: 20,
              sortOrder: -1,
              ...(modeFilter !== 'all' ? { mode: modeFilter } : {}),
            },
          }),
          !append
            ? mobileApi.chatFindAll({ query: { page: 1, limit: 100, sortOrder: -1 } }).catch(() => null)
            : Promise.resolve(null),
        ]);

        if (reqSeq !== reqSeqRef.current) return;

        const pagedConsult = normalizePaginatedList<Record<string, unknown>>(
          consultRes,
          targetPage,
          20,
        );
        const consultations = pagedConsult.items;

        if (!append && chatsRes) {
          const recentMessages = normalizePaginatedList<Record<string, unknown>>(chatsRes).items;
          const nextMsgMap = new Map<
            string,
            { content: string; sentAt: string; hasAttachment: boolean }
          >();
          for (const m of recentMessages) {
            const cId = String(m.consultationId ?? '');
            if (!cId || nextMsgMap.has(cId)) continue;
            const attachments = Array.isArray(m.attachments) ? m.attachments : [];
            nextMsgMap.set(cId, {
              content: String(m.content ?? ''),
              sentAt: String(m.sentAt ?? m.createdAt ?? ''),
              hasAttachment: attachments.length > 0,
            });
          }
          latestMsgMapRef.current = nextMsgMap;
        }
        const latestMsgByConsultation = latestMsgMapRef.current;

        const doctorIds = Array.from(
          new Set(
            consultations
              .map((c) => {
                const raw = c.doctorId;
                return raw && typeof raw === 'object'
                  ? String((raw as Record<string, unknown>)._id ?? (raw as Record<string, unknown>).id ?? '')
                  : String(raw ?? '');
              })
              .filter(Boolean),
          ),
        );

        let onlineSet = new Set<string>();
        if (doctorIds.length > 0) {
          try {
            const presenceRes = await mobileApi.presenceCheckUsersStatus({
              body: { userIds: doctorIds },
            } as unknown as FeTypes.PresenceCheckUsersStatusRequest);
            onlineSet = new Set((presenceRes?.data?.onlineUserIds ?? []).map((id) => String(id)));
          } catch {
            // Presence check is non-blocking
          }
        }

        if (reqSeq !== reqSeqRef.current) return;

        const mapped: DoctorChatThread[] = consultations
          .filter((c) => {
            const cId = String(c._id ?? c.id ?? '');
            const req = String(c.requestStatus ?? '');
            if (req === 'declined' || req === 'cancelled') {
              return latestMsgByConsultation.has(cId) || Boolean(c.lastMessageAt);
            }
            return Boolean(cId);
          })
          .map((c) => {
            const cId = String(c._id ?? c.id ?? '');
            const docRaw = c.doctorId;
            const docObj =
              docRaw && typeof docRaw === 'object' ? (docRaw as Record<string, unknown>) : null;
            const docId = docObj ? String(docObj._id ?? docObj.id ?? '') : String(docRaw ?? '');
            const dp = (docObj?.doctorProfile ?? {}) as Record<string, unknown>;
            const lastMsgInfo = latestMsgByConsultation.get(cId);

            const tsRaw =
              lastMsgInfo?.sentAt ||
              String(c.lastMessageAt ?? c.updatedAt ?? c.scheduledStartAt ?? c.requestedAt ?? '');
            const dt = tsRaw ? new Date(tsRaw) : new Date();
            const sortTs = dt.getTime();

            const timeLabel = Number.isFinite(sortTs)
              ? dt.toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' })
              : '';

            const fallbackMsg =
              c.patientNotes
                ? String(c.patientNotes)
                : t('mobile.tap_to_open_consultation_chat', 'Tap to open consultation chat');

            const ses = String(c.sessionStatus ?? '');
            const req = String(c.requestStatus ?? '');
            const mode: 'on_demand' | 'scheduled' =
              c.mode === 'on_demand' ? 'on_demand' : 'scheduled';
            let statusLabel = '';
            let statusKey: DoctorChatThread['statusKey'] = 'other';
            if (ses === 'waiting') {
              statusLabel = t('mobile.status_waiting', 'Waiting');
              statusKey = 'waiting';
            } else if (ses === 'in_consultation') {
              statusLabel = t('mobile.status_in_consultation', 'Active');
              statusKey = 'in_consultation';
            } else if (ses === 'completed') {
              statusLabel = t('mobile.status_completed', 'Completed');
              statusKey = 'completed';
            } else if (req === 'pending') {
              statusLabel = t('mobile.status_pending', 'Pending');
              statusKey = 'pending';
            }

            return {
              consultationId: cId,
              doctorId: docId,
              name: docObj?.fullName
                ? String(docObj.fullName)
                : t('mobile.specialist_doctor', 'Specialist Doctor'),
              specialty: dp.specialty
                ? String(dp.specialty)
                : t('mobile.specialty_general_practitioner', 'General Practitioner'),
              avatarUrl: String(docObj?.avatarUrl ?? ''),
              lastMsg: lastMsgInfo?.content || fallbackMsg,
              timeLabel,
              sortTs: Number.isFinite(sortTs) ? sortTs : 0,
              online: onlineSet.has(docId),
              statusLabel,
              mode,
              statusKey,
            };
          });

        setThreads((prev) => {
          let merged: DoctorChatThread[];
          if (append) {
            const seen = new Set(prev.map((item) => item.consultationId));
            merged = [...prev];
            for (const item of mapped) {
              if (!seen.has(item.consultationId)) {
                seen.add(item.consultationId);
                merged.push(item);
              }
            }
          } else if (preserveLoadedPages && prev.length > 0) {
            const freshById = new Map(mapped.map((item) => [item.consultationId, item]));
            const remainingOld = prev.filter((item) => !freshById.has(item.consultationId));
            merged = [...mapped, ...remainingOld];
          } else {
            merged = mapped;
          }
          return merged.sort((a, b) => b.sortTs - a.sortTs);
        });

        if (!preserveLoadedPages || append) {
          setPage(pagedConsult.page);
          setHasMore(pagedConsult.hasNextPage);
        }
      } catch (err) {
        if (reqSeq !== reqSeqRef.current) return;
        if (!append && !preserveLoadedPages) {
          setErrorMsg(extractApiErrorMessage(err));
        }
      } finally {
        if (append) {
          loadMoreLockRef.current = false;
          setLoadingMore(false);
        }
        if (reqSeq === reqSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [dateLocale, modeFilter, t],
  );

  useEffect(() => {
    void loadThreads(1, false, false, false);
  }, [loadThreads]);

  useEffect(() => {
    const onPresence = (payload: FeTypes.RealtimePresenceChanged) => {
      if (!payload?.userId) return;
      setThreads((prev) =>
        prev.map((th) =>
          th.doctorId === payload.userId ? { ...th, online: payload.status === 'online' } : th,
        ),
      );
    };
    const onMessage = () => {
      if (socketReloadTimerRef.current) clearTimeout(socketReloadTimerRef.current);
      socketReloadTimerRef.current = setTimeout(() => {
        void loadThreads(1, false, true, true);
      }, 400);
    };
    presenceSocket.on(SOCKET_EVENTS.USER_STATUS_CHANGED, onPresence);
    socket.on(SOCKET_EVENTS.CONSULTATION_MESSAGE, onMessage);
    notificationsSocket.on(SOCKET_EVENTS.CONSULTATION_MESSAGE_NOTIFICATION, onMessage);
    return () => {
      if (socketReloadTimerRef.current) clearTimeout(socketReloadTimerRef.current);
      presenceSocket.off(SOCKET_EVENTS.USER_STATUS_CHANGED, onPresence);
      socket.off(SOCKET_EVENTS.CONSULTATION_MESSAGE, onMessage);
      notificationsSocket.off(SOCKET_EVENTS.CONSULTATION_MESSAGE_NOTIFICATION, onMessage);
    };
  }, [loadThreads]);

  const handleLoadMore = useCallback(() => {
    if (loading || loadingMore || refreshing || !hasMore || loadMoreLockRef.current) {
      return;
    }
    void loadThreads(page + 1, true, false, false);
  }, [hasMore, loadThreads, loading, loadingMore, page, refreshing]);

  const renderSkeleton = () => (
    <View style={tw('gap-3')}>
      <View
        style={tw(
          'flex-row items-center bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800',
        )}
      >
        <Skeleton className="w-12 h-12 rounded-full mr-4" />
        <View style={tw('flex-1 gap-2')}>
          <Skeleton className="w-36 h-4 rounded" />
          <Skeleton className="w-52 h-3.5 rounded" />
        </View>
      </View>
      <View
        style={tw(
          'flex-row items-center bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800',
        )}
      >
        <Skeleton className="w-12 h-12 rounded-full mr-4" />
        <View style={tw('flex-1 gap-2')}>
          <Skeleton className="w-40 h-4 rounded" />
          <Skeleton className="w-48 h-3.5 rounded" />
        </View>
      </View>
    </View>
  );

  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) +
    (onlineFilter !== 'all' ? 1 : 0) +
    (modeFilter !== 'all' ? 1 : 0);
  const hasAnyFilter = Boolean(searchQuery.trim()) || activeFilterCount > 0;

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return threads.filter((chat) => {
      if (modeFilter !== 'all' && chat.mode !== modeFilter) return false;
      if (onlineFilter === 'online' && !chat.online) return false;
      if (statusFilter === 'active') {
        if (chat.statusKey !== 'waiting' && chat.statusKey !== 'in_consultation') return false;
      } else if (statusFilter !== 'all' && chat.statusKey !== statusFilter) {
        return false;
      }
      if (q) {
        const haystack = `${chat.name} ${chat.specialty} ${chat.lastMsg}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [modeFilter, onlineFilter, searchQuery, statusFilter, threads]);

  const handleOpenFilterModal = () => {
    setDraftStatus(statusFilter);
    setDraftOnline(onlineFilter);
    setDraftMode(modeFilter);
    setFilterModalVisible(true);
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setOnlineFilter('all');
    setModeFilter('all');
  };

  const handleApplyFilters = () => {
    setStatusFilter(draftStatus);
    setOnlineFilter(draftOnline);
    setModeFilter(draftMode);
    setFilterModalVisible(false);
  };

  const renderEmptyState = () => {
    if (hasAnyFilter) {
      return (
        <View
          style={tw(
            'items-center justify-center py-12 px-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800',
          )}
        >
          <View
            style={tw(
              'w-16 h-16 bg-slate-50 dark:bg-slate-950 rounded-full items-center justify-center mb-4',
            )}
          >
            <Search color="#94a3b8" size={26} />
          </View>
          <Text style={tw('text-lg font-bold text-slate-900 dark:text-white mb-1 text-center')}>
            {t('mobile.chat_hub_filter_empty_title')}
          </Text>
          <Text style={tw('text-slate-500 dark:text-slate-400 text-center text-sm mb-6')}>
            {t('mobile.chat_hub_filter_empty_desc')}
          </Text>
          <View style={tw('flex-row gap-3')}>
            <TouchableOpacity
              onPress={handleResetFilters}
              style={tw('bg-brand px-6 py-3 rounded-xl')}
            >
              <Text style={tw('text-slate-900 font-bold text-sm')}>
                {t('mobile.filter_clear')}
              </Text>
            </TouchableOpacity>
            {hasMore ? (
              <TouchableOpacity
                onPress={handleLoadMore}
                style={tw('bg-slate-100 dark:bg-slate-800 px-5 py-3 rounded-xl')}
              >
                <Text style={tw('text-slate-700 dark:text-slate-200 font-bold text-sm')}>
                  {t('mobile.load_more', 'Load more')}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      );
    }

    return (
    <View
      style={tw(
        'items-center justify-center py-12 px-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800',
      )}
    >
      <View
        style={tw(
          'w-16 h-16 bg-slate-50 dark:bg-slate-950 rounded-full items-center justify-center mb-4',
        )}
      >
        <MessageSquareOff color="#94a3b8" size={28} />
      </View>
      <Text style={tw('text-lg font-bold text-slate-900 dark:text-white mb-1 text-center')}>
        {t('mobile.no_active_chats', 'No active chats yet')}
      </Text>
      <Text style={tw('text-slate-500 dark:text-slate-400 text-center text-sm mb-6')}>
        {t(
          'mobile.start_consultation_or_browse_doctors',
          'Start a consultation with our specialists to view your conversation history here.',
        )}
      </Text>
      <TouchableOpacity
        onPress={() => router.push('/(patient)/my-doctors')}
        style={tw('bg-slate-100 dark:bg-slate-800 px-6 py-3 rounded-xl')}
      >
        <Text style={tw('text-slate-900 dark:text-white font-bold text-sm')}>
          {t('mobile.find_a_doctor', 'Find a Doctor')}
        </Text>
      </TouchableOpacity>
    </View>
    );
  };

  return (
    <SafeAreaView style={tw('flex-1 bg-slate-50 dark:bg-slate-950')}>
      <ScrollView
        contentContainerStyle={tw('pb-24')}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadThreads(1, false, true, false);
            }}
            tintColor="#0f172a"
            colors={['#0f172a']}
          />
        }
      >
        {/* Header */}
        <View style={tw('px-6 pt-6 pb-4')}>
          <Text style={tw('text-2xl font-bold text-slate-900 dark:text-white')}>
            {t('mobile.consultation_and_ai_hub', 'Consultation & AI Hub')}
          </Text>
          <Text style={tw('text-slate-500 dark:text-slate-400 text-sm mt-1')}>
            {t(
              'mobile.connect_with_doctors_or_get_ai_advice',
              'Connect with your doctors or ask our medical AI assistant',
            )}
          </Text>
        </View>

        {/* AI Assistant Hero Banner */}
        <View style={tw('px-6 mb-6')}>
          <TouchableOpacity
            onPress={() => router.push('/(patient)/ai-chat')}
            activeOpacity={0.9}
            style={tw(
              'bg-slate-900 dark:bg-slate-800 rounded-3xl p-6 shadow-md border border-slate-800 dark:border-slate-700 overflow-hidden',
            )}
          >
            <View style={tw('flex-row items-center justify-between mb-4')}>
              <View style={tw('flex-row items-center gap-3')}>
                <View style={tw('w-12 h-12 rounded-2xl bg-brand items-center justify-center')}>
                  <Bot color="#0f172a" size={28} />
                </View>
                <View>
                  <View style={tw('flex-row items-center gap-1.5')}>
                    <Text style={tw('text-white font-bold text-lg')}>
                      {t('mobile.ai_health_assistant', 'AI Health Assistant')}
                    </Text>
                    <Sparkles color="#a3e635" size={16} />
                  </View>
                  <Text style={tw('text-slate-400 text-xs font-medium')}>
                    {t('mobile.always_available_medical_triage', 'Available 24/7 for health triage')}
                  </Text>
                </View>
              </View>
              <View style={tw('bg-slate-800 dark:bg-slate-700 p-2 rounded-full')}>
                <ChevronRight color="#a3e635" size={20} />
              </View>
            </View>

            <Text style={tw('text-slate-300 text-sm leading-5 mb-4')}>
              {t(
                'mobile.ai_assistant_desc',
                'Discuss symptoms, ask medication questions, or review your recent vitals with guided AI triage.',
              )}
            </Text>

            <View style={tw('bg-brand py-3 rounded-xl items-center')}>
              <Text style={tw('text-slate-900 font-bold text-sm')}>
                {t('mobile.open_ai_chatbot', 'Open AI Assistant')}
              </Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* Doctor Chats List */}
        <View style={tw('px-6')}>
          <Text
            style={tw(
              'text-sm font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-3',
            )}
          >
            {t('mobile.doctor_messages', 'Doctor Messages')}
          </Text>

          {/* Search & Filter Row */}
          <View style={tw('flex-row items-center gap-2.5 mb-4')}>
            <View
              style={tw(
                'flex-1 flex-row items-center bg-white dark:bg-slate-900 rounded-2xl px-3.5 py-2.5 border border-slate-200 dark:border-slate-800',
              )}
            >
              <Search color="#94a3b8" size={16} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder={t('mobile.chat_hub_search_placeholder')}
                placeholderTextColor={isDark ? '#94a3b8' : '#64748b'}
                style={tw('flex-1 ml-2 text-sm text-slate-900 dark:text-white py-0')}
              />
              {searchQuery ? (
                <TouchableOpacity onPress={() => setSearchQuery('')} style={tw('p-0.5')}>
                  <X color="#94a3b8" size={16} />
                </TouchableOpacity>
              ) : null}
            </View>

            <TouchableOpacity
              onPress={handleOpenFilterModal}
              style={tw(
                `flex-row items-center gap-1.5 px-3.5 py-2.5 rounded-2xl border ${
                  activeFilterCount > 0
                    ? 'bg-brand/15 border-brand dark:bg-brand/20'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                }`,
              )}
            >
              <SlidersHorizontal
                color={activeFilterCount > 0 ? (isDark ? '#a3e635' : '#4d7c0f') : '#64748b'}
                size={16}
              />
              <Text
                style={tw(
                  `text-xs font-bold ${
                    activeFilterCount > 0
                      ? 'text-lime-800 dark:text-lime-300'
                      : 'text-slate-700 dark:text-slate-200'
                  }`,
                )}
              >
                {t('mobile.filter_btn')}
              </Text>
              {activeFilterCount > 0 ? (
                <View style={tw('min-w-[18px] h-[18px] px-1 rounded-full bg-brand items-center justify-center')}>
                  <Text style={tw('text-[10px] font-extrabold text-slate-900')}>
                    {activeFilterCount}
                  </Text>
                </View>
              ) : null}
            </TouchableOpacity>
          </View>

          <View style={tw('gap-3')}>
            {loading ? (
              renderSkeleton()
            ) : errorMsg ? (
              <View
                style={tw(
                  'bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 items-center',
                )}
              >
                <Text style={tw('text-sm text-red-500 text-center mb-3')}>{errorMsg}</Text>
                <TouchableOpacity
                  onPress={() => void loadThreads(1, false, false, false)}
                  style={tw('px-5 py-2.5 bg-brand rounded-xl')}
                >
                  <Text style={tw('text-slate-900 font-bold text-xs')}>
                    {t('mobile.retry', 'Retry')}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : filteredThreads.length > 0 ? (
              filteredThreads.map((chat) => (
                <TouchableOpacity
                  key={chat.consultationId}
                  onPress={() =>
                    router.push(
                      `/(patient)/doctor-chat?consultationId=${chat.consultationId}&doctorId=${chat.doctorId}`,
                    )
                  }
                  style={tw(
                    'flex-row items-center bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm',
                  )}
                >
                  <View style={tw('relative mr-4')}>
                    {chat.avatarUrl ? (
                      <Image
                        source={{ uri: chat.avatarUrl }}
                        style={tw('w-12 h-12 rounded-full bg-slate-200 dark:bg-slate-700')}
                      />
                    ) : (
                      <View
                        style={tw(
                          'w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 items-center justify-center',
                        )}
                      >
                        <Text style={tw('text-sm font-bold text-slate-600 dark:text-slate-300')}>
                          {getInitials(chat.name)}
                        </Text>
                      </View>
                    )}
                    {chat.online && (
                      <View
                        style={tw(
                          'w-3 h-3 bg-emerald-500 rounded-full border-2 border-white dark:border-slate-900 absolute bottom-0 right-0',
                        )}
                      />
                    )}
                  </View>

                  <View style={tw('flex-1 mr-2')}>
                    <View style={tw('flex-row justify-between items-center mb-0.5')}>
                      <Text
                        style={tw('font-bold text-slate-900 dark:text-white text-base flex-1 mr-2')}
                        numberOfLines={1}
                      >
                        {chat.name}
                      </Text>
                      {chat.timeLabel ? (
                        <Text style={tw('text-xs font-medium text-slate-400 dark:text-slate-500')}>
                          {chat.timeLabel}
                        </Text>
                      ) : null}
                    </View>
                    <View style={tw('flex-row items-center gap-1 mb-1')}>
                      <Stethoscope color="#94a3b8" size={12} />
                      <Text style={tw('text-xs text-slate-500 dark:text-slate-400')} numberOfLines={1}>
                        {chat.specialty}
                        {chat.statusLabel ? ` • ${chat.statusLabel}` : ''}
                      </Text>
                    </View>
                    <Text
                      style={tw('text-sm text-slate-500 dark:text-slate-400')}
                      numberOfLines={1}
                    >
                      {chat.lastMsg}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))
            ) : (
              renderEmptyState()
            )}

            {!loading && !errorMsg && (
              <ListPaginationFooter
                shownCount={filteredThreads.length}
                totalCount={!hasMore ? filteredThreads.length : undefined}
                hasMore={hasMore}
                loadingMore={loadingMore}
                onLoadMore={handleLoadMore}
              />
            )}
          </View>
        </View>
      </ScrollView>

      {/* Doctor Chat Filter Modal */}
      <Modal
        visible={filterModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setFilterModalVisible(false)}
      >
        <View style={tw('flex-1 justify-end bg-black/60')}>
          <View
            style={tw(
              'bg-white dark:bg-slate-900 rounded-t-3xl p-6 max-h-[82%] border-t border-slate-200 dark:border-slate-800',
            )}
          >
            <View style={tw('flex-row justify-between items-center mb-4')}>
              <Text style={tw('text-lg font-bold text-slate-900 dark:text-white')}>
                {t('mobile.chat_hub_filter_title')}
              </Text>
              <TouchableOpacity
                onPress={() => setFilterModalVisible(false)}
                style={tw('p-2 bg-slate-100 dark:bg-slate-800 rounded-full')}
              >
                <X color="#64748b" size={18} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={tw('gap-5 pb-2')}>
              {/* Session Status */}
              <View>
                <Text style={tw('text-xs font-bold uppercase text-slate-500 dark:text-slate-400 mb-2.5')}>
                  {t('mobile.filter_status_label')}
                </Text>
                <View style={tw('flex-row flex-wrap gap-2')}>
                  {(
                    [
                      { key: 'all', label: t('mobile.filter_all') },
                      { key: 'active', label: t('mobile.chat_hub_filter_active') },
                      { key: 'waiting', label: t('mobile.status_waiting', 'Waiting') },
                      { key: 'in_consultation', label: t('mobile.status_in_consultation', 'In Consultation') },
                      { key: 'pending', label: t('mobile.status_pending_request', 'Pending') },
                      { key: 'completed', label: t('mobile.status_completed', 'Completed') },
                    ] as const
                  ).map((item) => {
                    const selected = draftStatus === item.key;
                    return (
                      <TouchableOpacity
                        key={item.key}
                        onPress={() => setDraftStatus(item.key)}
                        style={tw(
                          `px-3.5 py-2 rounded-xl border ${
                            selected
                              ? 'bg-brand border-brand'
                              : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                          }`,
                        )}
                      >
                        <Text
                          style={tw(
                            `text-xs font-bold ${
                              selected ? 'text-slate-900' : 'text-slate-700 dark:text-slate-200'
                            }`,
                          )}
                        >
                          {item.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Doctor Online Presence */}
              <View>
                <Text style={tw('text-xs font-bold uppercase text-slate-500 dark:text-slate-400 mb-2.5')}>
                  {t('mobile.chat_hub_filter_presence_label')}
                </Text>
                <View style={tw('flex-row flex-wrap gap-2')}>
                  {(
                    [
                      { key: 'all', label: t('mobile.filter_all') },
                      { key: 'online', label: t('mobile.chat_hub_filter_online_only') },
                    ] as const
                  ).map((item) => {
                    const selected = draftOnline === item.key;
                    return (
                      <TouchableOpacity
                        key={item.key}
                        onPress={() => setDraftOnline(item.key)}
                        style={tw(
                          `px-3.5 py-2 rounded-xl border ${
                            selected
                              ? 'bg-brand border-brand'
                              : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                          }`,
                        )}
                      >
                        <Text
                          style={tw(
                            `text-xs font-bold ${
                              selected ? 'text-slate-900' : 'text-slate-700 dark:text-slate-200'
                            }`,
                          )}
                        >
                          {item.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Consultation Mode */}
              <View>
                <Text style={tw('text-xs font-bold uppercase text-slate-500 dark:text-slate-400 mb-2.5')}>
                  {t('mobile.filter_mode_label')}
                </Text>
                <View style={tw('flex-row flex-wrap gap-2')}>
                  {(
                    [
                      { key: 'all', label: t('mobile.filter_all') },
                      { key: 'scheduled', label: t('mobile.mode_scheduled', 'Scheduled') },
                      { key: 'on_demand', label: t('mobile.mode_on_demand', 'On-demand') },
                    ] as const
                  ).map((item) => {
                    const selected = draftMode === item.key;
                    return (
                      <TouchableOpacity
                        key={item.key}
                        onPress={() => setDraftMode(item.key)}
                        style={tw(
                          `px-3.5 py-2 rounded-xl border ${
                            selected
                              ? 'bg-brand border-brand'
                              : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                          }`,
                        )}
                      >
                        <Text
                          style={tw(
                            `text-xs font-bold ${
                              selected ? 'text-slate-900' : 'text-slate-700 dark:text-slate-200'
                            }`,
                          )}
                        >
                          {item.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </ScrollView>

            <View style={tw('flex-row gap-3 pt-4 mt-2 border-t border-slate-100 dark:border-slate-800')}>
              <TouchableOpacity
                onPress={() => {
                  setDraftStatus('all');
                  setDraftOnline('all');
                  setDraftMode('all');
                  handleResetFilters();
                  setFilterModalVisible(false);
                }}
                style={tw(
                  'flex-1 py-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 items-center justify-center',
                )}
              >
                <Text style={tw('text-sm font-bold text-slate-700 dark:text-slate-200')}>
                  {t('mobile.filter_reset')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleApplyFilters}
                style={tw('flex-1 py-3.5 rounded-xl bg-brand items-center justify-center')}
              >
                <Text style={tw('text-sm font-bold text-slate-900')}>
                  {t('mobile.filter_apply')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
