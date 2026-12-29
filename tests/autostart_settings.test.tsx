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
  const legacyKey = 'claude-quota-monthly-budgets';
  const key = (source: string) => `${legacyKey}:v2:${source}`;
  const events = new EventTarget();
  const stored = new Map<string, string>();
  let renderer: ReactTestRenderer;
  const getItem = vi.fn((name: string) => stored.get(name) ?? null);
  const setItem = vi.fn((name: string, value: string) => { stored.set(name, value); });
  const budget = (provider: string, from = renderer) => from.root.findByProps({
    'aria-label': provider + ' monthly budget in USD',
  });
  const sync = async (name: string | null) => act(async () => {
    events.dispatchEvent(Object.assign(new Event('storage'), { key: name }));
  });
  const edit = async (provider: string, value: string) =>
    act(async () => budget(provider).props.onChange({ target: { value } }));
  const mount = async () => {
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(<StrictMode><SettingsView {...settingsProps()} /></StrictMode>);
    });
    return view;
  };

  beforeEach(async () => {
    getItem.mockReset();
    setItem.mockReset();
    stored.clear();
    stored.set(legacyKey, JSON.stringify({ claude: 40 }));
    vi.stubGlobal('localStorage', { getItem, setItem });
    vi.stubGlobal('window', events);
    renderer = await mount();
    getItem.mockClear();
    setItem.mockClear();
  });

  afterEach(async () => {
    getItem.mockReset();
    stored.clear();
    await sync(null);
    await act(async () => renderer.unmount());
    vi.unstubAllGlobals();
  });

  it('keeps both saved amounts on an incomplete number edit but allows an intentional clear', async () => {
    const price = () => renderer.root.findByProps({ 'aria-label': 'Claude monthly plan price in USD' });
    await act(async () => price().props.onChange({ target: { value: '40' } }));
    setItem.mockClear();
    for (const control of [price, () => budget('Claude')]) {
      await act(async () => control().props.onChange({ target: { value: '', validity: { badInput: true } } }));
      expect(control().props.value).toBe(40);
    }
    expect(setItem).not.toHaveBeenCalled();
    await act(async () => renderer.unmount());
    renderer = await mount();
    expect(price().props.value).toBe(40);
    expect(budget('Claude').props.value).toBe(40);
    for (const control of [price, () => budget('Claude')]) {
      await act(async () => control().props.onChange({ target: { value: '', validity: { badInput: false } } }));
      expect(control().props.value).toBe('');
    }
    await act(async () => renderer.unmount());
    renderer = await mount();
    expect(price().props.value).toBe('');
    expect(budget('Claude').props.value).toBe('');
  });

  it('syncs legacy and provider updates and clear without echoing storage events', async () => {
    stored.set(legacyKey, JSON.stringify({ claude: 60 }));
    await sync('other-setting');
    expect(budget('Claude').props.value).toBe(40);
    await sync(legacyKey);
    expect(budget('Claude').props.value).toBe(60);
    stored.set(key('claude'), '42');
    await sync(key('claude'));
    expect(budget('Claude').props.value).toBe(42);
    stored.clear();
    await sync(null);
    expect(budget('Claude').props.value).toBe('');
    expect(setItem).not.toHaveBeenCalled();
    await act(async () => renderer.update(<></>));
    getItem.mockClear();
    await sync(legacyKey);
    expect(getItem).not.toHaveBeenCalled();
  });

  it('cannot erase a newer external provider when its reads fail', async () => {
    const failure = vi.fn();
    const unsubscribe = subscribeStorageReadFailures(failure);
    failure.mockClear();
    try {
      stored.set(key('cursor'), '18');
      getItem.mockImplementation((name) => {
        if (name === key('cursor')) throw new Error('temporarily unavailable');
        return stored.get(name) ?? null;
      });
      await sync(key('cursor'));
      expect(budget('Cursor').props.value).toBe('');
      await edit('Codex', '25');
      expect(setItem.mock.calls).toEqual([[key('codex'), '25']]);
      expect(stored.get(key('cursor'))).toBe('18');
      expect(budget('Claude').props.value).toBe(40);
      expect(budget('Codex').props.value).toBe(25);
      expect(failure).toHaveBeenCalled();
      getItem.mockReset();
      await sync(key('cursor'));
      expect(budget('Cursor').props.value).toBe(18);
    } finally {
      unsubscribe();
    }
  });

  it('does not erase an independently interleaved provider write', async () => {
    setItem.mockImplementationOnce((name, value) => {
      // A different WebView completes its write before this write takes effect.
      stored.set(key('cursor'), '18');
      stored.set(name, value);
    });
    await edit('Codex', '25');
    expect(stored.get(key('cursor'))).toBe('18');
    expect(stored.get(key('codex'))).toBe('25');
    expect(setItem.mock.calls).toEqual([[key('codex'), '25']]);
    expect(budget('Cursor').props.value).toBe(18);
  });

  it('keeps only the failed provider in a session overlay across successful unrelated edits and remount', async () => {
    setItem.mockImplementationOnce(() => { throw new Error('temporarily read-only'); });
    await edit('Codex', '14');
    expect(budget('Codex').props.value).toBe(14);
    expect(stored.has(key('codex'))).toBe(false);
    stored.set(key('cursor'), '18');
    await edit('Claude', '75');
    expect(budget('Codex').props.value).toBe(14);
    expect(budget('Cursor').props.value).toBe(18);
    expect(stored.has(key('codex'))).toBe(false);
    await act(async () => renderer.unmount());
    renderer = await mount();
    expect(budget('Codex').props.value).toBe(14);
    stored.set(key('codex'), '32');
    await sync(key('codex'));
    expect(budget('Codex').props.value).toBe(32);
    await edit('Claude', '78');
    expect(stored.get(key('cursor'))).toBe('18');
    expect(stored.get(key('codex'))).toBe('32');
  });

  it('keeps a cleared legacy amount absent after remount and notifies other mounted views', async () => {
    const second = await mount();
    try {
      await edit('Claude', '');
      expect(budget('Claude', second).props.value).toBe('');
      expect(stored.get(key('claude'))).toBe('null');
      expect(stored.get(legacyKey)).toBe(JSON.stringify({ claude: 40 }));
      await act(async () => renderer.unmount());
      renderer = await mount();
      expect(budget('Claude').props.value).toBe('');
    } finally {
      await act(async () => second.unmount());
    }
  });
});
