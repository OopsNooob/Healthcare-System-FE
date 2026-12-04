import { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  TextInput,
  Modal,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useSafeRouter as useRouter } from '@/utils/useSafeRouter';
import Toast from 'react-native-toast-message';
import {
  ArrowLeft,
  Sparkles,
  Plus,
  ChevronRight,
  Search,
  Star,
  Archive,
  Trash2,
  Edit3,
  HeartPulse,
  X,
  MessageSquare,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  HelpCircle,
  ShieldAlert,
} from 'lucide-react-native';
import { tw, twInstance } from '@/tw';
import { AppModalToast } from '@/components/ui/AppToast';
import { useThemeContext } from '@/context/ThemeContext';
import {
  mobileApi,
  normalizePaginatedList,
  type FeTypes,
} from '@repo/shared-hooks';
import { Skeleton } from '@/components/ui/Skeleton';
import { ListPaginationFooter } from '@/components/ui/ListPaginationFooter';
import { MarkdownText } from '@/components/ui/MarkdownText';
import { extractApiErrorMessage } from '@/utils/apiError';

type ConversationType =
  | 'health_inquiry'
  | 'symptom_analysis'
  | 'health_education'
  | 'test_result_explanation'
  | 'medication_info'
  | 'general_consultation';

type ConversationItem = FeTypes.AiAssistantGetConversationsResponse['data'][number] & {
  _id?: string;
  id?: string;
};

type UserSummaryStats = {
  totalConversations?: number;
  favoriteCount?: number;
  archivedCount?: number;
  totalMessages?: number;
  averageRating?: number;
};

type MyAiFeedbackItem = FeTypes.AiFeedbacksGetMyFeedbacksResponse['data'][number] & {
  _id?: string;
  id?: string;
  createdAt?: string;
  rating?: number;
};

function getConvId(item: ConversationItem): string {
  return String(item._id ?? item.id ?? '');
}

const CONVERSATION_TYPES: Array<{ value: ConversationType; labelKey: string; defaultLabel: string }> = [
  { value: 'general_consultation', labelKey: 'mobile.ai_type_general', defaultLabel: 'General Consultation' },
  { value: 'symptom_analysis', labelKey: 'mobile.ai_type_symptoms', defaultLabel: 'Symptom Analysis' },
  { value: 'medication_info', labelKey: 'mobile.ai_type_medication', defaultLabel: 'Medication Info' },
  { value: 'test_result_explanation', labelKey: 'mobile.ai_type_lab_results', defaultLabel: 'Test Results' },
  { value: 'health_education', labelKey: 'mobile.ai_type_education', defaultLabel: 'Health Education' },
  { value: 'health_inquiry', labelKey: 'mobile.ai_type_inquiry', defaultLabel: 'Health Inquiry' },
];

