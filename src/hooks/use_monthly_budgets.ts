import { useEffect, useState } from 'react';
import {
  getSavedMonthlyBudgets,
  MONTHLY_BUDGETS_STORAGE_KEY,
  readMonthlyBudgets,
  saveMonthlyBudgets,
  type MonthlyBudgets,
} from '../services/budget';
import type { CostSource } from '../types/models';

/** The tray and workspace can both keep Settings or a cost panel mounted. */
export function useMonthlyBudgets() {
  const [budgets, setBudgets] = useState<MonthlyBudgets>(getSavedMonthlyBudgets);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = (event: StorageEvent) => {
      if (event.key === MONTHLY_BUDGETS_STORAGE_KEY || event.key === null) {
        const latest = readMonthlyBudgets();
        if (latest !== null) setBudgets(latest);
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function updateBudget(source: CostSource, raw: string) {
    // Another window may have saved a different provider before its event arrives.
    const next = { ...(readMonthlyBudgets() ?? budgets) };
    const value = Number(raw);
    if (!raw.trim() || !Number.isFinite(value) || value <= 0) delete next[source];
    else next[source] = value;
    setBudgets(next);
    saveMonthlyBudgets(next);
  }

  return [budgets, updateBudget] as const;
}
