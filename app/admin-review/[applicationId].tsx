import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import {
  getAdminSellerApplicationDetail,
  reviewAdminSellerApplication,
  type AdminSellerApplicationDetail,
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

function formatPayoutMethod(value: string) {
  return value === 'bank_account' ? 'Bank account' : 'PromptPay';
}

function getDocumentName(value: string) {
  if (!value) {
    return 'Uploaded document';
  }

  try {
    const decodedUrl = decodeURIComponent(value);
    const pathMatch = decodedUrl.match(/seller_applications\/[^/]+\/([^?]+)/);
    const fileName = pathMatch?.[1]?.split('?')[0] || '';

    return fileName || 'Uploaded document';
  } catch {
    return 'Uploaded document';
  }
}

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fieldCard}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={styles.fieldValue}>{value || '-'}</Text>
    </View>
  );
}

export default function AdminReviewDetailScreen() {
  const params = useLocalSearchParams<{ applicationId?: string }>();
  const applicationId = typeof params.applicationId === 'string' ? params.applicationId : '';
  const { authReady, user, profile } = useAuth();
  const [application, setApplication] = useState<AdminSellerApplicationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [reviewReason, setReviewReason] = useState('');
  const documentName = getDocumentName(application?.idDocumentUrl || '');

  const loadApplication = useCallback(async () => {
    if (!applicationId) {
      setApplication(null);
      setLoading(false);
      setErrorMessage('Missing application id.');
      return;
    }

    if (!user || profile?.role !== 'admin') {
      setApplication(null);
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const nextApplication = await getAdminSellerApplicationDetail(applicationId);
      setApplication(nextApplication);
      setReviewReason(nextApplication?.rejectionReason || '');
      setErrorMessage('');
    } catch (error) {
      setApplication(null);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to load seller application.');
    } finally {
      setLoading(false);
    }
  }, [applicationId, profile?.role, user]);

  useFocusEffect(
    useCallback(() => {
      void loadApplication();
    }, [loadApplication])
  );

  const handlePreview = useCallback(async () => {
    if (!application?.idDocumentUrl) {
      Alert.alert('Missing file', 'This application does not have an uploaded document.');
      return;
    }

    try {
      await WebBrowser.openBrowserAsync(application.idDocumentUrl);
    } catch (error) {
      Alert.alert('Unable to open file', error instanceof Error ? error.message : 'Please try again.');
    }
  }, [application?.idDocumentUrl]);

  const handleDecision = useCallback(
    async (action: 'approve' | 'reject') => {
      if (!application) {
        return;
      }

      if (action === 'reject' && !reviewReason.trim()) {
        Alert.alert('Add a rejection reason', 'Enter a short note before rejecting this application.');
        return;
      }

      setProcessing(true);

      try {
        await reviewAdminSellerApplication({
          applicationId: application.id,
          action,
          reviewReason: action === 'reject' ? reviewReason.trim() : undefined,
        });
        router.replace('/(admin)/reviews');
      } catch (error) {
        Alert.alert('Review failed', error instanceof Error ? error.message : 'Please try again.');
      } finally {
        setProcessing(false);
      }
    },
    [application, reviewReason]
  );

  if (!authReady) {
    return (
      <View style={styles.loadingScreen}>
        <StatusBar style="dark" />
        <Text style={styles.loadingText}>Loading document review...</Text>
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
            <Text style={styles.headerTitle}>Document Review</Text>
          </View>
        </View>

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color="#0B2447" />
            <Text style={styles.loadingCardText}>Loading application...</Text>
          </View>
        ) : null}

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

        {application ? (
          <>
            <View style={styles.summaryCard}>
              <View style={styles.summaryHead}>
                <View>
                  <Text style={styles.summaryName}>{application.fullName || 'Unnamed applicant'}</Text>
                  <Text style={styles.summaryMeta}>Submitted {formatDateTime(application.submittedAt)}</Text>
                </View>
                <Text
                  style={[
                    styles.statusBadge,
                    application.status === 'approved' && styles.statusApproved,
                    application.status === 'rejected' && styles.statusRejected,
                  ]}>
                  {application.status}
                </Text>
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Applicant Details</Text>
              <DetailField label="Full name" value={application.fullName} />
              <DetailField label="Phone" value={application.phone} />
              <DetailField label="Country" value={application.country} />
              <DetailField label="Date of birth" value={application.dateOfBirth} />
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Payout Details</Text>
              <DetailField label="Payout method" value={formatPayoutMethod(application.payoutMethod)} />
              <DetailField label="Account name" value={application.payoutAccountName} />
              <DetailField label="Account number" value={application.payoutAccountNumber} />
              <DetailField label="Bank code" value={application.payoutBankCode} />
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Business Details</Text>
              <DetailField label="Business name" value={application.businessName} />
              <DetailField label="Tax ID" value={application.taxId} />
              <View style={styles.noteCard}>
                <Text style={styles.fieldLabel}>Reviewer notes from applicant</Text>
                <Text style={styles.noteText}>{application.notes || 'No notes provided.'}</Text>
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Attached Document</Text>
              <AnimatedPressable
                style={({ pressed }) => [styles.documentCard, pressed && styles.buttonPressed]}
                onPress={() => {
                  void handlePreview();
                }}>
                <View style={styles.documentMeta}>
                  <View style={styles.documentIcon}>
                    <Ionicons
                      name={documentName.toLowerCase().endsWith('.pdf') ? 'document-text-outline' : 'image-outline'}
                      size={18}
                      color="#0A4D8C"
                    />
                  </View>
                  <View style={styles.documentTextWrap}>
                    <Text style={styles.documentName} numberOfLines={1}>
                      {documentName}
                    </Text>
                    <Text style={styles.documentHint}>Tap to open document</Text>
                  </View>
                </View>
                <Ionicons name="open-outline" size={18} color="#6A83A0" />
              </AnimatedPressable>
            </View>

            {application.status === 'pending' ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Decision</Text>
                <View style={styles.noteCard}>
                  <Text style={styles.fieldLabel}>Rejection reason</Text>
                  <TextInput
                    style={styles.reasonInput}
                    placeholder="Only required if rejecting"
                    placeholderTextColor="#87A0BE"
                    multiline
                    value={reviewReason}
                    onChangeText={setReviewReason}
                  />
                </View>
                <View style={styles.actionRow}>
                  <AnimatedPressable
                    wrapperStyle={styles.actionWrap}
                    style={({ pressed }) => [styles.rejectButton, pressed && styles.buttonPressed]}
                    onPress={() => {
                      void handleDecision('reject');
                    }}
                    disabled={processing}>
                    {processing ? <ActivityIndicator color="#B42318" /> : <Text style={styles.rejectButtonText}>Reject Application</Text>}
                  </AnimatedPressable>
                  <AnimatedPressable
                    wrapperStyle={styles.actionWrap}
                    style={({ pressed }) => [styles.approveButton, pressed && styles.buttonPressed]}
                    onPress={() => {
                      void handleDecision('approve');
                    }}
                    disabled={processing}>
                    {processing ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.approveButtonText}>Approve Application</Text>}
                  </AnimatedPressable>
                </View>
              </View>
            ) : (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Review Record</Text>
                <DetailField label="Reviewed at" value={formatDateTime(application.reviewedAt)} />
                <DetailField label="Reviewed by" value={application.reviewedBy} />
                <View style={styles.noteCard}>
                  <Text style={styles.fieldLabel}>Stored decision note</Text>
                  <Text style={styles.noteText}>{application.rejectionReason || 'No rejection note stored.'}</Text>
                </View>
              </View>
            )}
          </>
        ) : null}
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
  summaryCard: {
    borderRadius: 28,
    padding: 22,
    backgroundColor: '#FFFFFF',
    gap: 10,
  },
  summaryHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  summaryName: {
    fontSize: 24,
    lineHeight: 30,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  summaryMeta: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  statusBadge: {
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
  summaryCopy: {
    fontSize: 14,
    lineHeight: 21,
    fontFamily: Typography.rounded,
    color: '#4D7FB8',
  },
  section: {
    gap: 12,
  },
  sectionTitle: {
    fontSize: 20,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  fieldCard: {
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  fieldLabel: {
    fontSize: 11,
    fontFamily: Typography.roundedBold,
    color: '#6A83A0',
    textTransform: 'uppercase',
  },
  fieldValue: {
    marginTop: 6,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: Typography.rounded,
    color: '#17385E',
  },
  noteCard: {
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    padding: 16,
  },
  noteText: {
    marginTop: 6,
    fontSize: 15,
    lineHeight: 22,
    fontFamily: Typography.rounded,
    color: '#17385E',
  },
  documentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  documentMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 12,
  },
  documentIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF5FF',
  },
  documentTextWrap: {
    flex: 1,
  },
  documentName: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  documentHint: {
    marginTop: 2,
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  reasonInput: {
    minHeight: 90,
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: Typography.rounded,
    color: '#17385E',
    textAlignVertical: 'top',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
  },
  actionWrap: {
    flex: 1,
  },
  rejectButton: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#F0C2C2',
    backgroundColor: '#FFF5F5',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
  },
  rejectButtonText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#B42318',
  },
  approveButton: {
    borderRadius: 18,
    backgroundColor: '#0B2447',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
  },
  approveButtonText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  buttonPressed: {
    opacity: 0.92,
  },
});
