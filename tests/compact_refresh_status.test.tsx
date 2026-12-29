import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ActionButtons from '../src/components/ActionButtons';
import { getLanguagePreference, setLanguagePreference, t, type LanguagePreference } from '../src/i18n';

let previous: LanguagePreference;
beforeEach(() => {
  previous = getLanguagePreference();
  vi.stubGlobal('localStorage', { setItem() {} });
});
afterEach(() => {
  setLanguagePreference(previous);
  vi.unstubAllGlobals();
});

function expectLabel(statusText: string, expected: string, compact = true, loading = false) {
  const noop = () => {};
  const html = renderToStaticMarkup(createElement(ActionButtons, {
    compact, loading, statusText, onRefresh: noop, onDashboard: noop, onSettings: noop, onQuit: noop,
  }));
  expect(html).toContain('<span class="btn-text">' + expected + '</span>');
}

describe.each(['en', 'zh-CN'] as const)('compact refresh label in %s', (locale) => {
  it('uses the translated just-updated label for fresh reads and retains stale markers', () => {
    setLanguagePreference(locale);
    for (const prefix of ['', t("Stale data · ")]) {
      const read = (age: string) => t("{p0}Last successful read {p1}", { p0: prefix, p1: age });
      expectLabel(read(t("now")), prefix + t("Just updated"));
      const minute = t("{p0}m ago", { p0: 1 });
      expectLabel(read(minute), prefix + minute);
    }
  });

  it('does not rewrite non-read status, loading, or the expanded refresh label', () => {
    setLanguagePreference(locale);
    for (const status of [t("Some quotas need updating"), t("Just updated"), "Unknown"]) {
      expectLabel(status, status);
    }
    expectLabel(t("now"), t("Refresh"), false);
    expectLabel(t("now"), t("Refreshing"), true, true);
  });
});
