export interface UsageInfo {
  used: number;
  limit: number;
  percentage: number;
  resetTime?: string;
}

export interface QuotaData {
  connected: boolean;
  session?: UsageInfo;
  weeklyTotal?: UsageInfo;
  weeklyOpus?: UsageInfo;
  weeklySonnet?: UsageInfo;
  weeklyDesign?: UsageInfo;
  weeklyFable5?: UsageInfo;
  error?: string;
  retryAt?: number | null;
}

export interface CodexData {
  connected: boolean;
  planType?: string;
  accountId?: string;
  subscriptionUntil?: string;
  email?: string;
  error?: string;
}

export interface CodexRateLimitWindow {
  usedPercent: number;
  windowMinutes?: number;
  resetsAt?: number;
}

export interface CodexCredits {
  hasCredits: boolean;
  unlimited: boolean;
  balance?: string;
}

export interface CodexRateLimits {
  connected: boolean;
  planType?: string;
  primary?: CodexRateLimitWindow;
  secondary?: CodexRateLimitWindow;
  credits?: CodexCredits;
  error?: string;
}

export interface CodexResetCredit {
  status: string;
  title?: string;
  grantedAt?: string;
  expiresAt?: string;
}

export interface CodexResetCredits {
  connected: boolean;
  availableCount: number;
  credits: CodexResetCredit[];
  error?: string;
}

export type CodexQuotaStatus = 'on_track' | 'watch' | 'likely_exhausted' | 'exhausted';

export interface CodexWeeklyQuota {
  observedAt: string;
  resetsAt: string;
  estimatedDepletionAt?: string;
  windowMinutes: number;
  usedPct: number;
  remainingPct: number;
  projectedPctAtReset: number;
  status: CodexQuotaStatus;
}

export interface CodexWeeklyValueEstimate {
  observedAt: string;
  windowStartedAt: string;
  resetsAt: string;
  usedPct: number;
  observedCostUsd: number;
  estimatedWeeklyValueUsd: number;
  observedTokens: number;
  estimatedWeeklyTokens: number;
  astraEquivalentWeeklyTokens: number | null;
  solEquivalentWeeklyTokens?: number | null;
  modelEstimates: CodexModelTokenEstimate[];
}

export interface CodexModelTokenEstimate {
  model: string;
  estimatedWeeklyTokens: number | null;
  sampleTokens: number;
  sampleUsedPct: number;
}

export interface CodexWeeklyValueError {
  diagnostic: string;
  unpricedModels?: string;
}

export interface CodexWeeklyQuotaData {
  quota?: CodexWeeklyQuota;
  valueEstimate?: CodexWeeklyValueEstimate;
  valueEstimateError?: CodexWeeklyValueError;
  error?: string;
}

export interface CursorData {
  connected: boolean;
  planType?: string;
  email?: string;
  fastUsed?: number;
  fastLimit?: number;
  percentage?: number;
  autoPercent?: number;
  apiPercent?: number;
  onDemandEnabled?: boolean;
  onDemandUsedCents?: number;
  slowUsed?: number;
  resetAt?: string;
  error?: string;
}

export interface AntigravityData {
  connected: boolean;
  status: string;
  error?: string;
}

export interface GrokProductUsage {
  product: string;
  label: string;
  usagePercent?: number | null;
}

export interface GrokExtraCredits {
  onDemandUsedCents?: number | null;
  onDemandCapCents?: number | null;
  prepaidBalanceCents?: number | null;
}

export interface GrokValueEstimate {
  observedAt: string;
  windowStartedAt: string;
  resetsAt: string;
  usedPct: number;
  scaleUsedPct?: number;
  scaleProduct?: string;
  observedCostUsd: number;
  estimatedPeriodValueUsd: number;
  observedTokens: number;
  estimatedPeriodTokens: number;
  coveragePercent?: number;
  costIsLowerBound?: boolean;
}

export interface GrokData {
  connected: boolean;
  planType?: string;
  email?: string;
  percentage?: number;
  resetAt?: string;
  periodStartedAt?: string;
  periodType?: string;
  periodLabel?: string;
  products: GrokProductUsage[];
  extra?: GrokExtraCredits;
  valueEstimate?: GrokValueEstimate;
  valueEstimateError?: string;
  error?: string;
}

export type CostSource = 'claude' | 'codex' | 'cursor';

export interface CostTokenBreakdown {
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
}

export interface CostModelSummary {
  model: string;
  cost?: number | null;
  costUsd?: number | null;
  tokens: CostTokenBreakdown;
}

export interface CostRangeSummary {
  range: string;
  label: string;
  since?: string | null;
  until?: string | null;
  currency: string;
  cost?: number | null;
  costUsd?: number | null;
  costKind: string;
  estimatedCost?: number | null;
  estimatedCostUsd?: number | null;
  tokens: CostTokenBreakdown;
  models: CostModelSummary[];
  validEntries: number;
  skippedEntries: number;
  parseErrorEntries: number;
  elapsedMs: number;
}

export interface CostOverview {
  source: string;
  displayName: string;
  currency: string;
  generatedAt: string;
  cached: boolean;
  stale?: boolean;
  ranges: CostRangeSummary[];
}

export interface CostDailyPoint {
  date: string;
  cost?: number | null;
  costUsd?: number | null;
  totalTokens: number;
}

export interface CostDailySeries {
  source: string;
  currency: string;
  generatedAt: string;
  cached: boolean;
  stale?: boolean;
  days: CostDailyPoint[];
}
