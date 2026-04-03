import {
  addDoc,
  collection,
  doc,
  DocumentData,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  increment,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import * as Crypto from 'expo-crypto';
import { httpsCallable } from 'firebase/functions';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';

import { trackAnalyticsEvent } from '@/lib/analytics';
import { db, functions, promptPayRecipientId, storage } from '@/lib/firebase';
import { createPromptPayPayload } from '@/lib/promptpay';

export type WalletChannel = 'promptpay' | 'mobile_banking' | 'system';
export type WalletCurrency = 'THB';
export type WalletTransactionDirection = 'in' | 'out';
export type WalletTransactionStatus = 'pending' | 'paid' | 'failed' | 'expired' | 'cancelled';
export type WalletTransactionType = 'top_up' | 'purchase' | 'sale' | 'withdrawal' | 'refund';
export type WithdrawalRequestStatus = 'pending' | 'approved' | 'rejected' | 'paid';
export type WithdrawalPayoutMethod = 'promptpay' | 'bank_account';

export type WalletRecord = {
  userId: string;
  availableBalance: number;
  pendingBalance: number;
  pendingWithdrawalBalance: number;
  totalEarned: number;
  totalSpent: number;
  totalTopUp: number;
  totalWithdrawn: number;
  updatedAt?: Date | null;
};

export type WalletTransactionRecord = {
  id: string;
  userId: string;
  amount: number;
  channel: WalletChannel;
  createdAt?: Date | null;
  currency: WalletCurrency;
  direction: WalletTransactionDirection;
  providerOrderId: string;
  referenceId: string;
  status: WalletTransactionStatus;
  type: WalletTransactionType;
  updatedAt?: Date | null;
};

export type TopUpSessionStatus = 'pending' | 'paid' | 'failed' | 'expired' | 'cancelled';
export type SlipSubmissionStatus =
  | 'uploaded'
  | 'processing'
  | 'matched'
  | 'paid'
  | 'pending_review'
  | 'rejected'
  | 'failed';

export type TopUpSessionRecord = {
  id: string;
  userId: string;
  amount: number;
  channel: Exclude<WalletChannel, 'system'>;
  createdAt?: Date | null;
  expiresAt?: Date | null;
  providerOrderId: string;
  requestedAmount: number;
  recipientId: string;
  qrPayload: string;
  redirectUrl: string;
  status: TopUpSessionStatus;
  transactionId: string;
  updatedAt?: Date | null;
};

export type SlipSubmissionRecord = {
  id: string;
  userId: string;
  sessionId: string;
  transactionId: string;
  amount: number;
  imagePath: string;
  imageUrl: string;
  imageHash: string;
  fileName: string;
  contentType: string;
  fileSize: number;
  ocrText: string;
  ocrAmount: number | null;
  ocrPaidAt?: Date | null;
  ocrReceiver: string;
  ocrReference: string;
  confidence: number;
  status: SlipSubmissionStatus;
  reviewReason: string;
  reviewedAt?: Date | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
};

export type WithdrawalRequestRecord = {
  id: string;
  userId: string;
  amount: number;
  currency: WalletCurrency;
  payoutMethod: WithdrawalPayoutMethod;
  payoutAccountName: string;
  payoutAccountNumber: string;
  payoutBankCode: string;
  status: WithdrawalRequestStatus;
  reviewReason: string;
  reviewedBy: string;
  reviewedAt?: Date | null;
  paidAt?: Date | null;
  receiptUrl: string;
  transactionId: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
};

export type DeckPurchaseResult = {
  purchaseId: string;
  deckId: string;
  libraryDeckId: string;
  amount: number;
  sellerAmountCoins: number;
  platformFeeCoins: number;
  status: 'paid';
};

type FirestoreDateLike = { toDate?: () => Date };

function readString(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function readNumber(value: unknown, fallback = 0) {
  return typeof value === 'number' ? value : fallback;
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

async function getDocPreferServer(
  documentRef: Parameters<typeof getDoc>[0]
): Promise<Awaited<ReturnType<typeof getDoc>>> {
  try {
    return await getDocFromServer(documentRef);
  } catch {
    return getDoc(documentRef);
  }
}

async function getDocsPreferServer(
  queryRef: Parameters<typeof getDocs>[0]
): Promise<Awaited<ReturnType<typeof getDocs>>> {
  try {
    return await getDocsFromServer(queryRef);
  } catch {
    return getDocs(queryRef);
  }
}

function readWallet(snapshot: DocumentData | undefined, userId: string): WalletRecord {
  const data = (snapshot ?? {}) as Record<string, unknown>;

  return {
    userId,
    availableBalance: readNumber(data.availableBalance),
    pendingBalance: readNumber(data.pendingBalance),
    pendingWithdrawalBalance: readNumber(data.pendingWithdrawalBalance),
    totalEarned: readNumber(data.totalEarned),
    totalSpent: readNumber(data.totalSpent),
    totalTopUp: readNumber(data.totalTopUp),
    totalWithdrawn: readNumber(data.totalWithdrawn),
    updatedAt: readDate(data.updatedAt),
  };
}

function readWithdrawalRequest(docId: string, snapshot: DocumentData | undefined): WithdrawalRequestRecord {
  const data = (snapshot ?? {}) as Record<string, unknown>;

  return {
    id: docId,
    userId: readString(data.userId),
    amount: readNumber(data.amount),
    currency: (readString(data.currency) || 'THB') as WalletCurrency,
    payoutMethod: (readString(data.payoutMethod) || 'promptpay') as WithdrawalPayoutMethod,
    payoutAccountName: readString(data.accountName) || readString(data.payoutAccountName),
    payoutAccountNumber: readString(data.accountNumber) || readString(data.payoutAccountNumber),
    payoutBankCode: readString(data.bankCode) || readString(data.payoutBankCode),
    status: (readString(data.status) || 'pending') as WithdrawalRequestStatus,
    reviewReason: readString(data.rejectionReason) || readString(data.reviewReason),
    reviewedBy: readString(data.reviewedBy),
    reviewedAt: readDate(data.reviewedAt),
    paidAt: readDate(data.paidAt),
    receiptUrl: readString(data.receiptUrl),
    transactionId: readString(data.transactionId),
    createdAt: readDate(data.createdAt),
    updatedAt: readDate(data.updatedAt),
  };
}

function createReferenceId(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function addMinutes(base: Date, minutes: number) {
  return new Date(base.getTime() + minutes * 60 * 1000);
}

function sanitizeFileName(fileName: string) {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function readBlobAsDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
        return;
      }

      reject(new Error('Unable to read the selected slip file.'));
    };

    reader.onerror = () => {
      reject(reader.error || new Error('Unable to read the selected slip file.'));
    };

    reader.readAsDataURL(blob);
  });
}

