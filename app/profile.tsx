import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Typography } from '@/constants/typography';
import { useAuth } from '@/providers/auth-provider';

function getInitial(nameOrEmail?: string | null) {
  const value = nameOrEmail?.trim();
  return value ? value[0]?.toUpperCase() ?? 'U' : 'U';
}

export default function ProfileScreen() {
  const { authReady, user, signOut } = useAuth();

  if (!authReady) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color="#0B2447" />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />

      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.backText}>Back</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{getInitial(user?.displayName || user?.email)}</Text>
        </View>
        <Text style={styles.name}>{user?.displayName || 'User'}</Text>
        <Text style={styles.email}>{user?.email || '-'}</Text>

        <Pressable
          style={styles.button}
          onPress={async () => {
            await signOut();
            router.replace('/login');
          }}>
          <Text style={styles.buttonText}>Sign Out</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F5F7FB',
  },
  screen: {
    flex: 1,
    backgroundColor: '#F5F7FB',
    paddingHorizontal: 20,
    paddingTop: 24,
  },
  header: {
    minHeight: 32,
    justifyContent: 'center',
  },
  backText: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#2563EB',
  },
  card: {
    marginTop: 20,
    borderRadius: 28,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
    shadowColor: '#9BB6D3',
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  avatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#BFDBFE',
  },
  avatarText: {
    fontSize: 30,
    fontFamily: Typography.roundedBold,
    color: '#1D4ED8',
  },
  name: {
    marginTop: 18,
    fontSize: 26,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  email: {
    marginTop: 8,
    fontSize: 15,
    fontFamily: Typography.rounded,
    color: '#6B7C93',
  },
  button: {
    marginTop: 28,
    width: '100%',
    borderRadius: 22,
    backgroundColor: '#0B2447',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
  },
  buttonText: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
});
