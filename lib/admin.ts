import { httpsCallable } from 'firebase/functions';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';

import { auth, functions, storage } from '@/lib/firebase';

export type AdminDashboardCounts = {
  pendingSellerReviews: number;
  pendingSlipReviews: number;
  pendingWithdrawalReviews: number;
  flaggedUsers: number;
  adminUsers: number;
  openReviews: number;
};

export type AdminSellerApplicationSummary = {
  id: string;
  userId: string;
  fullName: string;
  status: string;
  payoutMethod: string;
  idDocumentUrl: string;
  submittedAt: string | null;
};

export type AdminDashboardData = {
  counts: AdminDashboardCounts;
  latestSellerApplications: AdminSellerApplicationSummary[];
};

export type AdminMetricsTopEvent = {
  eventName: string;
  count: number;
};

export type AdminMetricsPlatformEntry = {
  platform: string;
  count: number;
  purchaseCoins: number;
  topUpCoins: number;
};

export type AdminMetricsActorRoleEntry = {
  actorRole: string;
  count: number;
};

export type AdminMetricsEventGroups = {
  auth: number;
  commerce: number;
  moderation: number;
  other: number;
};

export type AdminMetricsEvent = {
  id: string;
  eventName: string;
  userId: string;
  actorRole: string;
  platform: string;
  payload: Record<string, unknown>;
  createdAt: string | null;
};

export type AdminMetricsSeriesPoint = {
  day: string;
  purchases: number;
  topUps: number;
  registrations: number;
  purchaseCoins: number;
  topUpCoins: number;
};

export type AdminMetricsData = {
  periodDays: number;
  totals: {
    signIns: number;
    registrations: number;
    deckDrafts: number;
    deckListings: number;
    purchases: number;
    topUps: number;
    withdrawals: number;
  };
  previousTotals: {
    signIns: number;
    registrations: number;
    deckDrafts: number;
    deckListings: number;
    purchases: number;
    topUps: number;
    withdrawals: number;
  };
  revenue: {
    purchaseCoins: number;
    topUpCoins: number;
    withdrawalCoins: number;
  };
  previousRevenue: {
    purchaseCoins: number;
    topUpCoins: number;
    withdrawalCoins: number;
  };
  topEvents: AdminMetricsTopEvent[];
  platformBreakdown: AdminMetricsPlatformEntry[];
  actorRoleBreakdown: AdminMetricsActorRoleEntry[];
  eventGroups: AdminMetricsEventGroups;
  dailySeries: AdminMetricsSeriesPoint[];
  events: AdminMetricsEvent[];
};

export type AdminSellerApplicationDetail = {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  country: string;
  dateOfBirth: string;
  payoutMethod: string;
  payoutAccountName: string;
  payoutAccountNumber: string;
  payoutBankCode: string;
  businessName: string;
  taxId: string;
  notes: string;
  status: string;
  rejectionReason: string;
  reviewedBy: string;
  idDocumentUrl: string;
  submittedAt: string | null;
  reviewedAt: string | null;
};

export type AdminSlipSubmissionDetail = {
  id: string;
  userId: string;
  sessionId: string;
  transactionId: string;
  fileName: string;
  contentType: string;
  imageUrl: string;
  amount: number;
  ocrAmount: number | null;
  ocrReference: string;
  ocrReceiver: string;
  confidence: number;
  status: string;
  reviewReason: string;
  createdAt: string | null;
  updatedAt: string | null;
  reviewedAt: string | null;
  paidAt: string | null;
};

export type AdminWithdrawalRequestDetail = {
  id: string;
  userId: string;
  amount: number;
  currency: string;
  payoutMethod: string;
  accountName: string;
  accountNumber: string;
  bankCode: string;
  status: string;
  rejectionReason: string;
  reviewedBy: string;
  reviewedAt: string | null;
  paidAt: string | null;
  receiptUrl: string;
  transactionId: string;
  createdAt: string | null;
};

export type AdminUserSummary = {
  uid: string;
  email: string;
  displayName: string;
  role: string;
  sellerStatus: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
};


