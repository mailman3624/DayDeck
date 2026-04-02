import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  increment,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
  where,
} from 'firebase/firestore';

import { db } from '@/lib/firebase';

export type NoteTypeId = 'basic' | 'reverse' | 'cloze';

export type CreateDeckParams = {
  ownerId: string;
  title: string;
  description: string;
  noteType: NoteTypeId;
};

export type CreateDeckNoteParams = {
  deckId: string;
  ownerId: string;
  noteType: NoteTypeId;
  front: string;
  back: string;
  extra: string;
};

export type DeckVisibility = 'private' | 'public';
export type DeckSaleStatus = 'draft' | 'listed' | 'paused';

export type MarketplaceDeckRecord = {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  creator: string;
  noteType: NoteTypeId;
  cardCount: number;
  noteCount: number;
  isPaid: boolean;
  priceCoins: number;
  publishedAt?: Date | null;
};

export type DeckRecord = {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  noteType: NoteTypeId;
  visibility: DeckVisibility;
  saleStatus: DeckSaleStatus;
  isPaid: boolean;
  priceCoins: number;
  cardCount: number;
  noteCount: number;
  publishedAt?: Date | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
};

export type DeckNoteRecord = {
  id: string;
  ownerId: string;
  noteType: NoteTypeId;
  front: string;
  back: string;
  extra: string;
  queue: 'new' | 'learning' | 'review';
  dueAt?: Date | null;
  intervalMinutes: number;
  reviewCount: number;
  lastReviewedAt?: Date | null;
  generatedCardCount: number;
  createdAt?: Date | null;
  updatedAt?: Date | null;
};

export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';

type FirestoreRecord = Record<string, unknown>;
type FirestoreDateLike = { toDate?: () => Date };

const scheduleDefaults = {
  againMinutes: 1,
  hardMinutes: 10,
  goodDays: 1,
  easyDays: 4,
};

function getGeneratedCardCount(noteType: NoteTypeId) {
  switch (noteType) {
    case 'reverse':
      return 2;
    case 'cloze':
      return 1;
    case 'basic':
    default:
      return 1;
  }
}

function addMinutes(base: Date, minutes: number) {
  return new Date(base.getTime() + minutes * 60 * 1000);
}

