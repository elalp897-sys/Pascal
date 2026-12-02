import { describe, expect, it } from 'vitest';
import { allLessons, modules, pascalGlossary } from './courses';

describe('Pascal Academy curriculum', () => {
  it('contains the complete beginner learning route', () => {
    expect(modules).toHaveLength(8);
    expect(allLessons).toHaveLength(24);
    expect(pascalGlossary).toHaveLength(27);
    expect(allLessons.map((lesson) => lesson.id)).toContain('input-output');
    expect(allLessons.map((lesson) => lesson.id)).toContain('scope');
  });

  it('provides a full learning structure for every lesson', () => {
    for (const lesson of allLessons) {
      expect(lesson.objectives.length, lesson.id).toBeGreaterThan(0);
      expect(lesson.sections.length, lesson.id).toBeGreaterThan(0);
      expect(lesson.walkthrough.length, lesson.id).toBeGreaterThan(0);
      expect(lesson.codeNotes.length, lesson.id).toBeGreaterThan(0);
      expect(lesson.mistakes.length, lesson.id).toBeGreaterThan(0);
      expect(lesson.recap.length, lesson.id).toBeGreaterThan(0);
      expect(lesson.checkpoint.options.length, lesson.id).toBeGreaterThan(1);
      expect(lesson.checkpoint.correctIndex, lesson.id).toBeGreaterThanOrEqual(0);
      expect(lesson.checkpoint.correctIndex, lesson.id).toBeLessThan(lesson.checkpoint.options.length);
    }
  });

  it('keeps stable ids used by previous course progress', () => {
    const ids = new Set(allLessons.map((lesson) => lesson.id));
    for (const id of ['hello', 'structure', 'output', 'variables-intro', 'data-types', 'comparison', 'if-else', 'for-loop', 'while-repeat', 'static-arrays', 'procedures', 'functions']) {
      expect(ids.has(id), id).toBe(true);
    }
  });
});
