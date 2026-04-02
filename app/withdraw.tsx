import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { getFirebaseErrorMessage } from '@/lib/firebase-errors';
import { getLatestSellerApplication } from '@/lib/seller-applications';
import {
  createWithdrawalRequest,
  getWallet,
  getWithdrawalRequests,
  type WithdrawalPayoutMethod,
  type WithdrawalRequestRecord,
} from '@/lib/wallet';
import { useAuth } from '@/providers/auth-provider';

function formatMoney(amount: number) {
  return `${amount.toFixed(2)} Coin`;
}

function formatDateTime(date?: Date | null) {
  if (!date) {
    return 'Unknown time';
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Bangkok',
  }).format(date);
}

function formatPayoutMethod(value: WithdrawalPayoutMethod) {
  return value === 'bank_account' ? 'Bank account' : 'PromptPay';
}

export default function WithdrawScreen() {
  const { user, profile, isConfigured } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [walletBalance, setWalletBalance] = useState(0);
  const [pendingWithdrawalBalance, setPendingWithdrawalBalance] = useState(0);
  const [amount, setAmount] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<WithdrawalPayoutMethod>('promptpay');
  const [payoutAccountName, setPayoutAccountName] = useState('');
  const [payoutAccountNumber, setPayoutAccountNumber] = useState('');
  const [payoutBankCode, setPayoutBankCode] = useState('');
  const [requests, setRequests] = useState<WithdrawalRequestRecord[]>([]);

  const loadData = useCallback(async () => {
    if (!user || !isConfigured) {
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const [wallet, sellerApplication, withdrawalRequests] = await Promise.all([
        getWallet(user.uid),
        getLatestSellerApplication(user.uid),
        getWithdrawalRequests(user.uid, 6),
      ]);

      setWalletBalance(wallet.availableBalance);
      setPendingWithdrawalBalance(wallet.pendingWithdrawalBalance);
      setRequests(withdrawalRequests);
      setPayoutMethod((sellerApplication?.payoutMethod || 'promptpay') as WithdrawalPayoutMethod);
      setPayoutAccountName(sellerApplication?.payoutAccountName || '');
      setPayoutAccountNumber(sellerApplication?.payoutAccountNumber || '');
      setPayoutBankCode(sellerApplication?.payoutBankCode || '');
      setErrorMessage('');
    } catch (error) {
      setErrorMessage(getFirebaseErrorMessage(error, 'Unable to load withdrawal setup.'));
    } finally {
      setLoading(false);
    }
  }, [isConfigured, user]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  const handleSubmit = useCallback(async () => {
    const parsedAmount = Number(amount);

    if (!user) {
      setErrorMessage('Please sign in before requesting a withdrawal.');
      return;
    }

    if (profile?.sellerStatus !== 'verified' || !['seller', 'admin'].includes(profile?.role || '')) {
      setErrorMessage('Only verified sellers can request withdrawals.');
      return;
    }

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMessage('Enter a valid withdrawal amount.');
      return;
    }

    if (parsedAmount > walletBalance) {
      setErrorMessage('Withdrawal amount exceeds your available balance.');
      return;
    }

    if (!payoutAccountName.trim() || !payoutAccountNumber.trim()) {
      setErrorMessage('Complete your payout account details first.');
      return;
    }

    if (payoutMethod === 'bank_account' && !payoutBankCode.trim()) {
      setErrorMessage('Bank code is required for bank account withdrawals.');
      return;
    }

    setSaving(true);

    try {
      await createWithdrawalRequest({
        amount: parsedAmount,
        payoutMethod,
        payoutAccountName,
        payoutAccountNumber,
        payoutBankCode,
      });
      setAmount('');
      Alert.alert('Withdrawal requested', 'Your request is now waiting for admin approval.');
      await loadData();
    } catch (error) {
      setErrorMessage(getFirebaseErrorMessage(error, 'Unable to submit withdrawal request.'));
    } finally {
      setSaving(false);
    }
  }, [amount, loadData, payoutAccountName, payoutAccountNumber, payoutBankCode, payoutMethod, profile?.role, profile?.sellerStatus, user, walletBalance]);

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
      <ScrollView style={styles.content} contentContainerStyle={styles.contentContainer} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <AnimatedPressable style={({ pressed }) => [styles.headerButton, pressed && styles.buttonPressed]} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={20} color="#0A4D8C" />
          </AnimatedPressable>
          <Text style={styles.headerTitle}>Withdraw</Text>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.heroCard}>
          <Text style={styles.heroTitle}>Move cleared earnings to your payout account.</Text>
          <Text style={styles.heroCopy}>Every withdrawal request is reviewed by an admin before it is released.</Text>
          <View style={styles.balanceCard}>
            <Text style={styles.balanceLabel}>Available to withdraw</Text>
            <Text style={styles.balanceValue}>{formatMoney(walletBalance)}</Text>
            <Text style={styles.balanceMeta}>{formatMoney(pendingWithdrawalBalance)} already waiting for payout</Text>
          </View>
        </View>

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Request Details</Text>
          <View style={styles.inputShell}>
            <TextInput
              style={styles.input}
              placeholder="Withdrawal amount"
              placeholderTextColor="#87A0BE"
              keyboardType="decimal-pad"
              value={amount}
              onChangeText={setAmount}
            />
          </View>

          <Text style={styles.sectionTitle}>Payout Account</Text>
          <View style={styles.methodRow}>
            <AnimatedPressable
              wrapperStyle={styles.methodWrap}
              style={({ pressed }) => [styles.methodButton, payoutMethod === 'promptpay' && styles.methodButtonActive, pressed && styles.buttonPressed]}
              onPress={() => setPayoutMethod('promptpay')}>
              <Text style={[styles.methodText, payoutMethod === 'promptpay' && styles.methodTextActive]}>PromptPay</Text>
            </AnimatedPressable>
            <AnimatedPressable
              wrapperStyle={styles.methodWrap}
              style={({ pressed }) => [styles.methodButton, payoutMethod === 'bank_account' && styles.methodButtonActive, pressed && styles.buttonPressed]}
              onPress={() => setPayoutMethod('bank_account')}>
              <Text style={[styles.methodText, payoutMethod === 'bank_account' && styles.methodTextActive]}>Bank Account</Text>
            </AnimatedPressable>
          </View>

          <View style={styles.inputShell}>
            <TextInput
              style={styles.input}
              placeholder="Payout account name"
              placeholderTextColor="#87A0BE"
              value={payoutAccountName}
              onChangeText={setPayoutAccountName}
            />
          </View>
          <View style={styles.inputShell}>
            <TextInput
              style={styles.input}
              placeholder={payoutMethod === 'promptpay' ? 'PromptPay number' : 'Bank account number'}
              placeholderTextColor="#87A0BE"
              value={payoutAccountNumber}
              onChangeText={setPayoutAccountNumber}
              keyboardType="number-pad"
            />
          </View>
          {payoutMethod === 'bank_account' ? (
            <View style={styles.inputShell}>
              <TextInput
                style={styles.input}
                placeholder="Bank code"
                placeholderTextColor="#87A0BE"
                value={payoutBankCode}
                onChangeText={setPayoutBankCode}
                autoCapitalize="characters"
              />
            </View>
          ) : null}

          <AnimatedPressable
            style={({ pressed }) => [styles.submitButton, pressed && styles.buttonPressed, saving && styles.buttonDisabled]}
            onPress={() => {
              void handleSubmit();
            }}
            disabled={saving}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitButtonText}>Submit Withdrawal Request</Text>}
          </AnimatedPressable>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Recent Withdrawal Requests</Text>
          {requests.length ? (
            requests.map((request) => (
              <View key={request.id} style={styles.requestCard}>
                <View style={styles.requestTopRow}>
                  <Text style={styles.requestAmount}>{formatMoney(request.amount)}</Text>
                  <Text style={[styles.requestStatus, request.status === 'paid' && styles.statusPaid, request.status === 'rejected' && styles.statusRejected]}>
                    {request.status}
                  </Text>
                </View>
                <Text style={styles.requestMeta}>{formatPayoutMethod(request.payoutMethod)} to {request.payoutAccountName}</Text>
                <Text style={styles.requestMeta}>{formatDateTime(request.createdAt)}</Text>
                {request.reviewReason ? <Text style={styles.requestReason}>{request.reviewReason}</Text> : null}
              </View>
            ))
          ) : (
            <View style={styles.requestCard}>
              <Text style={styles.requestMeta}>No withdrawal requests yet.</Text>
            </View>
          )}
        </View>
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
    justifyContent: 'space-between',
  },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF5FF',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 22,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  headerSpacer: {
    width: 44,
  },
  heroCard: {
    borderRadius: 28,
    padding: 22,
    backgroundColor: '#5AA9FF',
  },
  heroTitle: {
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
  balanceCard: {
    marginTop: 20,
    borderRadius: 22,
    padding: 16,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  balanceLabel: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: '#EAF5FF',
  },
  balanceValue: {
    marginTop: 8,
    fontSize: 30,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  balanceMeta: {
    marginTop: 6,
    fontSize: 13,
    fontFamily: Typography.rounded,
    color: '#EAF5FF',
  },
  formCard: {
    borderRadius: 24,
    padding: 18,
    backgroundColor: '#FFFFFF',
    gap: 14,
  },
  section: {
    gap: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  inputShell: {
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: '#F1F7FF',
    paddingHorizontal: 18,
  },
  input: {
    minHeight: 54,
    fontSize: 15,
    fontFamily: Typography.rounded,
    color: '#163A63',
  },
  methodRow: {
    flexDirection: 'row',
    gap: 12,
  },
  methodWrap: {
    flex: 1,
  },
  methodButton: {
    borderRadius: 20,
    paddingVertical: 14,
    alignItems: 'center',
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
  submitButton: {
    marginTop: 4,
    borderRadius: 24,
    backgroundColor: '#0B2447',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
  },
  submitButtonText: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  sectionAction: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
    color: '#4D7FB8',
  },
  requestCard: {
    borderRadius: 20,
    padding: 16,
    backgroundColor: '#FFFFFF',
    gap: 6,
  },
  requestTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  requestAmount: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  requestStatus: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#D97706',
    textTransform: 'capitalize',
  },
  statusPaid: {
    color: '#059669',
  },
  statusRejected: {
    color: '#DC2626',
  },
  requestMeta: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  requestReason: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#B42318',
  },
  errorText: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#B42318',
  },
  buttonPressed: {
    opacity: 0.92,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
