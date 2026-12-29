import { createElement, type ReactElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import App from '../src/App';
import AntigravityPanel from '../src/components/AntigravityPanel';
import CodexPanel from '../src/components/CodexPanel';
import CostSummarySection from '../src/components/CostSummarySection';
import CursorPanel from '../src/components/CursorPanel';
import GrokPanel from '../src/components/GrokPanel';
import { backend } from '../src/services/backend';
import type {
  AntigravityData,
  CodexData,
  CodexRateLimits,
  CodexResetCredits,
  CodexWeeklyQuotaData,
  CostDailySeries,
  CostOverview,
  CursorData,
  GrokData,
  QuotaData,
} from '../src/types/models';

vi.mock('../src/hooks/use_popover_window', () => ({
  usePopoverWindow: () => false,
}));

interface Deferred<T> {
  promise: Promise<T>;
  reject(reason: unknown): void;
  resolve(value: T): void;
}

function deferred<T>(): Deferred<T> {
  let reject!: (reason: unknown) => void;
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolve_promise, reject_promise) => {
    resolve = resolve_promise;
    reject = reject_promise;
  });
  return { promise, reject, resolve };
}

async function settle(action: () => void): Promise<void> {
  await act(async () => {
    action();
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function unmount(renderer: ReactTestRenderer): Promise<void> {
  await act(async () => renderer.unmount());
}

function rendered_text(renderer: ReactTestRenderer): string {
  return JSON.stringify(renderer.toJSON());
}

interface PanelCallbacks {
  connection: Mock;
  loading: Mock;
  quota_windows: Mock;
  usage: Mock;
}

function panel_callbacks(): PanelCallbacks {
  return {
    connection: vi.fn(),
    loading: vi.fn(),
    quota_windows: vi.fn(),
    usage: vi.fn(),
  };
}

interface PanelRequests {
  reject(index: number, reason: unknown): void;
  resolve(index: number, marker: number): void;
}

interface PanelDriver {
  expected_failure_marker: boolean | null;
  marker(callbacks: PanelCallbacks): Array<boolean | number | null>;
  name: string;
  render(nonce: number, callbacks: PanelCallbacks): ReactElement;
  requests(): PanelRequests;
}

function cursor_requests(): PanelRequests {
  const active: Deferred<CursorData>[] = [];
  vi.spyOn(backend, 'getCursorInfo').mockImplementation(() => {
    const request = deferred<CursorData>();
    active.push(request);
    return request.promise;
  });
  return {
    reject: (index, reason) => active[index].reject(reason),
    resolve: (index, marker) => active[index].resolve({ connected: true, percentage: marker }),
  };
}

interface CodexBundle {
  credits: Deferred<CodexResetCredits>;
  info: Deferred<CodexData>;
  limits: Deferred<CodexRateLimits>;
}

function codex_requests(): PanelRequests & { reject_member(index: number, member: keyof CodexBundle, reason: unknown): void } {
  const bundles: CodexBundle[] = [];
  const get_bundle = (index: number) => {
    while (bundles.length <= index) {
      bundles.push({
        credits: deferred<CodexResetCredits>(),
        info: deferred<CodexData>(),
        limits: deferred<CodexRateLimits>(),
      });
    }
    return bundles[index];
  };
  let info_index = 0;
  let limits_index = 0;
  let credits_index = 0;
  vi.spyOn(backend, 'getCodexInfo').mockImplementation(() => get_bundle(info_index++).info.promise);
  vi.spyOn(backend, 'getCodexRateLimits').mockImplementation(() => get_bundle(limits_index++).limits.promise);
  vi.spyOn(backend, 'getCodexResetCredits').mockImplementation(() => get_bundle(credits_index++).credits.promise);
  vi.spyOn(backend, 'getCodexWeeklyQuota').mockResolvedValue({});
  return {
    reject: (index, reason) => get_bundle(index).info.reject(reason),
    reject_member: (index, member, reason) => get_bundle(index)[member].reject(reason),
    resolve: (index, marker) => {
      const bundle = get_bundle(index);
      bundle.info.resolve({ connected: true });
      bundle.limits.resolve({ connected: true, secondary: { usedPercent: marker } });
      bundle.credits.resolve({ connected: true, availableCount: 0, credits: [] });
    },
  };
}

function grok_requests(): PanelRequests {
  const active: Deferred<GrokData>[] = [];
  vi.spyOn(backend, 'getGrokInfo').mockImplementation(() => {
    const request = deferred<GrokData>();
    active.push(request);
    return request.promise;
  });
  return {
    reject: (index, reason) => active[index].reject(reason),
    resolve: (index, marker) => active[index].resolve({
      connected: true,
      percentage: marker,
      products: [],
    }),
  };
}

function antigravity_requests(): PanelRequests {
  const active: Array<Deferred<AntigravityData>> = [];
  vi.spyOn(backend, 'getAntigravityInfo').mockImplementation(() => {
    const request = deferred<AntigravityData>();
    active.push(request);
    return request.promise;
  });
  return {
    reject: (index, reason) => active[index].reject(reason),
    resolve: (index, marker) => active[index].resolve({ connected: marker === 20, status: `status-${marker}` }),
  };
}

const panel_drivers: PanelDriver[] = [
  {
    name: 'Codex',
    expected_failure_marker: null,
    requests: codex_requests,
    marker: (callbacks) => callbacks.usage.mock.calls.map(([value]) => value),
    render: (nonce, callbacks) => createElement(CodexPanel, {
      autoRefreshIntervalMs: 0,
      manualRefreshNonce: nonce,
      onConnectionChange: callbacks.connection,
      onLoadingChange: callbacks.loading,
      onQuotaWindowsChange: callbacks.quota_windows,
      onUsageChange: callbacks.usage,
      showCostSummary: false,
    }),
  },
  {
    name: 'Cursor',
    expected_failure_marker: null,
    requests: cursor_requests,
    marker: (callbacks) => callbacks.usage.mock.calls.map(([value]) => value),
    render: (nonce, callbacks) => createElement(CursorPanel, {
      autoRefreshIntervalMs: 0,
      manualRefreshNonce: nonce,
      onConnectionChange: callbacks.connection,
      onLoadingChange: callbacks.loading,
      onQuotaWindowsChange: callbacks.quota_windows,
      onUsageChange: callbacks.usage,
      showCostSummary: false,
    }),
  },
  {
    name: 'Grok',
    expected_failure_marker: null,
    requests: grok_requests,
    marker: (callbacks) => callbacks.usage.mock.calls.map(([value]) => value),
    render: (nonce, callbacks) => createElement(GrokPanel, {
      autoRefreshIntervalMs: 0,
      manualRefreshNonce: nonce,
      onConnectionChange: callbacks.connection,
      onLoadingChange: callbacks.loading,
      onQuotaWindowsChange: callbacks.quota_windows,
      onUsageChange: callbacks.usage,
    }),
  },
  {
    name: 'Antigravity',
    expected_failure_marker: false,
    requests: antigravity_requests,
    marker: (callbacks) => callbacks.connection.mock.calls.map(([value]) => value),
    render: (nonce, callbacks) => createElement(AntigravityPanel, {
      autoRefreshIntervalMs: 0,
      manualRefreshNonce: nonce,
      onConnectionChange: callbacks.connection,
      onLoadingChange: callbacks.loading,
    }),
  },
];

async function start_panel_race(driver: PanelDriver) {
  const requests = driver.requests();
  const callbacks = panel_callbacks();
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(driver.render(0, callbacks));
  });
  await act(async () => {
    renderer.update(driver.render(1, callbacks));
  });
  return { callbacks, renderer, requests };
}

describe.each(panel_drivers)('$name latest request wins', (driver) => {
  it('keeps new success after old success', async () => {
    const race = await start_panel_race(driver);
    await settle(() => race.requests.resolve(1, 20));
    await settle(() => race.requests.resolve(0, 90));
    expect(driver.marker(race.callbacks)).toEqual([driver.name === 'Antigravity' ? true : 20]);
    expect(race.callbacks.loading.mock.calls.at(-1)?.[0]).toBe(false);
    await unmount(race.renderer);
  });

  it('keeps new success after old failure', async () => {
    const race = await start_panel_race(driver);
    await settle(() => race.requests.resolve(1, 20));
    await settle(() => race.requests.reject(0, new Error('old failure')));
    expect(driver.marker(race.callbacks)).toEqual([driver.name === 'Antigravity' ? true : 20]);
    expect(rendered_text(race.renderer)).not.toContain('old failure');
    await unmount(race.renderer);
  });

  it('keeps new failure after old success', async () => {
    const race = await start_panel_race(driver);
    await settle(() => race.requests.reject(1, new Error('new failure')));
    await settle(() => race.requests.resolve(0, 90));
    expect(driver.marker(race.callbacks)).toEqual([driver.expected_failure_marker]);
    expect(rendered_text(race.renderer)).toContain('new failure');
    await unmount(race.renderer);
  });

  it('does not let stale finally finish current loading', async () => {
    const race = await start_panel_race(driver);
    await settle(() => race.requests.resolve(0, 90));
    expect(race.callbacks.loading.mock.calls.at(-1)?.[0]).toBe(true);
    expect(driver.marker(race.callbacks)).toEqual([]);
    await settle(() => race.requests.resolve(1, 20));
    expect(race.callbacks.loading.mock.calls.at(-1)?.[0]).toBe(false);
    await unmount(race.renderer);
  });

  it('suppresses completion after unmount', async () => {
    const requests = driver.requests();
    const callbacks = panel_callbacks();
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(driver.render(0, callbacks));
    });
    await unmount(renderer);
    await settle(() => requests.resolve(0, 90));
    expect(driver.marker(callbacks)).toEqual([]);
  });
});