async function createImageHash(blob: Blob) {
  const dataUrl = await readBlobAsDataUrl(blob);
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, dataUrl, {
    encoding: Crypto.CryptoEncoding.HEX,
  });
}

export async function ensureWallet(userId: string) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const walletRef = doc(db, 'wallets', userId);
  const snapshot = await getDocPreferServer(walletRef);

  if (snapshot.exists()) {
    return readWallet(snapshot.data() as DocumentData, userId);
  }

  await setDoc(walletRef, {
    userId,
    availableBalance: 0,
    pendingBalance: 0,
    pendingWithdrawalBalance: 0,
    totalEarned: 0,
    totalSpent: 0,
    totalTopUp: 0,
    totalWithdrawn: 0,
    updatedAt: serverTimestamp(),
  });

  return {
    userId,
    availableBalance: 0,
    pendingBalance: 0,
    pendingWithdrawalBalance: 0,
    totalEarned: 0,
    totalSpent: 0,
    totalTopUp: 0,
    totalWithdrawn: 0,
    updatedAt: null,
  } satisfies WalletRecord;
}

export async function getWallet(userId: string) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const snapshot = await getDocPreferServer(doc(db, 'wallets', userId));

  if (!snapshot.exists()) {
    return ensureWallet(userId);
  }

  return readWallet(snapshot.data() as DocumentData, userId);
}

export async function getWalletTransactions(userId: string, count = 10) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const transactionsQuery = query(collection(db, 'wallet_transactions'), where('userId', '==', userId));

  const snapshot = await getDocsPreferServer(transactionsQuery);

  return snapshot.docs
    .map((transactionDoc) => {
      const data = transactionDoc.data() as Record<string, unknown>;

      return {
        id: transactionDoc.id,
        userId: readString(data.userId),
        amount: readNumber(data.amount),
        channel: (readString(data.channel) || 'system') as WalletChannel,
        createdAt: readDate(data.createdAt),
        currency: (readString(data.currency) || 'THB') as WalletCurrency,
        direction: (readString(data.direction) || 'in') as WalletTransactionDirection,
        providerOrderId: readString(data.providerOrderId),
        referenceId: readString(data.referenceId),
        status: (readString(data.status) || 'pending') as WalletTransactionStatus,
        type: (readString(data.type) || 'top_up') as WalletTransactionType,
        updatedAt: readDate(data.updatedAt),
      } satisfies WalletTransactionRecord;
    })
    .sort((left, right) => {
      const leftTime = left.createdAt?.getTime() ?? 0;
      const rightTime = right.createdAt?.getTime() ?? 0;
      return rightTime - leftTime;
    })
    .slice(0, count);
}


