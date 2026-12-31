import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import OverviewPanel, { AnalysisApp, AnalysisSessionName, SessionSourceEvidence, analysisCostLabel, dailyInsight } from '../src/components/OverviewPanel';
import { getLocale, setLanguagePreference } from '../src/i18n';
import { backend, type AnalysisReport, type AnalysisSession } from '../src/services/backend';
import type { CostDailySeries, CostOverview } from '../src/types/models';
import ActionButtons from '../src/components/ActionButtons';
import { clearSubscriptionValueCache } from '../src/components/SubscriptionValue';

const overview: CostOverview = {
  source: 'claude',
  displayName: 'Claude',
  currency: 'USD',
  generatedAt: '2026-08-25T00:00:00Z',
  cached: false,
  ranges: [],
};

const daily: CostDailySeries = {
  source: 'claude',
  currency: 'USD',
  generatedAt: '2026-08-25T00:00:00Z',
  cached: false,
  days: [],
};

function panel(showCostSummary: boolean) {
  return createElement(OverviewPanel, {
    summaries: [],
    mostConstrained: [],
    upcomingResets: [],
    costRefreshKey: 0,
    showCostSummary,
    onProviderSelect: vi.fn(),
    sections: { timeline: false, cost: true, trend: false, tips: false },
  });
}

beforeAll(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  clearSubscriptionValueCache();
  vi.useFakeTimers();
  vi.spyOn(backend, 'cachedAnalysisReport').mockResolvedValue(null);
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    clear: () => values.clear(),
    getItem: (key: string) => values.get(key) ?? null,
    key: (index: number) => Array.from(values.keys())[index] ?? null,
    get length() { return values.size; },
    removeItem: (key: string) => values.delete(key),
    setItem: (key: string, value: string) => values.set(key, value),
  });
  vi.spyOn(backend, 'getCostOverview').mockResolvedValue(overview);
  vi.spyOn(backend, 'getCostDaily').mockResolvedValue(daily);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

afterAll(() => {
  delete (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;
});

describe('Overview cost visibility lifecycle', () => {
  it('mounts cost work only when details are expanded and the popover is visible', async () => {
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(panel(false));
    });
    expect(backend.getCostOverview).not.toHaveBeenCalled();
    expect(backend.getCostDaily).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);

    await act(async () => {
      renderer.update(panel(true));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(backend.getCostOverview).not.toHaveBeenCalled();
    await act(async () => {
      renderer.root.findByProps({ className: 'usage-details' }).props.onToggle({ currentTarget: { open: true } });
    });
    expect(backend.getCostOverview).toHaveBeenCalledTimes(3);
    expect(backend.getCostDaily).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(1);

    await act(async () => {
      renderer.update(panel(false));
    });
    expect(vi.getTimerCount()).toBe(0);

    await act(async () => renderer.unmount());
  });
});

const analysisSession: AnalysisSession = {
  session_id: 'shared-id', first_timestamp: '2026-09-02T00:00:00Z', last_timestamp: '2026-09-02T00:10:00Z',
  output_speed: { status: 'measured', median_tokens_per_second: 42.25, measured_responses: 3, excluded_responses: 1, models: [{ model: 'claude-opus-4-1', median_tokens_per_second: 42.25, measured_responses: 3 }] },
  metrics: { currency: 'USD', cost: 1, cost_usd: 1, cost_kind: 'api_equivalent', pricing_source: 'cache', api_equivalent_cost_coverage: null, tokens: { reasoning_tokens: 0, reported_total_adjustment: 0, total_tokens: 120, input_tokens: 100, output_tokens: 20, cache_creation_tokens: 0, cache_read_tokens: 0, cache_hit_rate: 0 } },
};
function analysisReport(total: number): AnalysisReport {
  return { since: "2026-09-01", until: "2026-09-02", timezone: "UTC", generated_at: "2026-09-02T10:00:00Z", available_models: [], available_projects: [], hourly: [], summaries: [{ source: 'claude', summary: { ...analysisSession.metrics, tokens: { ...analysisSession.metrics.tokens, total_tokens: total }, valid_entries: 1, parse_error_entries: 0, skipped_entries: 0, models: [] } }], projects: [], history: [], errors: [] };
}

function textOf(node: ReactTestRenderer['root'] | string): string {
  return typeof node === 'string' ? node : node.children.map((child) => textOf(child as ReactTestRenderer['root'] | string)).join('');
}

