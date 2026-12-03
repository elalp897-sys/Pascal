import type { AppState, Page, SavedProgram, UiSettings } from '../types';

export const APP_SCHEMA_VERSION = 2;
const DATABASE_NAME = 'pascal-academy';
const DATABASE_VERSION = 2;
const STATE_KEY = 'app-state';
const UI_SETTINGS_KEY = 'pascal-academy-ui-v1';

export function createDefaultState(now = new Date()): AppState {
  return {
    schemaVersion: APP_SCHEMA_VERSION,
    profile: { name: 'Студент', avatar: '🧑‍💻', createdAt: now.toISOString() },
    progress: {
      completedLessons: [], solvedTasks: [], testResults: [], savedPrograms: [], draftProgram: null, achievements: [],
      streak: 0, lastActiveDate: now.toISOString().slice(0, 10),
    },
  };
}

export function migrateAppState(input: unknown): AppState {
  const fallback = createDefaultState();
  if (!input || typeof input !== 'object') return fallback;
  const raw = input as Record<string, any>;
  const profile = raw.profile && typeof raw.profile === 'object' ? raw.profile : {};
  const rawProgress = raw.progress && typeof raw.progress === 'object' ? raw.progress : {};
  const asStringArray = (value: unknown): string[] => Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];
  const savedPrograms: SavedProgram[] = Array.isArray(rawProgress.savedPrograms)
    ? rawProgress.savedPrograms.filter((item: any) => item && typeof item.id === 'string' && typeof item.code === 'string').map((item: any) => ({
      id: item.id,
      name: typeof item.name === 'string' ? item.name : 'Без названия',
      code: item.code.slice(0, 50_000),
      updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
    }))
    : [];
  const draftRaw = rawProgress.draftProgram;
  const draftProgram: SavedProgram | null = draftRaw && typeof draftRaw.id === 'string' && typeof draftRaw.code === 'string' ? {
    id: draftRaw.id, name: typeof draftRaw.name === 'string' ? draftRaw.name : 'Черновик',
    code: draftRaw.code.slice(0, 50_000), updatedAt: typeof draftRaw.updatedAt === 'string' ? draftRaw.updatedAt : new Date().toISOString(),
  } : null;
  const testResults = Array.isArray(rawProgress.testResults)
    ? rawProgress.testResults.filter((item: any) => item && typeof item.id === 'string' && Number.isFinite(item.score)).map((item: any) => ({
      id: item.id, score: Number(item.score), total: Number(item.total) || 0,
      completedAt: typeof item.completedAt === 'string' ? item.completedAt : new Date().toISOString(),
    }))
    : [];
  return {
    schemaVersion: APP_SCHEMA_VERSION,
    profile: {
      name: typeof profile.name === 'string' ? profile.name.slice(0, 40) : fallback.profile.name,
      avatar: typeof profile.avatar === 'string' ? profile.avatar.slice(0, 16) : fallback.profile.avatar,
      createdAt: typeof profile.createdAt === 'string' ? profile.createdAt : fallback.profile.createdAt,
    },
    progress: {
      completedLessons: asStringArray(rawProgress.completedLessons),
      solvedTasks: asStringArray(rawProgress.solvedTasks),
      testResults,
      savedPrograms,
      draftProgram,
      achievements: asStringArray(rawProgress.achievements),
      streak: Number.isFinite(rawProgress.streak) ? Math.max(0, Math.floor(rawProgress.streak)) : 0,
      lastActiveDate: typeof rawProgress.lastActiveDate === 'string' ? rawProgress.lastActiveDate : fallback.progress.lastActiveDate,
    },
  };
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Ошибка IndexedDB'));
  });
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB недоступна в этом браузере.'));
      return;
    }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('state')) db.createObjectStore('state');
      if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots', { keyPath: 'id', autoIncrement: true });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Не удалось открыть локальную базу данных.'));
    request.onblocked = () => reject(new Error('Обновление локального хранилища заблокировано другой вкладкой.'));
  });
}

