import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { getTopUpSession } from '@/lib/wallet';

export default function MobileBankingScreen() {
  const params = useLocalSearchParams<{ sessionId?: string }>();
  const sessionId = typeof params.sessionId === 'string' ? params.sessionId : '';
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [session, setSession] = useState<Awaited<ReturnType<typeof getTopUpSession>>>(null);

  const loadSession = useCallback(async () => {
    if (!sessionId) {
      setErrorMessage('Missing session id.');
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const nextSession = await getTopUpSession(sessionId);
      setSession(nextSession);
      setErrorMessage(nextSession ? '' : 'Mobile banking session was not found.');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to load banking session.');
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useFocusEffect(
    useCallback(() => {
      void loadSession();
    }, [loadSession])
  );

  if (loading) {
    return (
      <View style={styles.loadingScreen}>
        <StatusBar style="dark" />
        <ActivityIndicator size="large" color="#0B2447" />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <AnimatedPressable
            style={({ pressed }) => [styles.backButton, pressed && styles.buttonPressed]}
            onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={22} color="#374151" />
          </AnimatedPressable>
          <Text style={styles.headerTitle}>Mobile Banking</Text>
          <View style={styles.headerSpacer} />
        </View>

        {!session ? (
          <View style={styles.messageCard}>
            <Text style={styles.messageTitle}>Unable to start payment</Text>
            <Text style={styles.messageCopy}>{errorMessage || 'Mobile banking session is missing.'}</Text>
          </View>
        ) : (
          <>
            <View style={styles.heroCard}>
              <Text style={styles.heroTitle}>Continue in your banking app</Text>
              <Text style={styles.heroCopy}>
                This session is ready for mobile banking. Use the generated redirect when the payment provider is connected.
              </Text>
            </View>

            <View style={styles.detailCard}>
              <Text style={styles.detailLabel}>Amount</Text>
              <Text style={styles.detailValue}>{session.amount.toFixed(2)} THB</Text>
              <Text style={styles.detailLabel}>Redirect URL</Text>
              <Text style={styles.redirectValue}>{session.redirectUrl || 'banking://daydeck/pending'}</Text>
            </View>

            <AnimatedPressable
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.buttonPressed]}
              onPress={() => void loadSession()}>
              <Text style={styles.secondaryButtonText}>Refresh Session</Text>
            </AnimatedPressable>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3F4F6',
  },
  screen: {
    flex: 1,
    backgroundColor: '#F3F4F6',
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 32,
    gap: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  headerTitle: {
    flex: 1,
    fontSize: 20,
    textAlign: 'center',
    fontFamily: Typography.roundedBold,
    color: '#111827',
  },
  headerSpacer: {
    width: 40,
    height: 40,
  },
  heroCard: {
    borderRadius: 28,
    padding: 22,
    backgroundColor: '#1D9BF0',
  },
  heroTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  heroCopy: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 22,
    fontFamily: Typography.rounded,
    color: '#EAF6FF',
  },
  detailCard: {
    borderRadius: 24,
    padding: 18,
    gap: 8,
    backgroundColor: '#FFFFFF',
  },
  detailLabel: {
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    fontFamily: Typography.roundedBold,
    color: '#6B7280',
  },
  detailValue: {
    fontSize: 26,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  redirectValue: {
    fontSize: 13,
    lineHeight: 20,
    fontFamily: Typography.rounded,
    color: '#5B708B',
  },
  secondaryButton: {
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    backgroundColor: '#0B2447',
  },
  secondaryButtonText: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  messageCard: {
    borderRadius: 24,
    padding: 18,
    backgroundColor: '#FFFFFF',
  },
  messageTitle: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  messageCopy: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  buttonPressed: {
    opacity: 0.9,
  },
});