export async function getPurchasedDeckIds(userId: string) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const purchasesQuery = query(collection(db, 'deck_purchases'), where('buyerId', '==', userId));
  const snapshot = await getDocsPreferServer(purchasesQuery);

  return snapshot.docs
    .map((purchaseDoc) => {
      const data = purchaseDoc.data() as Record<string, unknown>;
      return readString(data.deckId);
    })
    .filter(Boolean);
}

export async function getWithdrawalRequests(userId: string, count = 10) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const requestsQuery = query(collection(db, 'withdrawal_requests'), where('userId', '==', userId));
  const snapshot = await getDocsPreferServer(requestsQuery);

  return snapshot.docs
    .map((requestDoc) => readWithdrawalRequest(requestDoc.id, requestDoc.data() as DocumentData))
    .sort((left, right) => {
      const leftTime = left.createdAt?.getTime() ?? 0;
      const rightTime = right.createdAt?.getTime() ?? 0;
      return rightTime - leftTime;
    })
    .slice(0, count);
}

export async function createWithdrawalRequest(params: {
  amount: number;
  payoutMethod: WithdrawalPayoutMethod;
  payoutAccountName: string;
  payoutAccountNumber: string;
  payoutBankCode?: string;
}) {
  if (!functions) {
    throw new Error('Firebase Functions is not configured yet.');
  }

  const callable = httpsCallable<
    {
      amount: number;
      payoutMethod: WithdrawalPayoutMethod;
      accountName: string;
      accountNumber: string;
      bankCode?: string;
    },
    { requestId: string; transactionId: string; status: WithdrawalRequestStatus }
  >(functions, 'createWithdrawalRequest');

  const result = await callable({
    amount: params.amount,
    payoutMethod: params.payoutMethod,
    accountName: params.payoutAccountName,
    accountNumber: params.payoutAccountNumber,
    bankCode: params.payoutBankCode?.trim() || '',
  });

  await trackAnalyticsEvent('withdrawal_requested', { amount: params.amount, payoutMethod: params.payoutMethod });
  return result.data;
}


export async function purchaseDeck(deckId: string) {
  if (!functions) {
    throw new Error('Firebase Functions is not configured yet.');
  }

  const callable = httpsCallable<{ deckId: string }, DeckPurchaseResult>(functions, 'purchaseDeck');
  const result = await callable({ deckId });
  await trackAnalyticsEvent('deck_purchased', { deckId, amount: result.data.amount });
  return result.data;
}

export async function createTopUpPayment(params: {
  userId: string;
  amount: number;
  channel: Exclude<WalletChannel, 'system'>;
}) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const referenceId = createReferenceId('topup');
  const providerOrderId = createReferenceId('provider');
  const expiresAt = addMinutes(new Date(), 15);
  if (params.channel === 'promptpay' && !promptPayRecipientId.trim()) {
    throw new Error('PromptPay recipient is not configured yet.');
  }

  const transactionRef = await addDoc(collection(db, 'wallet_transactions'), {
    amount: params.amount,
    channel: params.channel,
    createdAt: serverTimestamp(),
    currency: 'THB',
    direction: 'in',
    providerOrderId,
    referenceId,
    status: 'pending',
    type: 'top_up',
    updatedAt: serverTimestamp(),
    userId: params.userId,
  });

  const sessionRef = await addDoc(collection(db, 'top_up_sessions'), {
    amount: params.amount,
    channel: params.channel,
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromDate(expiresAt),
    providerOrderId,
    requestedAmount: params.amount,
    recipientId: params.channel === 'promptpay' ? promptPayRecipientId : '',
    qrPayload: params.channel === 'promptpay' ? createPromptPayPayload(promptPayRecipientId, params.amount) : '',
    redirectUrl: params.channel === 'mobile_banking' ? `banking://daydeck/topup/${transactionRef.id}` : '',
    status: 'pending',
    transactionId: transactionRef.id,
    updatedAt: serverTimestamp(),
    userId: params.userId,
  });

  await updateDoc(doc(db, 'wallets', params.userId), {
    pendingBalance: increment(params.amount),
    updatedAt: serverTimestamp(),
  });

  await trackAnalyticsEvent('top_up_session_created', { amount: params.amount, channel: params.channel, sessionId: sessionRef.id });
  return {
    transactionId: transactionRef.id,
    sessionId: sessionRef.id,
  };
}

