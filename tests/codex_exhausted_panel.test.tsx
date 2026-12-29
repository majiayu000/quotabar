import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CodexPanel from '../src/components/CodexPanel';
import { backend } from '../src/services/backend';

function rendered_text(renderer: ReactTestRenderer): string {
  return JSON.stringify(renderer.toJSON());
}

async function unmount(renderer: ReactTestRenderer): Promise<void> {
  await act(async () => renderer.unmount());
}

const WEEKLY_RESET = 1_787_961_600;

async function render_exhausted(options?: {
  usedPercent?: number;
  bonusCount?: number;
  valueObservedAt?: string;
  valueResetsAt?: string;
  onOpenDashboard?: () => void;
}): Promise<ReactTestRenderer> {
  const usedPercent = options?.usedPercent ?? 100;
  const bonusCount = options?.bonusCount ?? 1;
  const observedAt = options?.valueObservedAt ?? new Date(Date.now() - 31 * 60 * 1000).toISOString();
  vi.spyOn(backend, 'getCodexInfo').mockResolvedValue({ connected: true, planType: 'plus' });
  vi.spyOn(backend, 'getCodexRateLimits').mockResolvedValue({
    connected: true,
    planType: 'plus',
    primary: {
      usedPercent,
      windowMinutes: 10_080,
      resetsAt: WEEKLY_RESET,
    },
  });
  vi.spyOn(backend, 'getCodexResetCredits').mockResolvedValue({
    connected: true,
    availableCount: bonusCount,
    credits: Array.from({ length: bonusCount }, () => ({
      status: 'available',
      title: 'Gifted',
      grantedAt: '2026-09-06T00:00:00Z',
      expiresAt: '2026-10-06T00:00:00Z',
    })),
  });
  vi.spyOn(backend, 'getCodexWeeklyQuota').mockResolvedValue({
    quota: {
      observedAt,
      resetsAt: '2026-08-29T00:00:00Z',
      windowMinutes: 10_080,
      usedPct: usedPercent,
      remainingPct: Math.max(0, 100 - usedPercent),
      projectedPctAtReset: usedPercent,
      status: usedPercent >= 100 ? 'exhausted' : 'on_track',
    },
    valueEstimate: {
      observedAt,
      windowStartedAt: '2026-08-22T00:00:00Z',
      resetsAt: options?.valueResetsAt ?? '2026-08-29T00:00:00Z',
      usedPct: usedPercent,
      observedCostUsd: 186,
      estimatedWeeklyValueUsd: 186,
      observedTokens: 4_200_000,
      estimatedWeeklyTokens: 4_200_000,
      astraEquivalentWeeklyTokens: 4_200_000,
      modelEstimates: [{ model: 'gpt-6-astra', estimatedWeeklyTokens: 4_200_000, sampleTokens: 420_000, sampleUsedPct: 10 }],
    },
  });

  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(createElement(CodexPanel, {
      autoRefreshIntervalMs: 0,
      showCostSummary: false,
      onOpenDashboard: options?.onOpenDashboard,
    }));
    await Promise.resolve();
    await Promise.resolve();
  });
  return renderer;
}

