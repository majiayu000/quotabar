import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ClaudePanel from '../src/components/ClaudePanel';
import { describe, expect, test, vi } from 'vitest';
import { formatPaceText } from '../src/utils/quota_format';

const NOW = Date.parse('2026-07-05T12:00:00Z');
const FIVE_HOURS_MIN = 300;

function resetIn(minutes: number): string {
  return new Date(NOW + minutes * 60000).toISOString();
}

describe('formatPaceText', () => {
  test('projects full before reset when burning fast', () => {
    // 2h into a 5h window (reset in 3h), already 62% used
    // → full in ~(120/62)*38 ≈ 74m, before the reset.
    const text = formatPaceText(62, resetIn(180), FIVE_HOURS_MIN, NOW);
    expect(text).toBe('At this pace, quota runs out in about 1h 14m');
  });

  test('projects usage at reset when burning slow', () => {
    // 2h elapsed, 20% used → rate 10%/h → +30% over the remaining 3h.
    const text = formatPaceText(20, resetIn(180), FIVE_HOURS_MIN, NOW);
    expect(text).toBe('At this pace, about 50% will remain at reset');
  });

  test('does not promise spare quota at the exact reset boundary in the Claude panel', () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(NOW);
    try {
      const html = renderToStaticMarkup(createElement(ClaudePanel, {
        quota: { connected: true, session: { used: 40, limit: 100, percentage: 40, resetTime: resetIn(180) } },
        loading: false, error: null, windowVisible: false, costRefreshKey: 0, onRetry: () => {},
      }));
      expect(html).toContain('60% remaining');
      expect(html).toContain('At this pace, about 0% will remain at reset');
    } finally {
      clock.mockRestore();
    }
  });

  test('distinguishes a fractional tie from depletion just before reset', () => {
    // Exactly 6.9% of a 5-hour window has elapsed (20m 42s).
    const reset = NOW / 1000 + 16758;
    expect(formatPaceText(6.9, reset, FIVE_HOURS_MIN, NOW))
      .toBe('At this pace, about 0% will remain at reset');
    expect(formatPaceText(6.9, reset + 1, FIVE_HOURS_MIN, NOW))
      .toContain('quota runs out in about');
    expect(formatPaceText(39.9, resetIn(180), FIVE_HOURS_MIN, NOW))
      .toBe('At this pace, about 0% will remain at reset');
    expect(formatPaceText(39.6, resetIn(180), FIVE_HOURS_MIN, NOW))
      .toBe('At this pace, about 1% will remain at reset');
  });

  test('returns null without enough signal', () => {
    expect(formatPaceText(0, resetIn(180), FIVE_HOURS_MIN, NOW)).toBeNull();
    expect(formatPaceText(100, resetIn(180), FIVE_HOURS_MIN, NOW)).toBeNull();
    expect(formatPaceText(50, undefined, FIVE_HOURS_MIN, NOW)).toBeNull();
    expect(formatPaceText(50, resetIn(180), undefined, NOW)).toBeNull();
    expect(formatPaceText(50, resetIn(-10), FIVE_HOURS_MIN, NOW)).toBeNull();
    // reset further out than the window length → window not started yet
    expect(formatPaceText(50, resetIn(400), FIVE_HOURS_MIN, NOW)).toBeNull();
    expect(formatPaceText(50, 'garbage', FIVE_HOURS_MIN, NOW)).toBeNull();
  });
});
