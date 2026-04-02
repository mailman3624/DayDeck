import {
  addDoc,
  collection,
  DocumentData,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';

import { db, storage } from '@/lib/firebase';
import { SellerStatus } from '@/lib/user-profile';

export type SellerApplicationStatus = 'pending' | 'approved' | 'rejected';
export type SellerPayoutMethod = 'promptpay' | 'bank_account';

export type SellerApplicationRecord = {
  id: string;
  userId: string;
  status: SellerApplicationStatus;
  fullName: string;
  phone: string;
  country: string;
  dateOfBirth: string;
  payoutMethod: SellerPayoutMethod;
  payoutAccountName: string;
  payoutAccountNumber: string;
  payoutBankCode: string;
  idDocumentUrl: string;
  businessName: string;
  taxId: string;
  notes: string;
  rejectionReason: string;
  reviewedBy: string;
  reviewedAt?: Date | null;
  submittedAt?: Date | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
};

export type CreateSellerApplicationParams = {
  userId: string;
  fullName: string;
  phone: string;
  country: string;
  dateOfBirth: string;
  payoutMethod: SellerPayoutMethod;
  payoutAccountName: string;
  payoutAccountNumber: string;
  payoutBankCode?: string | null;
  idDocumentUrl: string;
  businessName?: string | null;
  taxId?: string | null;
  notes?: string | null;
};

type FirestoreDateLike = { toDate?: () => Date };

function sanitizeFileName(fileName: string) {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
}


function readString(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function readDate(value: unknown) {
  if (value instanceof Date) {
    return value;
  }

  if (value && typeof value === 'object' && typeof (value as FirestoreDateLike).toDate === 'function') {
    return (value as FirestoreDateLike).toDate?.() ?? null;
  }

  return null;
}

async function getDocPreferServer(documentRef: Parameters<typeof getDoc>[0]) {
  try {
    return await getDocFromServer(documentRef);
  } catch {
    return getDoc(documentRef);
  }
}

async function getDocsPreferServer(queryRef: Parameters<typeof getDocs>[0]) {
  try {
    return await getDocsFromServer(queryRef);
  } catch {
    return getDocs(queryRef);
  }
}

function readSellerApplication(docId: string, snapshot: DocumentData | undefined): SellerApplicationRecord {
  const data = (snapshot ?? {}) as Record<string, unknown>;

  return {
    id: docId,
    userId: readString(data.userId),
    status: (readString(data.status) || 'pending') as SellerApplicationStatus,
    fullName: readString(data.fullName),
    phone: readString(data.phone),
    country: readString(data.country),
    dateOfBirth: readString(data.dateOfBirth),
    payoutMethod: (readString(data.payoutMethod) || 'promptpay') as SellerPayoutMethod,
    payoutAccountName: readString(data.payoutAccountName),
    payoutAccountNumber: readString(data.payoutAccountNumber),
    payoutBankCode: readString(data.payoutBankCode),
    idDocumentUrl: readString(data.idDocumentUrl),
    businessName: readString(data.businessName),
    taxId: readString(data.taxId),
    notes: readString(data.notes),
    rejectionReason: readString(data.rejectionReason),
    reviewedBy: readString(data.reviewedBy),
    reviewedAt: readDate(data.reviewedAt),
    submittedAt: readDate(data.submittedAt),
    createdAt: readDate(data.createdAt),
    updatedAt: readDate(data.updatedAt),
  };
}

function getApplicationSortTime(application: SellerApplicationRecord) {
  return (
    application.submittedAt?.getTime() ??
    application.updatedAt?.getTime() ??
    application.createdAt?.getTime() ??
    0
  );
}

export function getEffectiveSellerStatus(
  profileStatus?: SellerStatus | null,
  application?: SellerApplicationRecord | null
): SellerStatus {
  if (profileStatus === 'verified' || profileStatus === 'suspended') {
    return profileStatus;
  }

  if (application?.status === 'pending') {
    return 'pending';
  }

  if (application?.status === 'rejected') {
    return 'rejected';
  }

  return profileStatus ?? 'none';
}

export async function getSellerApplications(userId: string) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const applicationsQuery = query(collection(db, 'seller_applications'), where('userId', '==', userId));
  const snapshot = await getDocsPreferServer(applicationsQuery);

  return snapshot.docs
    .map((docSnapshot) => readSellerApplication(docSnapshot.id, docSnapshot.data() as DocumentData))
    .sort((left, right) => getApplicationSortTime(right) - getApplicationSortTime(left));
}

export async function getLatestSellerApplication(userId: string) {
  const applications = await getSellerApplications(userId);
  return applications[0] ?? null;
}

export async function uploadSellerDocument(params: {
  userId: string;
  uri: string;
  fileName?: string;
  contentType?: string;
}) {
  if (!storage) {
    throw new Error('Storage is not configured yet.');
  }

  const response = await fetch(params.uri);
  const blob = await response.blob();
  const safeName = sanitizeFileName(params.fileName || 'seller-document.jpg');
  const filePath = `seller_applications/${params.userId}/${Date.now()}_${safeName}`;
  const storageRef = ref(storage, filePath);

  await uploadBytes(storageRef, blob, {
    contentType: params.contentType || blob.type || 'image/jpeg',
  });

  const downloadUrl = await getDownloadURL(storageRef);

  return {
    filePath,
    downloadUrl,
  };
}

export async function deleteSellerDocument(downloadUrl: string) {
  if (!storage) {
    throw new Error('Storage is not configured yet.');
  }

  const storageRef = ref(storage, downloadUrl);
  await deleteObject(storageRef);
}

export async function createSellerApplication(params: CreateSellerApplicationParams) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const payoutBankCode = params.payoutBankCode?.trim().toUpperCase() || null;
  const businessName = params.businessName?.trim() || null;
  const taxId = params.taxId?.trim() || null;
  const notes = params.notes?.trim() || null;

  const applicationRef = await addDoc(collection(db, 'seller_applications'), {
    userId: params.userId,
    status: 'pending',
    fullName: params.fullName.trim(),
    phone: params.phone.trim(),
    country: params.country.trim().toUpperCase(),
    dateOfBirth: params.dateOfBirth.trim(),
    payoutMethod: params.payoutMethod,
    payoutAccountName: params.payoutAccountName.trim(),
    payoutAccountNumber: params.payoutAccountNumber.trim(),
    payoutBankCode,
    idDocumentUrl: params.idDocumentUrl.trim(),
    businessName,
    taxId,
    notes,
    rejectionReason: '',
    reviewedBy: '',
    reviewedAt: null,
    submittedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const snapshot = await getDocPreferServer(applicationRef);
  return readSellerApplication(applicationRef.id, snapshot.data() as DocumentData);
}
