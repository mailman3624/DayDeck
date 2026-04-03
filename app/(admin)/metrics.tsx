import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Redirect, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { getAdminMetrics, type AdminMetricsData } from '@/lib/admin';
import { getFirebaseErrorMessage } from '@/lib/firebase-errors';
import { useAuth } from '@/providers/auth-provider';

const periods = [7, 14, 30] as const;

function formatWhen(value: string | null) {
  if (!value) return 'No timestamp';
  return new Date(value).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function csvEscape(value: unknown) {
  const text = String(value ?? '').replace(/"/g, '""');
  return `"${text}"`;
}

function buildCsv(metrics: AdminMetricsData) {
  const header = ['createdAt', 'eventName', 'userId', 'actorRole', 'platform', 'payload'];
  const rows = metrics.events.map((event) => [
    event.createdAt || '',
    event.eventName,
    event.userId,
    event.actorRole,
    event.platform,
    JSON.stringify(event.payload || {}),
  ]);
  return [header, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n');
}


function formatDelta(current: number, previous: number) {
  const delta = current - previous;
  const prefix = delta > 0 ? '+' : '';
  return `${prefix}${delta}`;
}

function dayLabel(value: string) {
  const date = new Date(value);
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

function TrendBars({ values, color }: { values: number[]; color: string }) {
  const maxValue = Math.max(1, ...values);

  return (
    <View style={styles.trendBars}>
      {values.map((value, index) => (
        <View key={`${index}-${value}`} style={styles.trendBarWrap}>
          <View style={[styles.trendBar, { height: `${Math.max(14, (value / maxValue) * 100)}%`, backgroundColor: color }]} />
        </View>
      ))}
    </View>
  );
}

export default function AdminMetricsScreen() {
  const { authReady, user, profile } = useAuth();
  const [periodDays, setPeriodDays] = useState<(typeof periods)[number]>(7);
  const [metrics, setMetrics] = useState<AdminMetricsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const loadMetrics = useCallback(async (nextPeriod = periodDays) => {
    setLoading(true);
    try {
      const nextMetrics = await getAdminMetrics({ periodDays: nextPeriod, eventsLimit: 200 });
      setMetrics(nextMetrics);
      setErrorMessage('');
    } catch (error) {
      setMetrics(null);
      setErrorMessage(getFirebaseErrorMessage(error, 'Unable to load admin metrics.'));
    } finally {
      setLoading(false);
    }
  }, [periodDays]);

  useFocusEffect(useCallback(() => { void loadMetrics(); }, [loadMetrics]));

  const metricCards = useMemo(() => [
    { label: 'Purchases', value: metrics?.totals.purchases ?? 0, previous: metrics?.previousTotals.purchases ?? 0, meta: `${metrics?.revenue.purchaseCoins ?? 0} coins`, accent: '#0A4D8C' },
    { label: 'Top ups', value: metrics?.totals.topUps ?? 0, previous: metrics?.previousTotals.topUps ?? 0, meta: `${metrics?.revenue.topUpCoins ?? 0} coins`, accent: '#059669' },
    { label: 'Registrations', value: metrics?.totals.registrations ?? 0, previous: metrics?.previousTotals.registrations ?? 0, meta: `${metrics?.totals.signIns ?? 0} sign-ins`, accent: '#D97706' },
    { label: 'Listings', value: metrics?.totals.deckListings ?? 0, previous: metrics?.previousTotals.deckListings ?? 0, meta: `${metrics?.totals.deckDrafts ?? 0} drafts`, accent: '#7C3AED' },
  ], [metrics]);

  const purchaseSeries = metrics?.dailySeries?.map((item) => item.purchases) ?? [];
  const topUpSeries = metrics?.dailySeries?.map((item) => item.topUps) ?? [];
  const opsCards = [
    { label: 'Auth events', value: metrics?.eventGroups.auth ?? 0, accent: '#0A4D8C' },
    { label: 'Commerce events', value: metrics?.eventGroups.commerce ?? 0, accent: '#059669' },
    { label: 'Moderation events', value: metrics?.eventGroups.moderation ?? 0, accent: '#D97706' },
    { label: 'Other events', value: metrics?.eventGroups.other ?? 0, accent: '#7C3AED' },
  ];

  const exportCsv = useCallback(async () => {
    if (!metrics?.events?.length) {
      Alert.alert('No data', 'There are no analytics events to export in this window.');
      return;
    }

    try {
      setExporting(true);
      const [FileSystem, Sharing] = await Promise.all([
        import('expo-file-system/legacy'),
        import('expo-sharing').catch(() => null),
      ]);

      const fileUri = `${FileSystem.cacheDirectory}daydeck-metrics-${metrics.periodDays}d.csv`;
      await FileSystem.writeAsStringAsync(fileUri, buildCsv(metrics), { encoding: FileSystem.EncodingType.UTF8 });

      if (!Sharing?.isAvailableAsync || !(await Sharing.isAvailableAsync())) {
        Alert.alert('Sharing unavailable', `CSV generated at: ${fileUri}`);
        return;
      }

      await Sharing.shareAsync(fileUri, { mimeType: 'text/csv', dialogTitle: 'Export Admin Metrics CSV' });
    } catch (error) {
      Alert.alert('Export failed', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setExporting(false);
    }
  }, [metrics]);

  if (!authReady) return <View style={styles.loadingScreen}><StatusBar style="dark" /><ActivityIndicator size="large" color="#0B2447" /></View>;
  if (!user) return <Redirect href="/login" />;
  if (profile?.role !== 'admin') return <Redirect href="/(tabs)" />;

  return <View style={styles.screen}><StatusBar style="dark" /><ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
    <View style={styles.headerRow}><AnimatedPressable style={({ pressed }) => [styles.iconButton, pressed && styles.buttonPressed]} onPress={() => router.replace('/(admin)')}><Ionicons name="arrow-back" size={18} color="#0B2447" /></AnimatedPressable><View style={styles.headerCopy}><Text style={styles.headerEyebrow}>Admin Mode</Text><Text style={styles.headerTitle}>Metrics</Text></View><AnimatedPressable style={({ pressed }) => [styles.headerAction, pressed && styles.buttonPressed, exporting && styles.disabled]} onPress={() => void exportCsv()} disabled={exporting}><Ionicons name="download-outline" size={18} color="#0A4D8C" /></AnimatedPressable></View>
    <View style={styles.heroCard}><View style={styles.heroBadge}><Ionicons name="pulse-outline" size={14} color="#0A4D8C" /><Text style={styles.heroBadgeText}>Business Pulse</Text></View><Text style={styles.heroTitle}>Track product movement, not just moderation load.</Text><Text style={styles.heroCopy}>Use this page to inspect growth signals, payout activity, and raw event volume before exporting a CSV snapshot.</Text></View>
    <View style={styles.filterRow}>{periods.map((period) => <AnimatedPressable key={period} style={({ pressed }) => [styles.filterChip, periodDays === period && styles.filterChipActive, pressed && styles.buttonPressed]} onPress={() => { setPeriodDays(period); void loadMetrics(period); }}><Text style={[styles.filterChipText, periodDays === period && styles.filterChipTextActive]}>{period} days</Text></AnimatedPressable>)}</View>
    {loading ? <View style={styles.loadingCard}><ActivityIndicator color="#0B2447" /><Text style={styles.loadingText}>Loading metrics...</Text></View> : null}
    {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}
    <View style={styles.metricsGrid}>{metricCards.map((item) => <View key={item.label} style={styles.metricCard}><Text style={[styles.metricValue, { color: item.accent }]}>{item.value}</Text><Text style={styles.metricLabel}>{item.label}</Text><Text style={styles.metricMeta}>{item.meta}</Text><Text style={[styles.deltaText, { color: item.accent }]}>{formatDelta(item.value, item.previous)} vs previous {periodDays}d</Text></View>)}</View>
    <View style={styles.section}><Text style={styles.sectionTitle}>Trend View</Text><View style={styles.listCard}><View style={styles.trendHeader}><View style={styles.trendLegend}><View style={[styles.legendDot, { backgroundColor: '#0A4D8C' }]} /><Text style={styles.trendLegendText}>Purchases</Text></View><View style={styles.trendLegend}><View style={[styles.legendDot, { backgroundColor: '#059669' }]} /><Text style={styles.trendLegendText}>Top ups</Text></View></View><View style={styles.dualTrendRow}><View style={styles.trendPanel}><TrendBars values={purchaseSeries} color='#0A4D8C' /><Text style={styles.trendCaption}>{metrics?.dailySeries?.[0] ? dayLabel(metrics.dailySeries[0].day) : ''} to {metrics?.dailySeries?.length ? dayLabel(metrics.dailySeries[metrics.dailySeries.length - 1].day) : ''}</Text></View><View style={styles.trendPanel}><TrendBars values={topUpSeries} color='#059669' /><Text style={styles.trendCaption}>Daily event volume inside the selected window.</Text></View></View></View></View>
    <View style={styles.section}><Text style={styles.sectionTitle}>Top Events</Text><View style={styles.listCard}>{metrics?.topEvents?.length ? metrics.topEvents.map((event, index) => <View key={event.eventName} style={[styles.row, index < metrics.topEvents.length - 1 && styles.rowDivider]}><View style={styles.rowBody}><Text style={styles.rowTitle}>{event.eventName}</Text><Text style={styles.rowMeta}>Most frequent event inside the selected analytics window.</Text></View><View style={styles.pill}><Text style={styles.pillText}>{event.count}</Text></View></View>) : <Text style={styles.emptyText}>No events found in this period.</Text>}</View></View>
    <View style={styles.section}><Text style={styles.sectionTitle}>Ops Lens</Text><View style={styles.metricsGrid}>{opsCards.map((item) => <View key={item.label} style={styles.metricCard}><Text style={[styles.metricValue, { color: item.accent }]}>{item.value}</Text><Text style={styles.metricLabel}>{item.label}</Text><Text style={styles.metricMeta}>Grouped by event intent inside the selected window.</Text></View>)}</View></View>
    <View style={styles.section}><Text style={styles.sectionTitle}>Platform Mix</Text><View style={styles.listCard}>{metrics?.platformBreakdown?.length ? metrics.platformBreakdown.map((item, index) => <View key={item.platform} style={[styles.row, index < metrics.platformBreakdown.length - 1 && styles.rowDivider]}><View style={styles.rowBody}><Text style={styles.rowTitle}>{item.platform}</Text><Text style={styles.rowMeta}>{item.purchaseCoins} purchase coins - {item.topUpCoins} top-up coins</Text></View><View style={styles.pill}><Text style={styles.pillText}>{item.count}</Text></View></View>) : <Text style={styles.emptyText}>No platform split available yet.</Text>}</View></View>
    <View style={styles.section}><Text style={styles.sectionTitle}>Actor Mix</Text><View style={styles.listCard}>{metrics?.actorRoleBreakdown?.length ? metrics.actorRoleBreakdown.map((item, index) => <View key={item.actorRole} style={[styles.row, index < metrics.actorRoleBreakdown.length - 1 && styles.rowDivider]}><View style={styles.rowBody}><Text style={styles.rowTitle}>{item.actorRole}</Text><Text style={styles.rowMeta}>Events created by this role in the current window.</Text></View><View style={styles.pill}><Text style={styles.pillText}>{item.count}</Text></View></View>) : <Text style={styles.emptyText}>No actor-role split available yet.</Text>}</View></View>
    <View style={styles.section}><View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Recent Event Stream</Text><Text style={styles.sectionMeta}>{metrics?.events?.length ?? 0} rows</Text></View><View style={styles.listCard}>{metrics?.events?.length ? metrics.events.slice(0, 20).map((event, index) => <View key={event.id} style={[styles.row, index < Math.min(metrics.events.length, 20) - 1 && styles.rowDivider]}><View style={styles.rowBody}><Text style={styles.rowTitle}>{event.eventName}</Text><Text style={styles.rowMeta}>User: {event.userId || '-'}{event.platform ? ` - ${event.platform}` : ''}{event.actorRole ? ` - ${event.actorRole}` : ''}</Text></View><Text style={styles.rowTime}>{formatWhen(event.createdAt)}</Text></View>) : <Text style={styles.emptyText}>No recent analytics rows yet.</Text>}</View></View>
  </ScrollView></View>;
}

const styles = StyleSheet.create({
  screen:{flex:1,backgroundColor:'#F4F8FC'},
  loadingScreen:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:'#F4F8FC'},
  content:{paddingHorizontal:16,paddingTop:24,paddingBottom:32,gap:18},
  headerRow:{flexDirection:'row',alignItems:'center',gap:12},
  iconButton:{width:44,height:44,borderRadius:16,alignItems:'center',justifyContent:'center',backgroundColor:'#FFFFFF'},
  headerCopy:{flex:1},
  headerEyebrow:{fontSize:12,letterSpacing:1.2,fontFamily:Typography.roundedBold,color:'#6A83A0',textTransform:'uppercase'},
  headerTitle:{marginTop:4,fontSize:26,fontFamily:Typography.roundedBold,color:'#0B2447'},
  headerAction:{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:'#EAF5FF'},
  heroCard:{borderRadius:30,padding:22,backgroundColor:'#5AA9FF',gap:12},
  heroBadge:{flexDirection:'row',alignItems:'center',gap:6,alignSelf:'flex-start',borderRadius:999,paddingHorizontal:10,paddingVertical:6,backgroundColor:'#EAF5FF'},
  heroBadgeText:{fontSize:12,fontFamily:Typography.roundedBold,color:'#0A4D8C'},
  heroTitle:{fontSize:26,lineHeight:32,fontFamily:Typography.roundedBold,color:'#0B2447'},
  heroCopy:{fontSize:13,lineHeight:20,fontFamily:Typography.rounded,color:'#EEF7FF'},
  filterRow:{flexDirection:'row',gap:10},
  filterChip:{borderRadius:999,paddingHorizontal:14,paddingVertical:10,backgroundColor:'#FFFFFF'},
  filterChipActive:{backgroundColor:'#0B2447'},
  filterChipText:{fontSize:12,fontFamily:Typography.roundedBold,color:'#5B6472'},
  filterChipTextActive:{color:'#FFFFFF'},
  loadingCard:{flexDirection:'row',alignItems:'center',gap:12,borderRadius:24,backgroundColor:'#FFFFFF',padding:18},
  loadingText:{fontSize:13,fontFamily:Typography.rounded,color:'#375175'},
  errorText:{fontSize:13,fontFamily:Typography.rounded,color:'#B91C1C'},
  metricsGrid:{flexDirection:'row',flexWrap:'wrap',gap:12},
  metricCard:{width:'48%',borderRadius:22,padding:16,backgroundColor:'#FFFFFF',gap:6},
  metricValue:{fontSize:24,fontFamily:Typography.roundedBold},
  metricLabel:{fontSize:13,fontFamily:Typography.roundedBold,color:'#17385E'},
  metricMeta:{fontSize:12,lineHeight:18,fontFamily:Typography.rounded,color:'#6F8CAB'},
  deltaText:{fontSize:12,fontFamily:Typography.roundedBold},
  trendHeader:{gap:14},
  trendLegend:{flexDirection:'row',alignItems:'center',gap:6},
  trendLegendText:{fontSize:12,fontFamily:Typography.roundedBold,color:'#6A83A0'},
  legendDot:{width:10,height:10,borderRadius:999},
  dualTrendRow:{flexDirection:'row',gap:12},
  trendPanel:{flex:1,gap:8},
  trendBars:{height:120,flexDirection:'row',alignItems:'flex-end',gap:6},
  trendBarWrap:{flex:1,height:'100%',justifyContent:'flex-end'},
  trendBar:{width:'100%',borderRadius:999,minHeight:14},
  trendCaption:{fontSize:11,lineHeight:16,fontFamily:Typography.rounded,color:'#6F8CAB'},
  section:{gap:12},
  sectionHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},
  sectionTitle:{fontSize:22,fontFamily:Typography.roundedBold,color:'#0B2447'},
  sectionMeta:{fontSize:12,fontFamily:Typography.roundedBold,color:'#6A83A0'},
  listCard:{borderRadius:24,padding:16,backgroundColor:'#FFFFFF'},
  row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12,paddingVertical:10},
  rowDivider:{borderBottomWidth:1,borderBottomColor:'#E6EEF8'},
  rowBody:{flex:1},
  rowTitle:{fontSize:14,fontFamily:Typography.roundedBold,color:'#17385E'},
  rowMeta:{marginTop:4,fontSize:12,lineHeight:18,fontFamily:Typography.rounded,color:'#6F8CAB'},
  rowTime:{fontSize:12,fontFamily:Typography.roundedBold,color:'#6A83A0'},
  pill:{borderRadius:999,paddingHorizontal:12,paddingVertical:8,backgroundColor:'#EAF5FF'},
  pillText:{fontSize:12,fontFamily:Typography.roundedBold,color:'#0A4D8C'},
  emptyText:{fontSize:13,lineHeight:20,fontFamily:Typography.rounded,color:'#6F8CAB'},
  disabled:{opacity:0.6},
  buttonPressed:{opacity:0.85},
});

