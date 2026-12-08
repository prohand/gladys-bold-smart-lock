// -----------------------------------------------------------------------------
// Dashboard widgets (SDK v0.14+, Gladys 5.1+).
//
// `bold_lock`: one lock on the dashboard. Live tiles for the lock and the
// battery (they follow the published states without any reload), status rows
// for what no feature carries (Bold Connect, remote opening, firmware), and
// the Unlock / Lock buttons. A dashboard can hang on a wall: the buttons carry
// `confirm: true` and their `params` are declared here, never typed by the
// person tapping.
//
// Each entry of WIDGETS is keyed by the widget `key` of the manifest and
// exposes `get(service, request)` (registered with `gladys.onWidgetGet`) and
// `action(service, { actionKey, params, settings })` (`gladys.onWidgetAction`).
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { BoldError, BOLD_ERRORS } from './bold.js';
import { lockIdFromExternalId, lockIds } from './devices/index.js';
import { MESSAGES, errorMessage } from './messages.js';

const logger = createLogger({ name: 'widgets' });

// Widget key, as declared in the manifest `widgets` field.
export const BOLD_LOCK_WIDGET = 'bold_lock';

// Keys of the `button` actions of the content.
export const WIDGET_ACTIONS = { UNLOCK: 'unlock', LOCK: 'lock' };

const TEXT = {
  lock: { en: 'Lock', fr: 'Serrure', de: 'Schloss', es: 'Cerradura' },
  battery: { en: 'Battery', fr: 'Batterie', de: 'Batterie', es: 'Batería' },
  gateway: { en: 'Bold Connect', fr: 'Bold Connect', de: 'Bold Connect', es: 'Bold Connect' },
  online: { en: 'Online', fr: 'En ligne', de: 'Online', es: 'En línea' },
  offline: { en: 'Not reachable', fr: 'Injoignable', de: 'Nicht erreichbar', es: 'Inaccesible' },
  remote: {
    en: 'Remote opening',
    fr: 'Ouverture à distance',
    de: 'Fernöffnung',
    es: 'Apertura remota',
  },
  allowed: { en: 'Allowed', fr: 'Autorisée', de: 'Erlaubt', es: 'Permitida' },
  denied: { en: 'Not allowed', fr: 'Non autorisée', de: 'Nicht erlaubt', es: 'No permitida' },
  firmware: { en: 'Firmware', fr: 'Firmware', de: 'Firmware', es: 'Firmware' },
  upToDate: { en: 'Up to date', fr: 'À jour', de: 'Aktuell', es: 'Actualizado' },
  updateAvailable: {
    en: 'Update available',
    fr: 'Mise à jour dispo.',
    de: 'Update verfügbar',
    es: 'Actualización disp.',
  },
  unlock: { en: 'Unlock', fr: 'Déverrouiller', de: 'Entriegeln', es: 'Desbloquear' },
  lockNow: { en: 'Lock', fr: 'Verrouiller', de: 'Verriegeln', es: 'Bloquear' },
  noLock: {
    en: 'Choose a lock in the widget settings.',
    fr: 'Choisissez une serrure dans les réglages du widget.',
    de: 'Wählen Sie ein Schloss in den Widget-Einstellungen.',
    es: 'Elija una cerradura en los ajustes del widget.',
  },
};

export const WIDGETS = {
  [BOLD_LOCK_WIDGET]: {
    async get(service, { settings = {} } = {}) {
      logger.debug(`onWidgetGet <- ${BOLD_LOCK_WIDGET}`);
      const lockId = lockIdFromExternalId(service.gladys, settings.lock);
      const lock = lockId ? service.locks.get(lockId) : undefined;
      if (!lockId || (!lock && service.loaded)) {
        return { ttl_seconds: 300, components: [{ type: 'text', text: TEXT.noLock }] };
      }
      const ids = lockIds(service.gladys, lockId);
      const components = [
        // The tiles keep their last values: say why nothing moves.
        ...(service.client.isAuthorized
          ? []
          : [{ type: 'text', text: errorMessage(new BoldError(BOLD_ERRORS.NOT_AUTHORIZED)) }]),
        { type: 'value', label: TEXT.lock, icon: 'lock', device_feature: ids.lock },
        { type: 'value', label: TEXT.battery, icon: 'battery', device_feature: ids.battery },
      ];
      if (lock) {
        components.push({
          type: 'status',
          items: [
            {
              label: TEXT.gateway,
              icon: 'wifi',
              value: lock.gatewayId ? TEXT.online : TEXT.offline,
              color: lock.gatewayId ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.DANGER,
            },
            {
              label: TEXT.remote,
              icon: 'key',
              value: lock.canRemoteActivate ? TEXT.allowed : TEXT.denied,
              color: lock.canRemoteActivate ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.WARNING,
            },
            {
              label: TEXT.firmware,
              icon: 'cpu',
              value: lock.updateAvailable ? TEXT.updateAvailable : TEXT.upToDate,
              color: lock.updateAvailable ? WIDGET_COLORS.WARNING : WIDGET_COLORS.NEUTRAL,
            },
          ],
        });
      }
      const params = { device: ids.device };
      components.push(
        {
          type: 'button',
          label: TEXT.unlock,
          icon: 'unlock',
          style: 'primary',
          action: { key: WIDGET_ACTIONS.UNLOCK, params, confirm: true },
        },
        {
          type: 'button',
          label: TEXT.lockNow,
          icon: 'lock',
          style: 'secondary',
          action: { key: WIDGET_ACTIONS.LOCK, params },
        },
      );
      // The computed rows change with the cloud reads, which nudge the
      // widget (service.refresh): the TTL is only a safety net.
      return { ttl_seconds: 900, components };
    },

    // Resolve a toast (≤ 200 characters); throwing shows the error instead.
    async action(service, { actionKey, params = {} }) {
      logger.info(`onWidgetAction <- ${BOLD_LOCK_WIDGET}.${actionKey}`);
      const lockId = service.lockIdOf(params.device);
      try {
        if (actionKey === WIDGET_ACTIONS.UNLOCK) {
          const { lock, seconds } = await service.unlock(lockId);
          return MESSAGES.unlocked(lock.name, seconds);
        }
        if (actionKey === WIDGET_ACTIONS.LOCK) {
          const { lock } = await service.lock(lockId);
          return MESSAGES.locked(lock.name);
        }
      } catch (err) {
        if (err instanceof BoldError) {
          return errorMessage(err);
        }
        throw err;
      }
      throw new Error(`Unknown widget action: ${actionKey}`);
    },
  },
};

/** Ask the core to re-pull every widget now (after a cloud read). */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
