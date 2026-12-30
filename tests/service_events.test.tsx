import { message, renderText, type DisplayText } from '../src/i18n';
import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useServiceEvents } from '../src/hooks/use_service_events';
import { defaultServiceMap } from '../src/services/app_state';
import * as notifications from '../src/services/notifications';
import type { NotificationSettings } from '../src/services/notifications';
import type { ServiceMap } from '../src/services/app_state';

vi.mock('../src/services/notifications', async () => {
  const actual = await vi.importActual<typeof import('../src/services/notifications')>(
    '../src/services/notifications',
  );
  return {
    ...actual,
    notify: vi.fn(async () => ({ status: 'sent' as const })),
  };
});

const ALL_ON: NotificationSettings = {
  q80: true,
  q95: true,
  q100: true,
  bonusReady: true,
  bonus: true,
};

function Host({
  used,
  settings = ALL_ON,
  connected = true,
  enabled = true,
  cursorWindows = [],
  logEvent,
}: {
  used: ServiceMap<number | null>;
  settings?: NotificationSettings;
  connected?: boolean;
  enabled?: boolean;
  cursorWindows?: Array<{ provider: 'cursor'; providerLabel: string; label: string; usedPercent: number }>;
  logEvent: (level: 'info' | 'warning' | 'critical', text: DisplayText) => void;
}) {
  useServiceEvents(null, defaultServiceMap(connected), used, settings, logEvent, enabled, cursorWindows);
  return null;
}

function cursorDashboardWindows(autoPercent: number, apiPercent: number) {
  return [
    { provider: 'cursor' as const, providerLabel: 'Cursor', label: 'Cursor Models', usedPercent: autoPercent },
    { provider: 'cursor' as const, providerLabel: 'Cursor', label: 'Other Models', usedPercent: apiPercent },
  ];
}

describe('useServiceEvents 100% crossings', () => {
  it('does not duplicate background events or notifications in the workspace', async () => {
    const logEvent = vi.fn();
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(Host, { used: defaultServiceMap<number | null>(70), logEvent, enabled: false }));
    });
    await act(async () => {
      renderer.update(createElement(Host, { used: defaultServiceMap<number | null>(100), logEvent, enabled: false }));
    });
    expect(logEvent).not.toHaveBeenCalled();
    expect(notifications.notify).not.toHaveBeenCalled();
    await act(async () => renderer.unmount());
  });

  afterEach(() => {
    vi.mocked(notifications.notify).mockClear();
  });

  it('logs and notifies when usage reaches 100%, independently of 95%', async () => {
    const logEvent = vi.fn();
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(Host, {
        used: defaultServiceMap<number | null>(94),
        logEvent,
      }));
    });
    await act(async () => {
      renderer.update(createElement(Host, {
        used: { ...defaultServiceMap<number | null>(94), codex: 100 },
        logEvent,
      }));
    });

    expect(logEvent).toHaveBeenCalledWith('critical', message("{p0} remaining quota fell to 5% or less", { p0: "Codex" }));
    expect(logEvent).toHaveBeenCalledWith('critical', message("{p0} remaining quota reached 0%", { p0: "Codex" }));
    expect(vi.mocked(notifications.notify).mock.calls.map((call) => renderText(call[1]))).toEqual([
      'Codex remaining quota fell to 5% or less',
      'Codex remaining quota reached 0%',
    ]);
    const hundredOptions = vi.mocked(notifications.notify).mock.calls[1]?.[2];
    expect(typeof hundredOptions?.on_failure).toBe('function');
    await act(async () => renderer.unmount());
  });

  it('delivers an enabled warning on a jump past a disabled critical threshold', async () => {
    const logEvent = vi.fn();
    const settings = { ...ALL_ON, q95: false, q100: false };
    const props = (codex: number) => ({
      used: { ...defaultServiceMap<number | null>(null), codex }, settings, logEvent,
    });
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(Host, props(70))); });
    await act(async () => { renderer.update(createElement(Host, props(96))); });
    await act(async () => { renderer.update(createElement(Host, props(97))); });

    expect(logEvent.mock.calls.map(([level, text]) => [level, renderText(text)])).toEqual([
      ['critical', 'Codex remaining quota fell to 5% or less'],
    ]);
    expect(vi.mocked(notifications.notify).mock.calls.map((call) => renderText(call[1]))).toEqual([
      'Codex remaining quota fell to 20% or less',
    ]);
    await act(async () => renderer.unmount());
  });

  it.each([
    [true, ['Codex remaining quota fell to 5% or less', 'Codex remaining quota reached 0%']],
    [false, []],
  ] as const)('uses the measured baseline across a quota gap only while connected (%s)', async (connectedDuringGap, expected) => {
    const logEvent = vi.fn();
    const props = (codex: number | null, connected = true) => ({
      used: { ...defaultServiceMap<number | null>(null), codex }, connected, logEvent,
    });
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(Host, props(94))); });
    await act(async () => { renderer.update(createElement(Host, props(null, connectedDuringGap))); });
    expect(notifications.notify).not.toHaveBeenCalled();
    await act(async () => { renderer.update(createElement(Host, props(100))); });
    await act(async () => { renderer.update(createElement(Host, props(100))); });
    expect(vi.mocked(notifications.notify).mock.calls.map((call) => renderText(call[1]))).toEqual(expected);
    await act(async () => renderer.unmount());
  });

  it('does not notify 100% when the toggle is off, but still logs', async () => {
    const logEvent = vi.fn();
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(Host, {
        used: defaultServiceMap<number | null>(99),
        settings: { ...ALL_ON, q100: false },
        logEvent,
      }));
    });
    await act(async () => {
      renderer.update(createElement(Host, {
        used: { ...defaultServiceMap<number | null>(99), cursor: 100 },
        settings: { ...ALL_ON, q100: false },
        logEvent,
      }));
    });

    expect(logEvent).toHaveBeenCalledWith('critical', message("{p0} remaining quota reached 0%", { p0: "Cursor" }));
    expect(vi.mocked(notifications.notify)).not.toHaveBeenCalled();
    await act(async () => renderer.unmount());
  });

  it('does not emit bonusReady from the used-percent hook', async () => {
    const logEvent = vi.fn();
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(Host, {
        used: defaultServiceMap<number | null>(90),
        logEvent,
      }));
    });
    await act(async () => {
      renderer.update(createElement(Host, {
        used: defaultServiceMap<number | null>(100),
        logEvent,
      }));
    });

    expect(logEvent.mock.calls.some((call) => renderText(call[1]).includes('bonus reset'))).toBe(false);
    await act(async () => renderer.unmount());
  });
});

