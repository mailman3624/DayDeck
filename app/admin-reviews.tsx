import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Redirect, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { getAdminSellerApplications, type AdminSellerApplicationDetail } from '@/lib/admin';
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

function formatPayoutMethod(value: string) {
  return value === 'bank_account' ? 'Bank account' : 'PromptPay';
}

const statusOptions = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
] as const;

export default function AdminReviewsScreen() {
  const { authReady, user, profile } = useAuth();
  const [applications, setApplications] = useState<AdminSellerApplicationDetail[]>([]);
  const [statusFilter, setStatusFilter] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const loadApplications = useCallback(async () => {
    if (!user || profile?.role !== 'admin') {
      setApplications([]);
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const nextApplications = await getAdminSellerApplications(statusFilter);
      setApplications(nextApplications);
      setErrorMessage('');
    } catch (error) {
      setApplications([]);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to load seller review queue.');
    } finally {
      setLoading(false);
    }
  }, [profile?.role, statusFilter, user]);

  useFocusEffect(
    useCallback(() => {
      void loadApplications();
    }, [loadApplications])
  );

  const summary = useMemo(() => {
    const pendingCount = applications.filter((application) => application.status === 'pending').length;
    const approvedCount = applications.filter((application) => application.status === 'approved').length;
    const rejectedCount = applications.filter((application) => application.status === 'rejected').length;

    return [
      { label: 'Pending', value: pendingCount, icon: 'time-outline' as const, tint: '#FFF7E8', accent: '#D97706' },
      { label: 'Approved', value: approvedCount, icon: 'checkmark-circle-outline' as const, tint: '#ECFDF3', accent: '#059669' },
      { label: 'Rejected', value: rejectedCount, icon: 'close-circle-outline' as const, tint: '#FEF2F2', accent: '#DC2626' },
    ];
  }, [applications]);

  if (!authReady) {
    return (
      <View style={styles.loadingScreen}>
        <StatusBar style="dark" />
        <Text style={styles.loadingText}>Loading review queue...</Text>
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
          <AnimatedPressable
            style={({ pressed }) => [styles.headerButton, pressed && styles.buttonPressed]}
            onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={20} color="#0A4D8C" />
          </AnimatedPressable>
          <View style={styles.headerBody}>
            <Text style={styles.headerEyebrow}>Admin Mode</Text>
            <Text style={styles.headerTitle}>Seller Reviews</Text>
          </View>
          <AnimatedPressable
            style={({ pressed }) => [styles.headerButton, pressed && styles.buttonPressed]}
            onPress={() => void loadApplications()}>
            <Ionicons name="refresh" size={18} color="#0A4D8C" />
          </AnimatedPressable>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroBadge}>
            <Ionicons name="document-text-outline" size={14} color="#0A4D8C" />
            <Text style={styles.heroBadgeText}>Document Review Queue</Text>
          </View>
          <Text style={styles.heroTitle}>Open each seller application like a formal review case, not just a list item.</Text>
          <Text style={styles.heroCopy}>
            Inspect payout details, verify attachments, and record a clear approval decision while keeping the same admin console language used across moderation pages.
          </Text>
        </View>

        <View style={styles.summaryRow}>
          {summary.map((item) => (
            <View key={item.label} style={styles.summaryCard}>
              <View style={[styles.summaryIcon, { backgroundColor: item.tint }]}>
                <Ionicons name={item.icon} size={16} color={item.accent} />
              </View>
              <Text style={styles.summaryLabel}>{item.label}</Text>
              <Text style={[styles.summaryValue, { color: item.accent }]}>{item.value}</Text>
            </View>
          ))}
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Queue Filter</Text>
          <Text style={styles.sectionMeta}>{applications.length} results</Text>
        </View>

        <View style={styles.filterRow}>
          {statusOptions.map((option) => {
            const active = statusFilter === option.key;

            return (
              <AnimatedPressable
                key={option.key}
                wrapperStyle={styles.filterWrap}
                style={({ pressed }) => [
                  styles.filterButton,
                  active && styles.filterButtonActive,
                  pressed && styles.buttonPressed,
                ]}
                onPress={() => setStatusFilter(option.key)}>
                <Text style={[styles.filterText, active && styles.filterTextActive]}>{option.label}</Text>
              </AnimatedPressable>
            );
          })}
        </View>

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color="#0B2447" />
            <Text style={styles.loadingCardText}>Loading applications...</Text>
          </View>
        ) : null}

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

        {!loading && !applications.length ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No {statusFilter} applications</Text>
            <Text style={styles.emptyCopy}>The live queue is empty for this status right now.</Text>
          </View>
        ) : null}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Application Cases</Text>
          <Text style={styles.sectionMeta}>{statusFilter}</Text>
        </View>

        <View style={styles.listSection}>
          {applications.map((application) => (
            <AnimatedPressable
              key={application.id}
              style={({ pressed }) => [styles.applicationCard, pressed && styles.buttonPressed]}
              onPress={() =>
                router.push({
                  pathname: '/admin-review/[applicationId]',
                  params: { applicationId: application.id },
                })
              }>
              <View style={styles.applicationHead}>
                <View style={styles.applicationAvatar}>
                  <Ionicons name="document-text-outline" size={18} color="#0A4D8C" />
                </View>
                <View style={styles.applicationBody}>
                  <Text style={styles.applicationName}>{application.fullName || 'Unnamed applicant'}</Text>
                  <Text style={styles.applicationMeta}>{formatPayoutMethod(application.payoutMethod)}</Text>
                  <Text style={styles.applicationSubMeta}>Submitted {formatDateTime(application.submittedAt)}</Text>
                </View>
                <View style={styles.applicationSide}>
                  <Text
                    style={[
                      styles.applicationStatus,
                      application.status === 'approved' && styles.statusApproved,
                      application.status === 'rejected' && styles.statusRejected,
                    ]}>
                    {application.status}
                  </Text>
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
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F4F8FC',
  },
  loadingText: {
    fontSize: 15,
    fontFamily: Typography.rounded,
    color: '#5B7CA2',
  },
  screen: {
    flex: 1,
    backgroundColor: '#F4F8FC',
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: 24,
    paddingBottom: 32,
    gap: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF5FF',
  },
  headerBody: {
    flex: 1,
    paddingHorizontal: 4,
  },
  headerEyebrow: {
    fontSize: 12,
    letterSpacing: 1.2,
    fontFamily: Typography.roundedBold,
    color: '#6A83A0',
    textTransform: 'uppercase',
  },
  headerTitle: {
    marginTop: 4,
    fontSize: 26,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  heroCard: {
    borderRadius: 30,
    padding: 22,
    backgroundColor: '#5AA9FF',
    gap: 12,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#EAF5FF',
  },
  heroBadgeText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  heroTitle: {
    fontSize: 26,
    lineHeight: 32,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  heroCopy: {
    fontSize: 13,
    lineHeight: 20,
    fontFamily: Typography.rounded,
    color: '#EEF7FF',
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  summaryCard: {
    flex: 1,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    padding: 14,
    gap: 6,
  },
  summaryIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryLabel: {
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#6A83A0',
  },
  summaryValue: {
    fontSize: 20,
    fontFamily: Typography.roundedBold,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionTitle: {
    fontSize: 22,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  sectionMeta: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#6A83A0',
    textTransform: 'capitalize',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 10,
  },
  filterWrap: {
    flex: 1,
  },
  filterButton: {
    borderRadius: 18,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: '#EAF5FF',
  },
  filterButtonActive: {
    backgroundColor: '#0B2447',
  },
  filterText: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  loadingCard: {
    borderRadius: 24,
    padding: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
  },
  loadingCardText: {
    fontSize: 13,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  errorText: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#B42318',
  },
  emptyCard: {
    borderRadius: 24,
    padding: 18,
    backgroundColor: '#FFFFFF',
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  emptyCopy: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 20,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  listSection: {
    gap: 12,
  },
  applicationCard: {
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    padding: 16,
  },
  applicationHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  applicationAvatar: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EEF6FF',
  },
  applicationBody: {
    flex: 1,
  },
  applicationName: {
    fontSize: 18,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  applicationMeta: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  applicationSubMeta: {
    marginTop: 2,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  applicationSide: {
    alignItems: 'flex-end',
    gap: 8,
  },
  applicationStatus: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#D97706',
    textTransform: 'capitalize',
  },
  statusApproved: {
    color: '#059669',
  },
  statusRejected: {
    color: '#DC2626',
  },
  buttonPressed: {
    opacity: 0.92,
  },
});
