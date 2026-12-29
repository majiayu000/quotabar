import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import ClaudePanel from '../src/components/ClaudePanel';

it.each([
  [80, 'At this pace, quota runs out in about 30m'],
  [25, 'At this pace, about 37% will remain at reset'],
] as const)('withholds the single-reading pace at %i%% during failure and retry', (percentage, pace) => {
  vi.useFakeTimers({ now: new Date('2026-12-26T12:00:00Z') });
  try {
    const quota = { connected: true, session: {
      used: percentage, limit: 100, percentage, resetTime: '2026-12-26T15:00:00Z',
    } };
    const render = (error: string | null, loading: boolean) => renderToStaticMarkup(
      <ClaudePanel quota={quota} error={error} loading={loading} windowVisible={false}
        costRefreshKey={0} onRetry={() => {}} forecasts={{}}
        sections={{ tips: false, cost: false, trend: false, timeline: false }} />,
    );
    expect(render(null, false)).toContain(pace);
    const failed = render('HTTP 429', false);
    expect(failed).toContain('Showing last known data.');
    for (const retained of [failed, render(null, true)]) {
      expect(retained).toContain(`${100 - percentage}% remaining`);
      expect(retained).not.toContain('At this pace');
    }
    expect(render(null, false)).toContain(pace);
  } finally {
    vi.useRealTimers();
  }
});
