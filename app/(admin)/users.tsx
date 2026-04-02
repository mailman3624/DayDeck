import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { getAdminUsers, type AdminUserSummary } from '@/lib/admin';
import { getFirebaseErrorMessage } from '@/lib/firebase-errors';

function getRoleAccent(role: string) {
  if (role === 'admin') return '#C2410C';
  if (role === 'seller') return '#059669';
  return '#2563EB';
}

function getStatusAccent(status: string) {
  if (status === 'suspended') return '#DC2626';
  if (status === 'verified') return '#059669';
  if (status === 'rejected') return '#B91C1C';
  if (status === 'pending') return '#D97706';
  return '#6A83A0';
}

export default function AdminUsersScreen() {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const nextUsers = await getAdminUsers({ query: query.trim(), limit: 60 });
      setUsers(nextUsers);
      setErrorMessage('');
    } catch (error) {
      setUsers([]);
      setErrorMessage(getFirebaseErrorMessage(error, 'Unable to load users.'));
    } finally {
      setLoading(false);
    }
  }, [query]);

  useFocusEffect(
    useCallback(() => {
      void loadUsers();
    }, [loadUsers])
  );

  const summary = useMemo(() => {
    const adminCount = users.filter((user) => user.role === 'admin').length;
    const verifiedSellerCount = users.filter((user) => user.sellerStatus === 'verified').length;
    const suspendedCount = users.filter((user) => user.sellerStatus === 'suspended').length;

    return [
      { label: 'Admins', value: adminCount, icon: 'shield-outline' as const, tint: '#FFF4E5', accent: '#C2410C' },
      {
        label: 'Verified sellers',
        value: verifiedSellerCount,
        icon: 'storefront-outline' as const,
        tint: '#ECFDF3',
        accent: '#059669',
      },
      {
        label: 'Suspended',
        value: suspendedCount,
        icon: 'pause-circle-outline' as const,
        tint: '#FEF2F2',
        accent: '#DC2626',
      },
    ];
  }, [users]);

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View>
            <Text style={styles.headerEyebrow}>Admin Mode</Text>
            <Text style={styles.headerTitle}>Users</Text>
          </View>
          <AnimatedPressable
            style={({ pressed }) => [styles.headerButton, pressed && styles.buttonPressed]}
            onPress={() => void loadUsers()}>
            <Ionicons name="refresh" size={18} color="#0A4D8C" />
          </AnimatedPressable>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroBadge}>
            <Ionicons name="people-outline" size={14} color="#0A4D8C" />
            <Text style={styles.heroBadgeText}>Account Moderation</Text>
          </View>
          <Text style={styles.heroTitle}>Search exact accounts, review seller state, and step into the user detail workflow.</Text>
          <Text style={styles.heroCopy}>Use a full UID or an exact email match when you need to inspect one person quickly without scanning the whole list.</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search UID or email"
            placeholderTextColor="#7A9CC3"
            style={styles.search}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() => void loadUsers()}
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
            <Text style={styles.loadingText}>Loading users...</Text>
          </View>
        ) : null}

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Account Directory</Text>
          <Text style={styles.sectionMeta}>{users.length} results</Text>
        </View>

        {users.map((user) => (
          <AnimatedPressable
            key={user.uid}
            style={({ pressed }) => [styles.card, pressed && styles.buttonPressed]}
            onPress={() => router.push({ pathname: '/(admin)/user/[uid]', params: { uid: user.uid } })}>
            <View style={styles.cardHeader}>
              <View style={styles.cardHeaderCopy}>
                <Text style={styles.cardTitle} numberOfLines={1}>{user.displayName || user.email || user.uid}</Text>
                <Text style={styles.cardMeta}>{user.email || 'No email on profile'}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#6A83A0" />
            </View>
            <Text style={styles.cardSubMeta}>UID: {user.uid}</Text>
            <View style={styles.badgeRow}>
              <View style={[styles.badge, { borderColor: getRoleAccent(user.role) }]}>
                <Text style={[styles.badgeText, { color: getRoleAccent(user.role) }]}>{user.role}</Text>
              </View>
              <View style={[styles.badge, { borderColor: getStatusAccent(user.sellerStatus) }]}>
                <Text style={[styles.badgeText, { color: getStatusAccent(user.sellerStatus) }]}>{user.sellerStatus}</Text>
              </View>
            </View>
          </AnimatedPressable>
        ))}

        {!loading && !users.length ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No users found</Text>
            <Text style={styles.emptyCopy}>Try a full UID or exact email address to narrow the moderation target.</Text>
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
  cardSubMeta: {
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
