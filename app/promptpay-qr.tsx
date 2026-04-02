import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { promptPayRecipientId } from '@/lib/firebase';
import { formatPromptPayDisplay } from '@/lib/promptpay';
import { getLatestSlipSubmission, getTopUpSession, requestSlipVerification, submitTopUpSlip } from '@/lib/wallet';
import { useAuth } from '@/providers/auth-provider';

const QRCodeCore = require('qrcode/lib/core/qrcode');
const QR_CELL_SIZE = 8;
const QR_QUIET_ZONE = 4;

function PromptPayQrMatrix({ value }: { value: string }) {
  const qr = useMemo(
    () =>
      QRCodeCore.create(value, {
        errorCorrectionLevel: 'M',
      }),
    [value]
  );

  const size = qr.modules.size as number;
  const data = Array.from(qr.modules.data as ArrayLike<number>);
  const frameSize = (size + QR_QUIET_ZONE * 2) * QR_CELL_SIZE;

  return (
    <View
      style={[
        styles.qrMatrix,
        {
          width: frameSize,
          height: frameSize,
          padding: QR_QUIET_ZONE * QR_CELL_SIZE,
        },
      ]}>
      {Array.from({ length: size }, (_, rowIndex) => (
        <View key={`row-${rowIndex}`} style={styles.qrRow}>
          {Array.from({ length: size }, (_, colIndex) => {
            const dark = Boolean(data[rowIndex * size + colIndex]);

            return (
              <View
                key={`cell-${rowIndex}-${colIndex}`}
                style={[
                  styles.qrCell,
                  {
                    width: QR_CELL_SIZE,
                    height: QR_CELL_SIZE,
                    backgroundColor: dark ? '#0B2447' : '#FFFFFF',
                  },
                ]}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

function formatTimeRemaining(expiresAt?: Date | null) {
  if (!expiresAt) {
    return '00:00';
  }

  const remainingMs = expiresAt.getTime() - Date.now();
  const totalSeconds = Math.max(0, Math.floor(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export default function PromptPayQrScreen() {
  const params = useLocalSearchParams<{ sessionId?: string }>();
  const { user } = useAuth();
  const sessionId = typeof params.sessionId === 'string' ? params.sessionId : '';
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [session, setSession] = useState<Awaited<ReturnType<typeof getTopUpSession>>>(null);
  const [slipSubmission, setSlipSubmission] = useState<Awaited<ReturnType<typeof getLatestSlipSubmission>>>(null);
  const [now, setNow] = useState(() => Date.now());
  const [submittingSlip, setSubmittingSlip] = useState(false);
  const [slipMessage, setSlipMessage] = useState('');
  const hasShownPaidAlertRef = useRef(false);

  const loadSession = useCallback(async () => {
    if (!sessionId) {
      setErrorMessage('Missing session id.');
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const nextSession = await getTopUpSession(sessionId);
      setSession(nextSession);
      setErrorMessage(nextSession ? '' : 'Payment session was not found.');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to load PromptPay QR.');
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  const loadSlipSubmission = useCallback(async () => {
    if (!user || !sessionId) {
      setSlipSubmission(null);
      return;
    }

    try {
      const nextSlipSubmission = await getLatestSlipSubmission({
        userId: user.uid,
        sessionId,
      });
      setSlipSubmission(nextSlipSubmission);
    } catch {
      setSlipSubmission(null);
    }
  }, [sessionId, user]);

  useFocusEffect(
    useCallback(() => {
      void loadSession();
      void loadSlipSubmission();
    }, [loadSession, loadSlipSubmission])
  );

  useEffect(() => {
    if (!session?.expiresAt) {
      return;
    }

    setNow(Date.now());

    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => clearInterval(timer);
  }, [session?.expiresAt]);

  const timeRemaining = useMemo(() => formatTimeRemaining(session?.expiresAt), [now, session?.expiresAt]);
  const promptPayAccount = useMemo(() => formatPromptPayDisplay(promptPayRecipientId), []);

  useEffect(() => {
    if (!slipSubmission || ['paid', 'rejected', 'failed'].includes(slipSubmission.status)) {
      return;
    }

    const poller = setInterval(() => {
      void loadSlipSubmission();
    }, 5000);

    return () => clearInterval(poller);
  }, [loadSlipSubmission, slipSubmission]);

  useEffect(() => {
    if (slipSubmission?.status !== 'paid' || hasShownPaidAlertRef.current) {
      return;
    }

    hasShownPaidAlertRef.current = true;

    Alert.alert('Payment successful', 'Your payment was verified and your wallet balance has been updated.', [
      {
        text: 'OK',
        onPress: () => {
          router.replace('/(tabs)/wallet');
        },
      },
    ]);
  }, [slipSubmission?.status]);

  const uploadSelectedSlip = useCallback(
    async (asset: {
      uri: string;
      fileName?: string | null;
      mimeType?: string | null;
    }) => {
      if (!user || !session) {
        Alert.alert('Sign in required', 'Please sign in before uploading a payment slip.');
        return;
      }

      setSubmittingSlip(true);

      try {
        const submission = await submitTopUpSlip({
          userId: user.uid,
          sessionId: session.id,
          transactionId: session.transactionId,
          amount: session.amount,
          uri: asset.uri,
          fileName: asset.fileName ?? undefined,
          contentType: asset.mimeType ?? undefined,
        });

        setSlipMessage('Slip uploaded. Verification is starting...');
        const verificationResult = await requestSlipVerification(submission.id);
        await loadSlipSubmission();
        setSlipMessage(
          verificationResult.status === 'paid'
            ? 'Slip verified and wallet credited successfully.'
            : verificationResult.reviewReason || 'Slip uploaded. Verification is now pending.'
        );
      } catch (error) {
        Alert.alert('Upload failed', error instanceof Error ? error.message : 'Please try again.');
      } finally {
        setSubmittingSlip(false);
      }
    },
    [loadSlipSubmission, session, user]
  );

  const pickSlipFromLibrary = useCallback(async () => {
    if (!user || !session) {
      Alert.alert('Sign in required', 'Please sign in before uploading a payment slip.');
      return;
    }

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert('Permission required', 'Allow photo library access to upload your transfer slip.');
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
    await uploadSelectedSlip({
      uri: asset.uri,
      fileName: asset.fileName,
      mimeType: asset.mimeType,
    });
  }, [session, uploadSelectedSlip, user]);

  const pickSlipFromFiles = useCallback(async () => {
    if (!user || !session) {
      Alert.alert('Sign in required', 'Please sign in before uploading a payment slip.');
      return;
    }

    const result = await DocumentPicker.getDocumentAsync({
      type: 'image/*',
      multiple: false,
      copyToCacheDirectory: true,
    });

    if (result.canceled || !result.assets[0]) {
      return;
    }

    const asset = result.assets[0];
    await uploadSelectedSlip({
      uri: asset.uri,
      fileName: asset.name,
      mimeType: asset.mimeType,
    });
  }, [session, uploadSelectedSlip, user]);

  const handleOpenUploadOptions = useCallback(() => {
    if (submittingSlip) {
      return;
    }

    Alert.alert('Upload Slip', 'Choose how you want to upload your transfer slip.', [
      {
        text: 'Open Album',
        onPress: () => {
          void pickSlipFromLibrary();
        },
      },
      {
        text: 'Choose File',
        onPress: () => {
          void pickSlipFromFiles();
        },
      },
      {
        text: 'Cancel',
        style: 'cancel',
      },
    ]);
  }, [pickSlipFromFiles, pickSlipFromLibrary, submittingSlip]);

  const handleRefreshPaymentStatus = useCallback(async () => {
    await loadSession();
    await loadSlipSubmission();

    if (!slipSubmission) {
      return;
    }

    if (['uploaded', 'processing', 'pending_review', 'paid'].includes(slipSubmission.status)) {
      try {
        const verificationResult = await requestSlipVerification(slipSubmission.id);
        await loadSlipSubmission();
        if (verificationResult.reviewReason) {
          setSlipMessage(verificationResult.reviewReason);
        }
      } catch (error) {
        setSlipMessage(error instanceof Error ? error.message : 'Unable to refresh payment verification.');
      }
    }
  }, [loadSession, loadSlipSubmission, slipSubmission]);

  if (loading) {
    return (
      <View style={styles.loadingScreen}>
        <StatusBar style="dark" />
        <ActivityIndicator size="large" color="#0B2447" />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <AnimatedPressable
            style={({ pressed }) => [styles.backButton, pressed && styles.buttonPressed]}
            onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={22} color="#374151" />
          </AnimatedPressable>
          <Text style={styles.headerTitle}>PromptPay QR</Text>
          <View style={styles.headerSpacer} />
        </View>

        {!session ? (
          <View style={styles.messageCard}>
            <Text style={styles.messageTitle}>Unable to show QR</Text>
            <Text style={styles.messageCopy}>{errorMessage || 'PromptPay session is missing.'}</Text>
          </View>
        ) : (
          <>
            <View style={styles.heroCard}>
              <Text style={styles.eyebrow}>Order ID</Text>
              <Text style={styles.orderValue}>{session.providerOrderId || session.id}</Text>
              <Text style={styles.amountValue}>{session.amount.toFixed(2)} THB</Text>
              <Text style={styles.timerValue}>Time remaining {timeRemaining}</Text>
              <Text style={styles.receiverValue}>Receiver {promptPayAccount}</Text>
            </View>

            <View style={styles.qrCard}>
              <View style={styles.qrPlaceholder}>
                {session?.qrPayload ? (
                  <PromptPayQrMatrix value={session.qrPayload} />
                ) : (
                  <Ionicons name="qr-code-outline" size={84} color="#0A4D8C" />
                )}
              </View>
            </View>

            <AnimatedPressable
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.buttonPressed]}
              onPress={() => void handleRefreshPaymentStatus()}>
              <Text style={styles.secondaryButtonText}>Refresh Payment Status</Text>
            </AnimatedPressable>

            <AnimatedPressable
              style={({ pressed }) => [
                styles.uploadDropzone,
                submittingSlip && styles.disabledButton,
                pressed && styles.buttonPressed,
              ]}
              onPress={handleOpenUploadOptions}
              disabled={submittingSlip}>
              <View style={styles.uploadIconWrap}>
                <Ionicons
                  name={submittingSlip ? 'time-outline' : 'cloud-upload-outline'}
                  size={28}
                  color="#1D4ED8"
                />
              </View>
              <Text style={styles.uploadTitle}>
                {submittingSlip ? 'Uploading slip...' : 'Drag Slip To Emulator'}
              </Text>
              <Text style={styles.uploadCopy}>
                Import the image into the emulator first, or tap here to open Album or Files.
              </Text>
              <View style={styles.uploadPill}>
                <Ionicons name="folder-open-outline" size={16} color="#1D4ED8" />
                <Text style={styles.uploadPillText}>Open Album or Files</Text>
              </View>
            </AnimatedPressable>

            {slipSubmission ? (
              <View style={styles.statusCard}>
                <Text style={styles.statusTitle}>Slip Status</Text>
                <Text style={styles.statusValue}>{slipSubmission.status.replace(/_/g, ' ')}</Text>
                {slipSubmission.reviewReason ? (
                  <Text style={styles.statusReason}>{slipSubmission.reviewReason}</Text>
                ) : null}
              </View>
            ) : null}

            {slipMessage ? <Text style={styles.slipMessage}>{slipMessage}</Text> : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3F4F6',
  },
  screen: {
    flex: 1,
    backgroundColor: '#F3F4F6',
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 32,
    gap: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  headerTitle: {
    flex: 1,
    fontSize: 20,
    textAlign: 'center',
    fontFamily: Typography.roundedBold,
    color: '#111827',
  },
  headerSpacer: {
    width: 40,
    height: 40,
  },
  heroCard: {
    alignItems: 'center',
    borderRadius: 28,
    padding: 24,
    backgroundColor: '#1D9BF0',
  },
  eyebrow: {
    fontSize: 12,
    letterSpacing: 1.3,
    textTransform: 'uppercase',
    fontFamily: Typography.roundedBold,
    color: '#DFF1FF',
  },
  orderValue: {
    marginTop: 10,
    fontSize: 16,
    fontFamily: Typography.rounded,
    color: '#EAF6FF',
  },
  amountValue: {
    marginTop: 28,
    fontSize: 34,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  timerValue: {
    marginTop: 18,
    fontSize: 16,
    fontFamily: Typography.rounded,
    color: '#EAF6FF',
  },
  receiverValue: {
    marginTop: 8,
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  qrCard: {
    alignItems: 'center',
    borderRadius: 28,
    padding: 22,
    backgroundColor: '#FFFFFF',
  },
  qrPlaceholder: {
    minWidth: 240,
    minHeight: 240,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EEF6FF',
    padding: 12,
  },
  qrMatrix: {
    backgroundColor: '#FFFFFF',
  },
  qrRow: {
    flexDirection: 'row',
  },
  qrCell: {},
  secondaryButton: {
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    backgroundColor: '#0B2447',
  },
  secondaryButtonText: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  uploadDropzone: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderRadius: 28,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#B9DAFF',
    paddingHorizontal: 22,
    paddingVertical: 24,
    backgroundColor: '#F8FBFF',
  },
  uploadIconWrap: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF4FF',
  },
  uploadTitle: {
    fontSize: 18,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  uploadCopy: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  uploadPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#EAF4FF',
  },
  uploadPillText: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
    color: '#1D4ED8',
  },
  slipMessage: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    fontFamily: Typography.rounded,
    color: '#0F766E',
  },
  statusCard: {
    borderRadius: 24,
    padding: 18,
    gap: 6,
    backgroundColor: '#FFFFFF',
  },
  statusTitle: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  statusValue: {
    fontSize: 15,
    textTransform: 'capitalize',
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  statusReason: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  messageCard: {
    borderRadius: 24,
    padding: 18,
    backgroundColor: '#FFFFFF',
  },
  messageTitle: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  messageCopy: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  disabledButton: {
    opacity: 0.6,
  },
  buttonPressed: {
    opacity: 0.9,
  },
});
