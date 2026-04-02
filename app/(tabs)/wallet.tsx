import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { getFirebaseErrorMessage } from '@/lib/firebase-errors';
import { cleanupExpiredTopUps, getWallet, getWalletTransactions, WalletTransactionRecord } from '@/lib/wallet';
import { useAuth } from '@/providers/auth-provider';

const walletActions = [
  {
    id: 'topup',
    title: 'Top Up Coin',
    copy: 'Add Coin for deck purchases and faster checkout.',
    icon: 'add-circle-outline' as const,
    accent: '#0A4D8C',
    tint: '#E0F2FE',
  },
  {
    id: 'withdraw',
    title: 'Withdraw',
    copy: 'Move cleared seller earnings to your payout account.',
    icon: 'arrow-up-circle-outline' as const,
    accent: '#059669',
    tint: '#DCFCE7',
  },
];

function formatMoney(amount: number) {
  return `${amount.toFixed(2)} Coin`;
}

function formatTransactionTitle(transaction: WalletTransactionRecord) {
  switch (transaction.type) {
    case 'top_up':
      return 'Coin top up';
    case 'withdrawal':
      return 'Withdrawal request';
    case 'purchase':
      return 'Deck purchase';
    case 'sale':
      return 'Deck sale';
    case 'refund':
      return 'Wallet refund';
    default:
      return 'Wallet activity';
  }
}

function getTransactionDisplayDate(transaction: WalletTransactionRecord) {
  if (transaction.type === 'top_up' && transaction.status === 'paid') {
    return transaction.updatedAt ?? transaction.createdAt ?? null;
  }

  return transaction.createdAt ?? transaction.updatedAt ?? null;
}

function formatWalletDate(date?: Date | null) {
  if (!date) {
    return 'Unknown time';
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Bangkok',
  }).format(date);
}

function formatTransactionMeta(transaction: WalletTransactionRecord) {
  const channelLabel =
    transaction.channel === 'promptpay'
      ? 'PromptPay'
      : transaction.channel === 'mobile_banking'
        ? 'Mobile Banking'
        : 'System';

  return `${transaction.status} | ${channelLabel}`;
}

function getTransactionAccent(transaction: WalletTransactionRecord) {
  return transaction.direction === 'in' ? '#047857' : '#B42318';
}

function formatTransactionAmount(transaction: WalletTransactionRecord) {
  const prefix = transaction.direction === 'in' ? '+' : '-';
  return `${prefix}${formatMoney(transaction.amount)}`;
}

function isVisibleWalletActivity(transaction: WalletTransactionRecord) {
  if (transaction.type === 'top_up' || transaction.type === 'purchase') {
    return transaction.status === 'paid';
  }

  return transaction.type === 'sale' || transaction.type === 'withdrawal';
}

