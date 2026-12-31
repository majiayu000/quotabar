import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import ProjectPicker from '../src/components/ProjectPicker';
import type { AnalysisReport } from '../src/services/backend';

const report: AnalysisReport = { since: '2026-11-01', until: '2026-11-02', timezone: 'UTC', generated_at: '2026-11-02T10:00:00Z', available_models: [], available_projects: ['/work/app', '/work/other'], hourly: [], summaries: [], projects: [], history: [], errors: [] };

beforeAll(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(() => {
  delete (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;
});

describe('project picker path search', () => {
  it('matches displayed and full paths while selecting the original backend key', async () => {
    vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const mac = '/Users/lee/work%20space/alpha';
    const linux = '/home/li/work/bravo';
    const win = 'C:\\Users\\Dev\\work\\charlie';
    const suffix = 'folder/'.repeat(12) + 'delta';
    const long = '/home/li/' + suffix;
    const onChange = vi.fn();
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(ProjectPicker, {
        report: { ...report, available_projects: [mac, linux, win, long] }, value: 'all', onChange,
      }));
    });
    try {
      await act(async () => renderer.root.findByProps({ className: 'project-picker-trigger' }).props.onClick());
      const search = (query: string) => act(async () => renderer.root.findByType('input').props.onChange({ target: { value: query } }));
      const longTitle = renderer.root.findByProps({ title: long }).findByType('small').children.join('');
      for (const [query, title] of [
        ['  ~/WORK/BRAVO ', linux], ['~\\work\\charlie', win], ['~/' + suffix, long],
        [longTitle, long], ['/home/li/work/bravo', linux], ['~/work space/alpha', decodeURIComponent(mac)],
      ]) {
        await search(query);
        const matches = renderer.root.findAllByProps({ className: 'project-picker-option' }).slice(1);
        expect(matches.map((item) => item.props.title)).toEqual([title]);
      }
      await act(async () => renderer.root.findByProps({ title: decodeURIComponent(mac) }).props.onClick());
      expect(onChange).toHaveBeenCalledExactlyOnceWith(mac);
    } finally {
      await act(async () => renderer.unmount());
    }
  });
});

describe('project picker focus containment', () => {
  it('leaves IME candidate keys alone, then enters and wraps options with arrow keys', async () => {
    const search = {};
    const doc = { activeElement: search, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    vi.stubGlobal('document', doc);
    const items = Array.from({ length: 3 }, (_, index) => ({
      index,
      focus() { doc.activeElement = this; },
    }));
    const pickerNode = { querySelectorAll: () => items };
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(createElement(ProjectPicker, { report, value: 'all', onChange: vi.fn() }), {
        createNodeMock: (element) => element.type === 'div' ? pickerNode : null,
      });
    });
    try {
      await act(async () => renderer.root.findByProps({ className: 'project-picker-trigger' }).props.onClick());
      const picker = () => renderer.root.findByProps({ className: 'project-picker' });
      for (const nativeEvent of [{ isComposing: true }, { isComposing: false, keyCode: 229 }]) {
        for (const key of ['ArrowDown', 'ArrowUp', 'Escape']) {
          const event = { key, nativeEvent, preventDefault: vi.fn(), stopPropagation: vi.fn() };
          await act(async () => picker().props.onKeyDown(event));
          expect(event.preventDefault).not.toHaveBeenCalled();
          expect(event.stopPropagation).not.toHaveBeenCalled();
          expect(doc.activeElement).toBe(search);
          expect(renderer.root.findAllByProps({ role: 'dialog' })).toHaveLength(1);
        }
      }
      const press = (key: string) => picker().props.onKeyDown({ key, preventDefault: vi.fn() });
      press('ArrowUp');
      expect(doc.activeElement).toBe(items[2]);
      press('ArrowDown');
      expect(doc.activeElement).toBe(items[0]);
      press('ArrowUp');
      expect(doc.activeElement).toBe(items[2]);
      doc.activeElement = search;
      press('ArrowDown');
      expect(doc.activeElement).toBe(items[0]);
    } finally {
      await act(async () => renderer.unmount());
    }
  });

  // The engine behavior itself is exercised in WebKit by scripts/check_project_picker.mjs.
  it('stays open for a mouse press that WebKit turns into focus on the picker itself', async () => {
    vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const onChange = vi.fn();
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(createElement(ProjectPicker, { report, value: 'all', onChange })); });
    const picker = () => renderer.root.findByProps({ className: 'project-picker' });
    const popovers = () => renderer.root.findAllByProps({ className: 'project-picker-popover' });
    const toggle = () => act(async () => renderer.root.findByProps({ className: 'project-picker-trigger' }).props.onClick());

    // macOS WebKit never focuses a clicked <button>; focus moves to the nearest focusable ancestor instead.
    expect(picker().props.tabIndex).toBe(-1);
    const node = { contains: (other: unknown) => other === node };

    await toggle();
    await act(async () => picker().props.onBlur({ currentTarget: node, relatedTarget: node }));
    expect(popovers()).toHaveLength(1);
    await act(async () => renderer.root.findByProps({ title: '/work/app' }).props.onClick());
    expect(onChange).toHaveBeenCalledExactlyOnceWith('/work/app');
    expect(popovers()).toHaveLength(0);

    await toggle();
    expect(popovers()).toHaveLength(1);
    await act(async () => picker().props.onBlur({ currentTarget: node, relatedTarget: null }));
    expect(popovers()).toHaveLength(0);
    await act(async () => renderer.unmount());
  });
});
