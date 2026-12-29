import { useEffect, useRef, useState } from 'react';
import {
  getSavedMonthlyBudgets,
  isMonthlyBudgetStorageKey,
  MONTHLY_BUDGETS_UPDATED,
  refreshMonthlyBudgets,
  saveMonthlyBudget,
} from '../services/budget';
import type { CostSource } from '../types/models';

/** The tray and workspace can both keep Settings or a cost panel mounted. */
export function useMonthlyBudgets() {
  const [budgets, setBudgets] = useState(getSavedMonthlyBudgets);
  const current = useRef(budgets);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = (event: StorageEvent) => {
      if (!isMonthlyBudgetStorageKey(event.key)) return;
      current.current = refreshMonthlyBudgets(current.current, event.key);
      setBudgets(current.current);
    };
    const local = (event: Event) => {
      const { detail } = event as CustomEvent<{ source: CostSource; value: number | null }>;
      current.current = refreshMonthlyBudgets(current.current, undefined, detail);
      setBudgets(current.current);
    };
    window.addEventListener('storage', sync);
    window.addEventListener(MONTHLY_BUDGETS_UPDATED, local);
    // Another window can save after the initial render but before these listeners mount.
    current.current = refreshMonthlyBudgets(current.current);
    setBudgets(current.current);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(MONTHLY_BUDGETS_UPDATED, local);
    };
  }, []);

  function updateBudget(source: CostSource, raw: string) {
    const amount = Number(raw);
    const value = !raw.trim() || !Number.isFinite(amount) || amount <= 0 ? null : amount;
    saveMonthlyBudget(source, value);
    const detail = { source, value };
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(MONTHLY_BUDGETS_UPDATED, { detail }));
    } else {
      current.current = refreshMonthlyBudgets(current.current, undefined, detail);
      setBudgets(current.current);
    }
  }

  return [budgets, updateBudget] as const;
}