describe('useServiceEvents Cursor hottest-window alerts', () => {
  afterEach(() => {
    vi.mocked(notifications.notify).mockClear();
  });

  it('fires 80/95 from Other Models even when the tray stays on Cursor Models', async () => {
    const logEvent = vi.fn();
    const trayUsed = { ...defaultServiceMap<number | null>(null), cursor: 2.888 };
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(Host, {
        used: trayUsed,
        cursorWindows: cursorDashboardWindows(2.888, 70),
        logEvent,
      }));
    });
    await act(async () => {
      renderer.update(createElement(Host, {
        used: trayUsed,
        cursorWindows: cursorDashboardWindows(2.888, 96),
        logEvent,
      }));
    });

    expect(logEvent).toHaveBeenCalledWith('critical', message("{p0} remaining quota fell to 5% or less", { p0: "Cursor" }));
    expect(logEvent).not.toHaveBeenCalledWith('warning', message("{p0} remaining quota fell to 20% or less", { p0: "Cursor" }));
    expect(vi.mocked(notifications.notify).mock.calls.map((call) => renderText(call[1]))).toEqual([
      'Cursor remaining quota fell to 5% or less',
    ]);
    await act(async () => renderer.unmount());
  });

  it('fires 80 from Other Models while the tray Models percent stays low', async () => {
    const logEvent = vi.fn();
    const trayUsed = { ...defaultServiceMap<number | null>(null), cursor: 3 };
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(Host, {
        used: trayUsed,
        cursorWindows: cursorDashboardWindows(3, 70),
        logEvent,
      }));
    });
    await act(async () => {
      renderer.update(createElement(Host, {
        used: trayUsed,
        cursorWindows: cursorDashboardWindows(3, 81),
        logEvent,
      }));
    });

    expect(logEvent).toHaveBeenCalledWith('warning', message("{p0} remaining quota fell to 20% or less", { p0: "Cursor" }));
    expect(logEvent).not.toHaveBeenCalledWith('critical', message("{p0} remaining quota fell to 5% or less", { p0: "Cursor" }));
    expect(vi.mocked(notifications.notify).mock.calls.map((call) => renderText(call[1]))).toEqual([
      'Cursor remaining quota fell to 20% or less',
    ]);
    await act(async () => renderer.unmount());
  });

  it('does not fire Cursor 80/95 from the Models tray percent when Other Models is already the hottest window', async () => {
    const logEvent = vi.fn();
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(Host, {
        used: { ...defaultServiceMap<number | null>(null), cursor: 3 },
        cursorWindows: cursorDashboardWindows(3, 90),
        logEvent,
      }));
    });
    await act(async () => {
      renderer.update(createElement(Host, {
        used: { ...defaultServiceMap<number | null>(null), cursor: 81 },
        cursorWindows: cursorDashboardWindows(81, 90),
        logEvent,
      }));
    });

    expect(logEvent).not.toHaveBeenCalledWith('warning', message("{p0} remaining quota fell to 20% or less", { p0: "Cursor" }));
    expect(logEvent).not.toHaveBeenCalledWith('critical', message("{p0} remaining quota fell to 5% or less", { p0: "Cursor" }));
    expect(notifications.notify).not.toHaveBeenCalled();
    await act(async () => renderer.unmount());
  });
});
