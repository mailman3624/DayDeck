import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { FirebaseError } from 'firebase/app';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { useFacebookSignIn } from '@/hooks/use-facebook-sign-in';
import { useGoogleSignIn } from '@/hooks/use-google-sign-in';
import { useAuth } from '@/providers/auth-provider';

function getFirebaseMessage(error: unknown) {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Your email or password is incorrect.';
      case 'auth/too-many-requests':
        return 'Too many attempts. Please try again in a moment.';
      default:
        return 'Unable to sign in right now.';
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Unable to sign in right now.';
}

export default function LoginScreen() {
  const { signIn, user, profile, authReady, isConfigured } = useAuth();
  const { googleError, googleLoading, googleReady, signInWithGoogle } = useGoogleSignIn();
  const { facebookError, facebookLoading, facebookReady, signInWithFacebook } = useFacebookSignIn();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (authReady && user) {
      router.replace(profile?.role === 'admin' ? '/admin' : '/(tabs)');
    }
  }, [authReady, profile?.role, user]);

  const handleSignIn = async () => {
    if (!email.trim() || !password) {
      setErrorMessage('Please enter your email and password.');
      return;
    }

    setLoading(true);
    setErrorMessage('');

    try {
      await signIn(email, password);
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
          <View style={styles.headerRow}>
            <AnimatedPressable
              style={({ pressed }) => [styles.iconButton, pressed && styles.buttonPressed]}
              onPress={() => router.replace('/welcome')}>
              <Ionicons name="arrow-back" size={20} color="#0B2447" />
            </AnimatedPressable>
            <AnimatedPressable
              style={({ pressed }) => [pressed && styles.buttonPressed]}
              onPress={() => router.push('/register')}>
              <Text style={styles.registerText}>Register</Text>
            </AnimatedPressable>
          </View>

          <Text style={styles.title}>Sign In</Text>
          <Text style={styles.copy}>
            Pick up your reviews, revisit hard cards, and keep your daily study streak moving.
          </Text>

          <View style={styles.bottomPanel}>
            <View style={styles.formCard}>
              <View style={styles.inputShell}>
                <TextInput
                  style={styles.input}
                  placeholder="Email"
                  placeholderTextColor="#87A0BE"
                  autoCapitalize="none"
                  keyboardType="email-address"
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

              <Pressable style={styles.forgotWrap}>
                <Text style={styles.forgotText}>Forgot password?</Text>
              </Pressable>

              {!isConfigured ? (
                <Text style={styles.warningText}>Add your Firebase keys first. See `.env.example`.</Text>
              ) : null}

              {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}
              {googleError ? <Text style={styles.errorText}>{googleError}</Text> : null}
              {facebookError ? <Text style={styles.errorText}>{facebookError}</Text> : null}

              <AnimatedPressable
                style={({ pressed }) => [
                  styles.primaryButton,
                  (loading || !isConfigured) && styles.disabledButton,
                  pressed && styles.buttonPressed,
                ]}
                onPress={handleSignIn}
                disabled={loading || !isConfigured}>
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryButtonText}>Sign In</Text>
                )}
              </AnimatedPressable>
            </View>

            <View style={styles.socialList}>
              <AnimatedPressable
                style={({ pressed }) => [
                  styles.socialButton,
                  (!googleReady || googleLoading) && styles.disabledButton,
                  pressed && styles.buttonPressed,
                ]}
                onPress={signInWithGoogle}
                disabled={!googleReady || googleLoading}>
                <View style={[styles.socialIcon, styles.googleIcon]}>
                  <Image
                    source={require('@/Google-Icon-2025.png')}
                    style={styles.googleImage}
                    contentFit="contain"
                  />
                </View>
                <Text style={styles.socialLabel}>
                  {googleLoading ? 'Connecting to Google...' : 'Continue with Google'}
                </Text>
                {googleLoading ? (
                  <ActivityIndicator color="#0A4D8C" />
                ) : (
                  <Ionicons name="arrow-forward" size={18} color="#0A4D8C" />
                )}
              </AnimatedPressable>

              <AnimatedPressable
                style={({ pressed }) => [
                  styles.socialButton,
                  (!facebookReady || facebookLoading) && styles.disabledButton,
                  pressed && styles.buttonPressed,
                ]}
                onPress={signInWithFacebook}
                disabled={!facebookReady || facebookLoading}>
                <View style={[styles.socialIcon, styles.facebookIcon]}>
                  <Image
                    source={require('@/2021_Facebook_icon.svg.png')}
                    style={styles.socialImage}
                    contentFit="contain"
                  />
                </View>
                <Text style={styles.socialLabel}>
                  {facebookLoading ? 'Connecting to Facebook...' : 'Continue with Facebook'}
                </Text>
                {facebookLoading ? (
                  <ActivityIndicator color="#0A4D8C" />
                ) : (
                  <Ionicons name="arrow-forward" size={18} color="#0A4D8C" />
                )}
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
    paddingTop: 18,
    justifyContent: 'space-between',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
  },
  iconButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  registerText: {
    fontSize: 13,
    fontWeight: '700',
    fontFamily: Typography.rounded,
    color: '#EAF5FF',
  },
  title: {
    marginTop: 18,
    fontSize: 36,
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
    paddingTop: 22,
    paddingBottom: 28,
    backgroundColor: '#FCFEFF',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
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
    marginBottom: 12,
  },
  input: {
    flex: 1,
    height: 56,
    fontSize: 15,
    fontFamily: Typography.rounded,
    color: '#163A63',
  },
  forgotWrap: {
    alignSelf: 'flex-end',
    marginBottom: 16,
  },
  forgotText: {
    fontSize: 13,
    fontWeight: '600',
    fontFamily: Typography.rounded,
    color: '#56718F',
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
    marginTop: 18,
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
  socialList: {
    gap: 20,
    marginTop: 90,
  },
  socialButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderRadius: 32,
    backgroundColor: '#FDFEFF',
    borderWidth: 1,
    borderColor: 'rgba(140, 167, 196, 0.14)',
    paddingHorizontal: 16,
    paddingVertical: 16,
    shadowColor: '#9BB6D3',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  socialIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  googleIcon: {
    backgroundColor: '#FFFFFF',
  },
  facebookIcon: {
    backgroundColor: '#FFFFFF',
  },
  socialImage: {
    width: 34,
    height: 34,
  },
  googleImage: {
    width: 38,
    height: 38,
  },
  socialLabel: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    fontFamily: Typography.rounded,
    color: '#17385E',
  },
  buttonPressed: {
    opacity: 0.92,
  },
});
