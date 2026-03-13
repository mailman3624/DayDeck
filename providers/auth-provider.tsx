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
import { doc, getDoc, setDoc } from 'firebase/firestore';

import { auth, db, isFirebaseConfigured } from '@/lib/firebase';
import { resetGoogleSignInSession } from '@/hooks/use-google-sign-in';
import { AppUserProfile, buildDefaultUserProfile } from '@/lib/user-profile';

type RegisterParams = {
  email: string;
  password: string;
  fullName?: string;
};

type AuthContextValue = {
  user: User | null;
  profile: AppUserProfile | null;
  authReady: boolean;
  isConfigured: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  register: (params: RegisterParams) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AppUserProfile | null>(null);
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);

  useEffect(() => {
    if (!auth || !isFirebaseConfigured) {
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);

      if (!nextUser || !db) {
        setProfile(null);
        setAuthReady(true);
        return;
      }

      const profileRef = doc(db, 'users', nextUser.uid);
      const profileSnapshot = await getDoc(profileRef);

      if (profileSnapshot.exists()) {
        setProfile(profileSnapshot.data() as AppUserProfile);
        setAuthReady(true);
        return;
      }

      const fallbackProfile = buildDefaultUserProfile({
        uid: nextUser.uid,
        email: nextUser.email,
        displayName: nextUser.displayName,
      });

      await setDoc(profileRef, fallbackProfile);
      setProfile(fallbackProfile);
      setAuthReady(true);
    });

    return unsubscribe;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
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

        if (db) {
          const nextProfile = buildDefaultUserProfile({
            uid: credential.user.uid,
            email: credential.user.email,
            displayName: fullName?.trim() || credential.user.displayName,
          });

          await setDoc(doc(db, 'users', credential.user.uid), nextProfile);
          setProfile(nextProfile);
        }
      },
      signOut: async () => {
        if (!auth) {
          throw new Error('Firebase is not configured yet.');
        }

        await firebaseSignOut(auth);
        await resetGoogleSignInSession();
        setProfile(null);
      },
    }),
    [authReady, profile, user]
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
