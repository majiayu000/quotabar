import { describe, expect, test, vi } from 'vitest';
import { getSavedTrayEnabled, resolveTrayVisible, saveTrayEnabled, shouldShowTray } from '../src/services/tray_visibility';
import type { TrayServiceName } from '../src/services/tray_visibility';

import { getInitialTrayEnabledState } from '../src/services/app_state';

describe('tray visibility storage recovery', () => {
  test('does not reopen hidden trays during a failed preference refresh', () => {
    const keys = new Map(Object.entries({
      'claude-tray-enabled': 'false', 'codex-tray-enabled': 'true',
      'cursor-tray-enabled': 'false', 'grok-tray-enabled': 'false',
    }));
    let unreadable = false;
    const setItem = vi.fn((key: string, value: string) => { keys.set(key, value); });
    vi.stubGlobal('localStorage', { getItem(key: string) {
      if (unreadable) throw new Error('fixture');
      return keys.get(key) ?? null;
    }, setItem });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const visible = () => Object.entries(getInitialTrayEnabledState())
      .filter(([, enabled]) => shouldShowTray(enabled, false)).map(([id]) => id);
    try {
      expect(visible()).toEqual(['codex']);
      unreadable = true;
      expect(visible()).toEqual(['codex']);
      expect(setItem).not.toHaveBeenCalled();
      unreadable = false;
      keys.set('cursor-tray-enabled', 'true');
      expect(visible()).toEqual(['codex', 'cursor']);
      unreadable = true;
      expect(visible()).toEqual(['codex', 'cursor']);
      expect(log).toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); log.mockRestore(); }
  });

  test('keeps an applied toggle through a failed read but honors actual deletions and corrupt data', () => {
    const keys = new Map<string, string>();
    let unreadable = false;
    vi.stubGlobal('localStorage', { getItem(key: string) {
      if (unreadable) throw new Error('fixture');
      return keys.get(key) ?? null;
    }, setItem(key: string, value: string) { keys.set(key, value); } });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(saveTrayEnabled('cursor', false)).toBe(true);
      unreadable = true;
      expect(getSavedTrayEnabled('cursor')).toBe(false);
      unreadable = false;
      keys.delete('cursor-tray-enabled');
      expect(getSavedTrayEnabled('cursor')).toBe(true);
      expect(saveTrayEnabled('cursor', false)).toBe(true);
      keys.set('cursor-tray-enabled', 'bad');
      expect(getSavedTrayEnabled('cursor')).toBe(true);
      unreadable = true;
      expect(getSavedTrayEnabled('cursor')).toBe(true);
    } finally { vi.unstubAllGlobals(); log.mockRestore(); }
  });
});

describe('shouldShowTray', () => {
  test('shows tray whenever it is enabled', () => {
    expect(shouldShowTray(true, true)).toBe(true);
    expect(shouldShowTray(true, false)).toBe(true);
    expect(shouldShowTray(false, true)).toBe(false);
    expect(shouldShowTray(false, false)).toBe(false);
  });
});

describe('resolveTrayVisible', () => {
  const enabled: TrayServiceName[] = ['codex', 'grok'];

  test('keeps every enabled provider visible when cycle is off', () => {
    expect(resolveTrayVisible('codex', enabled, false, 0)).toBe(true);
    expect(resolveTrayVisible('grok', enabled, false, 0)).toBe(true);
    expect(resolveTrayVisible('claude', enabled, false, 0)).toBe(false);
  });

  test('cycle mode shows only one candidate at a time', () => {
    expect(resolveTrayVisible('codex', enabled, true, 0)).toBe(true);
    expect(resolveTrayVisible('grok', enabled, true, 0)).toBe(false);
    expect(resolveTrayVisible('codex', enabled, true, 1)).toBe(false);
    expect(resolveTrayVisible('grok', enabled, true, 1)).toBe(true);
  });

  test('a single candidate stays visible even when cycle is on', () => {
    expect(resolveTrayVisible('codex', ['codex'], true, 4)).toBe(true);
  });
});
