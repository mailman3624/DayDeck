import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import * as WebBrowser from 'expo-web-browser';
import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import {
  createSellerApplication,
  getLatestSellerApplication,
  SellerApplicationRecord,
  SellerPayoutMethod,
  deleteSellerDocument,
  uploadSellerDocument,
} from '@/lib/seller-applications';
import { useAuth } from '@/providers/auth-provider';

function formatApplicationDate(value?: Date | null) {
  if (!value) {
    return 'Not submitted yet';
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Bangkok',
  }).format(value);
}

function parseStoredDate(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
  }

  return null;
}

function toStoredDateOfBirth(value: Date | null) {
  if (!value) {
    return '';
  }

  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatBirthDate(value: Date | null) {
  if (!value) {
    return '';
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(value);
}

function DateSelect({
  label,
  value,
  placeholder,
  disabled,
  onPress,
}: {
  label: string;
  value: string;
  placeholder: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <AnimatedPressable
      wrapperStyle={styles.dateSelectWrap}
      style={({ pressed }) => [
        styles.dateSelect,
        disabled && styles.dateSelectDisabled,
        pressed && !disabled && styles.buttonPressed,
      ]}
      onPress={onPress}
      disabled={disabled}>
      <Text style={styles.dateSelectLabel}>{label}</Text>
      <Text style={[styles.dateSelectValue, !value && styles.dateSelectPlaceholder]}>
        {value || placeholder}
      </Text>
      <Ionicons name="chevron-down" size={16} color="#6A83A0" />
    </AnimatedPressable>
  );
}

function getStatusBadge(application?: SellerApplicationRecord | null) {
  switch (application?.status) {
    case 'pending':
      return {
        label: 'Under review',
        copy: 'Your latest seller application is being reviewed. You can revisit it here at any time.',
        accent: '#D97706',
        background: '#FFF7E8',
      };
    case 'rejected':
      return {
        label: 'Needs updates',
        copy: application.rejectionReason || 'Update the missing details, then submit a new application.',
        accent: '#DC2626',
        background: '#FEF2F2',
      };
    case 'approved':
      return {
        label: 'Approved',
        copy: 'This application was approved. Final seller access still depends on your user profile sync.',
        accent: '#059669',
        background: '#ECFDF3',
      };
    default:
      return {
        label: 'Ready to submit',
        copy: 'Add your payout details and a document link so the team can verify your seller account.',
        accent: '#2563EB',
        background: '#EEF6FF',
      };
  }
}

export default function SellerApplicationScreen() {
  const { user, profile, isConfigured } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [latestApplication, setLatestApplication] = useState<SellerApplicationRecord | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState('TH');
  const [dateOfBirth, setDateOfBirth] = useState<Date | null>(null);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [payoutMethod, setPayoutMethod] = useState<SellerPayoutMethod>('promptpay');
  const [payoutAccountName, setPayoutAccountName] = useState('');
  const [payoutAccountNumber, setPayoutAccountNumber] = useState('');
  const [payoutBankCode, setPayoutBankCode] = useState('');
  const [idDocumentUrl, setIdDocumentUrl] = useState('');
  const [documentFileName, setDocumentFileName] = useState('');
  const [uploadingDocument, setUploadingDocument] = useState(false);
  const [businessName, setBusinessName] = useState('');
  const [taxId, setTaxId] = useState('');
  const [notes, setNotes] = useState('');

  const loadApplication = useCallback(async () => {
    if (!user || !isConfigured) {
      setLatestApplication(null);
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const application = await getLatestSellerApplication(user.uid);
      setLatestApplication(application);
      setFullName(application?.fullName || profile?.displayName || user.displayName || '');
      setPhone(application?.phone || '');
      setCountry(application?.country || 'TH');
      setDateOfBirth(parseStoredDate(application?.dateOfBirth || ''));
      setPayoutMethod(application?.payoutMethod || 'promptpay');
      setPayoutAccountName(application?.payoutAccountName || '');
      setPayoutAccountNumber(application?.payoutAccountNumber || '');
      setPayoutBankCode(application?.payoutBankCode || '');
      setIdDocumentUrl(application?.idDocumentUrl || '');
      setDocumentFileName(application?.idDocumentUrl ? 'Uploaded document' : '');
      setBusinessName(application?.businessName || '');
      setTaxId(application?.taxId || '');
      setNotes(application?.notes || '');
      setErrorMessage('');
    } catch (error) {
      setLatestApplication(null);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to load seller application.');
    } finally {
      setLoading(false);
    }
  }, [isConfigured, profile?.displayName, user]);

  useFocusEffect(
    useCallback(() => {
      void loadApplication();
    }, [loadApplication])
  );

  const statusBadge = getStatusBadge(latestApplication);
  const reviewLocked = latestApplication?.status === 'pending';
  const alreadyVerified = profile?.sellerStatus === 'verified';
  const isFormLocked = reviewLocked || alreadyVerified;
  const birthDateLabel = formatBirthDate(dateOfBirth);

  const handleDateChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    if (Platform.OS === 'android') {
      setDatePickerOpen(false);
    }

    if (event.type === 'set' && selectedDate) {
      setDateOfBirth(selectedDate);
    }
  };

  const uploadSelectedDocument = useCallback(
    async (params: { uri: string; fileName?: string; mimeType?: string }) => {
      if (!user) {
        Alert.alert('Sign in required', 'Please sign in before uploading a document.');
        return;
      }

      setUploadingDocument(true);

      try {
        const result = await uploadSellerDocument({
          userId: user.uid,
          uri: params.uri,
          fileName: params.fileName,
          contentType: params.mimeType,
        });

        setIdDocumentUrl(result.downloadUrl);
        setDocumentFileName(params.fileName || 'Uploaded document');
        setErrorMessage('');
      } catch (error) {
        Alert.alert('Upload failed', error instanceof Error ? error.message : 'Please try again.');
      } finally {
        setUploadingDocument(false);
      }
    },
    [user]
  );

  const pickDocumentFromLibrary = useCallback(async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert('Permission required', 'Allow photo library access to upload your document.');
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
    await uploadSelectedDocument({
      uri: asset.uri,
      fileName: asset.fileName || 'document.jpg',
      mimeType: asset.mimeType || 'image/jpeg',
    });
  }, [uploadSelectedDocument]);

  const pickDocumentFromFiles = useCallback(async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['image/*', 'application/pdf'],
      multiple: false,
      copyToCacheDirectory: true,
    });

    if (result.canceled || !result.assets[0]) {
      return;
    }

    const asset = result.assets[0];
    await uploadSelectedDocument({
      uri: asset.uri,
      fileName: asset.name,
      mimeType: asset.mimeType || undefined,
    });
  }, [uploadSelectedDocument]);

  const handleOpenDocumentUpload = useCallback(() => {
    if (uploadingDocument || isFormLocked) {
      return;
    }

    Alert.alert('Upload document', 'Choose how you want to upload your identity document.', [
      {
        text: 'Open Album',
        onPress: () => {
          void pickDocumentFromLibrary();
        },
      },
      {
        text: 'Choose File',
        onPress: () => {
          void pickDocumentFromFiles();
        },
      },
      {
        text: 'Cancel',
        style: 'cancel',
      },
    ]);
  }, [isFormLocked, pickDocumentFromFiles, pickDocumentFromLibrary, uploadingDocument]);

  const handlePreviewDocument = useCallback(async () => {
    if (!idDocumentUrl) {
      return;
    }

    try {
      await WebBrowser.openBrowserAsync(idDocumentUrl);
    } catch (error) {
      Alert.alert('Unable to open file', error instanceof Error ? error.message : 'Please try again.');
    }
  }, [idDocumentUrl]);

  const removeUploadedDocument = useCallback(async () => {
    if (!idDocumentUrl || uploadingDocument) {
      return;
    }

    setUploadingDocument(true);

    try {
      await deleteSellerDocument(idDocumentUrl);
      setIdDocumentUrl('');
      setDocumentFileName('');
      setErrorMessage('');
    } catch (error) {
      Alert.alert('Unable to remove file', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setUploadingDocument(false);
    }
  }, [idDocumentUrl, uploadingDocument]);

  const handleSubmit = async () => {
    if (!user) {
      setErrorMessage('Please sign in first.');
      return;
    }

    const normalizedDateOfBirth = toStoredDateOfBirth(dateOfBirth);

    if (!fullName.trim() || !phone.trim() || !country.trim() || !normalizedDateOfBirth) {
      setErrorMessage('Please complete your identity details.');
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(normalizedDateOfBirth)) {
      setErrorMessage('Please select your full date of birth.');
      return;
    }

    if (!payoutAccountName.trim() || !payoutAccountNumber.trim() || !idDocumentUrl.trim()) {
      setErrorMessage('Please complete your payout details and upload your document.');
      return;
    }

    if (payoutMethod === 'bank_account' && !payoutBankCode.trim()) {
      setErrorMessage('Please add a bank code for bank account payouts.');
      return;
    }

    setSaving(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      const nextApplication = await createSellerApplication({
        userId: user.uid,
        fullName,
        phone,
        country,
        dateOfBirth: normalizedDateOfBirth,
        payoutMethod,
        payoutAccountName,
        payoutAccountNumber,
        payoutBankCode,
        idDocumentUrl,
        businessName,
        taxId,
        notes,
      });

      setLatestApplication(nextApplication);
      setSuccessMessage('Seller application submitted. Your account now shows as under review in the app.');
      router.replace('/profile');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to submit seller application.');
    } finally {
      setSaving(false);
    }
  };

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
            <Ionicons name="arrow-back" size={20} color="#1F2937" />
          </AnimatedPressable>
          <Text style={styles.headerTitle}>Seller Application</Text>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroBadge}>
            <Ionicons name="shield-checkmark-outline" size={15} color="#0A4D8C" />
            <Text style={styles.heroBadgeText}>Marketplace Access</Text>
          </View>
          <Text style={styles.heroTitle}>Apply once, then wait for review.</Text>
          <Text style={styles.heroCopy}>
            We use this form to verify payout details before enabling paid deck listings and withdrawals.
          </Text>
        </View>

        <View style={[styles.statusCard, { backgroundColor: statusBadge.background }]}>
          <Text style={[styles.statusLabel, { color: statusBadge.accent }]}>{statusBadge.label}</Text>
          <Text style={styles.statusCopy}>{statusBadge.copy}</Text>
          <Text style={styles.statusMeta}>
            Last submitted: {formatApplicationDate(latestApplication?.submittedAt || latestApplication?.createdAt)}
          </Text>
          {latestApplication?.reviewedAt ? (
            <Text style={styles.statusMeta}>Reviewed: {formatApplicationDate(latestApplication.reviewedAt)}</Text>
          ) : null}
        </View>

        {successMessage ? <Text style={styles.successText}>{successMessage}</Text> : null}
        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}
        {!isConfigured ? <Text style={styles.warningText}>Add your Firebase keys first. See `.env.example`.</Text> : null}
        {alreadyVerified ? (
          <Text style={styles.infoText}>Your profile is already verified as a seller. You do not need to submit another application.</Text>
        ) : null}
        {reviewLocked ? (
          <Text style={styles.infoText}>The latest application is still pending review, so resubmission is disabled for now.</Text>
        ) : null}

        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Identity</Text>

          <View style={styles.inputShell}>
            <TextInput
              style={styles.input}
              placeholder="Full name"
              placeholderTextColor="#87A0BE"
              autoCapitalize="words"
              value={fullName}
              onChangeText={setFullName}
              editable={!isFormLocked}
            />
          </View>

          <View style={styles.inputShell}>
            <TextInput
              style={styles.input}
              placeholder="Phone"
              placeholderTextColor="#87A0BE"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
              editable={!isFormLocked}
            />
          </View>

          <View style={styles.row}>
            <View style={[styles.inputShell, styles.rowInput]}>
              <TextInput
                style={styles.input}
                placeholder="Country code"
                placeholderTextColor="#87A0BE"
                autoCapitalize="characters"
                value={country}
                onChangeText={setCountry}
                editable={!isFormLocked}
              />
            </View>
            <View style={styles.rowInput}>
              <DateSelect
                label="Date of birth"
                value={birthDateLabel}
                placeholder="DD/MM/YYYY"
                disabled={isFormLocked}
                onPress={() => setDatePickerOpen(true)}
              />
            </View>
          </View>

          <Text style={styles.sectionTitle}>Payout</Text>

          <View style={styles.methodRow}>
            <AnimatedPressable
              wrapperStyle={styles.methodWrap}
              style={({ pressed }) => [
                styles.methodButton,
                payoutMethod === 'promptpay' && styles.methodButtonActive,
                pressed && styles.buttonPressed,
              ]}
              onPress={() => setPayoutMethod('promptpay')}
              disabled={reviewLocked || alreadyVerified}>
              <Text style={[styles.methodText, payoutMethod === 'promptpay' && styles.methodTextActive]}>PromptPay</Text>
            </AnimatedPressable>
            <AnimatedPressable
              wrapperStyle={styles.methodWrap}
              style={({ pressed }) => [
                styles.methodButton,
                payoutMethod === 'bank_account' && styles.methodButtonActive,
                pressed && styles.buttonPressed,
              ]}
              onPress={() => setPayoutMethod('bank_account')}
              disabled={reviewLocked || alreadyVerified}>
              <Text style={[styles.methodText, payoutMethod === 'bank_account' && styles.methodTextActive]}>Bank Account</Text>
            </AnimatedPressable>
          </View>

          <View style={styles.inputShell}>
            <TextInput
              style={styles.input}
              placeholder="Payout account name"
              placeholderTextColor="#87A0BE"
              autoCapitalize="words"
              value={payoutAccountName}
              onChangeText={setPayoutAccountName}
              editable={!isFormLocked}
            />
          </View>

          <View style={styles.inputShell}>
            <TextInput
              style={styles.input}
              placeholder={payoutMethod === 'promptpay' ? 'PromptPay number' : 'Bank account number'}
              placeholderTextColor="#87A0BE"
              keyboardType="number-pad"
              value={payoutAccountNumber}
              onChangeText={setPayoutAccountNumber}
              editable={!isFormLocked}
            />
          </View>

          {payoutMethod === 'bank_account' ? (
            <View style={styles.inputShell}>
              <TextInput
                style={styles.input}
                placeholder="Bank code (Optional)"
                placeholderTextColor="#87A0BE"
                autoCapitalize="characters"
                value={payoutBankCode}
                onChangeText={setPayoutBankCode}
                editable={!isFormLocked}
              />
            </View>
          ) : null}

          <Text style={styles.sectionTitle}>Documents</Text>

          <View style={styles.documentCard}>
            <Text style={styles.documentTitle}>Identity document</Text>
            <Text style={styles.documentCopy}>
              Upload a photo or PDF of your ID document. We will attach it to this application automatically.
            </Text>
            {idDocumentUrl ? (
              <>
                <AnimatedPressable
                  style={({ pressed }) => [
                    styles.documentFileCard,
                    pressed && styles.buttonPressed,
                  ]}
                  onPress={() => {
                    void handlePreviewDocument();
                  }}>
                  <View style={styles.documentFileMeta}>
                    <View style={styles.documentFileIcon}>
                      <Ionicons
                        name={documentFileName.toLowerCase().endsWith('.pdf') ? 'document-text-outline' : 'image-outline'}
                        size={18}
                        color="#0A4D8C"
                      />
                    </View>
                    <View style={styles.documentFileTextWrap}>
                      <Text style={styles.documentFileName} numberOfLines={1}>
                        {documentFileName || 'Uploaded document'}
                      </Text>
                      <Text style={styles.documentFileHint}>Tap to preview</Text>
                    </View>
                  </View>
                  <Ionicons name="open-outline" size={18} color="#6A83A0" />
                </AnimatedPressable>
                <View style={styles.documentActions}>
                  <Text style={styles.documentStatus}>File uploaded successfully</Text>
                </View>
                <AnimatedPressable
                  style={({ pressed }) => [styles.documentRemoveButton, pressed && styles.buttonPressed]}
                  onPress={() => {
                    void removeUploadedDocument();
                  }}
                  disabled={uploadingDocument}>
                  <Text style={styles.documentRemoveButtonText}>Remove file</Text>
                </AnimatedPressable>
              </>
            ) : (
              <>
                <AnimatedPressable
                  style={({ pressed }) => [
                    styles.documentButton,
                    (isFormLocked || uploadingDocument) && styles.disabledButton,
                    pressed && styles.buttonPressed,
                  ]}
                  onPress={handleOpenDocumentUpload}
                  disabled={isFormLocked || uploadingDocument}>
                  {uploadingDocument ? (
                    <ActivityIndicator color="#0B2447" />
                  ) : (
                    <Text style={styles.documentButtonText}>Upload document</Text>
                  )}
                </AnimatedPressable>
                <Text style={styles.documentStatus}>No document uploaded yet</Text>
              </>
            )}
          </View>

          <View style={styles.inputShell}>
            <TextInput
              style={styles.input}
              placeholder="Business name (Optional)"
              placeholderTextColor="#87A0BE"
              autoCapitalize="words"
              value={businessName}
              onChangeText={setBusinessName}
              editable={!isFormLocked}
            />
          </View>

          <View style={styles.inputShell}>
            <TextInput
              style={styles.input}
              placeholder="Tax ID (Optional)"
              placeholderTextColor="#87A0BE"
              value={taxId}
              onChangeText={setTaxId}
              editable={!isFormLocked}
            />
          </View>

          <View style={[styles.inputShell, styles.textAreaShell]}>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Notes for reviewer (Optional)"
              placeholderTextColor="#87A0BE"
              multiline
              textAlignVertical="top"
              value={notes}
              onChangeText={setNotes}
              editable={!isFormLocked}
            />
          </View>
        </View>

        <AnimatedPressable
          style={({ pressed }) => [
            styles.submitButton,
            (saving || reviewLocked || alreadyVerified || !isConfigured) && styles.disabledButton,
            pressed && styles.buttonPressed,
          ]}
          onPress={handleSubmit}
          disabled={saving || reviewLocked || alreadyVerified || !isConfigured}>
          {saving ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.submitButtonText}>
              {latestApplication?.status === 'rejected' ? 'Resubmit Application' : 'Submit Application'}
            </Text>
          )}
        </AnimatedPressable>

        <AnimatedPressable
          style={({ pressed }) => [styles.secondaryButton, pressed && styles.buttonPressed]}
          onPress={() => router.push('/(tabs)/create')}>
          <Text style={styles.secondaryButtonText}>Back to Creator Studio</Text>
        </AnimatedPressable>
      </ScrollView>

      {datePickerOpen ? (
        <DateTimePicker
          value={dateOfBirth ?? new Date(2000, 0, 1)}
          mode="date"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          maximumDate={new Date()}
          onChange={handleDateChange}
        />
      ) : null}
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
  screen: {
    flex: 1,
    backgroundColor: '#F4F8FC',
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 18,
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
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 20,
    fontFamily: Typography.roundedBold,
    color: '#111827',
  },
  headerSpacer: {
    width: 44,
    height: 44,
  },
  heroCard: {
    borderRadius: 28,
    padding: 22,
    backgroundColor: '#5AA9FF',
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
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
    marginTop: 16,
    fontSize: 28,
    lineHeight: 34,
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
  statusCard: {
    borderRadius: 24,
    padding: 18,
    gap: 8,
  },
  statusLabel: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
  },
  statusCopy: {
    fontSize: 14,
    lineHeight: 21,
    fontFamily: Typography.rounded,
    color: '#17385E',
  },
  statusMeta: {
    fontSize: 12,
    lineHeight: 18,
    fontFamily: Typography.rounded,
    color: '#5B7CA2',
  },
  formCard: {
    borderRadius: 28,
    padding: 18,
    backgroundColor: '#FFFFFF',
    gap: 14,
  },
  sectionTitle: {
    marginTop: 4,
    fontSize: 18,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  inputShell: {
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: '#F1F7FF',
    paddingHorizontal: 18,
    paddingVertical: 4,
  },
  input: {
    minHeight: 52,
    fontSize: 15,
    fontFamily: Typography.rounded,
    color: '#163A63',
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  rowInput: {
    flex: 1,
  },
  dateSelectWrap: {
    flex: 1,
  },
  dateSelect: {
    minHeight: 60,
    borderRadius: 20,
    backgroundColor: '#F1F7FF',
    paddingHorizontal: 14,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  dateSelectDisabled: {
    opacity: 0.6,
  },
  dateSelectLabel: {
    fontSize: 11,
    fontFamily: Typography.roundedBold,
    color: '#6A83A0',
  },
  dateSelectValue: {
    marginTop: 4,
    fontSize: 15,
    fontFamily: Typography.rounded,
    color: '#163A63',
  },
  dateSelectPlaceholder: {
    color: '#87A0BE',
  },
  methodRow: {
    flexDirection: 'row',
    gap: 12,
  },
  methodWrap: {
    flex: 1,
  },
  methodButton: {
    borderRadius: 22,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F4F8FC',
    borderWidth: 1,
    borderColor: '#D6E4F5',
  },
  methodButtonActive: {
    backgroundColor: '#EAF5FF',
    borderColor: '#5AA9FF',
  },
  methodText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#5B7CA2',
  },
  methodTextActive: {
    color: '#0A4D8C',
  },
  documentCard: {
    borderRadius: 24,
    backgroundColor: '#F1F7FF',
    padding: 18,
    gap: 12,
  },
  documentTitle: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#163A63',
  },
  documentCopy: {
    fontSize: 13,
    lineHeight: 20,
    fontFamily: Typography.rounded,
    color: '#5B7CA2',
  },
  documentButton: {
    borderRadius: 18,
    backgroundColor: '#DDEFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
  },
  documentButtonText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  documentStatus: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#4D7FB8',
  },
  documentActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  documentFileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#CFE2F8',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  documentFileMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 12,
  },
  documentFileIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF5FF',
  },
  documentFileTextWrap: {
    flex: 1,
  },
  documentFileName: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#163A63',
  },
  documentFileHint: {
    marginTop: 2,
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#6A83A0',
  },
  documentRemoveButton: {
    alignSelf: 'flex-start',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#F0C2C2',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FFF5F5',
  },
  documentRemoveButtonText: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
    color: '#B42318',
  },
  textAreaShell: {
    paddingTop: 12,
    paddingBottom: 12,
  },
  textArea: {
    minHeight: 108,
  },
  submitButton: {
    borderRadius: 28,
    backgroundColor: '#0B2447',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
  },
  submitButtonText: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  secondaryButton: {
    borderRadius: 28,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D6E4F5',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
  },
  secondaryButtonText: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  warningText: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#8A6B00',
  },
  infoText: {
    fontSize: 13,
    lineHeight: 20,
    fontFamily: Typography.rounded,
    color: '#4D7FB8',
  },
  errorText: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#B42318',
  },
  successText: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#047857',
  },
  disabledButton: {
    opacity: 0.55,
  },
  buttonPressed: {
    opacity: 0.92,
  },
});
