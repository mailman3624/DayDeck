import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect } from '@react-navigation/native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { getDeckById, updateDeckListing, type DeckRecord } from '@/lib/decks';
import { useAuth } from '@/providers/auth-provider';

function formatListingStatus(deck: DeckRecord | null) {
  if (!deck) {
    return 'Draft';
  }

  if (deck.saleStatus === 'listed') {
    return deck.isPaid ? `${deck.priceCoins} coins` : 'Free listing';
  }

  if (deck.saleStatus === 'paused') {
    return 'Paused';
  }

  return 'Draft';
}

export default function SellDeckScreen() {
  const params = useLocalSearchParams<{ deckId?: string }>();
  const deckId = typeof params.deckId === 'string' ? params.deckId : '';
  const { authReady, user, profile, isConfigured } = useAuth();
  const [deck, setDeck] = useState<DeckRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isPaid, setIsPaid] = useState(true);
  const [priceCoins, setPriceCoins] = useState('49');

  const canSell = profile?.sellerStatus === 'verified' && ['seller', 'admin'].includes(profile?.role || '');
  const isPurchasedDeck = Boolean(deck?.sourceDeckId);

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
      const nextDeck = await getDeckById(deckId);

      if (!nextDeck) {
        setDeck(null);
        setErrorMessage('Deck was not found.');
        return;
      }

      if (nextDeck.ownerId !== user.uid) {
        setDeck(null);
        setErrorMessage('You can only manage your own deck listings.');
        return;
      }

      setDeck(nextDeck);
      setIsPaid(nextDeck.isPaid || nextDeck.priceCoins > 0);
      setPriceCoins(String(nextDeck.priceCoins || 49));
      setErrorMessage('');
    } catch (error) {
      setDeck(null);
      setErrorMessage(error instanceof Error ? error.message : 'Unable to load this deck.');
    } finally {
      setLoading(false);
    }
  }, [deckId, isConfigured, user]);

  useFocusEffect(
    useCallback(() => {
      void loadDeck();
    }, [loadDeck])
  );

  const parsedPrice = useMemo(() => Number(priceCoins || '0'), [priceCoins]);
  const publishDisabled = !canSell || saving || !deck || isPurchasedDeck || deck.noteCount <= 0 || !deck.title.trim() || (isPaid && (!Number.isFinite(parsedPrice) || parsedPrice <= 0));

  const handlePublish = useCallback(async () => {
    if (!deck || !user) {
      return;
    }

    if (!canSell) {
      Alert.alert('Seller verification required', 'Verify your seller account before publishing paid decks.');
      return;
    }

    if (deck.sourceDeckId) {
      Alert.alert('Resale unavailable', 'Purchased decks cannot be listed for sale again.');
      return;
    }

    if (!deck.title.trim()) {
      Alert.alert('Deck title required', 'Add a clear deck title before publishing.');
      return;
    }

    if (deck.noteCount <= 0) {
      Alert.alert('Add notes first', 'This deck needs at least one note before it can be listed.');
      return;
    }

    if (isPaid && (!Number.isFinite(parsedPrice) || parsedPrice <= 0)) {
      Alert.alert('Invalid price', 'Enter a valid coin price before publishing this deck.');
      return;
    }

    setSaving(true);

    try {
      await updateDeckListing({
        deckId: deck.id,
        ownerId: user.uid,
        isPaid,
        priceCoins: isPaid ? parsedPrice : 0,
        saleStatus: 'listed',
      });

      Alert.alert('Deck listed', 'Your deck is now ready for sale.');
      router.replace('/(tabs)/mydeck');
    } catch (error) {
      Alert.alert('Unable to publish deck', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  }, [canSell, deck, isPaid, parsedPrice, user]);

  const handlePauseListing = useCallback(async () => {
    if (!deck || !user) {
      return;
    }

    setSaving(true);

    try {
      await updateDeckListing({
        deckId: deck.id,
        ownerId: user.uid,
        isPaid: deck.isPaid,
        priceCoins: deck.priceCoins,
        saleStatus: 'paused',
      });

      Alert.alert('Listing paused', 'This deck was removed from sale and returned to private mode.');
      router.replace('/(tabs)/mydeck');
    } catch (error) {
      Alert.alert('Unable to pause listing', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  }, [deck, user]);

  if (!authReady) {
    return (
      <View style={styles.loadingScreen}>
        <StatusBar style="dark" />
        <Text style={styles.loadingText}>Loading deck listing...</Text>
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
          <AnimatedPressable style={({ pressed }) => [styles.backButton, pressed && styles.buttonPressed]} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={18} color="#0B2447" />
          </AnimatedPressable>
          <View style={styles.headerCopy}>
            <Text style={styles.headerEyebrow}>Seller Listing</Text>
            <Text style={styles.headerTitle}>Sell Deck</Text>
          </View>
          <View style={styles.headerChip}>
            <Text style={styles.headerChipText}>{formatListingStatus(deck)}</Text>
          </View>
        </View>

        {loading ? (
          <View style={styles.messageCard}>
            <ActivityIndicator color="#0B2447" />
            <Text style={styles.messageCopy}>Loading deck...</Text>
          </View>
        ) : null}

        {errorMessage ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Could not open listing</Text>
            <Text style={styles.errorCopy}>{errorMessage}</Text>
          </View>
        ) : null}

        {deck ? (
          <>
            <View style={styles.heroCard}>
              {deck.coverImageUrl ? <Image source={{ uri: deck.coverImageUrl }} style={styles.heroImage} contentFit="cover" /> : null}
              <View style={styles.heroBadge}>
                <Ionicons name="sparkles-outline" size={14} color="#0A4D8C" />
                <Text style={styles.heroBadgeText}>Creator storefront</Text>
              </View>
              <Text style={styles.heroTitle}>{deck.title || 'Untitled Deck'}</Text>
              <Text style={styles.heroCopy}>{deck.description || 'Add a short description so buyers know what this deck covers before purchase.'}</Text>

              <View style={styles.heroStats}>
                <View style={styles.heroStatCard}>
                  <Text style={styles.heroStatValue}>{deck.noteCount}</Text>
                  <Text style={styles.heroStatLabel}>Notes</Text>
                </View>
                <View style={styles.heroStatCard}>
                  <Text style={styles.heroStatValue}>{deck.cardCount}</Text>
                  <Text style={styles.heroStatLabel}>Cards</Text>
                </View>
                <View style={styles.heroStatCard}>
                  <Text style={styles.heroStatValue}>{deck.saleStatus === 'listed' ? 'Live' : 'Off'}</Text>
                  <Text style={styles.heroStatLabel}>Status</Text>
                </View>
              </View>
            </View>

            {isPurchasedDeck ? (
              <View style={styles.noticeCard}>
                <Text style={styles.noticeTitle}>Resale unavailable</Text>
                <Text style={styles.noticeCopy}>This deck came from a marketplace purchase, so it stays available for study in your library but cannot be listed for sale again.</Text>
              </View>
            ) : !canSell ? (
              <View style={styles.noticeCard}>
                <Text style={styles.noticeTitle}>Seller verification required</Text>
                <Text style={styles.noticeCopy}>You can keep building decks now. Complete seller verification before publishing paid listings.</Text>
                <AnimatedPressable style={({ pressed }) => [styles.noticeButton, pressed && styles.buttonPressed]} onPress={() => router.push('/seller-application')}>
                  <Text style={styles.noticeButtonText}>Verify as Seller</Text>
                </AnimatedPressable>
              </View>
            ) : null}

            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Listing Mode</Text>
                <Text style={styles.sectionMeta}>Choose how buyers access this deck</Text>
              </View>

              <View style={styles.modeRow}>
                <AnimatedPressable
                  wrapperStyle={styles.modeWrap}
                  style={({ pressed }) => [styles.modeCard, !isPaid && styles.modeCardActive, pressed && styles.buttonPressed]}
                  onPress={() => setIsPaid(false)}>
                  <View style={[styles.modeIcon, { backgroundColor: '#EAF5FF' }]}> 
                    <Ionicons name="gift-outline" size={18} color="#0A4D8C" />
                  </View>
                  <Text style={styles.modeTitle}>Free</Text>
                  <Text style={styles.modeCopy}>Publish publicly without charging coins.</Text>
                </AnimatedPressable>

                <AnimatedPressable
                  wrapperStyle={styles.modeWrap}
                  style={({ pressed }) => [styles.modeCard, isPaid && styles.modeCardActive, pressed && styles.buttonPressed]}
                  onPress={() => setIsPaid(true)}>
                  <View style={[styles.modeIcon, { backgroundColor: '#ECFDF3' }]}> 
                    <Ionicons name="cash-outline" size={18} color="#059669" />
                  </View>
                  <Text style={styles.modeTitle}>Paid</Text>
                  <Text style={styles.modeCopy}>Charge coins and keep this as a seller listing.</Text>
                </AnimatedPressable>
              </View>
            </View>

            <View style={styles.priceCard}>
              <View style={styles.priceHeader}>
                <View>
                  <Text style={styles.priceLabel}>Price in coins</Text>
                  <Text style={styles.priceHint}>Rounded prices convert better and are easier to compare.</Text>
                </View>
              </View>

              <TextInput
                style={[styles.priceInput, !isPaid && styles.disabledInput]}
                value={priceCoins}
                onChangeText={setPriceCoins}
                editable={isPaid}
                keyboardType="number-pad"
                placeholder="49"
                placeholderTextColor="#90A8C3"
              />

              <View style={styles.guidelineRow}>
                <View style={styles.guidelinePill}>
                  <Ionicons name="checkmark-circle-outline" size={14} color="#0A4D8C" />
                  <Text style={styles.guidelineText}>Best for complete, focused decks</Text>
                </View>
                <View style={styles.guidelinePill}>
                  <Ionicons name="layers-outline" size={14} color="#0A4D8C" />
                  <Text style={styles.guidelineText}>{deck.noteCount} notes ready</Text>
                </View>
              </View>
            </View>

            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Before You Publish</Text>
                <Text style={styles.sectionMeta}>Quick checklist</Text>
              </View>
              <View style={styles.checklistCard}>
                <View style={styles.checkRow}>
                  <Ionicons name={deck.title.trim() ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={deck.title.trim() ? '#059669' : '#94A3B8'} />
                  <Text style={styles.checkText}>Deck title is filled in</Text>
                </View>
                <View style={styles.checkRow}>
                  <Ionicons name={deck.noteCount > 0 ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={deck.noteCount > 0 ? '#059669' : '#94A3B8'} />
                  <Text style={styles.checkText}>At least one note has been added</Text>
                </View>
                <View style={styles.checkRow}>
                  <Ionicons name={canSell ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={canSell ? '#059669' : '#94A3B8'} />
                  <Text style={styles.checkText}>Seller account is verified</Text>
                </View>
                <View style={styles.checkRow}>
                  <Ionicons name={!isPaid || (Number.isFinite(parsedPrice) && parsedPrice > 0) ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={!isPaid || (Number.isFinite(parsedPrice) && parsedPrice > 0) ? '#059669' : '#94A3B8'} />
                  <Text style={styles.checkText}>Price is valid for a paid listing</Text>
                </View>
              </View>
            </View>

            <View style={styles.actionColumn}>
              <AnimatedPressable style={({ pressed }) => [styles.primaryButton, publishDisabled && styles.disabledButton, pressed && styles.buttonPressed]} onPress={handlePublish} disabled={publishDisabled}>
                {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryButtonText}>{deck.saleStatus === 'listed' ? 'Update Listing' : 'Publish Deck'}</Text>}
              </AnimatedPressable>

              {deck.saleStatus === 'listed' ? (
                <AnimatedPressable style={({ pressed }) => [styles.secondaryButton, saving && styles.disabledButton, pressed && styles.buttonPressed]} onPress={handlePauseListing} disabled={saving}>
                  <Text style={styles.secondaryButtonText}>Pause Listing</Text>
                </AnimatedPressable>
              ) : null}
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  loadingScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F4F8FC' },
  loadingText: { fontSize: 15, fontFamily: Typography.rounded, color: '#5B7CA2' },
  screen: { flex: 1, backgroundColor: '#F4F8FC' },
  content: { flex: 1 },
  contentContainer: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 28, gap: 18 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backButton: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  headerCopy: { flex: 1 },
  headerEyebrow: { fontSize: 12, letterSpacing: 1.8, textTransform: 'uppercase', fontFamily: Typography.roundedBold, color: '#6B87A8' },
  headerTitle: { marginTop: 2, fontSize: 24, fontFamily: Typography.roundedBold, color: '#0B2447' },
  headerChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: '#FFFFFF' },
  headerChipText: { fontSize: 12, fontFamily: Typography.roundedBold, color: '#0A4D8C' },
  heroCard: { borderRadius: 30, padding: 22, backgroundColor: '#5AA9FF', gap: 16 },
  heroImage: { width: '100%', height: 200, borderRadius: 22, backgroundColor: '#DCEEFF' },
  heroBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#EAF5FF' },
  heroBadgeText: { fontSize: 12, fontFamily: Typography.roundedBold, color: '#0A4D8C' },
  heroTitle: { marginTop: 18, fontSize: 28, lineHeight: 34, fontFamily: Typography.roundedBold, color: '#0B2447' },
  heroCopy: { marginTop: 10, fontSize: 14, lineHeight: 21, fontFamily: Typography.rounded, color: '#EEF7FF' },
  heroStats: { flexDirection: 'row', gap: 10, marginTop: 22 },
  heroStatCard: { flex: 1, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 16, backgroundColor: 'rgba(255,255,255,0.2)' },
  heroStatValue: { fontSize: 18, fontFamily: Typography.roundedBold, color: '#FFFFFF' },
  heroStatLabel: { marginTop: 4, fontSize: 12, fontFamily: Typography.rounded, color: '#EAF5FF' },
  messageCard: { borderRadius: 24, padding: 18, gap: 10, alignItems: 'center', backgroundColor: '#FFFFFF' },
  messageCopy: { fontSize: 13, fontFamily: Typography.rounded, color: '#6F8CAB' },
  errorCard: { borderRadius: 24, padding: 18, backgroundColor: '#FEF2F2' },
  errorTitle: { fontSize: 16, fontFamily: Typography.roundedBold, color: '#991B1B' },
  errorCopy: { marginTop: 6, fontSize: 13, lineHeight: 19, fontFamily: Typography.rounded, color: '#B42318' },
  noticeCard: { borderRadius: 24, padding: 18, backgroundColor: '#FFF7E8', gap: 10 },
  noticeTitle: { fontSize: 16, fontFamily: Typography.roundedBold, color: '#8A4B00' },
  noticeCopy: { fontSize: 13, lineHeight: 19, fontFamily: Typography.rounded, color: '#9A6700' },
  noticeButton: { borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, backgroundColor: '#0B2447' },
  noticeButtonText: { fontSize: 14, fontFamily: Typography.roundedBold, color: '#FFFFFF' },
  section: { gap: 12 },
  sectionHeader: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  sectionTitle: { fontSize: 20, fontFamily: Typography.roundedBold, color: '#0B2447' },
  sectionMeta: { fontSize: 12, fontFamily: Typography.roundedBold, color: '#6B87A8' },
  modeRow: { flexDirection: 'row', gap: 12, alignItems: 'stretch' },
  modeWrap: { flex: 1 },
  modeCard: { borderRadius: 24, padding: 16, backgroundColor: '#FFFFFF' },
  modeCardActive: { borderWidth: 2, borderColor: '#8CC8FF' },
  modeIcon: { width: 42, height: 42, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  modeTitle: { marginTop: 14, fontSize: 16, fontFamily: Typography.roundedBold, color: '#17385E' },
  modeCopy: { marginTop: 6, fontSize: 13, lineHeight: 19, fontFamily: Typography.rounded, color: '#6F8CAB' },
  priceCard: { borderRadius: 28, padding: 18, backgroundColor: '#FFFFFF', gap: 10 },
  priceHeader: { gap: 12 },
  priceLabel: { fontSize: 16, fontFamily: Typography.roundedBold, color: '#17385E' },
  priceHint: { marginTop: 2, fontSize: 13, lineHeight: 19, fontFamily: Typography.rounded, color: '#6F8CAB' },
  priceInput: { minHeight: 56, borderRadius: 20, paddingHorizontal: 16, backgroundColor: '#F4F8FC', fontSize: 24, fontFamily: Typography.roundedBold, color: '#17385E' },
  disabledInput: { opacity: 0.55 },
  guidelineRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  guidelinePill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: '#F4F8FC' },
  guidelineText: { fontSize: 12, fontFamily: Typography.roundedBold, color: '#4D7FB8' },
  checklistCard: { borderRadius: 24, padding: 18, backgroundColor: '#FFFFFF', gap: 12 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkText: { fontSize: 14, fontFamily: Typography.rounded, color: '#17385E' },
  actionColumn: { gap: 12 },
  primaryButton: { borderRadius: 26, alignItems: 'center', justifyContent: 'center', paddingVertical: 16, backgroundColor: '#0B2447' },
  primaryButtonText: { fontSize: 14, fontFamily: Typography.roundedBold, color: '#FFFFFF' },
  secondaryButton: { borderRadius: 26, alignItems: 'center', justifyContent: 'center', paddingVertical: 16, backgroundColor: '#EAF5FF' },
  secondaryButtonText: { fontSize: 14, fontFamily: Typography.roundedBold, color: '#0A4D8C' },
  disabledButton: { opacity: 0.55 },
  buttonPressed: { opacity: 0.9 },
});
