import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { getFirebaseErrorMessage } from '@/lib/firebase-errors';
import { getWallet } from '@/lib/wallet';
import { useAuth } from '@/providers/auth-provider';

type TopUpOption = {
  id: string;
  amount: number;
  bonus: number;
};

const topUpOptions: TopUpOption[] = [
  { id: '30', amount: 30, bonus: 5 },
  { id: '50', amount: 50, bonus: 20 },
  { id: '100', amount: 100, bonus: 50 },
  { id: '200', amount: 200, bonus: 100 },
  { id: '400', amount: 400, bonus: 200 },
];

function formatCurrency(amount: number) {
  return `${amount} Coin`;
}

export default function TopUpScreen() {
  const { user, isConfigured } = useAuth();
  const [selectedAmount, setSelectedAmount] = useState<TopUpOption>(topUpOptions[1]);
  const [customAmount, setCustomAmount] = useState('');
  const [currentBalance, setCurrentBalance] = useState(0);
  const [loadingWallet, setLoadingWallet] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const usingCustomAmount = customAmount.trim().length > 0;
  const parsedCustomAmount = Number(customAmount);
  const finalAmount =
    usingCustomAmount && Number.isFinite(parsedCustomAmount) && parsedCustomAmount > 0
      ? parsedCustomAmount
      : selectedAmount.amount;

  const loadWallet = useCallback(async () => {
    if (!user || !isConfigured) {
      setCurrentBalance(0);
      setLoadingWallet(false);
      return;
    }

    setLoadingWallet(true);

    try {
      const wallet = await getWallet(user.uid);
      setCurrentBalance(wallet.availableBalance);
      setErrorMessage('');
    } catch (error) {
      setCurrentBalance(0);
      setErrorMessage(getFirebaseErrorMessage(error, 'Unable to load coin balance.'));
    } finally {
      setLoadingWallet(false);
    }
  }, [isConfigured, user]);

  useFocusEffect(
    useCallback(() => {
      void loadWallet();
    }, [loadWallet])
  );

  if (loadingWallet) {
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
            <Ionicons name="arrow-back" size={22} color="#1F2937" />
          </AnimatedPressable>

          <Text style={styles.headerTitle}>Coin Top Up</Text>

          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.heroBlock}>
          <Text style={styles.heroTitle}>Choose how much you want to add</Text>
          <Text style={styles.heroSubtitle}>
            Pick a fast coin pack or enter a custom amount before checkout with PromptPay or mobile banking.
          </Text>
        </View>

        <View style={styles.optionGrid}>
          {topUpOptions.map((option) => {
            const active = !usingCustomAmount && selectedAmount.id === option.id;

            return (
              <AnimatedPressable
                key={option.id}
                wrapperStyle={styles.optionWrap}
                style={({ pressed }) => [
                  styles.optionCard,
                  active && styles.optionCardActive,
                  pressed && styles.buttonPressed,
                ]}
                onPress={() => {
                  setCustomAmount('');
                  setSelectedAmount(option);
                }}>
                <View style={[styles.bonusPill, active && styles.bonusPillActive]}>
                  <Text style={styles.bonusText}>Bonus {option.bonus} Coin</Text>
                </View>

                <Text style={[styles.optionAmount, active && styles.optionAmountActive]}>
                  {option.amount}Coin
                </Text>
              </AnimatedPressable>
            );
          })}
        </View>

        <View style={styles.customAmountCard}>
          <Text style={styles.customPrefix}>Coin</Text>
          <TextInput
            style={styles.customInput}
            placeholder="Custom 20-5,000"
            placeholderTextColor="#9CA3AF"
            keyboardType="numeric"
            value={customAmount}
            onChangeText={setCustomAmount}
          />
        </View>

        <View style={styles.summaryCard}>
          {errorMessage ? <Text style={styles.summaryError}>{errorMessage}</Text> : null}
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Current balance</Text>
            <Text style={styles.summaryValue}>{formatCurrency(currentBalance)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Selected amount</Text>
            <Text style={styles.summaryValue}>{formatCurrency(finalAmount)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Balance after top up</Text>
            <Text style={styles.summaryValue}>{formatCurrency(currentBalance + finalAmount)}</Text>
          </View>
        </View>

        <View style={styles.rulesBlock}>
          <Text style={styles.rulesTitle}>Top Up Notes</Text>

          <Text style={styles.ruleItem}>
            1. Added balance cannot be refunded, transferred, or sent to another user.
          </Text>
          <Text style={styles.ruleItem}>
            2. Wallet funds can be used to pay platform fees, courses, and premium deck purchases.
          </Text>
          <Text style={styles.ruleItem}>
            3. Bonus credit can be used inside the platform but cannot be withdrawn as cash.
          </Text>
          <Text style={styles.ruleItem}>
            4. If you need help during checkout, contact support from your profile or help center.
          </Text>
          <Text style={styles.ruleItem}>
            5. Supported payment methods for this release are PromptPay and mobile banking only.
          </Text>
        </View>

        <AnimatedPressable
          style={({ pressed }) => [styles.payButton, pressed && styles.buttonPressed]}
          onPress={() =>
            router.push({
              pathname: '/payment-method',
              params: { amount: String(finalAmount) },
            })
          }>
          <Text style={styles.payButtonText}>Continue To Payment</Text>
        </AnimatedPressable>

        <Text style={styles.footnote}>
          By continuing, you agree to the DayDeck coin top up terms.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FBFF',
  },
  screen: {
    flex: 1,
    backgroundColor: '#F8FBFF',
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 32,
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
  },
  headerTitle: {
    flex: 1,
    fontSize: 20,
    textAlign: 'center',
    fontFamily: Typography.roundedBold,
    color: '#111827',
  },
  headerSpacer: {
    width: 44,
    height: 44,
  },
  heroBlock: {
    marginTop: 18,
  },
  heroTitle: {
    fontSize: 27,
    lineHeight: 36,
    fontFamily: Typography.roundedBold,
    color: '#111827',
  },
  heroSubtitle: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 21,
    fontFamily: Typography.rounded,
    color: '#6B7280',
  },
  optionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 14,
    marginTop: 20,
  },
  optionWrap: {
    width: '48%',
  },
  optionCard: {
    minHeight: 138,
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingVertical: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  optionCardActive: {
    borderColor: '#1D9BF0',
    backgroundColor: '#F0F9FF',
  },
  bonusPill: {
    alignSelf: 'flex-start',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: '#FF9F1C',
  },
  bonusPillActive: {
    backgroundColor: '#FF8A00',
  },
  bonusText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  optionAmount: {
    marginTop: 28,
    fontSize: 31,
    textAlign: 'center',
    fontFamily: Typography.roundedBold,
    color: '#111827',
  },
  optionAmountActive: {
    color: '#0A4D8C',
  },
  customAmountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 106,
    marginTop: 18,
    borderRadius: 22,
    paddingHorizontal: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
  },
  customPrefix: {
    fontSize: 26,
    fontFamily: Typography.roundedBold,
    color: '#111827',
  },
  customInput: {
    flex: 1,
    fontSize: 24,
    fontFamily: Typography.roundedBold,
    color: '#6B7280',
  },
  summaryCard: {
    marginTop: 18,
    borderRadius: 22,
    padding: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    gap: 12,
  },
  summaryError: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#B42318',
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  summaryLabel: {
    fontSize: 14,
    fontFamily: Typography.rounded,
    color: '#6B7280',
  },
  summaryValue: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  rulesBlock: {
    marginTop: 22,
    gap: 10,
  },
  rulesTitle: {
    fontSize: 18,
    fontFamily: Typography.roundedBold,
    color: '#111827',
  },
  ruleItem: {
    fontSize: 14,
    lineHeight: 25,
    fontFamily: Typography.rounded,
    color: '#6B7280',
  },
  payButton: {
    marginTop: 28,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
    backgroundColor: '#1D9BF0',
  },
  payButtonText: {
    fontSize: 18,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  footnote: {
    marginTop: 14,
    fontSize: 13,
    lineHeight: 21,
    textAlign: 'center',
    fontFamily: Typography.rounded,
    color: '#6B7280',
  },
  buttonPressed: {
    opacity: 0.9,
  },
});
