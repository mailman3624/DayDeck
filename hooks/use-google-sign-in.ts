import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';
import { useEffect, useState } from 'react';

import { googleWebClientId, signInWithGoogleIdToken } from '@/lib/firebase';

let isGoogleConfigured = false;

function getGoogleErrorMessage(error: unknown) {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    switch (error.code) {
      case statusCodes.SIGN_IN_CANCELLED:
        return '';
      case statusCodes.IN_PROGRESS:
        return 'Google sign-in is already in progress.';
      case statusCodes.PLAY_SERVICES_NOT_AVAILABLE:
        return 'Google Play Services is unavailable on this device.';
      default:
        break;
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Unable to sign in with Google.';
}

export function useGoogleSignIn() {
  const [errorMessage, setErrorMessage] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isGoogleConfigured) {
      return;
    }

    GoogleSignin.configure({
      webClientId: googleWebClientId,
    });

    isGoogleConfigured = true;
  }, []);

  return {
    googleReady: Boolean(googleWebClientId),
    googleLoading: loading,
    googleError: errorMessage,
    signInWithGoogle: async () => {
      setErrorMessage('');
      setLoading(true);

      try {
        await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
        const response = await GoogleSignin.signIn();

        if (response.type !== 'success') {
          setLoading(false);
          return;
        }

        if (!response.data.idToken) {
          throw new Error('Google did not return an ID token.');
        }

        await signInWithGoogleIdToken(response.data.idToken);
      } catch (error) {
        const nextMessage = getGoogleErrorMessage(error);
        if (nextMessage) {
          setErrorMessage(nextMessage);
        }
      } finally {
        setLoading(false);
      }
    },
  };
}