describe('Codex atomic bundle failures', () => {
  for (const member of ['info', 'limits', 'credits'] as const) {
    it(`surfaces current ${member} rejection`, async () => {
      const requests = codex_requests();
      const callbacks = panel_callbacks();
      let renderer!: ReactTestRenderer;
      await act(async () => {
        renderer = create(panel_drivers[0].render(0, callbacks));
      });
      await settle(() => requests.reject_member(0, member, new Error(`current ${member} failure`)));
      expect(callbacks.usage).toHaveBeenCalledWith(null);
      expect(callbacks.connection).toHaveBeenCalledWith(false);
      expect(callbacks.quota_windows).toHaveBeenCalledWith([]);
      expect(rendered_text(renderer)).toContain(`current ${member} failure`);
      await unmount(renderer);
    });

    it(`suppresses stale ${member} rejection`, async () => {
      const race = await start_panel_race(panel_drivers[0]);
      const requests = race.requests as ReturnType<typeof codex_requests>;
      await settle(() => requests.resolve(1, 20));
      await settle(() => requests.reject_member(0, member, new Error(`old ${member} failure`)));
      expect(race.callbacks.usage.mock.calls.map(([value]) => value)).toEqual([20]);
      expect(rendered_text(race.renderer)).not.toContain(`old ${member} failure`);
      await unmount(race.renderer);
    });
  }
});

