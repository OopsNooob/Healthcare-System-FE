import AsyncStorage from '@react-native-async-storage/async-storage';
import { setStorageProvider } from '@repo/shared-hooks';

setStorageProvider(AsyncStorage);

try {
  // Register background FCM handler before expo-router boots
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const messagingPkg = require('@react-native-firebase/messaging');
  if (
    typeof messagingPkg?.getMessaging === 'function' &&
    typeof messagingPkg?.setBackgroundMessageHandler === 'function'
  ) {
    messagingPkg.setBackgroundMessageHandler(
      messagingPkg.getMessaging(),
      async () => Promise.resolve(),
    );
  }
} catch {
  // Native Firebase messaging module may not exist in non-dev-client runtimes
}

import 'expo-router/entry';
