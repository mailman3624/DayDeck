import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { getUserDeckDueCounts, getUserDecks } from '@/lib/decks';
import {
  getEffectiveSellerStatus,
  getLatestSellerApplication,
  SellerApplicationRecord,
} from '@/lib/seller-applications';
import { SellerStatus } from '@/lib/user-profile';
import { useAuth } from '@/providers/auth-provider';

const quickActions = [
  {
    id: 'blank',
    title: 'New Deck',
    copy: 'Start a fresh deck and open the full builder.',
    icon: 'add-circle-outline' as const,
    accent: '#0A4D8C',
    tint: '#E0F2FE',
    onPress: () => router.push('/create-deck'),
  },
  {
    id: 'import',
    title: 'Import Notes',
    copy: 'Bring in existing notes, terms, or CSV content.',
    icon: 'download-outline' as const,
    accent: '#059669',
    tint: '#DCFCE7',
  },
];

function formatUpdatedAt(value?: Date | null) {
  if (!value) {
    return 'Edited just now';
  }

  const now = Date.now();
  const diffMinutes = Math.max(0, Math.round((now - value.getTime()) / 60000));

  if (diffMinutes < 60) {
    return `Edited ${diffMinutes || 1}m ago`;
  }

  if (diffMinutes < 1440) {
    return `Edited ${Math.round(diffMinutes / 60)}h ago`;
  }

  return `Edited ${Math.round(diffMinutes / 1440)}d ago`;
}

function getDraftAccent(index: number) {
  const palette = ['#DBEAFE', '#DCFCE7', '#FCE7F3', '#EDE9FE', '#FEF3C7'];
  return palette[index % palette.length] ?? '#DBEAFE';
}

function getSellerPanel(status: SellerStatus = 'none') {
  switch (status) {
    case 'pending':
      return {
        eyebrow: 'Seller review',
        title: 'Verification in progress',
        copy: 'Your identity and payout details are under review. You can keep building decks while waiting.',
        primaryLabel: 'View Submission',
        secondaryLabel: 'Keep Creating',
        accent: '#F59E0B',
        background: '#FFF7E8',
      };
    case 'verified':
      return {
        eyebrow: 'Seller ready',
        title: 'You can price and publish',
        copy: 'Your account is verified. Turn your best private decks into paid listings and manage revenue from here.',
        primaryLabel: 'Sell a Deck',
        secondaryLabel: 'View Listings',
        accent: '#059669',
        background: '#ECFDF3',
      };
    case 'rejected':
      return {
        eyebrow: 'Action needed',
        title: 'Seller verification needs updates',
        copy: 'Your last submission was not approved. Fix the requested details and resubmit when ready.',
        primaryLabel: 'Resubmit Verification',
        secondaryLabel: 'See Feedback',
        accent: '#DC2626',
        background: '#FEF2F2',
      };
    case 'suspended':
      return {
        eyebrow: 'Seller paused',
        title: 'Selling is temporarily unavailable',
        copy: 'Your seller access is paused right now. Existing decks stay safe while the account is under review.',
        primaryLabel: 'Contact Support',
        secondaryLabel: 'Manage Drafts',
        accent: '#7C3AED',
        background: '#F5F3FF',
      };
    case 'none':
    default:
      return {
        eyebrow: 'Grow further',
        title: 'Sell your decks when you are ready',
        copy: 'Anyone can create decks. Verify as a seller only when you want to price, publish, and get paid.',
        primaryLabel: 'Verify as Seller',
        secondaryLabel: 'Learn More',
        accent: '#2563EB',
        background: '#EEF6FF',
      };
  }
}

