import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Redirect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import {
  getAdminSlipSubmissions,
  reviewAdminSlipSubmission,
  type AdminSlipSubmissionDetail,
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

function formatAmount(value: number | null) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '-';
  }

  return value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function AdminSlipReviewsScreen() {
  const { authReady, user, profile } = useAuth();
  const [submissions, setSubmissions] = useState<AdminSlipSubmissionDetail[]>([]);
  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const loadSubmissions = useCallback(async () => {
    if (!user || profile?.role !== 'admin') {
      setSubmissions([]);
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const nextSubmissions = await getAdminSlipSubmissions();
      setSubmissions(nextSubmissions);
      setErrorMessage('');
    } catch (error) {
      setSubmissions([]);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to load slip review queue.');
    } finally {
      setLoading(false);
    }
  }, [profile?.role, user]);

  useFocusEffect(
    useCallback(() => {
      void loadSubmissions();
    }, [loadSubmissions])
  );

  const setReason = useCallback((submissionId: string, value: string) => {
    setReviewReasons((current) => ({
      ...current,
      [submissionId]: value,
    }));
  }, []);

  const handlePreview = useCallback(async (submission: AdminSlipSubmissionDetail) => {
    if (!submission.imageUrl) {
      Alert.alert('Missing file', 'This slip submission does not have an uploaded image.');
      return;
    }

    try {
      await WebBrowser.openBrowserAsync(submission.imageUrl);
    } catch (error) {
      Alert.alert('Unable to open file', error instanceof Error ? error.message : 'Please try again.');
    }
  }, []);

  const handleDecision = useCallback(
    async (submission: AdminSlipSubmissionDetail, action: 'approve' | 'reject') => {
      const reviewReason = ((reviewReasons[submission.id] || submission.reviewReason) ?? '').trim();

      if (action === 'reject' && !reviewReason) {
        Alert.alert('Add a rejection note', 'Enter a short note before rejecting this slip.');
        return;
      }

      setProcessingId(submission.id);

      try {
        await reviewAdminSlipSubmission({
          submissionId: submission.id,
          action,
          reviewReason: action === 'reject' ? reviewReason : undefined,
        });
        setReviewReasons((current) => {
          const next = { ...current };
          delete next[submission.id];
          return next;
        });
        await loadSubmissions();
      } catch (error) {
        const errorCode =
          typeof error === 'object' && error && 'code' in error ? String((error as { code?: string }).code || '') : '';
        const causeCode =
          typeof error === 'object' && error && 'cause' in error && (error as { cause?: any }).cause
            ? String(((error as { cause?: any }).cause?.code as string) || '')
            : '';
        const causeMessage =
          typeof error === 'object' && error && 'cause' in error && (error as { cause?: any }).cause
            ? String(((error as { cause?: any }).cause?.message as string) || '')
            : '';
        const message = error instanceof Error ? error.message : 'Please try again.';

        console.warn('reviewAdminSlipSubmission failed', { errorCode, causeCode, causeMessage, message, error });

        const codeLabel = errorCode || causeCode;
        Alert.alert('Review failed', codeLabel ? `${message}\n\n(${codeLabel})` : message);
      } finally {
        setProcessingId('');
      }
    },
    [loadSubmissions, reviewReasons]
  );

  if (!authReady) {
    return (
      <View style={styles.loadingScreen}>
        <StatusBar style="dark" />
        <Text style={styles.loadingText}>Loading slip review queue...</Text>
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
          <Text style={styles.headerEyebrow}>Admin Mode</Text>
          <Text style={styles.headerTitle}>Slip Reviews</Text>
          <Text style={styles.headerCopy}>Review transfer proof that needs manual confirmation before crediting the wallet.</Text>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroStat}>
            <Text style={styles.heroValue}>{submissions.length}</Text>
            <Text style={styles.heroLabel}>Pending review</Text>
          </View>
          <Text style={styles.heroNote}>Approve valid slips to mark the related top-up as paid, or reject with a note if the proof is invalid.</Text>
        </View>

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color="#0B2447" />
            <Text style={styles.loadingCardText}>Loading slip submissions...</Text>
          </View>
        ) : null}

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

        {!loading && !submissions.length ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No slip reviews waiting</Text>
            <Text style={styles.emptyCopy}>The live slip review queue is empty right now.</Text>
          </View>
        ) : null}

        {submissions.map((submission) => {
          const reviewReason = reviewReasons[submission.id] || submission.reviewReason || '';
          const isProcessing = processingId === submission.id;

          return (
            <View key={submission.id} style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.cardHeaderBody}>
                  <Text style={styles.cardTitle}>{submission.fileName || 'Uploaded slip'}</Text>
                  <Text style={styles.cardMeta}>Submitted {formatDateTime(submission.createdAt)}</Text>
                </View>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>Manual review</Text>
                </View>
              </View>

              <View style={styles.metricRow}>
                <View style={styles.metricCard}>
                  <Text style={styles.metricLabel}>Requested</Text>
                  <Text style={styles.metricValue}>{formatAmount(submission.amount)}</Text>
                </View>
                <View style={styles.metricCard}>
                  <Text style={styles.metricLabel}>OCR amount</Text>
                  <Text style={styles.metricValue}>{formatAmount(submission.ocrAmount)}</Text>
                </View>
                <View style={styles.metricCard}>
                  <Text style={styles.metricLabel}>Confidence</Text>
                  <Text style={styles.metricValue}>{Math.round(submission.confidence * 100)}%</Text>
                </View>
              </View>

              <View style={styles.infoBlock}>
                <Text style={styles.infoLabel}>Reference</Text>
                <Text style={styles.infoValue}>{submission.ocrReference || '-'}</Text>
              </View>
              <View style={styles.infoBlock}>
                <Text style={styles.infoLabel}>Receiver</Text>
                <Text style={styles.infoValue}>{submission.ocrReceiver || '-'}</Text>
              </View>
              <View style={styles.infoBlock}>
                <Text style={styles.infoLabel}>Auto-review note</Text>
                <Text style={styles.infoValue}>{submission.reviewReason || 'No auto-review note.'}</Text>
              </View>

              <AnimatedPressable
                style={({ pressed }) => [styles.previewButton, pressed && styles.buttonPressed]}
                onPress={() => {
                  void handlePreview(submission);
                }}>
                <Ionicons name="image-outline" size={18} color="#2563EB" />
                <Text style={styles.previewButtonText}>Open uploaded slip</Text>
              </AnimatedPressable>

              <TextInput
                value={reviewReason}
                onChangeText={(value) => setReason(submission.id, value)}
                placeholder="Required if rejecting"
                placeholderTextColor="#87A0BE"
                style={styles.reasonInput}
                editable={!isProcessing}
              />

              <View style={styles.actionRow}>
                <AnimatedPressable
                  wrapperStyle={styles.actionWrap}
                  style={({ pressed }) => [styles.rejectButton, pressed && styles.buttonPressed, isProcessing && styles.buttonDisabled]}
                  onPress={() => {
                    void handleDecision(submission, 'reject');
                  }}
                  disabled={isProcessing}>
                  <Text style={styles.rejectButtonText}>{isProcessing ? 'Working...' : 'Reject'}</Text>
                </AnimatedPressable>
                <AnimatedPressable
                  wrapperStyle={styles.actionWrap}
                  style={({ pressed }) => [styles.approveButton, pressed && styles.buttonPressed, isProcessing && styles.buttonDisabled]}
                  onPress={() => {
                    void handleDecision(submission, 'approve');
                  }}
                  disabled={isProcessing}>
                  <Text style={styles.approveButtonText}>{isProcessing ? 'Working...' : 'Approve'}</Text>
                </AnimatedPressable>
              </View>
            </View>
          );
        })}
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
    gap: 16,
  },
  header: {
    gap: 6,
  },
  headerEyebrow: {
    fontSize: 12,
    letterSpacing: 1.2,
    fontFamily: Typography.roundedBold,
    color: '#6A83A0',
    textTransform: 'uppercase',
  },
  headerTitle: {
    fontSize: 28,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  headerCopy: {
    fontSize: 14,
    lineHeight: 21,
    fontFamily: Typography.rounded,
    color: '#5B7CA2',
  },
  heroCard: {
    borderRadius: 28,
    padding: 20,
    backgroundColor: '#EEF6FF',
    gap: 10,
  },
  heroStat: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
  },
  heroValue: {
    fontSize: 30,
    fontFamily: Typography.roundedBold,
    color: '#2563EB',
  },
  heroLabel: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  heroNote: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#4D7FB8',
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
  emptyCard: {
    borderRadius: 24,
    padding: 18,
    backgroundColor: '#FFFFFF',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 17,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  emptyCopy: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  card: {
    borderRadius: 24,
    padding: 18,
    backgroundColor: '#FFFFFF',
    gap: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  cardHeaderBody: {
    flex: 1,
    gap: 4,
  },
  cardTitle: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  cardMeta: {
    fontSize: 12,
    lineHeight: 18,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#EAF5FF',
  },
  badgeText: {
    fontSize: 11,
    fontFamily: Typography.roundedBold,
    color: '#2563EB',
  },
  metricRow: {
    flexDirection: 'row',
    gap: 10,
  },
  metricCard: {
    flex: 1,
    borderRadius: 18,
    padding: 12,
    backgroundColor: '#F4F8FC',
    gap: 4,
  },
  metricLabel: {
    fontSize: 11,
    fontFamily: Typography.roundedBold,
    color: '#6A83A0',
    textTransform: 'uppercase',
  },
  metricValue: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  infoBlock: {
    gap: 4,
  },
  infoLabel: {
    fontSize: 11,
    fontFamily: Typography.roundedBold,
    color: '#6A83A0',
    textTransform: 'uppercase',
  },
  infoValue: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#17385E',
  },
  previewButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 16,
    paddingVertical: 14,
    backgroundColor: '#EEF6FF',
  },
  previewButtonText: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
    color: '#2563EB',
  },
  reasonInput: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#D5E3F3',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    fontFamily: Typography.rounded,
    color: '#17385E',
    backgroundColor: '#FDFEFF',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionWrap: {
    flex: 1,
  },
  rejectButton: {
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
  },
  rejectButtonText: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
    color: '#DC2626',
  },
  approveButton: {
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: '#DCFCE7',
  },
  approveButtonText: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
    color: '#059669',
  },
  buttonPressed: {
    opacity: 0.92,
  },
  buttonDisabled: {
    opacity: 0.55,
  },
});
