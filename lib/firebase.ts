import { getApp, getApps, initializeApp } from 'firebase/app';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  FacebookAuthProvider,
  getAuth,
  GoogleAuthProvider,
  initializeAuth,
  signInWithCredential,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'AIzaSyDDp0phA_OkOdo1I7h8gMphIO2MwWm0Lg8',
  authDomain:
    process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'daydeck-c2ab0.firebaseapp.com',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'daydeck-c2ab0',
  storageBucket:
    process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || 'daydeck-c2ab0.firebasestorage.app',
  messagingSenderId:
    process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '480557283034',
  appId:
    process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '1:480557283034:web:325125f785bb87c9cf57e3',
};

const hasConfig = Object.values(firebaseConfig).every(Boolean);

const app = hasConfig
  ? getApps().length > 0
    ? getApp()
    : initializeApp(firebaseConfig)
  : null;

function getPersistenceFactory() {
  try {
    const authModule = require('firebase/auth') as {
      getReactNativePersistence?: (storage: typeof AsyncStorage) => unknown;
    };

    return authModule.getReactNativePersistence?.(AsyncStorage);
  } catch {
    return undefined;
  }
}

const auth = app
  ? (() => {
      try {
        const persistence = getPersistenceFactory();
        const authDependencies = persistence ? ({ persistence } as any) : undefined;

        return authDependencies ? initializeAuth(app, authDependencies) : initializeAuth(app);
      } catch {
        return getAuth(app);
      }
    })()
  : null;

const db = app ? getFirestore(app) : null;

export { auth, db, hasConfig as isFirebaseConfigured };
export const googleWebClientId =
  process.env.EXPO_PUBLIC_FIREBASE_WEB_CLIENT_ID ||
  '480557283034-o87csp4v7nleseajtravnfg27altsf3k.apps.googleusercontent.com';
export const googleAndroidClientId = process.env.EXPO_PUBLIC_FIREBASE_ANDROID_CLIENT_ID || '';
export const facebookAppId = process.env.EXPO_PUBLIC_FACEBOOK_APP_ID || '';
export const facebookClientToken = process.env.EXPO_PUBLIC_FACEBOOK_CLIENT_TOKEN || '';
export const facebookDisplayName = process.env.EXPO_PUBLIC_FACEBOOK_DISPLAY_NAME || 'DayDeck';

export async function signInWithGoogleIdToken(idToken: string) {
  if (!auth) {
    throw new Error('Firebase is not configured yet.');
  }

  const credential = GoogleAuthProvider.credential(idToken);
  return signInWithCredential(auth, credential);
}

export async function signInWithFacebookAccessToken(accessToken: string) {
  if (!auth) {
    throw new Error('Firebase is not configured yet.');
  }

  const credential = FacebookAuthProvider.credential(accessToken);
  return signInWithCredential(auth, credential);
}
