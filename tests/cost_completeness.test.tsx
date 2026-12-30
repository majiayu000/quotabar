import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, afterEach, beforeAll, describe, expect, it, test, vi } from 'vitest';
import CostSummarySection, { formatCostCompleteness, formatCostFreshness, mergeCostOverviews } from '../src/components/CostSummarySection';
import { backend } from '../src/services/backend';
import type { CostOverview, CostRangeSummary } from '../src/types/models';

const tokens = {
  inputTokens: 10,
  outputTokens: 20,
  reasoningTokens: 0,
  cacheCreationTokens: 0,
  cacheReadTokens: 0,
  totalTokens: 30,
};

function range(overrides: Partial<CostRangeSummary> = {}): CostRangeSummary {
  return {
    range: 'today',
    label: 'Today',
    currency: 'USD',
    cost: 12,
    costUsd: 12,
    costKind: 'real',
    tokens,
    models: [],
    validEntries: 1,
    skippedEntries: 0,
    parseErrorEntries: 0,
    elapsedMs: 1,
    ...overrides,
  };
}

function overview(ranges: CostRangeSummary[]): CostOverview {
  return {
    source: 'claude',
    displayName: 'Claude',
    currency: 'USD',
    generatedAt: '2026-08-24T08:00:00Z',
    cached: false,
    ranges,
  };
}

describe('formatCostCompleteness', () => {
  test('stays empty when records are complete', () => {
    expect(formatCostCompleteness(overview([range()]))).toBe('');
  });

  test('counts a shared scan once and keeps per-range skips', () => {
    const data = overview(['today', 'week', 'month'].map((period, index) =>
      range({ range: period, parseErrorEntries: 2, skippedEntries: index }),
    ));
    expect(formatCostCompleteness(data)).toBe('3 skipped · 2 parse errors');
    expect(formatCostCompleteness(overview([]))).toBe('');
  });

  test('empty providers do not change the pricing label for a populated provider', () => {
    const empty = { ...overview([range({ costKind: 'none', cost: null, costUsd: null, validEntries: 0 })]), source: 'cursor' };
    for (const [costKind, label] of [['real', ''], ['estimated_proxy', 'estimated'], ['mixed', 'mixed']]) {
      const populated = overview([range({ costKind })]);
      for (const sources of [[empty, populated], [populated, empty]]) {
        const merged = mergeCostOverviews(sources);
        expect(merged.ranges[0].costKind).toBe(costKind);
        expect(merged.ranges[0].costUsd).toBe(12);
        expect(formatCostCompleteness(merged)).toBe(label);
      }
    }
    expect(mergeCostOverviews([empty, empty]).ranges[0].costKind).toBe('none');
    const unpriced = overview([range({ costKind: 'none', cost: null, costUsd: null, validEntries: 1 })]);
    expect(mergeCostOverviews([overview([range()]), unpriced]).ranges[0].costKind).toBe('mixed');
    const estimated = overview([range({ costKind: 'estimated_proxy' })]);
    expect(mergeCostOverviews([overview([range()]), estimated]).ranges[0].costKind).toBe('mixed');
  });

  test('keeps errors from each source even when some period counters are missing', () => {
    const a = overview([range({ parseErrorEntries: 1 }), range({ range: 'week', parseErrorEntries: undefined })]);
    const b = { ...overview([
      range({ parseErrorEntries: undefined }),
      range({ range: 'week', parseErrorEntries: 2, validEntries: 0, cost: 0, costUsd: 0 }),
    ]), source: 'codex' };
    for (const sources of [[a, b], [b, a]]) {
      const merged = mergeCostOverviews(sources);
      expect(formatCostCompleteness(merged)).toBe('3 parse errors');
      expect(merged.ranges.map((item) => item.parseErrorEntries)).toEqual([3, 3]);
    }
  });

  test('names skipped and parse-error counts', () => {
    expect(formatCostCompleteness(overview([
      range({ skippedEntries: 3, parseErrorEntries: 2, costKind: 'estimated_proxy' }),
    ]))).toBe('3 skipped · 2 parse errors · estimated');
  });
});

