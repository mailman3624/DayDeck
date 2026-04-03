import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { deleteAdminUser, getAdminUsers, restoreAdminUser, updateAdminUser, type AdminUserSummary } from '@/lib/admin';
import { getFirebaseErrorMessage } from '@/lib/firebase-errors';
import { useAuth } from '@/providers/auth-provider';

const sellerStatuses = ['none', 'pending', 'verified', 'rejected', 'suspended'] as const;
type SellerStatus = (typeof sellerStatuses)[number];
const MIN_REASON_LENGTH = 12;

function badgeColor(value: string) {
  if (value === 'admin') return '#C2410C';
  if (value === 'seller') return '#059669';
  if (value === 'verified') return '#059669';
  if (value === 'suspended') return '#DC2626';
  if (value === 'rejected') return '#B91C1C';
  if (value === 'pending') return '#D97706';
  return '#2563EB';
}

export default function AdminUserDetailScreen() {
  const params = useLocalSearchParams<{ uid?: string }>();
  const uid = typeof params.uid === 'string' ? params.uid : '';
  const { authReady, user, profile } = useAuth();
  const [record, setRecord] = useState<AdminUserSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [reason, setReason] = useState('Repeated abuse confirmed by moderation review.');
  const [errorMessage, setErrorMessage] = useState('');
  const isSelf = useMemo(() => (user ? user.uid === uid : false), [uid, user]);
  const reasonValid = reason.trim().length >= MIN_REASON_LENGTH;
  const isDeleted = Boolean(record?.deletedAt);

  const loadUser = useCallback(async () => {
    if (!uid) {
      setLoading(false);
      setErrorMessage('Missing user id.');
      return;
    }
    setLoading(true);
    try {
      const users = await getAdminUsers({ query: uid, limit: 1 });
      const next = users[0] ?? null;
      setRecord(next);
      setErrorMessage(next ? '' : 'User record was not found.');
    } catch (error) {
      setRecord(null);
      setErrorMessage(getFirebaseErrorMessage(error, 'Unable to load user.'));
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useFocusEffect(
    useCallback(() => {
      void loadUser();
    }, [loadUser])
  );

  const applySellerStatus = useCallback(
    async (sellerStatus: SellerStatus) => {
      if (!record || isDeleted) return;
      if (isSelf) {
        Alert.alert('Blocked', 'You cannot edit your own seller status from the admin console.');
        return;
      }
      setSaving(true);
      try {
        await updateAdminUser({ userId: record.uid, sellerStatus });
        await loadUser();
      } catch (error) {
        Alert.alert('Update failed', getFirebaseErrorMessage(error, 'Please try again.'));
      } finally {
        setSaving(false);
      }
    },
    [isDeleted, isSelf, loadUser, record]
  );

  const confirmDelete = useCallback(() => {
    if (!record || isSelf) return;
    if (!reasonValid) {
      Alert.alert('Reason required', `Enter at least ${MIN_REASON_LENGTH} characters before removing this account.`);
      return;
    }
    Alert.alert('Soft-remove user', 'This will soft-remove the user from the app, suspend seller access, disable sign-in, and hide their owned decks.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setDeleting(true);
          try {
            await deleteAdminUser({ userId: record.uid, reason: reason.trim() });
            await loadUser();
          } catch (error) {
            Alert.alert('Delete failed', getFirebaseErrorMessage(error, 'Please try again.'));
          } finally {
            setDeleting(false);
          }
        },
      },
    ]);
  }, [isSelf, loadUser, reason, reasonValid, record]);

  const confirmRestore = useCallback(() => {
    if (!record) return;
    if (!reasonValid) {
      Alert.alert('Reason required', `Enter at least ${MIN_REASON_LENGTH} characters before restoring this account.`);
      return;
    }
    Alert.alert('Restore user', 'This will re-enable sign-in and restore the user plus decks that were removed through the account moderation flow.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Restore',
        onPress: async () => {
          setRestoring(true);
          try {
            await restoreAdminUser({ userId: record.uid, reason: reason.trim() });
            await loadUser();
          } catch (error) {
            Alert.alert('Restore failed', getFirebaseErrorMessage(error, 'Please try again.'));
          } finally {
            setRestoring(false);
          }
        },
      },
    ]);
  }, [loadUser, reason, reasonValid, record]);

  if (!authReady) return <View style={styles.loadingScreen}><StatusBar style="dark" /><ActivityIndicator size="large" color="#C2410C" /></View>;
  if (!user) return <Redirect href="/login" />;
  if (profile?.role !== 'admin') return <Redirect href="/(tabs)" />;

  return <View style={styles.screen}><StatusBar style="dark" /><ScrollView style={styles.content} contentContainerStyle={styles.contentContainer} showsVerticalScrollIndicator={false}>
    <View style={styles.headerRow}><AnimatedPressable style={({ pressed }) => [styles.iconButton, pressed && styles.buttonPressed]} onPress={() => router.replace('/(admin)/users')}><Ionicons name="arrow-back" size={18} color="#0B2447" /></AnimatedPressable><View style={styles.headerCopy}><Text style={styles.headerEyebrow}>Admin</Text><Text style={styles.headerTitle}>User</Text></View><View style={styles.headerSpacer} /></View>
    {loading ? <View style={styles.messageCard}><ActivityIndicator color="#0B2447" /><Text style={styles.messageText}>Loading user...</Text></View> : null}
    {errorMessage ? <View style={styles.errorCard}><Text style={styles.errorTitle}>Unable to load</Text><Text style={styles.errorText}>{errorMessage}</Text></View> : null}
    {record ? <>
      <View style={styles.card}><Text style={styles.title}>{record.displayName || record.email || record.uid}</Text><Text style={styles.meta}>{record.email || 'No email on profile'}</Text><Text style={styles.meta}>Role: {record.role}</Text>{record.deletedAt ? <Text style={styles.deletedMeta}>Soft-removed: {new Date(record.deletedAt).toLocaleString()}</Text> : null}<View style={styles.badgeRow}><View style={[styles.badge, { borderColor: badgeColor(record.role) }]}><Text style={[styles.badgeText, { color: badgeColor(record.role) }]}>{record.role}</Text></View><View style={[styles.badge, { borderColor: badgeColor(record.sellerStatus) }]}><Text style={[styles.badgeText, { color: badgeColor(record.sellerStatus) }]}>{record.sellerStatus}</Text></View>{isDeleted ? <View style={[styles.badge, { borderColor: '#B91C1C' }]}><Text style={[styles.badgeText, { color: '#B91C1C' }]}>deleted</Text></View> : null}</View></View>
      <View style={[styles.noticeCard, isDeleted && styles.noticeCardDanger]}><Text style={styles.noticeTitle}>{isDeleted ? 'Recovery scope' : 'Moderation scope'}</Text><Text style={styles.noticeText}>{isDeleted ? 'Restore uses the last moderation snapshot so the account and decks return to their previous moderation state.' : 'Admins can review seller status and remove accounts that clearly violate platform rules. Account roles stay read-only.'}</Text></View>
      {!isDeleted ? <View style={styles.section}><Text style={styles.sectionTitle}>Seller status</Text><View style={styles.actionRow}>{sellerStatuses.map((status) => <AnimatedPressable key={status} wrapperStyle={styles.actionWrap} style={({ pressed }) => [styles.actionButton, record.sellerStatus === status && styles.actionSelected, pressed && styles.buttonPressed, (saving || deleting || restoring) && styles.disabled]} disabled={saving || deleting || restoring} onPress={() => void applySellerStatus(status)}><Text style={[styles.actionText, record.sellerStatus === status && styles.actionTextSelected]}>{status}</Text></AnimatedPressable>)}</View></View> : null}
      <View style={styles.section}><Text style={styles.sectionTitle}>Moderation note</Text><Text style={styles.helperText}>Required for soft removal and restore. Keep it specific enough for audit review.</Text><TextInput value={reason} onChangeText={setReason} multiline style={styles.reasonInput} placeholder="Add a moderation reason" placeholderTextColor="#93A7BF" editable={!saving && !deleting && !restoring} /><Text style={[styles.reasonCount, !reasonValid && styles.reasonCountInvalid]}>{reason.trim().length}/{MIN_REASON_LENGTH} minimum</Text></View>
      <View style={styles.dangerSection}><Text style={styles.sectionTitle}>{isDeleted ? 'Recovery zone' : 'Danger zone'}</Text><Text style={styles.dangerCopy}>{isDeleted ? 'Use restore when the suspension or removal was resolved and the account should be active again.' : 'Use soft removal for severe abuse, spam, or account-level policy violations.'}</Text><AnimatedPressable style={({ pressed }) => [isDeleted ? styles.restoreButton : styles.deleteButton, pressed && styles.buttonPressed, (deleting || saving || restoring || (isSelf && !isDeleted) || !reasonValid) && styles.disabled]} disabled={deleting || saving || restoring || (isSelf && !isDeleted) || !reasonValid} onPress={isDeleted ? confirmRestore : confirmDelete}><Text style={styles.deleteButtonText}>{isDeleted ? restoring ? 'Restoring...' : 'Restore user' : isSelf ? 'Cannot delete your own account' : deleting ? 'Deleting...' : 'Soft-remove user'}</Text></AnimatedPressable></View>
      {saving || deleting || restoring ? <View style={styles.messageCard}><ActivityIndicator color="#0B2447" /><Text style={styles.messageText}>{restoring ? 'Restoring...' : deleting ? 'Deleting...' : 'Saving...'}</Text></View> : null}
    </> : null}
  </ScrollView></View>;
}

