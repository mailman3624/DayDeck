import { Redirect } from 'expo-router';

import { useAuth } from '@/providers/auth-provider';

export default function LegacyHomeRedirect() {
  const { profile } = useAuth();

  return <Redirect href={profile?.role === 'admin' ? '/(admin)' : '/(tabs)'} />;
}
