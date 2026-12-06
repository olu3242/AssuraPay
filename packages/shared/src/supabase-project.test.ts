import { describe, expect, it } from 'vitest';
import {
  APPROVED_SUPABASE_PROJECT,
  validateSupabaseProject,
} from './supabase-project';
const env = {
  SUPABASE_PROJECT_REF: APPROVED_SUPABASE_PROJECT.projectRef,
  SUPABASE_URL: APPROVED_SUPABASE_PROJECT.url,
};
describe('owner-approved Supabase project binding', () => {
  it('accepts matching direct and pooled connections without returning credentials', () => {
    for (const url of [
      'postgres://app:synthetic-password@db.gpqetmxkwrgntbfoyabr.supabase.co/postgres',
      'postgres://app.gpqetmxkwrgntbfoyabr:synthetic-password@aws-0-us-east-2.pooler.supabase.com:6543/postgres',
    ]) {
      expect(validateSupabaseProject(env, url)).toEqual({
        projectRef: env.SUPABASE_PROJECT_REF,
        url: env.SUPABASE_URL,
      });
      expect(JSON.stringify(validateSupabaseProject(env, url))).not.toContain(
        'synthetic-password',
      );
    }
  });
  it('refuses mismatched canonical or legacy references and URLs', () => {
    for (const change of [
      { SUPABASE_URL: 'https://otherproject.supabase.co' },
      { VITE_SUPABASE_URL: 'https://otherproject.supabase.co' },
      { SUPABASE_PROJECT_REF: 'otherproject' },
      { VITE_SUPABASE_PROJECT_ID: 'otherproject' },
    ])
      expect(() => validateSupabaseProject({ ...env, ...change })).toThrow(
        /SUPABASE_PROJECT_/,
      );
    expect(() =>
      validateSupabaseProject({
        ...env,
        SUPABASE_URL: env.SUPABASE_URL + '/unsafe',
      }),
    ).toThrow('SUPABASE_PROJECT_MISMATCH');
  });
  it('refuses mixed Supabase database targets and unverified hosted targets', () => {
    expect(() =>
      validateSupabaseProject(
        {
          ...env,
          ASSURAPAY_HOSTED_DATABASE_URL:
            'postgres://app:private@db.aaaaaaaaaaaaaaaaaaaa.supabase.co/postgres',
        },
        'postgres://app:private@db.gpqetmxkwrgntbfoyabr.supabase.co/postgres',
      ),
    ).toThrow('SUPABASE_DATABASE_PROJECT_MISMATCH');
    expect(() =>
      validateSupabaseProject(
        env,
        'postgres://app:secret@db.aaaaaaaaaaaaaaaaaaaa.supabase.co/postgres',
      ),
    ).toThrow('SUPABASE_DATABASE_PROJECT_MISMATCH');
    expect(() =>
      validateSupabaseProject(
        env,
        'postgres://app.aaaaaaaaaaaaaaaaaaaa:secret@aws-0-us-east-2.pooler.supabase.com/postgres',
      ),
    ).toThrow('SUPABASE_DATABASE_PROJECT_MISMATCH');
    expect(() =>
      validateSupabaseProject(
        env,
        'postgres://app:secret@unknown.example/postgres',
      ),
    ).toThrow('SUPABASE_DATABASE_PROJECT_UNVERIFIED');
  });
  it('permits isolated local certification databases and denies loopback in Vercel', () => {
    expect(
      validateSupabaseProject(env, 'postgres://test:secret@127.0.0.1/test')
        .projectRef,
    ).toBe(env.SUPABASE_PROJECT_REF);
    expect(() =>
      validateSupabaseProject(
        { ...env, VERCEL_ENV: 'preview' },
        'postgres://test:secret@127.0.0.1/test',
      ),
    ).toThrow('SUPABASE_DATABASE_PROJECT_UNVERIFIED');
  });
  it('requires matching public key aliases without exposing their values', () => {
    expect(() =>
      validateSupabaseProject({
        ...env,
        SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_one',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_two',
      }),
    ).toThrow('SUPABASE_PUBLIC_KEY_ALIAS_MISMATCH');
  });
});