describe('Analysis window', () => {
  it.each(['UTC', 'Asia/Tokyo'])('renders both read clocks in %s', async (timezone) => {
    const generatedAt = '2026-07-01T00:30:00Z';
    vi.setSystemTime(new Date(generatedAt));
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend, 'analysisSource').mockResolvedValue('all');
    vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [], diagnostics: [] });
    vi.spyOn(backend, 'analysisReport').mockResolvedValue({
      ...analysisReport(0), since: '2026-07-01', until: '2026-07-01', timezone, generated_at: generatedAt,
    });
    const expected = new Intl.DateTimeFormat(getLocale(), {
      timeZone: timezone, hour: '2-digit', minute: '2-digit',
    }).format(new Date(generatedAt));
    const normalize = (value: string) => value.replace(/[\u00a0\u202f]/g, ' ');
    let renderer!: ReactTestRenderer;
    try {
      await act(async () => { renderer = create(createElement(AnalysisApp)); });
      const daily = textOf(renderer.root.findByProps({ className: 'workspace-daily-title' }));
      const footer = textOf(renderer.root.findByProps({ className: 'analysis-footer' }));
      expect(normalize(daily)).toContain(normalize(`As of ${expected} · ${timezone}`));
      expect(normalize(footer)).toContain(normalize(`Last read ${expected} · ${timezone}`));
    } finally {
      await act(async () => renderer?.unmount());
    }
  });

  it('renders the overview when the backend reports the local timezone', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend, 'analysisSource').mockResolvedValue('all');
    vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [], diagnostics: [] });
    vi.spyOn(backend, 'analysisReport').mockResolvedValue({ ...analysisReport(120), timezone: 'local' });
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(AnalysisApp)); });
    expect(renderer.root.findByType('main')).toBeDefined();
    await act(async () => renderer.unmount());
  });

  it('shows real model rows for sources without project support and preserves raw token totals', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend, 'analysisSource').mockResolvedValue('codex');
    vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [{ name: 'codex', display_name: 'Codex', has_projects: false, has_cache_read: true }], diagnostics: [] });
    const report = analysisReport(120);
    report.summaries[0].source = 'codex';
    report.summaries[0].summary.models = [{ ...analysisSession.metrics, model: 'test-model' }];
    vi.spyOn(backend, 'analysisReport').mockResolvedValue(report);
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(AnalysisApp)); });
    await act(async () => renderer.root.findAllByType('button').find((button) => button.children.includes('Usage details'))!.props.onClick());
    await act(async () => renderer.root.findAllByType('button').find((button) => button.children.includes('Models'))!.props.onClick());
    expect(renderer.root.findAllByType('td').some((cell) => cell.children.includes('test-model'))).toBe(true);
    expect(renderer.root.findAllByType('td').some((cell) => cell.children.includes('120'))).toBe(true);
    expect(backend.analysisReport).toHaveBeenCalledWith('codex', 'last_30_days', { model: null, project: null, since: null, until: null }, expect.any(AbortSignal), expect.any(Function));
    // The subscription value section reads the unfiltered calendar month after the main scan.
    expect(backend.analysisReport).toHaveBeenLastCalledWith('all', 'this_month', { model: null, project: null, since: null, until: null }, expect.any(AbortSignal));
    await act(async () => renderer.root.findByProps({ 'aria-label': 'Search usage' }).props.onChange({ target: { value: 'no match' } }));
    expect(JSON.stringify(renderer.toJSON())).toContain('No matching models');
    await act(async () => renderer.unmount());
  });
  it('navigates quota and settings inside the workspace while retaining the provider owner', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend, 'analysisSource').mockResolvedValue('all');
    vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [], diagnostics: [] });
    const read = vi.spyOn(backend, 'analysisReport').mockResolvedValue(analysisReport(120));
    const popup = vi.spyOn(backend, 'openQuotaPopover');
    const select = vi.fn();
    const mounted = vi.fn();
    function ProviderOwner() { mounted(); return createElement('div', { 'data-provider-owner': true }, 'Account details'); }
    const content = createElement(ProviderOwner);
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(AnalysisApp, { providerContent: content, providerView: 'all', onProviderView: select })); });
    const initialReads = read.mock.calls.length;
    const click = (label: string) => renderer.root.findAllByType('button').find((button) => button.children.includes(label))!.props.onClick();
    await act(async () => click('Subscription quota'));
    expect(renderer.root.findByType('h1').children).toEqual(['Subscription quota']);
    expect(select).toHaveBeenLastCalledWith('all');
    await act(async () => click('Settings'));
    expect(select).toHaveBeenLastCalledWith('settings');
    expect(renderer.root.findByProps({ className: 'analysis-provider-content' }).props.hidden).toBe(false);
    expect(read).toHaveBeenCalledTimes(initialReads);
    expect(popup).not.toHaveBeenCalled();
    expect(mounted).toHaveBeenCalledTimes(1);
    await act(async () => renderer.update(createElement(AnalysisApp, { providerContent: content, providerView: 'codex', onProviderView: select })));
    expect(renderer.root.findByType('h1').children).toEqual(['Subscription quota']);
    await act(async () => renderer.unmount());
  });
  it('keeps the tray footer on Refresh and Dashboard without a usage-analysis launch row', async () => {
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(ActionButtons, { onRefresh: vi.fn(), onDashboard: vi.fn(), onSettings: vi.fn(), onQuit: vi.fn(), loading: false })); });
    const html = JSON.stringify(renderer.toJSON());
    expect(html).toContain('Provider dashboard');
    expect(html).not.toContain('Usage analysis');
    expect(html).not.toContain('Usage analysis');
    expect(renderer.root.findAllByProps({ className: 'analysis-launch' })).toHaveLength(0);
    await act(async () => renderer.unmount());
  });
  it('distinguishes reference prices, lower bounds and unknown costs without rounding tiny usage to zero', () => {
    const metrics = { ...analysisSession.metrics, cost: 0.0006, cost_kind: 'real', pricing_source: 'fallback' };
    expect(analysisCostLabel(metrics)).toContain('≈');
    expect(analysisCostLabel(metrics)).toContain('0.0006');
    expect(analysisCostLabel({ ...metrics, cost: null })).toBe('—');
    expect(analysisCostLabel({ ...metrics, api_equivalent_cost_coverage: { percent: 50, cost_is_lower_bound: true } })).toContain('≥');
    expect(analysisCostLabel({ ...metrics, pricing_source: 'recorded' })).not.toContain('≈');
  });
  it('resumes automatic refresh after returning from a pending scan to a fresh cached range', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn(), setInterval, clearInterval });
    vi.stubGlobal('document', { hidden: false, documentElement: {} });
    vi.spyOn(backend, 'analysisSource').mockResolvedValue('all');
    vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [], diagnostics: [] });
    let finishToday!: (result: AnalysisReport) => void;
    const read = vi.spyOn(backend, 'analysisReport').mockImplementation((_source, range) =>
      range === 'today' ? new Promise((resolve) => { finishToday = resolve; })
        : Promise.resolve({ ...analysisReport(120), generated_at: new Date().toISOString() }));
    const rangeReads = () => read.mock.calls.filter(([, range]) => range === 'last_30_days').length;
    let renderer!: ReactTestRenderer;
    try {
      await act(async () => { renderer = create(createElement(AnalysisApp)); });
      const clickRange = (label: string) => renderer.root.findAllByType('button').find((button) => button.children.includes(label))!.props.onClick();
      await act(async () => clickRange('Today'));
      await act(async () => clickRange('30 days'));
      expect(read.mock.calls.find(([, range]) => range === 'today')?.[3]?.aborted).toBe(true);
      await act(async () => finishToday(analysisReport(999)));
      expect(rangeReads()).toBe(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect(rangeReads()).toBe(2);
    } finally {
      await act(async () => renderer?.unmount());
    }
  });

  it('ignores older range results and never starts provider polling', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend, 'analysisSource').mockResolvedValue('claude');
    vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [{ name: 'claude', display_name: 'Claude Code', has_projects: true, has_cache_read: true }], diagnostics: [] });
    let finishWeek!: (value: AnalysisReport) => void;
    vi.spyOn(backend, 'analysisReport').mockImplementation((_source, range) => range === 'last_30_days'
      ? new Promise((resolve) => { finishWeek = resolve; }) : Promise.resolve(analysisReport(222)));
    const quota = vi.spyOn(backend, 'getQuota');
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(AnalysisApp)); });
    await act(async () => { renderer.root.findAllByType('button').find((button) => button.children.includes('Today'))!.props.onClick(); });
    expect(JSON.stringify(renderer.toJSON())).toContain('222');
    await act(async () => finishWeek(analysisReport(999)));
    expect(JSON.stringify(renderer.toJSON())).not.toContain('999');
    expect(backend.getCostOverview).not.toHaveBeenCalled();
    expect(quota).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => renderer.unmount());
  });

  it('opens real recent sessions, filters projects, and preserves missing cache values', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend, 'analysisSource').mockResolvedValue('claude');
    vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [{ name: 'claude', display_name: 'Claude Code', has_projects: true, has_cache_read: true }], diagnostics: [] });
    const report = analysisReport(320);
    report.projects = [{ source_name: 'claude', display_name: 'Claude Code', session_titles_error: null, session_titles: { 'shared-id': { text: '真实来源标题', origin: 'source_title' } }, projects: [
      { project_path: '/work/one', project_name: 'one', session_count: 1, metrics: analysisSession.metrics, sessions: [analysisSession] },
      { project_path: '/work/two', project_name: 'two', session_count: 1, metrics: analysisSession.metrics, sessions: [{ ...analysisSession, session_id: 'other', output_speed: { status: 'unavailable', reason: 'no_timing' }, metrics: { ...analysisSession.metrics, tokens: { ...analysisSession.metrics.tokens, total_tokens: 200, cache_hit_rate: null } } }] },
    ] }];
    vi.spyOn(backend, 'analysisReport').mockResolvedValue(report);
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(AnalysisApp)); });
    const click = (label: string) => renderer.root.findAllByType('button').find((button) => button.children.includes(label))!.props.onClick();
    await act(async () => click('真实来源标题'));
    const detail = renderer.root.findByProps({ 'aria-label': 'Session details' });
    expect(JSON.stringify(detail.findByType('h3').children)).toContain('真实来源标题');
    expect(detail.findByType('code').children).toEqual(['shared-id']);
    const speed = JSON.stringify(detail.findAllByType('dl').map((list) => list.findAllByType('dd').map((dd) => dd.children)));
    expect(speed).toContain('42.3 tok/s');
    expect(speed).toContain('3 responses');
    expect(detail.findAllByType('dt').flatMap((dt) => dt.children.filter((child) => typeof child === 'string'))).toContain('claude-opus-4-1');
    await act(async () => renderer.root.findByProps({ 'aria-label': 'Close session details' }).props.onClick());
    await act(async () => click('All sessions ↗'));
    expect(renderer.root.findByProps({ 'aria-label': 'Session sort order' })).toBeDefined();
    await act(async () => renderer.root.findByProps({ 'aria-label': 'Session sort order' }).props.onChange({ target: { value: 'tokens' } }));
    const body = renderer.root.findByType('tbody');
    expect(JSON.stringify(body.findAllByType('tr')[0].findAllByType('td').map((td) => td.children.filter((child) => typeof child === 'string')))).toContain('200');
    expect(body.findAllByType('tr')[0].findAllByType('td')[3].children).toEqual(['—']);
    // No measurable responses: the speed cell stays blank instead of reading 0.
    expect(body.findAllByType('tr')[0].findAllByType('td')[4].children).toEqual(['—']);
    expect(body.findAllByType('tr')[1].findAllByType('td')[4].children).toEqual(['42.3 tok/s']);
    await act(async () => renderer.root.findByProps({ 'aria-label': 'Filter session projects' }).props.onChange({ target: { value: '/work/one' } }));
    expect(renderer.root.findAllByType('tbody')[0].findAllByType('tr')).toHaveLength(1);
    await act(async () => renderer.unmount());
  });

  it('keeps an SDK-provided Windows Claude title and exact file path together in usage details', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend, 'analysisSource').mockResolvedValue('claude');
    vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [{ name: 'claude', display_name: 'Claude Code', has_projects: true, has_cache_read: true }], diagnostics: [] });
    const projectPath = String.raw`D:\work\中文项目`;
    const sourcePath = String.raw`C:\Users\fixture\.claude\projects\D--work----\windows-session.jsonl`;
    const session = { ...analysisSession, session_id: 'windows-session', source_paths: [sourcePath] };
    const title = 'Windows 验收会话标题';
    const report = analysisReport(120);
    report.projects = [{
      source_name: 'claude', display_name: 'Claude Code', session_titles_error: null,
      session_titles: { [session.session_id]: { text: title, origin: 'source_title' } },
      projects: [{ project_path: projectPath, project_name: '中文项目', session_count: 1, metrics: session.metrics, sessions: [session] }],
    }];
    vi.spyOn(backend, 'analysisReport').mockResolvedValue(report);
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(AnalysisApp)); });
    const openSession = renderer.root.findByProps({ className: 'workspace-session-link' });
    expect(textOf(openSession)).toBe(title);
    await act(async () => openSession.props.onClick());
    const detail = renderer.root.findByProps({ 'aria-label': 'Session details' });
    expect(textOf(detail.findByType('h3'))).toBe(title);
    expect(textOf(detail.findByProps({ className: 'analysis-path' }))).toBe(sourcePath);
    await act(async () => renderer.unmount());
  });

  it('selects a day in place before explicitly drilling into its history', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend, 'analysisSource').mockResolvedValue('claude');
    vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [], diagnostics: [] });
    const report = analysisReport(120);
    report.history = [{ source_name: 'claude', display_name: 'Claude', currency: 'USD', points: ['2026-09-01', '2026-09-02'].map((date) => ({ ...analysisSession.metrics, date, cost_status: 'known', records: 1 })) }];
    const read = vi.spyOn(backend, 'analysisReport').mockResolvedValue(report);
    const changeTheme = vi.fn();
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(AnalysisApp, { theme: 'light', onThemeChange: changeTheme })); });
    await act(async () => renderer.root.findByProps({ 'aria-label': 'Toggle light / dark theme' }).props.onClick());
    expect(changeTheme).toHaveBeenCalledWith('dark');
    expect(renderer.root.findByProps({ 'aria-label': '2026-09-02 usage summary' })).toBeDefined();
    const initialReads = read.mock.calls.length;
    await act(async () => renderer.root.findByProps({ 'aria-label': '2026-09-01 · 120 Tokens' }).props.onClick());
    expect(read).toHaveBeenCalledTimes(initialReads);
    const summary = renderer.root.findByProps({ 'aria-label': '2026-09-01 usage summary' });
    expect(textOf(summary)).toContain('Back to latest date');
    await act(async () => summary.findAllByType('button').find((button) => button.children.includes('View day details →'))!.props.onClick());
    expect(backend.analysisReport).toHaveBeenLastCalledWith('claude', 'last_30_days', { model: null, project: null, since: '2026-09-01', until: '2026-09-01' }, expect.any(AbortSignal), expect.any(Function));
    expect(renderer.root.findAllByType('tbody')[0].findAllByType('tr')).toHaveLength(1);
    expect(renderer.root.findAllByType('tbody')[0].findAllByType('td')[0].children[0]).toBe('2026-09-01');
    await act(async () => renderer.root.findAllByType('button').find((button) => button.children.includes('Clear selected date ×'))!.props.onClick());
    expect(renderer.root.findAllByType('tbody')[0].findAllByType('tr')).toHaveLength(2);
    await act(async () => renderer.unmount());
  });

  it('keeps partial daily API-equivalent cost distinct from zero spend', () => {
    const report = analysisReport(120);
    report.history = [
      { source_name: 'codex', display_name: 'Codex', currency: 'USD', points: [{ ...analysisSession.metrics, date: '2026-09-02', cost: 1, cost_usd: 1, cost_status: 'known', records: 2 }] },
      { source_name: 'claude', display_name: 'Claude', currency: 'USD', points: [{ ...analysisSession.metrics, date: '2026-09-02', cost: null, cost_usd: null, cost_status: 'unknown', records: 1 }, { ...analysisSession.metrics, date: '2026-09-01', cost: null, cost_usd: null, cost_status: 'unknown', records: 1 }] },
    ];
    const insight = dailyInsight(report, '2026-09-02');
    expect(insight.costLabel).toBe('≥ $1.00');
    expect(insight.costStatus).toBe('partial');
    expect(insight.totalTokens).toBe(240);
    expect(insight.records).toBe(3);
    expect(dailyInsight(report, '2026-09-01')).toMatchObject({ costLabel: '—', costStatus: 'unknown', costUsd: null });
    expect(dailyInsight(report, '2026-08-31')).toMatchObject({ costLabel: '$0.00', costStatus: 'none', totalTokens: 0 });
  });

  it('renders the daily summary copy in English and Simplified Chinese', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend, 'analysisSource').mockResolvedValue('all');
    vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [], diagnostics: [] });
    const report = analysisReport(120);
    report.history = [
      { source_name: 'codex', display_name: 'Codex', currency: 'USD', points: [{ ...analysisSession.metrics, date: '2026-09-02', cost: 1, cost_usd: 1, cost_status: 'known', records: 2 }] },
      { source_name: 'claude', display_name: 'Claude', currency: 'USD', points: [{ ...analysisSession.metrics, date: '2026-09-02', cost: null, cost_usd: null, cost_status: 'unknown', records: 1 }] },
    ];
    vi.spyOn(backend, 'analysisReport').mockResolvedValue(report);
    let renderer!: ReactTestRenderer;
    try {
      await act(async () => { renderer = create(createElement(AnalysisApp)); });
      const en = textOf(renderer.root.findByProps({ 'aria-label': '2026-09-02 usage summary' }));
      for (const copy of ['API equivalent', '≥ $1.00', '3 records', 'Partially covered', 'Not a subscription bill', 'View day details →']) expect(en).toContain(copy);
      await act(async () => { setLanguagePreference('zh-CN'); });
      const zh = textOf(renderer.root.findByProps({ 'aria-label': '2026-09-02 用量摘要' }));
      for (const copy of ['API 等价', '≥ ', '3 条记录', '部分已覆盖', '不是订阅账单', '查看当天详情 →']) expect(zh).toContain(copy);
      expect(zh).not.toMatch(/Partially covered|Not a subscription bill/);
    } finally {
      await act(async () => { setLanguagePreference('en'); });
      await act(async () => renderer?.unmount());
    }
  });

  it.each([
    { usd: null, label: '—', malformed: 0 },
    { usd: 1.239, label: '≥ $1.23', malformed: 0 },
    { usd: 0.00000198, label: '≥ $0.000001', malformed: 0 },
    { usd: 1.239, label: '≥ $1.23', malformed: 2 },
    { usd: null, label: '—', malformed: 2 },
  ])('keeps workspace, preview and exports consistent for $usd with $malformed parse errors', async ({ usd, label, malformed }) => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend, 'analysisSource').mockResolvedValue('all');
    vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [], diagnostics: [] });
    const report = analysisReport(120);
    Object.assign(report.summaries[0].summary, {
      cost: usd, cost_usd: usd, parse_error_entries: malformed,
      ...(malformed ? { cost_kind: 'real', pricing_source: 'recorded' } : {}),
      api_equivalent_cost_coverage: malformed ? null : { percent: 50, cost_is_lower_bound: true },
    });
    vi.spyOn(backend, 'analysisReport').mockResolvedValue(report);
    const save = vi.spyOn(backend, 'saveAnalysisSummary').mockResolvedValue('synthetic-export');
    let renderer!: ReactTestRenderer;
    try {
      await act(async () => { renderer = create(createElement(AnalysisApp)); });
      const metrics = renderer.root.findByProps({ className: 'analysis-metrics' });
      expect(metrics.findAllByType('strong').map(textOf)).toContain(label);
      const click = async (title: string) => {
        const button = renderer.root.findAllByType('button').find((item) => textOf(item) === title)!;
        await act(async () => { button.props.onClick(); });
      };
      await click('Export summary');
      const preview = renderer.root.findByProps({ className: 'workspace-share-card' });
      expect(preview.findAllByType('p').map(textOf)).toContain(`${label} · Cost reference`);
      for (const [title, format] of [['Save JSON to Downloads', 'json'], ['Save image card (SVG)', 'svg']]) {
        await click(title);
        expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ cost_label: label, cost_usd: usd, cost_incomplete: true, data_incomplete: malformed > 0, malformed_records: malformed }), format);
      }
    } finally {
      await act(async () => renderer?.unmount());
    }
  });

  it('saves a private summary through native IPC and reports failed writes', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend, 'analysisSource').mockResolvedValue('claude');
    vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [], diagnostics: [] });
    vi.spyOn(backend, 'analysisReport').mockResolvedValue(analysisReport(120));
    const save = vi.spyOn(backend, 'saveAnalysisSummary').mockResolvedValueOnce('/Downloads/QuotaBar.json').mockRejectedValueOnce(new Error('Disk full'));
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(AnalysisApp)); });
    await act(async () => renderer.root.findAllByType('button').find((button) => button.children.includes('Export summary'))!.props.onClick());
    await act(async () => renderer.root.findByProps({ type: 'checkbox' }).props.onChange({ target: { checked: true } }));
    await act(async () => { renderer.root.findByProps({ className: 'workspace-primary' }).props.onClick(); await Promise.resolve(); });
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ total_tokens: 120, source: undefined, range: 'last_30_days', data_incomplete: false, malformed_records: 0 }), 'json');
    expect(JSON.stringify(renderer.root.findByProps({ role: 'status' }).children)).toContain('/Downloads/QuotaBar.json');
    await act(async () => { renderer.root.findByProps({ className: 'workspace-primary' }).props.onClick(); await Promise.resolve(); });
    expect(JSON.stringify(renderer.root.findByProps({ role: 'alert' }).children)).toContain('Could not save summary: Error: Disk full');
    await act(async () => renderer.unmount());
  });

  it('persists names across remounts, isolates sources, restores source metadata', async () => {
    localStorage.setItem('quotabar.session-title:["codex","shared-id"]', 'Codex only');
    const element = createElement(AnalysisSessionName, { source: 'claude', project: 'project', session: analysisSession, original: { text: 'Existing summary', origin: 'source_summary' } });
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(element); });
    await act(async () => renderer.root.findAllByType('button').find((button) => button.children.includes('Rename'))!.props.onClick());
    await act(async () => renderer.root.findByType('input').props.onChange({ target: { value: '手动名称 <b>text</b>' } }));
    await act(async () => renderer.root.findByType('form').props.onSubmit({ preventDefault: vi.fn() }));
    await act(async () => renderer.unmount());
    await act(async () => { renderer = create(element); });
    expect(renderer.root.findByType('h3').children).toEqual(['手动名称 <b>text</b>']);
    expect(renderer.root.findAllByType('b')).toHaveLength(0);
    expect(localStorage.getItem('quotabar.session-title:["codex","shared-id"]')).toBe('Codex only');
    await act(async () => renderer.root.findAllByType('button').find((button) => button.children.includes('Restore source name'))!.props.onClick());
    expect(renderer.root.findByType('h3').children).toEqual(['Existing summary']);
    expect(localStorage.getItem('quotabar.session-title:["claude","shared-id"]')).toBeNull();
    await act(async () => renderer.unmount());
  });

  it('preserves the original name and draft on storage failure', async () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('Storage full'); });
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(AnalysisSessionName, { source: 'claude', project: 'project', session: analysisSession, original: { text: 'Original', origin: 'source_title' } })); });
    await act(async () => renderer.root.findAllByType('button').find((button) => button.children.includes('Rename'))!.props.onClick());
    await act(async () => renderer.root.findByType('input').props.onChange({ target: { value: 'Unsaved' } }));
    await act(async () => renderer.root.findByType('form').props.onSubmit({ preventDefault: vi.fn() }));
    expect(renderer.root.findByType('h3').children).toEqual(['Original']);
    expect(renderer.root.findByType('input').props.value).toBe('Unsaved');
    expect(renderer.root.findByProps({ role: 'alert' }).children.join('')).toContain('Storage full');
    await act(async () => renderer.unmount());
  });
});


