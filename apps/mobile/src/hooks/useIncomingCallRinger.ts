import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import {
  startIncomingCallRinging,
  stopIncomingCallRinging,
} from '@/services/incomingCallRinger';

export function useIncomingCallRinger(active: boolean): {
  stopImmediately: () => void;
} {
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    if (active && AppState.currentState === 'active') {
      startIncomingCallRinging();
    } else {
      stopIncomingCallRinging();
    }

    return () => {
      stopIncomingCallRinging();
    };
  }, [active]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        stopIncomingCallRinging();
      } else if (activeRef.current) {
        startIncomingCallRinging();
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);

  const stopImmediately = useCallback(() => {
    stopIncomingCallRinging();
  }, []);

  return { stopImmediately };
}

