import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect } from '@react-navigation/native';
import { Href, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import {
  getEffectiveSellerStatus,
  getLatestSellerApplication,
  SellerApplicationRecord,
} from '@/lib/seller-applications';
import { markAllUserNotificationsRead, getUserNotifications, markUserNotificationRead, type UserNotification } from '@/lib/notifications';
import { removeUserProfilePhoto, sendUserPasswordReset, updateUserDisplayName, updateUserProfilePhoto } from '@/lib/user-profile';
import { useAuth } from '@/providers/auth-provider';

function getInitial(nameOrEmail?: string | null) {
  const value = nameOrEmail?.trim();
  return value ? value[0]?.toUpperCase() ?? 'U' : 'U';
}

function formatNotificationTime(value: string | null) {
  if (!value) return 'Just now';

  const date = new Date(value);
  const diffMinutes = Math.max(0, Math.round((Date.now() - date.getTime()) / 60000));

  if (diffMinutes < 60) {
    return `${diffMinutes || 1}m ago`;
  }

  if (diffMinutes < 1440) {
    return `${Math.round(diffMinutes / 60)}h ago`;
  }

  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function resolveNotificationHref(notification: UserNotification): Href | null {
  if (notification.action === 'seller_application.reviewed') {
    return '/seller-application';
  }

  if (notification.action === 'slip_submission.reviewed' || notification.action === 'withdrawal.reviewed') {
    return '/(tabs)/wallet';
  }

  if (notification.targetType === 'deck') {
    return '/(tabs)/mydeck';
  }

  return null;
}

function getSellerPanel(status?: 'none' | 'pending' | 'verified' | 'rejected' | 'suspended') {
  switch (status) {
    case 'pending':
      return {
        title: 'Seller review in progress',
        copy: 'Your seller application is under review. You can keep building decks while waiting.',
        accent: '#D97706',
        background: '#FFF7E8',
        icon: 'time-outline' as const,
      };
    case 'verified':
      return {
        title: 'Seller access active',
        copy: 'You can price decks and prepare listings whenever you are ready.',
        accent: '#059669',
        background: '#ECFDF3',
        icon: 'checkmark-circle-outline' as const,
      };
    case 'rejected':
      return {
        title: 'Seller action needed',
        copy: 'Update the requested verification details before submitting again.',
        accent: '#DC2626',
        background: '#FEF2F2',
        icon: 'alert-circle-outline' as const,
      };
    case 'suspended':
      return {
        title: 'Seller access paused',
        copy: 'Selling is unavailable for now, but your decks and drafts are still safe.',
        accent: '#7C3AED',
        background: '#F5F3FF',
        icon: 'pause-circle-outline' as const,
      };
    case 'none':
    default:
      return {
        title: 'Create freely, sell later',
        copy: 'Anyone can build decks. Seller verification is only needed when you want to publish paid listings.',
        accent: '#2563EB',
        background: '#EEF6FF',
        icon: 'rocket-outline' as const,
      };
  }
}

export default function ProfileScreen() {
  const { authReady, user, profile, signOut, isConfigured, refreshProfile } = useAuth();
  const [latestSellerApplication, setLatestSellerApplication] = useState<SellerApplicationRecord | null>(null);
  const [updatingPhoto, setUpdatingPhoto] = useState(false);
  const [displayNameDraft, setDisplayNameDraft] = useState('');
  const [savingDisplayName, setSavingDisplayName] = useState(false);
  const [sendingPasswordReset, setSendingPasswordReset] = useState(false);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [markingNotificationsRead, setMarkingNotificationsRead] = useState(false);
  const effectiveSellerStatus = getEffectiveSellerStatus(profile?.sellerStatus, latestSellerApplication);
  const sellerPanel = getSellerPanel(effectiveSellerStatus);
  const displayName = profile?.displayName || user?.displayName || 'User';
  const email = profile?.email || user?.email || '-';
  const photoURL = profile?.photoURL || user?.photoURL || '';
  const canResetPassword = Boolean(user?.providerData?.some((item) => item.providerId === 'password'));
  const memberSince = profile?.createdAt
    ? new Date(profile.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : 'Recently joined';

  const loadSellerApplication = useCallback(async () => {
    if (!user || !isConfigured) {
      setLatestSellerApplication(null);
      return;
    }

    try {
      setLatestSellerApplication(await getLatestSellerApplication(user.uid));
    } catch {
      setLatestSellerApplication(null);
    }
  }, [isConfigured, user]);

  const loadNotifications = useCallback(async () => {
    if (!user || !isConfigured) {
      setNotifications([]);
      return;
    }

    try {
      setNotifications(await getUserNotifications(user.uid, 6));
    } catch {
      setNotifications([]);
    }
  }, [isConfigured, user]);

  useFocusEffect(
    useCallback(() => {
      void loadSellerApplication();
      void loadNotifications();
      setDisplayNameDraft(displayName);
    }, [displayName, loadNotifications, loadSellerApplication])
  );

  const handleSaveDisplayName = useCallback(async () => {
    if (!user) {
      return;
    }

    try {
      setSavingDisplayName(true);
      await updateUserDisplayName({ userId: user.uid, displayName: displayNameDraft });
      await refreshProfile();
      Alert.alert('Saved', 'Your display name has been updated.');
    } catch (error) {
      Alert.alert('Unable to save name', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSavingDisplayName(false);
    }
  }, [displayNameDraft, refreshProfile, user]);

  const handlePasswordReset = useCallback(async () => {
    if (!email || email === '-') {
      return;
    }

    try {
      setSendingPasswordReset(true);
      await sendUserPasswordReset(email);
      Alert.alert('Reset email sent', `A password reset link was sent to ${email}.`);
    } catch (error) {
      Alert.alert('Unable to send reset email', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSendingPasswordReset(false);
    }
  }, [email]);

  const handleMarkNotificationsRead = useCallback(async () => {
    if (!user) {
      return;
    }

    try {
      setMarkingNotificationsRead(true);
      await markAllUserNotificationsRead(user.uid);
      await loadNotifications();
    } catch (error) {
      Alert.alert('Unable to update notifications', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setMarkingNotificationsRead(false);
    }
  }, [loadNotifications, user]);

  const handleOpenNotification = useCallback(async (notification: UserNotification) => {
    if (!user) {
      return;
    }

    try {
      if (!notification.isRead) {
        await markUserNotificationRead(user.uid, notification.id);
      }
      await loadNotifications();
      const href = resolveNotificationHref(notification);
      if (href) {
        router.push(href);
      }
    } catch (error) {
      Alert.alert('Unable to open notification', error instanceof Error ? error.message : 'Please try again.');
    }
  }, [loadNotifications, user]);

  const handlePickProfilePhoto = useCallback(async () => {
    if (!user) {
      return;
    }

    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert('Permission required', 'Allow photo library access to upload a profile photo.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.9,
      });

      if (result.canceled || !result.assets[0]) {
        return;
      }

      setUpdatingPhoto(true);
      const asset = result.assets[0];
      await updateUserProfilePhoto({
        userId: user.uid,
        uri: asset.uri,
        fileName: asset.fileName || 'profile-photo.jpg',
        contentType: asset.mimeType || 'image/jpeg',
        fileSize: asset.fileSize,
        width: asset.width,
        height: asset.height,
        previousPhotoURL: photoURL,
      });
      await refreshProfile();
      await loadSellerApplication();
    } catch (error) {
      Alert.alert('Unable to upload photo', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setUpdatingPhoto(false);
    }
  }, [loadSellerApplication, photoURL, user]);

  const handleRemoveProfilePhoto = useCallback(async () => {
    if (!user || !photoURL) {
      return;
    }

    try {
      setUpdatingPhoto(true);
      await removeUserProfilePhoto({ userId: user.uid, previousPhotoURL: photoURL });
      await refreshProfile();
      await loadSellerApplication();
    } catch (error) {
      Alert.alert('Unable to remove photo', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setUpdatingPhoto(false);
    }
  }, [loadSellerApplication, photoURL, user]);

  if (!authReady) {
    return (
      <View style={styles.loadingScreen}>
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
        <View style={styles.header}>
          <AnimatedPressable
            style={({ pressed }) => [styles.backButton, pressed && styles.buttonPressed]}
            onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={18} color="#0B2447" />
          </AnimatedPressable>
          <Text style={styles.headerTitle}>Profile</Text>
          <AnimatedPressable
            style={({ pressed }) => [styles.headerAction, pressed && styles.buttonPressed]}
            onPress={() => router.push('/(tabs)/create')}>
            <Ionicons name="create-outline" size={18} color="#0A4D8C" />
          </AnimatedPressable>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroBadge}>
              <Ionicons name="person-outline" size={15} color="#0A4D8C" />
              <Text style={styles.heroBadgeText}>Account</Text>
            </View>
            <Text style={styles.heroMiniText}>Member since {memberSince}</Text>
          </View>

          <View style={styles.profileRow}>
            <View style={styles.avatarWrap}>
              <AnimatedPressable
                style={({ pressed }) => [styles.avatarButton, pressed && styles.buttonPressed]}
                onPress={() => void handlePickProfilePhoto()}
                disabled={updatingPhoto}>
                {photoURL ? (
                  <Image source={{ uri: photoURL }} style={styles.avatarImage} contentFit="cover" />
                ) : (
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{getInitial(displayName || email)}</Text>
                  </View>
                )}
                <View style={styles.avatarEditBadge}>
                  {updatingPhoto ? <ActivityIndicator size="small" color="#0A4D8C" /> : <Ionicons name="camera-outline" size={14} color="#0A4D8C" />}
                </View>
              </AnimatedPressable>
              {photoURL ? (
                <AnimatedPressable
                  style={({ pressed }) => [styles.removePhotoButton, pressed && styles.buttonPressed]}
                  onPress={() => void handleRemoveProfilePhoto()}
                  disabled={updatingPhoto}>
                  <Text style={styles.removePhotoText}>Remove photo</Text>
                </AnimatedPressable>
              ) : null}
            </View>
            <View style={styles.profileCopy}>
              <Text style={styles.name}>{displayName}</Text>
              <Text style={styles.email}>{email}</Text>
            </View>
          </View>

          <View style={styles.heroStats}>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatValue}>{profile?.role ?? 'buyer'}</Text>
              <Text style={styles.heroStatLabel}>Role</Text>
            </View>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatValue}>{effectiveSellerStatus}</Text>
              <Text style={styles.heroStatLabel}>Seller</Text>
            </View>
            <View style={styles.heroStatCard}>
              <Text style={styles.heroStatValue}>{user?.providerData?.[0]?.providerId === 'google.com' ? 'Google' : 'Email'}</Text>
              <Text style={styles.heroStatLabel}>Sign in</Text>
            </View>
          </View>
        </View>

        <View style={[styles.sellerCard, { backgroundColor: sellerPanel.background }]}>
          <View style={styles.sellerIconWrap}>
            <Ionicons name={sellerPanel.icon} size={20} color={sellerPanel.accent} />
          </View>
          <Text style={styles.sellerTitle}>{sellerPanel.title}</Text>
          <Text style={styles.sellerCopy}>{sellerPanel.copy}</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Quick Actions</Text>

          {profile?.role === 'admin' ? (
            <AnimatedPressable
              style={({ pressed }) => [styles.actionCard, pressed && styles.buttonPressed]}
              onPress={() => router.push('/(admin)')}>
              <View style={[styles.actionIcon, { backgroundColor: '#FFF4E5' }]}>
                <Ionicons name="sparkles-outline" size={18} color="#C2410C" />
              </View>
              <View style={styles.actionBody}>
                <Text style={styles.actionTitle}>Admin Console</Text>
                <Text style={styles.actionCopy}>Open review queues, user controls, and moderation tools.</Text>
              </View>
              <Ionicons name="arrow-forward" size={18} color="#5B7CA2" />
            </AnimatedPressable>
          ) : null}

          <AnimatedPressable
            style={({ pressed }) => [styles.actionCard, pressed && styles.buttonPressed]}
            onPress={() => router.push('/(tabs)/create')}>
            <View style={[styles.actionIcon, { backgroundColor: '#EAF5FF' }]}>
              <Ionicons name="albums-outline" size={18} color="#0A4D8C" />
            </View>
            <View style={styles.actionBody}>
              <Text style={styles.actionTitle}>Create and edit decks</Text>
              <Text style={styles.actionCopy}>Open your creator workspace and continue building notes.</Text>
            </View>
            <Ionicons name="arrow-forward" size={18} color="#5B7CA2" />
          </AnimatedPressable>

          <AnimatedPressable
            style={({ pressed }) => [styles.actionCard, pressed && styles.buttonPressed]}
            onPress={() => router.push('/(tabs)/mydeck')}>
            <View style={[styles.actionIcon, { backgroundColor: '#ECFDF3' }]}>
              <Ionicons name="flash-outline" size={18} color="#059669" />
            </View>
            <View style={styles.actionBody}>
              <Text style={styles.actionTitle}>Review your decks</Text>
              <Text style={styles.actionCopy}>Check due cards, continue sessions, and manage your study flow.</Text>
            </View>
            <Ionicons name="arrow-forward" size={18} color="#5B7CA2" />
          </AnimatedPressable>

          <AnimatedPressable
            style={({ pressed }) => [styles.actionCard, pressed && styles.buttonPressed]}
            onPress={() => router.push('/seller-application')}>
            <View style={[styles.actionIcon, { backgroundColor: '#FFF7E8' }]}>
              <Ionicons name="shield-checkmark-outline" size={18} color="#D97706" />
            </View>
            <View style={styles.actionBody}>
              <Text style={styles.actionTitle}>Seller application</Text>
              <Text style={styles.actionCopy}>
                {effectiveSellerStatus === 'verified'
                  ? 'Your seller profile is active. Review the application details if needed.'
                  : effectiveSellerStatus === 'pending'
                    ? 'Your latest seller application is under review.'
                    : effectiveSellerStatus === 'rejected'
                      ? 'Your application needs updates before resubmission.'
                      : 'Apply for seller access when you want to publish paid decks.'}
              </Text>
            </View>
            <Ionicons name="arrow-forward" size={18} color="#5B7CA2" />
          </AnimatedPressable>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Recent Updates</Text>
            {notifications.some((item) => !item.isRead) ? (
              <AnimatedPressable
                style={({ pressed }) => [styles.sectionLinkButton, pressed && styles.buttonPressed, markingNotificationsRead && styles.disabled]}
                onPress={() => void handleMarkNotificationsRead()}
                disabled={markingNotificationsRead}>
                <Text style={styles.sectionLinkText}>{markingNotificationsRead ? 'Marking...' : 'Mark all read'}</Text>
              </AnimatedPressable>
            ) : null}
          </View>

          <View style={styles.detailCard}>
            {notifications.length ? (
              notifications.map((notification, index) => (
                <AnimatedPressable key={notification.id} style={({ pressed }) => [styles.notificationRow, index < notifications.length - 1 && styles.detailDividerTight, pressed && styles.buttonPressed]} onPress={() => void handleOpenNotification(notification)}>
                  <View style={[styles.notificationDot, notification.isRead && styles.notificationDotRead]} />
                  <View style={styles.notificationBody}>
                    <View style={styles.notificationTopRow}>
                      <Text style={styles.notificationTitle}>{notification.title}</Text>
                      <Text style={styles.notificationTime}>{formatNotificationTime(notification.createdAt)}</Text>
                    </View>
                    <Text style={styles.notificationCopy}>{notification.body}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="#93A7BF" />
                </AnimatedPressable>
              ))
            ) : (
              <Text style={styles.helperText}>No recent updates yet. Admin decisions and payout status changes will appear here.</Text>
            )}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Account Settings</Text>

          <View style={styles.detailCard}>
            <Text style={styles.detailLabel}>Display name</Text>
            <TextInput
              value={displayNameDraft}
              onChangeText={setDisplayNameDraft}
              placeholder="Enter your public name"
              placeholderTextColor="#93A7BF"
              style={styles.input}
              editable={!savingDisplayName}
            />
            <AnimatedPressable
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.buttonPressed, (savingDisplayName || displayNameDraft.trim() === displayName.trim()) && styles.disabled]}
              onPress={() => void handleSaveDisplayName()}
              disabled={savingDisplayName || displayNameDraft.trim() === displayName.trim()}>
              <Text style={styles.secondaryButtonText}>{savingDisplayName ? 'Saving...' : 'Save display name'}</Text>
            </AnimatedPressable>
            <View style={styles.detailDivider} />
            <Text style={styles.detailLabel}>Password</Text>
            <Text style={styles.helperText}>
              {canResetPassword
                ? 'Send a reset link to your email if you want to rotate your password.'
                : 'This account signs in through a federated provider, so password reset is not used here.'}
            </Text>
            {canResetPassword ? (
              <AnimatedPressable
                style={({ pressed }) => [styles.ghostButton, pressed && styles.buttonPressed, sendingPasswordReset && styles.disabled]}
                onPress={() => void handlePasswordReset()}
                disabled={sendingPasswordReset}>
                <Text style={styles.ghostButtonText}>{sendingPasswordReset ? 'Sending reset email...' : 'Send password reset email'}</Text>
              </AnimatedPressable>
            ) : null}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Account Details</Text>

          <View style={styles.detailCard}>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Email</Text>
              <Text style={styles.detailValue}>{email}</Text>
            </View>
            <View style={styles.detailDivider} />
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Display name</Text>
              <Text style={styles.detailValue}>{displayName}</Text>
            </View>
          </View>
        </View>

        <AnimatedPressable
          style={({ pressed }) => [styles.signOutButton, pressed && styles.buttonPressed]}
          onPress={() => {
            Alert.alert('Sign out?', 'You will need to choose your account again next time.', [
              {
                text: 'Cancel',
                style: 'cancel',
              },
              {
                text: 'Sign Out',
                style: 'destructive',
                onPress: async () => {
                  await signOut();
                  router.replace('/login');
                },
              },
            ]);
          }}>
          <Ionicons name="log-out-outline" size={18} color="#FFFFFF" />
          <Text style={styles.signOutText}>Sign Out</Text>
        </AnimatedPressable>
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
    paddingBottom: 32,
    gap: 22,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  headerTitle: {
    fontSize: 22,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  headerAction: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF5FF',
  },
  heroCard: {
    borderRadius: 30,
    padding: 22,
    backgroundColor: '#5AA9FF',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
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
  heroMiniText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#EAF5FF',
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 22,
  },
  avatarWrap: {
    alignItems: 'center',
    gap: 10,
  },
  avatarButton: {
    width: 92,
    height: 92,
    borderRadius: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: '#BFDBFE',
  },
  avatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#BFDBFE',
  },
  avatarText: {
    fontSize: 30,
    fontFamily: Typography.roundedBold,
    color: '#1D4ED8',
  },
  avatarEditBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF5FF',
    borderWidth: 2,
    borderColor: '#5AA9FF',
  },
  removePhotoButton: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: 'rgba(255,255,255,0.26)',
  },
  removePhotoText: {
    fontSize: 11,
    fontFamily: Typography.roundedBold,
    color: '#EAF5FF',
  },
  profileCopy: {
    flex: 1,
  },
  name: {
    fontSize: 26,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  email: {
    fontSize: 15,
    fontFamily: Typography.rounded,
    color: '#EEF7FF',
  },
  heroStats: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 22,
  },
  heroStatCard: {
    flex: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 16,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  heroStatValue: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
    textTransform: 'capitalize',
  },
  heroStatLabel: {
    marginTop: 4,
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#EAF5FF',
  },
  sellerCard: {
    borderRadius: 28,
    padding: 20,
    gap: 10,
  },
  sellerIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.65)',
  },
  sellerTitle: {
    fontSize: 22,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  sellerCopy: {
    fontSize: 14,
    lineHeight: 21,
    fontFamily: Typography.rounded,
    color: '#496987',
  },
  section: {
    gap: 14,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionLinkButton: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#EAF5FF',
  },
  sectionLinkText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  sectionTitle: {
    fontSize: 22,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 24,
    padding: 16,
    backgroundColor: '#FFFFFF',
  },
  actionIcon: {
    width: 50,
    height: 50,
    borderRadius: 16,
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
  detailCard: {
    borderRadius: 24,
    padding: 18,
    backgroundColor: '#FFFFFF',
  },
  detailRow: {
    gap: 6,
  },
  detailLabel: {
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    fontFamily: Typography.roundedBold,
    color: '#6B87A8',
  },
  detailValue: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: Typography.rounded,
    color: '#17385E',
  },
  input: {
    marginTop: 8,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#F4F8FC',
    fontSize: 15,
    fontFamily: Typography.rounded,
    color: '#17385E',
  },
  helperText: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 20,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  secondaryButton: {
    marginTop: 12,
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0B2447',
  },
  secondaryButtonText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  ghostButton: {
    marginTop: 12,
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF5FF',
  },
  ghostButtonText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  detailDivider: {
    height: 1,
    marginVertical: 14,
    backgroundColor: '#E6EEF8',
  },
  detailDividerTight: {
    borderBottomWidth: 1,
    borderBottomColor: '#E6EEF8',
    paddingBottom: 12,
    marginBottom: 12,
  },
  notificationRow: {
    flexDirection: 'row',
    gap: 12,
  },
  notificationDot: {
    width: 10,
    height: 10,
    borderRadius: 999,
    marginTop: 6,
    backgroundColor: '#2563EB',
  },
  notificationDotRead: {
    backgroundColor: '#BFDBFE',
  },
  notificationBody: {
    flex: 1,
    gap: 4,
  },
  notificationTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  notificationTitle: {
    flex: 1,
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  notificationTime: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#6B87A8',
  },
  notificationCopy: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 26,
    paddingVertical: 17,
    backgroundColor: '#0B2447',
  },
  signOutText: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  disabled: {
    opacity: 0.6,
  },
  buttonPressed: {
    opacity: 0.9,
  },
});
