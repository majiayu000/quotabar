import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WorkspaceQuotaCard } from '../src/components/OverviewPanel';
import ClaudePanel from '../src/components/ClaudePanel';
import { quotaRecovery } from '../src/components/QuotaRecovery';
import { setLanguagePreference } from '../src/i18n';
import type { ProviderSummary } from '../src/services/provider_summary';

let renderer: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-09-05T09:00:00Z'));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});
afterEach(async () => {
  if (renderer) await act(async () => renderer?.unmount());
  renderer = undefined;
  setLanguagePreference('en');
  vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});
const provider = (id: 'claude' | 'grok', error: string, retryAt?: number): ProviderSummary => ({
  id, label: id, shortLabel: id, initials: '', accent: '', connected: false,
  loading: false, usedPercent: null, statusText: 'Offline', readState: { error, readAt: null, retryAt },
});

it('shows the shared Fable quota for 5.2 without inventing a separate model allowance', async () => {
  await act(async () => { renderer = create(<ClaudePanel
    quota={{ connected: true, weeklyFable5: { used: 30, limit: 100, percentage: 30 } }}
    loading={false} error={null} windowVisible={false} costRefreshKey={0} onRetry={vi.fn()}
  />); });
  const text = JSON.stringify(renderer!.toJSON());
  expect(text).toContain('Fable');
  expect(text).not.toContain('Fable 5');
  expect(text).not.toContain('No weekly data');
  expect(renderer!.root.findByProps({ role: 'progressbar' }).props['aria-valuenow']).toBe(70);
});

it('shows a cooldown instead of disconnected, hides raw errors in diagnostics, and re-enables retry at the deadline', async () => {
  const refresh = vi.fn();
  await act(async () => { renderer = create(createElement(WorkspaceQuotaCard, { provider: provider('claude', 'API error: 429 Too Many Requests', Date.now() + 3_458_000), windows: [], onSelect: vi.fn(), onRefresh: refresh })); });
  const root = renderer!.root;
  expect(root.findByProps({ role: 'status' }).findByType('strong').children).toEqual(['Quota temporarily unavailable']);
  expect(root.findByProps({ role: 'status' }).findAllByType('p').map(node => node.children.join('')).join(' ')).not.toContain('429');
  const diagnostics = root.findByType('details');
  expect(diagnostics.props.open).not.toBe(true);
  expect(diagnostics.findByType('p').children).toEqual(['API error: 429 Too Many Requests']);
  expect(root.findAllByType('progress')).toHaveLength(0);
  const retry = root.findAllByType('button').find(node => node.children.includes('Waiting to retry'))!;
  expect(retry.props.disabled).toBe(true);
  expect(refresh).not.toHaveBeenCalled();
  await act(async () => { vi.advanceTimersByTime(3_458_100); });
  const ready = root.findAllByType('button').find(node => node.children.includes('Refresh quota'))!;
  expect(ready.props.disabled).toBe(false);
  await act(async () => { ready.props.onClick(); });
  expect(refresh).toHaveBeenCalledWith('claude');
});

it('offers the exact Grok login command and a post-login recheck, with copy failures visible', async () => {
  const writeText = vi.fn().mockRejectedValue(new Error('clipboard blocked'));
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const refresh = vi.fn();
  await act(async () => { renderer = create(createElement(WorkspaceQuotaCard, { provider: provider('grok', "Grok session expired. Run 'grok login', then click Refresh."), windows: [], onSelect: vi.fn(), onRefresh: refresh })); });
  const root = renderer!.root;
  expect(root.findByType('code').children).toEqual(['grok login']);
  expect(root.findByProps({ role: 'status' }).findByType('strong').children).toEqual(['Session expired']);
  await act(async () => { await root.findAllByType('button').find(node => node.children.includes('Copy command'))!.props.onClick(); });
  expect(writeText).toHaveBeenCalledWith('grok login');
  expect(root.findByProps({ role: 'alert' }).children).toEqual(['Could not copy. Select and copy the command manually.']);
  await act(async () => root.findAllByType('button').find(node => node.children.includes('Signed in, check again'))!.props.onClick());
  expect(refresh).toHaveBeenCalledWith('grok');
});

