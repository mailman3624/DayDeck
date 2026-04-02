import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import {
  getAdminWithdrawalRequestDetail,
  reviewAdminWithdrawalRequest,
  uploadAdminWithdrawalReceipt,
  type AdminWithdrawalRequestDetail,
} from '@/lib/admin';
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

function getReceiptFileName(receiptUrl: string) {
  if (!receiptUrl) {
    return '';
  }

  const cleanUrl = receiptUrl.split('?')[0] || receiptUrl;
  const decoded = decodeURIComponent(cleanUrl);
  const segments = decoded.split('/');
  return segments[segments.length - 1] || 'Uploaded receipt';
}

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fieldCard}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={styles.fieldValue}>{value || '-'}</Text>
    </View>
  );
}

export default function AdminWithdrawalDetailScreen() {
  const params = useLocalSearchParams<{ requestId?: string }>();
  const requestId = typeof params.requestId === 'string' ? params.requestId : '';
  const { authReady, user, profile } = useAuth();
  const [request, setRequest] = useState<AdminWithdrawalRequestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [reviewReason, setReviewReason] = useState('');

  const loadRequest = useCallback(async () => {
    if (!requestId) {
      setLoading(false);
      setErrorMessage('Missing withdrawal request id.');
      return;
    }

    if (!user || profile?.role !== 'admin') {
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const nextRequest = await getAdminWithdrawalRequestDetail(requestId);
      setRequest(nextRequest);
      setReviewReason(nextRequest?.rejectionReason || '');
      setErrorMessage('');
    } catch (error) {
      setRequest(null);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to load withdrawal request.');
    } finally {
      setLoading(false);
    }
  }, [profile?.role, requestId, user]);

  useFocusEffect(
    useCallback(() => {
      void loadRequest();
    }, [loadRequest])
  );

  const openReceipt = useCallback(async () => {
    if (!request?.receiptUrl) {
      return;
    }

    try {
      await Linking.openURL(request.receiptUrl);
    } catch {
      Alert.alert('Unable to open receipt', 'Please try again.');
    }
  }, [request?.receiptUrl]);

  const uploadSelectedReceipt = useCallback(
    async (params: { uri: string; fileName?: string; mimeType?: string }) => {
      if (!user || !request) {
        return;
      }

      setUploadingReceipt(true);

      try {
        const result = await uploadAdminWithdrawalReceipt({
          adminUid: user.uid,
          requestId: request.id,
          uri: params.uri,
          fileName: params.fileName,
          contentType: params.mimeType,
        });

        setRequest((current) => (current ? { ...current, receiptUrl: result.downloadUrl } : current));
        setErrorMessage('');
      } catch (error) {
        Alert.alert('Upload failed', error instanceof Error ? error.message : 'Please try again.');
      } finally {
        setUploadingReceipt(false);
      }
    },
    [request, user]
  );

  const pickReceiptFromLibrary = useCallback(async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert('Permission required', 'Allow photo library access to upload the transfer receipt.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 1,
    });

    if (result.canceled || !result.assets[0]) {
      return;
    }

    const asset = result.assets[0];
    await uploadSelectedReceipt({
      uri: asset.uri,
      fileName: asset.fileName || 'receipt.jpg',
      mimeType: asset.mimeType || 'image/jpeg',
    });
  }, [uploadSelectedReceipt]);

  const pickReceiptFromFiles = useCallback(async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['image/*', 'application/pdf'],
      multiple: false,
      copyToCacheDirectory: true,
    });

    if (result.canceled || !result.assets[0]) {
      return;
    }

    const asset = result.assets[0];
    await uploadSelectedReceipt({
      uri: asset.uri,
      fileName: asset.name,
      mimeType: asset.mimeType || undefined,
    });
  }, [uploadSelectedReceipt]);

  const openReceiptUploadChooser = useCallback(() => {
    if (uploadingReceipt || processing || request?.status === 'paid') {
      return;
    }

    Alert.alert('Upload transfer receipt', 'Choose how you want to attach the payout proof.', [
      {
        text: 'Open Album',
        onPress: () => {
          void pickReceiptFromLibrary();
        },
      },
      {
        text: 'Choose File',
        onPress: () => {
          void pickReceiptFromFiles();
        },
      },
      {
        text: 'Cancel',
        style: 'cancel',
      },
    ]);
  }, [pickReceiptFromFiles, pickReceiptFromLibrary, processing, request?.status, uploadingReceipt]);

  const handleAction = useCallback(
    async (action: 'approve' | 'reject' | 'mark_paid') => {
      if (!request) {
        return;
      }

      if (action === 'reject' && !reviewReason.trim()) {
        Alert.alert('Add a rejection reason', 'Enter a short note before rejecting this withdrawal.');
        return;
      }

      if (action === 'mark_paid' && !request.receiptUrl) {
        Alert.alert('Upload receipt first', 'Attach the transfer receipt before marking this withdrawal as paid.');
        return;
      }

      setProcessing(true);

      try {
        await reviewAdminWithdrawalRequest({
          requestId: request.id,
          action,
          reviewReason: action === 'reject' ? reviewReason.trim() : undefined,
          receiptUrl: action === 'mark_paid' ? request.receiptUrl : undefined,
        });
        router.replace('/admin-withdrawals');
      } catch (error) {
        Alert.alert('Withdrawal review failed', error instanceof Error ? error.message : 'Please try again.');
      } finally {
        setProcessing(false);
      }
    },
    [request, reviewReason]
  );

  if (!authReady) {
    return (
      <View style={styles.loadingScreen}>
        <StatusBar style="dark" />
        <Text style={styles.loadingText}>Loading withdrawal review...</Text>
      </View>
    );
  }

  if (!user) {
    return <Redirect href="/login" />;
  }

  if (profile?.role !== 'admin') {
    return <Redirect href="/profile" />;
  }

  const receiptFileName = getReceiptFileName(request?.receiptUrl || '');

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
            <Text style={styles.headerTitle}>Withdrawal Review</Text>
          </View>
        </View>

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color="#0B2447" />
            <Text style={styles.loadingCardText}>Loading request...</Text>
          </View>
        ) : null}

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

        {request ? (
          <>
            <View style={styles.summaryCard}>
              <View style={styles.summaryHead}>
                <View>
                  <Text style={styles.summaryAmount}>{formatMoney(request.amount, request.currency)}</Text>
                  <Text style={styles.summaryMeta}>Requested {formatDateTime(request.createdAt)}</Text>
                </View>
                <Text style={[styles.statusBadge, request.status === 'paid' && styles.statusPaid, request.status === 'rejected' && styles.statusRejected]}>{request.status}</Text>
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Recipient</Text>
              <DetailField label="User ID" value={request.userId} />
              <DetailField label="Payout method" value={formatPayoutMethod(request.payoutMethod)} />
              <DetailField label="Account name" value={request.accountName} />
              <DetailField label="Account number" value={request.accountNumber} />
              <DetailField label="Bank code" value={request.bankCode} />
              <DetailField label="Wallet transaction" value={request.transactionId} />
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Transfer Receipt</Text>
              {request.receiptUrl ? (
                <AnimatedPressable style={({ pressed }) => [styles.fileRow, pressed && styles.buttonPressed]} onPress={() => { void openReceipt(); }}>
                  <View style={styles.fileIconWrap}>
                    <Ionicons name="document-outline" size={18} color="#2563EB" />
                  </View>
                  <View style={styles.fileBody}>
                    <Text style={styles.fileName}>{receiptFileName || 'Uploaded receipt'}</Text>
                    <Text style={styles.fileHint}>Tap to open transfer proof</Text>
                  </View>
                  <Ionicons name="open-outline" size={18} color="#6A83A0" />
                </AnimatedPressable>
              ) : (
                <View style={styles.noteCard}>
                  <Text style={styles.noteText}>No transfer receipt attached yet.</Text>
                </View>
              )}

              {request.status !== 'paid' ? (
                <AnimatedPressable style={({ pressed }) => [styles.secondaryButton, pressed && styles.buttonPressed]} onPress={openReceiptUploadChooser} disabled={uploadingReceipt || processing}>
                  {uploadingReceipt ? <ActivityIndicator color="#0A4D8C" /> : <Text style={styles.secondaryButtonText}>{request.receiptUrl ? 'Replace Receipt' : 'Upload Receipt'}</Text>}
                </AnimatedPressable>
              ) : null}
            </View>

            {request.status === 'pending' ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Decision</Text>
                <View style={styles.noteCard}>
                  <Text style={styles.fieldLabel}>Rejection reason</Text>
                  <TextInput
                    style={styles.reasonInput}
                    placeholder="Required if rejecting"
                    placeholderTextColor="#87A0BE"
                    multiline
                    value={reviewReason}
                    onChangeText={setReviewReason}
                  />
                </View>
                <View style={styles.actionRow}>
                  <AnimatedPressable wrapperStyle={styles.actionWrap} style={({ pressed }) => [styles.rejectButton, pressed && styles.buttonPressed]} onPress={() => { void handleAction('reject'); }} disabled={processing || uploadingReceipt}>
                    {processing ? <ActivityIndicator color="#B42318" /> : <Text style={styles.rejectButtonText}>Reject</Text>}
                  </AnimatedPressable>
                  <AnimatedPressable wrapperStyle={styles.actionWrap} style={({ pressed }) => [styles.approveButton, pressed && styles.buttonPressed]} onPress={() => { void handleAction('approve'); }} disabled={processing || uploadingReceipt}>
                    {processing ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.approveButtonText}>Approve</Text>}
                  </AnimatedPressable>
                </View>
              </View>
            ) : null}

            {request.status === 'approved' ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Release Funds</Text>
                <View style={styles.noteCard}>
                  <Text style={styles.noteText}>Complete the transfer outside the app, upload the receipt, then close this payout as paid.</Text>
                </View>
                <AnimatedPressable style={({ pressed }) => [styles.approveButton, (!request.receiptUrl || uploadingReceipt) && styles.buttonDisabled, pressed && styles.buttonPressed]} onPress={() => { void handleAction('mark_paid'); }} disabled={processing || uploadingReceipt || !request.receiptUrl}>
                  {processing ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.approveButtonText}>Mark as Paid</Text>}
                </AnimatedPressable>
              </View>
            ) : null}

            {request.status !== 'pending' ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Review Record</Text>
                <DetailField label="Reviewed by" value={request.reviewedBy} />
                <DetailField label="Reviewed at" value={formatDateTime(request.reviewedAt)} />
                <DetailField label="Paid at" value={formatDateTime(request.paidAt)} />
                <View style={styles.noteCard}>
                  <Text style={styles.fieldLabel}>Decision note</Text>
                  <Text style={styles.noteText}>{request.rejectionReason || 'No decision note stored.'}</Text>
                </View>
              </View>
            ) : null}
          </>
        ) : null}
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
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EAF5FF' },
  headerBody: { flex: 1 },
  headerEyebrow: { fontSize: 12, letterSpacing: 1.2, fontFamily: Typography.roundedBold, color: '#6A83A0', textTransform: 'uppercase' },
  headerTitle: { marginTop: 4, fontSize: 26, fontFamily: Typography.roundedBold, color: '#0B2447' },
  loadingCard: { borderRadius: 24, padding: 18, alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#FFFFFF' },
  loadingCardText: { fontSize: 13, fontFamily: Typography.rounded, color: '#6F8CAB' },
  errorText: { fontSize: 13, lineHeight: 19, fontFamily: Typography.rounded, color: '#B42318' },
  summaryCard: { borderRadius: 28, padding: 22, backgroundColor: '#FFFFFF' },
  summaryHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  summaryAmount: { fontSize: 28, fontFamily: Typography.roundedBold, color: '#17385E' },
  summaryMeta: { marginTop: 6, fontSize: 13, lineHeight: 19, fontFamily: Typography.rounded, color: '#6F8CAB' },
  statusBadge: { fontSize: 12, fontFamily: Typography.roundedBold, color: '#D97706', textTransform: 'capitalize' },
  statusPaid: { color: '#059669' },
  statusRejected: { color: '#DC2626' },
  section: { gap: 12 },
  sectionTitle: { fontSize: 20, fontFamily: Typography.roundedBold, color: '#0B2447' },
  fieldCard: { borderRadius: 18, backgroundColor: '#FFFFFF', paddingHorizontal: 16, paddingVertical: 14 },
  fieldLabel: { fontSize: 11, fontFamily: Typography.roundedBold, color: '#6A83A0', textTransform: 'uppercase' },
  fieldValue: { marginTop: 6, fontSize: 15, lineHeight: 21, fontFamily: Typography.rounded, color: '#17385E' },
  noteCard: { borderRadius: 18, backgroundColor: '#FFFFFF', padding: 16 },
  noteText: { marginTop: 6, fontSize: 15, lineHeight: 22, fontFamily: Typography.rounded, color: '#17385E' },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, backgroundColor: '#FFFFFF', padding: 16 },
  fileIconWrap: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EAF5FF' },
  fileBody: { flex: 1 },
  fileName: { fontSize: 14, fontFamily: Typography.roundedBold, color: '#17385E' },
  fileHint: { marginTop: 4, fontSize: 12, lineHeight: 18, fontFamily: Typography.rounded, color: '#6F8CAB' },
  reasonInput: { minHeight: 90, marginTop: 8, fontSize: 14, lineHeight: 20, fontFamily: Typography.rounded, color: '#17385E', textAlignVertical: 'top' },
  secondaryButton: { borderRadius: 18, borderWidth: 1, borderColor: '#BCD6F2', backgroundColor: '#EAF5FF', alignItems: 'center', justifyContent: 'center', paddingVertical: 16 },
  secondaryButtonText: { fontSize: 14, fontFamily: Typography.roundedBold, color: '#0A4D8C' },
  actionRow: { flexDirection: 'row', gap: 12 },
  actionWrap: { flex: 1 },
  rejectButton: { borderRadius: 18, borderWidth: 1, borderColor: '#F0C2C2', backgroundColor: '#FFF5F5', alignItems: 'center', justifyContent: 'center', paddingVertical: 16 },
  rejectButtonText: { fontSize: 14, fontFamily: Typography.roundedBold, color: '#B42318' },
  approveButton: { borderRadius: 18, backgroundColor: '#0B2447', alignItems: 'center', justifyContent: 'center', paddingVertical: 16 },
  approveButtonText: { fontSize: 14, fontFamily: Typography.roundedBold, color: '#FFFFFF' },
  buttonDisabled: { opacity: 0.45 },
  buttonPressed: { opacity: 0.92 },
});