describe('formatCostFreshness', () => {
  test('labels cached and stale overviews', () => {
    expect(formatCostFreshness(overview([range()]))).toBe('');
    expect(formatCostFreshness({ ...overview([range()]), cached: true })).toBe('Cached');
    expect(formatCostFreshness({ ...overview([range()]), cached: true, stale: true })).toBe('Stale');
  });
});

beforeAll(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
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

afterEach(() => vi.restoreAllMocks());

afterAll(() => {
  delete (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;
  delete (globalThis as Record<string, unknown>).localStorage;
});

describe('CostSummarySection completeness footer', () => {
  it('adds provider scan errors without tripling them across Today, Week and Month', async () => {
    vi.spyOn(backend, 'getCostDaily').mockImplementation(async (source) => ({
      source, currency: 'USD', generatedAt: '2026-08-24T08:00:00Z', cached: false, days: [],
    }));
    vi.spyOn(backend, 'getCostOverview').mockImplementation(async (source) => ({
      ...overview(['today', 'week', 'month'].map((period) => range({
        range: period,
        parseErrorEntries: { claude: 1, codex: 2, cursor: 0 }[source],
      }))),
      source,
    }));
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(CostSummarySection, {
        source: ['claude', 'codex', 'cursor'], autoRefreshIntervalMs: 0, showTrend: false,
      }));
    });
    const markup = JSON.stringify(renderer.toJSON());
    await act(async () => renderer.unmount());
    expect(markup).toContain('3 parse errors');
    expect(markup).not.toContain('9 parse errors');
  });

  it('shows skipped and parse-error counts in the cost footer', async () => {
    vi.spyOn(backend, 'getCostOverview').mockResolvedValue(overview([
      range({ skippedEntries: 4, parseErrorEntries: 1, costKind: 'estimated_proxy' }),
    ]));
    vi.spyOn(backend, 'getCostDaily').mockResolvedValue({
      source: 'claude',
      currency: 'USD',
      generatedAt: '2026-08-24T08:00:00Z',
      cached: false,
      days: [],
    });

    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(CostSummarySection, { source: 'claude', autoRefreshIntervalMs: 0, showTrend: false }));
      await Promise.resolve();
      await Promise.resolve();
    });

    const markup = JSON.stringify(renderer.toJSON());
    expect(markup).toContain('4 skipped');
    expect(markup).toContain('1 parse errors');
    expect(markup).toContain('estimated');
    await act(async () => renderer.unmount());
  });

  it('labels cached and stale overviews instead of presenting them as live', async () => {
    vi.spyOn(backend, 'getCostOverview').mockResolvedValue({
      ...overview([range()]),
      cached: true,
      stale: true,
    });
    vi.spyOn(backend, 'getCostDaily').mockResolvedValue({
      source: 'claude',
      currency: 'USD',
      generatedAt: '2026-08-24T08:00:00Z',
      cached: true,
      stale: true,
      days: [],
    });

    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(CostSummarySection, { source: 'claude', autoRefreshIntervalMs: 0, showTrend: false }));
      await Promise.resolve();
      await Promise.resolve();
    });

    const markup = JSON.stringify(renderer.toJSON());
    expect(markup).toContain('Stale');
    expect(markup).not.toContain('Cached');
    await act(async () => renderer.unmount());
  });

  it('labels a cache hit as Cached', async () => {
    vi.spyOn(backend, 'getCostOverview').mockResolvedValue({
      ...overview([range()]),
      cached: true,
      stale: false,
    });
    vi.spyOn(backend, 'getCostDaily').mockResolvedValue({
      source: 'claude',
      currency: 'USD',
      generatedAt: '2026-08-24T08:00:00Z',
      cached: true,
      days: [],
    });

    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(CostSummarySection, { source: 'claude', autoRefreshIntervalMs: 0, showTrend: false }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(JSON.stringify(renderer.toJSON())).toContain('Cached');
    await act(async () => renderer.unmount());
  });
});