describe('Codex weekly pace', () => {
  const weeklyReset = 1_787_961_600;
  const now = (weeklyReset - 86_400) * 1000;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
  });

  async function render_codex(
    weekly: CodexWeeklyQuotaData | Error,
    secondary: CodexRateLimits['secondary'] | null = {
      usedPercent: 40,
      windowMinutes: 10_080,
      resetsAt: weeklyReset,
    },
    primary?: CodexRateLimits['primary'],
  ): Promise<ReactTestRenderer> {
    vi.spyOn(backend, 'getCodexInfo').mockResolvedValue({ connected: true });
    vi.spyOn(backend, 'getCodexRateLimits').mockResolvedValue({
      connected: true,
      primary,
      secondary: secondary ?? undefined,
    });
    vi.spyOn(backend, 'getCodexResetCredits').mockResolvedValue({
      connected: true,
      availableCount: 0,
      credits: [],
    });
    const weeklyRequest = vi.spyOn(backend, 'getCodexWeeklyQuota');
    if (weekly instanceof Error) weeklyRequest.mockRejectedValue(weekly);
    else weeklyRequest.mockResolvedValue(weekly);
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(CodexPanel, {
        autoRefreshIntervalMs: 0,
        showCostSummary: false,
      }));
      await Promise.resolve();
      await Promise.resolve();
    });
    return renderer;
  }

  it('renders the ccstats projection in the weekly quota card', async () => {
    const renderer = await render_codex({
      quota: {
        observedAt: new Date().toISOString(),
        resetsAt: '2026-08-29T00:00:00Z',
        estimatedDepletionAt: '2026-08-27T12:00:00Z',
        windowMinutes: 10_080,
        usedPct: 40,
        remainingPct: 60,
        projectedPctAtReset: 112.4,
        status: 'likely_exhausted',
      },
      valueEstimate: {
        observedAt: new Date().toISOString(),
        windowStartedAt: '2026-08-22T00:00:00Z',
        resetsAt: '2026-08-29T00:00:00Z',
        usedPct: 40,
        observedCostUsd: 80,
        estimatedWeeklyValueUsd: 200,
        observedTokens: 1_600_000,
        estimatedWeeklyTokens: 4_000_000,
        astraEquivalentWeeklyTokens: 4_000_000,
        modelEstimates: [{ model: 'gpt-6-astra', estimatedWeeklyTokens: 4_000_000, sampleTokens: 400_000, sampleUsedPct: 10 }],
      },
    });

    expect(rendered_text(renderer)).not.toContain('Local pace:');
    expect(rendered_text(renderer)).not.toContain('Likely to exhaust');
    expect(rendered_text(renderer)).not.toContain('% at reset');
    expect(rendered_text(renderer)).toContain('API-equivalent week');
    expect(rendered_text(renderer)).toContain('$200.00');
    expect(rendered_text(renderer)).toContain('4M tokens / week');
    expect(rendered_text(renderer)).toContain('Astra');
    expect(rendered_text(renderer)).toContain('GPT-6.2 Sol');
    expect(rendered_text(renderer)).toContain('Local estimate');
    expect(rendered_text(renderer)).toContain('Based on 60% remaining');
    expect(renderer.root.findByType('details').findByType('summary').children.join('')).toContain('≈$200.00');
    expect(rendered_text(renderer)).toContain('Standard API prices · Not a bill');
    expect(renderer.root.findAllByProps({ className: 'weekly-model-estimate' })[0].findByType('strong').children.join('')).toBe('≈4M tokens / week');
    expect(rendered_text(renderer)).toContain('1.6M observed tokens');
    expect(rendered_text(renderer)).toContain('$80.00 local');
    expect(rendered_text(renderer)).toContain('Not an official allowance');
    expect(renderer.root.findByProps({
      'aria-label': '60% remaining',
    })).toBeDefined();
    expect(rendered_text(renderer)).not.toContain('Estimated depletion');
    const weekly_value_card = renderer.root.findByProps({
      className: 'quota-card weekly-value-card',
    });
    expect(weekly_value_card.parent?.props.className).toBe('quota-group');
    expect(weekly_value_card.parent?.children).toHaveLength(1);
    await unmount(renderer);
  });

  it('shows the weekly value estimate when local pace diverges from official weekly usage', async () => {
    const renderer = await render_codex({
      quota: {
        observedAt: new Date().toISOString(),
        resetsAt: '2026-08-29T00:00:00Z',
        windowMinutes: 10_080,
        usedPct: 0,
        remainingPct: 100,
        projectedPctAtReset: 0,
        status: 'on_track',
      },
      valueEstimate: {
        observedAt: new Date().toISOString(),
        windowStartedAt: '2026-08-22T00:00:00Z',
        resetsAt: '2026-08-29T00:00:00Z',
        usedPct: 25,
        observedCostUsd: 50,
        estimatedWeeklyValueUsd: 200,
        observedTokens: 1_000_000,
        estimatedWeeklyTokens: 4_000_000,
        astraEquivalentWeeklyTokens: 4_000_000,
        modelEstimates: [{ model: 'gpt-6-astra', estimatedWeeklyTokens: 4_000_000, sampleTokens: 400_000, sampleUsedPct: 10 }],
      },
    }, null, {
      usedPercent: 25,
      windowMinutes: 10_080,
      resetsAt: weeklyReset,
    });

    expect(rendered_text(renderer)).toContain('API-equivalent week');
    expect(rendered_text(renderer)).toContain('$200.00');
    expect(rendered_text(renderer)).not.toContain('Local pace:');
    await unmount(renderer);
  });

  it('uses the model sample for capacity and keeps mixed API value in details', async () => {
    const renderer = await render_codex({
      valueEstimate: {
        observedAt: new Date().toISOString(),
        windowStartedAt: '2026-08-22T00:00:00Z',
        resetsAt: '2026-08-29T00:00:00Z',
        usedPct: 5,
        observedCostUsd: 123.456,
        estimatedWeeklyValueUsd: 2469.12,
        observedTokens: 1_000_000,
        estimatedWeeklyTokens: 20_000_000,
        astraEquivalentWeeklyTokens: 12_000_000,
        solEquivalentWeeklyTokens: 48_000_000,
        modelEstimates: [{ model: 'gpt-6.3-astra', estimatedWeeklyTokens: 16_000_000, sampleTokens: 800_000, sampleUsedPct: 5 }],
      },
    }, null, { usedPercent: 5, windowMinutes: 10_080, resetsAt: weeklyReset });
    expect(renderer.root.findByType('details').findByType('summary').children.join('')).toContain('≈$2,469.12');
    expect(renderer.root.findAllByProps({ className: 'weekly-model-estimate' })[0].findByType('strong').children.join('')).toBe('≈16M tokens / week');
    expect(renderer.root.findAllByProps({ className: 'weekly-model-estimate' })[1].findByType('strong').children.join('')).toBe('≈48M tokens / week');
    expect(rendered_text(renderer)).not.toContain('≈20M');
    expect(rendered_text(renderer)).toContain('$123.46 local');
    expect(rendered_text(renderer)).toContain('1M observed tokens');
    await unmount(renderer);
  });

  it.each([
    ['invalid totals', { estimatedWeeklyValueUsd: 0 }],
    ['usage mismatch', { usedPct: 55 }],
    ['one percentage point mismatch', { usedPct: 39 }],
    ['reset mismatch', { resetsAt: '2026-09-05T00:00:00Z' }],
    ['one second reset mismatch', { resetsAt: '2026-08-29T00:00:01Z' }],
    ['future observation', { observedAt: new Date(now + 11 * 60 * 1000).toISOString() }],
  ])('uses community capacity instead of a weekly value estimate with %s', async (_case, override) => {
    const renderer = await render_codex({
      quota: {
        observedAt: new Date().toISOString(),
        resetsAt: '2026-08-29T00:00:00Z',
        windowMinutes: 10_080,
        usedPct: 40,
        remainingPct: 60,
        projectedPctAtReset: 90,
        status: 'on_track',
      },
      valueEstimate: {
        observedAt: new Date().toISOString(),
        windowStartedAt: '2026-08-22T00:00:00Z',
        resetsAt: '2026-08-29T00:00:00Z',
        usedPct: 40,
        observedCostUsd: 80,
        estimatedWeeklyValueUsd: 200,
        observedTokens: 1_600_000,
        estimatedWeeklyTokens: 4_000_000,
        astraEquivalentWeeklyTokens: 4_000_000,
        modelEstimates: [{ model: 'gpt-6-astra', estimatedWeeklyTokens: 4_000_000, sampleTokens: 400_000, sampleUsedPct: 10 }],
        ...override,
      },
    });

    expect(rendered_text(renderer)).not.toContain('API-equivalent week');
    expect(rendered_text(renderer)).not.toContain('Last estimate');
    expect(rendered_text(renderer)).not.toContain('Weekly value unavailable');
    expect(rendered_text(renderer)).toContain('Community reference');
    expect(rendered_text(renderer)).toContain('No matching sample');
    expect(rendered_text(renderer)).not.toContain('tokens / week');
    expect(renderer.root.findByProps({ className: 'weekly-value-gauge-center' }).findByType('strong').children.join('')).toBe('60%');
    await unmount(renderer);
  });

  it('keeps a same-window weekly value estimate when only the observation is stale', async () => {
    const renderer = await render_codex({
      quota: {
        observedAt: new Date().toISOString(),
        resetsAt: '2026-08-29T00:00:00Z',
        windowMinutes: 10_080,
        usedPct: 40,
        remainingPct: 60,
        projectedPctAtReset: 90,
        status: 'on_track',
      },
      valueEstimate: {
        observedAt: new Date(Date.now() - 11 * 60 * 1000).toISOString(),
        windowStartedAt: '2026-08-22T00:00:00Z',
        resetsAt: '2026-08-29T00:00:00Z',
        usedPct: 40,
        observedCostUsd: 80,
        estimatedWeeklyValueUsd: 200,
        observedTokens: 1_600_000,
        estimatedWeeklyTokens: 4_000_000,
        astraEquivalentWeeklyTokens: 4_000_000,
        modelEstimates: [{ model: 'gpt-6-astra', estimatedWeeklyTokens: 4_000_000, sampleTokens: 400_000, sampleUsedPct: 10 }],
      },
    });

    expect(rendered_text(renderer)).toContain('API-equivalent week');
    expect(rendered_text(renderer)).toContain('Last estimate');
    expect(rendered_text(renderer)).toContain('$200.00');
    expect(rendered_text(renderer)).not.toContain('Weekly value unavailable');
    expect(rendered_text(renderer)).toContain('Local extras paused');
    await unmount(renderer);
  });

  it('keeps the value estimate error visible without a redundant pace summary', async () => {
    const renderer = await render_codex({
      quota: {
        observedAt: new Date().toISOString(),
        resetsAt: '2026-08-29T00:00:00Z',
        windowMinutes: 10_080,
        usedPct: 40,
        remainingPct: 60,
        projectedPctAtReset: 90,
        status: 'on_track',
      },
      valueEstimateError: { diagnostic: 'no matching local token usage' },
    });

    expect(rendered_text(renderer)).not.toContain('Local pace:');
    expect(rendered_text(renderer)).toContain('Weekly value could not be calculated. See diagnostics for details.');
    expect(rendered_text(renderer)).toContain('no matching local token usage');
    await unmount(renderer);
  });

  it('shows a local pace error without hiding official quota data', async () => {
    const renderer = await render_codex({ error: 'Start a Codex CLI session to refresh rate-limit data.' });

    expect(rendered_text(renderer)).toContain('60%');
    expect(rendered_text(renderer)).toContain('Local pace unavailable');
    expect(rendered_text(renderer)).toContain('Start a Codex CLI session');
    await unmount(renderer);
  });

  it('isolates a weekly IPC rejection from official quota data', async () => {
    const renderer = await render_codex(new Error('weekly IPC failed'));

    expect(rendered_text(renderer)).toContain('60%');
    expect(rendered_text(renderer)).toContain('Local pace unavailable');
    expect(rendered_text(renderer)).toContain('weekly IPC failed');
    await unmount(renderer);
  });

  it('fails closed when official weekly timing metadata is missing', async () => {
    const renderer = await render_codex({
      quota: {
        observedAt: new Date().toISOString(),
        resetsAt: '2026-08-29T00:00:00Z',
        windowMinutes: 10_080,
        usedPct: 40,
        remainingPct: 60,
        projectedPctAtReset: 90,
        status: 'on_track',
      },
    }, { usedPercent: 40 });

    expect(rendered_text(renderer)).toContain('60%');
    expect(rendered_text(renderer)).toContain('official weekly window length is unavailable');
    expect(rendered_text(renderer)).not.toContain('projected');
    await unmount(renderer);
  });

  it('fails closed when the official weekly reset is missing', async () => {
    const renderer = await render_codex({
      quota: {
        observedAt: new Date().toISOString(),
        resetsAt: '2026-08-29T00:00:00Z',
        windowMinutes: 10_080,
        usedPct: 40,
        remainingPct: 60,
        projectedPctAtReset: 90,
        status: 'on_track',
      },
    }, { usedPercent: 40, windowMinutes: 10_080 });

    expect(rendered_text(renderer)).toContain('official weekly reset time is unavailable');
    expect(rendered_text(renderer)).not.toContain('projected');
    await unmount(renderer);
  });

  it('uses the weekly forecast when no recent history exists on a primary-slot weekly window', async () => {
    const resetsAt = Math.floor(Date.now() / 1000) + 5 * 24 * 60 * 60;
    const renderer = await render_codex({
      quota: {
        observedAt: new Date().toISOString(),
        resetsAt: new Date(resetsAt * 1000).toISOString(),
        windowMinutes: 10_080,
        usedPct: 40,
        remainingPct: 60,
        projectedPctAtReset: 75,
        status: 'on_track',
      },
    }, null, {
      usedPercent: 40,
      windowMinutes: 10_080,
      resetsAt,
    });

    expect(rendered_text(renderer)).toContain('Estimate: pace OK, resets first');
    expect(rendered_text(renderer)).not.toContain('Local pace:');
    expect(rendered_text(renderer)).not.toContain('% at reset');
    await unmount(renderer);
  });

  it('rejects a stale local reset without hiding official quota data', async () => {
    const renderer = await render_codex({
      quota: {
        observedAt: new Date().toISOString(),
        resetsAt: '2026-08-30T00:00:00Z',
        windowMinutes: 10_080,
        usedPct: 40,
        remainingPct: 60,
        projectedPctAtReset: 90,
        status: 'on_track',
      },
    });

    expect(rendered_text(renderer)).toContain('60%');
    expect(rendered_text(renderer)).toContain('does not match the current official reset');
    expect(rendered_text(renderer)).not.toContain('projected');
    await unmount(renderer);
  });

  it('rejects a stale local observation', async () => {
    const renderer = await render_codex({
      quota: {
        observedAt: new Date(Date.now() - 31 * 60 * 1000).toISOString(),
        resetsAt: '2026-08-29T00:00:00Z',
        windowMinutes: 10_080,
        usedPct: 40,
        remainingPct: 60,
        projectedPctAtReset: 75,
        status: 'on_track',
      },
    });

    expect(rendered_text(renderer)).toContain('Local extras paused');
    expect(rendered_text(renderer)).not.toContain('older than 30 minutes');
    expect(rendered_text(renderer)).not.toContain('projected');
    await unmount(renderer);
  });

  it('rejects local usage that diverges from official usage', async () => {
    const renderer = await render_codex({
      quota: {
        observedAt: new Date().toISOString(),
        resetsAt: '2026-08-29T00:00:00Z',
        windowMinutes: 10_080,
        usedPct: 30,
        remainingPct: 70,
        projectedPctAtReset: 60,
        status: 'on_track',
      },
    });

    expect(rendered_text(renderer)).toContain('does not match the current official usage');
    expect(rendered_text(renderer)).not.toContain('projected');
    await unmount(renderer);
  });
});

