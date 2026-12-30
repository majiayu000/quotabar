import ProjectPicker, { projectLabel } from './ProjectPicker';
import { formatResetTime, remainingPercent, getRemainingProgressStyle } from '../utils/quota_format';
import { localizeLabel, message, renderText, type DisplayText, getLocale, t } from '../i18n';
import { useLocale } from '../i18n/react';
import { useEffect, useState, useId, useRef, useMemo, type ReactNode } from 'react';
import { listen } from '@tauri-apps/api/event';
import { isMacOSPlatform } from '../services/app_state';
import { backend, hasTauriBackend, type AnalysisCatalog, type AnalysisMetrics, type AnalysisRange, type AnalysisReport, type AnalysisSession, type AnalysisSpeed, type AnalysisTitle, type AnalysisView } from '../services/backend';
import { getSavedTheme, saveTheme } from '../services/app_state';
import { quotaWindowKey, sortMostConstrained } from '../services/provider_summary';
import type { AppViewName } from '../services/provider_summary';
import type { ThemeName } from './ThemeSelector';
import '../styles/views.css';
import type { ProviderSummary, QuotaWindowSummary } from '../services/provider_summary';
import type { TrayServiceName } from '../services/tray_visibility';
import { formatEventTime } from '../services/event_log';
import SmartTip from './SmartTip';
import { getHighUsageTip } from '../services/detail_helpers';
import ProviderSetup from './ProviderSetup';
import { SERVICE_META } from '../services/service_meta';
import CostSummarySection from './CostSummarySection';
import ProviderIcon from './ProviderIcon';
import QuotaRecovery, { quotaRecovery, useQuotaCooldown } from './QuotaRecovery';
import ResetTimeline from './ResetTimeline';
import { calendarDays, HourlyPlot, PeriodComparison, TokenComposition, UsageActivity } from './UsageExtras';
import { defaultPanelSections, type PanelSectionVisibility } from '../services/panel_sections';
import { SubscriptionValueSection, useSubscriptionValueReport, valuePeriodLabel, type ValueMonth } from './SubscriptionValue';
import { usePlanPrices } from '../hooks/use_plan_prices';
import { buildValueExport, displayAmount, renderValueCardSvg, subscriptionValueRows, withPrefix, type ValuePrefix } from '../services/subscription_value';

// Log-backed CostSource values only. Grok and Antigravity are not merged here.
const ALL_COST_SOURCES = ['claude', 'codex', 'cursor'] as const;