export type AdminAuditLogEntry = {
  id: string;
  action: string;
  actorUid: string;
  actorRole: string;
  actorEmail: string;
  actorDisplayName: string;
  targetType: string;
  targetId: string;
  targetUserId: string;
  reason: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  createdAt: string | null;
};

export type AdminDeckSummary = {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  noteType: string;
  visibility: string;
  saleStatus: string;
  isPaid: boolean;
  priceCoins: number;
  cardCount: number;
  noteCount: number;
  publishedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  deletedAt?: string | null;
};

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeFileName(fileName: string) {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function waitForCurrentUser() {
  if (auth?.currentUser) {
    return auth.currentUser;
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    await delay(200);

    if (auth?.currentUser) {
      return auth.currentUser;
    }
  }

  return null;
}

async function ensureAdminAuthSession(forceRefresh = true) {
  const currentUser = await waitForCurrentUser();

  if (!currentUser) {
    throw new Error('Please sign in again before opening admin tools.');
  }

  await currentUser.getIdTokenResult(forceRefresh);

  if (forceRefresh) {
    await delay(200);
  }
  return currentUser;
}

function getCallableUrl(functionsInstance: NonNullable<typeof functions>, name: string) {
  const projectId = String(functionsInstance.app?.options?.projectId || '').trim();
  const region = String((functionsInstance as any).region || 'us-central1').trim() || 'us-central1';
  const customDomain = String((functionsInstance as any).customDomain || '').trim();

  if (customDomain) {
    return `${customDomain}/${name}`;
  }

  if (!projectId) {
    throw new Error('Firebase projectId is missing; cannot call admin functions.');
  }

  return `https://${region}-${projectId}.cloudfunctions.net/${name}`;
}

async function callAdminFunctionHttpFallback<TRequest, TResponse>(
  functionsInstance: NonNullable<typeof functions>,
  name: string,
  payload: TRequest
) {
  const currentUser = await ensureAdminAuthSession(true);
  const token = await currentUser.getIdToken();
  const url = getCallableUrl(functionsInstance, name);

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ data: payload }),
  });

  const rawText = await response.text();
  const json = (() => {
    try {
      return rawText ? JSON.parse(rawText) : null;
    } catch {
      return null;
    }
  })();

  if (!response.ok) {
    const status = String(json?.error?.status || '').toLowerCase();
    const message = String(json?.error?.message || json?.message || rawText || 'Request failed.');
    const code = status ? `functions/${status}` : `http/${response.status}`;

    const httpError = new Error(message);
    (httpError as unknown as { code?: string; cause?: unknown }).code = code;
    (httpError as unknown as { code?: string; cause?: unknown }).cause = json ?? rawText;
    throw httpError;
  }

  if (json && typeof json === 'object') {
    if ('result' in json) {
      return (json as any).result as TResponse;
    }
    if ('data' in json) {
      return (json as any).data as TResponse;
    }
  }

  return json as TResponse;
}

