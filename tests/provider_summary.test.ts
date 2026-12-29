import { describe, expect, test } from 'vitest';
import {
  buildProviderSummaries,
  getProviderStatusText,
  summaryUsageLabel,
  buildClaudeQuotaWindows,
  buildCodexQuotaWindows,
  codexWindowLabel,
  buildCursorQuotaWindows,
  buildGrokQuotaWindows,
  getCursorAlertUsedPercent,
  getCodexTrayUsedPercent,
  getCursorTrayUsedPercent,
  quotaResetRowKey,
  sortMostConstrained,
  sortUpcomingResets,
} from '../src/services/provider_summary';
import { forecastQuotaWindows, getQuotaForecast, quotaWindowKey, recordQuotaRead, type QuotaHistory } from '../src/services/quota_forecast';
import type { QuotaData } from '../src/types/models';

describe('provider summary helpers', () => {
  test('retains distinct forecast readings for unequal Codex window lengths', () => {
    const windows = buildCodexQuotaWindows({
      connected: true,
      primary: { windowMinutes: 90, usedPercent: 25, resetsAt: 7200 },
      secondary: { windowMinutes: 120, usedPercent: 75, resetsAt: 7200 },
    });
    const history = recordQuotaRead({}, windows, 1_000);
    expect(windows.map((window) => [window.label, history[quotaWindowKey(window)][0].usedPercent]))
      .toEqual([['90m', 25], ['2h', 75]]);
    expect([300, 1440, 9360, 10080].map(codexWindowLabel)).toEqual(['5h', '1d', '156h', 'Weekly']);
  });

  test.each([300, undefined])('isolates both slot forecasts when durations match (%s)', (minutes) => {
    let history: QuotaHistory = {};
    const read = (step: number) => buildCodexQuotaWindows({
      connected: true,
      primary: { windowMinutes: minutes, usedPercent: 50 + 5 * step, resetsAt: 3600 },
      secondary: { windowMinutes: minutes, usedPercent: 10 + step, resetsAt: 3600 },
    });
    for (let step = 0; step < 4; step++) history = recordQuotaRead(history, read(step), step * 300_000);
    const [primary, secondary] = read(3);
    expect(primary.label).toBe(secondary.label);
    expect(history[quotaWindowKey(primary)].map((s) => s.usedPercent)).toEqual([50, 55, 60, 65]);
    expect(history[quotaWindowKey(secondary)].map((s) => s.usedPercent)).toEqual([10, 11, 12, 13]);
    const forecasts = forecastQuotaWindows(history, 900_000);
    expect(getQuotaForecast(forecasts, primary)?.kind).toBe('before_reset');
    expect(getQuotaForecast(forecasts, secondary)?.kind).toBe('after_reset');
  });

  test('retains a secondary-only reading when the primary slot returns', () => {
    const secondary = { windowMinutes: 300, usedPercent: 20, resetsAt: 3600 };
    const first = buildCodexQuotaWindows({ connected: true, secondary });
    const both = buildCodexQuotaWindows({ connected: true, primary: { ...secondary, usedPercent: 80 }, secondary });
    const history = recordQuotaRead(recordQuotaRead({}, first, 1000), both, 2000);
    expect(history[quotaWindowKey(both[0])].map((s) => s.at)).toEqual([2000]);
    expect(history[quotaWindowKey(both[1])].map((s) => s.at)).toEqual([1000, 2000]);
  });

  test('starts a separate primary history when its duration changes', () => {
    const first = buildCodexQuotaWindows({ connected: true, primary: { usedPercent: 20, resetsAt: 3600 } });
    const next = buildCodexQuotaWindows({ connected: true, primary: { windowMinutes: 300, usedPercent: 30, resetsAt: 3600 } });
    const history = recordQuotaRead(recordQuotaRead({}, first, 1000), next, 2000);
    expect(history[quotaWindowKey(first[0])].map((s) => s.usedPercent)).toEqual([20]);
    expect(history[quotaWindowKey(next[0])].map((s) => s.usedPercent)).toEqual([30]);
  });

  test('does not reuse an ambiguous label-only forecast for either Codex slot', () => {
    const window = { windowMinutes: 300, usedPercent: 30, resetsAt: 3600 };
    const both = buildCodexQuotaWindows({ connected: true, primary: window, secondary: window });
    const legacy = { 'codex:5h': { kind: 'after_reset' as const, resetAtMs: 3_600_000 } };
    for (const slot of both) expect(getQuotaForecast(legacy, slot)).toBeUndefined();
    expect(getQuotaForecast(legacy, { provider: 'codex', label: '5h' })).toBe(legacy['codex:5h']);
  });

  test('keeps same-label legacy timeline resets distinct', () => {
    const first = { provider: 'codex' as const, label: '5h', resetAtMs: 3_600_000 };
    const second = { ...first, resetAtMs: 7_200_000 };
    expect(new Set([quotaResetRowKey(first), quotaResetRowKey(second)]).size).toBe(2);
  });

  test('keeps a qualified timeline slot stable across reset-time updates', () => {
    const window = { windowMinutes: 300, usedPercent: 10, resetsAt: 3600 };
    const [primary, secondary] = buildCodexQuotaWindows({ connected: true, primary: window, secondary: window });
    expect(new Set([quotaResetRowKey(primary), quotaResetRowKey(secondary)]).size).toBe(2);
    expect(quotaResetRowKey({ ...primary, resetAtMs: 3_601_000 })).toBe(quotaResetRowKey(primary));
  });

  test('keeps no-data usage distinct from zero usage', () => {
    const summaries = buildProviderSummaries(
      { claude: true, codex: true, cursor: false, grok: true, antigravity: false },
      { claude: false, codex: false, cursor: false, grok: false, antigravity: true },
      { claude: null, codex: 0, cursor: null, grok: 12, antigravity: null },
    );

    expect(summaries.find((summary) => summary.id === 'claude')?.statusText).toBe('Ready');
    expect(summaries.find((summary) => summary.id === 'codex')?.statusText).toBe('100% remaining');
    expect(summaries.find((summary) => summary.id === 'cursor')?.statusText).toBe('Offline');
    expect(summaries.find((summary) => summary.id === 'grok')?.statusText).toBe('88% remaining');
  });

  test('leaves hidden Antigravity out of summaries while keeping the preview status helper', () => {
    const summaries = buildProviderSummaries(
      { claude: false, codex: false, cursor: false, grok: false, antigravity: false },
      { claude: false, codex: false, cursor: false, grok: false, antigravity: false },
      { claude: null, codex: null, cursor: null, grok: null, antigravity: null },
    );

    expect(summaries.map((summary) => summary.id)).toEqual(['claude', 'codex', 'cursor', 'grok']);
    expect(summaries.find((summary) => summary.id === 'cursor')?.statusText).toBe('Offline');
    expect(getProviderStatusText(false, false, null, { status: 'preview' })).toBe('Preview');
    expect(getProviderStatusText(false, false, null, { status: 'placeholder' })).toBe('Preview');
    expect(getProviderStatusText(false, false, null)).toBe('Offline');
  });

  test('builds and sorts only real quota windows', () => {
    const quota: QuotaData = {
      connected: true,
      session: { used: 1, limit: 10, percentage: 10 },
      weeklyFable5: { used: 9, limit: 10, percentage: 90 },
    };

    const windows = sortMostConstrained(buildClaudeQuotaWindows(quota));

    expect(windows.map((window) => window.label)).toEqual(['Fable 7-day', '5-hour usage']);
    expect(buildClaudeQuotaWindows({ connected: true })).toEqual([]);
  });

  test('sorts upcoming resets by reset time and drops unsupported rows', () => {
    const now = new Date('2026-07-04T00:00:00Z').getTime();
    const windows = buildCursorQuotaWindows({
      connected: true,
      percentage: 45,
      resetAt: '2026-07-05T00:00:00Z',
    });

    const sorted = sortUpcomingResets([
      ...windows,
      { provider: 'claude', providerLabel: 'Claude', label: 'Expired', usedPercent: 99, resetAtMs: now - 1 },
      { provider: 'codex', providerLabel: 'Codex', label: 'No reset', usedPercent: 12 },
    ], now);

    expect(sorted).toHaveLength(1);
    expect(sorted[0].provider).toBe('cursor');
  });

  test('maps Cursor dashboard bars to Cursor Models and Other Models', () => {
    const windows = buildCursorQuotaWindows({
      connected: true,
      percentage: 91.082,
      autoPercent: 2.888,
      apiPercent: 91.082,
      resetAt: '2026-09-16T15:37:22.000Z',
    });

    expect(windows.map((window) => [window.label, Math.round(window.usedPercent)])).toEqual([
      ['Cursor Models', 3],
      ['Other Models', 91],
    ]);
  });

  test('drives the Codex tray from the most constrained window, not always weekly', () => {
    expect(getCodexTrayUsedPercent({
      connected: true,
      primary: { usedPercent: 97, windowMinutes: 300 },
      secondary: { usedPercent: 30, windowMinutes: 10080 },
    })).toBe(97);
    expect(getCodexTrayUsedPercent({
      connected: true,
      primary: { usedPercent: 12, windowMinutes: 300 },
      secondary: { usedPercent: 64, windowMinutes: 10080 },
    })).toBe(64);
    expect(getCodexTrayUsedPercent({ connected: true, primary: { usedPercent: 41, windowMinutes: 300 } })).toBe(41);
    expect(getCodexTrayUsedPercent({ connected: true })).toBeNull();
    expect(getCodexTrayUsedPercent(null)).toBeNull();
  });

  test('drives the Cursor tray from Cursor Models, not Other Models', () => {
    expect(getCursorTrayUsedPercent({
      connected: true,
      percentage: 100,
      autoPercent: 17,
      apiPercent: 100,
    })).toBe(17);
  });

  test('falls back to overall Cursor percentage when Cursor Models is missing', () => {
    expect(getCursorTrayUsedPercent({
      connected: true,
      percentage: 46.2,
    })).toBe(46.2);
    expect(getCursorTrayUsedPercent(null)).toBeNull();
  });

  test('drives Cursor alerts from the most-constrained window, not Cursor Models', () => {
    expect(getCursorAlertUsedPercent({
      connected: true,
      percentage: 91.082,
      autoPercent: 2.888,
      apiPercent: 91.082,
    })).toBe(91.082);
    expect(getCursorAlertUsedPercent({
      connected: true,
      autoPercent: 17,
      apiPercent: 10,
    })).toBe(17);
    expect(getCursorAlertUsedPercent({
      connected: true,
      percentage: 46.2,
    })).toBe(46.2);
    expect(getCursorAlertUsedPercent(null)).toBeNull();
    expect(getCursorAlertUsedPercent({ connected: false, autoPercent: 3, apiPercent: 90 })).toBeNull();
    expect(getCursorAlertUsedPercent(buildCursorQuotaWindows({
      connected: true,
      autoPercent: 2.888,
      apiPercent: 91.082,
    }))).toBe(91.082);
  });

  test('uses a neutral label for summary fallback usage', () => {
    const windows = buildCursorQuotaWindows({
      connected: true,
      percentage: 25,
    });

    expect(windows[0].label).toBe('Usage');
  });

  test('preserves truthful over-limit Cursor usage in frontend summaries', () => {
    const windows = buildCursorQuotaWindows({
      connected: true,
      percentage: 130,
      resetAt: '2026-07-05T00:00:00Z',
    });
    const summaries = buildProviderSummaries(
      { claude: false, codex: false, cursor: true, grok: false, antigravity: false },
      { claude: false, codex: false, cursor: false, grok: false, antigravity: false },
      { claude: null, codex: null, cursor: 130, grok: null, antigravity: null },
    );

    expect(windows[0].usedPercent).toBe(130);
    expect(summaries.find((summary) => summary.id === 'cursor')?.statusText).toBe('0% remaining');
  });

  test('reports independently measured Grok extra credits without inventing a pool reading', () => {
    const result = {
      connected: true, products: [], resetAt: '2027-01-01T00:00:00Z',
      extra: { onDemandUsedCents: 300, onDemandCapCents: 5000, prepaidBalanceCents: 0 },
    };
    expect(buildGrokQuotaWindows(result)).toEqual([
      { provider: 'grok', providerLabel: 'Grok', label: 'Extra credits', usedPercent: 6 },
    ]);
    expect(buildGrokQuotaWindows({ ...result, extra: { ...result.extra, prepaidBalanceCents: null } })).toEqual([]);
    expect(buildGrokQuotaWindows({ ...result, connected: false })).toEqual([]);
  });

  test('builds grok weekly pool and extra-credit windows', () => {
    const windows = buildGrokQuotaWindows({
      connected: true,
      percentage: 42,
      periodLabel: 'Weekly',
      resetAt: '2026-08-30T15:25:10.879112+00:00',
      products: [{ product: 'build', label: 'Build', usagePercent: 40 }],
      extra: { onDemandUsedCents: 300, onDemandCapCents: 5000, prepaidBalanceCents: 0 },
    });
    expect(windows.map((window) => window.label)).toEqual(['Weekly pool', 'Extra credits']);
    expect(windows[0].usedPercent).toBe(42);
    expect(windows[1].usedPercent).toBe(6);
    expect(buildGrokQuotaWindows({ connected: true, products: [] })).toEqual([]);
    expect(buildGrokQuotaWindows({
      connected: true,
      percentage: 42,
      products: [],
      extra: { onDemandCapCents: 5000, prepaidBalanceCents: 0 },
    }).map((window) => window.label)).toEqual(['Usage pool']);
  });
});

describe('summary window labels', () => {
  test('labels the same window as the tray including fallback cases', () => {
    const windows = buildClaudeQuotaWindows({ connected: true,
      session: { used: 50, limit: 100, percentage: 50 },
      weeklyTotal: { used: 50, limit: 100, percentage: 50 },
    });
    expect(summaryUsageLabel('claude', windows, 50)).toBe('7-day usage');
    expect(summaryUsageLabel('claude', windows.slice(0, 1), 50)).toBe('5-hour usage');
    expect(summaryUsageLabel('cursor', buildCursorQuotaWindows({ connected: true, autoPercent: 20, apiPercent: 95 }), 20)).toBe('Cursor Models');
    expect(summaryUsageLabel('codex', [
      { provider: 'codex', providerLabel: 'Codex', label: '5h', usedPercent: 10 },
      { provider: 'codex', providerLabel: 'Codex', label: 'Weekly', usedPercent: 10 },
    ], 10)).toBe('Weekly');
    expect(summaryUsageLabel('grok', [], null)).toBeUndefined();
  });
});
