import { afterEach, describe, expect, it } from 'vitest';
import {
  buildBackup, clearAppData, createDefaultState, loadAppState, loadUiSettings,
  makeProgram, migrateAppState, parseBackup, saveAppState, saveUiSettings, unlockedAchievementIds,
} from './state';

const seed = createDefaultState(new Date('2026-12-01T10:00:00.000Z'));

afterEach(async () => {
  await clearAppData();
  localStorage.clear();
});

describe('local app state', () => {
  it('creates a valid empty profile', () => {
    expect(seed.schemaVersion).toBe(2);
    expect(seed.profile.name).toBe('Студент');
    expect(seed.progress.completedLessons).toEqual([]);
  });

  it('migrates older or partial data to the current schema', () => {
    const migrated = migrateAppState({
      schemaVersion: 1,
      profile: { name: 'Пользователь' },
      progress: { completedLessons: ['hello', 7, null], streak: 2 },
    });
    expect(migrated.schemaVersion).toBe(2);
    expect(migrated.profile.name).toBe('Пользователь');
    expect(migrated.progress.completedLessons).toEqual(['hello']);
    expect(migrated.progress.streak).toBe(2);
    expect(migrated.progress.savedPrograms).toEqual([]);
    expect(migrated.progress.draftProgram).toBeNull();
  });

  it('persists and restores progress through IndexedDB', async () => {
    const changed = {
      ...seed,
      progress: { ...seed.progress, completedLessons: ['hello'], solvedTasks: ['task-output'] },
    };
    await saveAppState(changed);
    const loaded = await loadAppState();
    expect(loaded.progress.completedLessons).toContain('hello');
    expect(loaded.progress.solvedTasks).toContain('task-output');
  });

  it('exports and imports a complete JSON backup', () => {
    const changed = {
      ...seed,
      profile: { ...seed.profile, name: 'Тест' },
      progress: { ...seed.progress, completedLessons: ['hello'] },
    };
    const restored = parseBackup(buildBackup(changed));
    expect(restored.profile.name).toBe('Тест');
    expect(restored.progress.completedLessons).toEqual(['hello']);
  });

  it('rejects invalid backup files', () => {
    expect(() => parseBackup('{"hello":true}')).toThrow('Это не резервная копия');
    expect(() => parseBackup('not-json')).toThrow();
  });

  it('derives and stores the unlocked achievement identifiers from actual progress', () => {
    const changed = {
      ...seed,
      progress: {
        ...seed.progress,
        completedLessons: ['hello', 'structure', 'output', 'variables-intro', 'data-types'],
        solvedTasks: ['task-output'],
        savedPrograms: [makeProgram('Demo', 'begin end.')],
        testResults: [{ id: 'quiz-1', score: 4, total: 5, completedAt: '2026-12-01T10:00:00.000Z' }],
        streak: 3,
      },
    };
    expect(unlockedAchievementIds(changed)).toEqual(['first-lesson', 'five-lessons', 'all-basics', 'first-task', 'streak-three', 'first-program', 'quiz']);
  });

  it('creates bounded saved program records', () => {
    const program = makeProgram('  Demo  ', 'begin end.');
    expect(program.name).toBe('Demo');
    expect(program.code).toBe('begin end.');
    expect(program.id).toBeTruthy();
  });

  it('stores appearance preferences in LocalStorage', () => {
    saveUiSettings({ theme: 'light', compactMode: true, lastPage: 'editor' });
    expect(loadUiSettings()).toEqual({ theme: 'light', compactMode: true, lastPage: 'editor' });
  });

  it('unlocks the full practice collection only after all 60 tasks', () => {
    const complete = { ...seed, progress: { ...seed.progress, solvedTasks: Array.from({ length: 60 }, (_, index) => 'task-' + index) } };
    expect(unlockedAchievementIds(complete)).toContain('all-tasks');
    const partial = { ...seed, progress: { ...seed.progress, solvedTasks: Array.from({ length: 59 }, (_, index) => 'task-' + index) } };
    expect(unlockedAchievementIds(partial)).not.toContain('all-tasks');
  });

  it('unlocks practice milestone achievements after five and ten solved tasks', () => {
    const five = { ...seed, progress: { ...seed.progress, solvedTasks: ['task-output', 'task-input', 'task-sum', 'task-even', 'task-loop'] } };
    expect(unlockedAchievementIds(five)).toContain('five-tasks');
    expect(unlockedAchievementIds(five)).not.toContain('ten-tasks');
    const ten = { ...seed, progress: { ...seed.progress, solvedTasks: ['task-output', 'task-input', 'task-sum', 'task-even', 'task-loop', 'task-array', 'task-maximum', 'task-factorial', 'task-divisors', 'task-digit-sum'] } };
    expect(unlockedAchievementIds(ten)).toContain('ten-tasks');
  });

});