function addDays(base: Date, days: number) {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

function readString(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function readNumber(value: unknown, fallback = 0) {
  return typeof value === 'number' ? value : fallback;
}

function readBoolean(value: unknown, fallback = false) {
  return typeof value === 'boolean' ? value : fallback;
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

function mapDeckNote(noteDoc: Awaited<ReturnType<typeof getDocs>>['docs'][number]) {
  const data = noteDoc.data() as FirestoreRecord;

  return {
    id: noteDoc.id,
    ownerId: readString(data.ownerId),
    noteType: (readString(data.noteType) || 'basic') as NoteTypeId,
    front: readString(data.front),
    back: readString(data.back),
    extra: readString(data.extra),
    queue: (data.queue ?? 'new') as DeckNoteRecord['queue'],
    dueAt: readDate(data.dueAt),
    intervalMinutes: readNumber(data.intervalMinutes),
    reviewCount: readNumber(data.reviewCount),
    lastReviewedAt: readDate(data.lastReviewedAt),
    generatedCardCount: readNumber(data.generatedCardCount, 1),
    createdAt: readDate(data.createdAt),
    updatedAt: readDate(data.updatedAt),
  } satisfies DeckNoteRecord;
}

export async function createDeckDraft(params: CreateDeckParams) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const deckRef = await addDoc(collection(db, 'decks'), {
    ownerId: params.ownerId,
    title: params.title.trim(),
    description: params.description.trim(),
    noteType: params.noteType,
    visibility: 'private',
    saleStatus: 'draft',
    isPaid: false,
    priceCoins: 0,
    publishedAt: null,
    cardCount: 0,
    noteCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return deckRef.id;
}

export async function addDeckNote(params: CreateDeckNoteParams) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const notesRef = collection(db, 'decks', params.deckId, 'notes');

  await addDoc(notesRef, {
    ownerId: params.ownerId,
    noteType: params.noteType,
    front: params.front.trim(),
    back: params.back.trim(),
    extra: params.extra.trim(),
    queue: 'new',
    dueAt: serverTimestamp(),
    intervalMinutes: 0,
    reviewCount: 0,
    lastReviewedAt: null,
    generatedCardCount: getGeneratedCardCount(params.noteType),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await updateDoc(doc(db, 'decks', params.deckId), {
    noteCount: increment(1),
    cardCount: increment(getGeneratedCardCount(params.noteType)),
    updatedAt: serverTimestamp(),
  });
}

export async function getUserDecks(ownerId: string) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const decksQuery = query(collection(db, 'decks'), where('ownerId', '==', ownerId));
  const snapshot = await getDocs(decksQuery);

  const decks = snapshot.docs
    .filter((deckDoc) => !readBoolean((deckDoc.data() as FirestoreRecord).isDeleted))
    .map((deckDoc) => {
      const data = deckDoc.data() as FirestoreRecord;

      return {
        id: deckDoc.id,
        ownerId: readString(data.ownerId),
        title: readString(data.title),
        description: readString(data.description),
        noteType: (readString(data.noteType) || 'basic') as NoteTypeId,
        visibility: (readString(data.visibility) || 'private') as DeckVisibility,
        saleStatus: (readString(data.saleStatus) || 'draft') as DeckSaleStatus,
        isPaid: readBoolean(data.isPaid),
        priceCoins: readNumber(data.priceCoins),
        cardCount: readNumber(data.cardCount),
        noteCount: readNumber(data.noteCount),
        publishedAt: readDate(data.publishedAt),
        createdAt: readDate(data.createdAt),
        updatedAt: readDate(data.updatedAt),
      } satisfies DeckRecord;
    });

  return decks.sort((left, right) => {
    const leftTime = left.updatedAt?.getTime() ?? 0;
    const rightTime = right.updatedAt?.getTime() ?? 0;
    return rightTime - leftTime;
  });
}

export async function getDeckNotes(deckId: string) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const snapshot = await getDocs(collection(db, 'decks', deckId, 'notes'));
  const notes = snapshot.docs.map(mapDeckNote);

  return notes.sort((left, right) => {
    const leftTime = left.createdAt?.getTime() ?? 0;
    const rightTime = right.createdAt?.getTime() ?? 0;
    return leftTime - rightTime;
  });
}

export async function getDeckById(deckId: string) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const snapshot = await getDoc(doc(db, 'decks', deckId));

  if (!snapshot.exists()) {
    return null;
  }

  const deckData = snapshot.data() as FirestoreRecord;

  if (readBoolean(deckData.isDeleted)) {
    return null;
  }

  return {
    id: snapshot.id,
    ownerId: readString(deckData.ownerId),
    title: readString(deckData.title),
    description: readString(deckData.description),
    noteType: (readString(deckData.noteType) || 'basic') as NoteTypeId,
    visibility: (readString(deckData.visibility) || 'private') as DeckVisibility,
    saleStatus: (readString(deckData.saleStatus) || 'draft') as DeckSaleStatus,
    isPaid: readBoolean(deckData.isPaid),
    priceCoins: readNumber(deckData.priceCoins),
    cardCount: readNumber(deckData.cardCount),
    noteCount: readNumber(deckData.noteCount),
    publishedAt: readDate(deckData.publishedAt),
    createdAt: readDate(deckData.createdAt),
    updatedAt: readDate(deckData.updatedAt),
  } satisfies DeckRecord;
}

export async function getDueDeckNotes(deckId: string) {
  const notes = await getDeckNotes(deckId);
  const now = Date.now();

  return notes.filter((note) => {
    if (!note.dueAt) {
      return true;
    }

    return note.dueAt.getTime() <= now;
  });
}

export async function getDeckDueCount(deckId: string) {
  const notes = await getDueDeckNotes(deckId);
  return notes.length;
}

export async function getUserDeckDueCounts(ownerId: string) {
  const decks = await getUserDecks(ownerId);
  const entries = await Promise.all(
    decks.map(async (deck) => [deck.id, await getDeckDueCount(deck.id)] as const)
  );

  return Object.fromEntries(entries);
}


export async function getMarketplaceDecks(maxItems = 8) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const decksQuery = query(
    collection(db, 'decks'),
    where('visibility', '==', 'public'),
    where('saleStatus', '==', 'listed'),
    limit(Math.max(1, maxItems * 2))
  );
  const snapshot = await getDocs(decksQuery);

  const deckEntries = snapshot.docs
    .map((deckDoc) => {
      const data = deckDoc.data() as FirestoreRecord;

      return {
        id: deckDoc.id,
        ownerId: readString(data.ownerId),
        title: readString(data.title),
        description: readString(data.description),
        noteType: (readString(data.noteType) || 'basic') as NoteTypeId,
        cardCount: readNumber(data.cardCount),
        noteCount: readNumber(data.noteCount),
        isPaid: readBoolean(data.isPaid),
        priceCoins: readNumber(data.priceCoins),
        saleStatus: (readString(data.saleStatus) || 'draft') as DeckSaleStatus,
        publishedAt: readDate(data.publishedAt),
        isDeleted: readBoolean(data.isDeleted),
      };
    })
    .filter((deck) => !deck.isDeleted && deck.saleStatus === 'listed' && deck.title.trim())
    .sort((left, right) => (right.publishedAt?.getTime() ?? 0) - (left.publishedAt?.getTime() ?? 0))
    .slice(0, maxItems);

  const creatorById = Object.fromEntries(
    deckEntries.map((deck) => [deck.ownerId, deck.ownerId ? `Creator ${deck.ownerId.slice(0, 6)}` : 'DayDeck Creator'] as const)
  );

  return deckEntries.map((deck) => ({
    id: deck.id,
    ownerId: deck.ownerId,
    title: deck.title,
    description: deck.description,
    creator: creatorById[deck.ownerId] || 'DayDeck Creator',
    noteType: deck.noteType,
    cardCount: deck.cardCount,
    noteCount: deck.noteCount,
    isPaid: deck.isPaid,
    priceCoins: deck.priceCoins,
    publishedAt: deck.publishedAt,
  })) satisfies MarketplaceDeckRecord[];
}


export async function getMarketplaceDeckById(deckId: string) {
  const deck = await getDeckById(deckId);

  if (!deck) {
    return null;
  }

  if (deck.saleStatus !== 'listed' || !deck.title.trim()) {
    return null;
  }

  return {
    id: deck.id,
    ownerId: deck.ownerId,
    title: deck.title,
    description: deck.description,
    creator: deck.ownerId ? `Creator ${deck.ownerId.slice(0, 6)}` : 'DayDeck Creator',
    noteType: deck.noteType,
    cardCount: deck.cardCount,
    noteCount: deck.noteCount,
    isPaid: deck.isPaid,
    priceCoins: deck.priceCoins,
    publishedAt: deck.publishedAt,
  } satisfies MarketplaceDeckRecord;
}

export async function updateDeckNoteReview(params: {
  deckId: string;
  noteId: string;
  rating: ReviewRating;
}) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const now = new Date();

  const nextSchedule =
    params.rating === 'again'
      ? { dueAt: addMinutes(now, scheduleDefaults.againMinutes), intervalMinutes: scheduleDefaults.againMinutes, queue: 'learning' as const }
      : params.rating === 'hard'
        ? { dueAt: addMinutes(now, scheduleDefaults.hardMinutes), intervalMinutes: scheduleDefaults.hardMinutes, queue: 'learning' as const }
        : params.rating === 'good'
          ? { dueAt: addDays(now, scheduleDefaults.goodDays), intervalMinutes: scheduleDefaults.goodDays * 24 * 60, queue: 'review' as const }
          : { dueAt: addDays(now, scheduleDefaults.easyDays), intervalMinutes: scheduleDefaults.easyDays * 24 * 60, queue: 'review' as const };

  await updateDoc(doc(db, 'decks', params.deckId, 'notes', params.noteId), {
    queue: nextSchedule.queue,
    dueAt: Timestamp.fromDate(nextSchedule.dueAt),
    intervalMinutes: nextSchedule.intervalMinutes,
    reviewCount: increment(1),
    lastReviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}


export async function updateDeckListing(params: {
  deckId: string;
  ownerId: string;
  priceCoins: number;
  isPaid: boolean;
  saleStatus: DeckSaleStatus;
}) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const deckRef = doc(db, 'decks', params.deckId);
  const deckSnap = await getDoc(deckRef);

  if (!deckSnap.exists()) {
    throw new Error('Deck was not found.');
  }

  const deckData = deckSnap.data() as FirestoreRecord;

  if (readBoolean(deckData.isDeleted)) {
    throw new Error('This deck was removed and can no longer be listed.');
  }

  if (readString(deckData.ownerId) !== params.ownerId) {
    throw new Error('You can only update your own deck listing.');
  }

  const nextVisibility: DeckVisibility = params.saleStatus == 'listed' ? 'public' : 'private';

  await updateDoc(deckRef, {
    visibility: nextVisibility,
    saleStatus: params.saleStatus,
    isPaid: params.isPaid,
    priceCoins: params.isPaid ? Math.max(0, Math.round(params.priceCoins)) : 0,
    publishedAt: params.saleStatus == 'listed' ? serverTimestamp() : null,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteDeck(deckId: string) {
  if (!db) {
    throw new Error('Firestore is not configured yet.');
  }

  const notesSnapshot = await getDocs(collection(db, 'decks', deckId, 'notes'));

  if (notesSnapshot.size > 0) {
    const batch = writeBatch(db);

    notesSnapshot.docs.forEach((noteDoc) => {
      batch.delete(noteDoc.ref);
    });

    await batch.commit();
  }

  await deleteDoc(doc(db, 'decks', deckId));
}
