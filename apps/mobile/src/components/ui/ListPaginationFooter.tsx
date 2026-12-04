import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useThemeContext } from '@/context/ThemeContext';
import { tw } from '@/tw';

export interface ListPaginationFooterProps {
  shownCount: number;
  totalCount?: number;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  label?: string;
  compact?: boolean;
  hideWhenEmpty?: boolean;
}

export function ListPaginationFooter({
  shownCount,
  totalCount,
  hasMore,
  loadingMore,
  onLoadMore,
  label,
  compact = false,
  hideWhenEmpty = true,
}: ListPaginationFooterProps) {
  const { t } = useTranslation();
  const { isDark } = useThemeContext();

  if (hideWhenEmpty && shownCount === 0 && !hasMore && !loadingMore) {
    return null;
  }

  const summaryText =
    typeof totalCount === 'number' && totalCount > 0
      ? t('mobile.pagination_showing', {
          shown: shownCount,
          total: totalCount,
        })
      : shownCount > 0
        ? t('mobile.pagination_showing_count', { shown: shownCount })
        : null;

  return (
    <View
      style={tw(
        compact
          ? 'items-center justify-center py-3 px-2 gap-2'
          : 'items-center justify-center py-4 px-4 gap-2.5'
      )}
    >
      {summaryText ? (
        <Text
          style={tw(
            compact
              ? 'text-[11px] font-medium text-slate-500 dark:text-slate-400 text-center'
              : 'text-xs font-medium text-slate-500 dark:text-slate-400 text-center'
          )}
        >
          {summaryText}
        </Text>
      ) : null}

      {hasMore ? (
        <TouchableOpacity
          activeOpacity={0.75}
          disabled={loadingMore}
          onPress={onLoadMore}
          style={tw(
            compact
              ? `flex-row items-center justify-center gap-2 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 ${
                  loadingMore ? 'opacity-65' : ''
                }`
              : `flex-row items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-5 py-2.5 shadow-sm ${
                  loadingMore ? 'opacity-65' : ''
                }`
          )}
        >
          {loadingMore ? (
            <ActivityIndicator size="small" color={isDark ? '#818cf8' : '#4f46e5'} />
          ) : null}
          <Text
            style={tw(
              compact
                ? 'text-xs font-bold text-slate-700 dark:text-slate-200'
                : 'text-sm font-bold text-slate-700 dark:text-slate-200'
            )}
          >
            {loadingMore
              ? t('mobile.pagination_loading_more', 'Loading more...')
              : label ?? t('mobile.load_more', 'Load more')}
          </Text>
        </TouchableOpacity>
      ) : shownCount > 0 ? (
        <Text
          style={tw('text-[11px] text-slate-400 dark:text-slate-500 text-center')}
        >
          {t('mobile.pagination_all_loaded', 'All results loaded')}
        </Text>
      ) : null}
    </View>
  );
}

