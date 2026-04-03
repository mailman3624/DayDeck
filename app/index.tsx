import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Typography } from '@/constants/typography';
import { useAuth } from '@/providers/auth-provider';

export default function SplashScreen() {
  const { authReady, user, profile } = useAuth();

  useEffect(() => {
    if (authReady && user) {
      router.replace(profile?.role === 'admin' ? '/(admin)' : '/(tabs)');
    }
  }, [authReady, profile?.role, user]);

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <View style={styles.topAccent} />
      <View style={styles.bottomAccent} />

      <View style={styles.card}>
        <View style={styles.cornerAccent} />
        <View style={styles.logoBadge}>
          <Ionicons name="layers" size={44} color="#0A4D8C" />
        </View>
        <Text style={styles.brand}>DayDeck</Text>
        <Text style={styles.subtitle}>FLASHCARD STUDIO</Text>
      </View>

      <Pressable style={styles.skipButton} onPress={() => router.replace('/welcome')}>
        <Text style={styles.skipText}>Get Started</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#EAF4FF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  topAccent: {
    position: 'absolute',
    top: -40,
    right: -30,
    width: 180,
    height: 180,
    borderRadius: 999,
    backgroundColor: '#67B5FF',
  },
  bottomAccent: {
    position: 'absolute',
    bottom: -70,
    left: -70,
    width: 220,
    height: 220,
    borderRadius: 999,
    backgroundColor: '#8BC8FF',
  },
  card: {
    width: '100%',
    maxWidth: 360,
    minHeight: 600,
    borderRadius: 34,
    backgroundColor: '#FCFEFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
    shadowColor: '#2D74BA',
    shadowOpacity: 0.16,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 16 },
    elevation: 10,
    overflow: 'hidden',
  },
  cornerAccent: {
    position: 'absolute',
    top: -52,
    right: -52,
    width: 170,
    height: 170,
    borderRadius: 999,
    backgroundColor: '#5AA9FF',
  },
  logoBadge: {
    width: 92,
    height: 92,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DDEFFF',
    marginBottom: 22,
  },
  brand: {
    fontSize: 42,
    fontWeight: '900',
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
    letterSpacing: 0.3,
  },
  subtitle: {
    marginTop: 10,
    fontSize: 14,
    fontWeight: '700',
    fontFamily: Typography.rounded,
    letterSpacing: 5,
    color: '#6A83A0',
  },
  skipButton: {
    position: 'absolute',
    bottom: 42,
    borderRadius: 18,
    backgroundColor: '#0B2447',
    paddingHorizontal: 22,
    paddingVertical: 14,
  },
  skipText: {
    fontSize: 15,
    fontWeight: '800',
    fontFamily: Typography.rounded,
    color: '#FFFFFF',
  },
});
