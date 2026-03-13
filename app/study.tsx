import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, DimensionValue, StyleSheet, Text, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { DeckNoteRecord, ReviewRating, getDeckNotes, updateDeckNoteReview } from '@/lib/decks';

const ankiLikeDefaults = {
  learningStepsMinutes: [1, 10],
  graduatingIntervalDays: 1,
  easyIntervalDays: 4,
};

const queuePriority: Record<DeckNoteRecord['queue'], number> = {
  learning: 0,
  review: 1,
  new: 2,
};

function formatMinutes(minutes: number) {
  if (minutes < 60) {
    return `${minutes}m`;
  }

  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${hours}h`;
}

function sortStudyQueue(cards: DeckNoteRecord[]) {
  const prioritizedCards = [...cards].sort((left, right) => {
    const queueDelta = queuePriority[left.queue] - queuePriority[right.queue];

    if (queueDelta !== 0) {
      return queueDelta;
    }

    const leftDue = left.dueAt?.getTime() ?? 0;
    const rightDue = right.dueAt?.getTime() ?? 0;

    if (leftDue !== rightDue) {
      return leftDue - rightDue;
    }

    const leftCreated = left.createdAt?.getTime() ?? 0;
    const rightCreated = right.createdAt?.getTime() ?? 0;
    return leftCreated - rightCreated;
  });

  const groupedCards = prioritizedCards.reduce<Record<number, DeckNoteRecord[]>>((groups, card) => {
    const priority = queuePriority[card.queue];
    groups[priority] = groups[priority] ? [...groups[priority], card] : [card];
    return groups;
  }, {});

  return Object.keys(groupedCards)
    .map((priorityKey) => Number(priorityKey))
    .sort((left, right) => left - right)
    .flatMap((priority) => {
      const bucket = groupedCards[priority] ?? [];

      if (bucket.length <= 2) {
        return bucket;
      }

      const head = bucket[0];
      const middle = bucket.slice(1);

      return [
        head,
        ...middle.sort((left, right) => {
          const leftAnchor = left.dueAt?.getTime() ?? left.createdAt?.getTime() ?? 0;
          const rightAnchor = right.dueAt?.getTime() ?? right.createdAt?.getTime() ?? 0;
          const leftBias = leftAnchor % 3;
          const rightBias = rightAnchor % 3;

          if (leftBias !== rightBias) {
            return leftBias - rightBias;
          }

          return leftAnchor - rightAnchor;
        }),
      ];
    });
}

export default function StudyScreen() {
  const params = useLocalSearchParams<{ deckId?: string; title?: string; due?: string }>();
  const [answerRevealed, setAnswerRevealed] = useState(false);
  const [cards, setCards] = useState<DeckNoteRecord[]>([]);
  const [totalNotes, setTotalNotes] = useState(0);
  const [completedCount, setCompletedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submittingRating, setSubmittingRating] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const deckId = typeof params.deckId === 'string' ? params.deckId : '';
  const deckTitle = typeof params.title === 'string' ? params.title : 'Study Session';
  const currentCard = cards[0] ?? null;
  const remainingDue = cards.length;
  const newCount = cards.filter((card) => card.queue === 'new').length;
  const learningCount = cards.filter((card) => card.queue === 'learning').length;
  const reviewCount = cards.filter((card) => card.queue === 'review').length;
  const currentQueue =
    currentCard?.queue === 'review' ? 'Review' : currentCard?.queue === 'learning' ? 'Learning' : 'New';
  const intervalLabels = useMemo(
    () => ({
      again: `< ${formatMinutes(ankiLikeDefaults.learningStepsMinutes[0])}`,
      hard: formatMinutes(ankiLikeDefaults.learningStepsMinutes[1]),
      good: `${ankiLikeDefaults.graduatingIntervalDays}d`,
      easy: `${ankiLikeDefaults.easyIntervalDays}d`,
    }),
    []
  );
  const sessionTotal = completedCount + remainingDue;
  const revealedProgressCount = completedCount + (answerRevealed && currentCard ? 1 : 0);
  const progressWidth: DimensionValue =
    sessionTotal === 0 ? '0%' : (`${(revealedProgressCount / sessionTotal) * 100}%` as DimensionValue);

  useEffect(() => {
    let cancelled = false;

    const loadCards = async () => {
      if (!deckId) {
        setErrorMessage('Missing deck id.');
        setLoading(false);
        return;
      }

      setLoading(true);

      try {
        const nextCards = await getDeckNotes(deckId);

        if (cancelled) {
          return;
        }

        const validCards = nextCards.filter((card) => card.front.trim() || card.back.trim());
        const dueCards = validCards.filter((card) => !card.dueAt || card.dueAt.getTime() <= Date.now());
        const sortedDueCards = sortStudyQueue(dueCards);

        setTotalNotes(validCards.length);
        setCompletedCount(0);
        setCards(sortedDueCards);
        setAnswerRevealed(false);
        setErrorMessage('');
      } catch (error) {
        if (cancelled) {
          return;
        }

        setErrorMessage(error instanceof Error ? error.message : 'Unable to load study cards.');
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadCards();

    return () => {
      cancelled = true;
    };
  }, [deckId]);

  const progressLabel = useMemo(() => `${Math.min(completedCount + 1, sessionTotal)} / ${sessionTotal}`, [completedCount, sessionTotal]);

  const handleRateCard = async (rating: ReviewRating) => {
    if (!deckId || !currentCard || submittingRating) {
      return;
    }

    setSubmittingRating(true);

    try {
      await updateDeckNoteReview({
        deckId,
        noteId: currentCard.id,
        rating,
      });

      setCards((previous) => previous.slice(1));
      setCompletedCount((previous) => previous + 1);
      setAnswerRevealed(false);

      if (remainingDue <= 1) {
        router.back();
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to save this review result.');
    } finally {
      setSubmittingRating(false);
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

  if (errorMessage) {
    return (
      <View style={styles.screen}>
        <StatusBar style="dark" />
        <View style={styles.centerCard}>
          <Text style={styles.centerTitle}>Could not open study session</Text>
          <Text style={styles.centerCopy}>{errorMessage}</Text>
          <AnimatedPressable
            style={({ pressed }) => [styles.revealButton, pressed && styles.buttonPressed]}
            onPress={() => router.back()}>
            <Text style={styles.revealButtonText}>Back</Text>
          </AnimatedPressable>
        </View>
      </View>
    );
  }

  if (!currentCard) {
    return (
      <View style={styles.screen}>
        <StatusBar style="dark" />
        <View style={styles.centerCard}>
          <Text style={styles.centerTitle}>{totalNotes === 0 ? 'No study cards yet' : 'Nothing due right now'}</Text>
          <Text style={styles.centerCopy}>
            {totalNotes === 0
              ? 'Add notes to this deck first, then come back to start reviewing.'
              : 'You already cleared every due card in this deck. Come back when the next interval arrives.'}
          </Text>
          <AnimatedPressable
            style={({ pressed }) => [styles.revealButton, pressed && styles.buttonPressed]}
            onPress={() => router.back()}>
            <Text style={styles.revealButtonText}>Back to MyDeck</Text>
          </AnimatedPressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />

      <View style={styles.header}>
        <AnimatedPressable
          style={({ pressed }) => [styles.iconButton, pressed && styles.buttonPressed]}
          onPress={() => router.back()}>
          <Ionicons name="close" size={20} color="#0B2447" />
        </AnimatedPressable>

        <View style={styles.headerCopy}>
          <Text style={styles.headerEyebrow}>Study</Text>
          <Text style={styles.headerTitle}>{deckTitle}</Text>
        </View>

        <View style={styles.progressPill}>
          <Text style={styles.progressText}>{progressLabel}</Text>
        </View>
      </View>

      <View style={styles.topStats}>
        <View style={styles.topStatCard}>
          <Text style={[styles.topStatValue, styles.newText]}>{newCount}</Text>
          <Text style={styles.topStatLabel}>New</Text>
        </View>
        <View style={styles.topStatCard}>
          <Text style={[styles.topStatValue, styles.learningText]}>{learningCount}</Text>
          <Text style={styles.topStatLabel}>Learning</Text>
        </View>
        <View style={styles.topStatCard}>
          <Text style={[styles.topStatValue, styles.reviewText]}>{reviewCount}</Text>
          <Text style={styles.topStatLabel}>Review</Text>
        </View>
      </View>

      <View style={styles.sessionRail}>
        <View style={styles.sessionRailTrack}>
          <View
            style={[
              styles.sessionRailFill,
              {
                width: progressWidth,
              },
            ]}
          />
        </View>
        <View style={styles.queueLegend}>
          <Text style={[styles.queueLegendText, styles.newText]}>New {newCount}</Text>
          <Text style={[styles.queueLegendText, styles.learningText]}>Learn {learningCount}</Text>
          <Text style={[styles.queueLegendText, styles.reviewText]}>Review {reviewCount}</Text>
        </View>
      </View>

      <View style={styles.cardShell}>
        <View style={styles.cardTopRow}>
          <View style={styles.cardBadge}>
            <Ionicons name="flash-outline" size={14} color="#0A4D8C" />
            <Text style={styles.cardBadgeText}>Review Card</Text>
          </View>
          <View style={styles.cardStatusPill}>
            <Text style={styles.cardStatusText}>{currentQueue}</Text>
          </View>
        </View>

        <View style={styles.faceBlock}>
          <Text style={styles.faceLabel}>Front</Text>
          <Text style={styles.frontText}>{currentCard.front}</Text>
        </View>

        {answerRevealed ? (
          <>
            <View style={styles.answerDivider} />

            <View style={styles.faceBlock}>
              <Text style={styles.faceLabel}>Back</Text>
              <Text style={styles.backText}>{currentCard.back}</Text>
            </View>

            {currentCard.extra ? (
              <View style={styles.extraCard}>
                <Text style={styles.extraLabel}>Extra</Text>
                <Text style={styles.extraText}>{currentCard.extra}</Text>
              </View>
            ) : null}
          </>
        ) : (
          <View style={styles.hiddenAnswerBlock}>
            <Ionicons name="eye-off-outline" size={20} color="#6B87A8" />
            <Text style={styles.hiddenAnswerTitle}>Think first, then reveal</Text>
            <Text style={styles.hiddenAnswerText}>Reveal the answer when you are ready to grade recall.</Text>
          </View>
        )}
      </View>

      {!answerRevealed ? (
        <AnimatedPressable
          style={({ pressed }) => [styles.revealButton, pressed && styles.buttonPressed]}
          onPress={() => setAnswerRevealed(true)}>
          <Text style={styles.revealButtonText}>Show Answer</Text>
        </AnimatedPressable>
      ) : (
        <View style={styles.ratingSection}>
          <Text style={styles.ratingTitle}>Choose the next interval</Text>
          <Text style={styles.ratingSubtitle}>Anki-style grading decides when this card should come back.</Text>
          <Text style={styles.ratingSettingsText}>
            Steps {ankiLikeDefaults.learningStepsMinutes.join(', ')}m | Graduate {ankiLikeDefaults.graduatingIntervalDays}d | Easy {ankiLikeDefaults.easyIntervalDays}d
          </Text>
          <View style={styles.ratingGrid}>
            <AnimatedPressable
              style={({ pressed }) => [styles.rateButton, styles.againButton, pressed && styles.buttonPressed]}
              onPress={() => void handleRateCard('again')}>
              <Text style={styles.rateLabel}>Again</Text>
              <Text style={styles.rateMeta}>{intervalLabels.again}</Text>
            </AnimatedPressable>

            <AnimatedPressable
              style={({ pressed }) => [styles.rateButton, styles.hardButton, pressed && styles.buttonPressed]}
              onPress={() => void handleRateCard('hard')}>
              <Text style={styles.rateLabel}>Hard</Text>
              <Text style={styles.rateMeta}>{intervalLabels.hard}</Text>
            </AnimatedPressable>

            <AnimatedPressable
              style={({ pressed }) => [styles.rateButton, styles.goodButton, pressed && styles.buttonPressed]}
              onPress={() => void handleRateCard('good')}>
              <Text style={styles.rateLabel}>Good</Text>
              <Text style={styles.rateMeta}>{intervalLabels.good}</Text>
            </AnimatedPressable>

            <AnimatedPressable
              style={({ pressed }) => [styles.rateButton, styles.easyButton, pressed && styles.buttonPressed]}
              onPress={() => void handleRateCard('easy')}>
              <Text style={styles.rateLabel}>Easy</Text>
              <Text style={styles.rateMeta}>{intervalLabels.easy}</Text>
            </AnimatedPressable>
          </View>
        </View>
      )}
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
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 16,
  },
  centerCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 28,
    padding: 24,
    backgroundColor: '#FFFFFF',
  },
  centerTitle: {
    fontSize: 24,
    textAlign: 'center',
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  centerCopy: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    fontFamily: Typography.rounded,
    color: '#6B87A8',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  headerCopy: {
    flex: 1,
  },
  headerEyebrow: {
    fontSize: 12,
    letterSpacing: 1.8,
    textTransform: 'uppercase',
    fontFamily: Typography.roundedBold,
    color: '#6B87A8',
  },
  headerTitle: {
    marginTop: 2,
    fontSize: 24,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  progressPill: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#EAF5FF',
  },
  progressText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  newText: {
    color: '#2563EB',
  },
  learningText: {
    color: '#D97706',
  },
  reviewText: {
    color: '#059669',
  },
  topStats: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  topStatCard: {
    flex: 1,
    borderRadius: 22,
    paddingVertical: 14,
    paddingHorizontal: 14,
    backgroundColor: '#FFFFFF',
  },
  topStatValue: {
    fontSize: 20,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  topStatLabel: {
    marginTop: 4,
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#6B87A8',
  },
  sessionRail: {
    marginTop: 10,
    gap: 10,
  },
  sessionRailTrack: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: '#DDEBFB',
  },
  sessionRailFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#5AA9FF',
  },
  queueLegend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  queueLegendText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
  },
  cardShell: {
    marginTop: 12,
    borderRadius: 32,
    paddingHorizontal: 22,
    paddingVertical: 20,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#EAF5FF',
  },
  cardBadgeText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  cardStatusPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#F1F7FF',
  },
  cardStatusText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#7B92AE',
  },
  faceBlock: {
    marginTop: 20,
    alignItems: 'center',
  },
  faceLabel: {
    fontSize: 12,
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    fontFamily: Typography.roundedBold,
    color: '#6B87A8',
  },
  frontText: {
    marginTop: 18,
    fontSize: 42,
    lineHeight: 50,
    textAlign: 'center',
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  answerDivider: {
    height: 1,
    marginTop: 20,
    backgroundColor: '#DBE8F8',
  },
  backText: {
    marginTop: 14,
    fontSize: 30,
    lineHeight: 36,
    textAlign: 'center',
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  extraCard: {
    marginTop: 18,
    borderRadius: 22,
    padding: 16,
    backgroundColor: '#F8FBFF',
  },
  extraLabel: {
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1.4,
    fontFamily: Typography.roundedBold,
    color: '#6B87A8',
  },
  extraText: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 21,
    fontFamily: Typography.rounded,
    color: '#4F6D8F',
  },
  hiddenAnswerBlock: {
    marginTop: 22,
    alignItems: 'center',
    gap: 10,
  },
  hiddenAnswerTitle: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  hiddenAnswerText: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    fontFamily: Typography.rounded,
    color: '#6B87A8',
  },
  revealButton: {
    marginTop: 14,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    paddingHorizontal: 18,
    backgroundColor: '#0B2447',
  },
  revealButtonText: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  ratingSection: {
    marginTop: 14,
    gap: 10,
    marginHorizontal: 0,
  },
  ratingTitle: {
    fontSize: 14,
    textAlign: 'center',
    fontFamily: Typography.roundedBold,
    color: '#4F6D8F',
  },
  ratingSubtitle: {
    marginTop: -4,
    fontSize: 12,
    textAlign: 'center',
    fontFamily: Typography.rounded,
    color: '#7B92AE',
  },
  ratingSettingsText: {
    fontSize: 11,
    textAlign: 'center',
    fontFamily: Typography.rounded,
    color: '#7B92AE',
  },
  ratingGrid: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
    justifyContent: 'center',
  },
  rateButton: {
    flex: 1,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 60,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderWidth: 1,
  },
  againButton: {
    backgroundColor: '#FEE2E2',
    borderColor: '#F4B8B8',
  },
  hardButton: {
    backgroundColor: '#FEF3C7',
    borderColor: '#F0D88A',
  },
  goodButton: {
    backgroundColor: '#DBEAFE',
    borderColor: '#B2CEF5',
  },
  easyButton: {
    backgroundColor: '#DCFCE7',
    borderColor: '#B6E8C5',
  },
  rateLabel: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  rateMeta: {
    marginTop: 4,
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#5C7898',
  },
  buttonPressed: {
    opacity: 0.9,
  },
});
