import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import GrokPanel from '../src/components/GrokPanel';
import { backend } from '../src/services/backend';
import type { GrokData } from '../src/types/models';

let view: ReactTestRenderer | undefined;
afterEach(async () => {
  if (view) await act(async () => view?.unmount());
  view = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(['reject', 'payload'] as const)('keeps stale Grok advice hidden during retry after %s', async (failure) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const reading: GrokData = { connected: true, percentage: 96, products: [] };
  const get = vi.spyOn(backend, 'getGrokInfo').mockResolvedValueOnce(reading);
  if (failure === 'reject') get.mockRejectedValueOnce(new Error('offline'));
  else get.mockResolvedValueOnce({ ...reading, error: 'offline' });
  let finish!: (data: GrokData) => void;
  get.mockImplementationOnce(() => new Promise<GrokData>((resolve) => { finish = resolve; }));
  const panel = (nonce: number) => <GrokPanel autoRefreshIntervalMs={0} manualRefreshNonce={nonce} />;
  const count = (className: string) => view!.root.findAllByProps({ className }).length;

  await act(async () => { view = create(panel(0)); });
  expect(count('smart-tip')).toBe(1);
  await act(async () => { view!.update(panel(1)); });
  expect(count('error-context')).toBe(1);
  expect(count('smart-tip')).toBe(0);
  await act(async () => { view!.update(panel(2)); });
  expect(get).toHaveBeenCalledTimes(3);
  expect(count('error-context')).toBe(1);
  expect(count('smart-tip')).toBe(0);
  await act(async () => { finish({ ...reading, percentage: 91 }); });
  expect(count('error-context')).toBe(0);
  expect(count('smart-tip')).toBe(1);
});