export default function AiChatHistoryScreen() {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useThemeContext();
  const isDark = colorScheme === 'dark';
  const apiLanguage: 'vi' | 'en' = i18n.language?.toLowerCase().startsWith('en') ? 'en' : 'vi';

  const router = useRouter();
  const { prefill } = useLocalSearchParams<{ prefill?: string }>();
  const handledPrefillRef = useRef<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalConversations, setTotalConversations] = useState(0);
  const [hasMore, setHasMore] = useState(false);

  const hasLoadedRef = useRef(false);
  const convReqSeqRef = useRef(0);
  const loadMoreLockRef = useRef(false);

  const [activeTab, setActiveTab] = useState<'active' | 'favorites' | 'archived'>('active');
  const [selectedType, setSelectedType] = useState<ConversationType | 'all'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [activeSearch, setActiveSearch] = useState('');

  const [summary, setSummary] = useState<UserSummaryStats | null>(null);
  const [busyConvId, setBusyConvId] = useState<string | null>(null);

  const [renameTarget, setRenameTarget] = useState<ConversationItem | null>(null);
  const [renameText, setRenameText] = useState('');
  const [renaming, setRenaming] = useState(false);

  const [healthSummaryModalVisible, setHealthSummaryModalVisible] = useState(false);
  const [loadingHealthSummary, setLoadingHealthSummary] = useState(false);
  const [healthSummaryData, setHealthSummaryData] =
    useState<FeTypes.AiAssistantGetHealthProfileSummaryResponse | null>(null);
  const [healthSummaryError, setHealthSummaryError] = useState<string | null>(null);

  const [myFeedbacksModalVisible, setMyFeedbacksModalVisible] = useState(false);
  const [loadingMyFeedbacks, setLoadingMyFeedbacks] = useState(false);
  const [refreshingMyFeedbacks, setRefreshingMyFeedbacks] = useState(false);
  const [loadingMoreFeedbacks, setLoadingMoreFeedbacks] = useState(false);
  const [myFeedbacks, setMyFeedbacks] = useState<MyAiFeedbackItem[]>([]);
  const [feedbackPage, setFeedbackPage] = useState(1);
  const [feedbackTotal, setFeedbackTotal] = useState(0);
  const [feedbackHasMore, setFeedbackHasMore] = useState(false);
  const [myFeedbacksError, setMyFeedbacksError] = useState<string | null>(null);
  const feedbackReqSeqRef = useRef(0);
  const feedbackLoadMoreLockRef = useRef(false);

  useEffect(() => {
    if (prefill && handledPrefillRef.current !== prefill) {
      handledPrefillRef.current = prefill;
      router.replace({
        pathname: '/(patient)/ai-chat/[id]',
        params: { id: 'new-session', prefill, fresh: String(Date.now()) },
      });
    }
  }, [prefill, router]);

  const dateLocale = t('mobile.date_locale', 'vi-VN');

  const fetchConversations = useCallback(
    async (
      targetPage = 1,
      append = false,
      opts?: { showLoader?: boolean; preserveLoadedPages?: boolean }
    ) => {
      const reqSeq = ++convReqSeqRef.current;
      if (append) {
        loadMoreLockRef.current = true;
      } else if (opts?.showLoader) {
        setLoading(true);
      }
      setLoadError(null);
      try {
        const trimmedSearch = activeSearch.trim();
        const typeParam = selectedType !== 'all' ? selectedType : undefined;

        const [listResult, summaryResult] = await Promise.allSettled([
          trimmedSearch.length >= 2
            ? mobileApi.aiAssistantSearchConversations({
                query: {
                  q: trimmedSearch,
                  page: targetPage,
                  limit: 20,
                  sortBy: 'lastMessageAt',
                  sortOrder: -1,
                  ...(typeParam ? { type: typeParam } : {}),
                },
              })
            : mobileApi.aiAssistantGetConversations({
                query: {
                  page: targetPage,
                  limit: 20,
                  sortBy: 'lastMessageAt',
                  sortOrder: -1,
                  ...(typeParam ? { type: typeParam } : {}),
                  ...(activeTab === 'favorites' ? { isFavorite: true } : {}),
                  ...(activeTab === 'archived' ? { isArchived: true } : {}),
                  ...(activeTab === 'active' ? { isArchived: false } : {}),
                },
              }),
          !append ? mobileApi.aiAssistantGetUserConversationSummary() : Promise.resolve(null),
        ]);

        if (reqSeq !== convReqSeqRef.current) return;

        if (listResult.status === 'rejected') {
          throw listResult.reason;
        }

        const parsed = normalizePaginatedList<ConversationItem>(
          listResult.value,
          targetPage,
          20
        );

        hasLoadedRef.current = true;
        setConversations((prev) => {
          if (append) {
            const seen = new Set(prev.map((item) => getConvId(item)).filter(Boolean));
            const next = [...prev];
            for (const item of parsed.items) {
              const cid = getConvId(item);
              if (cid && seen.has(cid)) continue;
              if (cid) seen.add(cid);
              next.push(item);
            }
            return next;
          }
          if (opts?.preserveLoadedPages && prev.length > 0) {
            const freshIds = new Set(parsed.items.map((item) => getConvId(item)).filter(Boolean));
            const olderItems = prev.filter((item) => !freshIds.has(getConvId(item)));
            return [...parsed.items, ...olderItems];
          }
          return parsed.items;
        });

        if (!opts?.preserveLoadedPages || append) {
          setPage(parsed.page);
          setHasMore(parsed.hasNextPage);
        }
        setTotalConversations(parsed.total);

        if (summaryResult.status === 'fulfilled' && summaryResult.value) {
          const sumData = (summaryResult.value as { data?: UserSummaryStats })?.data;
          if (sumData) {
            setSummary(sumData);
          }
        }
      } catch (error) {
        if (reqSeq !== convReqSeqRef.current) return;
        if (!append && !opts?.preserveLoadedPages) {
          setLoadError(
            extractApiErrorMessage(
              error,
              t('mobile.ai_load_conversations_error', 'Unable to load AI consultation history.')
            )
          );
        } else if (append) {
          Toast.show({
            type: 'error',
            text1: t('mobile.error', 'Error'),
            text2: extractApiErrorMessage(
              error,
              t('mobile.ai_load_conversations_error', 'Unable to load more conversations.')
            ),
          });
        }
      } finally {
        if (append) {
          loadMoreLockRef.current = false;
          setLoadingMore(false);
        }
        if (reqSeq === convReqSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [activeSearch, activeTab, selectedType, t]
  );

  useFocusEffect(
    useCallback(() => {
      void fetchConversations(1, false, {
        showLoader: !hasLoadedRef.current,
        preserveLoadedPages: hasLoadedRef.current,
      });
    }, [fetchConversations])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchConversations(1, false, { preserveLoadedPages: false });
  }, [fetchConversations]);

  const handleLoadMore = () => {
    if (loading || refreshing || loadingMore || !hasMore || loadMoreLockRef.current) return;
    setLoadingMore(true);
    void fetchConversations(page + 1, true, { preserveLoadedPages: false });
  };

  const handleSearchSubmit = () => {
    const trimmed = searchInput.trim();
    if (trimmed.length === 1) {
      Toast.show({
        type: 'info',
        text1: t('mobile.search', 'Search'),
        text2: t('mobile.ai_search_min_chars', 'Please enter at least 2 characters to search.'),
      });
      return;
    }
    hasLoadedRef.current = false;
    setPage(1);
    setHasMore(false);
    setActiveSearch(trimmed);
  };

  const handleToggleFavorite = async (item: ConversationItem) => {
    const id = getConvId(item);
    if (!id || busyConvId) return;
    setBusyConvId(id);
    try {
      const res = await mobileApi.aiAssistantToggleFavorite({
        params: { conversationId: id },
      });
      const isFavorite = Boolean(res?.data?.isFavorite);
      setConversations((prev) => {
        if (activeTab === 'favorites' && !isFavorite) {
          return prev.filter((c) => getConvId(c) !== id);
        }
        return prev.map((c) => (getConvId(c) === id ? { ...c, isFavorite } : c));
      });
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: t('mobile.error', 'Error'),
        text2: extractApiErrorMessage(error, t('mobile.action_failed', 'Could not update favorite status.')),
      });
    } finally {
      setBusyConvId(null);
    }
  };

  const handleToggleArchive = async (item: ConversationItem) => {
    const id = getConvId(item);
    if (!id || busyConvId) return;
    const willArchive = !item.archivedAt;
    setBusyConvId(id);
    try {
      const res = await mobileApi.aiAssistantArchiveConversation({
        params: { conversationId: id },
        body: { isArchived: willArchive },
      });
      const archivedAt = res?.data?.archivedAt ?? undefined;
      setConversations((prev) => prev.filter((c) => getConvId(c) !== id || (activeTab === 'favorites')));
      if (activeTab === 'favorites') {
        setConversations((prev) =>
          prev.map((c) => (getConvId(c) === id ? { ...c, archivedAt: archivedAt ?? undefined } : c))
        );
      }
      Toast.show({
        type: 'success',
        text1: t('mobile.success', 'Success'),
        text2: willArchive
          ? t('mobile.ai_archived_success', 'Conversation archived.')
          : t('mobile.ai_unarchived_success', 'Conversation restored to inbox.'),
      });
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: t('mobile.error', 'Error'),
        text2: extractApiErrorMessage(error, t('mobile.action_failed', 'Unable to update archive status.')),
      });
    } finally {
      setBusyConvId(null);
    }
  };

  const confirmDelete = (item: ConversationItem) => {
    const id = getConvId(item);
    if (!id || busyConvId) return;
    Alert.alert(
      t('mobile.ai_delete_title', 'Delete Consultation'),
      t('mobile.ai_delete_confirm', 'Are you sure you want to permanently delete this AI conversation?'),
      [
        { text: t('mobile.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('mobile.delete', 'Delete'),
          style: 'destructive',
          onPress: async () => {
            setBusyConvId(id);
            try {
              await mobileApi.aiAssistantDeleteConversation({
                params: { conversationId: id },
              });
              setConversations((prev) => prev.filter((c) => getConvId(c) !== id));
              Toast.show({
                type: 'success',
                text1: t('mobile.success', 'Success'),
                text2: t('mobile.ai_deleted_success', 'Conversation deleted.'),
              });
            } catch (error) {
              Toast.show({
                type: 'error',
                text1: t('mobile.error', 'Error'),
                text2: extractApiErrorMessage(error, t('mobile.action_failed', 'Unable to delete conversation.')),
              });
            } finally {
              setBusyConvId(null);
            }
          },
        },
      ]
    );
  };

  const handleSaveRename = async () => {
    if (!renameTarget || renaming) return;
    const id = getConvId(renameTarget);
    const trimmed = renameText.trim();
    if (!id || !trimmed) return;
    setRenaming(true);
    try {
      await mobileApi.aiAssistantUpdateConversation({
        params: { conversationId: id },
        body: { topic: trimmed },
      });
      setConversations((prev) =>
        prev.map((c) => (getConvId(c) === id ? { ...c, topic: trimmed } : c))
      );
      setRenameTarget(null);
      Toast.show({
        type: 'success',
        text1: t('mobile.success', 'Success'),
        text2: t('mobile.ai_topic_updated', 'Conversation topic updated.'),
      });
    } catch (error) {
      Toast.show({
        type: 'error',
        text1: t('mobile.error', 'Error'),
        text2: extractApiErrorMessage(error, t('mobile.action_failed', 'Could not update topic.')),
      });
    } finally {
      setRenaming(false);
    }
  };

  const handleOpenHealthSummary = async () => {
    if (loadingHealthSummary) return;
    setHealthSummaryModalVisible(true);
    setLoadingHealthSummary(true);
    setHealthSummaryError(null);
    setHealthSummaryData(null);
    try {
      const summaryResponse = await mobileApi.aiAssistantGetHealthProfileSummary({
        language: apiLanguage,
      });
      setHealthSummaryData(summaryResponse);
    } catch (error) {
      setHealthSummaryError(
        extractApiErrorMessage(
          error,
          t('mobile.ai_health_summary_error', 'Could not generate AI health summary at this time.')
        )
      );
    } finally {
      setLoadingHealthSummary(false);
    }
  };

  const loadMyFeedbacks = useCallback(
    async (targetPage = 1, append = false, isRefresh = false) => {
      const reqSeq = ++feedbackReqSeqRef.current;
      if (append) {
        feedbackLoadMoreLockRef.current = true;
        setLoadingMoreFeedbacks(true);
      } else if (isRefresh) {
        setRefreshingMyFeedbacks(true);
      } else {
        setLoadingMyFeedbacks(true);
        setFeedbackPage(1);
        setFeedbackHasMore(false);
      }
      setMyFeedbacksError(null);
      try {
        const res = await mobileApi.aiFeedbacksGetMyFeedbacks({
          query: {
            page: targetPage,
            limit: 15,
            sortOrder: -1,
          },
        });
        if (reqSeq !== feedbackReqSeqRef.current) return;
        const parsed = normalizePaginatedList<MyAiFeedbackItem>(res, targetPage, 15);
        let mergedCount = parsed.items.length;
        setMyFeedbacks((prev) => {
          if (!append) {
            mergedCount = parsed.items.length;
            return parsed.items;
          }
          const seen = new Set(
            prev.map((item) => String(item._id ?? item.id ?? '')).filter(Boolean),
          );
          const merged = [...prev];
          for (const item of parsed.items) {
            const id = String(item._id ?? item.id ?? '');
            if (id && seen.has(id)) continue;
            if (id) seen.add(id);
            merged.push(item);
          }
          mergedCount = merged.length;
          return merged;
        });
        setFeedbackPage(parsed.page);
        setFeedbackTotal(parsed.total);
        setFeedbackHasMore(mergedCount < parsed.total && parsed.items.length > 0);
      } catch (error) {
        if (reqSeq !== feedbackReqSeqRef.current) return;
        if (append) {
          Toast.show({
            type: 'error',
            text1: t('mobile.error', 'Error'),
            text2: extractApiErrorMessage(error, 'mobile.pagination_load_more_error'),
          });
        } else {
          setMyFeedbacksError(
            extractApiErrorMessage(
              error,
              t('mobile.ai_my_feedbacks_load_error', 'Could not load your submitted AI feedback.'),
            ),
          );
        }
      } finally {
        if (append) {
          feedbackLoadMoreLockRef.current = false;
          setLoadingMoreFeedbacks(false);
        }
        if (reqSeq === feedbackReqSeqRef.current) {
          setLoadingMyFeedbacks(false);
          setRefreshingMyFeedbacks(false);
        }
      }
    },
    [t],
  );

  const handleOpenMyFeedbacks = () => {
    if (loadingMyFeedbacks) return;
    setMyFeedbacksModalVisible(true);
    void loadMyFeedbacks(1, false, false);
  };

  const handleLoadMoreFeedbacks = () => {
    if (
      loadingMyFeedbacks ||
      refreshingMyFeedbacks ||
      loadingMoreFeedbacks ||
      !feedbackHasMore ||
      feedbackLoadMoreLockRef.current
    ) {
      return;
    }
    void loadMyFeedbacks(feedbackPage + 1, true, false);
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '';
    const parsed = new Date(dateStr);
    if (Number.isNaN(parsed.getTime())) return '';
    return parsed.toLocaleDateString(dateLocale, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const getTypeLabel = (type?: string) => {
    const found = CONVERSATION_TYPES.find((item) => item.value === type);
    return found ? t(found.labelKey, found.defaultLabel) : t('mobile.ai_type_general', 'General Consultation');
  };

  return (
    <SafeAreaView style={tw('flex-1 bg-slate-50 dark:bg-slate-950')}>
      {/* Header */}
      <View style={tw('px-4 py-3 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800')}>
        <View style={tw('flex-row items-center')}>
          <TouchableOpacity
            style={tw('p-2 -ml-1 mr-2')}
            onPress={() => router.back('/(patient)/chat-hub')}
            accessibilityLabel={t('mobile.back', 'Back')}
          >
            <ArrowLeft color={twInstance.color('text-slate-900 dark:text-slate-100')} size={24} />
          </TouchableOpacity>
          <View style={tw('w-9 h-9 bg-indigo-100 dark:bg-indigo-900/40 rounded-full items-center justify-center mr-2.5')}>
            <Sparkles color={isDark ? '#818cf8' : '#6366f1'} size={18} />
          </View>
          <Text style={tw('flex-1 mr-2 text-lg font-bold text-slate-900 dark:text-white')} numberOfLines={1}>
            {t('mobile.ai_consultations', 'AI Consultations')}
          </Text>
          <View style={tw('flex-row items-center gap-2')}>
            <TouchableOpacity
              onPress={handleOpenMyFeedbacks}
              disabled={loadingMyFeedbacks}
              style={tw('p-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700')}
              accessibilityLabel={t('mobile.ai_my_feedbacks_btn', 'My Feedback')}
            >
              <MessageSquare color={isDark ? '#cbd5e1' : '#334155'} size={17} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleOpenHealthSummary}
              disabled={loadingHealthSummary}
              style={tw('flex-row items-center bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-800 px-3 py-2 rounded-xl')}
            >
              <HeartPulse color={isDark ? '#818cf8' : '#4f46e5'} size={16} style={tw('mr-1.5')} />
              <Text style={tw('text-xs font-bold text-indigo-700 dark:text-indigo-300')}>
                {t('mobile.ai_health_summary_btn', 'Summary')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
        <View style={tw('mt-1.5 pl-1')}>
          <Text style={tw('text-slate-500 dark:text-slate-400 text-xs leading-4')} numberOfLines={2}>
            {summary?.totalConversations !== undefined
              ? t('mobile.ai_summary_counts', {
                  count: summary.totalConversations,
                  messages: summary.totalMessages ?? 0,
                  defaultValue: '{{count}} conversations · {{messages}} messages',
                })
              : t('mobile.your_health_analysis_history', 'Your health analysis history')}
          </Text>
        </View>
      </View>

      {/* Search & Filters */}
      <View style={tw('bg-white dark:bg-slate-900 px-4 pt-3 pb-2 border-b border-slate-100 dark:border-slate-800 gap-2.5')}>
        <View style={tw('flex-row items-center bg-slate-100 dark:bg-slate-800 rounded-xl px-3 py-2')}>
          <Search color={isDark ? '#94a3b8' : '#64748b'} size={18} style={tw('mr-2')} />
          <TextInput
            value={searchInput}
              onChangeText={(val) => {
              setSearchInput(val);
              if (!val.trim() && activeSearch) {
                hasLoadedRef.current = false;
                setPage(1);
                setHasMore(false);
                setActiveSearch('');
              }
            }}
            onSubmitEditing={handleSearchSubmit}
            returnKeyType="search"
            placeholder={t('mobile.ai_search_placeholder', 'Search consultations...')}
            placeholderTextColor={isDark ? '#64748b' : '#94a3b8'}
            style={tw('flex-1 text-sm text-slate-900 dark:text-white p-0')}
          />
          {searchInput.length > 0 && (
            <TouchableOpacity
              onPress={() => {
                setSearchInput('');
                if (activeSearch) {
                  hasLoadedRef.current = false;
                  setPage(1);
                  setHasMore(false);
                }
                setActiveSearch('');
              }}
              style={tw('p-1')}
            >
              <X color={isDark ? '#94a3b8' : '#64748b'} size={16} />
            </TouchableOpacity>
          )}
        </View>

        <View style={tw('flex-row gap-2')}>
          {(['active', 'favorites', 'archived'] as const).map((tab) => {
            const active = activeTab === tab;
            const label =
              tab === 'active'
                ? t('mobile.tab_active', 'Active')
                : tab === 'favorites'
                  ? t('mobile.tab_favorites', 'Favorites')
                  : t('mobile.tab_archived', 'Archived');
            return (
              <TouchableOpacity
                key={tab}
                onPress={() => {
                  if (activeTab !== tab) {
                    hasLoadedRef.current = false;
                    setPage(1);
                    setHasMore(false);
                  }
                  setActiveTab(tab);
                }}
                style={tw(
                  `flex-1 px-2 py-2 rounded-xl items-center justify-center border ${
                    active
                      ? 'bg-indigo-600 border-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                  }`
                )}
              >
                <Text
                  numberOfLines={1}
                  style={tw(
                    `w-full text-center text-xs font-bold ${
                      active ? 'text-white' : 'text-slate-600 dark:text-slate-300'
                    }`
                  )}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={tw('gap-2 pb-1')}>
          <TouchableOpacity
            onPress={() => {
              if (selectedType !== 'all') {
                hasLoadedRef.current = false;
                setPage(1);
                setHasMore(false);
              }
              setSelectedType('all');
            }}
            style={tw(
              `px-3 py-1.5 rounded-full border ${
                selectedType === 'all'
                  ? 'bg-slate-900 dark:bg-white border-slate-900 dark:border-white'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
              }`
            )}
          >
            <Text
              style={tw(
                `text-xs font-semibold ${
                  selectedType === 'all'
                    ? 'text-white dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-300'
                }`
              )}
            >
              {t('mobile.all', 'All')}
            </Text>
          </TouchableOpacity>
          {CONVERSATION_TYPES.map((ct) => {
            const selected = selectedType === ct.value;
            return (
              <TouchableOpacity
                key={ct.value}
                onPress={() => {
                  if (selectedType !== ct.value) {
                    hasLoadedRef.current = false;
                    setPage(1);
                    setHasMore(false);
                  }
                  setSelectedType(ct.value);
                }}
                style={tw(
                  `px-3 py-1.5 rounded-full border ${
                    selected
                      ? 'bg-slate-900 dark:bg-white border-slate-900 dark:border-white'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                  }`
                )}
              >
                <Text
                  style={tw(
                    `text-xs font-semibold ${
                      selected
                        ? 'text-white dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-300'
                    }`
                  )}
                >
                  {t(ct.labelKey, ct.defaultLabel)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={tw('p-4 pb-28')}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={isDark ? '#818cf8' : '#4f46e5'}
          />
        }
      >
        {loading ? (
          <View style={tw('gap-3')}>
            {[0, 1, 2, 3].map((idx) => (
              <View
                key={idx}
                style={tw('bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 gap-2')}
              >
                <Skeleton className="h-4 w-24 rounded-full" />
                <Skeleton className="h-5 w-4/5 rounded-lg" />
                <Skeleton className="h-4 w-full rounded-lg" />
                <Skeleton className="h-3 w-32 rounded-lg" />
              </View>
            ))}
          </View>
        ) : loadError ? (
          <View style={tw('items-center justify-center py-16 px-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800')}>
            <AlertCircle color="#ef4444" size={36} style={tw('mb-3')} />
            <Text style={tw('text-base font-bold text-slate-900 dark:text-white mb-1 text-center')}>
              {t('mobile.unable_to_load', 'Unable to Load')}
            </Text>
            <Text style={tw('text-sm text-slate-500 dark:text-slate-400 text-center mb-4')}>
              {loadError}
            </Text>
            <TouchableOpacity
              onPress={() => void fetchConversations(1, false, { showLoader: true })}
              style={tw('flex-row items-center bg-indigo-600 px-5 py-2.5 rounded-xl')}
            >
              <RefreshCw color="#ffffff" size={16} style={tw('mr-2')} />
              <Text style={tw('text-white font-bold text-sm')}>{t('mobile.retry', 'Retry')}</Text>
            </TouchableOpacity>
          </View>
        ) : conversations.length === 0 ? (
          <View style={tw('items-center justify-center py-20 px-4')}>
            <View style={tw('w-16 h-16 bg-indigo-50 dark:bg-indigo-900/30 rounded-full items-center justify-center mb-4')}>
              <MessageSquare color={isDark ? '#818cf8' : '#6366f1'} size={28} />
            </View>
            <Text style={tw('text-base font-bold text-slate-900 dark:text-white mb-1 text-center')}>
              {t('mobile.ai_no_conversations', 'No AI Consultations Yet')}
            </Text>
            <Text style={tw('text-sm text-slate-500 dark:text-slate-400 text-center mb-5')}>
              {t('mobile.ai_no_conversations_desc', 'Start a new conversation to ask about symptoms, medications, or test results.')}
            </Text>
            <TouchableOpacity
              onPress={() =>
                router.push({
                  pathname: '/(patient)/ai-chat/[id]',
                  params: { id: 'new', fresh: String(Date.now()) },
                })
              }
              style={tw('bg-indigo-600 px-5 py-3 rounded-xl flex-row items-center')}
            >
              <Plus color="#ffffff" size={18} style={tw('mr-1.5')} />
              <Text style={tw('text-white font-bold text-sm')}>{t('mobile.new_chat', 'New Chat')}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {conversations.map((session) => {
              const id = getConvId(session);
              const isBusy = busyConvId === id;
              return (
                <TouchableOpacity
                  key={id || session.topic}
                  disabled={!id || isBusy}
                  onPress={() => router.push(`/(patient)/ai-chat/${id}`)}
                  style={tw('bg-white dark:bg-slate-900 p-4 rounded-2xl mb-3 border border-slate-100 dark:border-slate-800 shadow-sm')}
                >
                  <View style={tw('flex-row items-center justify-between mb-2')}>
                    <View style={tw('bg-indigo-50 dark:bg-indigo-900/30 px-2.5 py-1 rounded-full')}>
                      <Text style={tw('text-[11px] font-bold text-indigo-700 dark:text-indigo-300')}>
                        {getTypeLabel(session.type)}
                      </Text>
                    </View>
                    <View style={tw('flex-row items-center gap-1')}>
                      <TouchableOpacity
                        disabled={isBusy}
                        onPress={() => handleToggleFavorite(session)}
                        style={tw('p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800')}
                      >
                        <Star
                          color={session.isFavorite ? '#f59e0b' : isDark ? '#94a3b8' : '#64748b'}
                          fill={session.isFavorite ? '#f59e0b' : 'none'}
                          size={15}
                        />
                      </TouchableOpacity>
                      <TouchableOpacity
                        disabled={isBusy}
                        onPress={() => {
                          setRenameTarget(session);
                          setRenameText(session.topic || '');
                        }}
                        style={tw('p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800')}
                      >
                        <Edit3 color={isDark ? '#94a3b8' : '#64748b'} size={15} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        disabled={isBusy}
                        onPress={() => handleToggleArchive(session)}
                        style={tw('p-1.5 rounded-lg bg-slate-50 dark:bg-slate-800')}
                      >
                        <Archive color={isDark ? '#94a3b8' : '#64748b'} size={15} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        disabled={isBusy}
                        onPress={() => confirmDelete(session)}
                        style={tw('p-1.5 rounded-lg bg-red-50 dark:bg-red-900/20')}
                      >
                        <Trash2 color="#ef4444" size={15} />
                      </TouchableOpacity>
                    </View>
                  </View>

                  <View style={tw('flex-row items-center justify-between')}>
                    <View style={tw('flex-1 mr-3')}>
                      <Text style={tw('text-base font-bold text-slate-900 dark:text-white mb-1')} numberOfLines={2}>
                        {session.topic || t('mobile.ai_assistant', 'AI Assistant')}
                      </Text>
                      {!!session.summary && (
                        <Text style={tw('text-sm text-slate-500 dark:text-slate-400 mb-1.5')} numberOfLines={2}>
                          {session.summary}
                        </Text>
                      )}
                      <View style={tw('flex-row items-center gap-3 mt-1')}>
                        <Text style={tw('text-xs text-slate-400 dark:text-slate-500')}>
                          {formatDate(session.lastMessageAt || session.createdAt)}
                        </Text>
                        <Text style={tw('text-xs text-slate-400 dark:text-slate-500')}>
                          {t('mobile.ai_msg_count', {
                            count: session.messageCount ?? 0,
                            defaultValue: '{{count}} msgs',
                          })}
                        </Text>
                      </View>
                    </View>
                    <View style={tw('w-8 h-8 bg-slate-50 dark:bg-slate-800 rounded-full items-center justify-center')}>
                      {isBusy ? (
                        <ActivityIndicator size="small" color="#6366f1" />
                      ) : (
                        <ChevronRight color="#94a3b8" size={18} />
                      )}
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}

            <ListPaginationFooter
              shownCount={conversations.length}
              totalCount={totalConversations}
              hasMore={hasMore}
              loadingMore={loadingMore}
              onLoadMore={handleLoadMore}
            />
          </>
        )}
      </ScrollView>

      {/* FAB - New Consultation */}
      <TouchableOpacity
        onPress={() =>
          router.push({
            pathname: '/(patient)/ai-chat/[id]',
            params: { id: 'new', fresh: String(Date.now()) },
          })
        }
        style={[
          tw('absolute bottom-8 right-6 bg-indigo-600 flex-row items-center justify-center rounded-full px-5 py-4 shadow-lg'),
          { shadowColor: '#6366f1', shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
        ]}
      >
        <Plus color="#ffffff" size={22} style={tw('mr-2')} />
        <Text style={tw('text-white font-bold text-base')}>{t('mobile.new_chat', 'New Chat')}</Text>
      </TouchableOpacity>

      {/* Rename Topic Modal */}
      <Modal
        visible={!!renameTarget}
        transparent
        animationType="fade"
        onRequestClose={() => !renaming && setRenameTarget(null)}
      >
        <View style={tw('flex-1 justify-center items-center bg-black/60 px-6')}>
          <View style={tw('w-full bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800')}>
            <Text style={tw('text-lg font-bold text-slate-900 dark:text-white mb-3')}>
              {t('mobile.ai_rename_topic', 'Rename Conversation')}
            </Text>
            <TextInput
              value={renameText}
              onChangeText={setRenameText}
              placeholder={t('mobile.ai_topic_placeholder', 'Enter conversation title...')}
              placeholderTextColor="#94a3b8"
              style={tw('bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-slate-900 dark:text-white mb-4')}
            />
            <View style={tw('flex-row gap-3')}>
              <TouchableOpacity
                disabled={renaming}
                onPress={() => setRenameTarget(null)}
                style={tw('flex-1 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 items-center')}
              >
                <Text style={tw('text-sm font-bold text-slate-700 dark:text-slate-300')}>
                  {t('mobile.cancel', 'Cancel')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={renaming || !renameText.trim()}
                onPress={handleSaveRename}
                style={tw(`flex-1 py-3 rounded-xl items-center ${renaming || !renameText.trim() ? 'bg-indigo-400' : 'bg-indigo-600'}`)}
              >
                {renaming ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={tw('text-sm font-bold text-white')}>{t('mobile.save', 'Save')}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
          <AppModalToast visible={!!renameTarget} />
        </View>
      </Modal>

      {/* AI Health Profile Summary Modal */}
      <Modal
        visible={healthSummaryModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setHealthSummaryModalVisible(false)}
      >
        <View style={tw('flex-1 justify-end bg-black/60')}>
          <View style={tw('bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-800 max-h-[85%] p-5')}>
            <View style={tw('flex-row items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 mb-4')}>
              <View style={tw('flex-row items-center flex-1 mr-3')}>
                <View style={tw('w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-900/40 items-center justify-center mr-2.5')}>
                  <HeartPulse color={isDark ? '#818cf8' : '#4f46e5'} size={20} />
                </View>
                <View style={tw('flex-1')}>
                  <Text style={tw('text-base font-bold text-slate-900 dark:text-white')} numberOfLines={1}>
                    {t('mobile.ai_health_summary_title', 'AI Health Profile Summary')}
                  </Text>
                  {healthSummaryData ? (
                    <Text style={tw('text-[11px] text-slate-500 dark:text-slate-400')}>
                      {t('mobile.ai_health_summary_meta', {
                        count: healthSummaryData.metricsAnalyzedCount ?? 0,
                        defaultValue: 'Based on {{count}} recent records',
                      })}
                    </Text>
                  ) : null}
                </View>
              </View>
              <View style={tw('flex-row items-center gap-2')}>
                <TouchableOpacity
                  onPress={() => void handleOpenHealthSummary()}
                  disabled={loadingHealthSummary}
                  style={tw('p-2 rounded-full bg-indigo-50 dark:bg-indigo-900/40')}
                >
                  {loadingHealthSummary ? (
                    <ActivityIndicator size="small" color={isDark ? '#818cf8' : '#4f46e5'} />
                  ) : (
                    <RefreshCw color={isDark ? '#818cf8' : '#4f46e5'} size={18} />
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setHealthSummaryModalVisible(false)}
                  style={tw('p-2 rounded-full bg-slate-100 dark:bg-slate-800')}
                >
                  <X color={twInstance.color('text-slate-600 dark:text-slate-300')} size={20} />
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={tw('pb-4 gap-3')}>
              {loadingHealthSummary ? (
                <View style={tw('gap-3 py-2')}>
                  <Skeleton className="h-20 w-full rounded-2xl" />
                  <Skeleton className="h-24 w-full rounded-2xl" />
                  <Skeleton className="h-20 w-full rounded-2xl" />
                </View>
              ) : healthSummaryError ? (
                <View style={tw('py-6 items-center')}>
                  <AlertCircle color="#ef4444" size={28} style={tw('mb-2')} />
                  <Text style={tw('text-sm text-slate-600 dark:text-slate-300 text-center mb-4')}>
                    {healthSummaryError}
                  </Text>
                  <TouchableOpacity
                    onPress={() => void handleOpenHealthSummary()}
                    style={tw('bg-indigo-600 px-5 py-2.5 rounded-xl')}
                  >
                    <Text style={tw('text-white font-bold text-sm')}>{t('mobile.retry', 'Retry')}</Text>
                  </TouchableOpacity>
                </View>
              ) : healthSummaryData?.data ? (
                <>
                  {/* Overview Card */}
                  <View style={tw('p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900/50')}>
                    <View style={tw('flex-row items-center mb-2')}>
                      <Sparkles color={isDark ? '#818cf8' : '#4f46e5'} size={16} style={tw('mr-1.5')} />
                      <Text style={tw('text-xs font-bold uppercase tracking-wide text-indigo-800 dark:text-indigo-200')}>
                        {t('mobile.ai_health_summary_overview', 'Overview')}
                      </Text>
                    </View>
                    <MarkdownText content={healthSummaryData.data.overview} isDark={isDark} />
                  </View>

                  {/* Recent Vital Highlights */}
                  {healthSummaryData.data.recentVitalHighlights?.length > 0 ? (
                    <View style={tw('p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800')}>
                      <View style={tw('flex-row items-center mb-2')}>
                        <HeartPulse color={isDark ? '#34d399' : '#059669'} size={16} style={tw('mr-1.5')} />
                        <Text style={tw('text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200')}>
                          {t('mobile.ai_health_summary_highlights', 'Recent Vital Highlights')}
                        </Text>
                      </View>
                      <View style={tw('gap-1.5')}>
                        {healthSummaryData.data.recentVitalHighlights.map((item, idx) => (
                          <View key={idx} style={tw('flex-row items-start')}>
                            <Text style={tw('text-emerald-600 dark:text-emerald-400 font-bold mr-2')}>•</Text>
                            <View style={tw('flex-1')}>
                              <MarkdownText
                                content={item}
                                isDark={isDark}
                                size="xs"
                                textClassName="text-slate-700 dark:text-slate-300"
                              />
                            </View>
                          </View>
                        ))}
                      </View>
                    </View>
                  ) : null}

                  {/* Self-Care Suggestions */}
                  {healthSummaryData.data.selfCareSuggestions?.length > 0 ? (
                    <View style={tw('p-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50')}>
                      <View style={tw('flex-row items-center mb-2')}>
                        <CheckCircle2 color={isDark ? '#34d399' : '#059669'} size={16} style={tw('mr-1.5')} />
                        <Text style={tw('text-xs font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-200')}>
                          {t('mobile.ai_health_summary_suggestions', 'Self-Care Suggestions')}
                        </Text>
                      </View>
                      <View style={tw('gap-1.5')}>
                        {healthSummaryData.data.selfCareSuggestions.map((item, idx) => (
                          <View key={idx} style={tw('flex-row items-start')}>
                            <Text style={tw('text-emerald-600 dark:text-emerald-400 font-bold mr-2')}>•</Text>
                            <View style={tw('flex-1')}>
                              <MarkdownText
                                content={item}
                                isDark={isDark}
                                size="xs"
                                textClassName="text-slate-700 dark:text-slate-300"
                              />
                            </View>
                          </View>
                        ))}
                      </View>
                    </View>
                  ) : null}

                  {/* Questions for Doctor */}
                  {healthSummaryData.data.questionsForDoctor?.length > 0 ? (
                    <View style={tw('p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800')}>
                      <View style={tw('flex-row items-center mb-2')}>
                        <HelpCircle color={isDark ? '#fbbf24' : '#d97706'} size={16} style={tw('mr-1.5')} />
                        <Text style={tw('text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200')}>
                          {t('mobile.ai_health_summary_questions', 'Questions for Your Doctor')}
                        </Text>
                      </View>
                      <View style={tw('gap-1.5')}>
                        {healthSummaryData.data.questionsForDoctor.map((item, idx) => (
                          <View key={idx} style={tw('flex-row items-start')}>
                            <Text style={tw('text-amber-600 dark:text-amber-400 font-bold mr-2')}>•</Text>
                            <View style={tw('flex-1')}>
                              <MarkdownText
                                content={item}
                                isDark={isDark}
                                size="xs"
                                textClassName="text-slate-700 dark:text-slate-300"
                              />
                            </View>
                          </View>
                        ))}
                      </View>
                    </View>
                  ) : null}

                  {/* Disclaimer */}
                  <View style={tw('p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 flex-row items-start')}>
                    <ShieldAlert color="#d97706" size={16} style={tw('mt-0.5 mr-2')} />
                    <View style={tw('flex-1')}>
                      <MarkdownText
                        content={
                          healthSummaryData.data.disclaimer ||
                          t('mobile.ai_disclaimer', 'This summary is for informational support only and does not replace professional medical advice.')
                        }
                        isDark={isDark}
                        size="xs"
                        textClassName="text-amber-800 dark:text-amber-200"
                      />
                    </View>
                  </View>
                </>
              ) : (
                <Text style={tw('text-sm leading-6 text-slate-700 dark:text-slate-200')}>
                  {t('mobile.ai_health_summary_empty', 'No health summary available yet.')}
                </Text>
              )}
            </ScrollView>
          </View>
          <AppModalToast visible={healthSummaryModalVisible} />
        </View>
      </Modal>

      {/* My AI Feedbacks Modal */}
      <Modal
        visible={myFeedbacksModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setMyFeedbacksModalVisible(false)}
      >
        <View style={tw('flex-1 justify-end bg-black/60')}>
          <View style={tw('bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-800 max-h-[82%] p-5')}>
            <View style={tw('flex-row items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 mb-4')}>
              <View style={tw('flex-row items-center flex-1 mr-3')}>
                <MessageSquare color={isDark ? '#34d399' : '#059669'} size={21} style={tw('mr-2.5')} />
                <Text style={tw('text-lg font-bold text-slate-900 dark:text-white')}>
                  {t('mobile.ai_my_feedbacks_title', 'My AI Feedback')}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setMyFeedbacksModalVisible(false)}
                style={tw('p-2 rounded-full bg-slate-100 dark:bg-slate-800')}
              >
                <X color={twInstance.color('text-slate-600 dark:text-slate-300')} size={20} />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={tw('pb-6 gap-3')}
              refreshControl={
                <RefreshControl
                  refreshing={refreshingMyFeedbacks}
                  onRefresh={() => void loadMyFeedbacks(1, false, true)}
                  tintColor={isDark ? '#34d399' : '#10b981'}
                />
              }
            >
              {loadingMyFeedbacks ? (
                <View style={tw('gap-3 py-2')}>
                  <Skeleton className="h-20 w-full rounded-2xl" />
                  <Skeleton className="h-20 w-full rounded-2xl" />
                  <Skeleton className="h-20 w-full rounded-2xl" />
                </View>
              ) : myFeedbacksError ? (
                <View style={tw('py-6 items-center')}>
                  <AlertCircle color="#ef4444" size={28} style={tw('mb-2')} />
                  <Text style={tw('text-sm text-slate-600 dark:text-slate-300 text-center mb-4')}>
                    {myFeedbacksError}
                  </Text>
                  <TouchableOpacity
                    onPress={() => void loadMyFeedbacks(1, false, false)}
                    style={tw('bg-emerald-600 px-5 py-2.5 rounded-xl')}
                  >
                    <Text style={tw('text-white font-bold text-sm')}>{t('mobile.retry', 'Retry')}</Text>
                  </TouchableOpacity>
                </View>
              ) : myFeedbacks.length === 0 ? (
                <View style={tw('py-8 items-center')}>
                  <Text style={tw('text-sm text-slate-500 dark:text-slate-400 text-center')}>
                    {t('mobile.ai_my_feedbacks_empty', 'You have not submitted any AI feedback yet.')}
                  </Text>
                </View>
              ) : (
                myFeedbacks.map((fb, idx) => (
                  <TouchableOpacity
                    key={String(fb._id ?? fb.id ?? `${fb.aiConversationId}-${idx}`)}
                    onPress={() => {
                      setMyFeedbacksModalVisible(false);
                      if (fb.aiConversationId) {
                        router.push({
                          pathname: '/(patient)/ai-chat/[id]',
                          params: { id: fb.aiConversationId },
                        });
                      }
                    }}
                    style={tw('p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 gap-2')}
                  >
                    <View style={tw('flex-row items-center justify-between')}>
                      <Text style={tw('text-xs font-bold text-emerald-700 dark:text-emerald-400')}>
                        {t('mobile.ai_feedback_conversation_label', 'Consultation Session')}
                      </Text>
                      {typeof fb.rating === 'number' && (
                        <View style={tw('bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-full')}>
                          <Text style={tw('text-[11px] font-bold text-amber-700 dark:text-amber-300')}>
                            {fb.rating}/5
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text style={tw('text-sm text-slate-800 dark:text-slate-200 leading-5')}>
                      {fb.content}
                    </Text>
                    {Boolean(fb.createdAt) && (
                      <Text style={tw('text-[11px] text-slate-500 dark:text-slate-400')}>
                        {formatDate(fb.createdAt)}
                      </Text>
                    )}
                  </TouchableOpacity>
                ))
              )}

              {!loadingMyFeedbacks && !myFeedbacksError && (
                <ListPaginationFooter
                  compact
                  shownCount={myFeedbacks.length}
                  totalCount={feedbackTotal}
                  hasMore={feedbackHasMore}
                  loadingMore={loadingMoreFeedbacks}
                  onLoadMore={handleLoadMoreFeedbacks}
                />
              )}
            </ScrollView>
          </View>
          <AppModalToast visible={myFeedbacksModalVisible} />
        </View>
      </Modal>
    </SafeAreaView>
  );
}
