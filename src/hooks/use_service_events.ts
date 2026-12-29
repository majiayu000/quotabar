import { message, type DisplayText } from '../i18n';
import { useEffect, useRef } from 'react';
import { SERVICE_META, SERVICES } from '../services/service_meta';
import { getClaudeTrayUsedPercent, type ServiceMap } from '../services/app_state';
import {
  createNotificationFailureOptions,
  notify,
  type NotificationSettings,
} from '../services/notifications';
import type { EventLevel } from '../services/event_log';
import type { QuotaData } from '../types/models';
import { getCursorAlertUsedPercent, type QuotaWindowSummary } from '../services/provider_summary';
import { STORAGE_READ_FAILURE_MESSAGE, subscribeStorageReadFailures } from '../services/storage';
import { TRAY_GUARD_TOAST_MS } from '../services/app_state';

export function subscribeStorageReadFailureToast(
  setToast: (value: string | null) => void,
  schedule: (callback: () => void, delayMs: number) => void = (callback, delayMs) => { setTimeout(callback, delayMs); },
): () => void {
  return subscribeStorageReadFailures(() => {
    setToast(STORAGE_READ_FAILURE_MESSAGE);
    schedule(() => setToast(null), TRAY_GUARD_TOAST_MS);
  });
}

interface ServiceSnapshot {
  connected: boolean;
  used: number | null;
}

/**
 * Detects provider connectivity and usage-threshold transitions,
 * logging them to the event feed and (when enabled) sending
 * system notifications.
 */
export function useServiceEvents(
  quota: QuotaData | null,
  connected: ServiceMap<boolean>,
  usedPercent: ServiceMap<number | null>,
  notifSettings: NotificationSettings,
  logEvent: (level: EventLevel, text: DisplayText) => void,
  enabled = true,
  cursorWindows: QuotaWindowSummary[] = [],
): void {
  const prevServiceStateRef = useRef<ServiceMap<ServiceSnapshot> | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const current = SERVICES.reduce((acc, svc) => {
      acc[svc] = {
        connected: svc === 'claude' ? quota?.connected ?? false : connected[svc],
        used: svc === 'claude'
          ? getClaudeTrayUsedPercent(quota)
          : svc === 'cursor'
            ? (getCursorAlertUsedPercent(cursorWindows) ?? usedPercent.cursor)
            : usedPercent[svc],
      };
      return acc;
    }, {} as ServiceMap<ServiceSnapshot>);

    const prev = prevServiceStateRef.current;
    prevServiceStateRef.current = current;
    if (!prev) return;

    for (const svc of SERVICES) {
      const label = SERVICE_META[svc].label;
      const before = prev[svc];
      const after = current[svc];

      // A connected provider can temporarily return no quota window. Keep its
      // last measured baseline for the next crossing, but never carry it over a disconnect.
      if (after.used == null && before.connected && after.connected) {
        current[svc] = { ...after, used: before.used };
      }

      if (before.connected !== after.connected) {
        logEvent(
          after.connected ? 'info' : 'warning',
          after.connected ? message('{provider} connected', { provider: label }) : message('{provider} disconnected', { provider: label }),
        );
      }

      if (before.used != null && after.used != null) {
        const critical = before.used < 95 && after.used >= 95
          ? message("{p0} remaining quota fell to 5% or less", { p0: label }) : null;
        const warning = before.used < 80 && after.used >= 80
          ? message("{p0} remaining quota fell to 20% or less", { p0: label }) : null;
        if (critical) logEvent('critical', critical);
        else if (warning) logEvent('warning', warning);

        // Log the highest crossing, but deliver the highest enabled crossing.
        const alert = (notifSettings.q95 && critical) || (notifSettings.q80 && warning);
        if (alert) void notify('QuotaBar', alert, createNotificationFailureOptions(logEvent));
        if (before.used < 100 && after.used >= 100) {
          logEvent('critical', message("{p0} remaining quota reached 0%", { p0: label }));
          if (notifSettings.q100) {
            void notify(
              'QuotaBar',
              message("{p0} remaining quota reached 0%", { p0: label }),
              createNotificationFailureOptions(logEvent),
            );
          }
        }
      }
    }
  }, [quota, connected, usedPercent, logEvent, notifSettings.q80, notifSettings.q95, notifSettings.q100, enabled, cursorWindows]);
}