describe('Grok period value', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-08-26T12:00:00Z'));
  });

  async function render_grok(data: GrokData): Promise<ReactTestRenderer> {
    vi.spyOn(backend, 'getGrokInfo').mockResolvedValue(data);
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(GrokPanel, {
        autoRefreshIntervalMs: 0,
      }));
      await Promise.resolve();
      await Promise.resolve();
    });
    return renderer;
  }

  it('renders the local Grok pool value estimate', async () => {
    const renderer = await render_grok({
      connected: true,
      percentage: 4,
      periodType: 'weekly',
      periodLabel: 'Weekly',
      periodStartedAt: '2026-08-23T15:25:10.879Z',
      resetAt: '2026-08-30T15:25:10.879Z',
      products: [{ product: 'build', label: 'Build', usagePercent: 4 }],
      valueEstimate: {
        observedAt: new Date().toISOString(),
        windowStartedAt: '2026-08-23T15:25:10.879Z',
        resetsAt: '2026-08-30T15:25:10.879Z',
        usedPct: 4,
        observedCostUsd: 8,
        estimatedPeriodValueUsd: 200,
        observedTokens: 2_000,
        estimatedPeriodTokens: 50_000,
      },
    });

    expect(rendered_text(renderer)).toContain('Weekly API-equivalent estimate');
    expect(rendered_text(renderer)).toContain('$8.00');
    expect(rendered_text(renderer)).toContain('billed so far this period');
    expect(rendered_text(renderer)).toContain('Full pool');
    expect(rendered_text(renderer)).toContain('$200.00');
    expect(rendered_text(renderer)).toContain('Local estimate');
    expect(rendered_text(renderer)).toContain('Projected from local Grok usage');
    await unmount(renderer);
  });

  it('labels Full pool dollars as extrapolated from Build share, not the pool gauge', async () => {
    const renderer = await render_grok({
      connected: true,
      percentage: 25,
      periodType: 'weekly',
      products: [{ product: 'build', label: 'Build', usagePercent: 4 }],
      valueEstimate: {
        observedAt: new Date().toISOString(),
        windowStartedAt: '2026-08-23T15:25:10.879Z',
        resetsAt: '2026-08-30T15:25:10.879Z',
        usedPct: 25,
        scaleUsedPct: 4,
        scaleProduct: 'build',
        observedCostUsd: 8,
        estimatedPeriodValueUsd: 200,
        observedTokens: 2_000,
        estimatedPeriodTokens: 50_000,
      },
    });

    const text = rendered_text(renderer);
    expect(text).toContain('Full pool');
    expect(text).toContain('$200.00');
    expect(text).toContain('Full pool dollars are extrapolated from Build 4%, not from the pool gauge percent.');
    await unmount(renderer);
  });

  it('omits product rows without usagePercent instead of drawing 0%', async () => {
    const renderer = await render_grok({
      connected: true,
      percentage: 4,
      periodLabel: 'Weekly',
      products: [
        { product: 'build', label: 'Build', usagePercent: 4 },
        { product: 'chat', label: 'Chat' },
      ],
    });

    const text = rendered_text(renderer);
    expect(text).toContain('Build');
    expect(text).toContain('4%');
    expect(text).not.toContain('Chat');
    expect(text).not.toMatch(/Chat[\s\S]*0%/);
    await unmount(renderer);
  });

  it('does not show $0.00 extra used against a cap when used cents are missing', async () => {
    const renderer = await render_grok({
      connected: true,
      percentage: 4,
      products: [],
      extra: { onDemandCapCents: 5000, prepaidBalanceCents: 0 },
    });

    const text = rendered_text(renderer);
    expect(text).not.toContain('Extra credits');
    expect(text).not.toContain('Extra credits');
    expect(text).not.toContain('$0.00 / $50.00');
    await unmount(renderer);
  });

  it('keeps the pool value error visible without hiding official usage', async () => {
    const renderer = await render_grok({
      connected: true,
      percentage: 4,
      periodType: 'weekly',
      products: [],
      valueEstimateError: 'no Grok token usage matched the active billing period',
    });

    expect(rendered_text(renderer)).toContain('96% remaining');
    expect(rendered_text(renderer)).toContain('Pool value unavailable');
    expect(rendered_text(renderer)).toContain('no Grok token usage matched');
    await unmount(renderer);
  });

  it('shows a scaled Grok pool estimate when inference pricing coverage is incomplete', async () => {
    vi.setSystemTime(new Date('2026-09-09T12:00:00Z'));
    const renderer = await render_grok({
      connected: true,
      percentage: 58,
      periodType: 'weekly',
      products: [],
      valueEstimate: {
        observedAt: new Date().toISOString(),
        windowStartedAt: '2026-09-06T15:25:10.879Z',
        resetsAt: '2026-09-13T15:25:10.879Z',
        usedPct: 58,
        observedCostUsd: 13.14,
        estimatedPeriodValueUsd: 22.66,
        observedTokens: 2_103,
        estimatedPeriodTokens: 5_943,
        coveragePercent: 95.1,
        costIsLowerBound: false,
      },
    });

    const text = rendered_text(renderer);
    expect(text).toContain('$13.14');
    expect(text).toContain('Pricing coverage 95.1% · unpriced share extrapolated from priced inference');
    expect(text).not.toContain('≥');
    expect(text).not.toContain('Pool value unavailable');
    expect(text).not.toContain('Pool value unavailable');
    await unmount(renderer);
  });

  it('still shows a Grok pool estimate when usedPct differs from official usage', async () => {
    const renderer = await render_grok({
      connected: true,
      percentage: 4,
      periodStartedAt: '2026-08-23T15:25:10.879Z',
      resetAt: '2026-08-30T15:25:10.879Z',
      products: [],
      valueEstimate: {
        observedAt: new Date().toISOString(),
        windowStartedAt: '2026-08-23T15:25:10.879Z',
        resetsAt: '2026-08-30T15:25:10.879Z',
        usedPct: 40,
        observedCostUsd: 8,
        estimatedPeriodValueUsd: 20,
        observedTokens: 2_000,
        estimatedPeriodTokens: 5_000,
      },
    });

    expect(rendered_text(renderer)).toContain('Period API-equivalent estimate');
    expect(rendered_text(renderer)).toContain('$8.00');
    expect(rendered_text(renderer)).not.toContain('does not match the official usage');
    await unmount(renderer);
  });

  it('still shows a Grok pool estimate when copied period fields differ', async () => {
    const renderer = await render_grok({
      connected: true,
      percentage: 4,
      periodStartedAt: '2026-08-23T15:25:10.879Z',
      resetAt: '2026-08-30T15:25:10.879Z',
      products: [],
      valueEstimate: {
        observedAt: new Date().toISOString(),
        windowStartedAt: '2026-08-16T15:25:10.879Z',
        resetsAt: '2026-08-30T15:25:10.879Z',
        usedPct: 4,
        observedCostUsd: 8,
        estimatedPeriodValueUsd: 200,
        observedTokens: 2_000,
        estimatedPeriodTokens: 50_000,
      },
    });

    expect(rendered_text(renderer)).toContain('Period API-equivalent estimate');
    expect(rendered_text(renderer)).toContain('$200.00');
    expect(rendered_text(renderer)).not.toContain('does not match the official period start');
    await unmount(renderer);
  });
});