async function callAdminFunction<TRequest, TResponse>(name: string, payload: TRequest) {
  if (!functions) {
    throw new Error('Firebase Functions is not configured yet.');
  }

  const functionsInstance = functions;

  await ensureAdminAuthSession(true);

  const makeCallable = () => httpsCallable<TRequest, TResponse>(functionsInstance, name);
  const callable = makeCallable();

  try {
    const result = await callable(payload);
    return result.data;
  } catch (error) {
    const code = typeof error === 'object' && error && 'code' in error ? String((error as { code?: string }).code || '') : '';
    const message = typeof error === 'object' && error && 'message' in error ? String((error as { message?: string }).message || '') : '';

    if (code === 'functions/not-found' && message.trim() === 'not-found') {
      const notFoundError = new Error(`Admin function "${name}" was not found. Deploy the latest Firebase Functions and try again.`);
      (notFoundError as unknown as { code?: string }).code = 'functions/not-found';
      throw notFoundError;
    }

    const shouldRetryAuth =
      code.includes('unauthenticated') ||
      message.toLowerCase().includes('unauthenticated') ||
      message.toLowerCase().includes('authentication is required');

    if (shouldRetryAuth) {
      await ensureAdminAuthSession(true);

      try {
        const retryCallable = makeCallable();
        const retryResult = await retryCallable(payload);
        return retryResult.data;
      } catch (retryError) {
        const retryCode =
          typeof retryError === 'object' && retryError && 'code' in retryError
            ? String((retryError as { code?: string }).code || '')
            : '';
        const retryMessage =
          typeof retryError === 'object' && retryError && 'message' in retryError
            ? String((retryError as { message?: string }).message || '')
            : '';

        if (retryCode.includes('unauthenticated') || retryMessage.toLowerCase().includes('unauthenticated')) {
          try {
            return await callAdminFunctionHttpFallback<TRequest, TResponse>(functionsInstance, name, payload);
          } catch (fallbackError) {
            const fallbackCode =
              typeof fallbackError === 'object' && fallbackError && 'code' in fallbackError
                ? String((fallbackError as { code?: string }).code || '')
                : '';
            const fallbackMessage =
              typeof fallbackError === 'object' && fallbackError && 'message' in fallbackError
                ? String((fallbackError as { message?: string }).message || '')
                : '';

            if (fallbackCode.includes('unauthenticated') || fallbackMessage.toLowerCase().includes('unauthenticated')) {
              const authError = new Error(
                'Authentication failed. Please sign out and sign in again, then retry. If it still fails, check that your emulator date & time is automatic.'
              );
              (authError as unknown as { code?: string; cause?: unknown }).code =
                fallbackCode || retryCode || code || 'functions/unauthenticated';
              (authError as unknown as { code?: string; cause?: unknown }).cause = fallbackError;
              throw authError;
            }

            throw fallbackError;
          }

          const expiredError = new Error(
            'Your session expired. Please sign out and sign in again, then retry. If it still fails, check that your device clock is set automatically.'
          );
          (expiredError as unknown as { code?: string; cause?: unknown }).code = retryCode || code || 'functions/unauthenticated';
          (expiredError as unknown as { code?: string; cause?: unknown }).cause = retryError;
          throw expiredError;
        }

        throw retryError;
      }
    }

    throw error;
  }
}

