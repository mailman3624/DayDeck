import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Redirect, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { getAdminDashboard, getAdminMetrics, type AdminDashboardData, type AdminMetricsData } from '@/lib/admin';
import { useAuth } from '@/providers/auth-provider';

function formatSubmittedAt(value: string | null) {
  if (!value) {
    return 'No timestamp';
  }

  const submittedAt = new Date(value);
  const diffMinutes = Math.max(0, Math.round((Date.now() - submittedAt.getTime()) / 60000));

  if (diffMinutes < 60) {
    return `Updated ${diffMinutes || 1}m ago`;
  }

  if (diffMinutes < 1440) {
    return `Updated ${Math.round(diffMinutes / 60)}h ago`;
  }

  return submittedAt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
  });
}

export default function AdminScreen() {
  const { authReady, user, profile } = useAuth();
  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [metrics, setMetrics] = useState<AdminMetricsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const loadDashboard = useCallback(async () => {
    if (!user || profile?.role !== 'admin') {
      setDashboard(null);
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const [nextDashboard, nextMetrics] = await Promise.all([getAdminDashboard(), getAdminMetrics({ periodDays: 7, eventsLimit: 60 })]);
      setDashboard(nextDashboard);
      setMetrics(nextMetrics);
      setErrorMessage('');
    } catch (error) {
      setDashboard(null);
      setMetrics(null);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to load admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, [profile?.role, user]);

  useFocusEffect(
    useCallback(() => {
      void loadDashboard();
    }, [loadDashboard])
  );

  if (!authReady) {
    return (
      <View style={styles.loadingScreen}>
        <StatusBar style="dark" />
        <Text style={styles.loadingText}>Loading admin workspace...</Text>
      </View>
    );
  }

  if (!user) {
    return <Redirect href="/login" />;
  }

  if (profile?.role !== 'admin') {
    return <Redirect href="/profile" />;
  }

  const counts = dashboard?.counts ?? {
    pendingSellerReviews: 0,
    pendingSlipReviews: 0,
    pendingWithdrawalReviews: 0,
    flaggedUsers: 0,
    adminUsers: 0,
    openReviews: 0,
  };

  const overviewCards = [
    {
      id: 'seller',
      title: 'Seller Reviews',
      value: String(counts.pendingSellerReviews),
      copy: 'Pending applications waiting for identity and payout approval.',
      icon: 'shield-checkmark-outline' as const,
      tint: '#FFF7E8',
      accent: '#D97706',
      onPress: () => router.push('/(admin)/reviews'),
    },
    {
      id: 'withdrawals',
      title: 'Withdrawal Reviews',
      value: String(counts.pendingWithdrawalReviews),
      copy: 'Cash-out requests waiting for manual payout approval.',
      icon: 'cash-outline' as const,
      tint: '#ECFDF3',
      accent: '#059669',
      onPress: () => router.push('/admin-withdrawals'),
    },
    {
      id: 'slips',
      title: 'Slip Reviews',
      value: String(counts.pendingSlipReviews),
      copy: 'Payment slips that still need admin confirmation.',
      icon: 'receipt-outline' as const,
      tint: '#EEF6FF',
      accent: '#2563EB',
      onPress: () => router.push('/admin-slip-reviews'),
    },
  ];

  const adminTools = [
    {
      id: 'review',
      title: 'Review Seller Applications',
      copy: 'Open the live review queue, inspect uploaded documents, and approve or reject submissions.',
      icon: 'checkmark-done-outline' as const,
      tint: '#FFF7E8',
      accent: '#D97706',
      onPress: () => router.push('/(admin)/reviews'),
    },
    {
      id: 'withdrawals',
      title: 'Review Withdrawals',
      copy: 'Approve payout requests and mark them paid after manual transfer.',
      icon: 'cash-outline' as const,
      tint: '#DCFCE7',
      accent: '#059669',
      onPress: () => router.push('/admin-withdrawals'),
    },
    {
      id: 'users_manage',
      title: 'Manage Users',
      copy: 'Search accounts, review seller status, and soft-remove abusive users when needed.',
      icon: 'people-outline' as const,
      tint: '#FEF2F2',
      accent: '#DC2626',
      onPress: () => router.push('/(admin)/users'),
    },
    {
      id: 'decks_manage',
      title: 'Manage Decks',
      copy: 'Moderate marketplace visibility, sale status, or soft-remove decks that violate policy.',
      icon: 'albums-outline' as const,
      tint: '#EEF6FF',
      accent: '#2563EB',
      onPress: () => router.push('/(admin)/decks'),
    },
    {
      id: 'metrics',
      title: 'Open Metrics Report',
      copy: 'Inspect analytics events, business totals, and export a CSV snapshot.',
      icon: 'pulse-outline' as const,
      tint: '#EEF6FF',
      accent: '#2563EB',
      onPress: () => router.push('/(admin)/metrics'),
    },
    {
      id: 'profile',
      title: 'Admin Profile',
      copy: 'Open the same account profile screen used in the main app shell.',
      icon: 'person-outline' as const,
      tint: '#ECFDF3',
      accent: '#059669',
      onPress: () => router.push('/admin-profile'),
    },
  ];

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View>
            <Text style={styles.headerEyebrow}>Admin Mode</Text>
            <Text style={styles.headerTitle}>Dashboard</Text>
          </View>
          <AnimatedPressable
            style={({ pressed }) => [styles.headerButton, pressed && styles.buttonPressed]}
            onPress={() => router.push('/admin-profile')}>
            <Ionicons name="person-outline" size={20} color="#0A4D8C" />
          </AnimatedPressable>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroBadge}>
            <Ionicons name="sparkles-outline" size={14} color="#0A4D8C" />
            <Text style={styles.heroBadgeText}>Moderator Workspace</Text>
          </View>
          <Text style={styles.heroTitle}>Use the same clean app shell, but with admin decisions on top.</Text>
          <Text style={styles.heroCopy}>
            Review access requests, verify payment proof, and manage flagged accounts without switching to a completely different visual system.
          </Text>
          <View style={styles.heroStats}>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatValue}>{counts.openReviews}</Text>
              <Text style={styles.heroStatLabel}>Open reviews</Text>
            </View>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatValue}>{counts.flaggedUsers}</Text>
              <Text style={styles.heroStatLabel}>Flagged users</Text>
            </View>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatValue}>{counts.adminUsers}</Text>
              <Text style={styles.heroStatLabel}>Admins</Text>
            </View>
          </View>
        </View>

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color="#0B2447" />
            <Text style={styles.loadingCardText}>Loading live admin data...</Text>
          </View>
        ) : null}

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Business Pulse</Text>
            <Text style={styles.sectionLinkText}>Last {metrics?.periodDays ?? 7} days</Text>
          </View>
          <View style={styles.metricsGrid}>
            <View style={styles.metricCard}>
              <Text style={styles.metricValue}>{metrics?.totals.purchases ?? 0}</Text>
              <Text style={styles.metricLabel}>Purchases</Text>
              <Text style={styles.metricMeta}>{metrics?.revenue.purchaseCoins ?? 0} coins GMV</Text>
            </View>
            <View style={styles.metricCard}>
              <Text style={styles.metricValue}>{metrics?.totals.topUps ?? 0}</Text>
              <Text style={styles.metricLabel}>Top ups</Text>
              <Text style={styles.metricMeta}>{metrics?.revenue.topUpCoins ?? 0} coins added</Text>
            </View>
            <View style={styles.metricCard}>
              <Text style={styles.metricValue}>{metrics?.totals.registrations ?? 0}</Text>
              <Text style={styles.metricLabel}>Registrations</Text>
              <Text style={styles.metricMeta}>{metrics?.totals.signIns ?? 0} sign-ins</Text>
            </View>
            <View style={styles.metricCard}>
              <Text style={styles.metricValue}>{metrics?.totals.deckListings ?? 0}</Text>
              <Text style={styles.metricLabel}>Listings</Text>
              <Text style={styles.metricMeta}>{metrics?.totals.deckDrafts ?? 0} drafts created</Text>
            </View>
          </View>
          <AnimatedPressable style={({ pressed }) => [styles.sectionLinkButton, pressed && styles.buttonPressed]} onPress={() => router.push('/(admin)/metrics')}><Text style={styles.sectionLinkText}>Open report</Text></AnimatedPressable>
          <View style={styles.reviewCard}>
            <Text style={styles.metricSectionTitle}>Top events</Text>
            {metrics?.topEvents?.length ? (
              metrics.topEvents.map((event, index) => (
                <View key={event.eventName} style={[styles.applicationRow, index < metrics.topEvents.length - 1 && styles.applicationDivider]}>
                  <View style={styles.applicationBody}>
                    <Text style={styles.applicationName}>{event.eventName}</Text>
                    <Text style={styles.applicationMeta}>Tracked activity frequency in the current analytics window.</Text>
                  </View>
                  <View style={styles.metricPill}>
                    <Text style={styles.metricPillText}>{event.count}</Text>
                  </View>
                </View>
              ))
            ) : (
              <Text style={styles.reviewCopy}>No analytics events in the selected window yet.</Text>
            )}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Priority Queues</Text>
          {overviewCards.map((card) => (
            <AnimatedPressable
              key={card.id}
              style={({ pressed }) => [
                styles.queueCard,
                { backgroundColor: card.tint },
                pressed && styles.buttonPressed,
              ]}
              onPress={card.onPress}>
              <View style={styles.queueTopRow}>
                <View style={styles.queueIcon}>
                  <Ionicons name={card.icon} size={18} color={card.accent} />
                </View>
                <Text style={[styles.queueValue, { color: card.accent }]}>{card.value}</Text>
              </View>
              <Text style={styles.queueTitle}>{card.title}</Text>
              <View style={styles.queueFooter}>
                <Text style={styles.queueCopy}>{card.copy}</Text>
                <Ionicons name="arrow-forward" size={18} color={card.accent} />
              </View>
            </AnimatedPressable>
          ))}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Pending Seller Applications</Text>
            <AnimatedPressable
              style={({ pressed }) => [styles.sectionLinkButton, pressed && styles.buttonPressed]}
              onPress={() => router.push('/(admin)/reviews')}>
              <Text style={styles.sectionLinkText}>Open queue</Text>
            </AnimatedPressable>
          </View>
          <View style={styles.reviewCard}>
            {dashboard?.latestSellerApplications?.length ? (
              dashboard.latestSellerApplications.map((application, index) => (
                <AnimatedPressable
                  key={application.id}
                  style={({ pressed }) => [
                    styles.applicationRow,
                    index < dashboard.latestSellerApplications.length - 1 && styles.applicationDivider,
                    pressed && styles.buttonPressed,
                  ]}
                  onPress={() =>
                    router.push({
                      pathname: '/admin-review/[applicationId]',
                      params: { applicationId: application.id },
                    })
                  }>
                  <View style={styles.applicationBody}>
                    <Text style={styles.applicationName}>{application.fullName || 'Unnamed applicant'}</Text>
                    <Text style={styles.applicationMeta}>
                      {application.payoutMethod === 'bank_account' ? 'Bank account' : 'PromptPay'} - {formatSubmittedAt(application.submittedAt)}
                    </Text>
                  </View>
                  <View style={styles.applicationSide}>
                    <Ionicons name="arrow-forward" size={16} color="#6A83A0" />
                  </View>
                </AnimatedPressable>
              ))
            ) : (
              <Text style={styles.reviewCopy}>No pending seller applications right now.</Text>
            )}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Admin Tools</Text>
          {adminTools.map((tool) => (
            <AnimatedPressable
              key={tool.id}
              style={({ pressed }) => [styles.toolCard, pressed && styles.buttonPressed]}
              onPress={tool.onPress}>
              <View style={[styles.toolIcon, { backgroundColor: tool.tint }]}>
                <Ionicons name={tool.icon} size={18} color={tool.accent} />
              </View>
              <View style={styles.toolBody}>
                <Text style={styles.toolTitle}>{tool.title}</Text>
                <Text style={styles.toolCopy}>{tool.copy}</Text>
              </View>
              <Ionicons name="arrow-forward" size={18} color="#5B7CA2" />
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
    gap: 22,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF5FF',
  },
  heroCard: {
    borderRadius: 30,
    padding: 22,
    backgroundColor: '#5AA9FF',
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
    marginTop: 18,
    fontSize: 30,
    lineHeight: 36,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  heroCopy: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 21,
    fontFamily: Typography.rounded,
    color: '#EEF7FF',
  },
  heroStats: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 22,
  },
  heroStatCard: {
    flex: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 16,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  heroStatValue: {
    fontSize: 18,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  heroStatLabel: {
    marginTop: 4,
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#EAF5FF',
  },
  loadingCard: {
    borderRadius: 24,
    padding: 18,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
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
  section: {
    gap: 14,
  },
  sectionHeaderRow: {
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
  sectionLinkButton: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#EAF5FF',
  },
  sectionLinkText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  metricCard: {
    width: '48%',
    borderRadius: 22,
    padding: 16,
    backgroundColor: '#FFFFFF',
    gap: 6,
  },
  metricValue: {
    fontSize: 24,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  metricLabel: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  metricMeta: {
    fontSize: 12,
    lineHeight: 18,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  metricSectionTitle: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
    marginBottom: 6,
  },
  metricPill: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#EAF5FF',
  },
  metricPillText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  queueCard: {
    borderRadius: 24,
    padding: 18,
  },
  queueTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  queueIcon: {
    width: 42,
    height: 42,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  queueValue: {
    fontSize: 24,
    fontFamily: Typography.roundedBold,
  },
  queueTitle: {
    marginTop: 14,
    fontSize: 17,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  queueFooter: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  queueCopy: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#4D7FB8',
  },
  reviewCard: {
    borderRadius: 24,
    padding: 18,
    backgroundColor: '#FFFFFF',
  },
  reviewCopy: {
    fontSize: 13,
    lineHeight: 20,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  applicationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    gap: 12,
  },
  applicationDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#E6EEF8',
  },
  applicationBody: {
    flex: 1,
  },
  applicationName: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  applicationMeta: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  applicationSide: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  toolCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 24,
    padding: 16,
    backgroundColor: '#FFFFFF',
  },
  toolIcon: {
    width: 50,
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolBody: {
    flex: 1,
    gap: 4,
  },
  toolTitle: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  toolCopy: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  buttonPressed: {
    opacity: 0.9,
  },
});
