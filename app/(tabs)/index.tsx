import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { DeckRecord, getUserDeckDueCounts, getUserDecks } from '@/lib/decks';
import { useAuth } from '@/providers/auth-provider';

const AUTO_REFRESH_INTERVAL_MS = 30000;

type ReviewDeck = {
  id: string;
  title: string;
  dueCount: number;
  tag: string;
  accent: string;
  icon: keyof typeof Ionicons.glyphMap;
};

type MarketDeck = {
  id: string;
  title: string;
  creator: string;
  cards: number;
  price: string;
  badge: string;
  accent: string;
  icon: keyof typeof Ionicons.glyphMap;
};

type Category = {
  id: string;
  title: string;
  subtitle: string;
  accent: string;
  icon: keyof typeof Ionicons.glyphMap;
};

const popularDecks: MarketDeck[] = [
  {
    id: 'popular-1',
    title: 'Japanese N5 Launch Pack',
    creator: 'Kana Lab',
    cards: 420,
    price: '$9.99',
    badge: 'Popular',
    accent: '#E0F2FE',
    icon: 'planet-outline',
  },
  {
    id: 'popular-2',
    title: 'Medical Recall Crash Set',
    creator: 'Dr. Beam',
    cards: 310,
    price: '$14.99',
    badge: 'Top Rated',
    accent: '#DCFCE7',
    icon: 'medkit-outline',
  },
  {
    id: 'popular-3',
    title: 'Crypto Trading Signals',
    creator: 'Market Pilot',
    cards: 188,
    price: '$7.99',
    badge: 'Hot',
    accent: '#FEF3C7',
    icon: 'trending-up-outline',
  },
];

const recommendedDecks: MarketDeck[] = [
  {
    id: 'recommended-1',
    title: 'Startup Pitch Vocabulary',
    creator: 'Founders Hub',
    cards: 132,
    price: '$5.99',
    badge: 'For you',
    accent: '#FCE7F3',
    icon: 'briefcase-outline',
  },
  {
    id: 'recommended-2',
    title: 'Frontend Interview Sprint',
    creator: 'Pixel Forge',
    cards: 246,
    price: '$11.99',
    badge: 'Recommended',
    accent: '#E0E7FF',
    icon: 'code-slash-outline',
  },
  {
    id: 'recommended-3',
    title: 'IELTS Writing Boost',
    creator: 'ScoreUp',
    cards: 204,
    price: 'Free',
    badge: 'Try free',
    accent: '#DBEAFE',
    icon: 'create-outline',
  },
];

const categories: Category[] = [
  {
    id: 'language',
    title: 'Languages',
    subtitle: 'TOEIC, JLPT, IELTS',
    accent: '#2563EB',
    icon: 'chatbubbles-outline',
  },
  {
    id: 'business',
    title: 'Business',
    subtitle: 'Sales, finance, trading',
    accent: '#059669',
    icon: 'cash-outline',
  },
  {
    id: 'coding',
    title: 'Coding',
    subtitle: 'React, Python, backend',
    accent: '#7C3AED',
    icon: 'hardware-chip-outline',
  },
  {
    id: 'exam',
    title: 'Exam Prep',
    subtitle: 'Med, law, entrance',
    accent: '#EA580C',
    icon: 'school-outline',
  },
];

function getInitial(nameOrEmail?: string | null) {
  const value = nameOrEmail?.trim();
  return value ? value[0]?.toUpperCase() ?? 'U' : 'U';
}

function getName(nameOrEmail?: string | null) {
  const value = nameOrEmail?.trim();
  if (!value) return 'Learner';
  if (value.includes('@')) return value.split('@')[0];
  return value.split(' ')[0] ?? value;
}

function getDeckAccent(index: number) {
  const palette = ['#DBEAFE', '#DCFCE7', '#EDE9FE', '#FCE7F3'];
  return palette[index % palette.length] ?? '#DBEAFE';
}

function getDeckIcon(noteType: DeckRecord['noteType']): keyof typeof Ionicons.glyphMap {
  switch (noteType) {
    case 'reverse':
      return 'swap-horizontal-outline';
    case 'cloze':
      return 'create-outline';
    case 'basic':
    default:
      return 'albums-outline';
  }
}