describe('Codex exhausted panel', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime((WEEKLY_RESET - 86_400) * 1000);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows 0% remaining when exhausted, last estimate, and a clickable bonus card', async () => {
    const onOpenDashboard = vi.fn();
    const renderer = await render_exhausted({ onOpenDashboard });
    const text = rendered_text(renderer);

    expect(text).toContain('0%');
    expect(renderer.root.findByProps({ 'aria-label': '7-day quota remaining quota' }).props['aria-valuenow']).toBe(0);
    expect(text).toContain('API-equivalent week');
    expect(text).toContain('Excludes GPT-Reserve complimentary usage');
    expect(text).toContain('Last estimate');
    expect(text).toContain('$186.00');
    expect(text).not.toContain('Weekly value unavailable');
    expect(text).not.toContain('Local pace unavailable');
    expect(text).toContain('Local extras paused');
    expect(text).toContain('Weekly is used up.');
    expect(text).toContain('or use 1 bonus reset');
    expect(text).not.toContain('Codex Weekly is at 100%.');
    expect(text).toContain('Use in ChatGPT; QuotaBar cannot reset it for you.');
    expect(text).not.toContain('Just updated');
    expect(text).not.toContain('Quota current');

    const button = renderer.root.findByProps({ className: 'bonus-panel bonus-panel-action' });
    await act(async () => {
      button.props.onClick();
    });
    expect(onOpenDashboard).toHaveBeenCalledTimes(1);
    await unmount(renderer);
  });

  it('hides the bonus card and uses the wait tip when no credit is available', async () => {
    const renderer = await render_exhausted({ bonusCount: 0 });
    const text = rendered_text(renderer);

    expect(text).toContain('Weekly is used up. Resets');
    expect(text).not.toContain('bonus reset');
    expect(text).not.toContain('Bonus resets');
    await unmount(renderer);
  });

  it.each([
    { offsetMs: -1, ageMinutes: 1, visible: true },
    { offsetMs: 0, ageMinutes: 1, visible: false },
    { offsetMs: 1000, ageMinutes: 1, visible: false },
    { offsetMs: 1000, ageMinutes: 11, visible: false },
  ])('checks matching snapshots with reset offset $offsetMs ms (age $ageMinutes min)', async ({
    offsetMs, ageMinutes, visible,
  }) => {
    vi.setSystemTime(WEEKLY_RESET * 1000 + offsetMs);
    const renderer = await render_exhausted({
      valueObservedAt: new Date(Date.now() - ageMinutes * 60_000).toISOString(),
    });
    const text = rendered_text(renderer);
    expect(text.includes('API-equivalent week')).toBe(visible);
    expect(text.includes('$186.00')).toBe(visible);
    expect(text).not.toContain('Last estimate');
    await unmount(renderer);
  });

  it.each([40, 100])('expires a mounted %i%% week without polling or refetching', async (usedPercent) => {
    vi.setSystemTime(WEEKLY_RESET * 1000 - 5_000);
    const renderer = await render_exhausted({
      usedPercent,
      valueObservedAt: new Date().toISOString(),
    });
    await act(async () => { vi.advanceTimersByTime(4_999); });
    expect(rendered_text(renderer)).toContain('$186.00');
    expect(rendered_text(renderer)).toContain('tokens left');

    await act(async () => { vi.advanceTimersByTime(1); });
    expect(rendered_text(renderer)).not.toContain('API-equivalent week');
    expect(rendered_text(renderer)).not.toContain('tokens left');
    expect(backend.getCodexRateLimits).toHaveBeenCalledTimes(1);
    expect(backend.getCodexWeeklyQuota).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    await unmount(renderer);
  });

  it.each([false, true])('reschedules a replaced week (already expired: %s) and cleans up on unmount', async (expired) => {
    vi.setSystemTime(WEEKLY_RESET * 1000 - 5_000);
    const renderer = await render_exhausted({ valueObservedAt: new Date().toISOString() });
    if (expired) {
      await act(async () => { vi.advanceTimersByTime(5_000); });
      expect(rendered_text(renderer)).not.toContain('$186.00');
    }

    const nextReset = WEEKLY_RESET + 7 * 86_400;
    vi.mocked(backend.getCodexRateLimits).mockResolvedValue({
      connected: true,
      primary: { usedPercent: 20, windowMinutes: 10_080, resetsAt: nextReset },
    });
    vi.mocked(backend.getCodexWeeklyQuota).mockResolvedValue({
      valueEstimate: {
        observedAt: new Date().toISOString(),
        windowStartedAt: new Date(WEEKLY_RESET * 1000).toISOString(),
        resetsAt: new Date(nextReset * 1000).toISOString(),
        usedPct: 20, observedCostUsd: 50, estimatedWeeklyValueUsd: 250,
        observedTokens: 1_000_000, estimatedWeeklyTokens: 5_000_000,
        astraEquivalentWeeklyTokens: 5_000_000, modelEstimates: [],
      },
    });
    await act(async () => {
      renderer.update(createElement(CodexPanel, {
        autoRefreshIntervalMs: 0, showCostSummary: false, manualRefreshNonce: 1,
      }));
    });
    expect(vi.getTimerCount()).toBe(1);
    await act(async () => { vi.advanceTimersByTime(5_000); });
    expect(rendered_text(renderer)).toContain('$250.00');
    expect(rendered_text(renderer)).toContain('tokens left');
    expect(backend.getCodexRateLimits).toHaveBeenCalledTimes(2);
    expect(backend.getCodexWeeklyQuota).toHaveBeenCalledTimes(2);
    await unmount(renderer);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('hides a prior-week estimate when the official reset no longer matches', async () => {
    const renderer = await render_exhausted({
      valueResetsAt: '2026-09-05T00:00:00Z',
    });
    const text = rendered_text(renderer);

    expect(text).toContain('0%');
    expect(text).not.toContain('API-equivalent week');
    expect(text).not.toContain('$186.00');
    await unmount(renderer);
  });

  it('hides pace advice after a failed limits read until a successful retry', async () => {
    const renderer = await render_exhausted({ usedPercent: 40 });
    const shortReset = Date.now() / 1000 + 2 * 3600;
    const limits = {
      connected: true,
      primary: { usedPercent: 80, windowMinutes: 300, resetsAt: shortReset },
      secondary: { usedPercent: 40, windowMinutes: 10_080, resetsAt: WEEKLY_RESET },
    };
    const forecasts = {
      'codex:secondary:10080': { kind: 'after_reset' as const, resetAtMs: WEEKLY_RESET * 1000 },
    };
    const refresh = (manualRefreshNonce: number) => act(async () => {
      renderer.update(createElement(CodexPanel, {
        autoRefreshIntervalMs: 0, showCostSummary: false, manualRefreshNonce, forecasts,
      }));
    });
    const expectAdvice = (visible: boolean) => {
      const output = rendered_text(renderer);
      expect(output.includes('At this pace, quota runs out')).toBe(visible);
      expect(output.includes('Estimate: pace OK')).toBe(visible);
      expect(renderer.root.findByProps({ 'aria-label': '5-hour quota remaining quota' }).props['aria-valuenow']).toBe(20);
    };
    vi.mocked(backend.getCodexRateLimits).mockResolvedValue(limits);
    await refresh(1);
    expectAdvice(true);
    vi.mocked(backend.getCodexRateLimits).mockResolvedValueOnce({ ...limits, error: 'Offline' });
    await refresh(2);
    expectAdvice(false);
    vi.mocked(backend.getCodexRateLimits).mockRejectedValueOnce(new Error('Offline'));
    await refresh(3);
    expect(rendered_text(renderer)).toContain('Showing last known data.');
    expectAdvice(false);
    let finish!: (value: typeof limits) => void;
    vi.mocked(backend.getCodexRateLimits).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    await refresh(4);
    expectAdvice(false);
    await act(async () => { finish(limits); });
    expectAdvice(true);
    await unmount(renderer);
  });

  it('keeps the fresh estimate card when the week is not exhausted', async () => {
    const renderer = await render_exhausted({
      usedPercent: 40,
      bonusCount: 0,
      valueObservedAt: new Date().toISOString(),
    });
    const text = rendered_text(renderer);

    expect(renderer.root.findAllByProps({ className: 'codex-content' })).toHaveLength(1);
    expect(text).not.toContain('Weekly exhausted');
    expect(text).toContain('Local estimate');
    expect(text).not.toContain('Last estimate');
    expect(text).not.toContain('Weekly is used up.');
    await unmount(renderer);
  });
});
