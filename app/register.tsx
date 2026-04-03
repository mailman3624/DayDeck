import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { FirebaseError } from 'firebase/app';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { getNetworkErrorMessage } from '@/lib/firebase-errors';
import { useAuth } from '@/providers/auth-provider';

function getFirebaseMessage(error: unknown) {
  const networkMessage = getNetworkErrorMessage(error);

  if (networkMessage) {
    return networkMessage;
  }

  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'auth/email-already-in-use':
        return 'This email is already in use.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/weak-password':
        return 'Password should be at least 6 characters.';
      default:
        return 'Unable to create your account right now.';
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Unable to create your account right now.';
}

export default function RegisterScreen() {
  const { register, user, profile, authReady, isConfigured } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (authReady && user) {
      router.replace(profile?.role === 'admin' ? '/(admin)' : '/(tabs)');
    }
  }, [authReady, profile?.role, user]);

  const handleRegister = async () => {
    if (!fullName.trim() || !email.trim() || !password || !confirmPassword) {
      setErrorMessage('Please complete every field.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setLoading(true);
    setErrorMessage('');

    try {
      await register({ fullName, email, password });
    } catch (error) {
      setErrorMessage(getFirebaseMessage(error));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        bounces={false}>
        <View style={styles.card}>
          <Text style={styles.title}>Create Account</Text>
          <Text style={styles.copy}>
            Start your first deck, sync your study progress, and build a daily memory routine.
          </Text>

          <View style={styles.bottomPanel}>
            <View style={styles.formCard}>
              <View style={styles.inputShell}>
                <TextInput
                  style={styles.input}
                  placeholder="Full name"
                  placeholderTextColor="#87A0BE"
                  autoCapitalize="words"
                  value={fullName}
                  onChangeText={setFullName}
                />
              </View>

              <View style={styles.inputShell}>
                <TextInput
                  style={styles.input}
                  placeholder="Email"
                  placeholderTextColor="#87A0BE"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={email}
                  onChangeText={setEmail}
                />
              </View>

              <View style={styles.inputShell}>
                <TextInput
                  style={styles.input}
                  placeholder="Password"
                  placeholderTextColor="#87A0BE"
                  secureTextEntry
                  value={password}
                  onChangeText={setPassword}
                />
              </View>

              <View style={styles.inputShell}>
                <TextInput
                  style={styles.input}
                  placeholder="Confirm password"
                  placeholderTextColor="#87A0BE"
                  secureTextEntry
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                />
              </View>

              {!isConfigured ? (
                <Text style={styles.warningText}>Add your Firebase keys first. See `.env.example`.</Text>
              ) : null}

              {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

              <AnimatedPressable
                style={({ pressed }) => [
                  styles.primaryButton,
                  (loading || !isConfigured) && styles.disabledButton,
                  pressed && styles.buttonPressed,
                ]}
                onPress={handleRegister}
                disabled={loading || !isConfigured}>
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryButtonText}>Create Account</Text>
                )}
              </AnimatedPressable>
            </View>

            <View style={styles.helperBlock}>
              <Text style={styles.helperText}>By continuing, you agree to build your study streak.</Text>
              <AnimatedPressable
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.buttonPressed]}
                onPress={() => router.replace('/login')}>
                <Text style={styles.secondaryButtonText}>Already have an account?</Text>
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#5AA9FF',
  },
  content: {
    flexGrow: 1,
  },
  card: {
    width: '100%',
    flex: 1,
    backgroundColor: '#5AA9FF',
    paddingHorizontal: 22,
    paddingTop: 42,
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 34,
    fontWeight: '900',
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  copy: {
    marginTop: 8,
    fontSize: 14,
    fontFamily: Typography.rounded,
    lineHeight: 21,
    color: '#EAF5FF',
  },
  bottomPanel: {
    marginTop: 28,
    marginHorizontal: -22,
    minHeight: 650,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 28,
    backgroundColor: '#FCFEFF',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    justifyContent: 'space-between',
  },
  formCard: {
    borderRadius: 28,
    backgroundColor: '#FCFEFF',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 20,
  },
  inputShell: {
    justifyContent: 'center',
    borderRadius: 28,
    backgroundColor: '#F1F7FF',
    paddingHorizontal: 18,
    paddingVertical: 4,
    marginBottom: 14,
  },
  input: {
    flex: 1,
    height: 56,
    fontSize: 15,
    fontFamily: Typography.rounded,
    color: '#163A63',
  },
  warningText: {
    marginBottom: 10,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#8A6B00',
  },
  errorText: {
    marginBottom: 10,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#B42318',
  },
  primaryButton: {
    borderRadius: 28,
    backgroundColor: '#0B2447',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
    paddingVertical: 20,
  },
  disabledButton: {
    opacity: 0.55,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '800',
    fontFamily: Typography.rounded,
    color: '#FFFFFF',
  },
  helperBlock: {
    gap: 16,
    paddingHorizontal: 8,
  },
  helperText: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    fontFamily: Typography.rounded,
    color: '#7A94B3',
  },
  secondaryButton: {
    borderRadius: 32,
    backgroundColor: '#F8FBFF',
    borderWidth: 1,
    borderColor: 'rgba(140, 167, 196, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
  },
  secondaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
    fontFamily: Typography.rounded,
    color: '#17385E',
  },
  buttonPressed: {
    opacity: 0.92,
  },
});