const styles = StyleSheet.create({ screen:{flex:1,backgroundColor:'#F4F1EA'}, loadingScreen:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:'#F4F1EA'}, content:{flex:1}, contentContainer:{padding:18,gap:14}, headerRow:{flexDirection:'row',alignItems:'center',gap:12}, iconButton:{width:44,height:44,borderRadius:16,alignItems:'center',justifyContent:'center',backgroundColor:'#FFFFFF'}, headerCopy:{flex:1}, headerEyebrow:{fontSize:12,fontFamily:Typography.rounded,color:'#6A83A0'}, headerTitle:{fontSize:20,fontFamily:Typography.roundedBold,color:'#17385E'}, headerSpacer:{width:44}, messageCard:{flexDirection:'row',alignItems:'center',gap:12,borderRadius:18,backgroundColor:'#FFFFFF',padding:14}, messageText:{fontSize:13,fontFamily:Typography.rounded,color:'#375175'}, errorCard:{borderRadius:18,backgroundColor:'#FEF2F2',padding:14,gap:4}, errorTitle:{fontSize:14,fontFamily:Typography.roundedBold,color:'#B91C1C'}, errorText:{fontSize:13,lineHeight:20,fontFamily:Typography.rounded,color:'#7F1D1D'}, card:{borderRadius:20,backgroundColor:'#FFFFFF',padding:16,gap:8}, title:{fontSize:18,fontFamily:Typography.roundedBold,color:'#17385E'}, meta:{fontSize:12,fontFamily:Typography.rounded,color:'#6A83A0'}, deletedMeta:{fontSize:12,fontFamily:Typography.roundedBold,color:'#B91C1C'}, badgeRow:{flexDirection:'row',gap:8,marginTop:4,flexWrap:'wrap'}, badge:{borderWidth:1,borderRadius:999,paddingHorizontal:10,paddingVertical:4}, badgeText:{fontSize:12,fontFamily:Typography.roundedBold,textTransform:'capitalize'}, noticeCard:{borderRadius:18,backgroundColor:'#FFF7ED',padding:14,gap:4}, noticeCardDanger:{backgroundColor:'#FEF2F2'}, noticeTitle:{fontSize:14,fontFamily:Typography.roundedBold,color:'#9A3412'}, noticeText:{fontSize:13,lineHeight:20,fontFamily:Typography.rounded,color:'#9A3412'}, section:{borderRadius:20,backgroundColor:'#FFFFFF',padding:16,gap:10}, dangerSection:{borderRadius:20,backgroundColor:'#FFFFFF',padding:16,gap:10,borderWidth:1,borderColor:'#FECACA'}, sectionTitle:{fontSize:14,fontFamily:Typography.roundedBold,color:'#17385E'}, actionRow:{flexDirection:'row',flexWrap:'wrap',gap:10}, actionWrap:{width:'48%'}, actionButton:{borderRadius:16,backgroundColor:'#F3F4F6',paddingVertical:12,alignItems:'center',justifyContent:'center'}, actionSelected:{backgroundColor:'#10233F'}, actionText:{fontSize:13,fontFamily:Typography.roundedBold,color:'#17385E',textTransform:'capitalize'}, actionTextSelected:{color:'#FFFFFF'}, helperText:{fontSize:13,lineHeight:20,fontFamily:Typography.rounded,color:'#6A83A0'}, reasonInput:{minHeight:108,borderRadius:18,backgroundColor:'#F4F8FC',paddingHorizontal:14,paddingVertical:12,fontSize:14,lineHeight:20,fontFamily:Typography.rounded,color:'#17385E',textAlignVertical:'top'}, reasonCount:{fontSize:12,fontFamily:Typography.roundedBold,color:'#6A83A0'}, reasonCountInvalid:{color:'#B91C1C'}, dangerCopy:{fontSize:13,lineHeight:20,fontFamily:Typography.rounded,color:'#7F1D1D'}, deleteButton:{borderRadius:16,backgroundColor:'#B91C1C',paddingVertical:12,alignItems:'center',justifyContent:'center'}, restoreButton:{borderRadius:16,backgroundColor:'#0B2447',paddingVertical:12,alignItems:'center',justifyContent:'center'}, deleteButtonText:{fontSize:13,fontFamily:Typography.roundedBold,color:'#FFFFFF'}, disabled:{opacity:0.6}, buttonPressed:{opacity:0.85} });
