import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';

import { Typography } from '@/constants/typography';

export default function CreateScreen() {
  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <Text style={styles.title}>Create</Text>
      <Text style={styles.copy}>Use this tab for the third section for now.</Text>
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
