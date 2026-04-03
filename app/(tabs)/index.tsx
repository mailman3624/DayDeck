import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { DeckRecord, MarketplaceDeckRecord, getMarketplaceDecks, getUserDeckDueCounts, getUserDecks } from '@/lib/decks';
import { getUnreadUserNotificationCount } from '@/lib/notifications';
import { getPurchasedDeckIds } from '@/lib/wallet';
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

type MarketCategory = {
  id: string;
  label: string;
  color: string;
  predicate: (deck: MarketplaceDeckRecord) => boolean;
};

type CreatorSummary = {
  id: string;
  name: string;
  totalDecks: number;
  freeDecks: number;
  paidDecks: number;
  totalCards: number;
  headline: string;
};

type MarketSection = {
  id: string;
  title: string;
  decks: MarketplaceDeckRecord[];
};

const categoryDefs: MarketCategory[] = [
  { id: 'all', label: 'All', color: '#7DD3CF', predicate: () => true },
  { id: 'free', label: 'Free', color: '#60A5FA', predicate: (deck) => !deck.isPaid },
  { id: 'premium', label: 'Premium', color: '#F59E0B', predicate: (deck) => deck.isPaid },
  { id: 'basic', label: 'Basic', color: '#A78BFA', predicate: (deck) => deck.noteType === 'basic' },
  { id: 'reverse', label: 'Reverse', color: '#FB7185', predicate: (deck) => deck.noteType === 'reverse' },
  { id: 'cloze', label: 'Cloze', color: '#34D399', predicate: (deck) => deck.noteType === 'cloze' },
];