function install_app_backend(quota_requests: Array<Deferred<QuotaData>>): void {
  vi.spyOn(backend, 'getQuota').mockImplementation(() => quota_requests.shift()!.promise);
  vi.spyOn(backend, 'getCodexInfo').mockResolvedValue({ connected: true });
  vi.spyOn(backend, 'getCodexRateLimits').mockResolvedValue({ connected: true });
  vi.spyOn(backend, 'getCodexResetCredits').mockResolvedValue({ connected: true, availableCount: 0, credits: [] });
  vi.spyOn(backend, 'getCodexWeeklyQuota').mockResolvedValue({});
  vi.spyOn(backend, 'getCursorInfo').mockResolvedValue({ connected: true });
  vi.spyOn(backend, 'getGrokInfo').mockResolvedValue({ connected: true, percentage: 4, products: [] });
  vi.spyOn(backend, 'getAntigravityInfo').mockResolvedValue({ connected: false, status: 'pending' });
  vi.spyOn(backend, 'getDockVisibility').mockResolvedValue(true);
  vi.spyOn(backend, 'setDockVisibility').mockResolvedValue(undefined);
  vi.spyOn(backend, 'updateTrayIcon').mockResolvedValue(undefined);
}

function quota(marker: number): QuotaData {
  return {
    connected: true,
    weeklyTotal: { used: marker, limit: 100, percentage: marker },
  };
}

