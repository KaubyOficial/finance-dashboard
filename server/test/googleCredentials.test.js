import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { googleCredentials, googleConfigured } from '../src/env.js';

const OVERRIDE_KEYS = [
  'GOOGLE_CLIENT_ID__CHANNEL_D',
  'GOOGLE_CLIENT_SECRET__CHANNEL_D',
  'GOOGLE_CLIENT_ID__channel_d',
  'GOOGLE_CLIENT_SECRET__channel_d',
];

describe('googleCredentials — per-account OAuth client', () => {
  let saved;

  beforeEach(() => {
    saved = {};
    for (const k of OVERRIDE_KEYS) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of OVERRIDE_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it('falls back to the shared client when the account has no override', () => {
    const c = googleCredentials('channel_a');
    expect(c.source).toBe('shared');
  });

  it('uses the account override when both halves are set', () => {
    process.env.GOOGLE_CLIENT_ID__CHANNEL_D = 'own-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET__CHANNEL_D = 'own-secret';

    const c = googleCredentials('channel_d');
    expect(c).toMatchObject({ clientId: 'own-id.apps.googleusercontent.com', clientSecret: 'own-secret', source: 'account' });
  });

  // The isolation guarantee: a refresh token is only valid for the client that issued it,
  // so an override must never leak onto another account — that would invalidate the tokens
  // of channels that already work and get them marked revoked on the next sync.
  it('does not leak an override onto other accounts or the shared client', () => {
    process.env.GOOGLE_CLIENT_ID__CHANNEL_D = 'own-id';
    process.env.GOOGLE_CLIENT_SECRET__CHANNEL_D = 'own-secret';

    for (const other of ['channel_a', 'channel_e', 'channel_c', 'channel_b']) {
      expect(googleCredentials(other).source).toBe('shared');
      expect(googleCredentials(other).clientId).not.toBe('own-id');
    }
    expect(googleCredentials(undefined).source).toBe('shared');
  });

  it('matches the override case-insensitively (Windows env vars)', () => {
    process.env.GOOGLE_CLIENT_ID__channel_d = 'lower-id';
    process.env.GOOGLE_CLIENT_SECRET__channel_d = 'lower-secret';

    expect(googleCredentials('channel_d')).toMatchObject({ clientId: 'lower-id', source: 'account' });
  });

  it('throws instead of silently falling back when only half the override is set', () => {
    process.env.GOOGLE_CLIENT_ID__CHANNEL_D = 'own-id';

    expect(() => googleCredentials('channel_d')).toThrow(/GOOGLE_CLIENT_SECRET__CHANNEL_D/);
    expect(() => googleConfigured('channel_d')).toThrow();
  });
});
