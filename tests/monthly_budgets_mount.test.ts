import { createElement, useLayoutEffect } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { useMonthlyBudgets } from '../src/hooks/use_monthly_budgets';
import { monthlyBudgetKey } from '../src/services/budget';

afterEach(() => { vi.unstubAllGlobals(); });

it.each([['35', 35], ['null', undefined]] as const)(
  'picks up a budget edit (%s) between render and subscription',
  async (updated, expected) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const events = new EventTarget();
    const key = monthlyBudgetKey('claude');
    const store = new Map([[key, '20']]);
    const setItem = vi.fn();
    vi.stubGlobal('window', events);
    vi.stubGlobal('localStorage', { getItem: (id: string) => store.get(id) ?? null, setItem });
    let amount: number | undefined;
    function Probe() {
      const [budgets] = useMonthlyBudgets();
      amount = budgets.claude;
      useLayoutEffect(() => {
        store.set(key, updated);
        events.dispatchEvent(Object.assign(new Event('storage'), { key }));
      }, []);
      return null;
    }
    let renderer: ReactTestRenderer | undefined;
    try {
      await act(async () => { renderer = create(createElement(Probe)); });
      expect(amount).toBe(expected);
      expect(setItem).not.toHaveBeenCalled();
    } finally {
      await act(async () => renderer?.unmount());
    }
  },
);