describe('workspace quota freshness', () => {
  it('shows the most constrained window and the stale-data error beside it', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend, 'analysisSource').mockResolvedValue('all');
    vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [], diagnostics: [] });
    vi.spyOn(backend, 'analysisReport').mockResolvedValue(analysisReport(120));
    const provider = { id: 'cursor' as const, label: 'Cursor', shortLabel: 'Cursor', initials: 'C', accent: '', connected: true, loading: false, usedPercent: 22, statusText: 'Connected', readState: { error: 'Service unavailable', readAt: Date.parse('2026-09-05T06:00:00Z') } };
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(AnalysisApp, { summaries: [provider], quotaWindows: [{ provider: 'cursor', providerLabel: 'Cursor', label: 'Cursor Models', usedPercent: 22 }, { provider: 'cursor', providerLabel: 'Cursor', label: 'Other Models', usedPercent: 100 }] })); });
    const card = renderer.root.findByProps({ className: 'workspace-quota-mini' });
    expect(JSON.stringify(card.findByType('strong').children)).toContain('0%');
    expect(JSON.stringify(card.findByProps({ role: 'alert' }).children)).toContain('Showing stale data');
    expect(JSON.stringify(card.findByProps({ role: 'alert' }).children)).toContain('Could not read quota');
    expect(JSON.stringify(card.findByProps({ role: 'alert' }).children)).not.toContain('Service unavailable');
    expect(card.findAllByType('small').some(node => node.children.join('').includes('Last successful read'))).toBe(true);
    await act(async () => renderer.unmount());
  });
});

