import { describe, expect, it } from 'vitest';
import { analysisSummaryCost } from '../src/components/OverviewPanel';

describe('analysis summary cost labels', () => {
  it('keeps unpriced data unavailable regardless of the qualifier', () => {
    for (const costs of [[], [null]]) {
      for (const incomplete of [false, true]) {
        for (const estimated of [false, true]) {
          expect(analysisSummaryCost(costs, incomplete, estimated)).toEqual({ usd: null, label: '—' });
        }
      }
    }
  });

  it('preserves the raw amount and never rounds a displayed minimum up', () => {
    expect(analysisSummaryCost([1.239, null], true, true)).toEqual({ usd: 1.239, label: '≥ $1.23' });
    expect(analysisSummaryCost([0.00000198, null], true, false)).toEqual({ usd: 0.00000198, label: '≥ $0.000001' });
    expect(analysisSummaryCost([1.15, null], true, false).label).toBe('≥ $1.15');
    expect(analysisSummaryCost([0, null], true, false)).toEqual({ usd: 0, label: '≥ $0.00' });
  });

  it('preserves normal rounding and does not qualify a known zero as missing', () => {
    expect(analysisSummaryCost([1.239], false, false).label).toBe('$1.24');
    expect(analysisSummaryCost([1.239], false, true).label).toBe('≈ $1.24');
    expect(analysisSummaryCost([0], false, false)).toEqual({ usd: 0, label: '$0.00' });
  });
});
