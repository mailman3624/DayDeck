import {
  createContext,
  PropsWithChildren,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
  User,
} from 'firebase/auth';

import { auth, isFirebaseConfigured } from '@/lib/firebase';

type RegisterParams = {
  email: string;
  password: string;
  fullName?: string;
};

type AuthContextValue = {
  user: User | null;
  authReady: boolean;
  isConfigured: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  register: (params: RegisterParams) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);

  useEffect(() => {
    if (!auth || !isFirebaseConfigured) {
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });

    return unsubscribe;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      authReady,
      isConfigured: isFirebaseConfigured,
      signIn: async (email, password) => {
        if (!auth) {
          throw new Error('Firebase is not configured yet.');
        }

        await signInWithEmailAndPassword(auth, email.trim(), password);
      },
      register: async ({ email, password, fullName }) => {
        if (!auth) {
          throw new Error('Firebase is not configured yet.');
        }

        const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);

        if (fullName?.trim()) {
          await updateProfile(credential.user, {
            displayName: fullName.trim(),
          });
        }
      },
      signOut: async () => {
        if (!auth) {
          throw new Error('Firebase is not configured yet.');
        }

        await firebaseSignOut(auth);
      },
    }),
    [authReady, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);

  if (!value) {
    throw new Error('useAuth must be used inside AuthProvider');
  }

  return value;
}
