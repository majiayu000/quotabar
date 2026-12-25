import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { calendarDays, previousPeriod, UsageActivity } from '../src/components/UsageExtras';
import type { AnalysisReport } from '../src/services/backend';

describe('calendar accounting ranges', () => {
  it('preserves missing dates and leap days rather than compressing the timeline', () => {
    expect(calendarDays('2024-02-28', '2024-03-01')).toEqual(['2024-02-28', '2024-02-29', '2024-03-01']);
    expect(calendarDays('2023-01-01', '2024-03-01')).toHaveLength(366);
    expect(calendarDays(null, null)).toEqual([]);
  });
  it('uses an adjacent period of the same inclusive day count across month boundaries', () => {
    expect(previousPeriod('2024-03-01', '2024-03-03')).toEqual({ since: '2024-02-27', until: '2024-02-29' });
    expect(previousPeriod('2026-01-01', '2026-01-01')).toEqual({ since: '2025-12-31', until: '2025-12-31' });
  });
});

it('counts dates with records even when they report zero tokens', () => {
  type History = AnalysisReport['history'][number];
  const point = (date: string, records: number, tokens: number): History['points'][number] => ({
    date, records, tokens: { total_tokens: tokens }, cost: null, cost_usd: null,
    cost_status: 'unknown', cost_kind: 'unknown', pricing_source: 'unknown', api_equivalent_cost_coverage: null,
  });
  const group = (name: string, points: History['points']): History => ({
    source_name: name, display_name: name, currency: 'USD', points,
  });
  const report: AnalysisReport = {
    since: '2026-03-02', until: '2026-03-04', timezone: 'UTC', generated_at: '2026-03-04T12:00:00Z',
    available_models: [], available_projects: [], hourly: [], summaries: [], projects: [], errors: [],
    history: [
      group('claude', [point('2026-03-01', 1, 3), point('2026-03-02', 1, 0), point('2026-03-03', 1, 7)]),
      group('codex', [point('2026-03-03', 2, 4), point('2026-03-04', 0, 0)]),
    ],
  };
  const html = renderToStaticMarkup(createElement(UsageActivity, { report, onDate: () => {} }));
  expect(html).toContain('<small>2 days with records</small>');
  expect(html).toContain('aria-label="2026-03-02 · 0 Tokens"');
  expect(html).toContain('aria-label="2026-03-03 · 11 Tokens"');
});
