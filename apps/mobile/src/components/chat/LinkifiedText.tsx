import React, { useMemo } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { openChatExternalLink, tokenizeChatLinks } from '@/utils/chatLinks';

export interface LinkifiedTextProps {
  text: string;
  style?: StyleProp<TextStyle>;
  linkStyle?: StyleProp<TextStyle>;
  onLongPress?: () => void;
}

export const LinkifiedText: React.FC<LinkifiedTextProps> = ({
  text,
  style,
  linkStyle,
  onLongPress,
}) => {
  const segments = useMemo(() => tokenizeChatLinks(text), [text]);
  const hasLink = segments.some((seg) => seg.kind === 'link');

  if (!hasLink) {
    return <Text style={style}>{text}</Text>;
  }

  return (
    <Text style={style}>
      {segments.map((seg, idx) =>
        seg.kind === 'link' ? (
          <Text
            key={`lnk-${idx}`}
            style={[{ textDecorationLine: 'underline' }, linkStyle]}
            onPress={() => void openChatExternalLink(seg.url)}
            onLongPress={onLongPress}
          >
            {seg.display}
          </Text>
        ) : (
          <Text key={`txt-${idx}`}>{seg.value}</Text>
        ),
      )}
    </Text>
  );
};

