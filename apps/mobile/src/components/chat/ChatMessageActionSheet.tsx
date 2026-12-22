import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Toast from 'react-native-toast-message';
import {
  Copy,
  Edit3,
  ExternalLink,
  Link2,
  Trash2,
  X,
} from 'lucide-react-native';
import { tw } from '@/tw';
import { useThemeContext } from '@/context/ThemeContext';
import { copyTextToClipboard } from '@/utils/clipboard';
import { extractChatLinks, openChatExternalLink } from '@/utils/chatLinks';

export interface ChatMessageActionSheetProps {
  visible: boolean;
  onClose: () => void;
  content: string;
  canEdit?: boolean;
  onEdit?: () => void;
  canDelete?: boolean;
  onDelete?: () => void;
}

export const ChatMessageActionSheet: React.FC<ChatMessageActionSheetProps> = ({
  visible,
  onClose,
  content,
  canEdit = false,
  onEdit,
  canDelete = false,
  onDelete,
}) => {
  const { t } = useTranslation();
  const { isDark } = useThemeContext();
  const insets = useSafeAreaInsets();

  const trimmedContent = content.trim();
  const links = useMemo(
    () => extractChatLinks(trimmedContent),
    [trimmedContent],
  );
  const [selectedLinkIdx, setSelectedLinkIdx] = useState(0);

  useEffect(() => {
    if (visible) {
      setSelectedLinkIdx(0);
    }
  }, [visible, content]);

  const activeLink = links[selectedLinkIdx] ?? links[0];
  const hasEditAction = Boolean(canEdit && onEdit);
  const hasDeleteAction = Boolean(canDelete && onDelete);
  const hasSecondaryActions = hasEditAction || hasDeleteAction;

  const handleCopyContent = async () => {
    if (!trimmedContent) return;
    const ok = await copyTextToClipboard(trimmedContent);
    onClose();
    if (ok) {
      Toast.show({
        type: 'success',
        text1: t(
          'mobile.chat_copied_content',
          'Message content copied',
        ),
      });
    } else {
      Toast.show({
        type: 'error',
        text1: t(
          'mobile.chat_copy_failed',
          'Unable to copy to clipboard',
        ),
      });
    }
  };

  const handleCopyLink = async () => {
    if (!activeLink) return;
    const ok = await copyTextToClipboard(activeLink.url);
    onClose();
    if (ok) {
      Toast.show({
        type: 'success',
        text1: t('mobile.chat_copied_link', 'Link copied'),
        text2: activeLink.display,
      });
    } else {
      Toast.show({
        type: 'error',
        text1: t(
          'mobile.chat_copy_failed',
          'Unable to copy to clipboard',
        ),
      });
    }
  };

  const handleOpenLink = () => {
    if (!activeLink) return;
    const url = activeLink.url;
    onClose();
    void openChatExternalLink(url);
  };

  const handleEdit = () => {
    if (!onEdit) return;
    onClose();
    onEdit();
  };

  const handleDelete = () => {
    if (!onDelete) return;
    onClose();
    onDelete();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={tw('flex-1 justify-end bg-black/50')}>
        <Pressable style={tw('flex-1')} onPress={onClose} />
        <View
          style={[
            tw(
              'bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-800 px-5 pt-3',
            ),
            { paddingBottom: Math.max(insets.bottom, 16) + 8 },
          ]}
        >
          {/* Handle pill */}
          <View
            style={tw(
              'w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 self-center mb-3',
            )}
          />

          {/* Header */}
          <View style={tw('flex-row items-center justify-between mb-3')}>
            <Text style={tw('text-base font-bold text-slate-900 dark:text-white')}>
              {t('mobile.message_actions', 'Message Options')}
            </Text>
            <TouchableOpacity
              onPress={onClose}
              style={tw('p-1.5 rounded-full bg-slate-100 dark:bg-slate-800')}
            >
              <X size={18} color={isDark ? '#cbd5e1' : '#475569'} />
            </TouchableOpacity>
          </View>

          {/* Message Preview */}
          {trimmedContent.length > 0 && (
            <View
              style={tw(
                'mb-3 px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700',
              )}
            >
              <Text
                numberOfLines={2}
                style={tw('text-xs leading-5 text-slate-600 dark:text-slate-300')}
              >
                {trimmedContent}
              </Text>
            </View>
          )}

          {/* Link Selector (when 2+ links exist in the message) */}
          {links.length > 1 && (
            <View style={tw('mb-3')}>
              <Text
                style={tw(
                  'text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-2',
                )}
              >
                {t('mobile.chat_select_link', {
                  count: links.length,
                  defaultValue: 'Choose link ({{count}})',
                })}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={tw('gap-2')}
              >
                {links.map((item, idx) => {
                  const selected = idx === selectedLinkIdx;
                  return (
                    <TouchableOpacity
                      key={item.url}
                      onPress={() => setSelectedLinkIdx(idx)}
                      style={tw(
                        `px-3 py-1.5 rounded-full border max-w-[220px] ${
                          selected
                            ? 'bg-indigo-600 border-indigo-600'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                        }`,
                      )}
                    >
                      <Text
                        numberOfLines={1}
                        style={tw(
                          `text-xs font-semibold ${
                            selected
                              ? 'text-white'
                              : 'text-slate-700 dark:text-slate-200'
                          }`,
                        )}
                      >
                        {item.label || item.display}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Primary Actions */}
          <View style={tw('gap-1')}>
            {trimmedContent.length > 0 && (
              <TouchableOpacity
                onPress={() => void handleCopyContent()}
                style={tw(
                  'flex-row items-center px-3 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60',
                )}
              >
                <View
                  style={tw(
                    'w-9 h-9 rounded-xl bg-slate-200/80 dark:bg-slate-700 items-center justify-center mr-3',
                  )}
                >
                  <Copy size={18} color={isDark ? '#f8fafc' : '#0f172a'} />
                </View>
                <Text
                  style={tw(
                    'text-sm font-semibold text-slate-900 dark:text-white flex-1',
                  )}
                >
                  {t('mobile.chat_copy_content', 'Copy content')}
                </Text>
              </TouchableOpacity>
            )}

            {Boolean(activeLink) && (
              <>
                <TouchableOpacity
                  onPress={() => void handleCopyLink()}
                  style={tw(
                    'flex-row items-center px-3 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 mt-1',
                  )}
                >
                  <View
                    style={tw(
                      'w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-900/40 items-center justify-center mr-3',
                    )}
                  >
                    <Link2 size={18} color={isDark ? '#a5b4fc' : '#4f46e5'} />
                  </View>
                  <View style={tw('flex-1 min-w-0')}>
                    <Text
                      style={tw(
                        'text-sm font-semibold text-slate-900 dark:text-white',
                      )}
                    >
                      {t('mobile.chat_copy_link', 'Copy link')}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={tw('text-xs text-slate-500 dark:text-slate-400 mt-0.5')}
                    >
                      {activeLink.display}
                    </Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleOpenLink}
                  style={tw(
                    'flex-row items-center px-3 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 mt-1',
                  )}
                >
                  <View
                    style={tw(
                      'w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-900/40 items-center justify-center mr-3',
                    )}
                  >
                    <ExternalLink
                      size={18}
                      color={isDark ? '#6ee7b7' : '#059669'}
                    />
                  </View>
                  <View style={tw('flex-1 min-w-0')}>
                    <Text
                      style={tw(
                        'text-sm font-semibold text-slate-900 dark:text-white',
                      )}
                    >
                      {t('mobile.chat_open_link', 'Open link')}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={tw('text-xs text-slate-500 dark:text-slate-400 mt-0.5')}
                    >
                      {activeLink.display}
                    </Text>
                  </View>
                </TouchableOpacity>
              </>
            )}

            {hasSecondaryActions && (
              <View
                style={tw(
                  'mt-2 pt-2 border-t border-slate-200 dark:border-slate-800 gap-1',
                )}
              >
                {hasEditAction && (
                  <TouchableOpacity
                    onPress={handleEdit}
                    style={tw(
                      'flex-row items-center px-3 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60',
                    )}
                  >
                    <View
                      style={tw(
                        'w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-900/40 items-center justify-center mr-3',
                      )}
                    >
                      <Edit3 size={18} color={isDark ? '#7dd3fc' : '#0284c7'} />
                    </View>
                    <Text
                      style={tw(
                        'text-sm font-semibold text-slate-900 dark:text-white flex-1',
                      )}
                    >
                      {t('mobile.edit_message', 'Edit message')}
                    </Text>
                  </TouchableOpacity>
                )}

                {hasDeleteAction && (
                  <TouchableOpacity
                    onPress={handleDelete}
                    style={tw(
                      'flex-row items-center px-3 py-3 rounded-2xl bg-red-50/80 dark:bg-red-950/30',
                    )}
                  >
                    <View
                      style={tw(
                        'w-9 h-9 rounded-xl bg-red-100 dark:bg-red-900/40 items-center justify-center mr-3',
                      )}
                    >
                      <Trash2 size={18} color={isDark ? '#fca5a5' : '#dc2626'} />
                    </View>
                    <Text
                      style={tw(
                        'text-sm font-semibold text-red-600 dark:text-red-300 flex-1',
                      )}
                    >
                      {t('mobile.delete', 'Delete')}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>

          {/* Cancel */}
          <TouchableOpacity
            onPress={onClose}
            style={tw(
              'mt-3 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 items-center',
            )}
          >
            <Text
              style={tw(
                'text-sm font-bold text-slate-700 dark:text-slate-200',
              )}
            >
              {t('mobile.cancel', 'Cancel')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