describe('coherent workspace queries', () => {
  it('applies exact model and project filters without changing the page and reuses the report across views', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn(), setInterval, clearInterval });
    vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend, 'analysisSource').mockResolvedValue('codex');
    vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [], diagnostics: [] });
    const read = vi.spyOn(backend, 'analysisReport').mockImplementation(async (_source, _range, query) => ({ ...analysisReport(query.project ? 123 : query.model ? 456 : 999), available_models: ['gpt-5', 'gpt-5-mini'], available_projects: ['/work/app', '/work/app-extra'] }));
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(AnalysisApp)); });
    await act(async () => renderer.root.findByProps({ 'aria-label': 'Filter models' }).props.onChange({ target: { value: 'gpt-5' } }));
    expect(read).toHaveBeenLastCalledWith('codex', 'last_30_days', { model: 'gpt-5', project: null, since: null, until: null }, expect.any(AbortSignal), expect.any(Function));
    expect(renderer.root.findByType('h1').children).toEqual(['Quota usage']);
    expect(JSON.stringify(renderer.toJSON())).toContain('456');
    await act(async () => renderer.root.findByProps({ 'aria-label': 'Filter projects' }).props.onClick());
    await act(async () => renderer.root.findByProps({ title: '/work/app' }).props.onClick());
    expect(read).toHaveBeenLastCalledWith('codex', 'last_30_days', { model: 'gpt-5', project: '/work/app', since: null, until: null }, expect.any(AbortSignal), expect.any(Function));
    expect(JSON.stringify(renderer.toJSON())).toContain('123');
    const count = read.mock.calls.length;
    await act(async () => renderer.root.findAllByType('button').find((button) => button.children.includes('Usage details'))!.props.onClick());
    expect(read).toHaveBeenCalledTimes(count);
    expect(renderer.root.findByProps({ 'aria-label': 'Filter projects' }).props.title).toBe('/work/app');
    await act(async () => renderer.unmount());
  });

  it('keeps same-scope data during refresh and labels it stale on failure', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend, 'analysisSource').mockResolvedValue('claude');
    vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [], diagnostics: [] });
    let reject!: (reason: Error) => void;
    // Route by range: the subscription value month read must not consume the workspace refresh response.
    let workspaceReads = 0;
    vi.spyOn(backend, 'analysisReport').mockImplementation((_source, range) => {
      if (range === 'this_month') return Promise.resolve(analysisReport(0));
      return workspaceReads++ === 0 ? Promise.resolve(analysisReport(321)) : new Promise((_resolve, fail) => { reject = fail; });
    });
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(AnalysisApp)); });
    await act(async () => renderer.root.findByProps({ 'aria-label': 'Refresh' }).props.onClick());
    expect(JSON.stringify(renderer.toJSON())).toContain('321');
    expect(JSON.stringify(renderer.toJSON())).toContain('Showing previous results');
    await act(async () => reject(new Error('Unreadable records')));
    expect(JSON.stringify(renderer.toJSON())).toContain('321');
    expect(JSON.stringify(renderer.toJSON())).toContain('Refresh failed; showing stale data.');
    expect(JSON.stringify(renderer.toJSON())).toContain('Unreadable records');
    await act(async () => renderer.unmount());
  });
});