async function start_claude_race() {
  vi.useFakeTimers();
  const old_request = deferred<QuotaData>();
  const new_request = deferred<QuotaData>();
  install_app_backend([old_request, new_request]);
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(createElement(App));
    await Promise.resolve();
  });
  await act(async () => renderer.root.findByProps({ 'aria-label': 'View Claude details' }).props.onClick());
  const refresh = renderer.root.findByProps({ 'aria-label': 'Refresh current provider' });
  await act(async () => refresh.props.onClick());
  return { new_request, old_request, renderer };
}

describe('Claude latest request wins', () => {
  it('keeps new success after old success', async () => {
    const race = await start_claude_race();
    await settle(() => race.new_request.resolve(quota(20)));
    await settle(() => race.old_request.resolve(quota(90)));
    expect(rendered_text(race.renderer)).toContain('80%');
    expect(rendered_text(race.renderer)).not.toContain('90%');
    await unmount(race.renderer);
  });

  it('keeps new success after old failure', async () => {
    const race = await start_claude_race();
    await settle(() => race.new_request.resolve(quota(20)));
    await settle(() => race.old_request.reject(new Error('old Claude failure')));
    expect(rendered_text(race.renderer)).toContain('80%');
    expect(rendered_text(race.renderer)).not.toContain('old Claude failure');
    await unmount(race.renderer);
  });

  it('keeps new failure after old success', async () => {
    const race = await start_claude_race();
    await settle(() => race.new_request.reject(new Error('new Claude failure')));
    await settle(() => race.old_request.resolve(quota(90)));
    expect(rendered_text(race.renderer)).toContain('new Claude failure');
    expect(rendered_text(race.renderer)).not.toContain('90%');
    await unmount(race.renderer);
  });

  it('does not let stale finally finish current loading', async () => {
    const race = await start_claude_race();
    await settle(() => race.old_request.resolve(quota(90)));
    expect(rendered_text(race.renderer)).toContain('Loading Claude quota');
    await settle(() => race.new_request.resolve(quota(20)));
    expect(rendered_text(race.renderer)).toContain('80%');
    await unmount(race.renderer);
  });

  it('invalidates a startup request on unmount', async () => {
    vi.useFakeTimers();
    const request = deferred<QuotaData>();
    install_app_backend([request]);
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(App));
      await Promise.resolve();
    });
    await unmount(renderer);
    await settle(() => request.resolve(quota(90)));
    expect(vi.getTimerCount()).toBe(0);
  });
});

