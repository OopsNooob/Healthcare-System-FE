import { Linking } from 'react-native';
import Toast from 'react-native-toast-message';
import i18n from '@/i18n';

export interface ExtractedChatLink {
  url: string;
  display: string;
  label?: string;
}

export type ChatLinkSegment =
  | { kind: 'text'; value: string }
  | { kind: 'link'; display: string; url: string };

const TRAILING_PUNCT_CHARS = new Set([
  '.',
  ',',
  ';',
  '!',
  '?',
  ':',
  "'",
  '"',
  '>',
  ']',
  '}',
  '”',
  '’',
  '…',
]);

function countChar(input: string, ch: string): number {
  let count = 0;
  for (let i = 0; i < input.length; i += 1) {
    if (input[i] === ch) count += 1;
  }
  return count;
}

export function splitTrailingPunctuation(raw: string): {
  core: string;
  trailing: string;
} {
  let core = raw;
  let trailing = '';

  while (core.length > 0) {
    const last = core[core.length - 1];
    if (TRAILING_PUNCT_CHARS.has(last)) {
      core = core.slice(0, -1);
      trailing = `${last}${trailing}`;
      continue;
    }
    if (last === ')' && countChar(core, ')') > countChar(core, '(')) {
      core = core.slice(0, -1);
      trailing = `)${trailing}`;
      continue;
    }
    break;
  }

  return { core, trailing };
}

export function normalizeChatUrl(raw: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\s\u0000-\u001f\u007f]/.test(trimmed)) {
    return null;
  }

  const candidate = /^www\./i.test(trimmed) ? `https://${trimmed}` : trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    return null;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const hostname = parsed.hostname;
    const isValidHost =
      hostname === 'localhost' ||
      (hostname.includes('.') &&
        !hostname.startsWith('.') &&
        !hostname.endsWith('.'));
    if (!isValidHost) {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

export function formatLinkDisplay(url: string, maxLen = 46): string {
  let display = url.replace(/^https?:\/\//i, '');
  const slashIdx = display.indexOf('/');
  if (slashIdx === display.length - 1 && slashIdx !== -1) {
    display = display.slice(0, -1);
  }
  if (display.length > maxLen) {
    return `${display.slice(0, Math.max(1, maxLen - 1))}…`;
  }
  return display;
}

const PLAIN_URL_REGEX =
  /(https?:\/\/[^\s<>"]+)|(?:^|[\s([{"'‘“\-:])(www\.[^\s<>"]+)/gi;

const MARKDOWN_LINK_REGEX =
  /\[([^\]\n]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g;

interface IndexedLinkMatch {
  index: number;
  url: string;
  display: string;
  label?: string;
}

function scanPlainTextLinks(
  text: string,
  indexOffset = 0,
): {
  segments: ChatLinkSegment[];
  matches: IndexedLinkMatch[];
} {
  const segments: ChatLinkSegment[] = [];
  const matches: IndexedLinkMatch[] = [];
  if (!text) return { segments, matches };

  const regex = new RegExp(PLAIN_URL_REGEX.source, 'gi');
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const fullMatch = match[0];
    const isHttp = Boolean(match[1]);
    const rawCandidate = isHttp ? match[1] : match[2];
    const prefixLength = isHttp ? 0 : fullMatch.length - rawCandidate.length;
    const matchStart = match.index;
    const urlStart = matchStart + prefixLength;

    if (urlStart > lastIndex) {
      segments.push({
        kind: 'text',
        value: text.slice(lastIndex, urlStart),
      });
    }

    const { core, trailing } = splitTrailingPunctuation(rawCandidate);
    const normalized = normalizeChatUrl(core);
    if (normalized) {
      segments.push({
        kind: 'link',
        display: core,
        url: normalized,
      });
      matches.push({
        index: indexOffset + urlStart,
        url: normalized,
        display: formatLinkDisplay(normalized),
      });
      if (trailing) {
        segments.push({
          kind: 'text',
          value: trailing,
        });
      }
    } else {
      segments.push({
        kind: 'text',
        value: rawCandidate,
      });
    }

    lastIndex = matchStart + fullMatch.length;
  }

  if (lastIndex < text.length) {
    segments.push({
      kind: 'text',
      value: text.slice(lastIndex),
    });
  }

  return { segments, matches };
}

export function tokenizeChatLinks(text: string): ChatLinkSegment[] {
  if (!text) return [];
  const { segments } = scanPlainTextLinks(text);
  return segments.length > 0 ? segments : [{ kind: 'text', value: text }];
}

export function extractChatLinks(text: string): ExtractedChatLink[] {
  if (!text) return [];

  const collected: IndexedLinkMatch[] = [];
  const chars = text.split('');
  const mdRegex = new RegExp(MARKDOWN_LINK_REGEX.source, 'g');
  let mdMatch: RegExpExecArray | null;

  while ((mdMatch = mdRegex.exec(text)) !== null) {
    const label = mdMatch[1]?.trim() ?? '';
    const rawTarget = mdMatch[2] ?? '';
    const { core } = splitTrailingPunctuation(rawTarget);
    const normalized = normalizeChatUrl(core);
    if (!normalized) continue;

    collected.push({
      index: mdMatch.index,
      url: normalized,
      display: formatLinkDisplay(normalized),
      ...(label ? { label } : {}),
    });

    for (let i = mdMatch.index; i < mdMatch.index + mdMatch[0].length; i += 1) {
      chars[i] = ' ';
    }
  }

  const remaining = chars.join('');
  const { matches } = scanPlainTextLinks(remaining, 0);
  collected.push(...matches);

  collected.sort((a, b) => a.index - b.index);

  const seen = new Set<string>();
  const result: ExtractedChatLink[] = [];
  for (const item of collected) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    result.push({
      url: item.url,
      display: item.display,
      ...(item.label ? { label: item.label } : {}),
    });
  }

  return result;
}

export async function openChatExternalLink(url: string): Promise<boolean> {
  const safeUrl = normalizeChatUrl(url);
  if (!safeUrl) {
    Toast.show({
      type: 'error',
      text1: i18n.t('mobile.error', 'Error'),
      text2: i18n.t(
        'mobile.chat_invalid_link',
        'Invalid or unsupported link',
      ),
    });
    return false;
  }

  try {
    await Linking.openURL(safeUrl);
    return true;
  } catch {
    Toast.show({
      type: 'error',
      text1: i18n.t('mobile.error', 'Error'),
      text2: i18n.t(
        'mobile.chat_open_link_failed',
        'Unable to open this link',
      ),
    });
    return false;
  }
}
