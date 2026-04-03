import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { DeckRecord, deleteDeck, getUserDeckDueCounts, getUserDecks } from '@/lib/decks';
import { useAuth } from '@/providers/auth-provider';

const AUTO_REFRESH_INTERVAL_MS = 30000;

function formatUpdatedAt(value?: Date | null) {
  if (!value) {
    return 'Just now';
  }

  const now = Date.now();
  const diffMinutes = Math.max(0, Math.round((now - value.getTime()) / 60000));

  if (diffMinutes < 60) {
    return `${diffMinutes || 1}m ago`;
  }

  if (diffMinutes < 1440) {
    return `${Math.round(diffMinutes / 60)}h ago`;
  }

  return `${Math.round(diffMinutes / 1440)}d ago`;
}

function getNoteTypeLabel(noteType: DeckRecord['noteType']) {
  switch (noteType) {
    case 'reverse':
      return 'Basic + Reverse';
    case 'cloze':
      return 'Cloze';
    case 'basic':
    default:
      return 'Basic';
  }
}

function getDeckAccent(index: number) {
  const palette = ['#DBEAFE', '#DCFCE7', '#FCE7F3', '#EDE9FE', '#FEF3C7'];
  return palette[index % palette.length] ?? '#DBEAFE';
}

export default function MyDeckScreen() {
  const { user, isConfigured, profile } = useAuth();
  const [decks, setDecks] = useState<DeckRecord[]>([]);
  const [dueByDeck, setDueByDeck] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingDeckId, setDeletingDeckId] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const loadDecks = useCallback(async (mode: 'initial' | 'refresh' | 'background' = 'initial') => {
    if (!user || !isConfigured) {
      setDecks([]);
      setErrorMessage('');
      setLoading(false);
      setRefreshing(false);
      return;
    }

    if (mode === 'refresh') {
      setRefreshing(true);
    } else if (mode === 'initial') {
      setLoading(true);
    }

    try {
      const nextDecks = await getUserDecks(user.uid);
      const nextDueByDeck = await getUserDeckDueCounts(user.uid);

      setDecks(nextDecks);
      setDueByDeck(nextDueByDeck);
      setErrorMessage('');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to load your decks.');
    } finally {
      setLoading(false);
      setRefreshing(false);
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

  const totalCards = decks.reduce((sum, deck) => sum + deck.cardCount, 0);
  const totalDue = decks.reduce((sum, deck) => sum + (dueByDeck[deck.id] ?? 0), 0);
  const continueDeck = decks.find((deck) => (dueByDeck[deck.id] ?? 0) > 0) ?? null;
  const canSell = profile?.sellerStatus === 'verified' && ['seller', 'admin'].includes(profile?.role || '');

  const openStudy = (deck: DeckRecord) => {
    if ((dueByDeck[deck.id] ?? 0) <= 0) {
      return;
    }

    router.push({
      pathname: '/study',
      params: {
        deckId: deck.id,
        title: deck.title || 'Untitled Deck',
        due: String(dueByDeck[deck.id] ?? 0),
      },
    });
  };

  const openDeckEditor = (deck: DeckRecord) => {
    router.push({
      pathname: '/create-deck',
      params: {
        deckId: deck.id,
      },
    });
  };

  const openSellDeck = (deck: DeckRecord) => {
    router.push({
      pathname: '/sell-deck' as never,
      params: {
        deckId: deck.id,
      } as never,
    });
  };

  const confirmDeleteDeck = (deck: DeckRecord) => {
    Alert.alert(
      'Remove deck?',
      `This will hide "${deck.title || 'Untitled Deck'}" from your library and marketplace instead of deleting the data permanently.`,
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            void handleDeleteDeck(deck);
          },
        },
      ]
    );
  };

  const handleDeleteDeck = async (deck: DeckRecord) => {
    if (deletingDeckId) {
      return;
    }

    setDeletingDeckId(deck.id);

    try {
      await deleteDeck({ deckId: deck.id, ownerId: user?.uid || '' });
      await loadDecks();
    } catch (error) {
      Alert.alert('Could not remove deck', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setDeletingDeckId('');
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
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadDecks('refresh')} />}>
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroBadge}>
              <Ionicons name="albums-outline" size={15} color="#0A4D8C" />
              <Text style={styles.heroBadgeText}>My Library</Text>
            </View>
            <AnimatedPressable
              style={({ pressed }) => [styles.heroAction, pressed && styles.buttonPressed]}
              onPress={() => router.push('/create-deck')}>
              <Ionicons name="create-outline" size={18} color="#0A4D8C" />
            </AnimatedPressable>
          </View>

          <Text style={styles.heroTitle}>
            {totalDue > 0 ? 'Pick a deck and continue studying.' : 'You are all caught up.'}
          </Text>
          <Text style={styles.heroCopy}>
            {totalDue > 0
              ? 'MyDeck is for using the flashcards you already made: resume reviews, open a deck, and jump back into editing only when needed.'
              : 'You are caught up for now. Open a deck to edit cards, or come back when the next review interval arrives.'}
          </Text>

          <View style={styles.heroStats}>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatValue}>{totalDue}</Text>
              <Text style={styles.heroStatLabel}>Due today</Text>
            </View>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatValue}>{decks.length}</Text>
              <Text style={styles.heroStatLabel}>Ready decks</Text>
            </View>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatValue}>{totalCards}</Text>
              <Text style={styles.heroStatLabel}>Cards built</Text>
            </View>
          </View>
        </View>

        {continueDeck ? (
          <View style={styles.focusCard}>
            <View style={styles.focusTopRow}>
              <View>
                <Text style={styles.focusEyebrow}>Continue Review</Text>
                <Text style={styles.focusTitle}>{continueDeck.title || 'Untitled Deck'}</Text>
              </View>
              <View style={styles.focusBadge}>
                <Text style={styles.focusBadgeText}>{dueByDeck[continueDeck.id] ?? 0} due</Text>
              </View>
            </View>

            <Text style={styles.focusCopy}>
              {continueDeck.description || 'Resume the latest deck and clear todayโ€s review queue.'}
            </Text>

            <View style={styles.focusActions}>
              <AnimatedPressable
                wrapperStyle={styles.focusActionWrap}
                style={({ pressed }) => [styles.primaryAction, pressed && styles.buttonPressed]}
                onPress={() => openStudy(continueDeck)}>
                <Text style={styles.primaryActionText}>Study Now</Text>
              </AnimatedPressable>
              <AnimatedPressable
                wrapperStyle={styles.focusActionWrap}
                style={({ pressed }) => [styles.secondaryAction, pressed && styles.buttonPressed]}
                onPress={() => openDeckEditor(continueDeck)}>
                <Text style={styles.secondaryActionText}>Edit Deck</Text>
              </AnimatedPressable>
            </View>
          </View>
        ) : null}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Your Decks</Text>
          <AnimatedPressable
            style={({ pressed }) => [styles.linkButton, pressed && styles.buttonPressed]}
            onPress={() => router.push('/create-deck')}>
            <Text style={styles.linkText}>Create</Text>
          </AnimatedPressable>
        </View>

        {errorMessage ? (
          <View style={styles.messageCard}>
            <Text style={styles.messageTitle}>Could not load decks</Text>
            <Text style={styles.messageCopy}>{errorMessage}</Text>
          </View>
        ) : null}

        {!errorMessage && decks.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              <Ionicons name="layers-outline" size={28} color="#0A4D8C" />
            </View>
            <Text style={styles.emptyTitle}>No decks yet</Text>
            <Text style={styles.emptyCopy}>
              Create your first deck, add a few notes, and it will show up here automatically.
            </Text>
            <AnimatedPressable
              style={({ pressed }) => [styles.emptyButton, pressed && styles.buttonPressed]}
              onPress={() => router.push('/create-deck')}>
              <Text style={styles.emptyButtonText}>Create First Deck</Text>
            </AnimatedPressable>
          </View>
        ) : null}

        {decks.map((deck, index) => {
          const dueCount = dueByDeck[deck.id] ?? 0;

          return (
            <AnimatedPressable
              key={deck.id}
              style={({ pressed }) => [styles.deckCard, pressed && styles.buttonPressed]}
              onPress={() => openDeckEditor(deck)}>
              <View style={[styles.deckAccent, { backgroundColor: getDeckAccent(index) }]} />
              {deck.coverImageUrl ? <Image source={{ uri: deck.coverImageUrl }} style={styles.deckCover} contentFit="cover" /> : null}
              <View style={styles.deckBody}>
                <View style={styles.deckTopRow}>
                  <Text style={styles.deckTitle}>{deck.title || 'Untitled Deck'}</Text>
                  <View style={styles.badgeRow}>
                    <View style={styles.visibilityBadge}>
                      <Text style={styles.visibilityText}>{deck.visibility}</Text>
                    </View>
                    {deck.saleStatus === 'listed' ? (
                      <View style={styles.saleBadge}>
                        <Text style={styles.saleBadgeText}>{deck.isPaid ? `${deck.priceCoins} coins` : 'Free'}</Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                <Text style={styles.deckDescription}>
                  {deck.description || 'No description yet. Open this deck to continue editing.'}
                </Text>

                <View style={styles.metaRow}>
                  <Text style={styles.metaText}>{getNoteTypeLabel(deck.noteType)}</Text>
                  <Text style={styles.metaDot}>|</Text>
                  <Text style={styles.metaText}>{deck.noteCount} notes</Text>
                  <Text style={styles.metaDot}>|</Text>
                  <Text style={styles.metaText}>{deck.cardCount} cards</Text>
                  <Text style={styles.metaDot}>|</Text>
                  <Text style={styles.metaText}>{dueCount} due</Text>
                </View>

                <View style={styles.footerRow}>
                  <Text style={styles.updatedText}>Updated {formatUpdatedAt(deck.updatedAt)}</Text>
                  <View style={styles.deckMainActions}>
                    {dueCount > 0 ? (
                      <AnimatedPressable
                        style={({ pressed }) => [styles.studyButton, pressed && styles.buttonPressed]}
                        onPress={() => openStudy(deck)}>
                        <Text style={styles.studyButtonText}>Study</Text>
                      </AnimatedPressable>
                    ) : (
                      <View style={styles.caughtUpBadge}>
                        <Ionicons name="checkmark-circle" size={14} color="#059669" />
                        <Text style={styles.caughtUpText}>All caught up</Text>
                      </View>
                    )}
                    {canSell && !deck.sourceDeckId ? (
                      <AnimatedPressable
                        style={({ pressed }) => [styles.sellButton, pressed && styles.buttonPressed]}
                        onPress={() => openSellDeck(deck)}>
                        <Ionicons name="pricetag-outline" size={14} color="#047857" />
                        <Text style={styles.sellButtonText}>{deck.saleStatus === 'listed' ? 'Manage Listing' : 'Sell'}</Text>
                      </AnimatedPressable>
                    ) : null}
                  </View>
                  <View style={styles.deckUtilityActions}>
                    <AnimatedPressable
                      style={({ pressed }) => [styles.editButton, pressed && styles.buttonPressed]}
                      onPress={() => openDeckEditor(deck)}>
                      <Ionicons name="create-outline" size={16} color="#0A4D8C" />
                    </AnimatedPressable>
                    <AnimatedPressable
                      style={({ pressed }) => [
                        styles.deleteButton,
                        deletingDeckId === deck.id && styles.disabledButton,
                        pressed && styles.buttonPressed,
                      ]}
                      onPress={() => confirmDeleteDeck(deck)}>
                      {deletingDeckId === deck.id ? (
                        <ActivityIndicator size="small" color="#B42318" />
                      ) : (
                        <Ionicons name="trash-outline" size={16} color="#B42318" />
                      )}
                    </AnimatedPressable>
                  </View>
                </View>
              </View>
            </AnimatedPressable>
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
    paddingBottom: 28,
    gap: 18,
  },
  heroCard: {
    borderRadius: 30,
    padding: 22,
    backgroundColor: '#5AA9FF',
  },
  heroTopRow: {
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
    backgroundColor: '#EAF5FF',
  },
  heroBadgeText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  heroAction: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF5FF',
  },
  heroTitle: {
    marginTop: 18,
    fontSize: 30,
    lineHeight: 36,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  heroCopy: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 22,
    fontFamily: Typography.rounded,
    color: '#EEF7FF',
  },
  heroStats: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 22,
  },
  heroStatCard: {
    flex: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 16,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  heroStatValue: {
    fontSize: 22,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  heroStatLabel: {
    marginTop: 4,
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#EAF5FF',
  },
  focusCard: {
    borderRadius: 28,
    padding: 20,
    backgroundColor: '#0B2447',
    gap: 10,
  },
  focusTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  focusEyebrow: {
    fontSize: 12,
    letterSpacing: 1.8,
    textTransform: 'uppercase',
    fontFamily: Typography.roundedBold,
    color: '#8CC8FF',
  },
  focusTitle: {
    marginTop: 6,
    fontSize: 24,
    lineHeight: 30,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  focusBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: '#EAF5FF',
  },
  focusBadgeText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  focusCopy: {
    fontSize: 14,
    lineHeight: 21,
    fontFamily: Typography.rounded,
    color: '#D7E9FF',
  },
  focusActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 6,
  },
  focusActionWrap: {
    flex: 1,
  },
  primaryAction: {
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    backgroundColor: '#5AA9FF',
  },
  primaryActionText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  secondaryAction: {
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
  },
  secondaryActionText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 22,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  linkButton: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#EAF5FF',
  },
  linkText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  messageCard: {
    borderRadius: 24,
    padding: 18,
    backgroundColor: '#FEF2F2',
  },
  messageTitle: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#991B1B',
  },
  messageCopy: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#B42318',
  },
  emptyCard: {
    borderRadius: 28,
    padding: 24,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  emptyIcon: {
    width: 62,
    height: 62,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF5FF',
  },
  emptyTitle: {
    marginTop: 16,
    fontSize: 24,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  emptyCopy: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  emptyButton: {
    marginTop: 18,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 13,
    backgroundColor: '#0B2447',
  },
  emptyButtonText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  deckCard: {
    flexDirection: 'row',
    gap: 14,
    borderRadius: 26,
    padding: 16,
    backgroundColor: '#FFFFFF',
  },
  deckAccent: {
    width: 12,
    alignSelf: 'stretch',
    borderRadius: 999,
  },
  deckCover: {
    width: 72,
    height: 72,
    borderRadius: 18,
    alignSelf: 'center',
    backgroundColor: '#EAF5FF',
  },
  deckBody: {
    flex: 1,
  },
  deckTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  deckTitle: {
    flex: 1,
    fontSize: 17,
    lineHeight: 22,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  visibilityBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#EEF6FF',
  },
  saleBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#ECFDF3',
  },
  saleBadgeText: {
    fontSize: 11,
    fontFamily: Typography.roundedBold,
    color: '#047857',
  },
  visibilityText: {
    fontSize: 11,
    textTransform: 'uppercase',
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  deckDescription: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  metaText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#4D7FB8',
  },
  metaDot: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#A1B6CE',
  },
  footerRow: {
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 14,
  },
  updatedText: {
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#7B92AE',
  },
  deckMainActions: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  deckUtilityActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  studyButton: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#0B2447',
  },
  studyButtonText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  caughtUpBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#ECFDF3',
  },
  caughtUpText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#047857',
  },
  sellButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#ECFDF3',
  },
  sellButtonText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#047857',
  },
  editButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF5FF',
  },
  deleteButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
  },
  disabledButton: {
    opacity: 0.7,
  },
  buttonPressed: {
    opacity: 0.9,
  },
});


