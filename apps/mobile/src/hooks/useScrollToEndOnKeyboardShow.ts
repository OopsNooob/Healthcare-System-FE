import { useEffect, type MutableRefObject, type RefObject } from 'react';
import { Keyboard, Platform, type ScrollView } from 'react-native';

export function useScrollToEndOnKeyboardShow(
  scrollRef: RefObject<ScrollView | null>,
  suppressRef?: MutableRefObject<boolean>,
): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const eventName = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';

    const sub = Keyboard.addListener(eventName, () => {
      if (suppressRef?.current) return;
      scrollRef.current?.scrollToEnd({ animated: true });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (!suppressRef?.current) {
          scrollRef.current?.scrollToEnd({ animated: true });
        }
      }, 80);
    });

    return () => {
      sub.remove();
      if (timer) clearTimeout(timer);
    };
  }, [scrollRef, suppressRef]);
}

