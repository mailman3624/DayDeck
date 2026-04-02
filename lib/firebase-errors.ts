import { FirebaseError } from 'firebase/app';

export function getFirebaseErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.'
) {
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