export default function WalletScreen() {
  const { user, profile, isConfigured } = useAuth();
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [wallet, setWallet] = useState({
    availableBalance: 0,
    pendingBalance: 0,
    pendingWithdrawalBalance: 0,
    totalSpent: 0,
    totalEarned: 0,
    totalTopUp: 0,
    totalWithdrawn: 0,
  });
  const [transactions, setTransactions] = useState<WalletTransactionRecord[]>([]);

  const loadWallet = useCallback(async () => {
    if (!user || !isConfigured) {
      setWallet({
        availableBalance: 0,
        pendingBalance: 0,
        pendingWithdrawalBalance: 0,
        totalSpent: 0,
        totalEarned: 0,
        totalTopUp: 0,
        totalWithdrawn: 0,
      });
      setTransactions([]);
      setErrorMessage('');
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      try {
        await cleanupExpiredTopUps();
      } catch {
        // Wallet data should still load even if cleanup is unavailable.
      }

      const [walletRecord, transactionRecords] = await Promise.all([
        getWallet(user.uid),
        getWalletTransactions(user.uid, 8),
      ]);

      setWallet({
        availableBalance: walletRecord.availableBalance,
        pendingBalance: walletRecord.pendingBalance,
        pendingWithdrawalBalance: walletRecord.pendingWithdrawalBalance,
        totalSpent: walletRecord.totalSpent,
        totalEarned: walletRecord.totalEarned,
        totalTopUp: walletRecord.totalTopUp,
        totalWithdrawn: walletRecord.totalWithdrawn,
      });
      setTransactions(transactionRecords.filter(isVisibleWalletActivity));
      setErrorMessage('');
    } catch (error) {
      setErrorMessage(getFirebaseErrorMessage(error, 'Unable to load wallet data.'));
    } finally {
      setLoading(false);
    }
  }, [isConfigured, user]);

  useFocusEffect(
    useCallback(() => {
      void loadWallet();
    }, [loadWallet])
  );

  const quickActions = walletActions.filter((action) => {
    if (action.id === 'withdraw') {
      return profile?.role === 'seller' || profile?.role === 'admin';
    }

    return true;
  });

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
        showsVerticalScrollIndicator={false}>
        <View style={styles.heroCard}>
          <View style={styles.heroBadge}>
            <Ionicons name="wallet-outline" size={15} color="#0A4D8C" />
            <Text style={styles.heroBadgeText}>Wallet</Text>
          </View>

          <Text style={styles.heroTitle}>Track spending, earnings, and available balance.</Text>
          <Text style={styles.heroCopy}>
            Keep buyer payments and seller payouts in one place, then move funds when you are ready.
          </Text>

          <View style={styles.balanceCard}>
            <Text style={styles.balanceLabel}>Available balance</Text>
            <Text style={styles.balanceValue}>{formatMoney(wallet.availableBalance)}</Text>
            <Text style={styles.balanceMeta}>{formatMoney(wallet.pendingBalance)} pending top up</Text>
            <Text style={styles.balanceMeta}>{formatMoney(wallet.pendingWithdrawalBalance)} pending withdrawal</Text>
          </View>

          <View style={styles.statRow}>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>{formatMoney(wallet.totalTopUp)}</Text>
              <Text style={styles.statLabel}>Total top up</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>{formatMoney(wallet.totalWithdrawn)}</Text>
              <Text style={styles.statLabel}>Total withdrawn</Text>
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Quick Actions</Text>
            <Text style={styles.sectionAction}>Payments</Text>
          </View>

          {quickActions.map((action) => (
            <AnimatedPressable
              key={action.id}
              style={({ pressed }) => [styles.actionCard, pressed && styles.buttonPressed]}
              onPress={() => {
                if (action.id === 'topup') {
                  router.push('/top-up');
                  return;
                }

                if (action.id === 'withdraw') {
                  router.push('/withdraw');
                }
              }}>
              <View style={[styles.actionIconWrap, { backgroundColor: action.tint }]}>
                <Ionicons name={action.icon} size={22} color={action.accent} />
              </View>
              <View style={styles.actionBody}>
                <Text style={styles.actionTitle}>{action.title}</Text>
                <Text style={styles.actionCopy}>{action.copy}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#6B87A8" />
            </AnimatedPressable>
          ))}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Recent Activity</Text>
            <Text style={styles.sectionAction}>Latest</Text>
          </View>

          {errorMessage ? (
            <View style={styles.messageCard}>
              <Text style={styles.messageTitle}>Could not load wallet</Text>
              <Text style={styles.messageCopy}>{errorMessage}</Text>
            </View>
          ) : transactions.length === 0 ? (
            <View style={styles.messageCard}>
              <Text style={styles.messageTitle}>No wallet activity yet</Text>
              <Text style={styles.messageCopy}>Top up your wallet to start generating payment history here.</Text>
            </View>
          ) : (
            transactions.map((entry) => (
              <View key={entry.id} style={styles.activityCard}>
                <View style={styles.activityBody}>
                  <Text style={styles.activityTitle}>{formatTransactionTitle(entry)}</Text>
                  <Text style={styles.activityMeta}>{formatTransactionMeta(entry)}</Text>
                  <Text style={styles.activityTime}>{formatWalletDate(getTransactionDisplayDate(entry))}</Text>
                </View>
                <Text style={[styles.activityAmount, { color: getTransactionAccent(entry) }]}>
                  {formatTransactionAmount(entry)}
                </Text>
              </View>
            ))
          )}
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
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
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
  balanceCard: {
    marginTop: 22,
    borderRadius: 24,
    padding: 18,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  balanceLabel: {
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    fontFamily: Typography.roundedBold,
    color: '#EAF5FF',
  },
  balanceValue: {
    marginTop: 10,
    fontSize: 34,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  balanceMeta: {
    marginTop: 6,
    fontSize: 13,
    fontFamily: Typography.rounded,
    color: '#EAF5FF',
  },
  statRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  statCard: {
    flex: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 16,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  statValue: {
    fontSize: 20,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  statLabel: {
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
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 24,
    padding: 16,
    backgroundColor: '#FFFFFF',
  },
  actionIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBody: {
    flex: 1,
    gap: 4,
  },
  actionTitle: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  actionCopy: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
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
  activityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    borderRadius: 24,
    padding: 16,
    backgroundColor: '#FFFFFF',
  },
  activityBody: {
    flex: 1,
    gap: 4,
  },
  activityTitle: {
    fontSize: 15,
    lineHeight: 21,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  activityMeta: {
    fontSize: 13,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
    textTransform: 'capitalize',
  },
  activityTime: {
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#8AA0B8',
  },
  activityAmount: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
  },
  buttonPressed: {
    opacity: 0.9,
  },
});