it('reports a failed trend read in provider details instead of silently hiding it', async () => {
  vi.spyOn(backend, 'getCostOverview').mockResolvedValue(overview([range()]));
  vi.spyOn(backend, 'getCostDaily').mockRejectedValue(new Error('log unavailable'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  let renderer!: ReactTestRenderer;
  await act(async () => { renderer = create(createElement(CostSummarySection, { source: 'claude' })); });
  expect(renderer.root.findByProps({ role: 'alert' }).children.join('')).toContain('Could not load trend: log unavailable');
  await act(async () => { renderer.unmount(); });
});

it('updates a mounted budget bar on storage changes without reloading usage', async () => {
  const key = 'claude-quota-monthly-budgets';
  const events = new EventTarget();
  vi.stubGlobal('window', events);
  const load = vi.spyOn(backend, 'getCostOverview').mockResolvedValue(overview([range({ range: 'month' })]));
  const daily = vi.spyOn(backend, 'getCostDaily').mockResolvedValue({
    source: 'claude', currency: 'USD', generatedAt: '2026-08-24T08:00:00Z', cached: false, days: [],
  });
  let renderer!: ReactTestRenderer;
  const bars = () => renderer.root.findAllByProps({ 'aria-label': 'Monthly API-equivalent budget used' });
  try {
    localStorage.setItem(key, JSON.stringify({ claude: 24 }));
    await act(async () => {
      renderer = create(<CostSummarySection source="claude" autoRefreshIntervalMs={0} />);
    });
    expect(bars()[0].props['aria-valuenow']).toBe(50);
    localStorage.setItem(key, JSON.stringify({ claude: 48, cursor: 96 }));
    await act(async () => { events.dispatchEvent(Object.assign(new Event('storage'), { key })); });
    expect(bars()[0].props['aria-valuenow']).toBe(25);
    localStorage.clear();
    await act(async () => { events.dispatchEvent(Object.assign(new Event('storage'), { key: null })); });
    expect(bars()).toHaveLength(0);
    expect(load).toHaveBeenCalledTimes(1);
    expect(daily).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => renderer?.unmount());
    localStorage.removeItem(key);
    vi.unstubAllGlobals();
  }
});

it('counts only budgeted services in the combined bar, including after a storage edit', async () => {
  const key = 'claude-quota-monthly-budgets';
  const events = new EventTarget();
  vi.stubGlobal('window', events);
  const sources = ['claude', 'codex', 'cursor'] as const;
  const cost = { claude: 10, codex: 90, cursor: null };
  const load = vi.spyOn(backend, 'getCostOverview').mockImplementation(async (source) => ({
    ...overview([range({ range: 'month', cost: cost[source], costUsd: cost[source] })]), source,
  }));
  vi.spyOn(backend, 'getCostDaily').mockImplementation(async (source) => ({
    source, currency: 'USD', generatedAt: '2026-08-24T08:00:00Z', cached: false, days: [],
  }));
  let renderer!: ReactTestRenderer;
  const bars = () => renderer.root.findAllByProps({ 'aria-label': 'Monthly API-equivalent budget used' });
  const update = async (budgets: Record<string, number>) => {
    localStorage.setItem(key, JSON.stringify(budgets));
    await act(async () => { events.dispatchEvent(Object.assign(new Event('storage'), { key })); });
  };
  try {
    localStorage.setItem(key, JSON.stringify({ claude: 20 }));
    await act(async () => { renderer = create(<CostSummarySection source={sources} autoRefreshIntervalMs={0} />); });
    expect(bars()[0].props['aria-valuetext']).toBe('50% of monthly budget used');
    expect(renderer.root.findByProps({ className: 'cost-range-value' }).props.title).toBe('$100.00');
    await update({ claude: 20, codex: 180 });
    expect(bars()[0].props['aria-valuetext']).toBe('50% of monthly budget used');
    await update({ claude: 20, cursor: 50 });
    expect(bars()).toHaveLength(0);
    await update({ codex: 45 });
    expect(bars()[0].props['aria-valuetext']).toBe('200% of monthly budget used');
    expect(load).toHaveBeenCalledTimes(3);
  } finally {
    await act(async () => renderer?.unmount());
    localStorage.removeItem(key);
    vi.unstubAllGlobals();
  }
});
