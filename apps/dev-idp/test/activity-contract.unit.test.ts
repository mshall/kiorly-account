import { describe, expect, it } from 'vitest';
import {
  classifyActivityCoverage,
  isMeaningfulUsageEventKind,
  isSyntheticOrgRef,
  normalizeActivityEventKind,
} from '../src/activity/contract.js';

describe('R11-04 activity contract', () => {
  it('classifies NEVER_OBSERVED / NEVER_USED / UNKNOWN without inventing timestamps', () => {
    expect(
      classifyActivityCoverage({
        sourceAvailable: false,
        lastSuccessfulAuthAt: null,
        lastInteractiveSessionAt: null,
        lastMeaningfulUsageAt: null,
      }),
    ).toBe('UNKNOWN');
    expect(
      classifyActivityCoverage({
        sourceAvailable: true,
        lastSuccessfulAuthAt: null,
        lastInteractiveSessionAt: null,
        lastMeaningfulUsageAt: null,
      }),
    ).toBe('NEVER_OBSERVED');
    expect(
      classifyActivityCoverage({
        sourceAvailable: true,
        lastSuccessfulAuthAt: '2027-01-01T00:00:00Z',
        lastInteractiveSessionAt: null,
        lastMeaningfulUsageAt: null,
      }),
    ).toBe('NEVER_USED');
  });

  it('excludes refresh / health / poll / M2M / passive sync from meaningful usage', () => {
    expect(isMeaningfulUsageEventKind('APPLICATION_ACTIVITY')).toBe(true);
    expect(isMeaningfulUsageEventKind('TOKEN_REFRESH')).toBe(false);
    expect(isMeaningfulUsageEventKind('HEALTH_CHECK')).toBe(false);
    expect(isMeaningfulUsageEventKind('M2M')).toBe(false);
    expect(isMeaningfulUsageEventKind('PASSIVE_SYNC')).toBe(false);
    expect(isMeaningfulUsageEventKind('BACKGROUND_JOB')).toBe(false);
    expect(normalizeActivityEventKind('refresh-token')).toBe('REFRESH_TOKEN');
  });

  it('recognises synthetic org refs only', () => {
    expect(isSyntheticOrgRef('synth-org-a')).toBe(true);
    expect(isSyntheticOrgRef('synthetic:clinic-1')).toBe(true);
    expect(isSyntheticOrgRef('fixture-demo')).toBe(true);
    expect(isSyntheticOrgRef('org_live_customer')).toBe(false);
  });
});
