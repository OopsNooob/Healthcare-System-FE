export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  try {
    // Load dynamically so dev clients built before installing expo-clipboard never crash.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expoClipboard = require('expo-clipboard') as {
      setStringAsync?: (value: string) => Promise<boolean>;
    };
    if (typeof expoClipboard?.setStringAsync === 'function') {
      await expoClipboard.setStringAsync(text);
      return true;
    }
  } catch {
    // Fall through to web / React Native fallback when ExpoClipboard native module is unavailable.
  }

  try {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.clipboard?.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to React Native built-in Clipboard fallback.
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('react-native') as {
      Clipboard?: { setString?: (value: string) => void };
    };
    if (typeof rn?.Clipboard?.setString === 'function') {
      rn.Clipboard.setString(text);
      return true;
    }
  } catch {
    // Ignore when no clipboard backend is available.
  }

  return false;
}

