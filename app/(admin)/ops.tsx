import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { getAdminAuditLogs, restoreAdminDeck, restoreAdminUser, type AdminAuditLogEntry } from '@/lib/admin';
import { getFirebaseErrorMessage } from '@/lib/firebase-errors';

const MIN_REASON_LENGTH = 12;

type LogFilter = 'all' | 'recovery' | 'reviews' | 'updates';

type RecoveryCandidate = {
  key: string;
  targetType: 'user' | 'deck';
  targetId: string;
  actor: string;
  reason: string;
  createdAt: string | null;
};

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
  if (action.includes('restored')) return '#0B2447';
  if (action.includes('moderated') || action.includes('reviewed')) return '#2563EB';
  if (action.includes('updated')) return '#D97706';
  return '#5B6472';
}

function buildRecoveryQueue(logs: AdminAuditLogEntry[]) {
  const latestState = new Map<string, AdminAuditLogEntry>();

  logs.forEach((log) => {
    if (!['user', 'deck'].includes(log.targetType)) {
      return;
    }

    const key = `${log.targetType}:${log.targetId}`;
    if (!latestState.has(key)) {
      latestState.set(key, log);
    }
  });

  return [...latestState.entries()]
    .filter(([, log]) => log.action.includes('soft_deleted'))
    .map(([key, log]) => ({
      key,
      targetType: log.targetType as 'user' | 'deck',
      targetId: log.targetId,
      actor: log.actorDisplayName || log.actorEmail || log.actorUid || 'Unknown admin',
      reason: log.reason || 'No reason recorded.',
      createdAt: log.createdAt,
    }))
    .sort((left, right) => {
      const leftTime = left.createdAt ? new Date(left.createdAt).getTime() : 0;
      const rightTime = right.createdAt ? new Date(right.createdAt).getTime() : 0;
      return rightTime - leftTime;
    });
}

