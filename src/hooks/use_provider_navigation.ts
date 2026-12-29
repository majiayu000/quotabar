import { t } from '../i18n';
import { useCallback, useEffect, type Dispatch, type SetStateAction } from 'react';
import { listen } from '@tauri-apps/api/event';
import { backend, hasTauriBackend } from '../services/backend';
import { isProviderTab, type AppTabName, type AppViewName } from '../services/provider_summary';
import type { TrayServiceName } from '../services/tray_visibility';
import { getSavedTab, saveSettingsExpanded, TRAY_SERVICE_ACTIVATED_EVENT, VALID_TABS, type TrayServiceActivatedPayload } from '../services/app_state';

/** Window navigation and native actions shared by the tray and workspace. */
export function useProviderNavigation(
  activeView: AppViewName,
  lastProviderTab: TrayServiceName,
  handleTabChange: (tab: AppTabName) => void,
  setActiveView: Dispatch<SetStateAction<AppViewName>>,
  workspace: boolean,
  showTimedToast: (message: string) => void,
) {
  useEffect(() => {
    if (!hasTauriBackend() || workspace) return;
    let unlisten: (() => void) | null = null;
    let mounted = true;

    listen<TrayServiceActivatedPayload>(TRAY_SERVICE_ACTIVATED_EVENT, (event) => {
      const service = event.payload?.service;
      if (service && VALID_TABS.has(service)) {
        handleTabChange(service);
      }
    })
      .then((stopListening) => {
        if (mounted) {
          unlisten = stopListening;
          return;
        }
        stopListening();
      })
      .catch(() => {
        if (mounted) showTimedToast(t("Could not listen for menu bar changes. Restart QuotaBar."));
      });

    return () => {
      mounted = false;
      if (unlisten) {
        unlisten();
      }
    };
  }, [handleTabChange, workspace, showTimedToast]);

  const activeProvider = isProviderTab(activeView) ? activeView : lastProviderTab;
  const activeTab: AppTabName = activeView === 'all' ? 'all' : activeProvider;

  const handleOpenDashboard = useCallback(async () => {
    try {
      switch (activeProvider) {
        case 'claude':
          await backend.openClaudeDashboard();
          break;
        case 'codex':
          await backend.openCodexDashboard();
          break;
        case 'cursor':
          await backend.openCursorDashboard();
          break;
        case 'grok':
          await backend.openGrokDashboard();
          break;
        case 'antigravity':
          await backend.openAntigravityDashboard();
          break;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : t("Failed to open dashboard");
      showTimedToast(message);
    }
  }, [activeProvider, showTimedToast]);

  const handleCloseSettings = useCallback(() => {
    if (!workspace) saveSettingsExpanded(false);
    setActiveView(workspace ? 'all' : getSavedTab());
  }, [setActiveView, workspace]);

  const handleSettingsViewToggle = useCallback(() => {
    if (activeView === 'settings') {
      handleCloseSettings();
      return;
    }
    if (!workspace) saveSettingsExpanded(true);
    setActiveView('settings');
  }, [activeView, handleCloseSettings, setActiveView, workspace]);

  const handleQuit = async () => {
    try {
      await backend.quitApp();
    } catch {
      showTimedToast(t("Could not quit QuotaBar. Try again."));
    }
  };

  return { activeProvider, activeTab, handleOpenDashboard, handleSettingsViewToggle, handleCloseSettings, handleQuit };
}
