import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect } from '@react-navigation/native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { type MarketplaceDeckRecord, getMarketplaceDeckById } from '@/lib/decks';
import { getPurchasedDeckIds } from '@/lib/wallet';
import { useAuth } from '@/providers/auth-provider';

function formatPrice(deck: MarketplaceDeckRecord | null) {
  if (!deck) {
    return '-';
  }

  return deck.isPaid ? `${deck.priceCoins} coins` : 'Free';
}

function formatPublishedAt(value?: Date | null) {
  if (!value) {
    return 'New listing';
  }

  const diffHours = Math.max(0, Math.round((Date.now() - value.getTime()) / (1000 * 60 * 60)));

  if (diffHours < 24) {
    return `${diffHours || 1}h ago`;
  }

  return `${Math.round(diffHours / 24)}d ago`;
}

function getDeckBadge(deck: MarketplaceDeckRecord | null) {
  if (!deck) {
    return 'Marketplace';
  }

  if (deck.noteType === 'reverse') {
    return 'Reverse deck';
  }

  if (deck.noteType === 'cloze') {
    return 'Cloze deck';
  }

  return deck.isPaid ? 'Premium deck' : 'Starter deck';
}

export default function DeckDetailScreen() {
  const params = useLocalSearchParams<{ deckId?: string }>();
  const deckId = typeof params.deckId === 'string' ? params.deckId : '';
  const { authReady, user, isConfigured } = useAuth();
  const [deck, setDeck] = useState<MarketplaceDeckRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [alreadyPurchased, setAlreadyPurchased] = useState(false);

  const loadDeck = useCallback(async () => {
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
      const [nextDeck, purchasedIds] = await Promise.all([
        getMarketplaceDeckById(deckId),
        getPurchasedDeckIds(user.uid),
      ]);

      if (!nextDeck) {
        setDeck(null);
        setErrorMessage('Deck was not found or is no longer live.');
        return;
      }

      setDeck(nextDeck);
      setAlreadyPurchased(purchasedIds.includes(deckId));
      setErrorMessage('');
    } catch (error) {
      setDeck(null);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to open this deck.');
    } finally {
      setLoading(false);
    }
  }, [deckId, isConfigured, user]);

  useFocusEffect(
    useCallback(() => {
      void loadDeck();
    }, [loadDeck])
  );

  const bullets = useMemo(() => {
    if (!deck) {
      return [];
    }

    return [
      `${deck.cardCount} cards ready to study`,
      `${deck.noteCount} notes in this deck`,
      deck.isPaid ? 'One-time coin purchase' : 'Available free right now',
    ];
  }, [deck]);

  const handleBuy = useCallback(() => {
    if (!deck || alreadyPurchased) {
      return;
    }

    router.push({ pathname: '/deck/[deckId]/checkout', params: { deckId: deck.id } });
  }, [alreadyPurchased, deck]);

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
            <Text style={styles.headerTitle}>Deck Detail</Text>
          </View>
          <View style={styles.headerSpacer} />
        </View>

        {loading ? (
          <View style={styles.messageCard}>
            <ActivityIndicator color="#0B57D0" />
            <Text style={styles.messageText}>Loading deck...</Text>
          </View>
        ) : null}

        {errorMessage ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Unable to open deck</Text>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        {deck ? (
          <>
            <View style={styles.heroCard}>
              {deck.coverImageUrl ? <Image source={{ uri: deck.coverImageUrl }} style={styles.heroImage} contentFit="cover" /> : null}
              <View style={styles.heroTopRow}>
                <View style={styles.heroBadge}>
                  <Text style={styles.heroBadgeText}>{alreadyPurchased ? 'Purchased deck' : getDeckBadge(deck)}</Text>
                </View>
                <Text style={styles.heroMeta}>{formatPublishedAt(deck.publishedAt)}</Text>
              </View>

              <Text style={styles.heroTitleText}>{deck.title}</Text>
              <Text style={styles.heroDescription}>{deck.description || 'A clean study deck prepared for the marketplace.'}</Text>

              <View style={styles.heroStatsRow}>
                <View style={styles.heroStatCard}>
                  <Text style={styles.heroStatValue}>{deck.cardCount}</Text>
                  <Text style={styles.heroStatLabel}>Cards</Text>
                </View>
                <View style={styles.heroStatCard}>
                  <Text style={styles.heroStatValue}>{deck.noteCount}</Text>
                  <Text style={styles.heroStatLabel}>Notes</Text>
                </View>
                <View style={styles.heroStatCard}>
                  <Text style={styles.heroStatValue}>{formatPrice(deck)}</Text>
                  <Text style={styles.heroStatLabel}>Price</Text>
                </View>
              </View>
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Creator</Text>
              <View style={styles.creatorRow}>
                <View style={styles.creatorAvatar}>
                  <Text style={styles.creatorAvatarText}>{deck.creator.slice(0, 1)}</Text>
                </View>
                <View style={styles.creatorBody}>
                  <Text style={styles.creatorName}>{deck.creator}</Text>
                  <Text style={styles.creatorMeta}>Published seller listing</Text>
                </View>
              </View>
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>What you get</Text>
              <View style={styles.bulletList}>
                {bullets.map((item) => (
                  <View key={item} style={styles.bulletRow}>
                    <View style={styles.bulletDot} />
                    <Text style={styles.bulletText}>{item}</Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Purchase summary</Text>
              {alreadyPurchased ? <Text style={styles.ownedNotice}>You already purchased this deck.</Text> : null}
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Listing type</Text>
                <Text style={styles.summaryValue}>{deck.isPaid ? 'Paid deck' : 'Free deck'}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Deck format</Text>
                <Text style={styles.summaryValue}>{deck.noteType}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Price</Text>
                <Text style={styles.summaryValue}>{formatPrice(deck)}</Text>
              </View>
            </View>
          </>
        ) : null}
      </ScrollView>

      {deck ? (
        <View style={styles.footerBar}>
          <View>
            <Text style={styles.footerPriceLabel}>Price</Text>
            <Text style={styles.footerPriceValue}>{formatPrice(deck)}</Text>
          </View>
          <AnimatedPressable wrapperStyle={styles.primaryButtonWrap} style={({ pressed }) => [styles.primaryButton, alreadyPurchased && styles.primaryButtonDisabled, pressed && styles.buttonPressed]} disabled={alreadyPurchased} onPress={handleBuy}>
            <Text style={styles.primaryButtonText}>{alreadyPurchased ? 'Already purchased' : deck.isPaid ? 'Buy this deck' : 'Get this deck'}</Text>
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
  heroCard: {
    borderRadius: 30,
    padding: 22,
    backgroundColor: '#EAF3FF',
    gap: 16,
    overflow: 'hidden',
  },
  heroImage: {
    width: '100%',
    height: 220,
    borderRadius: 22,
    backgroundColor: '#DCEEFF',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  heroBadge: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: '#FFFFFF',
  },
  heroBadgeText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#346196',
  },
  heroMeta: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#557AA8',
  },
  heroTitleText: {
    fontSize: 30,
    lineHeight: 36,
    fontFamily: Typography.roundedBold,
    color: '#163B68',
  },
  heroDescription: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: Typography.rounded,
    color: '#56779B',
  },
  heroStatsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  heroStatCard: {
    flex: 1,
    borderRadius: 22,
    padding: 14,
    backgroundColor: '#FFFFFF',
    gap: 4,
  },
  heroStatValue: {
    fontSize: 18,
    fontFamily: Typography.roundedBold,
    color: '#163B68',
  },
  heroStatLabel: {
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#7090B3',
  },
  sectionCard: {
    borderRadius: 26,
    padding: 20,
    backgroundColor: '#F6FAFF',
    gap: 14,
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: Typography.roundedBold,
    color: '#163B68',
  },
  creatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  creatorAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DCEEFF',
  },
  creatorAvatarText: {
    fontSize: 18,
    fontFamily: Typography.roundedBold,
    color: '#1C4A85',
  },
  creatorBody: {
    flex: 1,
    gap: 2,
  },
  creatorName: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#163B68',
  },
  creatorMeta: {
    fontSize: 13,
    fontFamily: Typography.rounded,
    color: '#6D8BAD',
  },
  bulletList: {
    gap: 10,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bulletDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#61A7FF',
  },
  bulletText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: Typography.rounded,
    color: '#4F6F96',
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
    minWidth: 168,
  },
  ownedNotice: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.roundedBold,
    color: '#0B57D0',
  },
  primaryButton: {
    minWidth: 168,
    borderRadius: 999,
    paddingHorizontal: 22,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#5FA8FF',
  },
  primaryButtonText: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  primaryButtonDisabled: {
    backgroundColor: '#BFD9FF',
  },
  buttonPressed: {
    opacity: 0.82,
  },
});