export default function HomeTabScreen() {
  const { user, isConfigured } = useAuth();
  const [reviewDecks, setReviewDecks] = useState<ReviewDeck[]>([]);
  const [ownedDecks, setOwnedDecks] = useState<DeckRecord[]>([]);
  const [loadingDecks, setLoadingDecks] = useState(true);
  const label = user?.displayName || user?.email;
  const firstName = getName(label);
  const totalDue = reviewDecks.reduce((sum, deck) => sum + deck.dueCount, 0);
  const totalCards = ownedDecks.reduce((sum, deck) => sum + deck.cardCount, 0);
  const primaryHomeLabel = totalDue > 0 ? 'Continue Learning' : 'Open MyDeck';

  const loadDecks = useCallback(async (mode: 'initial' | 'background' = 'initial') => {
    if (!user || !isConfigured) {
      setOwnedDecks([]);
      setReviewDecks([]);
      setLoadingDecks(false);
      return;
    }

    if (mode === 'initial') {
      setLoadingDecks(true);
    }

    try {
      const decks = await getUserDecks(user.uid);
      const dueByDeck = await getUserDeckDueCounts(user.uid);
      const reviewItems = await Promise.all(
        decks.map(async (deck, index) => {
          return {
            id: deck.id,
            title: deck.title || 'Untitled Deck',
            dueCount: dueByDeck[deck.id] ?? 0,
            tag: deck.noteType === 'reverse' ? 'Reverse' : deck.noteType === 'cloze' ? 'Cloze' : 'Basic',
            accent: getDeckAccent(index),
            icon: getDeckIcon(deck.noteType),
          } satisfies ReviewDeck;
        })
      );

      setOwnedDecks(decks);
      setReviewDecks(reviewItems.filter((deck) => deck.dueCount > 0));
    } finally {
      setLoadingDecks(false);
    }
  }, [isConfigured, user]);

  useFocusEffect(
    useCallback(() => {
      void loadDecks();

      const intervalId = setInterval(() => {
        void loadDecks('background');
      }, AUTO_REFRESH_INTERVAL_MS);

      return () => {
        clearInterval(intervalId);
      };
    }, [loadDecks])
  );

  if (loadingDecks) {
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

      <View style={styles.headerShell}>
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>Marketplace</Text>
            <Text style={styles.title}>DayDeck</Text>
          </View>

          <View style={styles.headerActions}>
            <AnimatedPressable style={({ pressed }) => [styles.searchButton, pressed && styles.buttonPressed]}>
              <Ionicons name="search" size={20} color="#17385E" />
            </AnimatedPressable>

            <AnimatedPressable
              style={({ pressed }) => [styles.avatarButton, pressed && styles.buttonPressed]}
              onPress={() => router.push('/profile')}>
              <Text style={styles.avatarText}>{getInitial(label)}</Text>
            </AnimatedPressable>
          </View>
        </View>
      </View>

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}>
        <View style={styles.heroCard}>
          <View style={styles.heroBadgeRow}>
            <View style={styles.heroBadge}>
              <Ionicons name="flash-outline" size={14} color="#0A4D8C" />
              <Text style={styles.heroBadgeText}>Daily momentum</Text>
            </View>
            <Text style={styles.heroStreak}>7 day streak</Text>
          </View>

          <Text style={styles.heroTitle}>Welcome back, {firstName}</Text>
          <Text style={styles.heroCopy}>
            {totalDue > 0
              ? `You have ${totalDue} cards due today. Finish your reviews first, then browse the marketplace for new premium decks.`
              : 'You are all caught up today. Open MyDeck to manage your library or browse the marketplace for a new deck.'}
          </Text>

          <View style={styles.heroStatsRow}>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatValue}>{totalDue}</Text>
              <Text style={styles.heroStatLabel}>Due today</Text>
            </View>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatValue}>{ownedDecks.length}</Text>
              <Text style={styles.heroStatLabel}>Owned decks</Text>
            </View>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatValue}>{totalCards}</Text>
              <Text style={styles.heroStatLabel}>Cards built</Text>
            </View>
          </View>

          <View style={styles.heroActions}>
            <AnimatedPressable
              wrapperStyle={styles.heroActionWrap}
              style={({ pressed }) => [styles.primaryAction, pressed && styles.buttonPressed]}
              onPress={() => router.push('/(tabs)/mydeck')}>
              <Text style={styles.primaryActionText}>{primaryHomeLabel}</Text>
            </AnimatedPressable>
            <AnimatedPressable
              wrapperStyle={styles.heroActionWrap}
              style={({ pressed }) => [styles.secondaryAction, pressed && styles.buttonPressed]}>
              <Text style={styles.secondaryActionText}>Browse Market</Text>
            </AnimatedPressable>
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Review Due Today</Text>
            <Text style={styles.sectionAction}>See all</Text>
          </View>

          {reviewDecks.length === 0 ? (
            <View style={styles.emptyReviewCard}>
              <Text style={styles.emptyReviewTitle}>Nothing due right now</Text>
              <Text style={styles.emptyReviewCopy}>
                Clear. Open MyDeck to review completed sessions or create more cards to study later.
              </Text>
            </View>
          ) : (
            reviewDecks.map((deck) => (
              <AnimatedPressable
                key={deck.id}
                style={({ pressed }) => [styles.reviewCard, pressed && styles.buttonPressed]}
                onPress={() =>
                  router.push({
                    pathname: '/study',
                    params: {
                      deckId: deck.id,
                      title: deck.title,
                      due: String(deck.dueCount),
                    },
                  })
                }>
                <View style={[styles.reviewIconWrap, { backgroundColor: deck.accent }]}>
                  <Ionicons name={deck.icon} size={20} color="#17385E" />
                </View>
                <View style={styles.reviewBody}>
                  <View style={styles.reviewTopRow}>
                    <Text style={styles.reviewTitle}>{deck.title}</Text>
                    <View style={styles.reviewCountBadge}>
                      <Text style={styles.reviewCountText}>{deck.dueCount}</Text>
                    </View>
                  </View>
                  <Text style={styles.reviewMeta}>{deck.tag}</Text>
                </View>
              </AnimatedPressable>
            ))
          )}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Popular Decks</Text>
            <Text style={styles.sectionAction}>View all</Text>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalList}>
            {popularDecks.map((deck) => (
              <AnimatedPressable
                key={deck.id}
                style={({ pressed }) => [styles.marketCard, { backgroundColor: deck.accent }, pressed && styles.buttonPressed]}>
                <View style={styles.marketTopRow}>
                  <View style={styles.marketIconWrap}>
                    <Ionicons name={deck.icon} size={18} color="#17385E" />
                  </View>
                  <Text style={styles.marketBadge}>{deck.badge}</Text>
                </View>

                <Text style={styles.marketTitle}>{deck.title}</Text>
                <Text style={styles.marketCreator}>by {deck.creator}</Text>
                <Text style={styles.marketMeta}>{deck.cards} cards</Text>

                <View style={styles.marketFooter}>
                  <Text style={styles.marketPrice}>{deck.price}</Text>
                  <Ionicons name="arrow-forward" size={16} color="#17385E" />
                </View>
              </AnimatedPressable>
            ))}
          </ScrollView>
        </View>

        <View style={styles.promoCard}>
          <View style={styles.promoCopyBlock}>
            <Text style={styles.promoEyebrow}>Flash Sale</Text>
            <Text style={styles.promoTitle}>Bundle deals for focused learners</Text>
            <Text style={styles.promoCopy}>
              Buy 2 premium decks today and unlock 20% off selected business and exam packs.
            </Text>
          </View>
          <AnimatedPressable style={({ pressed }) => [styles.promoButton, pressed && styles.buttonPressed]}>
            <Text style={styles.promoButtonText}>See deals</Text>
          </AnimatedPressable>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Recommended For You</Text>
            <Text style={styles.sectionAction}>Refresh</Text>
          </View>

          {recommendedDecks.map((deck) => (
            <AnimatedPressable
              key={deck.id}
              style={({ pressed }) => [styles.recommendedCard, pressed && styles.buttonPressed]}>
              <View style={[styles.recommendedIcon, { backgroundColor: deck.accent }]}>
                <Ionicons name={deck.icon} size={18} color="#17385E" />
              </View>

              <View style={styles.recommendedBody}>
                <Text style={styles.recommendedTitle}>{deck.title}</Text>
                <Text style={styles.recommendedMeta}>
                  {deck.creator} | {deck.cards} cards
                </Text>
              </View>

              <View style={styles.recommendedRight}>
                <Text style={styles.recommendedPrice}>{deck.price}</Text>
                <Text style={styles.recommendedBadge}>{deck.badge}</Text>
              </View>
            </AnimatedPressable>
          ))}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Trending Categories</Text>
            <Text style={styles.sectionAction}>Explore</Text>
          </View>

          <View style={styles.categoryGrid}>
            {categories.map((category) => (
              <AnimatedPressable
                key={category.id}
                wrapperStyle={styles.categoryCardWrap}
                style={({ pressed }) => [styles.categoryCard, pressed && styles.buttonPressed]}>
                <View style={[styles.categoryIconWrap, { backgroundColor: `${category.accent}18` }]}>
                  <Ionicons name={category.icon} size={22} color={category.accent} />
                </View>
                <Text style={styles.categoryTitle}>{category.title}</Text>
                <Text style={styles.categorySubtitle}>{category.subtitle}</Text>
              </AnimatedPressable>
            ))}
          </View>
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
  headerShell: {
    paddingHorizontal: 16,
    paddingTop: 34,
    paddingBottom: 12,
    backgroundColor: '#F4F8FC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  eyebrow: {
    fontSize: 12,
    letterSpacing: 2.4,
    fontFamily: Typography.rounded,
    color: '#6B87A8',
    textTransform: 'uppercase',
  },
  title: {
    marginTop: 4,
    fontSize: 30,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingBottom: 36,
    gap: 22,
  },
  searchButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  avatarButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#BFDBFE',
  },
  avatarText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#1D4ED8',
  },
  heroCard: {
    borderRadius: 30,
    padding: 22,
    backgroundColor: '#5AA9FF',
    overflow: 'hidden',
  },
  heroBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#E6F4FF',
  },
  heroBadgeText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  heroStreak: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#EAF5FF',
  },
  heroTitle: {
    marginTop: 18,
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
  heroStatsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  heroStatCard: {
    flex: 1,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  heroStatValue: {
    fontSize: 20,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  heroStatLabel: {
    marginTop: 4,
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#EAF5FF',
  },
  heroActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 20,
  },
  heroActionWrap: {
    flex: 1,
  },
  primaryAction: {
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    backgroundColor: '#0B2447',
  },
  primaryActionText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  secondaryAction: {
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    backgroundColor: '#FDFEFF',
  },
  secondaryActionText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  section: {
    gap: 14,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 22,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  sectionAction: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
    color: '#4D7FB8',
  },
  reviewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 24,
    padding: 16,
    backgroundColor: '#FFFFFF',
  },
  reviewIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewBody: {
    flex: 1,
  },
  reviewTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  reviewTitle: {
    flex: 1,
    fontSize: 15,
    lineHeight: 22,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  reviewMeta: {
    marginTop: 4,
    fontSize: 13,
    fontFamily: Typography.rounded,
    color: '#7390AF',
  },
  reviewCountBadge: {
    minWidth: 36,
    borderRadius: 999,
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#EAF4FF',
  },
  reviewCountText: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  emptyReviewCard: {
    borderRadius: 24,
    padding: 18,
    backgroundColor: '#FFFFFF',
  },
  emptyReviewTitle: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  emptyReviewCopy: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  horizontalList: {
    gap: 12,
    paddingRight: 4,
  },
  marketCard: {
    width: 220,
    borderRadius: 28,
    padding: 18,
    gap: 12,
  },
  marketTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  marketIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.7)',
  },
  marketBadge: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  marketTitle: {
    fontSize: 19,
    lineHeight: 24,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  marketCreator: {
    fontSize: 13,
    fontFamily: Typography.rounded,
    color: '#45698F',
  },
  marketMeta: {
    fontSize: 13,
    fontFamily: Typography.rounded,
    color: '#45698F',
  },
  marketFooter: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  marketPrice: {
    fontSize: 18,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  promoCard: {
    borderRadius: 28,
    padding: 22,
    backgroundColor: '#0B2447',
    gap: 18,
  },
  promoCopyBlock: {
    gap: 8,
  },
  promoEyebrow: {
    fontSize: 12,
    letterSpacing: 2.2,
    textTransform: 'uppercase',
    fontFamily: Typography.rounded,
    color: '#8CC8FF',
  },
  promoTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  promoCopy: {
    fontSize: 14,
    lineHeight: 21,
    fontFamily: Typography.rounded,
    color: '#D7E9FF',
  },
  promoButton: {
    alignSelf: 'flex-start',
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#5AA9FF',
  },
  promoButtonText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  recommendedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 24,
    padding: 16,
    backgroundColor: '#FFFFFF',
  },
  recommendedIcon: {
    width: 50,
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recommendedBody: {
    flex: 1,
    gap: 4,
  },
  recommendedTitle: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  recommendedMeta: {
    fontSize: 13,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  recommendedRight: {
    alignItems: 'flex-end',
    gap: 6,
  },
  recommendedPrice: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  recommendedBadge: {
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  categoryCardWrap: {
    width: '48%',
    minWidth: 160,
  },
  categoryCard: {
    flex: 1,
    borderRadius: 24,
    padding: 16,
    backgroundColor: '#FFFFFF',
    minHeight: 168,
  },
  categoryIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryTitle: {
    marginTop: 14,
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  categorySubtitle: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  buttonPressed: {
    opacity: 0.9,
  },
});