describe('startup snapshot display', () => {
  it('paints a saved report before fresh aggregation completes, then replaces it', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend,'analysisSource').mockResolvedValue('all');
    vi.spyOn(backend,'analysisCatalog').mockResolvedValue({sources:[],diagnostics:[]});
    vi.mocked(backend.cachedAnalysisReport).mockResolvedValue(analysisReport(321));
    let finish!: (value:AnalysisReport)=>void;
    vi.spyOn(backend,'analysisReport').mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
    let renderer!:ReactTestRenderer;
    await act(async()=>{renderer=create(createElement(AnalysisApp));});
    expect(JSON.stringify(renderer.toJSON())).toContain('321');
    expect(JSON.stringify(renderer.toJSON())).toContain('Showing previous results');
    expect(renderer.root.findAllByProps({className:'workspace-loading'})).toHaveLength(0);
    await act(async()=>finish(analysisReport(654)));
    expect(JSON.stringify(renderer.toJSON())).toContain('654');
    expect(JSON.stringify(renderer.toJSON())).not.toContain('Showing previous results');
    await act(async()=>renderer.unmount());
  });
  it('never lets a late snapshot overwrite the fresh report', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend,'analysisSource').mockResolvedValue('all');
    vi.spyOn(backend,'analysisCatalog').mockResolvedValue({sources:[],diagnostics:[]});
    let old!: (value:AnalysisReport)=>void;
    vi.mocked(backend.cachedAnalysisReport).mockImplementation(()=>new Promise(resolve=>{old=resolve;}));
    vi.spyOn(backend,'analysisReport').mockResolvedValue(analysisReport(654));
    let renderer!:ReactTestRenderer;
    await act(async()=>{renderer=create(createElement(AnalysisApp));});
    await act(async()=>old(analysisReport(321)));
    expect(JSON.stringify(renderer.toJSON())).toContain('654');
    expect(JSON.stringify(renderer.toJSON())).not.toContain('321');
    await act(async()=>renderer.unmount());
  });

  it('shows a loading skeleton without invented indexing progress when no saved report exists', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend,'analysisSource').mockResolvedValue('all');
    vi.spyOn(backend,'analysisCatalog').mockResolvedValue({sources:[],diagnostics:[]});
    vi.spyOn(backend,'analysisReport').mockImplementation(()=>new Promise(()=>{}));
    let renderer!:ReactTestRenderer;
    await act(async()=>{renderer=create(createElement(AnalysisApp));});
    expect(renderer.root.findByProps({className:'workspace-loading'}).props['aria-busy']).toBe(true);
    expect(JSON.stringify(renderer.toJSON())).not.toContain('Building the initial index');
    await act(async()=>renderer.unmount());
  });

});