export default function CreateScreen() {
  const { profile, user, isConfigured } = useAuth();
  const [draftDecks, setDraftDecks] = useState<Awaited<ReturnType<typeof getUserDecks>>>([]);
  const [dueByDeck, setDueByDeck] = useState<Record<string, number>>({});
  const [loadingDrafts, setLoadingDrafts] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [latestSellerApplication, setLatestSellerApplication] = useState<SellerApplicationRecord | null>(null);
  const effectiveSellerStatus = getEffectiveSellerStatus(profile?.sellerStatus, latestSellerApplication);
  const sellerPanel = getSellerPanel(effectiveSellerStatus);
  const canSell = effectiveSellerStatus === 'verified';

  const loadDraftDecks = useCallback(async () => {
    if (!user || !isConfigured) {
      setDraftDecks([]);
      setDueByDeck({});
      setErrorMessage('');
      setLoadingDrafts(false);
      return;
    }

    setLoadingDrafts(true);

    try {
      const [nextDecks, nextDueByDeck] = await Promise.all([
        getUserDecks(user.uid),
        getUserDeckDueCounts(user.uid),
      ]);

      setDraftDecks(nextDecks);
      setDueByDeck(nextDueByDeck);
      setErrorMessage('');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to load your drafts.');
    } finally {
      setLoadingDrafts(false);
    }
  }, [isConfigured, user]);

  useFocusEffect(
    useCallback(() => {
      void loadDraftDecks();
    }, [loadDraftDecks])
  );

  const loadSellerApplication = useCallback(async () => {
    if (!user || !isConfigured) {
      setLatestSellerApplication(null);
      return;
    }

    try {
      setLatestSellerApplication(await getLatestSellerApplication(user.uid));
    } catch {
      setLatestSellerApplication(null);
    }
  }, [isConfigured, user]);

  useFocusEffect(
    useCallback(() => {
      void loadSellerApplication();
    }, [loadSellerApplication])
  );

  const openSellerPrimaryAction = () => {
    switch (effectiveSellerStatus) {
      case 'verified':
        router.push('/(tabs)/mydeck');
        return;
      case 'suspended':
        router.push('/profile');
        return;
      case 'pending':
      case 'rejected':
      case 'none':
      default:
        router.push('/seller-application');
    }
  };

  const openSellerSecondaryAction = () => {
    switch (effectiveSellerStatus) {
      case 'verified':
        router.push('/(tabs)/mydeck');
        return;
      case 'suspended':
        router.push('/(tabs)/create');
        return;
      case 'pending':
        router.push('/create-deck');
        return;
      case 'rejected':
      case 'none':
      default:
        router.push('/seller-application');
    }
  };

  const totalCardsInProgress = draftDecks.reduce((sum, deck) => sum + deck.cardCount, 0);
  const listedDeckCount = canSell ? draftDecks.filter((deck) => deck.visibility === 'public').length : 0;

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}>
        <View style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View style={styles.heroBadge}>
              <Ionicons name="sparkles-outline" size={15} color="#0A4D8C" />
              <Text style={styles.heroBadgeText}>Creator Studio</Text>
            </View>
            <Text style={styles.heroMiniStat}>{canSell ? 'Seller enabled' : 'Private by default'}</Text>
          </View>

          <Text style={styles.heroTitle}>Build decks first. Sell only when it makes sense.</Text>
          <Text style={styles.heroCopy}>
            Draft new sets, import your study material, and polish the card flow. Publishing for sale stays optional.
          </Text>

          <View style={styles.heroStats}>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatValue}>{draftDecks.length}</Text>
              <Text style={styles.heroStatLabel}>Draft decks</Text>
            </View>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatValue}>{totalCardsInProgress}</Text>
              <Text style={styles.heroStatLabel}>Cards in progress</Text>
            </View>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatValue}>{canSell ? String(listedDeckCount).padStart(2, '0') : '--'}</Text>
              <Text style={styles.heroStatLabel}>Listed for sale</Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Quick Start</Text>
            <Text style={styles.sectionAction}>Templates</Text>
          </View>

          {quickActions.map((action) => (
            <AnimatedPressable
              key={action.id}
              style={({ pressed }) => [styles.quickCard, pressed && styles.buttonPressed]}
              onPress={action.onPress}>
              <View style={[styles.quickIconWrap, { backgroundColor: action.tint }]}>
                <Ionicons name={action.icon} size={22} color={action.accent} />
              </View>
              <View style={styles.quickBody}>
                <Text style={styles.quickTitle}>{action.title}</Text>
                <Text style={styles.quickCopy}>{action.copy}</Text>
              </View>
              <Ionicons name="arrow-forward" size={18} color="#5B7CA2" />
            </AnimatedPressable>
          ))}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Continue Editing</Text>
            <Text style={styles.sectionAction}>See all</Text>
          </View>

          {loadingDrafts ? (
            <View style={styles.messageCard}>
              <ActivityIndicator size="small" color="#0A4D8C" />
              <Text style={styles.messageCopy}>Loading drafts...</Text>
            </View>
          ) : errorMessage ? (
            <View style={styles.messageCard}>
              <Text style={styles.messageTitle}>Could not load drafts</Text>
              <Text style={styles.messageCopy}>{errorMessage}</Text>
            </View>
          ) : draftDecks.length === 0 ? (
            <View style={styles.messageCard}>
              <Text style={styles.messageTitle}>No drafts yet</Text>
              <Text style={styles.messageCopy}>Create your first deck and it will show up here for quick editing.</Text>
            </View>
          ) : (
            draftDecks.map((deck, index) => (
              <AnimatedPressable
                key={deck.id}
                style={({ pressed }) => [styles.draftCard, pressed && styles.buttonPressed]}
                onPress={() =>
                  router.push({
                    pathname: '/create-deck',
                    params: { deckId: deck.id },
                  })
                }>
                <View style={[styles.draftAccent, { backgroundColor: getDraftAccent(index) }]} />
                <View style={styles.draftBody}>
                  <Text style={styles.draftTitle}>{deck.title || 'Untitled Deck'}</Text>
                  <Text style={styles.draftMeta}>
                    {deck.cardCount} cards | {formatUpdatedAt(deck.updatedAt)}
                  </Text>
                </View>
                <View style={styles.draftBadge}>
                  <Text style={styles.draftBadgeText}>{(dueByDeck[deck.id] ?? 0) > 0 ? `${dueByDeck[deck.id]} due` : 'Draft'}</Text>
                </View>
              </AnimatedPressable>
            ))
          )}
        </View>

        <View style={[styles.sellerCard, { backgroundColor: sellerPanel.background }]}>
          <Text style={[styles.sellerEyebrow, { color: sellerPanel.accent }]}>{sellerPanel.eyebrow}</Text>
          <Text style={styles.sellerTitle}>{sellerPanel.title}</Text>
          <Text style={styles.sellerCopy}>{sellerPanel.copy}</Text>

          <View style={styles.sellerActionRow}>
            <AnimatedPressable
              wrapperStyle={styles.sellerActionWrap}
              style={({ pressed }) => [
                styles.sellerPrimaryButton,
                { backgroundColor: sellerPanel.accent },
                pressed && styles.buttonPressed,
              ]}
              onPress={openSellerPrimaryAction}>
              <Text style={styles.sellerPrimaryText}>{sellerPanel.primaryLabel}</Text>
            </AnimatedPressable>

            <AnimatedPressable
              wrapperStyle={styles.sellerActionWrap}
              style={({ pressed }) => [styles.sellerSecondaryButton, pressed && styles.buttonPressed]}
              onPress={openSellerSecondaryAction}>
              <Text style={[styles.sellerSecondaryText, { color: sellerPanel.accent }]}>
                {sellerPanel.secondaryLabel}
              </Text>
            </AnimatedPressable>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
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
    gap: 22,
  },
  heroCard: {
    borderRadius: 30,
    padding: 22,
    backgroundColor: '#5AA9FF',
  },
  heroTop: {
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
  heroMiniStat: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#EEF7FF',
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
  quickCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 24,
    padding: 16,
    backgroundColor: '#FFFFFF',
  },
  quickIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickBody: {
    flex: 1,
    gap: 4,
  },
  quickTitle: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  quickCopy: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  draftCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 24,
    padding: 16,
    backgroundColor: '#FFFFFF',
  },
  draftAccent: {
    width: 12,
    alignSelf: 'stretch',
    borderRadius: 999,
  },
  draftBody: {
    flex: 1,
  },
  draftTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  draftMeta: {
    marginTop: 6,
    fontSize: 13,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  draftBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#EEF6FF',
  },
  draftBadgeText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  messageCard: {
    borderRadius: 24,
    padding: 18,
    gap: 8,
    backgroundColor: '#FFFFFF',
  },
  messageTitle: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  messageCopy: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  sellerCard: {
    borderRadius: 30,
    padding: 22,
    gap: 10,
  },
  sellerEyebrow: {
    fontSize: 12,
    letterSpacing: 1.8,
    textTransform: 'uppercase',
    fontFamily: Typography.roundedBold,
  },
  sellerTitle: {
    fontSize: 27,
    lineHeight: 33,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  sellerCopy: {
    fontSize: 14,
    lineHeight: 21,
    fontFamily: Typography.rounded,
    color: '#496987',
  },
  sellerActionRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  sellerActionWrap: {
    flex: 1,
  },
  sellerPrimaryButton: {
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
  },
  sellerPrimaryText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  sellerSecondaryButton: {
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    backgroundColor: '#FFFFFF',
  },
  sellerSecondaryText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
  },
  buttonPressed: {
    opacity: 0.9,
  },
});
