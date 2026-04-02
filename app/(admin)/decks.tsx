import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { getAdminDecks, type AdminDeckSummary } from '@/lib/admin';
import { getFirebaseErrorMessage } from '@/lib/firebase-errors';

function badgeColor(value: string) {
  if (value === 'public' || value === 'listed') return '#059669';
  if (value === 'paused') return '#D97706';
  if (value === 'draft' || value === 'private') return '#2563EB';
  return '#6A83A0';
}

export default function AdminDecksScreen() {
  const [query, setQuery] = useState('');
  const [decks, setDecks] = useState<AdminDeckSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const loadDecks = useCallback(async () => {
    setLoading(true);

    const trimmed = query.trim();
    const params = trimmed
      ? trimmed.length >= 16
        ? { deckId: trimmed, limit: 30 }
        : { ownerId: trimmed, limit: 30 }
      : { limit: 60 };

    try {
      const nextDecks = await getAdminDecks(params);
      setDecks(nextDecks);
      setErrorMessage('');
    } catch (error) {
      setDecks([]);
      setErrorMessage(getFirebaseErrorMessage(error, 'Unable to load decks.'));
    } finally {
      setLoading(false);
    }
  }, [query]);

  useFocusEffect(
    useCallback(() => {
      void loadDecks();
    }, [loadDecks])
  );

  const summary = useMemo(() => {
    const publicCount = decks.filter((deck) => deck.visibility === 'public').length;
    const listedCount = decks.filter((deck) => deck.saleStatus === 'listed').length;
    const paidCount = decks.filter((deck) => deck.isPaid).length;

    return [
      { label: 'Public', value: publicCount, icon: 'globe-outline' as const, tint: '#ECFDF3', accent: '#059669' },
      { label: 'Listed', value: listedCount, icon: 'pricetag-outline' as const, tint: '#EEF6FF', accent: '#2563EB' },
      { label: 'Paid', value: paidCount, icon: 'cash-outline' as const, tint: '#FFF7E8', accent: '#D97706' },
    ];
  }, [decks]);

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View>
            <Text style={styles.headerEyebrow}>Admin Mode</Text>
            <Text style={styles.headerTitle}>Decks</Text>
          </View>
          <AnimatedPressable
            style={({ pressed }) => [styles.headerButton, pressed && styles.buttonPressed]}
            onPress={() => void loadDecks()}>
            <Ionicons name="refresh" size={18} color="#0A4D8C" />
          </AnimatedPressable>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroBadge}>
            <Ionicons name="albums-outline" size={14} color="#0A4D8C" />
            <Text style={styles.heroBadgeText}>Marketplace Moderation</Text>
          </View>
          <Text style={styles.heroTitle}>Search decks fast, scan listing state, and step into moderation details.</Text>
          <Text style={styles.heroCopy}>Use deck id for an exact record, or owner id when a creator needs review across multiple listings.</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search deckId or ownerId"
            placeholderTextColor="#7A9CC3"
            style={styles.search}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() => void loadDecks()}
          />
        </View>

        <View style={styles.summaryRow}>
          {summary.map((item) => (
            <View key={item.label} style={styles.summaryCard}>
              <View style={[styles.summaryIcon, { backgroundColor: item.tint }]}>
                <Ionicons name={item.icon} size={16} color={item.accent} />
              </View>
              <Text style={styles.summaryLabel}>{item.label}</Text>
              <Text style={[styles.summaryValue, { color: item.accent }]}>{item.value}</Text>
            </View>
          ))}
        </View>

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color="#0B2447" />
            <Text style={styles.loadingText}>Loading decks...</Text>
          </View>
        ) : null}

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Deck Library</Text>
          <Text style={styles.sectionMeta}>{decks.length} results</Text>
        </View>

        {decks.map((deck) => (
          <AnimatedPressable
            key={deck.id}
            style={({ pressed }) => [styles.card, pressed && styles.buttonPressed]}
            onPress={() => router.push({ pathname: '/(admin)/deck/[deckId]', params: { deckId: deck.id } })}>
            <View style={styles.cardHeader}>
              <View style={styles.cardHeaderCopy}>
                <Text style={styles.cardTitle} numberOfLines={1}>{deck.title || deck.id}</Text>
                <Text style={styles.cardMeta}>Owner: {deck.ownerId || '-'}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#6A83A0" />
            </View>
            <Text style={styles.cardDescription} numberOfLines={2}>{deck.description || 'No description'}</Text>
            <View style={styles.badgeRow}>
              <View style={[styles.badge, { borderColor: badgeColor(deck.visibility) }]}>
                <Text style={[styles.badgeText, { color: badgeColor(deck.visibility) }]}>{deck.visibility}</Text>
              </View>
              <View style={[styles.badge, { borderColor: badgeColor(deck.saleStatus) }]}>
                <Text style={[styles.badgeText, { color: badgeColor(deck.saleStatus) }]}>{deck.saleStatus}</Text>
              </View>
              <View style={[styles.badge, { borderColor: deck.isPaid ? '#D97706' : '#059669' }]}>
                <Text style={[styles.badgeText, { color: deck.isPaid ? '#D97706' : '#059669' }]}>
                  {deck.isPaid ? `${deck.priceCoins} coins` : 'Free'}
                </Text>
              </View>
            </View>
          </AnimatedPressable>
        ))}

        {!loading && !decks.length ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No decks found</Text>
            <Text style={styles.emptyCopy}>Try a full deck id for one record or an owner id to inspect a creator library.</Text>
          </View>
        ) : null}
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
  headerEyebrow: {
    fontSize: 12,
    letterSpacing: 1.2,
    fontFamily: Typography.roundedBold,
    color: '#6A83A0',
    textTransform: 'uppercase',
  },
  headerTitle: {
    marginTop: 4,
    fontSize: 26,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF5FF',
  },
  heroCard: {
    borderRadius: 30,
    padding: 22,
    backgroundColor: '#5AA9FF',
    gap: 12,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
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
  heroTitle: {
    fontSize: 26,
    lineHeight: 32,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  heroCopy: {
    fontSize: 13,
    lineHeight: 20,
    fontFamily: Typography.rounded,
    color: '#EEF7FF',
  },
  search: {
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    fontSize: 14,
    fontFamily: Typography.rounded,
    color: '#0B2447',
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  summaryCard: {
    flex: 1,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    padding: 14,
    gap: 6,
  },
  summaryIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryLabel: {
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#6A83A0',
  },
  summaryValue: {
    fontSize: 20,
    fontFamily: Typography.roundedBold,
  },
  loadingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    padding: 18,
  },
  loadingText: {
    fontSize: 13,
    fontFamily: Typography.rounded,
    color: '#375175',
  },
  errorText: {
    fontSize: 13,
    fontFamily: Typography.rounded,
    color: '#B91C1C',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionTitle: {
    fontSize: 22,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  sectionMeta: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#6A83A0',
  },
  card: {
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    padding: 16,
    gap: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardHeaderCopy: {
    flex: 1,
    gap: 2,
  },
  cardTitle: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  cardMeta: {
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  cardDescription: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#4F6D92',
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: '#FFFFFF',
  },
  badgeText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    textTransform: 'capitalize',
  },
  emptyCard: {
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    padding: 18,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  emptyCopy: {
    fontSize: 12,
    lineHeight: 18,
    fontFamily: Typography.rounded,
    color: '#6A83A0',
  },
  buttonPressed: {
    opacity: 0.85,
  },
});
