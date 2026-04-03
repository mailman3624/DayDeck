import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { deleteAdminDeck, getAdminDecks, restoreAdminDeck, updateAdminDeck, type AdminDeckSummary } from '@/lib/admin';
import { getFirebaseErrorMessage } from '@/lib/firebase-errors';
import { useAuth } from '@/providers/auth-provider';

const visibilities = ['private', 'public'] as const;
const saleStatuses = ['draft', 'listed', 'paused'] as const;
type DeckVisibility = (typeof visibilities)[number];
type DeckSaleStatus = (typeof saleStatuses)[number];
const MIN_REASON_LENGTH = 12;

function badgeColor(value: string) {
  if (value === 'public' || value === 'listed') return '#059669';
  if (value === 'paused') return '#D97706';
  if (value === 'draft' || value === 'private') return '#2563EB';
  return '#6A83A0';
}

export default function AdminDeckDetailScreen() {
  const params = useLocalSearchParams<{ deckId?: string }>();
  const deckId = typeof params.deckId === 'string' ? params.deckId : '';
  const { authReady, user, profile } = useAuth();
  const [record, setRecord] = useState<AdminDeckSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [reason, setReason] = useState('Marketplace policy violation confirmed by admin review.');
  const [errorMessage, setErrorMessage] = useState('');
  const reasonValid = reason.trim().length >= MIN_REASON_LENGTH;
  const isDeleted = Boolean(record?.deletedAt);

  const loadDeck = useCallback(async () => {
    if (!deckId) { setLoading(false); setErrorMessage('Missing deck id.'); return; }
    setLoading(true);
    try {
      const decks = await getAdminDecks({ deckId, limit: 1 });
      const next = decks[0] ?? null;
      setRecord(next);
      setErrorMessage(next ? '' : 'Deck was not found.');
    } catch (error) { setRecord(null); setErrorMessage(getFirebaseErrorMessage(error, 'Unable to load deck.')); }
    finally { setLoading(false); }
  }, [deckId]);

  useFocusEffect(useCallback(() => { void loadDeck(); }, [loadDeck]));

  const applyPatch = useCallback(async (patch: { visibility?: DeckVisibility; saleStatus?: DeckSaleStatus }) => {
    if (!record || isDeleted) return;
    setSaving(true);
    try { await updateAdminDeck({ deckId: record.id, ...patch }); await loadDeck(); }
    catch (error) { Alert.alert('Update failed', getFirebaseErrorMessage(error, 'Please try again.')); }
    finally { setSaving(false); }
  }, [isDeleted, loadDeck, record]);

  const confirmDelete = useCallback(() => {
    if (!record) return;
    if (!reasonValid) {
      Alert.alert('Reason required', `Enter at least ${MIN_REASON_LENGTH} characters before removing this deck.`);
      return;
    }
    Alert.alert('Soft-remove deck', 'This will soft-remove the deck from the app, hide it from users, and preserve the record for audit and possible recovery.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        setDeleting(true);
        try { await deleteAdminDeck({ deckId: record.id, reason: reason.trim() }); await loadDeck(); }
        catch (error) { Alert.alert('Delete failed', getFirebaseErrorMessage(error, 'Please try again.')); }
        finally { setDeleting(false); }
      } },
    ]);
  }, [loadDeck, reason, reasonValid, record]);

  const confirmRestore = useCallback(() => {
    if (!record) return;
    if (!reasonValid) {
      Alert.alert('Reason required', `Enter at least ${MIN_REASON_LENGTH} characters before restoring this deck.`);
      return;
    }
    Alert.alert('Restore deck', 'This will restore the deck using the moderation snapshot captured when it was removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Restore', onPress: async () => {
        setRestoring(true);
        try { await restoreAdminDeck({ deckId: record.id, reason: reason.trim() }); await loadDeck(); }
        catch (error) { Alert.alert('Restore failed', getFirebaseErrorMessage(error, 'Please try again.')); }
        finally { setRestoring(false); }
      } },
    ]);
  }, [loadDeck, reason, reasonValid, record]);

  if (!authReady) return <View style={styles.loadingScreen}><StatusBar style="dark" /><ActivityIndicator size="large" color="#2563EB" /></View>;
  if (!user) return <Redirect href="/login" />;
  if (profile?.role !== 'admin') return <Redirect href="/(tabs)" />;

  return <View style={styles.screen}><StatusBar style="dark" /><ScrollView style={styles.content} contentContainerStyle={styles.contentContainer} showsVerticalScrollIndicator={false}>
    <View style={styles.headerRow}><AnimatedPressable style={({ pressed }) => [styles.iconButton, pressed && styles.buttonPressed]} onPress={() => router.replace('/(admin)/decks')}><Ionicons name="arrow-back" size={18} color="#0B2447" /></AnimatedPressable><View style={styles.headerCopy}><Text style={styles.headerEyebrow}>Admin</Text><Text style={styles.headerTitle}>Deck</Text></View><View style={styles.headerSpacer} /></View>
    {loading ? <View style={styles.messageCard}><ActivityIndicator color="#0B2447" /><Text style={styles.messageText}>Loading deck...</Text></View> : null}
    {errorMessage ? <View style={styles.errorCard}><Text style={styles.errorTitle}>Unable to load</Text><Text style={styles.errorText}>{errorMessage}</Text></View> : null}
    {record ? <>
      <View style={styles.card}><Text style={styles.title}>{record.title || record.id}</Text><Text style={styles.meta} numberOfLines={3}>{record.description || 'No description'}</Text><Text style={styles.meta}>Deck ID: {record.id}</Text><Text style={styles.meta}>Owner: {record.ownerId || '-'}</Text><Text style={styles.meta}>Notes: {record.noteCount} | Cards: {record.cardCount}</Text><Text style={styles.meta}>Pricing: {record.isPaid ? `${record.priceCoins} coins` : 'Free'}</Text>{record.deletedAt ? <Text style={styles.deletedMeta}>Soft-removed: {new Date(record.deletedAt).toLocaleString()}</Text> : null}<View style={styles.badgeRow}><View style={[styles.badge, { borderColor: badgeColor(record.visibility) }]}><Text style={[styles.badgeText, { color: badgeColor(record.visibility) }]}>{record.visibility}</Text></View><View style={[styles.badge, { borderColor: badgeColor(record.saleStatus) }]}><Text style={[styles.badgeText, { color: badgeColor(record.saleStatus) }]}>{record.saleStatus}</Text></View>{isDeleted ? <View style={[styles.badge, { borderColor: '#B91C1C' }]}><Text style={[styles.badgeText, { color: '#B91C1C' }]}>deleted</Text></View> : null}</View></View>
      <View style={[styles.noticeCard, isDeleted && styles.noticeCardDanger]}><Text style={styles.noticeTitle}>{isDeleted ? 'Recovery only' : 'Moderation only'}</Text><Text style={styles.noticeText}>{isDeleted ? 'Restore will bring back the last visibility and sale status that existed before the deck was removed.' : 'Admins can hide, pause, or soft-remove decks that break app policy. Pricing still stays under seller ownership.'}</Text></View>
      {!isDeleted ? <><View style={styles.section}><Text style={styles.sectionTitle}>Visibility</Text><View style={styles.actionRow}>{visibilities.map((visibility) => <AnimatedPressable key={visibility} wrapperStyle={styles.actionWrap} style={({ pressed }) => [styles.actionButton, record.visibility === visibility && styles.actionSelected, pressed && styles.buttonPressed, (saving || deleting || restoring) && styles.disabled]} disabled={saving || deleting || restoring} onPress={() => void applyPatch({ visibility })}><Text style={[styles.actionText, record.visibility === visibility && styles.actionTextSelected]}>{visibility}</Text></AnimatedPressable>)}</View></View><View style={styles.section}><Text style={styles.sectionTitle}>Sale status</Text><View style={styles.actionRow}>{saleStatuses.map((saleStatus) => <AnimatedPressable key={saleStatus} wrapperStyle={styles.actionWrap} style={({ pressed }) => [styles.actionButton, record.saleStatus === saleStatus && styles.actionSelected, pressed && styles.buttonPressed, (saving || deleting || restoring) && styles.disabled]} disabled={saving || deleting || restoring} onPress={() => void applyPatch({ saleStatus })}><Text style={[styles.actionText, record.saleStatus === saleStatus && styles.actionTextSelected]}>{saleStatus}</Text></AnimatedPressable>)}</View></View></> : null}
      <View style={styles.section}><Text style={styles.sectionTitle}>Moderation note</Text><Text style={styles.helperText}>Required for soft removal and restore so audit logs keep the decision context.</Text><TextInput value={reason} onChangeText={setReason} multiline style={styles.reasonInput} placeholder="Add a moderation reason" placeholderTextColor="#93A7BF" editable={!saving && !deleting && !restoring} /><Text style={[styles.reasonCount, !reasonValid && styles.reasonCountInvalid]}>{reason.trim().length}/{MIN_REASON_LENGTH} minimum</Text></View>
      <View style={styles.dangerSection}><Text style={styles.sectionTitle}>{isDeleted ? 'Recovery zone' : 'Danger zone'}</Text><Text style={styles.dangerCopy}>{isDeleted ? 'Use restore when the moderation action is resolved and the deck should be visible to its owner again.' : 'Use soft removal when the deck should disappear from the platform but still remain recoverable in storage.'}</Text><AnimatedPressable style={({ pressed }) => [isDeleted ? styles.restoreButton : styles.deleteButton, pressed && styles.buttonPressed, (deleting || saving || restoring || !reasonValid) && styles.disabled]} disabled={deleting || saving || restoring || !reasonValid} onPress={isDeleted ? confirmRestore : confirmDelete}><Text style={styles.deleteButtonText}>{isDeleted ? restoring ? 'Restoring...' : 'Restore deck' : deleting ? 'Deleting...' : 'Soft-remove deck'}</Text></AnimatedPressable></View>
      {saving || deleting || restoring ? <View style={styles.messageCard}><ActivityIndicator color="#0B2447" /><Text style={styles.messageText}>{restoring ? 'Restoring...' : deleting ? 'Deleting...' : 'Saving...'}</Text></View> : null}
    </> : null}
  </ScrollView></View>;
}

