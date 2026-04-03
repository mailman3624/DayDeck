import { Ionicons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Typography } from '@/constants/typography';
import { useAuth } from '@/providers/auth-provider';

const ACTIVE_COLOR = '#3B82F6';
const INACTIVE_COLOR = '#A0A4AB';
const CREATE_BUTTON_COLOR = '#5AA9FF';

export default function TabsLayout() {
  const { authReady, user, profile } = useAuth();

  if (!authReady) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color="#0B2447" />
      </View>
    );
  }

  if (!user) {
    return <Redirect href="/login" />;
  }

  if (profile?.role === 'admin') {
    return <Redirect href="/(admin)" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: ACTIVE_COLOR,
        tabBarInactiveTintColor: INACTIVE_COLOR,
        tabBarShowLabel: true,
        tabBarHideOnKeyboard: true,
        tabBarStyle: styles.tabBar,
        tabBarLabelStyle: styles.tabLabel,
        tabBarItemStyle: styles.tabItem,
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => <Ionicons name="home-outline" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="mydeck"
        options={{
          title: 'MyDeck',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="albums-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="create"
        options={{
          title: 'Create',
          tabBarLabel: '',
          tabBarIcon: ({ focused }) => (
            <View style={[styles.createButton, focused && styles.createButtonActive]}>
              <Ionicons name="add" size={26} color="#FFFFFF" />
            </View>
          ),
          tabBarItemStyle: styles.createTabItem,
        }}
      />
      <Tabs.Screen
        name="wallet"
        options={{
          title: 'Wallet',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="wallet-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="dashboard"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person-outline" size={size} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F5F7FB',
  },
  tabBar: {
    height: 92,
    paddingTop: 10,
    paddingBottom: 18,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 0,
    elevation: 0,
    shadowOpacity: 0,
  },
  tabLabel: {
    marginTop: 2,
    fontSize: 12,
    fontFamily: Typography.rounded,
    fontWeight: '700',
  },
  tabItem: {
    paddingVertical: 4,
  },
  createTabItem: {
    paddingVertical: 0,
  },
  createButton: {
    width: 54,
    height: 54,
    marginTop: 5,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CREATE_BUTTON_COLOR,
    borderWidth: 2,
    borderColor: '#DCEEFF',
  },
  createButtonActive: {
    backgroundColor: '#3B82F6',
  },
});