describe('history cost completeness presentation', () => {
  it('distinguishes unknown, actual zero and a partially priced total', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.spyOn(backend, 'analysisSource').mockResolvedValue('all');
    vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [], diagnostics: [] });
    const report = analysisReport(120);
    report.until = '2026-09-03';
    const point = (date: string, cost: number | null) => ({ date, tokens: { total_tokens: 120 }, cost, cost_usd: cost, cost_status: cost === null ? 'unknown' : 'known', cost_kind: 'real', pricing_source: 'recorded', api_equivalent_cost_coverage: null, records: 1 });
    report.history = [
      { source_name: 'claude', display_name: 'Claude', currency: 'USD', points: [point('2026-09-01', null), point('2026-09-02', 0), point('2026-09-03', 2)] },
      { source_name: 'codex', display_name: 'Codex', currency: 'USD', points: [point('2026-09-03', null)] },
    ];
    vi.spyOn(backend, 'analysisReport').mockResolvedValue(report);
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(AnalysisApp)); });
    await act(async () => renderer.root.findAllByType('button').find((button) => button.children.includes('Cost'))!.props.onClick());
    const labels = renderer.root.findByProps({ 'aria-label': 'Daily usage trend' }).findAllByType('button').map((button) => button.props['aria-label']);
    expect(labels[0]).toBe('2026-09-01 · Unknown cost');
    expect(labels[1]).toBe('2026-09-02 · $0.00 USD cost reference');
    expect(labels[2]).toBe('2026-09-03 · ≥ $2.00 USD cost reference · Incomplete pricing');
    await act(async () => renderer.unmount());
  });
});


