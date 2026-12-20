import { describe, expect, it } from 'vitest';
import { loadActivityServiceKeys } from '../src/activity/hmac.js';

describe('R11-04 activity service key loading', () => {
  it('reads KX_ACTIVITY_SERVICE_KEYS JSON and ignores empty maps', () => {
    const keys = loadActivityServiceKeys({
      KX_ACTIVITY_SERVICE_KEYS: JSON.stringify({ 'kiorly-marketplace': 'fixture-activity-secret-not-real' }),
    });
    expect([...keys.keys()]).toEqual(['kiorly-marketplace']);
  });

  it('falls back to KX_IDP_SERVICE_KEYS when activity keys are unset', () => {
    const keys = loadActivityServiceKeys({
      KX_IDP_SERVICE_KEYS: JSON.stringify({ 'kiorly-marketplace': 'fixture-idp-secret-not-real' }),
    });
    expect(keys.get('kiorly-marketplace')).toBe('fixture-idp-secret-not-real');
  });

  it('prefers KX_ACTIVITY_SERVICE_KEYS over the IdP fallback', () => {
    const keys = loadActivityServiceKeys({
      KX_ACTIVITY_SERVICE_KEYS: JSON.stringify({ marketplace: 'activity-fixture' }),
      KX_IDP_SERVICE_KEYS: JSON.stringify({ marketplace: 'idp-fixture' }),
    });
    expect(keys.get('marketplace')).toBe('activity-fixture');
  });

  it('returns an empty map when both env values are missing or invalid JSON', () => {
    expect(loadActivityServiceKeys({}).size).toBe(0);
    expect(loadActivityServiceKeys({ KX_ACTIVITY_SERVICE_KEYS: '{not-json', KX_IDP_SERVICE_KEYS: '' }).size).toBe(0);
  });
});
