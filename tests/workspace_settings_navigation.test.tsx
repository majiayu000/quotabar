import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { useProviderNavigation } from '../src/hooks/use_provider_navigation';
import { SETTINGS_EXPANDED_KEY, TAB_STORAGE_KEY } from '../src/services/app_state';
import type { AppViewName } from '../src/services/provider_summary';

afterEach(() => { vi.unstubAllGlobals(); });

function storage(initial: boolean) {
  const values = new Map([[TAB_STORAGE_KEY, 'codex'], [SETTINGS_EXPANDED_KEY, String(initial)]]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  return values;
}

function navigation(view: AppViewName, workspace: boolean) {
  const setView = vi.fn();
  let actions!: ReturnType<typeof useProviderNavigation>;
  function Probe() {
    actions = useProviderNavigation(view, 'cursor', vi.fn(), setView, workspace, vi.fn());
    return null;
  }
  renderToStaticMarkup(<Probe />);
  return { actions, setView };
}

it('opening workspace settings leaves the popover on its saved quota tab', () => {
  const values = storage(false);
  const { actions, setView } = navigation('cursor', true);
  actions.handleSettingsViewToggle();
  expect(setView).toHaveBeenCalledWith('settings');
  expect(values.get(SETTINGS_EXPANDED_KEY)).toBe('false');
});

it.each(['handleCloseSettings', 'handleSettingsViewToggle'] as const)(
  'workspace %s does not clear a popover that was left in settings', (close) => {
    const values = storage(true);
    const { actions, setView } = navigation('settings', true);
    actions[close]();
    expect(setView).toHaveBeenCalledWith('all');
    expect(values.get(SETTINGS_EXPANDED_KEY)).toBe('true');
  },
);

it('the popover still persists opening and returns to its saved provider', () => {
  const values = storage(false);
  navigation('codex', false).actions.handleSettingsViewToggle();
  expect(values.get(SETTINGS_EXPANDED_KEY)).toBe('true');
  const { actions, setView } = navigation('settings', false);
  actions.handleCloseSettings();
  expect(setView).toHaveBeenCalledWith('codex');
  expect(values.get(SETTINGS_EXPANDED_KEY)).toBe('false');
});