it('keeps a failed source or malformed read unknown even on an empty day', () => {
  const report = analysisReport(0);
  report.errors = ['codex · permission denied'];
  expect(dailyInsight(report, '2026-09-02')).toMatchObject({ costUsd: null, costStatus: 'unknown', incomplete: true, readIncomplete: true });
  report.errors = [];
  report.summaries[0].summary.parse_error_entries = 1;
  expect(dailyInsight(report, '2026-09-02').costLabel).toBe('—');
});

it('marks known daily amounts as partial when another source failed', () => {
  const report = analysisReport(120);
  report.history = [{ source_name: 'claude', display_name: 'Claude', currency: 'USD', points: [{ ...analysisSession.metrics, date: '2026-09-02', cost_status: 'known', records: 1 }] }];
  report.errors = ['codex · read failed'];
  expect(dailyInsight(report, '2026-09-02')).toMatchObject({ costLabel: '≥ $1.00', costStatus: 'partial' });
});

it('does not describe a failed empty day as having no records', async () => {
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.spyOn(backend, 'analysisSource').mockResolvedValue('all');
  vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [], diagnostics: [] });
  const report = analysisReport(0);
  report.errors = ['codex · permission denied'];
  vi.spyOn(backend, 'analysisReport').mockResolvedValue(report);
  let renderer!: ReactTestRenderer;
  await act(async () => { renderer = create(createElement(AnalysisApp)); });
  const daily = renderer.root.findByProps({ 'aria-label': '2026-09-02 usage summary' });
  expect(textOf(daily)).toContain('Usage for this day is incomplete.');
  expect(textOf(daily)).not.toContain('No local usage records');
  await act(async () => renderer.unmount());
});

