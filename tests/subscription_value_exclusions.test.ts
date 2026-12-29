import { expect, test } from 'vitest';
import type { AnalysisReport } from '../src/services/backend';
import { buildValueExport, subscriptionValueRows } from '../src/services/subscription_value';

type Summary = AnalysisReport['summaries'][number]['summary'];
type Model = Summary['models'][number];

const tokens = (total: number) => ({ reasoning_tokens: 0, reported_total_adjustment: 0, total_tokens: total, input_tokens: total, output_tokens: 0, cache_creation_tokens: 0, cache_read_tokens: 0, cache_hit_rate: null });
function model(name: string, cost: number | null, extra: Partial<Model> = {}): Model {
  return { model: name, currency: 'USD', cost, cost_usd: cost, cost_kind: 'estimated_api', pricing_source: 'litellm', api_equivalent_cost_coverage: null, tokens: tokens(100), ...extra };
}
function summary(cost: number | null, models: Model[], extra: Partial<Summary> = {}): Summary {
  return { currency: 'USD', cost, cost_usd: cost, cost_kind: 'estimated_api', pricing_source: 'litellm', api_equivalent_cost_coverage: null, tokens: tokens(1000), valid_entries: 10, parse_error_entries: 0, skipped_entries: 0, models, ...extra };
}
function report(summaries: Record<string, Summary>, errors: string[] = []): AnalysisReport {
  return {
    since: '2026-10-01', until: '2026-10-05', timezone: 'UTC', generated_at: '2026-10-05T00:00:00Z',
    available_models: [], available_projects: [], hourly: [], projects: [], history: [],
    summaries: Object.entries(summaries).map(([source, item]) => ({ source, summary: item })),
    errors,
  };
}

test('uses the pricing basis of just the retained subscription usage', () => {
  const reserve = model('gpt-reserve', 20);
  const recorded = model('paid', 80, { cost_kind: 'real', pricing_source: 'recorded' });
  const estimated = model('paid', 80);
  const unknown = model('unpriced', null);
  for (const [models, errors, amount, status] of [
    [[recorded, reserve], 0, 80, 'known'],
    [[reserve], 0, 0, 'known'],
    [[estimated, reserve], 0, 80, 'estimate'],
    [[recorded, unknown, reserve], 0, 80, 'lower_bound'],
    [[recorded, reserve], 1, 80, 'lower_bound'],
    [[estimated], 0, 80, 'estimate'],
  ] as const) {
    const cost = models.reduce((sum, item) => sum + (item.cost_usd ?? 0), 0);
    const data = report({ codex: summary(cost, [...models], { parse_error_entries: errors }) });
    const exported = buildValueExport(data, subscriptionValueRows(data, { codex: 20 }), { hideSource: false, monthToDate: true });
    expect(exported.providers?.[0]).toMatchObject({ value_usd: amount, value_status: status });
    expect(exported.totals).toMatchObject({ value_usd: amount, value_status: status });
  }
});