function cost_overview(marker: number): CostOverview {
  return {
    source: 'claude',
    displayName: 'Claude',
    currency: 'USD',
    generatedAt: '2026-07-16T00:00:00Z',
    cached: false,
    ranges: [{
      range: 'today',
      label: 'Today',
      currency: 'USD',
      cost: marker,
      costUsd: marker,
      tokens: { inputTokens: 0, outputTokens: 0, reasoningTokens: 0, cacheCreationTokens: 0, cacheReadTokens: 0, totalTokens: marker },
      models: [],
      validEntries: 1,
      skippedEntries: 0,
      parseErrorEntries: 0,
      costKind: 'real',
      elapsedMs: 1,
    }],
  };
}

function cost_daily(marker: number): CostDailySeries {
  return {
    source: 'claude',
    currency: 'USD',
    generatedAt: '2026-07-16T00:00:00Z',
    cached: false,
    days: [{ date: '2026-07-16', cost: marker, costUsd: marker, totalTokens: marker }],
  };
}

function cost_requests() {
  const overviews: Array<Deferred<CostOverview>> = [];
  const dailies: Array<Deferred<CostDailySeries>> = [];
  vi.spyOn(backend, 'getCostOverview').mockImplementation(() => {
    const request = deferred<CostOverview>();
    overviews.push(request);
    return request.promise;
  });
  vi.spyOn(backend, 'getCostDaily').mockImplementation(() => {
    const request = deferred<CostDailySeries>();
    dailies.push(request);
    return request.promise;
  });
  return { dailies, overviews };
}

async function start_cost_race() {
  vi.useFakeTimers();
  const requests = cost_requests();
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(createElement(CostSummarySection, { source: 'claude', autoRefreshIntervalMs: 1000 }));
  });
  await act(async () => vi.advanceTimersByTime(1000));
  expect(requests.overviews).toHaveLength(2);
  expect(requests.dailies).toHaveLength(2);
  return { renderer, requests };
}

describe('Cost lane latest request wins', () => {
  it('keeps overview new success after old success and failure', async () => {
    for (const old_terminal of ['success', 'failure'] as const) {
      const race = await start_cost_race();
      await settle(() => race.requests.overviews[1].resolve(cost_overview(20)));
      if (old_terminal === 'success') await settle(() => race.requests.overviews[0].resolve(cost_overview(90)));
      else await settle(() => race.requests.overviews[0].reject(new Error('old overview failure')));
      expect(rendered_text(race.renderer)).toContain('$20.00');
      expect(rendered_text(race.renderer)).not.toContain('$90.00');
      await unmount(race.renderer);
      vi.useRealTimers();
    }
  });

  it('keeps overview new failure after old success', async () => {
    const race = await start_cost_race();
    await settle(() => race.requests.overviews[1].reject(new Error('new overview failure')));
    await settle(() => race.requests.overviews[0].resolve(cost_overview(90)));
    expect(rendered_text(race.renderer)).toContain('new overview failure');
    expect(rendered_text(race.renderer)).not.toContain('$90.00');
    await unmount(race.renderer);
  });

  it('does not let overview stale finally finish current loading', async () => {
    const race = await start_cost_race();
    await settle(() => race.requests.overviews[0].resolve(cost_overview(90)));
    expect(rendered_text(race.renderer)).toContain('Loading costs');
    await settle(() => race.requests.overviews[1].resolve(cost_overview(20)));
    expect(rendered_text(race.renderer)).toContain('$20.00');
    await unmount(race.renderer);
  });

  it('keeps daily new success after old success and failure', async () => {
    for (const old_terminal of ['success', 'failure'] as const) {
      const race = await start_cost_race();
      await settle(() => race.requests.overviews[1].resolve(cost_overview(20)));
      await settle(() => race.requests.dailies[1].resolve(cost_daily(2)));
      const console_error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      if (old_terminal === 'success') await settle(() => race.requests.dailies[0].resolve(cost_daily(9)));
      else await settle(() => race.requests.dailies[0].reject(new Error('old daily failure')));
      expect(rendered_text(race.renderer)).toContain('Past 7 days · $2.00');
      expect(rendered_text(race.renderer)).not.toContain('$9.00');
      expect(console_error).not.toHaveBeenCalled();
      await unmount(race.renderer);
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it('keeps daily new failure after old success', async () => {
    const race = await start_cost_race();
    await settle(() => race.requests.overviews[1].resolve(cost_overview(20)));
    const console_error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await settle(() => race.requests.dailies[1].reject(new Error('new daily failure')));
    await settle(() => race.requests.dailies[0].resolve(cost_daily(9)));
    expect(console_error).toHaveBeenCalledWith('Failed to load daily cost series:', expect.any(Error));
    expect(rendered_text(race.renderer)).not.toContain('Past 7 days');
    await unmount(race.renderer);
  });

  it('commits overview and daily current requests independently', async () => {
    const race = await start_cost_race();
    await settle(() => race.requests.overviews[1].resolve(cost_overview(20)));
    await settle(() => race.requests.dailies[1].resolve(cost_daily(2)));
    expect(rendered_text(race.renderer)).toContain('$20.00');
    expect(rendered_text(race.renderer)).toContain('Past 7 days · $2.00');
    await unmount(race.renderer);
  });

  it('suppresses both lane completions after cleanup', async () => {
    vi.useFakeTimers();
    const requests = cost_requests();
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(CostSummarySection, { source: 'claude', autoRefreshIntervalMs: 0 }));
    });
    await unmount(renderer);
    const console_error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await settle(() => requests.overviews[0].resolve(cost_overview(90)));
    await settle(() => requests.dailies[0].reject(new Error('cleanup daily failure')));
    expect(console_error).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('Antigravity polling pause', () => {
  it('does not register a timer when interval is zero', async () => {
    vi.useFakeTimers();
    const requests = antigravity_requests();
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(AntigravityPanel, { autoRefreshIntervalMs: 0 }));
    });
    expect(vi.getTimerCount()).toBe(0);
    await unmount(renderer);
    await settle(() => requests.resolve(0, 20));
  });
});

beforeAll(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  const values = new Map<string, string>();
  (globalThis as Record<string, unknown>).localStorage = {
    clear: () => values.clear(),
    getItem: (key: string) => values.get(key) ?? null,
    key: (index: number) => Array.from(values.keys())[index] ?? null,
    get length() { return values.size; },
    removeItem: (key: string) => values.delete(key),
    setItem: (key: string, value: string) => values.set(key, value),
  };
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (globalThis as Record<string, unknown>).localStorage;
});

