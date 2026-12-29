import { t, localizeLabel } from '../i18n';
import type { CSSProperties } from 'react';
import type { CodexRateLimits, CursorData, GrokData, QuotaData, UsageInfo } from '../types/models';
import { SERVICE_META, SERVICES } from './service_meta';
import type { TrayServiceName } from './tray_visibility';
import { formatResetTime, getProgressStyle, remainingPercent } from '../utils/quota_format';

export type AppTabName = TrayServiceName | 'all';
export type AppViewName = AppTabName | 'settings';

export interface ProviderReadState {
  retryAt?: number | null;
  error: string | null;
  readAt: number | null;
}

export interface ProviderSummary {
  readState?: ProviderReadState;
  id: TrayServiceName;
  label: string;
  shortLabel: string;
  initials: string;
  accent: string;
  connected: boolean;
  loading: boolean;
  usedPercent: number | null;
  statusText: string;
  usageLabel?: string;
  lastSuccessAt?: number | null;
  failed?: boolean;
}

export interface QuotaWindowSummary {
  provider: TrayServiceName;
  providerLabel: string;
  label: string;
  usedPercent: number;
  /** Stable provider-supplied window identity when display labels can coincide. */
  windowId?: string;
  resetLabel?: string;
  resetAtMs?: number;
}

export type QuotaWindowIdentity = Pick<QuotaWindowSummary, 'provider' | 'label' | 'windowId'>;
export type CodexWindowRole = 'primary' | 'secondary';

export function quotaWindowKey(window: QuotaWindowIdentity): string {
  return `${window.provider}:${window.windowId ?? window.label}`;
}

/** A legacy timeline can contain two same-label resets at different times. */
export function quotaResetRowKey(window: QuotaWindowIdentity & Pick<QuotaWindowSummary, 'resetAtMs'>): string {
  return window.windowId == null
    ? `${window.provider}-${window.label}-${window.resetAtMs}`
    : quotaWindowKey(window);
}

export function isProviderTab(tab: AppViewName): tab is TrayServiceName {
  return SERVICES.includes(tab as TrayServiceName);
}

export function getProviderStatusText(
  loading: boolean,
  connected: boolean,
  usedPercent: number | null,
  options?: { status?: string; connectedHint?: string },
): string {
  if (loading) return t("Syncing");
  if (!connected) {
    const status = options?.status?.trim().toLowerCase();
    const isPreview =
      status === 'preview' ||
      status === 'placeholder' ||
      options?.connectedHint === 'Preview';
    if (isPreview) return localizeLabel(options?.connectedHint ?? "Preview");
    return t("Offline");
  }
  if (usedPercent == null) return t("Ready");
  return t("{p0}% remaining", { p0: remainingPercent(usedPercent) });
}

export function buildProviderSummaries(
  connected: Record<TrayServiceName, boolean>,
  loading: Record<TrayServiceName, boolean>,
  usedPercent: Record<TrayServiceName, number | null>,
  reads?: Record<TrayServiceName, ProviderReadState>,
): ProviderSummary[] {
  return SERVICES.map((id) => {
    const meta = SERVICE_META[id];
    const isLoading = loading[id];
    const isConnected = connected[id];
    const pct = usedPercent[id];
    return {
      id,
      label: meta.label,
      shortLabel: meta.shortLabel,
      initials: meta.initials,
      accent: meta.accent,
      connected: isConnected,
      loading: isLoading,
      usedPercent: pct,
      statusText: getProviderStatusText(isLoading, isConnected, pct, {
        connectedHint: meta.connectedHint,
      }),
      readState: reads?.[id],
    };
  });
}

function resetAtMsFromValue(value?: string | number): number | undefined {
  if (!value) return undefined;
  const date = typeof value === 'number' ? new Date(value * 1000) : new Date(value);
  const time = date.getTime();
  return Number.isFinite(time) ? time : undefined;
}

function quotaWindow(
  provider: TrayServiceName,
  label: string,
  usage?: UsageInfo,
): QuotaWindowSummary | null {
  if (!usage || typeof usage.percentage !== 'number') return null;
  const resetAtMs = resetAtMsFromValue(usage.resetTime);
  return {
    provider,
    providerLabel: SERVICE_META[provider].label,
    label,
    usedPercent: usage.percentage,
    resetLabel: usage.resetTime ? formatResetTime(usage.resetTime, { expiredLabel: 'soon' }) : undefined,
    resetAtMs,
  };
}

export function buildClaudeQuotaWindows(quota: QuotaData | null): QuotaWindowSummary[] {
  if (!quota) return [];
  return [
    quotaWindow('claude', '5-hour usage', quota.session),
    quotaWindow('claude', '7-day usage', quota.weeklyTotal),
    quotaWindow('claude', 'Opus 7-day', quota.weeklyOpus),
    quotaWindow('claude', 'Sonnet 7-day', quota.weeklySonnet),
    quotaWindow('claude', 'Design 7-day', quota.weeklyDesign),
    quotaWindow('claude', 'Fable 7-day', quota.weeklyFable5),
  ].filter((item): item is QuotaWindowSummary => item !== null);
}

export function codexWindowLabel(minutes?: number): string {
  if (!minutes) return 'Usage limit';
  if (minutes >= 1440 && minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 7 ? 'Weekly' : `${days}d`;
  }
  if (minutes >= 60 && minutes % 60 === 0) {
    return `${minutes / 60}h`;
  }
  return `${minutes}m`;
}

export function codexWindowIdentity(role: CodexWindowRole, minutes?: number): QuotaWindowIdentity {
  return { provider: 'codex', windowId: `${role}:${minutes ?? 'unknown'}`, label: codexWindowLabel(minutes) };
}

