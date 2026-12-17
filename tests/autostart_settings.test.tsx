import { createElement, StrictMode } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SettingsView from '../src/components/SettingsView';
import { subscribeStorageReadFailures } from '../src/services/storage';
import {
  AUTOSTART_STATUS_FAILURE_MESSAGE,
  AUTOSTART_UPDATE_FAILURE_MESSAGE,
} from '../src/services/autostart';
import type { TrayToggleEntry } from '../src/components/TrayToggles';

const autostart = vi.hoisted(() => ({
  readAutostartEnabled: vi.fn(),
  setAutostartEnabled: vi.fn(),
}));

vi.mock('../src/services/autostart', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/services/autostart')>();
  return {
    ...actual,
    readAutostartEnabled: autostart.readAutostartEnabled,
    setAutostartEnabled: autostart.setAutostartEnabled,
  };
});

const trayEntries: TrayToggleEntry[] = [
  { service: 'claude', label: 'Claude Tray', enabled: true, canDisable: true, connected: true, connectedHint: 'Ready', disconnectedHint: 'Sign in' },
];

function settingsProps(overrides: Partial<Parameters<typeof SettingsView>[0]> = {}) {
  return {
    uiScale: 1 as const, uiScaleBusy: false, onUiScaleChange: () => {},
    isMacOS: true,
    theme: 'light' as const,
    dockHidden: false,
    trayEntries,
    panelSections: { timeline: true, cost: true, trend: true, tips: true },
    trayStyle: 'percent' as const,
    trayCycle: false,
    events: [],
    notificationSettings: { q80: true, q95: true, q100: true, bonusReady: true, bonus: false },
    switcherVisibility: { claude: true, codex: true, cursor: true, grok: true, antigravity: true },
    onClose: () => {},
    onThemeChange: () => {},
    onDockToggle: () => {},
    onTrayToggle: () => {},
    onPanelSectionToggle: () => {},
    onTrayStyleChange: () => {},
    onTrayCycleToggle: () => {},
    onNotificationToggle: () => {},
    onSwitcherToggle: () => {},
    onApplyPreset: () => {},
    onSelectEventProvider: () => {},
    ...overrides,
  };
}

function launchSwitch(renderer: ReactTestRenderer) {
  return renderer.root.findByProps({ 'aria-label': 'Launch at Login' });
}

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  autostart.readAutostartEnabled.mockReset().mockResolvedValue({ status: 'ok', enabled: false });
  autostart.setAutostartEnabled.mockReset().mockResolvedValue({ status: 'ok', enabled: true });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Launch at Login settings row', () => {
  it('reflects an existing OS login item after load', async () => {
    autostart.readAutostartEnabled.mockResolvedValue({ status: 'ok', enabled: true });
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(SettingsView, settingsProps()));
      await Promise.resolve();
    });

    expect(launchSwitch(renderer).props['aria-checked']).toBe(true);
    await act(async () => renderer.unmount());
  });

  it('offers a read-only recheck instead of an off switch when status cannot be read', async () => {
    autostart.readAutostartEnabled.mockResolvedValue({
      status: 'failure',
      message: AUTOSTART_STATUS_FAILURE_MESSAGE,
    });
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(SettingsView, settingsProps()));
      await Promise.resolve();
    });

    expect(renderer.root.findAllByProps({ 'aria-label': 'Launch at Login' })).toHaveLength(0);
    expect(renderer.root.findByProps({ role: 'alert' }).props.children).toBe(
      AUTOSTART_STATUS_FAILURE_MESSAGE,
    );
    autostart.readAutostartEnabled.mockResolvedValue({ status: 'ok', enabled: true });
    await act(async () => {
      renderer.root.findAllByType('button').find((button) => button.props.children === 'Check again')!.props.onClick();
    });
    expect(launchSwitch(renderer).props['aria-checked']).toBe(true);
    expect(autostart.setAutostartEnabled).not.toHaveBeenCalled();
    expect(renderer.root.findAllByProps({ role: 'alert' })).toHaveLength(0);
    await act(async () => renderer.unmount());
  });

  it('rechecks uncertain writes without writing the login item again', async () => {
    const onAutostartNotice = vi.fn();
    autostart.setAutostartEnabled.mockResolvedValue({
      status: 'failure',
      message: AUTOSTART_UPDATE_FAILURE_MESSAGE,
    });
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(SettingsView, settingsProps({ onAutostartNotice })));
      await Promise.resolve();
    });

    await act(async () => {
      launchSwitch(renderer).props.onClick();
      await Promise.resolve();
    });

    expect(renderer.root.findAllByProps({ 'aria-label': 'Launch at Login' })).toHaveLength(0);
    expect(onAutostartNotice).toHaveBeenCalledExactlyOnceWith(AUTOSTART_UPDATE_FAILURE_MESSAGE);
    expect(renderer.root.findByProps({ role: 'alert' }).props.children).toBe(
      AUTOSTART_UPDATE_FAILURE_MESSAGE,
    );
    autostart.readAutostartEnabled.mockResolvedValue({ status: 'ok', enabled: true });
    await act(async () => {
      renderer.root.findAllByType('button').find((button) => button.props.children === 'Check again')!.props.onClick();
    });
    expect(launchSwitch(renderer).props['aria-checked']).toBe(true);
    expect(autostart.setAutostartEnabled).toHaveBeenCalledTimes(1);
    await act(async () => renderer.unmount());
  });

  it('turns on after a confirmed login-item write', async () => {
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(SettingsView, settingsProps()));
      await Promise.resolve();
    });

    await act(async () => {
      launchSwitch(renderer).props.onClick();
      await Promise.resolve();
    });

    expect(autostart.setAutostartEnabled).toHaveBeenCalledExactlyOnceWith(true);
    expect(launchSwitch(renderer).props['aria-checked']).toBe(true);
    expect(renderer.root.findAllByProps({ role: 'alert' })).toHaveLength(0);
    await act(async () => renderer.unmount());
  });
});

