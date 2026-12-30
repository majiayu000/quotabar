import { t } from '../i18n';
import weeklyReference from './codex_weekly_reference.json';
import type { CodexRateLimitWindow, CodexWeeklyQuota, CodexWeeklyValueError, CodexWeeklyValueEstimate } from '../types/models';

const community = weeklyReference.community;

function positive(value?: number | null): value is number {
  return value != null && Number.isFinite(value) && value > 0;
}

export function communityIsStale(through: string, now = Date.now()) {
  const age = now - Date.parse(through);
  return !Number.isFinite(age) || age < 0 || age > 14 * 86_400_000;
}

export function getWeeklyTokenCapacity(estimate: CodexWeeklyValueEstimate | null) {
  const stale = communityIsStale(community.dataThrough);
  const models = [
    ['gpt-6.3-astra', 'GPT-6.3 Astra', estimate?.astraEquivalentWeeklyTokens, community.astraWeeklyTokens],
    ['gpt-6.2-sol', 'GPT-6.2 Sol', estimate?.solEquivalentWeeklyTokens, community.solWeeklyTokens],
  ] as const;
  const local = models.map(([id, label, equivalent]) => {
    const sample = estimate?.modelEstimates.find((row) => row.model === id);
    // The SDK only attributes uninterrupted, single-model spans. Do not
    // multiply observed consumption by plan promotions a second time.
    if (sample && sample.sampleUsedPct >= 5 && sample.sampleUsedPct <= (estimate?.usedPct ?? 0)
      && positive(sample.sampleTokens) && positive(sample.estimatedWeeklyTokens)) {
      return { label, tokens: sample.estimatedWeeklyTokens, samplePct: sample.sampleUsedPct };
    }
    return { label, tokens: positive(equivalent) ? equivalent : null, samplePct: null };
  });
  if (local.some((row) => row.tokens !== null)) {
    return { source: 'local' as const, rows: local, stale: false };
  }
  return {
    source: 'community' as const, stale,
    rows: models.map(([, label, , tokens]) => ({
      label, tokens: !stale && positive(tokens) ? tokens : null, samplePct: null,
    })),
  };
}

// Estimate the remaining workload directly from the account's measured burn.
// This incorporates the actual speed mix even when logs omit the service tier.
export function remainingWorkload(estimate: CodexWeeklyValueEstimate, now = Date.now()) {
  const { usedPct, observedTokens, resetsAt } = estimate;
  const reset = Date.parse(resetsAt);
  if (!Number.isFinite(reset) || reset <= now || !positive(observedTokens)
    || !Number.isFinite(usedPct) || usedPct < 5 || usedPct > 100) return null;
  return Math.floor(observedTokens * (100 - usedPct) / usedPct);
}

export function weeklyPaceForecast(quota: CodexWeeklyQuota | null, now = Date.now(), officialResetSeconds?: number) {
  if (!quota || !Number.isFinite(quota.usedPct) || quota.usedPct < 5 || quota.usedPct >= 100) return undefined;
  const localReset = Date.parse(quota.resetsAt);
  const resetAtMs = officialResetSeconds === undefined ? localReset : officialResetSeconds * 1000;
  if (!(localReset > now) || !Number.isFinite(resetAtMs) || resetAtMs <= now) return undefined;
  const exhaustAtMs = Date.parse(quota.estimatedDepletionAt ?? '');
  if (exhaustAtMs > now && exhaustAtMs < localReset) {
    return exhaustAtMs < resetAtMs
      ? { kind: 'before_reset' as const, exhaustAtMs, resetAtMs }
      : { kind: 'after_reset' as const, resetAtMs };
  }
  // A percentage projected only through the local reset cannot establish a later safe horizon.
  return resetAtMs <= localReset && quota.projectedPctAtReset > 0 && quota.projectedPctAtReset < 100
    ? { kind: 'after_reset' as const, resetAtMs } : undefined;
}

export type DisplayCheck =
  | { ok: true }
  | { ok: false; kind: 'hard' | 'soft'; message: string };

export function isSoftDisplayCheck(
  check: DisplayCheck | null,
): check is { ok: false; kind: 'soft'; message: string } {
  return check != null && !check.ok && check.kind === 'soft';
}

export function isHardDisplayCheck(
  check: DisplayCheck | null,
): check is { ok: false; kind: 'hard'; message: string } {
  return check != null && !check.ok && check.kind === 'hard';
}

export function getLocalCapacityUnavailableMessage(
  estimate: CodexWeeklyValueEstimate | null,
  check: DisplayCheck | null,
  error: CodexWeeklyValueError | null,
): string {
  const nextStep = t("Use Codex on this device, then tap Refresh.");
  const reason = error?.unpricedModels
    ? t("Weekly value unavailable because prices are missing for {models}.", { models: error.unpricedModels })
    : error
      ? t("Weekly value could not be calculated. See diagnostics for details.")
      : isHardDisplayCheck(check)
        ? check.message
        : estimate
          ? t("Local usage is not enough to convert into Astra tokens yet.")
          : t("No local weekly snapshot yet.");
  return `${reason} ${nextStep}`;
}

