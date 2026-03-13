import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';

import { Typography } from '@/constants/typography';

export default function MenuScreen() {
  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <Text style={styles.title}>Menu</Text>
      <Text style={styles.copy}>Shortcuts and extra actions can live here.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F5F7FB',
    padding: 24,
  },
  title: {
    fontSize: 28,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  copy: {
    marginTop: 8,
    fontSize: 14,
    fontFamily: Typography.rounded,
    color: '#6A83A0',
  },
});
