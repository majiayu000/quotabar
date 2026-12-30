import { describe, expect, it, vi } from 'vitest';
import type { CodexWeeklyQuota } from '../src/types/models';
import {
  getLocalCapacityUnavailableMessage, getWeeklyTokenCapacity, communityIsStale,
  remainingWorkload, weeklyPaceForecast, checkWeeklyQuotaWindow,
} from '../src/services/codex_weekly_display';

describe('local capacity unavailable copy', () => {
  it('explains a missing snapshot and the next step', () => {
    expect(getLocalCapacityUnavailableMessage(null, null, null)).toBe(
      'No local weekly snapshot yet. Use Codex on this device, then tap Refresh.',
    );
  });

  it('explains a missing Astra conversion when a snapshot exists', () => {
    expect(getLocalCapacityUnavailableMessage({
      observedAt: '2026-09-17T00:00:00Z',
      windowStartedAt: '2026-09-10T00:00:00Z',
      resetsAt: '2026-09-17T00:00:00Z',
      usedPct: 40,
      observedCostUsd: 80,
      estimatedWeeklyValueUsd: 200,
      observedTokens: 360_000_000,
      estimatedWeeklyTokens: 900_000_000,
      astraEquivalentWeeklyTokens: null,
      modelEstimates: [],
    }, { ok: true }, null)).toContain('Local usage is not enough to convert into Astra tokens yet.');
  });

  it('keeps structured pricing failures and a retry path', () => {
    const copy = getLocalCapacityUnavailableMessage(null, null, {
      diagnostic: 'cannot price Codex models',
      unpricedModels: 'gpt-reserve',
    });
    expect(copy).toContain('Weekly value unavailable because prices are missing for gpt-reserve.');
    expect(copy).toContain('tap Refresh.');
  });
});

describe('Codex 6.3 capacity and remaining work', () => {
  const now = Date.parse('2026-12-12T12:00:00Z');
  const estimate = {
    observedAt: new Date(now).toISOString(), resetsAt: '2026-12-16T12:00:00Z',
    windowStartedAt: '2026-12-09T12:00:00Z', usedPct: 25,
    observedCostUsd: 120, estimatedWeeklyValueUsd: 480,
    observedTokens: 250_000, estimatedWeeklyTokens: 1_000_000,
    astraEquivalentWeeklyTokens: 600_000, solEquivalentWeeklyTokens: 2_400_000,
    modelEstimates: [{ model: 'gpt-6.3-astra', estimatedWeeklyTokens: 900_000,
      sampleTokens: 90_000, sampleUsedPct: 10 }],
  };

  it('keeps measured consumption separate from the two price equivalents', () => {
    expect(getWeeklyTokenCapacity(estimate).rows.map(row => row.tokens)).toEqual([900_000, 2_400_000]);
    expect(remainingWorkload(estimate, now)).toBe(750_000);
    const old = { ...estimate.modelEstimates[0], model: 'gpt-6-astra' };
    const small = { ...estimate.modelEstimates[0], sampleUsedPct: 1 };
    const mixed = { ...estimate, modelEstimates: [old, small], solEquivalentWeeklyTokens: null };
    expect(getWeeklyTokenCapacity(mixed).rows.map(row => row.tokens)).toEqual([600_000, null]);
  });

  it('does not extrapolate noisy or expired windows or count a promotion twice', () => {
    expect(remainingWorkload({ ...estimate, usedPct: 1 }, now)).toBeNull();
    expect(remainingWorkload({ ...estimate, usedPct: 100 }, now)).toBe(0);
    expect(remainingWorkload(estimate, Date.parse(estimate.resetsAt))).toBeNull();
    expect(communityIsStale('2026-12-11', now)).toBe(false);
    expect(communityIsStale('2026-10-11', now)).toBe(true);
    expect(communityIsStale('invalid', now)).toBe(true);
  });

  it('falls back to the current week’s observed pace only before reset', () => {
    const quota = { ...estimate, remainingPct: 75, windowMinutes: 10080,
      status: 'on_track' as const, projectedPctAtReset: 60 };
    expect(weeklyPaceForecast(quota, now)?.kind).toBe('after_reset');
    const fast = { ...quota, estimatedDepletionAt: '2026-12-14T12:00:00Z', projectedPctAtReset: 120 };
    expect(weeklyPaceForecast(fast, now)?.kind).toBe('before_reset');
    expect(weeklyPaceForecast(fast, Date.parse(fast.resetsAt))).toBeUndefined();
  });
});

it('stops local pace at the official reset despite tolerated clock skew', () => {
  const now = Date.parse('2026-12-28T12:00:00Z');
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
  try {
    const quota = {
      observedAt: '2026-12-28T11:55:00Z',
      resetsAt: '2026-12-28T12:02:00Z',
      estimatedDepletionAt: '2026-12-28T12:01:00Z',
      windowMinutes: 10080, usedPct: 40, remainingPct: 60,
      projectedPctAtReset: 110, status: 'likely_exhausted' as const,
    };
    const forecast = (officialOffsetSec: number) => {
      const check = checkWeeklyQuotaWindow(quota, {
        usedPercent: 40, windowMinutes: 10080,
        resetsAt: now / 1000 + officialOffsetSec,
      });
      return weeklyPaceForecast(check.ok ? quota : null, now);
    };
    expect(forecast(-60)).toBeUndefined();
    expect(forecast(0)).toBeUndefined();
    expect(forecast(180)?.kind).toBe('before_reset');
  } finally {
    clock.mockRestore();
  }
});

it('compares local pace with the official reset inside the allowed skew', () => {
  const now = Date.parse('2026-12-28T12:00:00Z');
  const minute = 60_000;
  const reset = (minutes: number) => now + minutes * minute;
  const quota: CodexWeeklyQuota = {
    observedAt: new Date(now).toISOString(), resetsAt: new Date(reset(4)).toISOString(),
    estimatedDepletionAt: new Date(reset(3)).toISOString(), windowMinutes: 10080,
    usedPct: 95, remainingPct: 5, projectedPctAtReset: 110, status: 'likely_exhausted' as const,
  };
  const predict = (official: number, snapshot = quota) =>
    weeklyPaceForecast(snapshot, now, reset(official) / 1000);
  for (const official of [2, 3]) {
    expect(predict(official)).toEqual({ kind: 'after_reset', resetAtMs: reset(official) });
  }
  expect(predict(5)).toEqual({ kind: 'before_reset', exhaustAtMs: reset(3), resetAtMs: reset(5) });
  const slower = { ...quota, estimatedDepletionAt: undefined, projectedPctAtReset: 98, status: 'on_track' as const };
  expect(predict(2, slower)).toEqual({ kind: 'after_reset', resetAtMs: reset(2) });
  expect(predict(5, slower)).toBeUndefined();
});