describe('interface size settings row', () => {
  it('exposes three sizes and disables changes while native zoom is applying', async () => {
    const onUiScaleChange = vi.fn();
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(SettingsView, settingsProps({ uiScale: 1.25, onUiScaleChange }))); });
    const select = renderer.root.findByProps({ 'aria-label': 'Interface size' });
    expect(select.props.value).toBe(1.25);
    expect(select.findAllByType('option').map((option) => option.props.value)).toEqual([1, 1.25, 1.5]);
    await act(async () => select.props.onChange({ target: { value: '1.5' } }));
    expect(onUiScaleChange).toHaveBeenCalledWith(1.5);
    await act(async () => renderer.update(createElement(SettingsView, settingsProps({ uiScaleBusy: true }))));
    expect(renderer.root.findByProps({ 'aria-label': 'Interface size' }).props.disabled).toBe(true);
    await act(async () => renderer.unmount());
  });
});

describe('monthly budget settings', () => {
  const key = 'claude-quota-monthly-budgets';
  const events = new EventTarget();
  let renderer: ReactTestRenderer;
  let stored: string | null;
  const getItem = vi.fn((name: string) => name === key ? stored : null);
  const setItem = vi.fn((name: string, value: string) => { if (name === key) stored = value; });
  const budget = (provider: string) => renderer.root.findByProps({
    'aria-label': provider + ' monthly budget in USD',
  });
  const sync = async (name: string | null) => act(async () => {
    events.dispatchEvent(Object.assign(new Event('storage'), { key: name }));
  });

  beforeEach(async () => {
    getItem.mockReset();
    stored = JSON.stringify({ claude: 40 });
    vi.stubGlobal('localStorage', { getItem, setItem });
    vi.stubGlobal('window', events);
    await act(async () => {
      renderer = create(<StrictMode><SettingsView {...settingsProps()} /></StrictMode>);
    });
    getItem.mockClear();
    setItem.mockClear();
  });

  afterEach(async () => {
    await act(async () => renderer.unmount());
    vi.unstubAllGlobals();
  });

  it('syncs edits from another window and clear once without echoing storage events', async () => {
    stored = JSON.stringify({ claude: 60 });
    await sync('other-setting');
    expect(budget('Claude').props.value).toBe(40);
    await sync(key);
    expect(budget('Claude').props.value).toBe(60);
    expect(getItem.mock.calls.filter(([name]) => name === key)).toHaveLength(1);
    stored = null;
    await sync(null);
    expect(budget('Claude').props.value).toBe('');
    expect(setItem).not.toHaveBeenCalled();
    await act(async () => renderer.update(<></>));
    getItem.mockClear();
    await sync(key);
    expect(getItem).not.toHaveBeenCalled();
  });

  it('preserves mounted budgets through failed sync and edit reads, then recovers', async () => {
    const failure = vi.fn();
    const unsubscribe = subscribeStorageReadFailures(failure);
    failure.mockClear(); // Ignore any read notice queued before this edit.
    try {
      getItem.mockImplementation((name) => {
        if (name === key) throw new Error('temporarily unavailable');
        return null;
      });
      await sync(key);
      expect(budget('Claude').props.value).toBe(40);
      await act(async () => budget('Codex').props.onChange({ target: { value: '25' } }));
      expect(JSON.parse(stored!)).toEqual({ claude: 40, codex: 25 });
      expect(failure).toHaveBeenCalledTimes(2);
      expect(setItem).toHaveBeenCalledTimes(1);
      getItem.mockReset();
      stored = JSON.stringify({ cursor: 12 });
      await sync(key);
      expect(budget('Claude').props.value).toBe('');
      expect(budget('Cursor').props.value).toBe(12);
    } finally {
      unsubscribe();
    }
  });

  it('keeps changes to other providers even before the storage event arrives', async () => {
    stored = JSON.stringify({ claude: 75, cursor: 10 });
    await act(async () => budget('Codex').props.onChange({ target: { value: '20' } }));
    expect(JSON.parse(stored!)).toEqual({ claude: 75, codex: 20, cursor: 10 });
    expect(budget('Claude').props.value).toBe(75);
    await act(async () => budget('Claude').props.onChange({ target: { value: '' } }));
    expect(JSON.parse(stored!)).toEqual({ codex: 20, cursor: 10 });
    expect(setItem).toHaveBeenCalledTimes(2);
  });
});
