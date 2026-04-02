import type { ExpoConfig } from 'expo/config';

const staticConfig = require('./app.json') as { expo?: ExpoConfig };
const baseConfig = (staticConfig.expo ?? {}) as Partial<ExpoConfig>;

const facebookAppId = process.env.EXPO_PUBLIC_FACEBOOK_APP_ID;
const facebookClientToken = process.env.EXPO_PUBLIC_FACEBOOK_CLIENT_TOKEN;
const facebookDisplayName = process.env.EXPO_PUBLIC_FACEBOOK_DISPLAY_NAME || 'DayDeck';
const facebookPlugin: [string, Record<string, string>] | null =
  facebookAppId && facebookClientToken
    ? [
        'react-native-fbsdk-next',
        {
          appID: facebookAppId,
          clientToken: facebookClientToken,
          displayName: facebookDisplayName,
          scheme: `fb${facebookAppId}`,
        },
      ]
    : null;

const config: ExpoConfig = {
  name: baseConfig.name ?? 'DayDeck',
  slug: baseConfig.slug ?? 'DayDeck',
  ...baseConfig,
  plugins: [
    ...(baseConfig.plugins ?? []),
    '@react-native-community/datetimepicker',
    [
      'expo-build-properties',
      {
        android: {
          compileSdkVersion: 35,
          targetSdkVersion: 35,
          buildToolsVersion: '35.0.0',
        },
      },
    ],
    [
      'expo-splash-screen',
      {
        image: './assets/images/splash-icon.png',
        imageWidth: 200,
        resizeMode: 'contain',
        backgroundColor: '#ffffff',
        dark: {
          backgroundColor: '#000000',
        },
      },
    ],
    'expo-web-browser',
    ...(facebookPlugin ? [facebookPlugin] : []),
  ],
  experiments: {
    ...(baseConfig.experiments ?? {}),
    typedRoutes: true,
    reactCompiler: true,
  },
};

export default config;
