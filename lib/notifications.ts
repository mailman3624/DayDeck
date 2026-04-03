import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

import { db } from '@/lib/firebase';

export type UserNotification = {
  id: string;
  title: string;
  body: string;
  type: string;
  targetId: string;
  targetType: string;
  action: string;
  isRead: boolean;
  createdAt: string | null;
};

function getFirestore() {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  return db;
}

function notificationCollection(userId: string) {
  return collection(getFirestore(), 'users', userId, 'notifications');
}

export async function getUserNotifications(userId: string, count = 20) {
  const notificationsQuery = query(notificationCollection(userId), orderBy('createdAt', 'desc'), limit(count));
  const snapshot = await getDocs(notificationsQuery);

  return snapshot.docs.map((docSnap) => {
    const data = docSnap.data() || {};
    const createdAtDate = data.createdAt?.toDate ? data.createdAt.toDate() : null;

    return {
      id: docSnap.id,
      title: String(data.title || ''),
      body: String(data.body || ''),
      type: String(data.type || 'system'),
      targetId: String(data.targetId || ''),
      targetType: String(data.targetType || ''),
      action: String(data.action || ''),
      isRead: Boolean(data.isRead),
      createdAt: createdAtDate ? createdAtDate.toISOString() : null,
    } satisfies UserNotification;
  });
}

export async function getUnreadUserNotificationCount(userId: string) {
  const unreadQuery = query(notificationCollection(userId), where('isRead', '==', false));
  const snapshot = await getDocs(unreadQuery);
  return snapshot.size;
}

export async function markUserNotificationRead(userId: string, notificationId: string) {
  const firestore = getFirestore();
  await updateDoc(doc(firestore, 'users', userId, 'notifications', notificationId), {
    isRead: true,
    readAt: serverTimestamp(),
  });
}

export async function markAllUserNotificationsRead(userId: string) {
  const firestore = getFirestore();
  const unreadQuery = query(notificationCollection(userId), where('isRead', '==', false));
  const snapshot = await getDocs(unreadQuery);

  if (snapshot.empty) {
    return 0;
  }

  const batch = writeBatch(firestore);
  snapshot.docs.forEach((docSnap) => {
    batch.update(doc(firestore, 'users', userId, 'notifications', docSnap.id), {
      isRead: true,
      readAt: serverTimestamp(),
    });
  });
  await batch.commit();
  return snapshot.size;
}