it('keeps the last quota visible with an explicit stale marker after throttling', async () => {
  await act(async () => { renderer = create(createElement(WorkspaceQuotaCard, { provider: { ...provider('claude', 'API error: 429 Too Many Requests', Date.now() + 1000), connected: true }, windows: [{ provider: 'claude', providerLabel: 'Claude', label: 'Weekly', usedPercent: 42 }], onSelect: vi.fn(), onRefresh: vi.fn() })); });
  expect(renderer!.root.findByType('progress').props.value).toBe(58);
  expect(renderer!.root.findByProps({ role: 'status' }).findAllByType('p').some(node => node.children.join('').includes('last successful read'))).toBe(true);
});

it('asks for Claude login and lets the user explicitly recheck without showing quota bars', async () => {
  const refresh = vi.fn();
  await act(async () => { renderer = create(createElement(WorkspaceQuotaCard, { provider: provider('claude', 'Claude OAuth token expired or invalid. Please re-login to Claude Code, then click Refresh.'), windows: [], onSelect: vi.fn(), onRefresh: refresh })); });
  const root = renderer!.root;
  expect(root.findByProps({ role: 'status' }).findByType('strong').children).toEqual(['Sign in again']);
  expect(root.findAllByType('progress')).toHaveLength(0);
  const retry = root.findAllByType('button').find(node => node.children.includes('Signed in, check again'))!;
  expect(retry.props.disabled).toBe(false);
  await act(async () => retry.props.onClick());
  expect(refresh).toHaveBeenCalledWith('claude');
});

it.each(['en', 'zh-CN'] as const)('matches throttling guidance to the provider refresh policy in %s', (locale) => {
  setLanguagePreference(locale);
  for (const [provider, error] of [
    ['codex', 'API error: 429 Too Many Requests'],
    ['cursor', 'Cursor API error: 429 Too Many Requests'],
    ['grok', 'Grok billing API error: 429 Too Many Requests'],
  ] as const) {
    expect(quotaRecovery(provider, error)?.description).toContain(locale === 'en' ? 'retry on the refresh schedule' : '按刷新周期自动重试');
  }
  expect(quotaRecovery('claude', 'API error: 429 Too Many Requests')?.description).toContain(locale === 'en' ? 'retry manually' : '手动重试');
});

it('distinguishes Grok local expiry from API auth rejection and describes automatic recovery', () => {
  expect(quotaRecovery('grok', 'Grok session expired.')?.title).toBe('Session expired');
  const rejected = quotaRecovery('grok', 'Grok authentication failed (401/403).');
  expect(rejected?.title).toBe('Authentication failed; check sign-in');
  expect(rejected?.command).toBe('grok login');
  expect(rejected?.description).toContain('reconnect automatically');
  expect(quotaRecovery('grok', 'Grok billing API error: 429')?.description).toContain('retry on the refresh schedule');
});

it.each(['en', 'zh-CN'] as const)('shows Windows credential read failures without asking for re-login in %s', async (locale) => {
  setLanguagePreference(locale);
  const error = 'Claude Code credential file access denied. Check its file permissions for your Windows user.';
  const recovery = quotaRecovery('claude', error);
  expect(recovery?.title).toBe(locale === 'en' ? 'Could not read Claude Code credentials' : '无法读取 Claude Code 凭据');
  expect(recovery?.description).toContain(locale === 'en' ? 'file permissions' : '文件访问权限');
  expect(recovery).not.toHaveProperty('requiresLogin', true);
  const refresh = vi.fn();
  await act(async () => { renderer = create(createElement(ClaudePanel, {
    quota: null, loading: false, error, workspace: true, windowVisible: true, costRefreshKey: 0, onRetry: refresh,
  })); });
  const root = renderer!.root;
  const retry = root.findAllByType('button').find(node => node.children.includes(locale === 'en' ? 'Read again' : '重新读取'))!;
  expect(retry.props.disabled).toBe(false);
  await act(async () => retry.props.onClick());
  expect(refresh).toHaveBeenCalledOnce();
  expect(JSON.stringify(renderer!.toJSON())).not.toContain(locale === 'en' ? 'Sign in again' : '需要重新登录');
});
