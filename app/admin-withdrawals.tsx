import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Redirect, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { getAdminWithdrawalRequests, type AdminWithdrawalRequestDetail } from '@/lib/admin';
import { useAuth } from '@/providers/auth-provider';

function formatDateTime(value: string | null) {
  if (!value) {
    return 'No timestamp';
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Bangkok',
  }).format(new Date(value));
}

function formatMoney(amount: number, currency: string) {
  return `${amount.toFixed(2)} ${currency}`;
}

function formatPayoutMethod(value: string) {
  return value === 'bank_account' ? 'Bank account' : 'PromptPay';
}

const statusOptions = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'paid', label: 'Paid' },
  { key: 'rejected', label: 'Rejected' },
] as const;

export default function AdminWithdrawalsScreen() {
  const { authReady, user, profile } = useAuth();
  const [requests, setRequests] = useState<AdminWithdrawalRequestDetail[]>([]);
  const [statusFilter, setStatusFilter] = useState<'pending' | 'approved' | 'paid' | 'rejected'>('pending');
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const loadRequests = useCallback(async () => {
    if (!user || profile?.role !== 'admin') {
      setRequests([]);
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const nextRequests = await getAdminWithdrawalRequests(statusFilter);
      setRequests(nextRequests);
      setErrorMessage('');
    } catch (error) {
      setRequests([]);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to load withdrawal queue.');
    } finally {
      setLoading(false);
    }
  }, [profile?.role, statusFilter, user]);

  useFocusEffect(
    useCallback(() => {
      void loadRequests();
    }, [loadRequests])
  );

  if (!authReady) {
    return (
      <View style={styles.loadingScreen}>
        <StatusBar style="dark" />
        <Text style={styles.loadingText}>Loading withdrawal queue...</Text>
      </View>
    );
  }

  if (!user) {
    return <Redirect href="/login" />;
  }

  if (profile?.role !== 'admin') {
    return <Redirect href="/profile" />;
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <ScrollView style={styles.content} contentContainerStyle={styles.contentContainer} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <AnimatedPressable style={({ pressed }) => [styles.headerButton, pressed && styles.buttonPressed]} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={20} color="#0A4D8C" />
          </AnimatedPressable>
          <View style={styles.headerBody}>
            <Text style={styles.headerEyebrow}>Admin Mode</Text>
            <Text style={styles.headerTitle}>Withdrawal Reviews</Text>
          </View>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.heroCard}>
          <Text style={styles.heroTitle}>Review withdrawal requests before payout.</Text>
          <Text style={styles.heroCopy}>Approve requests after checking seller details, then mark them paid once funds have been sent.</Text>
        </View>

        <View style={styles.filterRow}>
          {statusOptions.map((option) => {
            const active = statusFilter === option.key;
            return (
              <AnimatedPressable
                key={option.key}
                wrapperStyle={styles.filterWrap}
                style={({ pressed }) => [styles.filterButton, active && styles.filterButtonActive, pressed && styles.buttonPressed]}
                onPress={() => setStatusFilter(option.key)}>
                <Text style={[styles.filterText, active && styles.filterTextActive]}>{option.label}</Text>
              </AnimatedPressable>
            );
          })}
        </View>

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color="#0B2447" />
            <Text style={styles.loadingCardText}>Loading requests...</Text>
          </View>
        ) : null}

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

        {!loading && !requests.length ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No {statusFilter} withdrawals</Text>
            <Text style={styles.emptyCopy}>The live queue is empty for this status right now.</Text>
          </View>
        ) : null}

        <View style={styles.listSection}>
          {requests.map((entry) => (
            <AnimatedPressable
              key={entry.id}
              style={({ pressed }) => [styles.requestCard, pressed && styles.buttonPressed]}
              onPress={() =>
                router.push({
                  pathname: '/admin-withdrawal/[requestId]',
                  params: { requestId: entry.id },
                })
              }>
              <View style={styles.requestHead}>
                <View style={styles.requestAvatar}>
                  <Ionicons name="arrow-up-circle-outline" size={18} color="#059669" />
                </View>
                <View style={styles.requestBody}>
                  <Text style={styles.requestAmount}>{formatMoney(entry.amount, entry.currency)}</Text>
                  <Text style={styles.requestMeta}>{formatPayoutMethod(entry.payoutMethod)} to {entry.accountName}</Text>
                  <Text style={styles.requestMeta}>{formatDateTime(entry.createdAt)}</Text>
                </View>
                <View style={styles.requestSide}>
                  <Text style={[styles.requestStatus, entry.status === 'paid' && styles.statusPaid, entry.status === 'rejected' && styles.statusRejected]}>{entry.status}</Text>
                  <Ionicons name="chevron-forward" size={18} color="#6A83A0" />
                </View>
              </View>
            </AnimatedPressable>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  loadingScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F4F8FC' },
  loadingText: { fontSize: 15, fontFamily: Typography.rounded, color: '#5B7CA2' },
  screen: { flex: 1, backgroundColor: '#F4F8FC' },
  content: { flex: 1 },
  contentContainer: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 32, gap: 18 },
  header: { flexDirection: 'row', alignItems: 'center' },
  headerButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EAF5FF' },
  headerBody: { flex: 1, paddingHorizontal: 12 },
  headerEyebrow: { fontSize: 12, letterSpacing: 1.2, fontFamily: Typography.roundedBold, color: '#6A83A0', textTransform: 'uppercase' },
  headerTitle: { marginTop: 4, fontSize: 26, fontFamily: Typography.roundedBold, color: '#0B2447' },
  headerSpacer: { width: 44 },
  heroCard: { borderRadius: 28, padding: 22, backgroundColor: '#5AA9FF' },
  heroTitle: { fontSize: 28, lineHeight: 34, fontFamily: Typography.roundedBold, color: '#0B2447' },
  heroCopy: { marginTop: 10, fontSize: 14, lineHeight: 21, fontFamily: Typography.rounded, color: '#EEF7FF' },
  filterRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  filterWrap: { flexBasis: '48%' },
  filterButton: { borderRadius: 18, paddingVertical: 14, alignItems: 'center', backgroundColor: '#EAF5FF' },
  filterButtonActive: { backgroundColor: '#0B2447' },
  filterText: { fontSize: 13, fontFamily: Typography.roundedBold, color: '#0A4D8C' },
  filterTextActive: { color: '#FFFFFF' },
  loadingCard: { borderRadius: 24, padding: 18, alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#FFFFFF' },
  loadingCardText: { fontSize: 13, fontFamily: Typography.rounded, color: '#6F8CAB' },
  errorText: { fontSize: 13, lineHeight: 19, fontFamily: Typography.rounded, color: '#B42318' },
  emptyCard: { borderRadius: 24, padding: 18, backgroundColor: '#FFFFFF' },
  emptyTitle: { fontSize: 16, fontFamily: Typography.roundedBold, color: '#17385E' },
  emptyCopy: { marginTop: 6, fontSize: 13, lineHeight: 20, fontFamily: Typography.rounded, color: '#6F8CAB' },
  listSection: { gap: 12 },
  requestCard: { borderRadius: 24, backgroundColor: '#FFFFFF', padding: 16 },
  requestHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  requestAvatar: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#DCFCE7' },
  requestBody: { flex: 1 },
  requestAmount: { fontSize: 18, fontFamily: Typography.roundedBold, color: '#17385E' },
  requestMeta: { marginTop: 4, fontSize: 13, lineHeight: 19, fontFamily: Typography.rounded, color: '#6F8CAB' },
  requestSide: { alignItems: 'flex-end', gap: 8 },
  requestStatus: { fontSize: 12, fontFamily: Typography.roundedBold, color: '#D97706', textTransform: 'capitalize' },
  statusPaid: { color: '#059669' },
  statusRejected: { color: '#DC2626' },
  buttonPressed: { opacity: 0.92 },
});
