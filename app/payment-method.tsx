import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { createTopUpPayment } from '@/lib/wallet';
import { useAuth } from '@/providers/auth-provider';

const paymentMethods = [
  { id: 'promptpay', title: 'PromptPay', brand: 'QR PromptPay', hint: 'Scan and pay instantly' },
  { id: 'mobile_banking', title: 'Mobile Banking', brand: 'Thai bank apps', hint: 'Pay from your banking app' },
] as const;

export default function PaymentMethodScreen() {
  const params = useLocalSearchParams<{ amount?: string }>();
  const { user, isConfigured } = useAuth();
  const amount = typeof params.amount === 'string' ? Number(params.amount) || 50 : 50;
  const [selectedMethod, setSelectedMethod] = useState<(typeof paymentMethods)[number]['id']>('promptpay');
  const [submitting, setSubmitting] = useState(false);

  const handleContinue = async () => {
    if (!user) {
      Alert.alert('Sign in required', 'Please sign in before topping up your wallet.');
      return;
    }

    if (!isConfigured) {
      Alert.alert('Firebase not ready', 'Please configure Firebase before using wallet payments.');
      return;
    }

    setSubmitting(true);

    try {
      const result = await createTopUpPayment({
        userId: user.uid,
        amount,
        channel: selectedMethod,
      });

      if (selectedMethod === 'promptpay') {
        router.push({
          pathname: '/promptpay-qr',
          params: {
            sessionId: result.sessionId,
            transactionId: result.transactionId,
          },
        });
        return;
      }

      router.push({
        pathname: '/mobile-banking',
        params: {
          sessionId: result.sessionId,
          transactionId: result.transactionId,
        },
      });
    } catch (error) {
      Alert.alert('Unable to create payment', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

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

          <Text style={styles.headerTitle}>Payment Method</Text>

          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.amountHero}>
          <Text style={styles.orderText}>Top Up Amount</Text>
          <Text style={styles.amountValue}>{amount.toFixed(2)} Coin</Text>
          <Text style={styles.timerText}>Choose one channel to continue</Text>
        </View>

        <View style={styles.methodList}>
          {paymentMethods.map((method) => {
            const active = selectedMethod === method.id;

            return (
              <AnimatedPressable
                key={method.id}
                style={({ pressed }) => [
                  styles.methodCard,
                  active && styles.methodCardActive,
                  pressed && styles.buttonPressed,
                ]}
                onPress={() => setSelectedMethod(method.id)}>
                <View style={[styles.radio, active && styles.radioActive]}>
                  {active ? <View style={styles.radioDot} /> : null}
                </View>

                <View style={styles.methodCopy}>
                  <Text style={styles.methodTitle}>{method.title}</Text>
                  <Text style={styles.methodHint}>{method.hint}</Text>
                </View>

                <Text style={styles.methodBrand}>{method.brand}</Text>
              </AnimatedPressable>
            );
          })}
        </View>

        <AnimatedPressable
          style={({ pressed }) => [
            styles.continueButton,
            submitting && styles.disabledButton,
            pressed && styles.buttonPressed,
          ]}
          onPress={handleContinue}
          disabled={submitting}>
          {submitting ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.continueButtonText}>Create Payment</Text>
          )}
        </AnimatedPressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F3F4F6',
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    paddingBottom: 32,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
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
    width: 40,
    height: 40,
  },
  amountHero: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 26,
    backgroundColor: '#1D9BF0',
  },
  orderText: {
    fontSize: 14,
    fontFamily: Typography.rounded,
    color: '#DFF1FF',
  },
  amountValue: {
    marginTop: 18,
    fontSize: 34,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  timerText: {
    marginTop: 12,
    fontSize: 16,
    fontFamily: Typography.rounded,
    color: '#EAF6FF',
  },
  methodList: {
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  methodCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 22,
    backgroundColor: '#FFFFFF',
  },
  methodCardActive: {
    borderWidth: 2,
    borderColor: '#B9DAFF',
  },
  radio: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioActive: {
    borderColor: '#1D9BF0',
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#1D9BF0',
  },
  methodCopy: {
    flex: 1,
  },
  methodTitle: {
    fontSize: 16,
    fontFamily: Typography.rounded,
    color: '#1F2937',
  },
  methodHint: {
    marginTop: 4,
    fontSize: 13,
    fontFamily: Typography.rounded,
    color: '#6B7280',
  },
  methodBrand: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#374151',
  },
  continueButton: {
    marginHorizontal: 16,
    marginTop: 18,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    backgroundColor: '#1D9BF0',
  },
  continueButtonText: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  disabledButton: {
    opacity: 0.7,
  },
  buttonPressed: {
    opacity: 0.9,
  },
});
