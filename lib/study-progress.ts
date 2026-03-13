import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'daydeck.studyProgress';

type StudyProgressMap = Record<string, number>;

async function readProgressMap() {
  const rawValue = await AsyncStorage.getItem(STORAGE_KEY);

  if (!rawValue) {
    return {} as StudyProgressMap;
  }

  try {
    return JSON.parse(rawValue) as StudyProgressMap;
  } catch {
    return {} as StudyProgressMap;
  }
}

async function writeProgressMap(value: StudyProgressMap) {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(value));
}

export async function getStoredDueCount(deckId: string) {
  const progressMap = await readProgressMap();
  return progressMap[deckId];
}

export async function setStoredDueCount(deckId: string, dueCount: number) {
  const progressMap = await readProgressMap();
  progressMap[deckId] = Math.max(0, dueCount);
  await writeProgressMap(progressMap);
}
