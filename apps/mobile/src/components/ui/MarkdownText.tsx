import React from 'react';
import { View, Text } from 'react-native';
import { tw } from '@/tw';

type MarkdownTextProps = {
  content: string;
  isDark?: boolean;
  inverse?: boolean;
};

type InlineToken =
  | { kind: 'text'; value: string }
  | { kind: 'bold'; value: string }
  | { kind: 'italic'; value: string }
  | { kind: 'code'; value: string };

function tokenizeInline(line: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: 'text', value: line.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ kind: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ kind: 'code', value: raw.slice(1, -1) });
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push({ kind: 'italic', value: raw.slice(1, -1) });
    } else {
      tokens.push({ kind: 'text', value: raw });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push({ kind: 'text', value: line.slice(lastIndex) });
  }

  return tokens.length > 0 ? tokens : [{ kind: 'text', value: line }];
}

function renderInlineTokens(
  line: string,
  baseColorClass: string,
  codeColorClass: string,
  keyPrefix: string,
) {
  const tokens = tokenizeInline(line);
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (token.kind === 'bold') {
      return (
        <Text key={key} style={tw(`font-bold ${baseColorClass}`)}>
          {token.value}
        </Text>
      );
    }
    if (token.kind === 'italic') {
      return (
        <Text key={key} style={tw(`italic ${baseColorClass}`)}>
          {token.value}
        </Text>
      );
    }
    if (token.kind === 'code') {
      return (
        <Text
          key={key}
          style={tw(`font-mono text-[13px] px-1 rounded ${codeColorClass}`)}
        >
          {token.value}
        </Text>
      );
    }
    return <Text key={key}>{token.value}</Text>;
  });
}

export const MarkdownText: React.FC<MarkdownTextProps> = ({
  content,
  inverse = false,
}) => {
  const baseTextClass = inverse
    ? 'text-white'
    : 'text-slate-800 dark:text-slate-100';
  const headingClass = inverse
    ? 'text-white'
    : 'text-slate-900 dark:text-white';
  const bulletClass = inverse
    ? 'text-indigo-200'
    : 'text-indigo-600 dark:text-indigo-400';
  const codeClass = inverse
    ? 'bg-indigo-700 text-white'
    : 'bg-slate-200/80 dark:bg-slate-700 text-slate-900 dark:text-slate-100';

  const normalized = content.replace(/\r\n/g, '\n').trim();
  const lines = normalized.split('\n');

  return (
    <View style={tw('gap-1.5')}>
      {lines.map((rawLine, index) => {
        const line = rawLine.trim();
        if (!line) {
          return <View key={`sp-${index}`} style={tw('h-1')} />;
        }

        if (/^[-*_]{3,}$/.test(line)) {
          return (
            <View
              key={`hr-${index}`}
              style={tw('h-[1px] my-1 bg-slate-200 dark:bg-slate-700')}
            />
          );
        }

        const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
        if (headingMatch) {
          const level = headingMatch[1].length;
          const sizeClass =
            level === 1 ? 'text-[16px]' : level === 2 ? 'text-[15px]' : 'text-[14px]';
          return (
            <Text
              key={`h-${index}`}
              style={tw(`${sizeClass} font-bold leading-5 mt-1 ${headingClass}`)}
            >
              {renderInlineTokens(
                headingMatch[2],
                headingClass,
                codeClass,
                `h-${index}`,
              )}
            </Text>
          );
        }

        const bulletMatch = line.match(/^([-*•]|\d+\.)\s+(.+)$/);
        if (bulletMatch) {
          const marker = /^[-*•]$/.test(bulletMatch[1]) ? '•' : bulletMatch[1];
          return (
            <View key={`li-${index}`} style={tw('flex-row items-start pl-1')}>
              <Text style={tw(`text-[14px] font-bold mr-2 leading-5 ${bulletClass}`)}>
                {marker}
              </Text>
              <Text style={tw(`flex-1 text-[14px] leading-5 ${baseTextClass}`)}>
                {renderInlineTokens(
                  bulletMatch[2],
                  baseTextClass,
                  codeClass,
                  `li-${index}`,
                )}
              </Text>
            </View>
          );
        }

        return (
          <Text key={`p-${index}`} style={tw(`text-[14px] leading-5 ${baseTextClass}`)}>
            {renderInlineTokens(line, baseTextClass, codeClass, `p-${index}`)}
          </Text>
        );
      })}
    </View>
  );
};

