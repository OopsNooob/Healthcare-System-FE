import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

export interface IncomingCallRingerState {
  dndActive: boolean;
  ringerMode: number;
  ringVolume: number;
  isRinging: boolean;
}

interface IncomingCallRingerNativeModule {
  startRinging: () => string;
  stopRinging: () => void;
  getRingerState: () => IncomingCallRingerState;
}

const nativeRinger =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<IncomingCallRingerNativeModule>('IncomingCallRinger')
    : null;

export function startIncomingCallRinging(): string {
  if (!nativeRinger) return 'unavailable';
  try {
    return nativeRinger.startRinging();
  } catch {
    return 'unavailable';
  }
}

export function stopIncomingCallRinging(): void {
  if (!nativeRinger) return;
  try {
    nativeRinger.stopRinging();
  } catch {
    // Ignore cleanup errors on unavailable native builds
  }
}

export function getIncomingCallRingerState(): IncomingCallRingerState | null {
  if (!nativeRinger) return null;
  try {
    return nativeRinger.getRingerState();
  } catch {
    return null;
  }
}

