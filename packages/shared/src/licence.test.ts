import { describe, expect, it } from 'vitest';
import { canPublish, policyFromEnv } from './licence.js';

const cleared = { license: 'CC BY 4.0', permissionStatus: 'cleared' as const, commercialOk: true };

describe('canPublish', () => {
  it('allows cleared, licensed sources', () => {
    expect(canPublish(cleared, { allowNonCommercial: false })).toEqual({ ok: true });
  });
  it('blocks missing source, pending permission and missing licence', () => {
    expect(canPublish(null, { allowNonCommercial: true }).ok).toBe(false);
    expect(
      canPublish({ ...cleared, permissionStatus: 'pending' }, { allowNonCommercial: true }).ok,
    ).toBe(false);
    expect(canPublish({ ...cleared, license: ' ' }, { allowNonCommercial: true }).ok).toBe(false);
  });
  it('gates non-commercial licences on ALLOW_NONCOMMERCIAL_SOURCES', () => {
    const nc = { ...cleared, license: 'CC BY-NC-SA 4.0', commercialOk: false };
    expect(canPublish(nc, policyFromEnv({ ALLOW_NONCOMMERCIAL_SOURCES: 'false' })).ok).toBe(false);
    expect(canPublish(nc, policyFromEnv({ ALLOW_NONCOMMERCIAL_SOURCES: 'true' })).ok).toBe(true);
    expect(policyFromEnv({}).allowNonCommercial).toBe(false);
  });
});