afterAll(() => {
  delete (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;
});


describe('provider read status propagation', () => {
  it('reports an API stale response and a rejected request to the workspace', async () => {
    vi.spyOn(backend, 'getCursorInfo').mockResolvedValueOnce({ connected: true, percentage: 22 }).mockResolvedValueOnce({ connected: true, percentage: 22, error: 'Temporary outage' }).mockRejectedValueOnce(new Error('Offline'));
    const readResult = vi.fn();
    let renderer!: ReactTestRenderer;
    const element = (nonce: number) => createElement(CursorPanel, { autoRefreshIntervalMs: 0, showCostSummary: false, manualRefreshNonce: nonce, onReadResult: readResult });
    await act(async () => { renderer = create(element(0)); });
    expect(readResult).toHaveBeenLastCalledWith(null);
    expect(backend.getCursorInfo).toHaveBeenLastCalledWith(false);
    await act(async () => renderer.update(element(1)));
    expect(readResult).toHaveBeenLastCalledWith('Temporary outage');
    expect(backend.getCursorInfo).toHaveBeenLastCalledWith(true);
    await act(async () => renderer.update(element(2)));
    expect(readResult).toHaveBeenLastCalledWith('Offline');
    expect(backend.getCursorInfo).toHaveBeenLastCalledWith(true);
    await unmount(renderer);
  });
});

describe('login-gated polling', () => {
  it('stops Claude after failed login and resumes only after a successful explicit recheck', async () => {
    vi.useFakeTimers();
    install_app_backend([]);
    vi.mocked(backend.getQuota)
      .mockResolvedValueOnce({ connected: false, error: 'Claude OAuth token expired or invalid. Please re-login.' })
      .mockResolvedValue(quota(42));
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(App)); });
    expect(backend.getQuota).toHaveBeenCalledWith(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(2 * 60 * 60 * 1000); });
    expect(backend.getQuota).toHaveBeenCalledTimes(1);
    await act(async () => { renderer.root.findByProps({ 'aria-label': 'Refresh current provider' }).props.onClick(); });
    expect(backend.getQuota).toHaveBeenLastCalledWith(true);
    expect(backend.getQuota).toHaveBeenCalledTimes(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(backend.getQuota).toHaveBeenCalledTimes(3);
    expect(backend.getQuota).toHaveBeenLastCalledWith(false);
    await unmount(renderer);
  });

  it.each([
    "Grok session expired. Run 'grok login'.",
    'Grok Build not configured.',
    'Grok authentication failed (401/403).',
    'Network error: timeout',
    'Grok billing API error: 429',
  ])('automatically recovers Grok after %s', async (error) => {
    vi.useFakeTimers();
    const read = vi.spyOn(backend, 'getGrokInfo')
      .mockResolvedValueOnce({ connected: false, error })
      .mockResolvedValue({ connected: true, percentage: 42 });
    const connection = vi.fn();
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(GrokPanel, { autoRefreshIntervalMs: 60_000, onConnectionChange: connection })); });
    expect(connection).toHaveBeenLastCalledWith(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(read).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenLastCalledWith(false);
    expect(connection).toHaveBeenLastCalledWith(true);
    expect(rendered_text(renderer)).not.toContain(error);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(read).toHaveBeenCalledTimes(3);
    await unmount(renderer);
  });

  it('does not overlap Grok automatic reads and stops polling when disabled or unmounted', async () => {
    vi.useFakeTimers();
    const pending = deferred<GrokData>();
    const read = vi.spyOn(backend, 'getGrokInfo').mockReturnValueOnce(pending.promise)
      .mockResolvedValue({ connected: true, percentage: 42 });
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(GrokPanel, { autoRefreshIntervalMs: 60_000 })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(read).toHaveBeenCalledTimes(1);
    await settle(() => pending.reject(new Error('Network error: timeout')));
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(read).toHaveBeenCalledTimes(2);
    await act(async () => { renderer.update(createElement(GrokPanel, { autoRefreshIntervalMs: 0 })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(read).toHaveBeenCalledTimes(2);
    await act(async () => { renderer.update(createElement(GrokPanel, { autoRefreshIntervalMs: 60_000 })); });
    await unmount(renderer);
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(read).toHaveBeenCalledTimes(2);
  });
});