export function buildCodexQuotaWindows(rateLimits: CodexRateLimits | null): QuotaWindowSummary[] {
  if (!rateLimits) return [];
  return (['primary', 'secondary'] as const).flatMap((role) => {
    const window = rateLimits[role];
    if (!window) return [];
    return [{
      ...codexWindowIdentity(role, window.windowMinutes),
      providerLabel: SERVICE_META.codex.label,
      usedPercent: window.usedPercent,
      resetLabel: window.resetsAt ? formatResetTime(window.resetsAt, { expiredLabel: 'soon' }) : undefined,
      resetAtMs: resetAtMsFromValue(window.resetsAt),
    }];
  });
}

export function getCodexTrayUsedPercent(rateLimits: CodexRateLimits | null): number | null {
  return sortMostConstrained(buildCodexQuotaWindows(rateLimits))[0]?.usedPercent ?? null;
}

export function buildCursorQuotaWindows(cursorData: CursorData | null): QuotaWindowSummary[] {
  if (!cursorData?.connected) return [];
  const resetLabel = cursorData.resetAt
    ? formatResetTime(cursorData.resetAt, { expiredLabel: 'soon' })
    : undefined;
  const resetAtMs = resetAtMsFromValue(cursorData.resetAt);
  const windows: QuotaWindowSummary[] = [];
  if (typeof cursorData.autoPercent === 'number') {
    windows.push({
      provider: 'cursor',
      providerLabel: SERVICE_META.cursor.label,
      label: 'Cursor Models',
      usedPercent: cursorData.autoPercent,
      resetLabel,
      resetAtMs,
    });
  }
  if (typeof cursorData.apiPercent === 'number') {
    windows.push({
      provider: 'cursor',
      providerLabel: SERVICE_META.cursor.label,
      label: 'Other Models',
      usedPercent: cursorData.apiPercent,
      resetLabel,
      resetAtMs,
    });
  }
  if (windows.length > 0) return windows;
  if (typeof cursorData.percentage !== 'number') return [];
  return [{
    provider: 'cursor',
    providerLabel: SERVICE_META.cursor.label,
    label: 'Usage',
    usedPercent: cursorData.percentage,
    resetLabel,
    resetAtMs,
  }];
}

export function getCursorTrayUsedPercent(cursorData: CursorData | null): number | null {
  if (!cursorData) return null;
  if (typeof cursorData.autoPercent === 'number') return cursorData.autoPercent;
  if (typeof cursorData.percentage === 'number') return cursorData.percentage;
  return null;
}

export function getCursorAlertUsedPercent(
  source: CursorData | QuotaWindowSummary[] | null,
): number | null {
  if (source == null) return null;
  const windows = Array.isArray(source) ? source : buildCursorQuotaWindows(source);
  return sortMostConstrained(windows)[0]?.usedPercent ?? null;
}

export function grokPoolWindowLabel(data: Pick<GrokData, 'periodType' | 'periodLabel'>): string {
  if (data.periodType === 'monthly' || data.periodLabel === 'Monthly') {
    return "Monthly pool";
  }
  if (data.periodType === 'weekly' || data.periodLabel === 'Weekly') {
    return "Weekly pool";
  }
  return "Usage pool";
}

export function buildGrokQuotaWindows(grokData: GrokData | null): QuotaWindowSummary[] {
  if (!grokData?.connected) return [];
  const windows: QuotaWindowSummary[] = [];
  if (typeof grokData.percentage === 'number' && Number.isFinite(grokData.percentage)) {
    windows.push({
      provider: 'grok',
      providerLabel: SERVICE_META.grok.label,
      label: grokPoolWindowLabel(grokData),
      usedPercent: grokData.percentage,
      resetLabel: grokData.resetAt
        ? formatResetTime(grokData.resetAt, { expiredLabel: t("soon") })
        : undefined,
      resetAtMs: resetAtMsFromValue(grokData.resetAt),
    });
  }
  const extra = grokData.extra;
  if (
    extra
    && typeof extra.onDemandUsedCents === 'number'
    && Number.isFinite(extra.onDemandUsedCents)
    && typeof extra.onDemandCapCents === 'number'
    && Number.isFinite(extra.onDemandCapCents)
    && extra.onDemandCapCents > 0
    && typeof extra.prepaidBalanceCents === 'number'
    && Number.isFinite(extra.prepaidBalanceCents)
  ) {
    windows.push({
      provider: 'grok',
      providerLabel: SERVICE_META.grok.label,
      label: "Extra credits",
      usedPercent: Math.min(100, (extra.onDemandUsedCents / extra.onDemandCapCents) * 100),
    });
  }
  return windows;
}

export function summaryUsageLabel(service: TrayServiceName, windows: QuotaWindowSummary[], usedPercent: number | null): string | undefined {
  const matching = windows.filter((window) => window.provider === service && window.usedPercent === usedPercent);
  if (service === 'claude') {
    return (matching.find((window) => window.label === '7-day usage')
      ?? matching.find((window) => window.label !== '5-hour usage')
      ?? matching[0])?.label;
  }
  if (service === 'codex') return matching[matching.length - 1]?.label;
  return matching[0]?.label;
}

export function sortMostConstrained(windows: QuotaWindowSummary[]): QuotaWindowSummary[] {
  return [...windows].sort((a, b) => b.usedPercent - a.usedPercent);
}

export function sortUpcomingResets(windows: QuotaWindowSummary[], now = Date.now()): QuotaWindowSummary[] {
  return [...windows]
    .filter((window) => typeof window.resetAtMs === 'number' && window.resetAtMs >= now)
    .sort((a, b) => (a.resetAtMs ?? 0) - (b.resetAtMs ?? 0));
}

export function progressStyle(usedPercent: number): CSSProperties {
  return getProgressStyle(usedPercent);
}