export function checkWeeklyValueEstimate(
  estimate: CodexWeeklyValueEstimate,
  official: CodexRateLimitWindow,
): DisplayCheck {
  if (
    !Number.isFinite(estimate.observedCostUsd)
    || estimate.observedCostUsd <= 0
    || !Number.isFinite(estimate.estimatedWeeklyValueUsd)
    || estimate.estimatedWeeklyValueUsd <= 0
    || !Number.isFinite(estimate.observedTokens)
    || estimate.observedTokens <= 0
    || !Number.isFinite(estimate.estimatedWeeklyTokens)
    || estimate.estimatedWeeklyTokens <= 0
  ) {
    return { ok: false, kind: 'hard', message: t("The local weekly value estimate contains invalid totals.") };
  }
  if (estimate.usedPct !== official.usedPercent) {
    return { ok: false, kind: 'hard', message: t("The local weekly value estimate does not match the quota usage.") };
  }
  const estimateObservedAt = Date.parse(estimate.observedAt);
  const now = Date.now();
  if (!Number.isFinite(estimateObservedAt)) {
    return {
      ok: false,
      kind: 'hard',
      message: t("The local weekly value estimate is stale or has an invalid observation time."),
    };
  }
  if (estimateObservedAt > now + 5 * 60 * 1000) {
    return {
      ok: false,
      kind: 'hard',
      message: t("The local weekly value estimate is stale or has an invalid observation time."),
    };
  }
  const estimateReset = Date.parse(estimate.resetsAt);
  const officialReset = (official.resetsAt ?? 0) * 1000;
  if (
    !Number.isFinite(estimateReset)
    || officialReset <= now
    || estimateReset !== officialReset
  ) {
    return { ok: false, kind: 'hard', message: t("The local weekly value estimate does not match the quota reset.") };
  }
  if (now - estimateObservedAt > 10 * 60 * 1000) {
    return {
      ok: false,
      kind: 'soft',
      message: t("The local weekly value estimate is stale or has an invalid observation time."),
    };
  }
  return { ok: true };
}

export function checkWeeklyQuotaWindow(
  quota: CodexWeeklyQuota,
  official?: CodexRateLimitWindow,
): DisplayCheck {
  if (!official) {
    return { ok: false, kind: 'hard', message: t("The official weekly quota window is unavailable.") };
  }
  if (!Number.isFinite(official.windowMinutes) || (official.windowMinutes ?? 0) <= 0) {
    return { ok: false, kind: 'hard', message: t("The official weekly window length is unavailable.") };
  }
  if (official.windowMinutes !== quota.windowMinutes) {
    return { ok: false, kind: 'hard', message: t("The local pace snapshot does not match the official weekly window.") };
  }
  const officialReset = official.resetsAt;
  if (!Number.isFinite(officialReset) || (officialReset ?? 0) <= 0) {
    return { ok: false, kind: 'hard', message: t("The official weekly reset time is unavailable.") };
  }
  const localReset = Date.parse(quota.resetsAt) / 1000;
  if (!Number.isFinite(localReset) || localReset <= 0) {
    return { ok: false, kind: 'hard', message: t("The local pace snapshot has an invalid reset time.") };
  }
  if (Math.abs(localReset - (officialReset ?? 0)) > 5 * 60) {
    return { ok: false, kind: 'hard', message: t("The local pace snapshot does not match the current official reset.") };
  }
  const observedAt = Date.parse(quota.observedAt);
  const now = Date.now();
  if ((officialReset ?? 0) * 1000 <= now) {
    return { ok: false, kind: 'hard', message: t("The official weekly quota window is unavailable.") };
  }
  if (!Number.isFinite(observedAt)) {
    return { ok: false, kind: 'hard', message: t("The local pace snapshot has an invalid observation time.") };
  }
  if (observedAt > now + 5 * 60 * 1000) {
    return { ok: false, kind: 'hard', message: t("The local pace snapshot is dated in the future.") };
  }
  if (now - observedAt > 30 * 60 * 1000) {
    return { ok: false, kind: 'soft', message: t("The local pace snapshot is older than 30 minutes.") };
  }
  if (Math.abs(quota.usedPct - official.usedPercent) > 1) {
    return { ok: false, kind: 'hard', message: t("The local pace usage does not match the current official usage.") };
  }
  return { ok: true };
}

export function formatLocalExtrasPaused(observedAtMs: number, now = Date.now()): string {
  const minutes = Math.max(1, Math.round((now - observedAtMs) / 60_000));
  return t("Local extras paused · Codex CLI has not refreshed in {p0}m", { p0: minutes });
}

export function isWeeklyExhausted(usedPercent?: number): boolean {
  return typeof usedPercent === 'number' && Number.isFinite(usedPercent) && usedPercent >= 100;
}
