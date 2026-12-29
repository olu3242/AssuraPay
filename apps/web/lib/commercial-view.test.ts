import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  commercialView,
  readCommercialView,
  rememberCommercialView,
} from './commercial-view';
import { personaWorkspacesFor } from './persona-workspaces';

afterEach(() => vi.unstubAllGlobals());

describe('commercial account navigation', () => {
  it('only accepts buyer and seller presentation preferences', () => {
    expect(commercialView('buyer')).toBe('buyer');
    expect(commercialView('seller')).toBe('seller');
    expect(commercialView('admin')).toBeUndefined();
    expect(commercialView(['buyer'])).toBeUndefined();
  });

  it('remembers the view for one user and workspace, never another', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key),
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    rememberCommercialView('one', 'north', 'buyer');
    rememberCommercialView('one', 'south', 'seller');
    expect(readCommercialView('one', 'north')).toBe('buyer');
    expect(readCommercialView('one', 'south')).toBe('seller');
    expect(readCommercialView('two', 'north')).toBeUndefined();
    expect(readCommercialView(undefined, 'north')).toBeUndefined();
  });

  it('works if browser storage is unavailable', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    });
    expect(() =>
      rememberCommercialView('one', 'north', 'seller'),
    ).not.toThrow();
    expect(readCommercialView('one', 'north')).toBeUndefined();
  });

  it('recognizes real commercial permissions without giving them to a view', () => {
    expect(
      personaWorkspacesFor(['deliverables:confirm']).map((view) => view.id),
    ).toContain('buyer');
    expect(
      personaWorkspacesFor(['evidence-requirements:create']).map(
        (view) => view.id,
      ),
    ).toContain('seller');
    expect(
      personaWorkspacesFor(['contracts:read']).map((view) => view.id),
    ).toEqual(expect.arrayContaining(['buyer', 'seller']));
    expect(personaWorkspacesFor([])).toEqual([]);
  });
});