export async function uploadAdminWithdrawalReceipt(params: {
  adminUid: string;
  requestId: string;
  uri: string;
  fileName?: string;
  contentType?: string;
}) {
  if (!storage) {
    throw new Error('Firebase Storage is not configured yet.');
  }

  const response = await fetch(params.uri);
  const blob = await response.blob();
  const safeName = sanitizeFileName(params.fileName || 'withdrawal-receipt.jpg');
  const filePath = `withdrawal_receipts/${params.adminUid}/${params.requestId}/${Date.now()}_${safeName}`;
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

export async function getAdminDashboard() {
  return callAdminFunction<Record<string, never>, AdminDashboardData>('getAdminDashboard', {});
}

export async function getAdminMetrics(params?: { periodDays?: number; eventsLimit?: number }) {
  return callAdminFunction<{ periodDays: number; eventsLimit: number }, AdminMetricsData>('getAdminMetrics', {
    periodDays: params?.periodDays ?? 7,
    eventsLimit: params?.eventsLimit ?? 120,
  });
}

export async function getAdminSlipSubmissions() {
  const data = await callAdminFunction<Record<string, never>, { submissions: AdminSlipSubmissionDetail[] }>(
    'getAdminSlipSubmissions',
    {}
  );
  return data.submissions;
}

export async function reviewAdminSlipSubmission(params: {
  submissionId: string;
  action: 'approve' | 'reject';
  reviewReason?: string;
}) {
  return callAdminFunction<
    { submissionId: string; action: 'approve' | 'reject'; reviewReason?: string },
    { status: 'paid' | 'rejected' }
  >('reviewSlipSubmission', params);
}

export async function getAdminSellerApplications(status = 'pending') {
  const data = await callAdminFunction<{ status: string }, { applications: AdminSellerApplicationDetail[] }>(
    'getAdminSellerApplications',
    { status }
  );
  return data.applications;
}

export async function getAdminSellerApplicationDetail(applicationId: string) {
  const data = await callAdminFunction<{ applicationId: string }, { application: AdminSellerApplicationDetail | null }>(
    'getAdminSellerApplicationDetail',
    { applicationId }
  );
  return data.application;
}

export async function reviewAdminSellerApplication(params: {
  applicationId: string;
  action: 'approve' | 'reject';
  reviewReason?: string;
}) {
  return callAdminFunction<
    { applicationId: string; action: 'approve' | 'reject'; reviewReason?: string },
    { status: 'approved' | 'rejected' }
  >('reviewSellerApplication', params);
}

export async function getAdminWithdrawalRequests(status = 'pending') {
  const data = await callAdminFunction<{ status: string }, { requests: AdminWithdrawalRequestDetail[] }>(
    'getAdminWithdrawalRequests',
    { status }
  );
  return data.requests;
}

export async function getAdminWithdrawalRequestDetail(requestId: string) {
  const data = await callAdminFunction<{ requestId: string }, { request: AdminWithdrawalRequestDetail | null }>(
    'getAdminWithdrawalRequestDetail',
    { requestId }
  );
  return data.request;
}

export async function reviewAdminWithdrawalRequest(params: {
  requestId: string;
  action: 'approve' | 'reject' | 'mark_paid';
  reviewReason?: string;
  receiptUrl?: string;
}) {
  return callAdminFunction<
    { requestId: string; action: 'approve' | 'reject' | 'mark_paid'; reviewReason?: string; receiptUrl?: string },
    { status: 'approved' | 'rejected' | 'paid' }
  >('reviewWithdrawalRequest', params);
}

export async function getAdminUsers(params?: { query?: string; role?: string; sellerStatus?: string; limit?: number }) {
  const data = await callAdminFunction<
    { query?: string; role?: string; sellerStatus?: string; limit?: number },
    { users: AdminUserSummary[] }
  >('getAdminUsers', params ?? {});
  return data.users;
}

export async function updateAdminUser(params: { userId: string; sellerStatus: string }) {
  return callAdminFunction<{ userId: string; sellerStatus: string }, { status: 'updated' }>(
    'updateAdminUser',
    params
  );
}


export async function getAdminDecks(params?: { deckId?: string; ownerId?: string; limit?: number }) {
  const data = await callAdminFunction<{ deckId?: string; ownerId?: string; limit?: number }, { decks: AdminDeckSummary[] }>(
    'getAdminDecks',
    params ?? {}
  );
  return data.decks;
}

export async function updateAdminDeck(params: {
  deckId: string;
  visibility?: string;
  saleStatus?: string;
}) {
  return callAdminFunction<
    { deckId: string; visibility?: string; saleStatus?: string },
    { status: 'updated' }
  >('updateAdminDeck', params);
}

export async function deleteAdminUser(params: { userId: string; reason: string }) {
  return callAdminFunction<{ userId: string; reason: string }, { status: 'deleted' }>('deleteAdminUser', params);
}

export async function restoreAdminUser(params: { userId: string; reason: string }) {
  return callAdminFunction<{ userId: string; reason: string }, { status: 'restored' }>('restoreAdminUser', params);
}

export async function deleteAdminDeck(params: { deckId: string; reason: string }) {
  return callAdminFunction<{ deckId: string; reason: string }, { status: 'deleted' }>('deleteAdminDeck', params);
}

export async function restoreAdminDeck(params: { deckId: string; reason: string }) {
  return callAdminFunction<{ deckId: string; reason: string }, { status: 'restored' }>('restoreAdminDeck', params);
}

export async function getAdminAuditLogs(params?: { limit?: number; query?: string; filter?: 'all' | 'recovery' | 'reviews' | 'updates' }) {
  const payload = {
    limit: params?.limit ?? 60,
    query: params?.query ?? '',
    filter: params?.filter ?? 'all',
  };
  const data = await callAdminFunction<{ limit: number; query?: string; filter?: string }, { logs: AdminAuditLogEntry[] }>('getAdminAuditLogs', payload);
  return data.logs;
}
