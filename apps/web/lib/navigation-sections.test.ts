import { describe, expect, it } from 'vitest';
import { activeSection, SECTIONS } from '../app/components/navigation-sections';
import { RECORD_TYPES } from './record-reads';

describe('application section navigation', () => {
  it('marks the corresponding section for each module and nested route', () => {
    const roots = SECTIONS.flatMap((section) => [...section.roots]);
    expect(new Set(roots).size).toBe(roots.length);
    for (const section of SECTIONS) {
      expect(activeSection(section.href)).toBe(section.href);
      for (const root of section.roots) {
        expect(activeSection('/' + root)).toBe(section.href);
        expect(activeSection('/' + root + '/nested')).toBe(section.href);
      }
    }
  });

  it('covers every recognized canonical record type', () => {
    const hrefs = SECTIONS.map((section) => section.href);
    for (const type of RECORD_TYPES) {
      expect(hrefs).toContain(
        activeSection('/records/' + type.id + '/synthetic-id'),
      );
    }
  });

  it('does not mark unrelated, unknown or landing routes', () => {
    for (const route of [
      '/',
      '/contracts-extra',
      '/unknown',
      '/records/unknown/id',
      '/records/__proto__/id',
    ]) {
      expect(activeSection(route)).toBeUndefined();
    }
  });
});