export default function AdminOpsScreen() {
  const [logs, setLogs] = useState<AdminAuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LogFilter>('all');
  const [restoreReason, setRestoreReason] = useState('Moderation hold resolved after admin review.');
  const [restoringKey, setRestoringKey] = useState('');

  const loadLogs = useCallback(async (nextQuery = query, nextFilter = filter) => {
    setLoading(true);
    try {
      const nextLogs = await getAdminAuditLogs({ limit: 80, query: nextQuery, filter: nextFilter });
      setLogs(nextLogs);
      setErrorMessage('');
    } catch (error) {
      setLogs([]);
      setErrorMessage(getFirebaseErrorMessage(error, 'Unable to load admin audit logs.'));
    } finally {
      setLoading(false);
    }
  }, [filter, query]);

  useFocusEffect(
    useCallback(() => {
      void loadLogs();
    }, [loadLogs])
  );

  const summary = useMemo(() => {
    const softDeleteCount = logs.filter((log) => log.action.includes('soft_deleted')).length;
    const restoreCount = logs.filter((log) => log.action.includes('restored')).length;
    const reviewCount = logs.filter((log) => log.action.includes('reviewed')).length;

    return [
      { label: 'Recovery queue', value: buildRecoveryQueue(logs).length, icon: 'refresh-circle-outline' as const, tint: '#EEF6FF', accent: '#0B2447' },
      { label: 'Soft deletes', value: softDeleteCount, icon: 'trash-outline' as const, tint: '#FEF2F2', accent: '#B91C1C' },
      { label: 'Reviews', value: reviewCount + restoreCount, icon: 'checkmark-done-outline' as const, tint: '#FFF7E8', accent: '#D97706' },
    ];
  }, [logs]);

  const recoveryQueue = useMemo(() => buildRecoveryQueue(logs), [logs]);
  const reasonValid = restoreReason.trim().length >= MIN_REASON_LENGTH;

  const filteredLogs = logs;

  const handleQuickRestore = useCallback(
    (candidate: RecoveryCandidate) => {
      if (!reasonValid) {
        Alert.alert('Reason required', `Enter at least ${MIN_REASON_LENGTH} characters before restoring from ops.`);
        return;
      }

      Alert.alert(
        candidate.targetType === 'user' ? 'Restore user' : 'Restore deck',
        `Restore ${candidate.targetType} ${candidate.targetId} from the recovery queue?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Restore',
            onPress: async () => {
              setRestoringKey(candidate.key);
              try {
                if (candidate.targetType === 'user') {
                  await restoreAdminUser({ userId: candidate.targetId, reason: restoreReason.trim() });
                } else {
                  await restoreAdminDeck({ deckId: candidate.targetId, reason: restoreReason.trim() });
                }
                await loadLogs(query, filter);
              } catch (error) {
                Alert.alert('Restore failed', getFirebaseErrorMessage(error, 'Please try again.'));
              } finally {
                setRestoringKey('');
              }
            },
          },
        ]
      );
    },
    [loadLogs, reasonValid, restoreReason]
  );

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
          <Text style={styles.heroTitle}>Keep moderation readable, searchable, and reversible from one workspace.</Text>
          <Text style={styles.heroCopy}>Search the log, isolate risky actions, and restore the last soft-deleted account or deck without leaving Ops.</Text>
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

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Recovery Queue</Text>
          <View style={styles.controlCard}>
            <Text style={styles.controlLabel}>Restore note</Text>
            <TextInput
              value={restoreReason}
              onChangeText={setRestoreReason}
              multiline
              placeholder="Add a recovery reason"
              placeholderTextColor="#93A7BF"
              style={styles.reasonInput}
            />
            <Text style={[styles.reasonMeta, !reasonValid && styles.reasonMetaInvalid]}>{restoreReason.trim().length}/{MIN_REASON_LENGTH} minimum</Text>
          </View>
          {!recoveryQueue.length ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>Nothing to restore right now</Text>
              <Text style={styles.emptyCopy}>Targets leave this queue automatically once the latest action becomes a restore.</Text>
            </View>
          ) : (
            recoveryQueue.map((candidate) => (
              <View key={candidate.key} style={styles.card}>
                <View style={styles.cardTopRow}>
                  <View style={[styles.dot, { backgroundColor: '#0B2447' }]} />
                  <Text style={styles.cardTitle}>{candidate.targetType} / {candidate.targetId}</Text>
                  <Text style={[styles.cardTime, { color: '#0B2447' }]}>{formatWhen(candidate.createdAt)}</Text>
                </View>
                <Text style={styles.cardMeta}>Removed by: {candidate.actor}</Text>
                <Text style={styles.cardReason}>Reason: {candidate.reason}</Text>
                <View style={styles.cardActionsRow}>
                  <AnimatedPressable
                    style={({ pressed }) => [styles.cardActionGhost, pressed && styles.buttonPressed]}
                    onPress={() => router.push(candidate.targetType === 'user' ? { pathname: '/(admin)/user/[uid]', params: { uid: candidate.targetId } } : { pathname: '/(admin)/deck/[deckId]', params: { deckId: candidate.targetId } })}>
                    <Text style={styles.cardActionGhostText}>Open</Text>
                  </AnimatedPressable>
                  <AnimatedPressable
                    style={({ pressed }) => [styles.cardActionPrimary, pressed && styles.buttonPressed, (!reasonValid || restoringKey === candidate.key) && styles.disabled]}
                    onPress={() => handleQuickRestore(candidate)}
                    disabled={!reasonValid || restoringKey === candidate.key}>
                    <Text style={styles.cardActionPrimaryText}>{restoringKey === candidate.key ? 'Restoring...' : 'Restore now'}</Text>
                  </AnimatedPressable>
                </View>
              </View>
            ))
          )}
        </View>

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color="#0B2447" />
            <Text style={styles.loadingText}>Loading audit log...</Text>
          </View>
        ) : null}

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Recent Actions</Text>
            <Text style={styles.sectionMeta}>{filteredLogs.length} entries</Text>
          </View>

          <View style={styles.controlCard}>
            <TextInput
              value={query}
              onChangeText={(value) => {
                setQuery(value);
                void loadLogs(value, filter);
              }}
              placeholder="Search action, target, actor, or reason"
              placeholderTextColor="#93A7BF"
              style={styles.searchInput}
            />
            <View style={styles.filterRow}>
              {([
                { id: 'all', label: 'All' },
                { id: 'recovery', label: 'Recovery' },
                { id: 'reviews', label: 'Reviews' },
                { id: 'updates', label: 'Updates' },
              ] as const).map((item) => (
                <AnimatedPressable
                  key={item.id}
                  style={({ pressed }) => [styles.filterChip, filter === item.id && styles.filterChipActive, pressed && styles.buttonPressed]}
                  onPress={() => {
                    setFilter(item.id);
                    void loadLogs(query, item.id);
                  }}>
                  <Text style={[styles.filterChipText, filter === item.id && styles.filterChipTextActive]}>{item.label}</Text>
                </AnimatedPressable>
              ))}
            </View>
          </View>

          {!loading && !filteredLogs.length ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No matching audit entries</Text>
              <Text style={styles.emptyCopy}>Try a different filter or search term.</Text>
            </View>
          ) : null}

          {filteredLogs.map((log) => {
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
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F8FC' },
  content: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 32, gap: 18 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerEyebrow: { fontSize: 12, letterSpacing: 1.2, fontFamily: Typography.roundedBold, color: '#6A83A0', textTransform: 'uppercase' },
  headerTitle: { marginTop: 4, fontSize: 26, fontFamily: Typography.roundedBold, color: '#0B2447' },
  headerButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EAF5FF' },
  heroCard: { borderRadius: 30, padding: 22, backgroundColor: '#5AA9FF', gap: 12 },
  heroBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#EAF5FF' },
  heroBadgeText: { fontSize: 12, fontFamily: Typography.roundedBold, color: '#0A4D8C' },
  heroTitle: { fontSize: 26, lineHeight: 32, fontFamily: Typography.roundedBold, color: '#0B2447' },
  heroCopy: { fontSize: 13, lineHeight: 20, fontFamily: Typography.rounded, color: '#EEF7FF' },
  summaryRow: { flexDirection: 'row', gap: 10 },
  summaryCard: { flex: 1, borderRadius: 20, backgroundColor: '#FFFFFF', padding: 14, gap: 6 },
  summaryIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  summaryLabel: { fontSize: 12, fontFamily: Typography.rounded, color: '#6A83A0' },
  summaryValue: { fontSize: 20, fontFamily: Typography.roundedBold },
  section: { gap: 12 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  sectionTitle: { fontSize: 22, fontFamily: Typography.roundedBold, color: '#0B2447' },
  sectionMeta: { fontSize: 12, fontFamily: Typography.roundedBold, color: '#6A83A0' },
  controlCard: { borderRadius: 24, backgroundColor: '#FFFFFF', padding: 16, gap: 10 },
  controlLabel: { fontSize: 12, textTransform: 'uppercase', letterSpacing: 1.1, fontFamily: Typography.roundedBold, color: '#6A83A0' },
  reasonInput: { minHeight: 92, borderRadius: 18, backgroundColor: '#F4F8FC', paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, lineHeight: 20, fontFamily: Typography.rounded, color: '#17385E', textAlignVertical: 'top' },
  searchInput: { borderRadius: 18, backgroundColor: '#F4F8FC', paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, fontFamily: Typography.rounded, color: '#17385E' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  filterChip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#F4F8FC' },
  filterChipActive: { backgroundColor: '#0B2447' },
  filterChipText: { fontSize: 12, fontFamily: Typography.roundedBold, color: '#5B6472' },
  filterChipTextActive: { color: '#FFFFFF' },
  reasonMeta: { fontSize: 12, fontFamily: Typography.roundedBold, color: '#6A83A0' },
  reasonMetaInvalid: { color: '#B91C1C' },
  loadingCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 24, backgroundColor: '#FFFFFF', padding: 18 },
  loadingText: { fontSize: 13, fontFamily: Typography.rounded, color: '#375175' },
  errorText: { fontSize: 13, fontFamily: Typography.rounded, color: '#B91C1C' },
  emptyCard: { borderRadius: 24, backgroundColor: '#FFFFFF', padding: 18, gap: 6 },
  emptyTitle: { fontSize: 15, fontFamily: Typography.roundedBold, color: '#17385E' },
  emptyCopy: { fontSize: 12, lineHeight: 18, fontFamily: Typography.rounded, color: '#6A83A0' },
  card: { borderRadius: 24, backgroundColor: '#FFFFFF', padding: 16, gap: 8 },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 999 },
  cardTitle: { flex: 1, fontSize: 14, fontFamily: Typography.roundedBold, color: '#17385E' },
  cardTime: { fontSize: 12, fontFamily: Typography.roundedBold },
  cardMeta: { fontSize: 12, lineHeight: 18, fontFamily: Typography.rounded, color: '#6A83A0' },
  cardReason: { marginTop: 2, fontSize: 12, lineHeight: 18, fontFamily: Typography.rounded, color: '#7F1D1D' },
  cardActionsRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  cardActionGhost: { flex: 1, borderRadius: 16, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EAF5FF' },
  cardActionGhostText: { fontSize: 13, fontFamily: Typography.roundedBold, color: '#0A4D8C' },
  cardActionPrimary: { flex: 1, borderRadius: 16, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0B2447' },
  cardActionPrimaryText: { fontSize: 13, fontFamily: Typography.roundedBold, color: '#FFFFFF' },
  disabled: { opacity: 0.6 },
  buttonPressed: { opacity: 0.85 },
});
