import { sendPasswordResetEmail, updateProfile } from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';

import { trackAnalyticsEvent } from '@/lib/analytics';
import { auth, db, storage } from '@/lib/firebase';
import { optimizeImageUpload } from '@/lib/image-upload';

export type UserRole = 'buyer' | 'seller' | 'admin';

export type SellerStatus = 'none' | 'pending' | 'verified' | 'rejected' | 'suspended';

export type AppUserProfile = {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
  sellerStatus: SellerStatus;
  createdAt: string;
  updatedAt: string;
};

function sanitizeFileName(fileName: string) {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function buildDefaultUserProfile(params: {
  uid: string;
  email?: string | null;
  displayName?: string | null;
  photoURL?: string | null;
}): AppUserProfile {
  const now = new Date().toISOString();

  return {
    uid: params.uid,
    email: params.email ?? '',
    displayName: params.displayName ?? '',
    photoURL: params.photoURL ?? '',
    role: 'buyer',
    sellerStatus: 'none',
    createdAt: now,
    updatedAt: now,
  };
}

export function hasAdminAccess(role?: string | null) {
  return String(role || '') === 'admin';
}

export async function updateUserDisplayName(params: { userId: string; displayName: string }) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const displayName = params.displayName.trim();

  if (displayName.length < 2) {
    throw new Error('Display name must be at least 2 characters.');
  }

  await updateDoc(doc(db, 'users', params.userId), {
    displayName,
    updatedAt: serverTimestamp(),
  });

  if (auth?.currentUser?.uid === params.userId) {
    await updateProfile(auth.currentUser, { displayName });
  }

  await trackAnalyticsEvent('profile_display_name_updated', {});
  return displayName;
}

export async function sendUserPasswordReset(email: string) {
  if (!auth) {
    throw new Error('Firebase auth is not configured yet.');
  }

  const normalizedEmail = email.trim();

  if (!normalizedEmail) {
    throw new Error('Email is required to reset the password.');
  }

  await sendPasswordResetEmail(auth, normalizedEmail);
}

export async function updateUserProfilePhoto(params: {
  userId: string;
  uri: string;
  fileName?: string;
  contentType?: string;
  fileSize?: number | null;
  width?: number | null;
  height?: number | null;
  previousPhotoURL?: string | null;
}) {
  if (!db || !storage) {
    throw new Error('Firebase storage is not configured yet.');
  }

  const optimized = await optimizeImageUpload({
    uri: params.uri,
    fileName: params.fileName,
    mimeType: params.contentType,
    fileSize: params.fileSize,
    width: params.width,
    height: params.height,
    label: 'Profile photo',
    maxDimension: 1024,
  });

  const response = await fetch(optimized.uri);
  const blob = await response.blob();
  const safeName = sanitizeFileName(optimized.fileName || params.fileName || 'profile-photo.jpg');
  const filePath = `profile_photos/${params.userId}/${Date.now()}_${safeName}`;
  const storageRef = ref(storage, filePath);

  await uploadBytes(storageRef, blob, {
    contentType: optimized.contentType || blob.type || 'image/jpeg',
  });

  const downloadUrl = await getDownloadURL(storageRef);

  await updateDoc(doc(db, 'users', params.userId), {
    photoURL: downloadUrl,
    updatedAt: serverTimestamp(),
  });

  if (auth?.currentUser?.uid === params.userId) {
    await updateProfile(auth.currentUser, { photoURL: downloadUrl });
  }

  if (params.previousPhotoURL) {
    try {
      await deleteObject(ref(storage, params.previousPhotoURL));
    } catch {
      // Ignore stale files when replacing profile photos.
    }
  }

  await trackAnalyticsEvent('profile_photo_updated', {});
  return downloadUrl;
}

export async function removeUserProfilePhoto(params: { userId: string; previousPhotoURL?: string | null }) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  await updateDoc(doc(db, 'users', params.userId), {
    photoURL: '',
    updatedAt: serverTimestamp(),
  });

  if (auth?.currentUser?.uid === params.userId) {
    await updateProfile(auth.currentUser, { photoURL: '' });
  }

  if (storage && params.previousPhotoURL) {
    try {
      await deleteObject(ref(storage, params.previousPhotoURL));
    } catch {
      // Ignore stale files during cleanup.
    }
  }
}
