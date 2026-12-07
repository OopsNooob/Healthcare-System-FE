import type { ConfigContext, ExpoConfig } from 'expo/config';

const REQUIRED_ANDROID_PERMISSIONS = [
  'android.permission.CAMERA',
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.WAKE_LOCK',
  'android.permission.VIBRATE',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.ACCESS_FINE_LOCATION',
];

const FIREBASE_PLUGINS = [
  '@react-native-firebase/app',
  '@react-native-firebase/messaging',
];

function getPluginName(plugin: NonNullable<ExpoConfig['plugins']>[number]): string {
  return Array.isArray(plugin) ? plugin[0] : plugin;
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const basePlugins = config.plugins ?? [];
  const existingPluginNames = new Set(basePlugins.map(getPluginName));
  const mergedPlugins = [
    ...basePlugins,
    ...FIREBASE_PLUGINS.filter((plugin) => !existingPluginNames.has(plugin)),
  ];

  const mergedPermissions = Array.from(
    new Set([
      ...(config.android?.permissions ?? []),
      ...REQUIRED_ANDROID_PERMISSIONS,
    ]),
  );

  return {
    ...config,
    name: config.name ?? 'Healthcare',
    slug: config.slug ?? 'healthcare',
    android: {
      ...config.android,
      googleServicesFile:
        process.env.GOOGLE_SERVICES_JSON ??
        config.android?.googleServicesFile ??
        './android/app/google-services.json',
      permissions: mergedPermissions,
    },
    plugins: mergedPlugins,
  };
};