function getInitial(nameOrEmail?: string | null) {
  const value = nameOrEmail?.trim();
  return value ? value[0]?.toUpperCase() ?? 'U' : 'U';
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

function getCardPalette(index: number) {
  const palette = [
    { cover: '#EAF3FF', ink: '#17345F', accent: '#8BC3FF' },
    { cover: '#E3F0FF', ink: '#123A73', accent: '#6DB5FF' },
    { cover: '#F0F7FF', ink: '#24446F', accent: '#9FD0FF' },
    { cover: '#E7F5FF', ink: '#1B4F7A', accent: '#7AC7F7' },
    { cover: '#EDF6FF', ink: '#1D4567', accent: '#93C5FD' },
    { cover: '#EAF4FF', ink: '#213B63', accent: '#A5D8FF' },
  ];

  return palette[index % palette.length] ?? palette[0];
}

function formatPrice(deck: MarketplaceDeckRecord) {
  return deck.isPaid ? `${deck.priceCoins} coins` : 'Free';
}

function formatPublishedAt(value?: Date | null) {
  if (!value) {
    return 'New';
  }

  const diffHours = Math.max(0, Math.round((Date.now() - value.getTime()) / (1000 * 60 * 60)));

  if (diffHours < 24) {
    return `${diffHours || 1}h ago`;
  }

  return `${Math.round(diffHours / 24)}d ago`;
}

function getCoverLabel(deck: MarketplaceDeckRecord) {
  if (deck.noteType === 'reverse') {
    return 'Reverse';
  }

  if (deck.noteType === 'cloze') {
    return 'Cloze';
  }

  return deck.isPaid ? 'Premium' : 'Starter';
}

function buildSections(decks: MarketplaceDeckRecord[]) {
  const latest = decks.slice(0, 8);
  const premium = decks.filter((deck) => deck.isPaid).slice(0, 8);
  const free = decks.filter((deck) => !deck.isPaid).slice(0, 8);
  const basic = decks.filter((deck) => deck.noteType === 'basic').slice(0, 8);
  const reverse = decks.filter((deck) => deck.noteType === 'reverse').slice(0, 8);
  const cloze = decks.filter((deck) => deck.noteType === 'cloze').slice(0, 8);

  return [
    { id: 'latest', title: 'New Arrivals', decks: latest },
    { id: 'premium', title: 'Premium Picks', decks: premium },
    { id: 'free', title: 'Start Free', decks: free },
    { id: 'basic', title: 'Basic Decks', decks: basic },
    { id: 'reverse', title: 'Reverse Decks', decks: reverse },
    { id: 'cloze', title: 'Cloze Decks', decks: cloze },
  ].filter((section) => section.decks.length > 0) satisfies MarketSection[];
}

function buildCreatorSummaries(decks: MarketplaceDeckRecord[]) {
  const grouped = new Map<string, CreatorSummary>();

  decks.forEach((deck) => {
    const existing = grouped.get(deck.creator) ?? {
      id: deck.creator,
      name: deck.creator,
      totalDecks: 0,
      freeDecks: 0,
      paidDecks: 0,
      totalCards: 0,
      headline: deck.title,
    };

    existing.totalDecks += 1;
    existing.totalCards += deck.cardCount;
    existing.freeDecks += deck.isPaid ? 0 : 1;
    existing.paidDecks += deck.isPaid ? 1 : 0;

    if (!existing.headline || deck.cardCount > existing.totalCards) {
      existing.headline = deck.title;
    }

    grouped.set(deck.creator, existing);
  });

  return [...grouped.values()]
    .sort((left, right) => right.totalDecks - left.totalDecks || right.totalCards - left.totalCards)
    .slice(0, 12);
}

function CoverCard({ deck, index, purchasedDeckIds }: { deck: MarketplaceDeckRecord; index: number; purchasedDeckIds: Set<string> }) {
  const palette = getCardPalette(index);
  const isPurchased = purchasedDeckIds.has(deck.id);

  return (
    <AnimatedPressable
      style={({ pressed }) => [styles.coverCard, pressed && styles.buttonPressed]}
      onPress={() => router.push({ pathname: '/deck/[deckId]', params: { deckId: deck.id } })}>
      <View style={[styles.coverArt, { backgroundColor: palette.cover }]}> 
        {deck.coverImageUrl ? <Image source={{ uri: deck.coverImageUrl }} style={styles.coverImage} contentFit="cover" /> : null}
        {deck.coverImageUrl ? <View style={styles.coverOverlay} /> : null}
        <View style={[styles.coverBlobLarge, { backgroundColor: `${palette.accent}55` }]} />
        <View style={[styles.coverBlobSmall, { backgroundColor: `${palette.accent}33` }]} />
        <View style={styles.coverTopRow}>
          <View style={styles.coverTypeBadge}>
            <Text style={[styles.coverTypeText, { color: palette.ink }]}>{getCoverLabel(deck)}</Text>
          </View>
          <View style={[styles.coverPriceBadge, isPurchased && styles.ownedBadge]}>
            <Text style={[styles.coverPriceText, isPurchased && styles.ownedBadgeText, { color: isPurchased ? '#0B57D0' : palette.ink }]}>{isPurchased ? 'Purchased' : formatPrice(deck)}</Text>
          </View>
        </View>
        <View style={styles.coverBody}>
          <Ionicons name={getDeckIcon(deck.noteType)} size={18} color={palette.ink} />
          <Text numberOfLines={3} style={[styles.coverTitle, { color: palette.ink }]}>{deck.title}</Text>
          <Text numberOfLines={1} style={[styles.coverCreator, { color: palette.ink }]}>{deck.creator}</Text>
        </View>
      </View>
      <Text numberOfLines={2} style={styles.cardTitle}>{deck.title}</Text>
      <Text numberOfLines={1} style={styles.cardMeta}>{deck.creator}</Text>
      <View style={styles.cardStatsRow}>
        <Text style={styles.cardStatText}>{deck.cardCount} cards</Text>
        <Text style={styles.cardStatDot}>-</Text>
        <Text style={styles.cardStatText}>{formatPublishedAt(deck.publishedAt)}</Text>
      </View>
    </AnimatedPressable>
  );
}

export default function HomeTabScreen() {
  const { user, profile, isConfigured } = useAuth();
  const [activeTab, setActiveTab] = useState<'decks' | 'creators'>('decks');
  const [activeCategory, setActiveCategory] = useState('all');
  const [reviewDecks, setReviewDecks] = useState<ReviewDeck[]>([]);
  const [ownedDecks, setOwnedDecks] = useState<DeckRecord[]>([]);
  const [marketplaceDecks, setMarketplaceDecks] = useState<MarketplaceDeckRecord[]>([]);
  const [purchasedDeckIds, setPurchasedDeckIds] = useState<Set<string>>(new Set());
  const [loadingDecks, setLoadingDecks] = useState(true);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);

  const label = user?.displayName || user?.email;
  const totalDue = reviewDecks.reduce((sum, deck) => sum + deck.dueCount, 0);
  const totalCards = ownedDecks.reduce((sum, deck) => sum + deck.cardCount, 0);

  const loadDecks = useCallback(async (mode: 'initial' | 'background' = 'initial') => {
    if (!user || !isConfigured) {
      setOwnedDecks([]);
      setReviewDecks([]);
      setMarketplaceDecks([]);
      setLoadingDecks(false);
      return;
    }

    if (mode === 'initial') {
      setLoadingDecks(true);
    }

    try {
      const [decks, dueByDeck, marketDecks, purchasedIds] = await Promise.all([
        getUserDecks(user.uid),
        getUserDeckDueCounts(user.uid),
        getMarketplaceDecks(24),
        getPurchasedDeckIds(user.uid),
      ]);

      const reviewItems = decks.map((deck, index) => ({
        id: deck.id,
        title: deck.title || 'Untitled Deck',
        dueCount: dueByDeck[deck.id] ?? 0,
        tag: deck.noteType === 'reverse' ? 'Reverse' : deck.noteType === 'cloze' ? 'Cloze' : 'Basic',
        accent: getCardPalette(index).cover,
        icon: getDeckIcon(deck.noteType),
      })) satisfies ReviewDeck[];

      setOwnedDecks(decks);
      setReviewDecks(reviewItems.filter((deck) => deck.dueCount > 0));
      setMarketplaceDecks(marketDecks.filter((deck) => deck.ownerId !== user.uid));
      setPurchasedDeckIds(new Set(purchasedIds));
    } finally {
      setLoadingDecks(false);
    }
  }, [isConfigured, user]);

  const loadNotificationCount = useCallback(async () => {
    if (!user || !isConfigured) {
      setUnreadNotificationCount(0);
      return;
    }

    try {
      setUnreadNotificationCount(await getUnreadUserNotificationCount(user.uid));
    } catch {
      setUnreadNotificationCount(0);
    }
  }, [isConfigured, user]);

  useFocusEffect(
    useCallback(() => {
      void loadDecks();
      void loadNotificationCount();

      const intervalId = setInterval(() => {
        void loadDecks('background');
      }, AUTO_REFRESH_INTERVAL_MS);

      return () => {
        clearInterval(intervalId);
      };
    }, [loadDecks, loadNotificationCount])
  );

  const filteredDecks = useMemo(() => {
    const category = categoryDefs.find((item) => item.id === activeCategory) ?? categoryDefs[0];
    return marketplaceDecks.filter(category.predicate);
  }, [activeCategory, marketplaceDecks]);

  const featuredDecks = filteredDecks.slice(0, 5);
  const sections = useMemo(() => buildSections(filteredDecks), [filteredDecks]);
  const creatorSummaries = useMemo(() => buildCreatorSummaries(filteredDecks), [filteredDecks]);

  if (loadingDecks) {
    return (
      <View style={styles.loadingScreen}>
        <StatusBar style="dark" />
        <ActivityIndicator size="large" color="#0F172A" />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />

      <View style={styles.headerShell}>
        <View style={styles.headerTopRow}>
          <View style={styles.marketTabs}>
            <AnimatedPressable style={({ pressed }) => [styles.marketTab, activeTab === 'decks' && styles.marketTabActive, pressed && styles.buttonPressed]} onPress={() => setActiveTab('decks')}>
              <Text style={[styles.marketTabText, activeTab === 'decks' && styles.marketTabTextActive]}>Decks</Text>
            </AnimatedPressable>
            <AnimatedPressable style={({ pressed }) => [styles.marketTab, activeTab === 'creators' && styles.marketTabActive, pressed && styles.buttonPressed]} onPress={() => setActiveTab('creators')}>
              <Text style={[styles.marketTabText, activeTab === 'creators' && styles.marketTabTextActive]}>Creators</Text>
            </AnimatedPressable>
          </View>

          <View style={styles.headerActions}>
            <AnimatedPressable style={({ pressed }) => [styles.avatarButton, pressed && styles.buttonPressed]} onPress={() => router.push('/profile')}>
              {profile?.photoURL ? <Image source={{ uri: profile.photoURL }} style={styles.avatarImage} contentFit="cover" /> : <Text style={styles.avatarText}>{getInitial(label)}</Text>}
              {unreadNotificationCount > 0 ? <View style={styles.avatarBadge}><Text style={styles.avatarBadgeText}>{unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}</Text></View> : null}
            </AnimatedPressable>
          </View>
        </View>
      </View>

      <ScrollView style={styles.content} contentContainerStyle={styles.contentContainer} showsVerticalScrollIndicator={false}>
        {totalDue > 0 ? (
          <AnimatedPressable style={({ pressed }) => [styles.studyStrip, pressed && styles.buttonPressed]} onPress={() => router.push('/(tabs)/mydeck')}>
            <View style={styles.studyStripIcon}>
              <Ionicons name="flash-outline" size={16} color="#0F172A" />
            </View>
            <View style={styles.studyStripBody}>
              <Text style={styles.studyStripTitle}>Resume Reviews</Text>
              <Text style={styles.studyStripCopy}>{totalDue} cards are due across your deck library.</Text>
            </View>
            <View style={styles.studyStripBadge}>
              <Text style={styles.studyStripBadgeText}>{totalCards}</Text>
            </View>
          </AnimatedPressable>
        ) : null}

        {activeTab === 'decks' ? (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryRow}>
              {categoryDefs.map((category) => (
                <AnimatedPressable
                  key={category.id}
                  style={({ pressed }) => [styles.categoryChip, activeCategory === category.id && [styles.categoryChipActive, { backgroundColor: category.color }], pressed && styles.buttonPressed]}
                  onPress={() => setActiveCategory(category.id)}>
                  <Text style={[styles.categoryChipText, activeCategory === category.id && styles.categoryChipTextActive]}>{category.label}</Text>
                </AnimatedPressable>
              ))}
            </ScrollView>

            {featuredDecks.length > 0 ? (
              <View style={styles.section}>
                <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} contentContainerStyle={styles.featuredRow}>
                  {featuredDecks.map((deck, index) => {
                    const palette = getCardPalette(index);
                    return (
                      <AnimatedPressable
                        key={deck.id}
                        style={({ pressed }) => [styles.featuredCard, { backgroundColor: palette.cover }, pressed && styles.buttonPressed]}
                        onPress={() => router.push({ pathname: '/deck/[deckId]', params: { deckId: deck.id } })}>
                        {deck.coverImageUrl ? <Image source={{ uri: deck.coverImageUrl }} style={styles.featuredImage} contentFit="cover" /> : null}
                        {deck.coverImageUrl ? <View style={styles.featuredOverlay} /> : null}
                        <View style={[styles.featuredBlobLarge, { backgroundColor: `${palette.accent}44` }]} />
                        <View style={[styles.featuredBlobSmall, { backgroundColor: `${palette.accent}22` }]} />
                        <View style={styles.featuredHeader}>
                          <View style={styles.featuredBadge}>
                            <Text style={[styles.featuredBadgeText, { color: palette.ink }]}>{purchasedDeckIds.has(deck.id) ? 'Purchased' : deck.isPaid ? 'Premium Listing' : 'Free Listing'}</Text>
                          </View>
                          <Text style={[styles.featuredMeta, { color: palette.ink }]}>{formatPublishedAt(deck.publishedAt)}</Text>
                        </View>
                        <View style={styles.featuredBody}>
                          <Text style={[styles.featuredTitle, { color: palette.ink }]}>{deck.title}</Text>
                          <Text numberOfLines={2} style={[styles.featuredCopy, { color: palette.ink }]}>{deck.description || `${deck.cardCount} cards ready to learn.`}</Text>
                          <View style={styles.featuredFooter}>
                            <View>
                              <Text style={[styles.featuredCreator, { color: palette.ink }]}>by {deck.creator}</Text>
                              <Text style={[styles.featuredCount, { color: palette.ink }]}>{deck.cardCount} cards</Text>
                            </View>
                            <View style={styles.featuredPricePill}>
                              <Text style={styles.featuredPriceText}>{formatPrice(deck)}</Text>
                            </View>
                          </View>
                        </View>
                      </AnimatedPressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No live decks yet</Text>
                <Text style={styles.emptyCopy}>Publish a public deck from My Deck and it will appear here automatically.</Text>
              </View>
            )}

            {sections.map((section) => (
              <View key={section.id} style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>{section.title}</Text>
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.deckRow}>
                  {section.decks.map((deck, index) => (
                    <CoverCard key={deck.id} deck={deck} index={index} purchasedDeckIds={purchasedDeckIds} />
                  ))}
                </ScrollView>
              </View>
            ))}

            {creatorSummaries.length > 0 ? (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Featured Creators</Text>
                </View>

                <View style={styles.creatorPreviewList}>
                  {creatorSummaries.slice(0, 4).map((creator) => (
                    <AnimatedPressable key={creator.id} style={({ pressed }) => [styles.creatorPreviewCard, pressed && styles.buttonPressed]} onPress={() => setActiveTab('creators')}>
                      <View style={styles.creatorPreviewAvatar}>
                        <Text style={styles.creatorPreviewAvatarText}>{getInitial(creator.name)}</Text>
                      </View>
                      <View style={styles.creatorPreviewBody}>
                        <Text style={styles.creatorPreviewName}>{creator.name}</Text>
                        <Text style={styles.creatorPreviewMeta}>{creator.totalDecks} live decks - {creator.totalCards} cards</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                    </AnimatedPressable>
                  ))}
                </View>
              </View>
            ) : null}
          </>
        ) : (
          <View style={styles.creatorSection}>
            {creatorSummaries.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No creators yet</Text>
                <Text style={styles.emptyCopy}>Creator profiles appear here automatically once public decks are live.</Text>
              </View>
            ) : (
              creatorSummaries.map((creator, index) => {
                const palette = getCardPalette(index);
                return (
                  <View key={creator.id} style={styles.creatorCard}>
                    <View style={[styles.creatorAvatar, { backgroundColor: palette.cover }]}> 
                      <Text style={[styles.creatorAvatarText, { color: palette.ink }]}>{getInitial(creator.name)}</Text>
                    </View>
                    <View style={styles.creatorCardBody}>
                      <Text style={styles.creatorName}>{creator.name}</Text>
                      <Text style={styles.creatorHeadline}>{creator.headline}</Text>
                      <View style={styles.creatorStatRow}>
                        <Text style={styles.creatorStatText}>{creator.totalDecks} decks</Text>
                        <Text style={styles.creatorStatDot}>-</Text>
                        <Text style={styles.creatorStatText}>{creator.totalCards} cards</Text>
                        <Text style={styles.creatorStatDot}>-</Text>
                        <Text style={styles.creatorStatText}>{creator.freeDecks} free</Text>
                      </View>
                    </View>
                    <View style={styles.creatorSummaryPill}>
                      <Text style={styles.creatorSummaryPillText}>{creator.paidDecks} paid</Text>
                    </View>
                  </View>
                );
              })
            )}
          </View>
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
    backgroundColor: '#FFFFFF',
  },
  screen: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  headerShell: {
    paddingHorizontal: 18,
    paddingTop: 26,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  marketTabs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  marketTab: {
    paddingBottom: 12,
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  marketTabActive: {
    borderBottomColor: '#7DD3CF',
  },
  marketTabText: {
    fontSize: 22,
    fontFamily: Typography.roundedBold,
    color: '#163B68'
  },
  marketTabTextActive: {
    color: '#63D3CC',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  circleButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFF6FF',
  },
  avatarButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1E3A8A',
  },
  avatarImage: {
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  avatarText: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  avatarBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 20,
    height: 20,
    borderRadius: 999,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DC2626',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  avatarBadgeText: {
    fontSize: 10,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 18,
    paddingBottom: 30,
    gap: 24,
  },
  studyStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 22,
    padding: 14,
    backgroundColor: '#F3F8FF',
  },
  studyStripIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DCEEFF',
  },
  studyStripBody: {
    flex: 1,
  },
  studyStripTitle: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#163B68'
  },
  studyStripCopy: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: Typography.rounded,
    color: '#6B86A6'
  },
  studyStripBadge: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: '#D9EEFF',
  },
  studyStripBadgeText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#2F6FA8',
  },
  categoryRow: {
    gap: 10,
    paddingRight: 18,
  },
  categoryChip: {
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#EFF6FF',
  },
  categoryChipActive: {},
  categoryChipText: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
    color: '#5B6E8A',
  },
  categoryChipTextActive: {
    color: '#FFFFFF',
  },
  section: {
    gap: 14,
  },
  featuredRow: {
    gap: 14,
    paddingRight: 18,
  },
  featuredCard: {
    width: 318,
    height: 186,
    borderRadius: 28,
    padding: 18,
    overflow: 'hidden',
  },
  featuredBlobLarge: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    right: -50,
    top: -24,
  },
  featuredBlobSmall: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    left: -18,
    bottom: -18,
  },
  featuredImage: {
    ...StyleSheet.absoluteFillObject,
  },
  featuredOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(10, 28, 48, 0.22)',
  },
  featuredHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  featuredBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: 'rgba(255,255,255,0.68)',
  },
  featuredBadgeText: {
    fontSize: 11,
    fontFamily: Typography.roundedBold,
  },
  featuredMeta: {
    fontSize: 11,
    fontFamily: Typography.roundedBold,
  },
  featuredBody: {
    flex: 1,
    justifyContent: 'space-between',
    marginTop: 18,
  },
  featuredTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontFamily: Typography.roundedBold,
    maxWidth: '82%',
  },
  featuredCopy: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: Typography.rounded,
    maxWidth: '84%',
  },
  featuredFooter: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  featuredCreator: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
  },
  featuredCount: {
    marginTop: 4,
    fontSize: 12,
    fontFamily: Typography.rounded,
  },
  featuredPricePill: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
  },
  featuredPriceText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#1B3A63',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontFamily: Typography.roundedBold,
    color: '#1B3A63',
  },
  seeAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  seeAllText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#1B3A63',
  },
  deckRow: {
    gap: 18,
    paddingRight: 18,
  },
  coverCard: {
    width: 168,
    gap: 10,
  },
  coverArt: {
    height: 176,
    borderRadius: 24,
    padding: 12,
    overflow: 'hidden',
  },
  coverBlobLarge: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    right: -28,
    top: -16,
  },
  coverBlobSmall: {
    position: 'absolute',
    width: 70,
    height: 70,
    borderRadius: 35,
    left: -14,
    bottom: -14,
  },
  coverImage: {
    ...StyleSheet.absoluteFillObject,
  },
  coverOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(12, 30, 52, 0.18)',
  },
  coverTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  coverTypeBadge: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
    backgroundColor: 'rgba(255,255,255,0.66)',
  },
  coverTypeText: {
    fontSize: 10,
    fontFamily: Typography.roundedBold,
  },
  coverPriceBadge: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
    backgroundColor: 'rgba(255,255,255,0.66)',
  },
  coverPriceText: {
    fontSize: 10,
    fontFamily: Typography.roundedBold,
  },
  ownedBadge: {
    backgroundColor: '#E0EFFF',
  },
  ownedBadgeText: {
    color: '#0B57D0',
  },
  coverBody: {
    flex: 1,
    justifyContent: 'flex-end',
    gap: 8,
  },
  coverTitle: {
    fontSize: 20,
    lineHeight: 24,
    fontFamily: Typography.roundedBold,
  },
  coverCreator: {
    fontSize: 12,
    fontFamily: Typography.rounded,
  },
  cardTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: Typography.roundedBold,
    color: '#111827',
  },
  cardMeta: {
    fontSize: 13,
    fontFamily: Typography.rounded,
    color: '#6B7280',
  },
  cardStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardStatText: {
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#7B92AE',
  },
  cardStatDot: {
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#B7CAE0',
  },
  emptyCard: {
    borderRadius: 26,
    padding: 22,
    backgroundColor: '#F3F8FF',
  },
  emptyTitle: {
    fontSize: 18,
    fontFamily: Typography.roundedBold,
    color: '#163B68'
  },
  emptyCopy: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6B86A6'
  },
  creatorPreviewList: {
    gap: 12,
  },
  creatorPreviewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 22,
    padding: 14,
    backgroundColor: '#F8FAFC',
  },
  creatorPreviewAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DCEEFF',
  },
  creatorPreviewAvatarText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#111827',
  },
  creatorPreviewBody: {
    flex: 1,
  },
  creatorPreviewName: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#111827',
  },
  creatorPreviewMeta: {
    marginTop: 4,
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#64748B',
  },
  creatorSection: {
    gap: 12,
  },
  creatorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 24,
    padding: 16,
    backgroundColor: '#F8FAFC',
  },
  creatorAvatar: {
    width: 58,
    height: 58,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  creatorAvatarText: {
    fontSize: 20,
    fontFamily: Typography.roundedBold,
  },
  creatorCardBody: {
    flex: 1,
  },
  creatorName: {
    fontSize: 18,
    fontFamily: Typography.roundedBold,
    color: '#111827',
  },
  creatorHeadline: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: Typography.rounded,
    color: '#475569',
  },
  creatorStatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  creatorStatText: {
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#64748B',
  },
  creatorStatDot: {
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#B7CAE0',
  },
  creatorSummaryPill: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#D9EEFF',
  },
  creatorSummaryPillText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#2F6FA8',
  },
  buttonPressed: {
    opacity: 0.9,
  },
});
