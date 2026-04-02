import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { type MarketplaceDeckRecord, getMarketplaceDeckById } from '@/lib/decks';
import { getWallet, purchaseDeck } from '@/lib/wallet';
import { useAuth } from '@/providers/auth-provider';

function formatPrice(deck: MarketplaceDeckRecord | null) {
  if (!deck) {
    return '-';
  }

  return deck.isPaid ? `${deck.priceCoins} coins` : 'Free';
}

export default function DeckCheckoutScreen() {
  const params = useLocalSearchParams<{ deckId?: string }>();
  const deckId = typeof params.deckId === 'string' ? params.deckId : '';
  const { authReady, user, isConfigured } = useAuth();
  const [deck, setDeck] = useState<MarketplaceDeckRecord | null>(null);
  const [walletBalance, setWalletBalance] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const loadData = useCallback(async () => {
    if (!deckId) {
      setLoading(false);
      setErrorMessage('Missing deck id.');
      return;
    }

    if (!user || !isConfigured) {
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const [nextDeck, wallet] = await Promise.all([
        getMarketplaceDeckById(deckId),
        getWallet(user.uid),
      ]);

      if (!nextDeck) {
        setDeck(null);
        setErrorMessage('Deck was not found or is no longer live.');
        return;
      }

      setDeck(nextDeck);
      setWalletBalance(wallet.availableBalance);
      setErrorMessage('');
    } catch (error) {
      setDeck(null);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to load checkout.');
    } finally {
      setLoading(false);
    }
  }, [deckId, isConfigured, user]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  const handleConfirm = useCallback(async () => {
    if (!deck) {
      return;
    }

    setSubmitting(true);

    try {
      const result = await purchaseDeck(deck.id);
      Alert.alert('Purchase complete', `${deck.title} was added to your library. ${result.sellerAmountCoins} coins went to the seller and ${result.platformFeeCoins} coins were kept as platform fee.`, [
        {
          text: 'Go Home',
          onPress: () => router.replace('/(tabs)'),
        },
        {
          text: 'Back to Deck',
          onPress: () => router.replace({ pathname: '/deck/[deckId]', params: { deckId: deck.id } }),
        },
      ]);
    } catch (error) {
      Alert.alert('Unable to complete purchase', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSubmitting(false);
      void loadData();
    }
  }, [deck, loadData]);

  if (!authReady) {
    return (
      <View style={styles.loadingScreen}>
        <StatusBar style="dark" />
        <ActivityIndicator size="large" color="#0B57D0" />
      </View>
    );
  }

  if (!user) {
    return <Redirect href="/login" />;
  }

  const hasEnoughCoins = deck ? !deck.isPaid || walletBalance >= deck.priceCoins : false;

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <ScrollView style={styles.content} contentContainerStyle={styles.contentContainer} showsVerticalScrollIndicator={false}>
        <View style={styles.headerRow}>
          <AnimatedPressable style={({ pressed }) => [styles.iconButton, pressed && styles.buttonPressed]} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={18} color="#0B2447" />
          </AnimatedPressable>
          <View style={styles.headerCopy}>
            <Text style={styles.headerEyebrow}>Marketplace</Text>
            <Text style={styles.headerTitle}>Checkout</Text>
          </View>
          <View style={styles.headerSpacer} />
        </View>

        {loading ? (
          <View style={styles.messageCard}>
            <ActivityIndicator color="#0B57D0" />
            <Text style={styles.messageText}>Loading checkout...</Text>
          </View>
        ) : null}

        {errorMessage ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Unable to open checkout</Text>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        {deck ? (
          <>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryEyebrow}>Order summary</Text>
              <Text style={styles.summaryTitle}>{deck.title}</Text>
              <Text style={styles.summaryCopy}>{deck.description || 'This deck will be added to the buyer library after purchase is completed.'}</Text>

              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Creator</Text>
                <Text style={styles.summaryValue}>{deck.creator}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Cards</Text>
                <Text style={styles.summaryValue}>{deck.cardCount}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Price</Text>
                <Text style={styles.summaryValue}>{formatPrice(deck)}</Text>
              </View>
            </View>

            <View style={styles.walletCard}>
              <Text style={styles.walletTitle}>Wallet check</Text>
              <Text style={styles.walletBalance}>{walletBalance} coins</Text>
              <Text style={styles.walletCopy}>{hasEnoughCoins ? 'Your wallet balance is enough for this purchase.' : 'Top up more coins before completing this order.'}</Text>
            </View>
          </>
        ) : null}
      </ScrollView>

      {deck ? (
        <View style={styles.footerBar}>
          <View>
            <Text style={styles.footerPriceLabel}>Total</Text>
            <Text style={styles.footerPriceValue}>{formatPrice(deck)}</Text>
          </View>
          <AnimatedPressable
            wrapperStyle={styles.primaryButtonWrap}
            style={({ pressed }) => [styles.primaryButton, (!hasEnoughCoins || submitting) && styles.primaryButtonDisabled, pressed && styles.buttonPressed]}
            disabled={!hasEnoughCoins || submitting}
            onPress={handleConfirm}>
            <Text style={styles.primaryButtonText}>{submitting ? 'Opening...' : 'Confirm purchase'}</Text>
          </AnimatedPressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  screen: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 18,
    paddingTop: 26,
    paddingBottom: 120,
    gap: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EEF5FF',
  },
  headerCopy: {
    flex: 1,
  },
  headerEyebrow: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#7F9EC8',
  },
  headerTitle: {
    marginTop: 2,
    fontSize: 20,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  headerSpacer: {
    width: 42,
  },
  messageCard: {
    borderRadius: 24,
    padding: 20,
    backgroundColor: '#F3F8FF',
    alignItems: 'center',
    gap: 10,
  },
  messageText: {
    fontSize: 14,
    fontFamily: Typography.rounded,
    color: '#54739C',
  },
  errorCard: {
    borderRadius: 24,
    padding: 20,
    backgroundColor: '#FFF2F2',
    gap: 8,
  },
  errorTitle: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#9F2D2D',
  },
  errorText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: Typography.rounded,
    color: '#B44A4A',
  },
  summaryCard: {
    borderRadius: 28,
    padding: 22,
    backgroundColor: '#EAF3FF',
    gap: 12,
  },
  summaryEyebrow: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#6B8BB0',
  },
  summaryTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontFamily: Typography.roundedBold,
    color: '#163B68',
  },
  summaryCopy: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: Typography.rounded,
    color: '#54739C',
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  summaryLabel: {
    fontSize: 14,
    fontFamily: Typography.rounded,
    color: '#6D8BAD',
  },
  summaryValue: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#163B68',
  },
  walletCard: {
    borderRadius: 26,
    padding: 20,
    backgroundColor: '#F6FAFF',
    gap: 8,
  },
  walletTitle: {
    fontSize: 18,
    fontFamily: Typography.roundedBold,
    color: '#163B68',
  },
  walletBalance: {
    fontSize: 26,
    fontFamily: Typography.roundedBold,
    color: '#1C4A85',
  },
  walletCopy: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: Typography.rounded,
    color: '#6D8BAD',
  },
  footerBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 20,
    backgroundColor: '#FFFFFF',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#DCE8F6',
  },
  footerPriceLabel: {
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#6D8BAD',
  },
  footerPriceValue: {
    marginTop: 2,
    fontSize: 20,
    fontFamily: Typography.roundedBold,
    color: '#163B68',
  },
  primaryButtonWrap: {
    minWidth: 186,
  },
  primaryButton: {
    borderRadius: 999,
    paddingHorizontal: 22,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#5FA8FF',
  },
  primaryButtonDisabled: {
    backgroundColor: '#BDD9FF',
  },
  primaryButtonText: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  buttonPressed: {
    opacity: 0.82,
  },
});
