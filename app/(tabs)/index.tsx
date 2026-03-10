import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Typography } from '@/constants/typography';
import { useAuth } from '@/providers/auth-provider';

function getInitial(nameOrEmail?: string | null) {
  const value = nameOrEmail?.trim();
  return value ? value[0]?.toUpperCase() ?? 'U' : 'U';
}

export default function HomeTabScreen() {
  const { user } = useAuth();
  const label = user?.displayName || user?.email;

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />

      <View style={styles.headerShell}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>DayDeck</Text>
          </View>

          <View style={styles.headerActions}>
            <Pressable style={styles.searchButton}>
              <Ionicons name="search" size={20} color="#000000" />
            </Pressable>

            <Pressable style={styles.avatarButton} onPress={() => router.push('/profile')}>
              <Text style={styles.avatarText}>{getInitial(label)}</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}>
        <View style={styles.placeholderBlock} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F5F7FB',
  },
  headerShell: {
    paddingHorizontal: 12,
    paddingTop: 34,
    paddingBottom: 12,
    backgroundColor: '#FFFFFF',
    zIndex: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    paddingVertical: 6,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  title: {
    fontSize: 28,
    fontFamily: Typography.roundedBold,
    color: '#3B82F6',
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 12,
    paddingBottom: 24,
  },
  placeholderBlock: {
    minHeight: 1200,
  },
  searchButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E5E7EB',
  },
  avatarButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#BFDBFE',
  },
  avatarText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#1D4ED8',
  },
});
