import { afterEach, describe, expect, test, vi } from 'vitest';
import { appendEvent, createEventHistory, formatEventTime, getSavedEvents, recordEvent } from '../src/services/event_log';

function installMemoryStorage(): Map<string, string> {
  const store = new Map<string, string>();
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
  return store;
}

afterEach(() => {
  delete (globalThis as Record<string, unknown>).localStorage;
});

const NOW = Date.parse('2026-07-05T12:00:00Z');

describe('event log', () => {
  test('records newest first and persists', () => {
    installMemoryStorage();
    let events = recordEvent([], 'info', 'Claude connected', NOW);
    events = recordEvent(events, 'warning', 'Codex remaining quota fell to 20% or less', NOW + 60000);

    expect(events[0].text).toBe('Codex remaining quota fell to 20% or less');
    expect(events[1].text).toBe('Claude connected');
    expect(getSavedEvents()).toHaveLength(2);
  });

  test('dedupes identical text within 30 minutes', () => {
    installMemoryStorage();
    let events = recordEvent([], 'warning', 'Claude disconnected', NOW);
    events = recordEvent(events, 'warning', 'Claude disconnected', NOW + 5 * 60000);
    expect(events).toHaveLength(1);

    events = recordEvent(events, 'warning', 'Claude disconnected', NOW + 31 * 60000);
    expect(events).toHaveLength(2);
  });

  test('caps stored events at 50', () => {
    installMemoryStorage();
    let events: ReturnType<typeof recordEvent> = [];
    for (let i = 0; i < 60; i += 1) {
      events = recordEvent(events, 'info', `event ${i}`, NOW + i * 60 * 60000);
    }
    expect(events).toHaveLength(50);
    expect(events[0].text).toBe('event 59');
  });

  test('a clock correction does not make an older event current or suppress a new record', () => {
    const future = NOW + 2 * 3_600_000;
    const saved = appendEvent([], 'info', 'Report ready', future, 'saved');
    const current = appendEvent(saved, 'info', 'Report ready', NOW, 'current');
    expect(current.map(event => event.id)).toEqual(['current', 'saved']);
    expect(appendEvent(current, 'info', 'Report ready', NOW + 60_000)).toBe(current);
    expect(formatEventTime(saved[0].time, NOW)).not.toBe('now');
    expect(formatEventTime(current[0].time, NOW)).toBe('now');
  });

  test('preserves disk history through failed reads and replays pending events once', () => {
    const key = 'claude-quota-events';
    const store = installMemoryStorage();
    const saved = appendEvent([], 'info', 'Saved earlier', NOW - 60_000, 'saved');
    store.set(key, JSON.stringify(saved));
    let blocked = true;
    vi.spyOn(localStorage, 'getItem').mockImplementation(k => {
      if (blocked) throw new Error('temporary');
      return store.get(k) ?? null;
    });
    const write = vi.spyOn(localStorage, 'setItem');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const history = createEventHistory();
      expect(history.snapshot()).toEqual([]);
      expect(history.add('warning', 'While unreadable', true, NOW)).toHaveLength(1);
      history.add('warning', 'While unreadable', true, NOW + 1);
      expect(history.refresh()).toHaveLength(1);
      expect(write).not.toHaveBeenCalled();
      expect(store.get(key)).toBe(JSON.stringify(saved));
      blocked = false;
      expect(history.refresh().map(e => e.text)).toEqual(['While unreadable', 'Saved earlier']);
      expect(getSavedEvents().map(e => e.text)).toEqual(['While unreadable', 'Saved earlier']);
      history.refresh();
      expect(write).toHaveBeenCalledTimes(1);
      blocked = true;
      expect(history.refresh()).toHaveLength(2);
      blocked = false;
      store.delete(key);
      expect(history.refresh()).toEqual([]);
      expect(write).toHaveBeenCalledTimes(1);
    } finally {
      error.mockRestore();
    }
  });

  test('workspace-only events and passive reads do not write to storage', () => {
    const store = installMemoryStorage();
    const history = createEventHistory();
    expect(history.add('info', 'Workspace only', false, NOW)).toHaveLength(1);
    expect(history.refresh()).toEqual([]);
    expect(store.size).toBe(0);
  });

  test('formats relative event times', () => {
    expect(formatEventTime(new Date(NOW - 30000).toISOString(), NOW)).toBe('now');
    expect(formatEventTime(new Date(NOW - 5 * 60000).toISOString(), NOW)).toBe('5m ago');
    expect(formatEventTime(new Date(NOW - 3 * 3600000).toISOString(), NOW)).toBe('3h ago');
    expect(formatEventTime('garbage', NOW)).toBe('');
  });
});