export async function loadAppState(): Promise<AppState> {
  const db = await openDatabase();
  try {
    const tx = db.transaction('state', 'readonly');
    const raw = await requestResult(tx.objectStore('state').get(STATE_KEY));
    const state = raw ? migrateAppState(raw) : createDefaultState();
    if (!raw || (raw as AppState).schemaVersion !== APP_SCHEMA_VERSION) await saveAppState(state);
    return state;
  } finally {
    db.close();
  }
}

export async function saveAppState(state: AppState): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction('state', 'readwrite');
    tx.objectStore('state').put({ ...state, schemaVersion: APP_SCHEMA_VERSION }, STATE_KEY);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Не удалось сохранить данные.'));
      tx.onabort = () => reject(tx.error ?? new Error('Сохранение отменено.'));
    });
  } finally {
    db.close();
  }
}

export async function clearAppData(): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(['state', 'snapshots'], 'readwrite');
    tx.objectStore('state').clear();
    tx.objectStore('snapshots').clear();
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Не удалось удалить данные.'));
      tx.onabort = () => reject(tx.error ?? new Error('Удаление отменено.'));
    });
  } finally {
    db.close();
  }
}

export function loadUiSettings(): UiSettings {
  const fallback: UiSettings = { theme: 'dark', compactMode: false, lastPage: 'dashboard' };
  try {
    const raw = localStorage.getItem(UI_SETTINGS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<UiSettings>;
    const allowedPages: Page[] = ['dashboard', 'learn', 'practice', 'editor', 'achievements', 'profile', 'settings'];
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      compactMode: Boolean(parsed.compactMode),
      lastPage: allowedPages.includes(parsed.lastPage as Page) ? parsed.lastPage as Page : 'dashboard',
    };
  } catch {
    return fallback;
  }
}

export function saveUiSettings(settings: UiSettings): void {
  try { localStorage.setItem(UI_SETTINGS_KEY, JSON.stringify(settings)); } catch { /* Preferences are optional. */ }
}

export function buildBackup(state: AppState): string {
  return JSON.stringify({
    product: 'Pascal Academy',
    exportedAt: new Date().toISOString(),
    schemaVersion: APP_SCHEMA_VERSION,
    data: state,
  }, null, 2);
}

export function parseBackup(text: string): AppState {
  const parsed = JSON.parse(text) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') throw new Error('Это не резервная копия Pascal Academy.');
  const rawData = parsed.data as Record<string, unknown>;
  if (!rawData.profile || typeof rawData.profile !== 'object' || !rawData.progress || typeof rawData.progress !== 'object') throw new Error('Структура резервной копии повреждена.');
  return migrateAppState(rawData);
}


export function unlockedAchievementIds(state: AppState): string[] {
  const completed = state.progress.completedLessons;
  const solved = state.progress.solvedTasks;
  const basicLessons = ['hello', 'structure', 'output'];
  const taskIds = ['task-output', 'task-input', 'task-sum', 'task-even', 'task-loop', 'task-array', 'task-maximum', 'task-factorial', 'task-divisors', 'task-digit-sum', 'task-fibonacci', 'task-search-array'];
  const unlocked: string[] = [];
  if (completed.length >= 1) unlocked.push('first-lesson');
  if (completed.length >= 5) unlocked.push('five-lessons');
  if (basicLessons.every((id) => completed.includes(id))) unlocked.push('all-basics');
  if (solved.length >= 1) unlocked.push('first-task');
  if (solved.length >= 5) unlocked.push('five-tasks');
  if (solved.length >= 10) unlocked.push('ten-tasks');
  if (taskIds.every((id) => solved.includes(id))) unlocked.push('all-tasks');
  if (state.progress.streak >= 3) unlocked.push('streak-three');
  if (state.progress.savedPrograms.length >= 1) unlocked.push('first-program');
  if (state.progress.testResults.length >= 1) unlocked.push('quiz');
  return unlocked;
}

export function makeProgram(name: string, code: string): SavedProgram {
  return { id: crypto.randomUUID(), name: name.trim().slice(0, 48) || 'Моя программа', code: code.slice(0, 50_000), updatedAt: new Date().toISOString() };
}