export async function getTopUpSession(sessionId: string) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const snapshot = await getDocPreferServer(doc(db, 'top_up_sessions', sessionId));

  if (!snapshot.exists()) {
    return null;
  }

  const data = snapshot.data() as Record<string, unknown>;

  return {
    id: snapshot.id,
    userId: readString(data.userId),
    amount: readNumber(data.amount),
    channel: (readString(data.channel) || 'promptpay') as Exclude<WalletChannel, 'system'>,
    createdAt: readDate(data.createdAt),
    expiresAt: readDate(data.expiresAt),
    providerOrderId: readString(data.providerOrderId),
    requestedAmount: readNumber(data.requestedAmount, readNumber(data.amount)),
    recipientId: readString(data.recipientId),
    qrPayload: readString(data.qrPayload),
    redirectUrl: readString(data.redirectUrl),
    status: (readString(data.status) || 'pending') as TopUpSessionStatus,
    transactionId: readString(data.transactionId),
    updatedAt: readDate(data.updatedAt),
  } satisfies TopUpSessionRecord;
}

export async function requestSlipVerification(submissionId: string) {
  if (!functions) {
    throw new Error('Firebase Functions is not configured yet.');
  }

  const callable = httpsCallable<{ submissionId: string }, { status?: string; reviewReason?: string }>(
    functions,
    'processSlipSubmissionNow'
  );
  const result = await callable({ submissionId });
  return result.data;
}

export async function cleanupExpiredTopUps() {
  if (!functions) {
    throw new Error('Firebase Functions is not configured yet.');
  }

  const callable = httpsCallable<Record<string, never>, { cleanedCount?: number }>(functions, 'cleanupExpiredTopUps');
  const result = await callable({});
  return result.data;
}

export async function submitTopUpSlip(params: {
  userId: string;
  sessionId: string;
  transactionId: string;
  amount: number;
  uri: string;
  fileName?: string;
  contentType?: string;
}) {
  if (!db || !storage) {
    throw new Error('Firebase Storage is not configured yet.');
  }

  const response = await fetch(params.uri);
  const blob = await response.blob();
  const fileName = sanitizeFileName(
    params.fileName?.trim() || `slip_${Date.now()}.${blob.type === 'image/png' ? 'png' : 'jpg'}`
  );
  const contentType = params.contentType?.trim() || blob.type || 'image/jpeg';
  const imageHash = await createImageHash(blob);
  const imagePath = `slips/${params.userId}/${params.sessionId}/${fileName}`;
  const storageRef = ref(storage, imagePath);

  await uploadBytes(storageRef, blob, {
    contentType,
  });

  const imageUrl = await getDownloadURL(storageRef);
  const submissionRef = await addDoc(collection(db, 'slip_submissions'), {
    userId: params.userId,
    sessionId: params.sessionId,
    transactionId: params.transactionId,
    amount: params.amount,
    imagePath,
    imageUrl,
    imageHash,
    fileName,
    contentType,
    fileSize: blob.size,
    ocrText: '',
    ocrAmount: null,
    ocrPaidAt: null,
    ocrReceiver: '',
    ocrReference: '',
    confidence: 0,
    status: 'uploaded',
    reviewReason: '',
    reviewedAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return {
    id: submissionRef.id,
    imagePath,
    imageUrl,
    imageHash,
  };
}

export async function getLatestSlipSubmission(params: { userId: string; sessionId: string }) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const submissionsQuery = query(
    collection(db, 'slip_submissions'),
    where('userId', '==', params.userId),
    where('sessionId', '==', params.sessionId)
  );

  const snapshot = await getDocsPreferServer(submissionsQuery);
  const slipDoc = snapshot.docs.sort((left, right) => {
    const leftTime = readDate((left.data() as Record<string, unknown>).createdAt)?.getTime() ?? 0;
    const rightTime = readDate((right.data() as Record<string, unknown>).createdAt)?.getTime() ?? 0;
    return rightTime - leftTime;
  })[0];

  if (!slipDoc) {
    return null;
  }

  const data = slipDoc.data() as Record<string, unknown>;

  return {
    id: slipDoc.id,
    userId: readString(data.userId),
    sessionId: readString(data.sessionId),
    transactionId: readString(data.transactionId),
    amount: readNumber(data.amount),
    imagePath: readString(data.imagePath),
    imageUrl: readString(data.imageUrl),
    imageHash: readString(data.imageHash),
    fileName: readString(data.fileName),
    contentType: readString(data.contentType),
    fileSize: readNumber(data.fileSize),
    ocrText: readString(data.ocrText),
    ocrAmount: typeof data.ocrAmount === 'number' ? data.ocrAmount : null,
    ocrPaidAt: readDate(data.ocrPaidAt),
    ocrReceiver: readString(data.ocrReceiver),
    ocrReference: readString(data.ocrReference),
    confidence: readNumber(data.confidence),
    status: (readString(data.status) || 'uploaded') as SlipSubmissionStatus,
    reviewReason: readString(data.reviewReason),
    reviewedAt: readDate(data.reviewedAt),
    createdAt: readDate(data.createdAt),
    updatedAt: readDate(data.updatedAt),
  } satisfies SlipSubmissionRecord;
}