it('shows SDK source locations and an explicit unavailable state', async () => {
  let renderer!: ReactTestRenderer;
  await act(async () => { renderer = create(createElement(SessionSourceEvidence, { session: { ...analysisSession, source_paths: ['/logs/one.jsonl', '/logs/two.jsonl'] } })); });
  expect(JSON.stringify(renderer.toJSON())).toContain('/logs/one.jsonl');
  expect(JSON.stringify(renderer.toJSON())).toContain('/logs/two.jsonl');
  await act(async () => { renderer.update(createElement(SessionSourceEvidence, { session: analysisSession })); });
  expect(JSON.stringify(renderer.toJSON())).toContain('did not provide a file location');
  await act(async () => renderer.unmount());
});


it('labels failed source diagnostics as read failures', async () => {
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.spyOn(backend, 'analysisSource').mockResolvedValue('all');
  vi.spyOn(backend, 'analysisCatalog').mockResolvedValue({ sources: [], diagnostics: [{ name: 'codex', display_name: 'Codex', status: 'error', files: 0, detail: 'Cannot read sessions', setup: 'Check permissions' }] });
  vi.spyOn(backend, 'analysisReport').mockResolvedValue(analysisReport(0));
  let renderer!: ReactTestRenderer;
  await act(async () => { renderer = create(createElement(AnalysisApp)); });
  await act(async () => renderer.root.findAllByType('button').find(button => button.children.includes('Data sources'))!.props.onClick());
  const state = renderer.root.findByProps({ className: 'analysis-status error' });
  expect(state.children).toEqual(['Read failed']);
  await act(async () => renderer.unmount());
});
