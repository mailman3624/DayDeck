import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';

export default function WelcomeScreen() {
  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />

      <View style={styles.topSection}>
        <View style={styles.logoBadge}>
          <Ionicons name="layers" size={40} color="#0A4D8C" />
        </View>
        <Text style={styles.brand}>DayDeck</Text>
        <Text style={styles.subtitle}>FLASHCARD STUDIO</Text>
      </View>

      <View style={styles.bottomSection}>
        <View style={styles.textBlock}>
          <Text style={styles.title}>Welcome</Text>
          <Text style={styles.copy}>
            Build daily recall habits, keep your decks organized, and review exactly when you need
            to.
          </Text>
        </View>

        <View style={styles.actionRow}>
          <AnimatedPressable
            wrapperStyle={styles.actionButtonWrap}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.buttonPressed]}
            onPress={() => router.push('/login')}>
            <Text style={styles.primaryText}>Sign In</Text>
          </AnimatedPressable>
          <AnimatedPressable
            wrapperStyle={styles.actionButtonWrap}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.buttonPressed]}
            onPress={() => router.push('/register')}>
            <Text style={styles.secondaryText}>Sign Up</Text>
          </AnimatedPressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#FCFEFF',
  },
  topSection: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
    paddingTop: 42,
    paddingBottom: 28,
    backgroundColor: '#FCFEFF',
  },
  logoBadge: {
    width: 88,
    height: 88,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DDEFFF',
    marginBottom: 18,
  },
  brand: {
    fontSize: 40,
    fontWeight: '900',
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
    letterSpacing: 0.3,
  },
  subtitle: {
    marginTop: 10,
    fontSize: 13,
    fontWeight: '700',
    fontFamily: Typography.rounded,
    letterSpacing: 4.5,
    color: '#6A83A0',
  },
  bottomSection: {
    minHeight: 400,
    backgroundColor: '#5AA9FF',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: 24,
    paddingTop: 52,
    paddingBottom: 34,
    justifyContent: 'space-between',
  },
  textBlock: {
    marginTop: 20,
  },
  title: {
    fontSize: 34,
    fontWeight: '900',
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  copy: {
    marginTop: 10,
    fontSize: 14,
    fontFamily: Typography.rounded,
    lineHeight: 21,
    color: '#EAF5FF',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 40,
  },
  actionButtonWrap: {
    flex: 1,
  },
  primaryButton: {
    borderRadius: 28,
    backgroundColor: '#0B2447',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    fontFamily: Typography.rounded,
  },
  secondaryButton: {
    borderRadius: 28,
    backgroundColor: '#FDFEFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
  },
  secondaryText: {
    color: '#17385E',
    fontSize: 15,
    fontWeight: '800',
    fontFamily: Typography.rounded,
  },
  buttonPressed: {
    opacity: 0.92,
  },
});
