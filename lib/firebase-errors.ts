import { FirebaseError } from 'firebase/app';

const networkErrorMessage = 'Network connection failed. Check the emulator internet connection and try again.';

export function getNetworkErrorMessage(error: unknown) {
  if (error instanceof FirebaseError && error.code === 'auth/network-request-failed') {
    return networkErrorMessage;
  }

  if (error instanceof Error) {
    const normalizedMessage = error.message.trim().toUpperCase();

    if (
      normalizedMessage === 'NETWORK_ERROR' ||
      normalizedMessage.includes('NETWORK REQUEST FAILED') ||
      normalizedMessage.includes('NETWORK ERROR')
    ) {
      return networkErrorMessage;
    }
  }

  return '';
}

export function getFirebaseErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.'
) {
  const networkMessage = getNetworkErrorMessage(error);

  if (networkMessage) {
    return networkMessage;
  }

  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'firestore/permission-denied':
        return 'Firestore access was denied. Deploy rules that let the signed-in user access their own profile, wallet, and decks.';
      default:
        return error.message || fallback;
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  return fallback;
}
