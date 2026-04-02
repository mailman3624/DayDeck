import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { getAdminAuditLogs, type AdminAuditLogEntry } from '@/lib/admin';
import { getFirebaseErrorMessage } from '@/lib/firebase-errors';

function formatWhen(value: string | null) {
  if (!value) return 'No timestamp';
  return new Date(value).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function accentForAction(action: string) {
  if (action.includes('soft_deleted')) return '#B91C1C';
  if (action.includes('moderated') || action.includes('reviewed')) return '#2563EB';
  if (action.includes('updated')) return '#D97706';
  return '#5B6472';
}

export default function AdminOpsScreen() {
  const [logs, setLogs] = useState<AdminAuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const nextLogs = await getAdminAuditLogs(60);
      setLogs(nextLogs);
      setErrorMessage('');
    } catch (error) {
      setLogs([]);
      setErrorMessage(getFirebaseErrorMessage(error, 'Unable to load admin audit logs.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadLogs();
    }, [loadLogs])
  );

  const summary = useMemo(() => {
    const softDeleteCount = logs.filter((log) => log.action.includes('soft_deleted')).length;
    const reviewCount = logs.filter((log) => log.action.includes('reviewed')).length;
    const updateCount = logs.filter((log) => log.action.includes('updated') || log.action.includes('moderated')).length;

    return [
      { label: 'Soft deletes', value: softDeleteCount, icon: 'trash-outline' as const, tint: '#FEF2F2', accent: '#B91C1C' },
      { label: 'Reviews', value: reviewCount, icon: 'checkmark-done-outline' as const, tint: '#EEF6FF', accent: '#2563EB' },
      { label: 'Updates', value: updateCount, icon: 'create-outline' as const, tint: '#FFF7E8', accent: '#D97706' },
    ];
  }, [logs]);

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View>
            <Text style={styles.headerEyebrow}>Admin Mode</Text>
            <Text style={styles.headerTitle}>Operations</Text>
          </View>
          <AnimatedPressable
            style={({ pressed }) => [styles.headerButton, pressed && styles.buttonPressed]}
            onPress={() => void loadLogs()}>
            <Ionicons name="refresh" size={18} color="#0A4D8C" />
          </AnimatedPressable>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroBadge}>
            <Ionicons name="construct-outline" size={14} color="#0A4D8C" />
            <Text style={styles.heroBadgeText}>Audit Trail</Text>
          </View>
          <Text style={styles.heroTitle}>Keep the admin console accountable with one live action stream.</Text>
          <Text style={styles.heroCopy}>Every review, moderation change, and soft delete should be readable fast enough for ops follow-up.</Text>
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

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color="#0B2447" />
            <Text style={styles.loadingText}>Loading audit log...</Text>
          </View>
        ) : null}

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent Actions</Text>
          <Text style={styles.sectionMeta}>{logs.length} entries</Text>
        </View>

        {!loading && !logs.length ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No audit entries yet</Text>
            <Text style={styles.emptyCopy}>Admin actions will appear here after reviews, status changes, or soft deletes.</Text>
          </View>
        ) : null}

        {logs.map((log) => {
          const accent = accentForAction(log.action);
          return (
            <View key={log.id} style={styles.card}>
              <View style={styles.cardTopRow}>
                <View style={[styles.dot, { backgroundColor: accent }]} />
                <Text style={styles.cardTitle}>{log.action}</Text>
                <Text style={[styles.cardTime, { color: accent }]}>{formatWhen(log.createdAt)}</Text>
              </View>
              <Text style={styles.cardMeta}>Actor: {log.actorDisplayName || log.actorEmail || log.actorUid || 'Unknown admin'}</Text>
              <Text style={styles.cardMeta}>Target: {log.targetType || '-'} / {log.targetId || '-'}</Text>
              {log.targetUserId ? <Text style={styles.cardMeta}>User: {log.targetUserId}</Text> : null}
              {log.reason ? <Text style={styles.cardReason}>Reason: {log.reason}</Text> : null}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F4F8FC',
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 24,
    paddingBottom: 32,
    gap: 18,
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
  loadingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    padding: 18,
  },
  loadingText: {
    fontSize: 13,
    fontFamily: Typography.rounded,
    color: '#375175',
  },
  errorText: {
    fontSize: 13,
    fontFamily: Typography.rounded,
    color: '#B91C1C',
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
  },
  emptyCard: {
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    padding: 18,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  emptyCopy: {
    fontSize: 12,
    lineHeight: 18,
    fontFamily: Typography.rounded,
    color: '#6A83A0',
  },
  card: {
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    padding: 16,
    gap: 6,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 999,
  },
  cardTitle: {
    flex: 1,
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  cardTime: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
  },
  cardMeta: {
    fontSize: 12,
    lineHeight: 18,
    fontFamily: Typography.rounded,
    color: '#6A83A0',
  },
  cardReason: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: Typography.rounded,
    color: '#7F1D1D',
  },
  buttonPressed: {
    opacity: 0.85,
  },
});