type WorkspaceView = AnalysisView | 'quota' | 'settings';
const ANALYSIS_VIEWS: () => [WorkspaceView, string, string][] = () => ([
  ['overview', t("Quota usage"), '◫'], ['quota', t("Subscription quota"), '◴'], ['usage', t("Usage details"), '▤'], ['history', t("History"), '↗'], ['sources', t("Data sources"), '⊙'], ['settings', t("Settings"), '⚙'],
]);
const ANALYSIS_RANGES: () => [AnalysisRange, string][] = () => ([['today', t("Today")], ['last_7_days', t("7 days")], ['last_30_days', t("30 days")]]);
const number = (value: number) => new Intl.NumberFormat(getLocale()).format(value);
const compactNumber = (value: number) => new Intl.NumberFormat(getLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(value);
const sourceColor = (source: string) => ({ codex: 'var(--a-blue)', claude: 'var(--a-clay)', cursor: 'var(--a-teal)', grok: '#8874b5', antigravity: '#ba935b', gemini: '#5380ba', opencode: '#899767' } as Record<string, string>)[source] ?? 'var(--a-slate)';
const SIDEBAR_COLLAPSED_KEY = 'quotabar.workspace-sidebar-collapsed';
function readSidebarCollapsed() {
  try { return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1'; } catch { return false; }
}
function writeSidebarCollapsed(collapsed: boolean) {
  try { localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0'); } catch { /* per-viewer convenience only */ }
}
function SourceIcon({ source }: { source: string }) {
  return ['claude', 'codex', 'cursor', 'grok', 'antigravity'].includes(source) ? <ProviderIcon service={source as TrayServiceName} /> : <span>{source.slice(0, 2).toUpperCase()}</span>;
}
function WorkspaceIcon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    quota: 'M4 18a9 9 0 1 1 16 0 M12 13l5-5 M7 21h10',
    usage: 'M4 3h16v18H4z M8 7h8 M8 11h8 M8 15h5',
    history: 'M3 3v18h18 M6 15l5-5 4 3 6-8',
    sources: 'M12 3l9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',
    settings: 'M4 7h16 M4 17h16 M9 4v6 M15 14v6',
    theme: 'M20 14A9 9 0 0 1 10 4a9 9 0 1 0 10 10',
    refresh: 'M20 7v5h-5 M4 17v-5h5 M5 8a8 8 0 0 1 13-3l2 3 M4 16l2 3a8 8 0 0 0 13-3',
    share: 'M12 15V3 M8 7l4-4 4 4 M5 12v9h14v-9',
    shield: 'M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6z M8 12l3 3 5-6',
    sidebar: 'M4 4h16v16H4z M9.5 4v16 M6.5 8h1 M6.5 11h1',
    back: 'M19 12H5 M11 6l-6 6 6 6',
    forward: 'M5 12h14 M13 6l6 6-6 6',
  };
  return <svg className="workspace-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>;
}
function money(value: number | null, currency = 'USD', prefix: ValuePrefix = ''): string {
  if (value === null) return '—';
  const digits = value !== 0 && Math.abs(value) < 0.01 ? 6 : 2;
  const amount = displayAmount(value, prefix, 10 ** digits);
  const formatted = new Intl.NumberFormat(getLocale(), {
    style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: digits,
  }).format(amount === 0 ? 0 : amount);
  return withPrefix(prefix, formatted);
}

export function analysisSummaryCost(costs: Array<number | null>, incomplete: boolean, estimated: boolean) {
  const known = costs.filter((cost): cost is number => cost !== null);
  const usd = known.length ? known.reduce((sum, value) => sum + value, 0) : null;
  return { usd, label: money(usd, 'USD', incomplete ? '≥' : estimated ? '≈' : '') };
}
export function analysisCostLabel(metrics: Omit<AnalysisMetrics, 'tokens' | 'cost_usd'>) {
  const prefix = metrics.api_equivalent_cost_coverage?.cost_is_lower_bound ? '≥' : metrics.cost_kind === 'real' && metrics.pricing_source === 'recorded' ? '' : '≈';
  return money(metrics.cost, metrics.currency, prefix);
}

function readSessionName(key: string) {
  try { return { title: localStorage.getItem(key), error: null as string | null }; }
  catch (error) { return { title: null, error: t("Could not read the custom name: {p0}", { p0: String(error) }) }; }
}

export function AnalysisSessionName({ source, project, session, original, onNameChange }: {
  source: string; project: string; session: AnalysisSession; original?: AnalysisTitle; onNameChange?: () => void;
}) {
  useLocale();
  const key = `quotabar.session-title:${JSON.stringify([source, session.session_id])}`;
  const [saved, setSaved] = useState(() => readSessionName(key));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const label = saved.title ?? original?.text ?? `${project} · ${new Date(session.first_timestamp).toLocaleString(getLocale())} · ${session.session_id.slice(0, 8)}`;
  function save(value: string | null) {
    try {
      if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
      setSaved({ title: value, error: null }); setError(null); setEditing(false); onNameChange?.();
    } catch (reason) { setError(t("Could not save; the original name was kept: {p0}", { p0: String(reason) })); }
  }
  return <div className="analysis-session-name">
    <h3>{label}</h3>
    <small>{saved.title !== null ? t("Custom name") : original?.origin === 'source_title' ? t("Source title") : original ? t("Source summary") : t("Project and session ID")}</small>
    <code>{session.session_id}</code>
    {saved.error ? <p role="alert">{saved.error} <button onClick={() => setSaved(readSessionName(key))}>{t("Retry reading")}</button></p> : editing ?
      <form onSubmit={(event) => { event.preventDefault(); if (!draft.trim()) { setError(t("Enter a name or cancel the change.")); return; } save(draft.trim()); }}>
        <label htmlFor={inputId}>{t("Session name")}</label><input autoFocus id={inputId} value={draft} onChange={(event) => setDraft(event.target.value)} />
        <small>{t("Saved only in QuotaBar on this device; source records and usage stay unchanged.")}</small>
        <div className="analysis-actions"><button type="submit">{t("Save name")}</button><button type="button" onClick={() => { setEditing(false); setError(null); }}>{t("Cancel")}</button></div>
      </form> : <div className="analysis-actions"><button onClick={() => { setDraft(saved.title ?? original?.text ?? ''); setError(null); setEditing(true); }}>{t("Rename")}</button>{saved.title !== null && <button onClick={() => save(null)}>{t("Restore source name")}</button>}</div>}
    {error && <p role="alert">{localizeLabel(error)}</p>}
  </div>;
}

const speedLabel = (value: number) => `${value.toFixed(1)} tok/s`;
const sessionSpeedLabel = (speed: AnalysisSpeed) => speed.status === 'measured' ? speedLabel(speed.median_tokens_per_second) : '—';
const unavailableSpeedReason = (speed: AnalysisSpeed) => speed.status === 'unavailable' && speed.reason === 'unsupported_source' ? t("This source does not record per-response timing.") : t("No speed records for this session.");

// WKWebView on macOS 13 and older predates the Popover API (Safari 17). There `popover` is an unknown attribute and
// showPopover() is undefined, so the tooltip is toggled through `hidden` instead of throwing into the fatal surface.
const hasPopoverApi = () => typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.showPopover === 'function';

function OutputSpeedHint() {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const tooltip = useRef<HTMLSpanElement>(null);
  const native = hasPopoverApi();
  const toggle = (open: boolean) => {
    if (!tooltip.current) return;
    if (!native) tooltip.current.hidden = !open;
    else if (open) tooltip.current.showPopover();
    else tooltip.current.hidePopover();
  };
  const show = () => {
    if (!trigger.current || !tooltip.current) return;
    const anchor = trigger.current.getBoundingClientRect();
    toggle(true);
    const box = tooltip.current.getBoundingClientRect();
    // Outside the top layer the transformed session dialog clips fixed boxes and becomes their origin: stay inside it.
    const frame = (native ? null : tooltip.current.closest('dialog'))?.getBoundingClientRect() ?? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    const left = Math.max(frame.left + 8, Math.min(anchor.right - box.width, frame.right - box.width - 8));
    const top = anchor.bottom + box.height + 8 < frame.bottom ? anchor.bottom + 6 : Math.max(frame.top + 8, anchor.top - box.height - 6);
    const place = (x: number, y: number) => Object.assign(tooltip.current!.style, { left: `${x}px`, top: `${y}px` });
    place(left, top);
    if (!native) { const placed = tooltip.current.getBoundingClientRect(); place(2 * left - placed.left, 2 * top - placed.top); }
  };
  return <span className="output-speed-hint" onMouseEnter={show} onMouseLeave={() => { if (document.activeElement !== trigger.current) toggle(false); }}>
    <button ref={trigger} type="button" className="output-speed-hint-trigger" aria-label={t("About output speed")} aria-describedby={id} onFocus={show} onBlur={() => toggle(false)} onClick={show}>!</button>
    <span ref={tooltip} id={id} role="tooltip" popover="auto" hidden={!native} className="output-speed-tooltip">{t("Speed is the median of tokens per second for each measured response. It includes time to first token and recorded reasoning tokens. Claude Code and Codex use different log timing, so this is not a direct model benchmark.")}</span>
  </span>;
}

export function SessionSpeedDetail({ speed }: { speed: AnalysisSpeed }) {
  return <>
    <dl className="workspace-detail-rows"><div><dt>{t("Output speed (median)")} <OutputSpeedHint /></dt><dd>{sessionSpeedLabel(speed)}</dd></div>
      {speed.status === 'measured' && speed.models.map((model) => <div key={model.model}><dt>{model.model}</dt><dd>{speedLabel(model.median_tokens_per_second)} · {t("{p0} responses", { p0: number(model.measured_responses) })}</dd></div>)}</dl>
    <p>{speed.status === 'measured' ? t("Measured {p0} responses; {p1} excluded because their timing or output is incomplete.", { p0: number(speed.measured_responses), p1: number(speed.excluded_responses) }) : unavailableSpeedReason(speed)}{" "}{t("Speed is output tokens divided by the time from the prompt or tool result to the response's last output, including time to first token.")}</p>
  </>;
}

export function SessionSourceEvidence({ session }: { session: AnalysisSession }) {
  useLocale();
  return <details><summary>{t("Original usage sources")}</summary>
    {session.source_paths?.length ? <ul>{session.source_paths.map(path => <li key={path}><code className="analysis-path">{path}</code></li>)}</ul>
      : <p>{t("The statistics SDK did not provide a file location for this session.")}</p>}
    <p>{t("Only files contributing usage in the selected range and filters are listed; transcripts stay local.")}</p>
  </details>;
}

function AnalysisProjects({ report, search }: { report: AnalysisReport; search: string; catalog: AnalysisCatalog | null }) {
  useLocale();
  const [selected, setSelected] = useState<{ source: string; path: string } | null>(null);
  const selectedGroup = report.projects.find((group) => group.source_name === selected?.source);
  const project = selectedGroup?.projects.find((item) => item.project_path === selected?.path);
  const rows = report.projects.flatMap((group) => group.projects.map((item) => ({ source: group.source_name, label: group.display_name, item })))
    .filter(({ item, label }) => `${item.project_name} ${item.project_path} ${label}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()))
    .sort((a, b) => b.item.metrics.tokens.total_tokens - a.item.metrics.tokens.total_tokens);
  const unsupported = report.projects.filter((group) => group.projects.some((project) => !project.project_path)).map((group) => ({ source: group.display_name }));
  return <>
    {unsupported.length > 0 && <p className="analysis-notice">{unsupported.map(({ source }) => source).join('、')} {t("Some records have no project and appear under “Unrecorded project”; their sessions are still available.")}</p>}
    {report.projects.filter((group) => group.session_titles_error).map((group) => <p role="alert" key={group.source_name}>{group.display_name} {t("Could not read titles:")}{" "}{group.session_titles_error}</p>)}
    <div className={`analysis-explorer ${project ? 'has-selection' : ''}`}>
      <section className="analysis-section"><header><h2>{t("Projects")}</h2><small>{rows.length} {t("items · Sorted by tokens")}</small></header>
        <div className="analysis-table-wrap"><table><thead><tr><th>{t("Name")}</th><th>{t("Sessions")}</th><th>Tokens</th><th>{t("Cost reference")}</th></tr></thead><tbody>
          {rows.map(({ source, label, item }) => <tr key={JSON.stringify([source, item.project_path])} className={source === selected?.source && item.project_path === selected?.path ? 'selected' : ''}>
            <td><button className="analysis-text-button" onClick={() => setSelected({ source, path: item.project_path })}>{item.project_name}</button><small>{label}</small></td>
            <td>{number(item.session_count)}</td><td>{number(item.metrics.tokens.total_tokens)}</td><td>{analysisCostLabel(item.metrics)}</td>
          </tr>)}
        </tbody></table></div>{rows.length === 0 && <p className="analysis-empty">{search ? t("No matching projects. Try clearing the search.") : t("No project records in this range.")}</p>}
      </section>
      {project && selectedGroup && <aside className="analysis-detail"><header><div><small>{selectedGroup.display_name}</small><h2>{project.project_name}</h2></div><button aria-label={t("Close project details")} onClick={() => setSelected(null)}>×</button></header>
        <p className="analysis-path">{project.project_path}</p><div className="analysis-mini-metrics"><div><small>Tokens</small><strong>{number(project.metrics.tokens.total_tokens)}</strong></div><div><small>{t("Cost reference")}</small><strong>{analysisCostLabel(project.metrics)}</strong></div></div>
        <h2 className="analysis-session-heading">{t("Sessions ·")}{" "}{project.session_count}</h2>
        {project.sessions.map((session) => <article className="analysis-session" key={JSON.stringify([selectedGroup.source_name, session.session_id])}>
          <AnalysisSessionName source={selectedGroup.source_name} project={project.project_name} session={session} original={selectedGroup.session_titles[session.session_id]} />
          <p>{new Date(session.last_timestamp).toLocaleString(getLocale())} {t("· Last active")}</p>
          <dl><div><dt>Tokens</dt><dd>{number(session.metrics.tokens.total_tokens)}</dd></div><div><dt>{t("Cost reference")}</dt><dd>{analysisCostLabel(session.metrics)}</dd></div></dl>
          <SessionSourceEvidence session={session} /><details><summary>{t("Cost basis")}</summary><p>{localizeLabel(session.metrics.cost_kind)} · {localizeLabel(session.metrics.pricing_source)}</p><p>{t("Estimates are not subscription bills.")}{session.metrics.api_equivalent_cost_coverage && t("Pricing coverage {p0}%", { p0: session.metrics.api_equivalent_cost_coverage.percent.toFixed(1) })}</p></details>
        </article>)}
      </aside>}
    </div>
  </>;
}

function AnalysisModels({ report, search }: { report: AnalysisReport; search: string }) {
  useLocale();
  const rows = report.summaries.flatMap(({ source, summary }) => summary.models.map((model) => ({ source, model })))
    .filter(({ source, model }) => `${source} ${model.model}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => b.model.tokens.total_tokens - a.model.tokens.total_tokens);
  return <section className="analysis-section"><header><h2>{t("Model usage")}</h2><small>{rows.length} {t("items · Sorted by tokens")}</small></header><div className="analysis-table-wrap"><table><thead><tr><th>{t("Model / source")}</th><th>Tokens</th><th>{t("Cache hit")}</th><th>{t("Cost reference")}</th></tr></thead><tbody>{rows.map(({ source, model }) => <tr key={JSON.stringify([source, model.model])}><td>{model.model}<small>{source}</small></td><td>{number(model.tokens.total_tokens)}</td><td>{model.tokens.cache_hit_rate === null ? '—' : `${model.tokens.cache_hit_rate.toFixed(1)}%`}</td><td>{analysisCostLabel(model)}</td></tr>)}</tbody></table></div>{rows.length === 0 && <p className="analysis-empty">{search ? t("No matching models.") : t("No model usage in this range.")}</p>}</section>;
}

export type DailyCostStatus = 'none' | 'partial' | 'unknown' | 'reference' | 'covered';
const DAILY_COST_STATUS: () => Record<DailyCostStatus, string> = () => ({ none: t("No usage"), partial: t("Partially covered"), unknown: t("Price unknown"), reference: t("Covered by reference prices"), covered: t("Covered") });

export function dailyInsight(report: AnalysisReport, date: string) {
  const sources = report.history.flatMap((group) => {
    const point = group.points.find((item) => item.date === date);
    return point ? [{ ...point, source: group.display_name, sourceId: group.source_name, currency: group.currency }] : [];
  });
  const totalTokens = sources.reduce((sum, item) => sum + item.tokens.total_tokens, 0);
  const records = sources.reduce((sum, item) => sum + item.records, 0);
  const knownCosts = sources.map((item) => item.cost_usd).filter((cost): cost is number => cost !== null);
  const readIncomplete = report.errors.length > 0 || report.summaries.some(row => row.summary.parse_error_entries > 0);
  const incomplete = readIncomplete || sources.some((item) => item.tokens.total_tokens > 0 && (item.cost_usd === null || item.cost_status !== 'known' || !!item.api_equivalent_cost_coverage?.cost_is_lower_bound));
  const estimated = sources.some((item) => item.cost_usd !== null && (item.cost_kind !== 'real' || item.pricing_source !== 'recorded'));
  // No local usage is an actual zero; usage without any known price stays unknown.
  const costUsd = knownCosts.length > 0 ? knownCosts.reduce((sum, cost) => sum + cost, 0) : totalTokens === 0 && !incomplete ? 0 : null;
  const costLabel = money(costUsd, 'USD', incomplete ? '≥' : estimated ? '≈' : '');
  const costStatus: DailyCostStatus = incomplete ? knownCosts.length > 0 ? 'partial' : 'unknown' : totalTokens === 0 ? 'none' : estimated ? 'reference' : 'covered';
  return { date, sources, totalTokens, records, costUsd, costLabel, costStatus, incomplete, readIncomplete };
}

function reportReadClock(report: Pick<AnalysisReport, 'generated_at' | 'timezone'>) {
  const options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
  if (report.timezone !== 'local') options.timeZone = report.timezone;
  try { return new Intl.DateTimeFormat(getLocale(), options).format(new Date(report.generated_at)); }
  catch { return '—'; }
}

function dateInTimezone(timezone: string) {
  const options: Intl.DateTimeFormatOptions = { year: 'numeric', month: '2-digit', day: '2-digit' };
  if (timezone !== 'local') options.timeZone = timezone;
  let parts: Intl.DateTimeFormatPart[];
  try { parts = new Intl.DateTimeFormat('en-US', options).formatToParts(new Date()); }
  catch { parts = new Intl.DateTimeFormat('en-US', { ...options, timeZone: undefined }).formatToParts(new Date()); }
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function DailyInsight({ report, date, today, resetLabel, onReset, onExplore }: { report: AnalysisReport; date: string; today: string; resetLabel?: string; onReset: () => void; onExplore: (date: string) => void }) {
  useLocale();
  const insight = dailyInsight(report, date);
  const isToday = date === today;
  const updatedAt = reportReadClock(report);
  return <div className="workspace-daily-insight" aria-label={t("{p0} usage summary", { p0: date })}>
    <div className="workspace-daily-title"><div><small>{isToday ? t("Today so far") : date}</small><span>{isToday ? t("As of {p0} · {p1}", { p0: updatedAt, p1: report.timezone }) : t("Selected date · {p0}", { p0: report.timezone })}</span></div>{resetLabel && <button onClick={onReset}>{resetLabel}</button>}</div>
    <div className="workspace-daily-metrics"><div><small>{t("API equivalent")}</small><strong>{insight.costLabel}</strong><span>{t("Estimated from local logs")}</span></div><div><small>Tokens</small><strong title={number(insight.totalTokens)}>{insight.readIncomplete && insight.totalTokens === 0 ? '—' : `${insight.readIncomplete ? '≥ ' : ''}${compactNumber(insight.totalTokens)}`}</strong><span>{t("{p0} records", { p0: number(insight.records) })}</span></div><div><small>{t("Pricing status")}</small><strong className={insight.incomplete ? 'incomplete' : ''}>{DAILY_COST_STATUS()[insight.costStatus]}</strong><span>{t("Not a subscription bill")}</span></div></div>
    <div className="workspace-daily-sources">{insight.sources.length > 0 ? insight.sources.map((item) => <span key={item.sourceId}><i style={{ background: sourceColor(item.sourceId) }} />{item.source}<b>{analysisCostLabel(item)}</b></span>) : <span>{insight.readIncomplete ? t("Usage for this day is incomplete.") : t("No local usage records for this day")}</span>}<button onClick={() => onExplore(date)}>{t("View day details →")}</button></div>
  </div>;
}

function AnalysisHistory({ report, compact = false, selectedDate, onSelectDate, onExploreDate }: { report: AnalysisReport; compact?: boolean; selectedDate: string | null; onSelectDate: (date: string | null) => void; onExploreDate?: (date: string) => void }) {
  useLocale();
  const [metric, setMetric] = useState<'tokens' | 'cost'>('tokens');
  const rows = useMemo(() => report.history.flatMap((group) => group.points.map((point) => ({ ...point, source: group.display_name, sourceId: group.source_name, currency: group.currency }))).sort((a, b) => a.date.localeCompare(b.date)), [report]);
  const dates = calendarDays(report.since, report.until).map((date) => ({ date, points: rows.filter((row) => row.date === date) }));
  const value = (row: typeof rows[number]) => metric === 'tokens' ? row.tokens.total_tokens : row.cost_usd ?? 0;
  const max = Math.max(...dates.map(({ points }) => points.reduce((sum, row) => sum + value(row), 0)), 1) * 1.12;
  const incomplete = metric === 'cost' && rows.some((row) => row.cost_status !== 'known' || row.cost_usd === null);
  const tableRows = selectedDate ? rows.filter((row) => row.date === selectedDate) : rows;
  const today = dateInTimezone(report.timezone);
  const defaultDate = dates.some((item) => item.date === today) ? today : report.until ?? dates[dates.length - 1]?.date ?? '';
  const activeDate = compact ? selectedDate ?? defaultDate : selectedDate;
  return <section className="analysis-section workspace-trend"><header><div><h2>{t("Usage trend")}</h2><p>{report.since === report.until && metric === 'tokens' ? t("Hourly view · {p0}", { p0: report.timezone }) : compact ? t("Daily view · Select a bar to switch the day summary") : t("Daily view · Select a bar to see that day's sources and sessions")}</p></div><div className="analysis-ranges" aria-label={t("Chart metric")}><button aria-pressed={metric === 'tokens'} onClick={() => setMetric('tokens')}>Token</button><button aria-pressed={metric === 'cost'} onClick={() => setMetric('cost')}>{t("Cost")}</button></div></header>
    {compact && activeDate && <DailyInsight report={report} date={activeDate} today={today} resetLabel={selectedDate ? defaultDate === today ? t("Back to today") : t("Back to latest date") : undefined} onReset={() => onSelectDate(null)} onExplore={(date) => onExploreDate?.(date)} />}
    {rows.length === 0 ? <p className="analysis-empty">{t("No history in this period.")}</p> : <>
      {report.since === report.until && metric === 'tokens' ? <HourlyPlot report={report} /> : <div className="workspace-plot"><div className="workspace-axis">{[1, .75, .5, .25, 0].map((scale) => <span key={scale}>{metric === 'tokens' ? compactNumber(max * scale) : money(max * scale)}</span>)}</div><div className="analysis-chart" role="group" aria-label={t("Daily usage trend")}>{dates.map(({ date, points }, index) => {
        const total = points.reduce((sum, row) => sum + value(row), 0);
        const knownCost = points.filter((row) => row.cost_usd !== null);
        const missingCost = metric === 'cost' && (knownCost.length !== points.length || points.length === 0 || points.some((row) => row.cost_status !== 'known'));
        const costLabel = knownCost.length === 0 ? t("Unknown cost") : t("{p0}{p1} USD cost reference", { p0: '', p1: money(total, 'USD', missingCost ? '≥' : '') });
        const label = `${date} · ${metric === 'tokens' ? number(total) + ' Tokens' : costLabel}${missingCost && knownCost.length > 0 ? t(" · Incomplete pricing") : ''}`;
        return <button className={missingCost && knownCost.length > 0 ? 'incomplete' : undefined} key={date} aria-label={label} title={label} aria-pressed={date === activeDate} onClick={() => onSelectDate(date)}><span className={`analysis-bar${metric === 'cost' && knownCost.length === 0 ? ' cost-unknown' : ''}`}>{metric === 'cost' && knownCost.length === 0 && <span aria-hidden="true">?</span>}{points.map((row) => <i key={row.sourceId} style={{ height: `${value(row) / max * 100}%`, background: sourceColor(row.sourceId) }} />)}</span>{dates.length < 10 || index % 5 === 0 || index === dates.length - 1 ? <small>{date.slice(5).replace('-', '.')}</small> : null}</button>;
      })}</div></div>}
      <div className="analysis-legend">{report.history.filter((group) => group.points.some((point) => point.tokens.total_tokens > 0)).map((group) => <span key={group.source_name}><i style={{ background: sourceColor(group.source_name) }} />{group.display_name}</span>)}</div>
      {report.since && dates[0]?.date > report.since && <p className="workspace-chart-note">{t("The chart shows the last 366 days in this range; the summary covers all selected dates.")}</p>}
      {incomplete && <p className="workspace-chart-note">{t("Only known USD amounts are plotted; dashed lines mark days with incomplete pricing. Estimates are not actual charges.")}</p>}
      {!compact && <><details className="workspace-history-ledger" open={!!selectedDate}><summary>{t("Daily source details ·")}{" "}{tableRows.length} {t("records")}</summary><div className="analysis-table-wrap"><table><thead><tr><th>{t("Date / source")}</th><th>Tokens</th><th>{t("Cost reference")}</th><th>{t("Completeness")}</th></tr></thead><tbody>{tableRows.map((row) => <tr key={`${row.sourceId}:${row.date}`}><td>{row.date}<small>{row.source}</small></td><td>{number(row.tokens.total_tokens)}</td><td>{analysisCostLabel(row)}</td><td>{row.cost_status === 'known' ? t("Covered") : row.cost_status === 'partial' ? t("Partial / reference prices") : t("Unknown")}</td></tr>)}</tbody></table></div></details></>}
    </>}
  </section>;
}

function SessionLedger({ report, compact = false, search = '', onExplore }: { report: AnalysisReport; compact?: boolean; search?: string; onExplore?: () => void }) {
  useLocale();
  const [, setNameVersion] = useState(0);
  const [sort, setSort] = useState('recent');
  const [project, setProject] = useState('all');
  const [limit, setLimit] = useState(20);
  const [selected, setSelected] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const rows = useMemo(() => report.projects.flatMap((group) => group.projects.flatMap((item) => item.sessions.map((session) => ({ id: JSON.stringify([group.source_name, session.session_id]), source: group.source_name, sourceLabel: group.display_name, project: item, session, title: group.session_titles[session.session_id] })))), [report]);
  const active = rows.find((row) => row.id === selected);
  useEffect(() => { if (active) dialog.current?.showModal(); else dialog.current?.close(); }, [active]);
  const matching = rows.map((row) => ({ ...row, saved: readSessionName(`quotabar.session-title:${row.id}`) })).filter((row) => (project === 'all' || row.project.project_path === project) && `${row.saved.title ?? row.title?.text ?? ''} ${row.project.project_name} ${row.sourceLabel} ${row.session.session_id}`.toLowerCase().includes(search.toLowerCase())).sort((a, b) => sort === 'tokens' ? b.session.metrics.tokens.total_tokens - a.session.metrics.tokens.total_tokens : b.session.last_timestamp.localeCompare(a.session.last_timestamp));
  const visible = matching.slice(0, compact ? 4 : limit);
  return <section className="analysis-section workspace-sessions"><header><div><h2>{compact ? t("Recent work") : t("Session details")}</h2>{!compact && <p>{t("Titles and usage from source records · Custom names stay on this device")}</p>}</div>{compact ? <button onClick={onExplore}>{t("All sessions ↗")}</button> : <div className="analysis-actions"><select aria-label={t("Filter session projects")} value={project} onChange={(e) => { setProject(e.target.value); setLimit(20); }}><option value="all">{t("All projects")}</option>{[...new Map(rows.map((row) => [row.project.project_path, row.project.project_name])).entries()].map(([path, name]) => <option key={path} value={path}>{name}</option>)}</select><select aria-label={t("Session sort order")} value={sort} onChange={(e) => setSort(e.target.value)}><option value="recent">{t("Recent activity ↓")}</option><option value="tokens">{t("By usage ↓")}</option></select></div>}</header>
    {report.projects.filter((group) => group.session_titles_error).map((group) => <p className="analysis-error" role="alert" key={group.source_name}>{group.display_name} {t("Could not read titles:")}{" "}{group.session_titles_error}</p>)}
    <div className="analysis-table-wrap"><table><thead><tr><th>{t("Session / project")}</th><th>{t("Source")}</th><th>Tokens</th><th>{t("Cache hit")}</th><th>{t("Output speed")} <OutputSpeedHint /></th><th>{t("API equivalent / recorded cost")}</th></tr></thead><tbody>{visible.map((row) => <tr key={row.id}><td><button className="workspace-session-link" onClick={() => setSelected(row.id)}>{row.saved.title ?? row.title?.text ?? `${row.project.project_name} · ${row.session.session_id.slice(0, 8)}`}</button><small>{row.project.project_name} · {new Date(row.session.last_timestamp).toLocaleString(getLocale())}</small>{row.saved.error && <small role="alert">{row.saved.error}</small>}</td><td><span className="workspace-source-pill"><span className="workspace-source-glyph" style={{ color: sourceColor(row.source) }}><SourceIcon source={row.source} /></span>{row.sourceLabel}</span></td><td title={number(row.session.metrics.tokens.total_tokens)}>{compactNumber(row.session.metrics.tokens.total_tokens)}</td><td className="workspace-cache">{row.session.metrics.tokens.cache_hit_rate === null ? '—' : `${row.session.metrics.tokens.cache_hit_rate.toFixed(1)}%`}</td><td title={row.session.output_speed.status === 'measured' ? t("Median output tokens per second per response") : unavailableSpeedReason(row.session.output_speed)}>{sessionSpeedLabel(row.session.output_speed)}</td><td>{analysisCostLabel(row.session.metrics)}</td></tr>)}</tbody></table></div>
    {!matching.length && <p className="analysis-empty">{search || project !== 'all' ? t("No matching sessions. Try clearing the filters.") : t("No session attribution for this source; model usage and history are still available.")}</p>}
    <div className="workspace-table-footer"><span>{visible.length} / {matching.length} {t("sessions")}</span>{!compact && matching.length > limit ? <button onClick={() => setLimit((value) => value + 20)}>{t("Load more ↓")}</button> : <span>{t("Estimated costs are not subscription bills")}</span>}</div>
    <dialog className="workspace-dialog" ref={dialog} onCancel={() => setSelected(null)} onClick={(e) => { if (e.target === e.currentTarget) { const rect = e.currentTarget.getBoundingClientRect(); if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) setSelected(null); } }} aria-label={t("Session details")}>
      <button className="workspace-close" aria-label={t("Close session details")} onClick={() => setSelected(null)}>×</button>
      {active && <><span className="workspace-eyebrow">{t("Session details")}</span><AnalysisSessionName key={active.id} source={active.source} project={active.project.project_name} session={active.session} original={active.title} onNameChange={() => setNameVersion((value) => value + 1)} /><p className="workspace-dialog-source">{active.sourceLabel} · {active.project.project_name}</p><div className="analysis-mini-metrics"><div><small>{t("Total tokens")}</small><strong>{number(active.session.metrics.tokens.total_tokens)}</strong></div><div><small>{t("Cost reference")}</small><strong>{analysisCostLabel(active.session.metrics)}</strong></div></div><dl className="workspace-detail-rows">{[[t("Uncached input"), active.session.metrics.tokens.input_tokens], [t("Cache read"), active.session.metrics.tokens.cache_read_tokens], [t("Cache write"), active.session.metrics.tokens.cache_creation_tokens], [t("Output tokens"), active.session.metrics.tokens.output_tokens]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{number(Number(value))}</dd></div>)}</dl><SessionSpeedDetail speed={active.session.output_speed} /><p>{t("Last active ·")}{" "}{new Date(active.session.last_timestamp).toLocaleString(getLocale())}</p><SessionSourceEvidence session={active.session} /><details><summary>{t("Cost and data basis")}</summary><p>{localizeLabel(active.session.metrics.cost_kind)} · {localizeLabel(active.session.metrics.pricing_source)}</p><p>{t("Totals come from source reports; renaming does not change usage.")}{active.session.metrics.api_equivalent_cost_coverage && t("Pricing coverage {p0}%.", { p0: active.session.metrics.api_equivalent_cost_coverage.percent.toFixed(1) })}{" "}{t("Estimates are not subscription bills.")}</p></details></>}
    </dialog>
  </section>;
}

function QuotaReadStatus({ provider }: { provider: ProviderSummary }) {
  useLocale();
  const read = provider.readState;
  const recovery = quotaRecovery(provider.id, read?.error);
  return <span className="workspace-quota-freshness">
    {recovery && <span className="workspace-quota-error" role="alert">{recovery.title}{provider.connected ? t(" · Showing stale data") : ''}</span>}
    {read?.readAt && <small>{t("Last successful read {time}", { time: new Date(read.readAt).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' }) })}</small>}
  </span>;
}

function CurrentQuotaRail({ summaries, windows, onSelect, onAll }: { summaries: ProviderSummary[]; windows: QuotaWindowSummary[]; onSelect: (provider: TrayServiceName) => void; onAll: () => void }) {
  useLocale();
  const ready = summaries.filter((provider) => provider.connected);
  const ranked = sortMostConstrained(windows);
  const visible = [...(ready.length ? ready : summaries)].sort((a, b) => (ranked.find(w => w.provider === b.id)?.usedPercent ?? -1) - (ranked.find(w => w.provider === a.id)?.usedPercent ?? -1)).slice(0, 2);
  return <section className="analysis-section workspace-quota-rail"><header><h2>{t("Current quota")}</h2><button onClick={onAll}>{t("View all ↗")}</button></header>{visible.map((provider) => {
    const window = ranked.find((item) => item.provider === provider.id);
    return <button className="workspace-quota-mini" key={provider.id} onClick={() => onSelect(provider.id)}>
      <span className="workspace-quota-identity"><span className="analysis-provider-icon" style={{ color: sourceColor(provider.id) }}><SourceIcon source={provider.id} /></span><b>{provider.label}</b><strong>{window ? `${remainingPercent(window.usedPercent)}%` : '—'}</strong></span>
      <span className="workspace-quota-meta"><span>{window ? t("{p0} · Remaining", { p0: localizeLabel(window.label) }) : t("No quota windows available")}</span><small>{provider.loading ? t("Updating") : window?.resetLabel ? t("Resets in {p0}", { p0: window.resetAtMs ? formatResetTime(window.resetAtMs / 1000) : localizeLabel(window.resetLabel) }) : provider.connected ? t("Connected") : t("Not connected")}</small></span>
      <progress max={100} value={window ? remainingPercent(window.usedPercent) : 0} aria-label={`${provider.label} ${window?.label ?? t("Quota unknown")}`} />
      <QuotaReadStatus provider={provider} />
    </button>;
  })}{!visible.length && <p className="analysis-empty">{t("Connecting to quota service…")}</p>}<footer>{t("Account windows · Independent of history filters")}</footer></section>;
}

export function WorkspaceQuotaCard({ provider, windows, onSelect, onRefresh }: {
  provider: ProviderSummary; windows: QuotaWindowSummary[]; onSelect: (provider: TrayServiceName) => void; onRefresh?: (provider: TrayServiceName) => void;
}) {
  useLocale();
  const recovery = quotaRecovery(provider.id, provider.readState?.error);
  const cooling = useQuotaCooldown(provider.readState?.retryAt);
  const supported = provider.id !== 'antigravity';
  const ownWindows = windows.filter((item) => item.provider === provider.id);
  const loginNeeded = recovery?.requiresLogin === true;
  return <section className="analysis-quota-card" data-provider={provider.id}>
    <header><div className="analysis-provider-icon"><SourceIcon source={provider.id} /></div><div><h2>{provider.label}</h2><small>{recovery ? recovery.title : provider.loading ? t("Loading…") : !supported ? t("Local detection only") : provider.connected ? t("Quota synced") : t("No account detected")}</small></div></header>
    {ownWindows.map((item) => <div className="analysis-quota-window" key={quotaWindowKey(item)}><div><span>{localizeLabel(item.label)}</span><strong>{remainingPercent(item.usedPercent)}% <small>{t("Remaining")}</small></strong></div><progress max={100} value={remainingPercent(item.usedPercent)} /><small>{item.resetAtMs ? formatResetTime(item.resetAtMs / 1000) : t("Reset time unavailable")}</small></div>)}
    {recovery ? <QuotaRecovery provider={provider.id} read={provider.readState} hasData={ownWindows.length > 0} /> : !ownWindows.length && <p className="analysis-quota-unavailable">{!supported ? t("This version detects installations; subscription quota is not available yet.") : provider.loading ? t("Loading account quota…") : provider.connected ? t("Account connected; the provider did not supply quota windows.") : t("Sign in with the provider, then check account quota again.")}</p>}
    {provider.readState?.readAt && <small className="workspace-quota-read-time">{t("Last successful read {time}", { time: new Date(provider.readState.readAt).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' }) })}{" "}{recovery ? t(" · Data may be stale") : ''}</small>}
    <div className="workspace-quota-card-actions"><button className="analysis-text-button" onClick={() => onSelect(provider.id)}>{t("Account details →")}</button><button disabled={!onRefresh || provider.loading || cooling} onClick={() => onRefresh?.(provider.id)}>{cooling ? t("Waiting to retry") : provider.loading ? t("Loading…") : !supported ? t("Check again") : loginNeeded ? t("Signed in, check again") : t("Refresh quota")}</button></div>
  </section>;
}

function WorkspaceQuotas({ summaries, windows, onSelect, onRefresh }: { onRefresh?: (provider: TrayServiceName) => void; summaries: ProviderSummary[]; windows: QuotaWindowSummary[]; onSelect: (provider: TrayServiceName) => void }) {
  useLocale();
  return <div className="analysis-quota-grid">{summaries.map((provider) => <WorkspaceQuotaCard key={provider.id} provider={provider} windows={windows} onSelect={onSelect} onRefresh={onRefresh} />)}</div>;
}

export function AnalysisLoading({ progress }: { progress: string }) {
  useLocale();
  return <div className="workspace-loading" role="status" aria-live="polite" aria-busy={true}>
    <div className="workspace-loading-caption"><span className="workspace-loading-spinner" aria-hidden="true" /><div><strong>{progress}</strong><p>{t("Statistics will appear when ready. You can visit other pages in the meantime.")}</p></div></div>
    <div className="workspace-skeleton" aria-hidden="true">
      <div className="workspace-skeleton-metrics">{[0,1,2,3].map(item => <div key={item}><i /><b /><i /></div>)}</div>
      <div className="workspace-skeleton-chart"><i /><div /><i /></div>
      <div className="workspace-skeleton-rows">{[0,1,2].map(item => <div key={item}><i /><i /><i /></div>)}</div>
    </div>
  </div>;
}

export function AnalysisApp({ visible = true, providerContent, providerView, theme: workspaceTheme, summaries = [], quotaWindows = [], onProviderView, onThemeChange, onRefreshProvider, onOpenSettingsPage }: {
  onRefreshProvider?: (provider: TrayServiceName) => void;
  onOpenSettingsPage?: (page: 'display' | 'accounts') => void;
  providerContent?: ReactNode; providerView?: AppViewName; theme?: ThemeName;
  visible?: boolean;
  summaries?: ProviderSummary[]; quotaWindows?: QuotaWindowSummary[]; onProviderView?: (view: AppViewName) => void; onThemeChange?: (theme: ThemeName) => void;
} = {}) {
  useLocale();
  const [catalog, setCatalog] = useState<AnalysisCatalog | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [view, setView] = useState<WorkspaceView>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarCollapsed);
  const macOverlay = useMemo(() => hasTauriBackend() && isMacOSPlatform(), []);
  function toggleSidebar() {
    setSidebarCollapsed((current) => { const next = !current; writeSidebarCollapsed(next); return next; });
  }
  const [viewHistory, setViewHistory] = useState<{ stack: WorkspaceView[]; index: number }>({ stack: ['overview'], index: 0 });
  const travelling = useRef(false);
  useEffect(() => {
    if (travelling.current) { travelling.current = false; return; }
    setViewHistory((current) => {
      if (current.stack[current.index] === view) return current;
      const stack = [...current.stack.slice(0, current.index + 1), view].slice(-50);
      return { stack, index: stack.length - 1 };
    });
  }, [view]);
  const historyActions = useRef({ back: () => {}, forward: () => {} });
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() === 'b') { event.preventDefault(); toggleSidebar(); }
      else if (event.key === '[') { event.preventDefault(); historyActions.current.back(); }
      else if (event.key === ']') { event.preventDefault(); historyActions.current.forward(); }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  const [range, setRange] = useState<AnalysisRange>('last_30_days');
  const [customDates, setCustomDates] = useState({ since: '', until: '' });
  const [appliedDates, setAppliedDates] = useState({ since: '', until: '' });
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState('');
  const [grouping, setGrouping] = useState<'session' | 'project' | 'model'>('session');
  const [modelChoice, setModelChoice] = useState('all');
  const [projectChoice, setProjectChoice] = useState('all');
  const [info, setInfo] = useState<'quality' | 'metrics' | null>(null);
  const infoDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (info) infoDialog.current?.showModal(); else infoDialog.current?.close(); }, [info]);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [overviewDate, setOverviewDate] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [hideSource, setHideSource] = useState(false);
  const [shareKind, setShareKind] = useState<'usage' | 'value'>('usage');
  const [valueMonth, setValueMonth] = useState<ValueMonth>('current');
  const [planPrices] = usePlanPrices();
  const [savedExport, setSavedExport] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const shareDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (shareOpen) shareDialog.current?.showModal(); else shareDialog.current?.close(); }, [shareOpen]);
  const [actionError, setActionError] = useState<DisplayText | null>(null);
  const [theme, setTheme] = useState(getSavedTheme);
  const previousProviderView = useRef(providerView);
  const providerPage = view === 'quota' || view === 'settings';
  function navigate(page: WorkspaceView) {
    setView(page); setSearch('');
    if (page === 'quota' || page === 'settings' || providerView === 'settings') {
      const next = page === 'settings' ? 'settings' : 'all';
      previousProviderView.current = next;
      onProviderView?.(next);
    }
  }
  function travel(step: -1 | 1) {
    const index = viewHistory.index + step;
    const target = viewHistory.stack[index];
    if (!target) return;
    setViewHistory((current) => ({ ...current, index }));
    if (target !== view) { travelling.current = true; navigate(target); }
  }
  historyActions.current = { back: () => travel(-1), forward: () => travel(1) };
  const canGoBack = viewHistory.index > 0;
  const canGoForward = viewHistory.index < viewHistory.stack.length - 1;

  useEffect(() => {
    if (providerView !== previousProviderView.current) {
      previousProviderView.current = providerView;
      setView(providerView === 'settings' ? 'settings' : 'quota');
    }
  }, [providerView]);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.target instanceof HTMLElement && event.target.closest('input,select,textarea,dialog') || document.querySelector('dialog[open]')) return;
      const page = ({ '1': 'overview', '2': 'quota', '3': 'usage', '4': 'history' } as const)[event.key as '1'];
      if (page) { event.preventDefault(); navigate(page); }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [providerView, onProviderView]);
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => { contentRef.current?.scrollTo({ top: 0 }); }, [view]);
  const [responses, setResponses] = useState<Record<string, { report?: AnalysisReport; error?: string }>>({});
  const [progressText, setProgressText] = useState<DisplayText>(message("Loading local usage…"));
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const query = { model: modelChoice === 'all' ? null : modelChoice, project: projectChoice === 'all' ? null : projectChoice, since: selectedDate ?? (range === 'custom' ? appliedDates.since : null), until: selectedDate ?? (range === 'custom' ? appliedDates.until : null) };
  const key = JSON.stringify([source, range, query]);
  const report = responses[key]?.report;
  const error = responses[key]?.error;
  const cachedResponses = useRef(responses);
  cachedResponses.current = responses;
  const previousRefresh = useRef(refresh);
  useEffect(() => {
    let cancelled = false;
    setCatalogError(null);
    backend.analysisCatalog().then((result) => { if (!cancelled) setCatalog(result); }, (reason) => { if (!cancelled) setCatalogError(String(reason)); });
    return () => { cancelled = true; };
  }, [refresh]);
  useEffect(() => {
    let cancelled = false; let changed = false; const stops: (() => void)[] = [];
    async function connect() {
      if (hasTauriBackend()) {
        const unlisten = await listen<string>('analysis-source-changed', (event) => {
          changed = true; setSource(event.payload); setView('overview'); setRefresh((value) => value + 1);
        });
        if (cancelled) { unlisten(); return; } stops.push(unlisten);

      }
      const initial = await backend.analysisSource();
      if (!cancelled && !changed) setSource(initial || 'all');
    }
    void connect().catch((reason) => { if (!cancelled) setActionError(message("Window connection failed: {p0}", { p0: String(reason) })); });
    const syncTheme = () => setTheme(getSavedTheme());
    window.addEventListener('storage', syncTheme);
    return () => { cancelled = true; stops.forEach((stop) => stop()); window.removeEventListener('storage', syncTheme); };
  }, []);
  useEffect(() => {
    if (!source) return;
    const force = previousRefresh.current !== refresh;
    previousRefresh.current = refresh;
    if (!force && cachedResponses.current[key]?.report && Date.now() - Date.parse(cachedResponses.current[key].report!.generated_at) < 60_000) {
      setLoadingKey(null);
      return;
    }
    let cancelled = false;
    setLoadingKey(key); setCacheNotice(null); setProgressText(message("Loading local statistics…"));
    let freshSucceeded = false;
    if (!cachedResponses.current[key]?.report) {
      void backend.cachedAnalysisReport(source, range, JSON.parse(key)[2]).then((saved) => {
        if (!cancelled && !freshSucceeded && saved) setResponses((current) => ({ ...current, [key]: { ...current[key], report: current[key]?.report ?? saved } }));
      }, (reason) => { if (!cancelled && !freshSucceeded) setCacheNotice(t("Previous statistics failed; reading records again: {p0}", { p0: String(reason) })); });
    }
    const controller = new AbortController();
    backend.analysisReport(source, range, JSON.parse(key)[2], controller.signal, (progress) => { if (!cancelled) setProgressText(message("Reading {p0} · {p1} / {p2} sources", { p0: progress.source, p1: progress.current, p2: progress.total })); }).then(
      (result) => { freshSucceeded = true; if (!cancelled) { setCacheNotice(result.cache_error ? t("Statistics completed, but startup cache could not be saved: {p0}", { p0: result.cache_error }) : null); setResponses((current) => ({ ...Object.fromEntries(Object.entries(current).filter(([entry]) => entry !== key).slice(-7)), [key]: { report: result } })); } },
      (reason) => { if (!cancelled) setResponses((current) => ({ ...current, [key]: { report: current[key]?.report, error: String(reason) } })); },
    ).finally(() => { if (!cancelled) setLoadingKey(null); });
    return () => { cancelled = true; controller.abort(); };
  }, [source, range, key, refresh]);
  useEffect(() => {
    if (!visible || providerPage || view === 'sources' || typeof document === 'undefined') return;
    const interval = window.setInterval(() => { if (!document.hidden && loadingKey === null) setRefresh((value) => value + 1); }, 60_000);
    return () => window.clearInterval(interval);
  }, [visible, providerPage, view, loadingKey]);
  // Read the calendar-month value report after the main scan settles so the two scans do not compete.
  const valueState = useSubscriptionValueReport(valueMonth, refresh, visible && loadingKey === null && !!(report || error) && (view === 'overview' || shareOpen && shareKind === 'value'));
  const sourceLabel = source === 'all' ? t("All available sources") : catalog?.sources.find((item) => item.name === source)?.display_name ?? source ?? t("Waiting to connect");
  const tokens = report?.summaries.reduce((sum, row) => sum + row.summary.tokens.total_tokens, 0) ?? 0;
  const costs = report?.summaries.map((row) => row.summary.cost_usd) ?? [];
  const partialCost = costs.some((cost) => cost === null) || !!report?.errors.length || !!report?.summaries.some((row) => row.summary.api_equivalent_cost_coverage?.cost_is_lower_bound);
  const malformedRecords = report?.summaries.reduce((sum, row) => sum + row.summary.parse_error_entries, 0) ?? 0;
  const incompleteData = malformedRecords > 0 || !!report?.errors.length;
  const estimatedCost = report?.summaries.some((row) => row.summary.cost_kind !== 'real' || row.summary.pricing_source !== 'recorded');
  const summaryCost = analysisSummaryCost(costs, partialCost, !!estimatedCost);
  const title = ANALYSIS_VIEWS().find(([value]) => value === view)![1];
  const cacheSources = report?.summaries.filter((row) => row.summary.tokens.cache_hit_rate !== null) ?? [];
  const cacheInput = cacheSources.reduce((sum, row) => sum + Math.max(0, row.summary.tokens.input_tokens) + Math.max(0, row.summary.tokens.cache_creation_tokens) + Math.max(0, row.summary.tokens.cache_read_tokens), 0);
  const cacheRead = cacheSources.reduce((sum, row) => sum + Math.max(0, row.summary.tokens.cache_read_tokens), 0);
  const busy = !providerPage && view !== 'sources' && !report && !error;
  const dark = (workspaceTheme ?? theme).includes('dark');
  function changeTheme() { const next = dark ? 'light' : 'dark'; if (onThemeChange) onThemeChange(next); else { setTheme(next); saveTheme(next); } }
  function chooseSource(value: string) { setSource(value); setSearch(''); setSelectedDate(null); setOverviewDate(null); setModelChoice('all'); setProjectChoice('all'); }
  async function exportSummary(format: 'json' | 'svg' = 'json') {
    if (!report || exporting) return;
    setExporting(true); setSavedExport(null); setActionError(null);
    try {
      const data = { app: 'QuotaBar', range, since: report.since, until: report.until, timezone: report.timezone, generated_at: report.generated_at, exported_at: new Date().toISOString(), filtered: modelChoice !== 'all' || projectChoice !== 'all', cost_label: summaryCost.label, source: hideSource ? undefined : sourceLabel, total_tokens: tokens, cost_usd: summaryCost.usd, cost_incomplete: partialCost, cost_estimated: estimatedCost, data_incomplete: incompleteData, malformed_records: malformedRecords, cache_hit_rate: cacheInput > 0 ? cacheRead / cacheInput * 100 : null, note: t("Local records for the selected dates; cost references are not subscription bills") };
      const path = await backend.saveAnalysisSummary(data, format);
      setSavedExport(path);
    } catch (reason) { setActionError(message("Could not save summary: {p0}", { p0: String(reason) })); setShareOpen(false); }
    finally { setExporting(false); }
  }

  async function exportValue(format: 'json' | 'svg') {
    const valueReport = valueState.report;
    if (!valueReport || exporting) return;
    setExporting(true); setSavedExport(null); setActionError(null);
    try {
      const data = buildValueExport(valueReport, subscriptionValueRows(valueReport, planPrices), { hideSource, monthToDate: valueMonth === 'current' });
      const path = format === 'svg' ? await backend.saveAnalysisCard(renderValueCardSvg(data)) : await backend.saveAnalysisSummary(data as unknown as Record<string, unknown>, 'json');
      setSavedExport(path);
    } catch (reason) { setActionError(message("Could not save summary: {p0}", { p0: String(reason) })); setShareOpen(false); }
    finally { setExporting(false); }
  }

  const records = report?.summaries.reduce((sum, row) => sum + row.summary.valid_entries, 0) ?? 0;
  const readySources = catalog?.diagnostics.filter((item) => item.status !== 'missing') ?? [];
  const modelOptions = report?.available_models ?? [];
  const rangeLabel = selectedDate ?? (range === 'custom' ? `${appliedDates.since} — ${appliedDates.until}` : ANALYSIS_RANGES().find(([value]) => value === range)![1]);
  const sidebarLabel = sidebarCollapsed ? t("Show sidebar") : t("Hide sidebar");
  return <div className={`analysis-app ${dark ? 'analysis-dark' : ''}${macOverlay ? ' mac-overlay' : ''}${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
    <div className="workspace-window-controls" data-tauri-drag-region>
      <button type="button" className="workspace-sidebar-toggle" aria-label={sidebarLabel} title={`${sidebarLabel} (${macOverlay ? '⌘' : 'Ctrl+'}B)`} aria-expanded={!sidebarCollapsed} aria-controls="analysis-sidebar" onClick={toggleSidebar}><WorkspaceIcon name="sidebar" /></button>
      <strong className="workspace-window-title" data-tauri-drag-region>QuotaBar</strong>
      <button type="button" className="workspace-history-button" aria-label={t("Back")} title={`${t("Back")} (${macOverlay ? '⌘' : 'Ctrl+'}[)`} disabled={!canGoBack} onClick={() => travel(-1)}><WorkspaceIcon name="back" /></button>
      <button type="button" className="workspace-history-button" aria-label={t("Forward")} title={`${t("Forward")} (${macOverlay ? '⌘' : 'Ctrl+'}])`} disabled={!canGoForward} onClick={() => travel(1)}><WorkspaceIcon name="forward" /></button>
    </div>
    <aside id="analysis-sidebar" className="analysis-sidebar" aria-hidden={sidebarCollapsed || undefined} inert={sidebarCollapsed || undefined}>
      <small className="analysis-nav-label">{t("Workspace")}</small>
      <nav aria-label={t("Analysis navigation")}>{ANALYSIS_VIEWS().filter(([value]) => value !== 'sources' && value !== 'settings').map(([value, label], index) => <button key={value} title={label} aria-current={view === value ? 'page' : undefined} onClick={() => navigate(value)}><WorkspaceIcon name={value} />{label}<kbd>{index + 1}</kbd></button>)}</nav>
      <div className="workspace-source-nav"><small className="analysis-nav-label">{t("Record sources")}<span>{readySources.length}</span></small><button aria-pressed={source === 'all'} onClick={() => { chooseSource('all'); navigate('overview'); }}><WorkspaceIcon name="sources" />{t("All sources")}</button>{readySources.map((item) => <button key={item.name} aria-pressed={source === item.name} onClick={() => { chooseSource(item.name); navigate('overview'); }}><span className="workspace-source-glyph"><SourceIcon source={item.name} /></span>{item.display_name}</button>)}</div>
      <div className="analysis-management"><nav aria-label={t("Management navigation")}>{ANALYSIS_VIEWS().filter(([value]) => value === 'sources' || value === 'settings').map(([value, label]) => <button key={value} title={label} aria-current={view === value ? 'page' : undefined} onClick={() => navigate(value)}><WorkspaceIcon name={value} />{label}</button>)}</nav><div className="analysis-local"><WorkspaceIcon name="shield" /><span>{t("Local workspace")}<small>{t("Local records read automatically")}</small></span></div></div>
    </aside>
    <main><header className="workspace-topbar" data-tauri-drag-region><div className="workspace-location" data-tauri-drag-region><WorkspaceIcon name={view} /><h1>{title}</h1></div><div><button aria-label={t("Open menu bar panel")} title={t("Open menu bar panel")} onClick={() => void backend.openQuotaPopover().catch((reason) => setActionError(message("Could not open menu bar panel: {p0}", { p0: String(reason) })))}><WorkspaceIcon name="quota" /><span>{t("Menu bar")}</span></button><button aria-label={t("Toggle light / dark theme")} title={dark ? t("Switch to light appearance") : t("Switch to dark appearance")} onClick={changeTheme}><WorkspaceIcon name="theme" /></button>{!providerPage && view !== 'sources' && <button disabled={!report && !valueState.report} onClick={() => { setSavedExport(null); if (!report) setShareKind('value'); setShareOpen(true); }}><WorkspaceIcon name="share" />{t("Export summary")}</button>}</div></header>
    <div className="analysis-content" ref={contentRef}>
    {view === 'overview' && <div className="workspace-page-heading"><div><h2>{t("Usage and cost")}</h2></div><p>{report ? `${report.since} — ${report.until}` : rangeLabel}<br />{sourceLabel}</p></div>}
    <div className="analysis-toolbar" hidden={providerPage || view === 'sources'}>
      <div className="analysis-actions"><label className="analysis-source-select"><WorkspaceIcon name="sources" /><select aria-label={t("Data sources")} value={source ?? ''} onChange={(event) => chooseSource(event.target.value)}><option value="all">{t("All available sources")}</option>{source && source !== 'all' && !catalog?.sources.some((item) => item.name === source) && <option value={source}>{source} {t("· No local statistics yet")}</option>}{catalog?.sources.map((item) => <option value={item.name} key={item.name}>{item.display_name}</option>)}</select></label>{view !== 'sources' && <><label className="analysis-source-select"><WorkspaceIcon name="settings" /><select aria-label={t("Filter models")} title={t("Filter a model across summaries, trends and details")} value={modelChoice} disabled={!report} onChange={(event) => { setModelChoice(event.target.value); setSearch(''); }}><option value="all">{t("All models")}</option>{modelChoice !== 'all' && !modelOptions.includes(modelChoice) && <option value={modelChoice}>{modelChoice} {t("· No records yet")}</option>}{modelOptions.map((model) => <option key={model} value={model}>{model}</option>)}</select></label><ProjectPicker key={JSON.stringify([source, range, modelChoice, query.since, query.until])} report={report} value={projectChoice} onChange={(value) => { setProjectChoice(value); setSearch(''); }} /></>}<button aria-label={t("Refresh")} onClick={() => { if (!source) window.location.reload(); else setRefresh((value) => value + 1); }}><WorkspaceIcon name="refresh" /></button></div>
      {view !== 'sources' && <div className="analysis-ranges" aria-label={t("Period")}>{ANALYSIS_RANGES().map(([value, label]) => <button key={value} aria-pressed={range === value && !selectedDate} onClick={() => { setRange(value); setSelectedDate(null); setOverviewDate(null); }}>{label}</button>)}<details className="workspace-custom-dates"><summary>{t("Custom")}</summary><div><label>{t("Start date")}<input type="date" aria-label={t("Start date")} value={customDates.since} onChange={(event) => setCustomDates((value) => ({ ...value, since: event.target.value }))} /></label><label>{t("End date")}<input type="date" aria-label={t("End date")} value={customDates.until} min={customDates.since} onChange={(event) => setCustomDates((value) => ({ ...value, until: event.target.value }))} /></label><button disabled={!customDates.since || !customDates.until || customDates.since > customDates.until} onClick={() => { setAppliedDates(customDates); setRange('custom'); setSelectedDate(null); setOverviewDate(null); }}>{t("Apply dates")}</button></div></details></div>}
    </div>
      {(catalogError || actionError || error) && <div role="alert" className="analysis-error">{renderText(catalogError || actionError || error || "")}</div>}
      {view === 'quota' && <><div className="analysis-list-toolbar"><div><h2>{t("Current subscription windows")}</h2><p>{t("Each source is calculated independently. Percentages show remaining quota and are unaffected by history filters.")}</p></div>{providerView !== 'all' && <button onClick={() => onProviderView?.('all')}>{t("All accounts")}</button>}</div>{providerView === 'all' && <WorkspaceQuotas onRefresh={onRefreshProvider} summaries={summaries} windows={quotaWindows} onSelect={(provider) => onProviderView?.(provider)} />}</>}
      <div className="analysis-provider-content" hidden={!providerPage || (view === 'quota' && providerView === 'all')}>{providerContent}</div>
      {report?.errors.map((message) => <p className="analysis-error" role="alert" key={message}>{message}</p>)}
      {providerPage ? null : view === 'sources' ? <section className="analysis-section"><header><h2>{t("Local records and connection status")}</h2><button onClick={() => setRefresh((value) => value + 1)}>{t("Recheck sources")}</button></header>{!catalog && !catalogError && <p role="status">{t("Discovering sources…")}</p>}{catalog?.diagnostics.map((item) => <article className="analysis-source-row" key={item.name}><div><h3>{item.display_name}</h3><p>{item.detail}</p><small>{item.setup}</small></div><span className={`analysis-status ${item.status}`}>{item.status === 'error' ? t("Read failed") : item.status === 'missing' ? t("Not found") : item.status === 'configured' ? t("Configured") : t("Found")}</span></article>)}</section> : <>
        {selectedDate && <div className="workspace-day-filter"><span>{selectedDate} {t("· Daily summary and sessions")}</span><button onClick={() => setSelectedDate(null)}>{t("Clear selected date ×")}</button></div>}
        <p className="analysis-scope" hidden={modelChoice === 'all' && projectChoice === 'all'}>{t("Current filters:")}{" "}{sourceLabel} · {modelChoice === 'all' ? t("All models") : modelChoice} · {projectChoice === 'all' ? t("All projects") : projectLabel(projectChoice).path}{t(". Summaries, trends and sessions use the same range.")}</p>
        {report && loadingKey === key && <p className="workspace-refresh-status workspace-updating" role="status"><span className="workspace-loading-spinner" aria-hidden="true" />{renderText(progressText)} {t("· Showing previous results (")}{" "}{new Date(report.generated_at).toLocaleString(getLocale())}）</p>}
        {cacheNotice && <p className="analysis-error" role="alert">{cacheNotice}</p>}
        {report && error && <p className="workspace-refresh-status">{t("Refresh failed; showing stale data.")}</p>}
        {busy && !catalogError && !actionError && <AnalysisLoading progress={renderText(progressText)} />}
        {report && <>
          <div className="analysis-metrics" hidden={view !== 'overview'}><div><small>{t("Total tokens")}</small><strong title={number(tokens)}>{incompleteData && tokens === 0 ? '—' : `${incompleteData ? '≥ ' : ''}${compactNumber(tokens)}`}</strong><span>{report.summaries.length} {t("sources read")}</span></div><div><small>{t("API-equivalent estimate")}<button className="workspace-info" aria-label={t("About cost references")} onClick={() => setInfo('metrics')}>?</button></small><strong>{summaryCost.label}</strong><span>{t("Reference value · Not a subscription bill")}</span></div><div><small>{t("Cache hit rate")}<button className="workspace-info" aria-label={t("About cache hit rate")} onClick={() => setInfo('metrics')}>?</button></small><strong>{cacheInput > 0 ? `${(cacheRead / cacheInput * 100).toFixed(1)}%` : '—'}</strong><span>{t("Weighted by input volume")}</span></div><div><small>{t("Parsed records")}<button className="workspace-info" aria-label={t("About parsed records")} onClick={() => setInfo('metrics')}>?</button></small><strong title={number(records)}>{compactNumber(records)}</strong><span>{t("Current period · Successfully read")}</span></div></div>
          {view === 'usage' ? <><div className="analysis-list-toolbar"><div className="analysis-ranges" aria-label={t("Usage grouping")}><button aria-pressed={grouping === 'session'} onClick={() => { setGrouping('session'); setSearch(''); }}>{t("Sessions")}</button><button aria-pressed={grouping === 'project'} onClick={() => { setGrouping('project'); setSearch(''); }}>{t("Projects and sessions")}</button><button aria-pressed={grouping === 'model'} onClick={() => { setGrouping('model'); setSearch(''); }}>{t("Models")}</button></div><input aria-label={t("Search usage")} placeholder={t("Search names or sources…")} value={search} onChange={(event) => setSearch(event.target.value)} /></div>{grouping === 'session' ? <SessionLedger key={key} report={report} search={search} /> : grouping === 'project' ? <AnalysisProjects key={key} report={report} catalog={catalog} search={search} /> : <AnalysisModels report={report} search={search} />}<details className="workspace-supplement"><summary>{t("View token composition")}</summary><TokenComposition report={report} /></details></> : <>
            <div className={view === 'overview' ? 'workspace-overview-grid' : undefined}><AnalysisHistory report={report} compact={view === 'overview'} selectedDate={view === 'overview' ? overviewDate : selectedDate} onSelectDate={view === 'overview' ? setOverviewDate : setSelectedDate} onExploreDate={(date) => { setSelectedDate(date); setView('history'); }} />{view === 'overview' && <CurrentQuotaRail summaries={summaries} windows={quotaWindows} onAll={() => navigate('quota')} onSelect={(provider) => { setView('quota'); onProviderView?.(provider); }} />}</div>
            {view === 'history' && <><PeriodComparison key={key} report={report} source={source!} query={query} /><UsageActivity report={report} onDate={(date) => setSelectedDate(date)} /><details className="workspace-supplement"><summary>{t("View token composition")}</summary><TokenComposition report={report} /></details><SessionLedger key={key} report={report} /></>}
            {view === 'overview' && <SubscriptionValueSection month={valueMonth} onMonthChange={setValueMonth} state={valueState} prices={planPrices} onSetPrices={() => { onOpenSettingsPage?.('accounts'); navigate('settings'); }} />}
            {view === 'overview' && <SessionLedger report={report} compact onExplore={() => { setGrouping('session'); navigate('usage'); }} />}
            {view === 'overview' && <section className="analysis-section"><header><h2>{t("Sources and models")}</h2><button onClick={() => setView('usage')}>{t("View projects and sessions →")}</button></header><div className="analysis-table-wrap"><table><thead><tr><th>{t("Source / model")}</th><th>Tokens</th><th>{t("Cost reference")}</th><th>{t("Basis")}</th></tr></thead><tbody>{report.summaries.map(({ source: name, summary }) => <tr key={name}><td><button className="analysis-text-button" onClick={() => { setSource(name); setView('usage'); }}>{catalog?.sources.find((item) => item.name === name)?.display_name ?? name}</button><small>{summary.models.map((model) => model.model).join(' · ') || t("No usage in this range")}</small></td><td>{number(summary.tokens.total_tokens)}</td><td>{analysisCostLabel(summary)}</td><td>{localizeLabel(summary.cost_kind)}<small>{localizeLabel(summary.pricing_source)}</small></td></tr>)}</tbody></table></div>{report.summaries.length === 0 && <p className="analysis-empty">{t("No records found. Check data sources first.")}</p>}</section>}
          </>}
        </>}
      </>}
    </div><footer className="analysis-footer"><span>{malformedRecords > 0 ? <span className="workspace-quality" role="alert"><button onClick={() => setInfo('quality')}>{t("Incomplete records ·")}{" "}{number(malformedRecords)} {t("parse failures; view details ↗")}</button></span> : t("Local statistics")}</span><span>{report ? t("Last read {p0} · {p1}", { p0: reportReadClock(report), p1: report.timezone }) : rangeLabel} {t("· Quota is independent of historical usage")}</span></footer></main>
    <dialog ref={infoDialog} className="workspace-dialog" aria-label={t("About the data")} onCancel={() => setInfo(null)}><button className="workspace-close" aria-label={t("Close data explanation")} onClick={() => setInfo(null)}>×</button><span className="workspace-eyebrow">{t("About the data")}</span><h2>{info === 'quality' ? t("Record completeness") : t("What do these numbers mean?")}</h2>{info === 'quality' ? <><p>{t("Some records could not be parsed, so usage may be incomplete. Check and fix the source records, then refresh.")}</p>{report?.summaries.filter((row) => row.summary.parse_error_entries > 0).map((row) => <p key={row.source}>{row.source} · {number(row.summary.parse_error_entries)} {t("parse failures")}</p>)}<button className="workspace-primary" onClick={() => { setInfo(null); navigate('sources'); }}>{t("View data sources")}</button></> : <><p>{t("Token totals use source-reported values without counting reasoning or cache subtotals twice.")}</p><p>{t("API-equivalent estimates express the reference value of usage, not subscription bills. ≈ means reference pricing, ≥ means the known portion, and — means no price is available.")}</p><p>{t("Cache hit rate includes sources with cache statistics and is weighted by input volume.")}</p><p>{t("Parsed records count successfully read usage entries, not sessions or hours worked.")}</p></>}</dialog>
    <dialog ref={shareDialog} className="workspace-dialog" aria-label={t("Usage summary")} onCancel={() => setShareOpen(false)}><button className="workspace-close" aria-label={t("Close summary")} onClick={() => setShareOpen(false)}>×</button><span className="workspace-eyebrow">{t("Export preview")}</span><h2>{shareKind === 'value' ? t("Your subscription value") : t("Your usage summary")}</h2><p>{t("Saved locally without publishing. Summaries exclude session titles, project paths and account details.")}</p>
      <div className="analysis-ranges workspace-share-kind" aria-label={t("Summary type")}><button aria-pressed={shareKind === 'usage'} disabled={!report} onClick={() => { setShareKind('usage'); setSavedExport(null); }}>{t("Usage summary")}</button><button aria-pressed={shareKind === 'value'} onClick={() => { setShareKind('value'); setSavedExport(null); }}>{t("Subscription value")}</button></div>
      {shareKind === 'usage' ? <>
        <div className="workspace-share-card"><b>QuotaBar</b><strong>{compactNumber(tokens)} <small>Tokens</small></strong><p>{rangeLabel} {t("· Selected dates")}</p>{!hideSource && <p>{sourceLabel}</p>}<p>{summaryCost.label} {t("· Cost reference")}</p><small>{partialCost || incompleteData ? t("Incomplete data · ") : ''}{t("API-equivalent estimates are not subscription bills")}</small></div>
        <label><input type="checkbox" checked={hideSource} onChange={(event) => setHideSource(event.target.checked)} /> {t("Hide source names")}</label><button className="workspace-primary" disabled={exporting || !report} onClick={() => void exportSummary()}>{exporting ? t("Saving…") : t("Save JSON to Downloads")}</button><button disabled={exporting || !report?.since || !report?.until} onClick={() => void exportSummary('svg')}>{t("Save image card (SVG)")}</button>
      </> : <>
        {valueState.report ? (() => {
          const preview = buildValueExport(valueState.report, subscriptionValueRows(valueState.report, planPrices), { hideSource, monthToDate: valueMonth === 'current' });
          return <div className="workspace-share-card"><b>QuotaBar</b><strong>{preview.totals.basis === 'priced_plans' ? preview.totals.multiple_label : preview.totals.value_label}</strong><p>{valuePeriodLabel(valueState.report, valueMonth)}</p><p>{preview.totals.basis === 'priced_plans' ? t("{p0} of API-equivalent usage from {p1} / month in plans", { p0: preview.totals.value_label, p1: preview.totals.plan_price_label }) : t("API-equivalent usage · Add plan prices in QuotaBar to see the multiple")}</p>{preview.providers?.map((row) => <p key={row.provider}>{row.name} · {row.value_label} · {row.multiple_label}</p>)}<small>{preview.note}</small></div>;
        })() : <p role="status">{valueState.error ? t("Could not read this month's local usage: {p0}", { p0: valueState.error }) : t("Reading local usage for this month…")}</p>}
        <label><input type="checkbox" checked={hideSource} onChange={(event) => setHideSource(event.target.checked)} /> {t("Hide source names")}</label><button className="workspace-primary" disabled={exporting || !valueState.report} onClick={() => void exportValue('json')}>{exporting ? t("Saving…") : t("Save JSON to Downloads")}</button><button disabled={exporting || !valueState.report?.since} onClick={() => void exportValue('svg')}>{t("Save image card (SVG)")}</button>
      </>}
      {savedExport && <p role="status" className="analysis-path">{t("Saved:")}{" "}{savedExport}</p>}</dialog>
  </div>;
}

interface OverviewPanelProps {
  summaries: ProviderSummary[];
  mostConstrained: QuotaWindowSummary[];
  upcomingResets: QuotaWindowSummary[];
  costRefreshKey: number;
  showCostSummary?: boolean;
  onRetry?: () => void;
  setupOpen?: boolean;
  onProviderSelect: (provider: TrayServiceName) => void;
  sections?: PanelSectionVisibility;
}

export default function OverviewPanel({
  summaries,
  mostConstrained,
  upcomingResets,
  costRefreshKey,
  showCostSummary = true,
  onRetry,
  setupOpen = false,
  onProviderSelect,
  sections = defaultPanelSections(),
}: OverviewPanelProps) {
  useLocale();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const connectedCount = summaries.filter((summary) => summary.connected).length;

  return (
    <div className="overview-panel">
      {(connectedCount === 0 || setupOpen) && <details className="setup-services" open={connectedCount === 0 || setupOpen ? true : undefined}>
        <summary>{connectedCount === 0 ? t("Connect your first service") : t("Add or reconnect a service")}</summary>
        <p className="setup-privacy">{t("QuotaBar reads existing local sign-ins to request usage from each service. Interactive sign-in stays with the provider; Grok session renewal is delegated to the installed Grok CLI. QuotaBar does not write tokens itself. Cost estimates use local usage logs.")}</p>
        {summaries.map((summary) => (
          <details className="setup-service" key={summary.id}>
            <summary>{summary.label} · {summary.loading ? t("Checking…") : summary.failed && summary.lastSuccessAt != null ? t("Needs attention") : summary.connected ? t("Connected") : summary.id === 'antigravity' ? t("Coming later") : t("Not connected")}</summary>
            {summary.lastSuccessAt != null && <p>{t("Last successful read")}{" "}{formatEventTime(new Date(summary.lastSuccessAt).toISOString())}</p>}
            {summary.connected && !summary.failed ? (
              <button type="button" className="retry-btn" onClick={() => onProviderSelect(summary.id)}>{t("View usage")}</button>
            ) : summary.id === 'antigravity' ? (
              <p>{localizeLabel(SERVICE_META.antigravity.setupHint)}</p>
            ) : (
              <ProviderSetup service={summary.id} loading={summary.loading} onRetry={onRetry ?? (() => onProviderSelect(summary.id))} />
            )}
          </details>
        ))}
      </details>}

      <div className="section">
        <div className="section-title overview-section-heading"><span>{t("Quota usage")}</span><small>{t("Highest usage windows first")}</small></div>
        <div className="quota-group">
          {mostConstrained.length > 0 ? mostConstrained.map((window, index) => {
            const summary = summaries.find((item) => item.id === window.provider);
            return (
            <button
              type="button"
              className={`quota-card overview-quota-row${index === 0 ? ' primary' : ''}`}
              key={quotaWindowKey(window)}
              onClick={() => onProviderSelect(window.provider)}
              aria-label={t("Open {p0}: {p1}, {p2}% remaining", { p0: window.providerLabel, p1: localizeLabel(window.label), p2: remainingPercent(window.usedPercent) })}
            >
              <div className="quota-header">
                <span className="quota-label">{`${window.providerLabel} · ${localizeLabel(window.label)}`}</span>
                <span className="quota-value">{t("{p0}% remaining", { p0: remainingPercent(window.usedPercent) })}</span>
              </div>
              <div
                className="progress-bar"
                role="progressbar"
                aria-label={t("{p0} {p1} remaining quota", { p0: window.providerLabel, p1: localizeLabel(window.label) })}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={remainingPercent(window.usedPercent)}
                aria-valuetext={t("{p0}% remaining", { p0: remainingPercent(window.usedPercent) })}
              >
                <div className="progress-fill" style={getRemainingProgressStyle(window.usedPercent)} />
              </div>
              {summary?.failed && <div className="error-context">{t("Stale data · Refresh or check your connection")}</div>}
              <div className="overview-timing">
                {summary?.lastSuccessAt != null && <span>{t("Last successful read {time}", { time: new Date(summary.lastSuccessAt).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' }) })}</span>}
                {window.resetLabel && <span>{window.resetAtMs ? formatResetTime(window.resetAtMs / 1000) : undefined} {t("until reset")}</span>}
              </div>
            </button>
          ); }) : (
            <div className="no-data">{summaries.some((summary) => summary.loading)
              ? t("Checking your services…")
              : t("Connect a service to see quota usage.")}</div>
          )}
        </div>
      </div>



      {sections.tips && <SmartTip message={getHighUsageTip(mostConstrained.filter((window) => !summaries.find((summary) => summary.id === window.provider)?.failed))} />}

      {(sections.timeline || sections.cost) && (
        <details className="usage-details" onToggle={(event) => setDetailsOpen(event.currentTarget.open)}>
          <summary>{t("Cost and reset details")}</summary>
          {detailsOpen && sections.timeline && <ResetTimeline windows={upcomingResets} />}
          {detailsOpen && sections.cost && showCostSummary && (
            <CostSummarySection source={ALL_COST_SOURCES} refreshKey={costRefreshKey} showTrend={sections.trend} />
          )}
        </details>
      )}
    </div>
  );
}