const styles = StyleSheet.create({ screen:{flex:1,backgroundColor:'#F4F1EA'}, loadingScreen:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:'#F4F1EA'}, content:{flex:1}, contentContainer:{padding:18,gap:14}, headerRow:{flexDirection:'row',alignItems:'center',gap:12}, iconButton:{width:44,height:44,borderRadius:16,alignItems:'center',justifyContent:'center',backgroundColor:'#FFFFFF'}, headerCopy:{flex:1}, headerEyebrow:{fontSize:12,fontFamily:Typography.rounded,color:'#6A83A0'}, headerTitle:{fontSize:20,fontFamily:Typography.roundedBold,color:'#17385E'}, headerSpacer:{width:44}, messageCard:{flexDirection:'row',alignItems:'center',gap:12,borderRadius:18,backgroundColor:'#FFFFFF',padding:14}, messageText:{fontSize:13,fontFamily:Typography.rounded,color:'#375175'}, errorCard:{borderRadius:18,backgroundColor:'#FEF2F2',padding:14,gap:4}, errorTitle:{fontSize:14,fontFamily:Typography.roundedBold,color:'#B91C1C'}, errorText:{fontSize:13,lineHeight:20,fontFamily:Typography.rounded,color:'#7F1D1D'}, card:{borderRadius:20,backgroundColor:'#FFFFFF',padding:16,gap:8}, title:{fontSize:18,fontFamily:Typography.roundedBold,color:'#17385E'}, meta:{fontSize:12,lineHeight:18,fontFamily:Typography.rounded,color:'#6A83A0'}, deletedMeta:{fontSize:12,fontFamily:Typography.roundedBold,color:'#B91C1C'}, badgeRow:{flexDirection:'row',flexWrap:'wrap',gap:8,marginTop:4}, badge:{borderWidth:1,borderRadius:999,paddingHorizontal:10,paddingVertical:4}, badgeText:{fontSize:12,fontFamily:Typography.roundedBold,textTransform:'capitalize'}, noticeCard:{borderRadius:18,backgroundColor:'#EFF6FF',padding:14,gap:4}, noticeCardDanger:{backgroundColor:'#FEF2F2'}, noticeTitle:{fontSize:14,fontFamily:Typography.roundedBold,color:'#1D4ED8'}, noticeText:{fontSize:13,lineHeight:20,fontFamily:Typography.rounded,color:'#1E40AF'}, section:{borderRadius:20,backgroundColor:'#FFFFFF',padding:16,gap:10}, dangerSection:{borderRadius:20,backgroundColor:'#FFFFFF',padding:16,gap:10,borderWidth:1,borderColor:'#FECACA'}, sectionTitle:{fontSize:14,fontFamily:Typography.roundedBold,color:'#17385E'}, actionRow:{flexDirection:'row',flexWrap:'wrap',gap:10}, actionWrap:{width:'48%'}, actionButton:{borderRadius:16,backgroundColor:'#F3F4F6',paddingVertical:12,alignItems:'center',justifyContent:'center'}, actionSelected:{backgroundColor:'#10233F'}, actionText:{fontSize:13,fontFamily:Typography.roundedBold,color:'#17385E',textTransform:'capitalize'}, actionTextSelected:{color:'#FFFFFF'}, helperText:{fontSize:13,lineHeight:20,fontFamily:Typography.rounded,color:'#6A83A0'}, reasonInput:{minHeight:108,borderRadius:18,backgroundColor:'#F4F8FC',paddingHorizontal:14,paddingVertical:12,fontSize:14,lineHeight:20,fontFamily:Typography.rounded,color:'#17385E',textAlignVertical:'top'}, reasonCount:{fontSize:12,fontFamily:Typography.roundedBold,color:'#6A83A0'}, reasonCountInvalid:{color:'#B91C1C'}, dangerCopy:{fontSize:13,lineHeight:20,fontFamily:Typography.rounded,color:'#7F1D1D'}, deleteButton:{borderRadius:16,backgroundColor:'#B91C1C',paddingVertical:12,alignItems:'center',justifyContent:'center'}, restoreButton:{borderRadius:16,backgroundColor:'#0B2447',paddingVertical:12,alignItems:'center',justifyContent:'center'}, deleteButtonText:{fontSize:13,fontFamily:Typography.roundedBold,color:'#FFFFFF'}, disabled:{opacity:0.6}, buttonPressed:{opacity:0.85} });
