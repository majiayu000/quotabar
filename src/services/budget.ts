import type { CostSource } from '../types/models';
import { readStorageValue, writeStorageItem } from './storage';

export type MonthlyBudgets = Partial<Record<CostSource, number>>;

export const BUDGET_SOURCES: CostSource[] = ['claude', 'codex', 'cursor'];

export const MONTHLY_BUDGETS_STORAGE_KEY = 'claude-quota-monthly-budgets';
export const MONTHLY_BUDGETS_UPDATED = 'quotabar:monthly-budget-updated';

export function monthlyBudgetKey(source: CostSource): string {
  return `${MONTHLY_BUDGETS_STORAGE_KEY}:v2:${source}`;
}

type BudgetValue = number | null;
type BudgetUpdate = { source: CostSource; value: BudgetValue };
const unsaved = new Map<CostSource, BudgetValue>();

function decodeAmount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error('Invalid saved budget value');
  }
  return value;
}

function readLegacyBudgets(notifyUser: boolean) {
  return readStorageValue(MONTHLY_BUDGETS_STORAGE_KEY, (raw) => {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid saved budgets');
    }
    const budgets: MonthlyBudgets = {};
    for (const key of BUDGET_SOURCES) {
      const value = (parsed as Record<string, unknown>)[key];
      if (value !== undefined) budgets[key] = decodeAmount(value);
    }
    return budgets;
  }, { notifyUser });
}

function setAmount(budgets: MonthlyBudgets, source: CostSource, value: BudgetValue) {
  if (value === null) delete budgets[source];
  else budgets[source] = value;
}

/** Refresh read-only legacy fallbacks and independent provider overrides.
 * A failed read is not an absent override. Keep the previous display in that case.
 */
export function refreshMonthlyBudgets(
  previous: MonthlyBudgets = {},
  externalKey?: string | null,
  localUpdate?: BudgetUpdate,
): MonthlyBudgets {
  const next = { ...previous };
  let legacy: ReturnType<typeof readLegacyBudgets> | undefined;
  let notified = false;
  for (const source of BUDGET_SOURCES) {
    if (localUpdate?.source === source) {
      setAmount(next, source, localUpdate.value);
      continue;
    }
    const key = monthlyBudgetKey(source);
    const external = externalKey === null || externalKey === key;
    const session = unsaved.get(source);
    if (!external && session !== undefined) {
      setAmount(next, source, session);
      continue;
    }
    const result = readStorageValue(key, (raw): BudgetValue => {
      const value: unknown = JSON.parse(raw);
      return value === null ? null : decodeAmount(value);
    }, { notifyUser: !notified });
    if (result.status === 'failure') {
      notified = true;
      if (session !== undefined) setAmount(next, source, session);
      continue;
    }
    if (result.status === 'value') {
      if (external) unsaved.delete(source);
      setAmount(next, source, result.value);
      continue;
    }
    legacy ??= readLegacyBudgets(!notified);
    if (legacy.status === 'failure') {
      notified = true;
      continue;
    }
    if (external) unsaved.delete(source);
    setAmount(next, source, legacy.status === 'value' ? legacy.value[source] ?? null : null);
  }
  return next;
}

export function getSavedMonthlyBudgets(): MonthlyBudgets {
  return refreshMonthlyBudgets();
}

export function saveMonthlyBudget(source: CostSource, value: BudgetValue): boolean {
  // Each edit writes only its provider. A tombstone suppresses the old map's value.
  // Failed writes stay in a separate display overlay; they cannot become a disk base.
  const saved = writeStorageItem(monthlyBudgetKey(source), JSON.stringify(value), {
    preserveSessionValue: false,
    notifyUser: true,
  });
  if (saved) unsaved.delete(source);
  else unsaved.set(source, value);
  return saved;
}

export function isMonthlyBudgetStorageKey(key: string | null): boolean {
  return key === null || key === MONTHLY_BUDGETS_STORAGE_KEY ||
    BUDGET_SOURCES.some((source) => monthlyBudgetKey(source) === key);
}

/**
 * Combined budget for the sources shown in a cost section.
 * Returns null when none of the sources has a budget configured.
 */
export function getBudgetForSources(
  budgets: MonthlyBudgets,
  sources: readonly CostSource[],
): number | null {
  let total = 0;
  let hasValue = false;
  for (const source of sources) {
    const value = budgets[source];
    if (value != null) {
      total += value;
      hasValue = true;
    }
  }
  return hasValue ? total : null;
}
