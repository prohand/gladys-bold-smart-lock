// -----------------------------------------------------------------------------
// Bold service: everything the integration does, independent of the wiring.
//
//   - connects the Bold account (OAuth2, tokens persisted in the config);
//   - reads the locks of the account on a timer (one Bold call for all of
//     them) and publishes the devices, the lock and battery states and the
//     transport badge;
//   - fires the scene triggers (`battery_low`, `connection_changed`);
//   - unlocks and locks (device command, scene actions, dashboard widget).
//
// index.js only plugs these methods into the SDK handlers, so the tests drive
// the same code with the SDK's fake Gladys and a fake Bold cloud.
// -----------------------------------------------------------------------------

import { randomUUID } from 'node:crypto';
import { createLogger, DEVICE_TRANSPORTS } from '@gladysassistant/integration-sdk';
import { BOLD_ERRORS, BoldClient, BoldError, isAuthError } from './bold.js';
import { normalizeConfig, tokensFromConfig, tokensToConfig } from './config.js';
import {
  LOCK_STATE,
  buildDiscoveredDevices,
  lockIdFromExternalId,
  lockIds,
} from './devices/index.js';
import { MESSAGES, errorMessage, joinMessages } from './messages.js';
import { refreshWidgets } from './widgets.js';

const logger = createLogger({ name: 'bold' });

// Scene trigger keys, as declared in the manifest `scene_triggers`. Keys are
// forever: scenes store them.
export const SCENE_TRIGGERS = {
  BATTERY_LOW: 'battery_low',
  CONNECTION_CHANGED: 'connection_changed',
};

// Values of the `status` filter / variable of `connection_changed`.
export const CONNECTION_STATUS = { ONLINE: 'online', OFFLINE: 'offline' };

// An unchanged battery level is re-sent this often, so it stays recently
// dated in Gladys although it moves by a percent a week.
const STATE_HEARTBEAT_MS = 30 * 60 * 1000;
// How long a "Connect" click may wait for the Bold redirect.
const OAUTH_STATE_TTL_MS = 15 * 60 * 1000;
// When Bold does not say how long the door stays open.
const DEFAULT_ACTIVATION_SECONDS = 10;

export class BoldService {
  /**
   * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
   * @param {object} [options]
   * @param {typeof fetch} [options.fetch] HTTP client of the Bold cloud
   * @param {() => number} [options.now] clock, in ms
   */
  constructor(gladys, { fetch, now = Date.now } = {}) {
    this.gladys = gladys;
    this.now = now;
    this.config = normalizeConfig();
    this.client = new BoldClient({
      fetch,
      now,
      onTokens: (tokens) => this.#persistTokens(tokens),
    });
    this.locks = new Map();
    this.loaded = false;
    this.unlockedUntil = new Map();
    this.relockTimers = new Map();
    this.observed = new Map();
    this.publishedSignature = null;
    this.pollTimer = null;
    this.oauthStates = new Map();
    this.lastRedirectUri = null;
  }

  // --- Configuration and lifecycle --------------------------------------------

  /**
   * Apply a configuration received from Gladys. Resolves `true` when the Bold
   * account changed (credentials, or tokens appeared) and must be read again.
   */
  applyConfig(raw) {
    const previous = this.config;
    this.config = normalizeConfig(raw);
    this.client.setCredentials({
      clientId: this.config.client_id,
      clientSecret: this.config.client_secret,
    });
    // The client owns the live tokens (rotated on every refresh): the config
    // only seeds it when it has none, at startup or after a reconnection.
    const stored = tokensFromConfig(this.config);
    const adoptTokens = !this.client.tokens && stored !== null;
    if (adoptTokens) {
      this.client.setTokens(stored);
    }
    if (previous.poll_frequency !== this.config.poll_frequency && this.pollTimer) {
      this.startPolling();
    }
    return (
      adoptTokens ||
      previous.client_id !== this.config.client_id ||
      previous.client_secret !== this.config.client_secret
    );
  }

  /** (Re)start the periodic read of the Bold cloud. */
  startPolling() {
    this.stopPolling();
    this.pollTimer = setInterval(() => {
      this.refresh().catch(() => {});
    }, this.config.poll_frequency * 1000);
  }

  stopPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  /** Stop every timer (disconnection, shutdown). */
  stop() {
    this.stopPolling();
    for (const timer of this.relockTimers.values()) {
      clearTimeout(timer);
    }
    this.relockTimers.clear();
    this.unlockedUntil.clear();
  }

  // --- Reading the Bold cloud ---------------------------------------------------

  /**
   * Read every lock of the account and publish what changed. Resolves the
   * locks; throws the Bold error after reporting it in the connection status.
   */
  async refresh() {
    let locks;
    try {
      locks = await this.client.listLocks();
    } catch (err) {
      await this.#reportFailure(err);
      throw err;
    }
    this.locks = new Map(locks.map((lock) => [lock.id, lock]));
    this.loaded = true;
    const signature = JSON.stringify(locks.map(({ id, name, model }) => [id, name, model]));
    if (signature !== this.publishedSignature) {
      await this.publishDevices();
      this.publishedSignature = signature;
    }
    await this.#publishStates(locks);
    await this.#publishTransports(locks);
    await this.#fireEvents(locks);
    await this.gladys.setConnectionStatus(true);
    // Computed widget rows (gateway, firmware) follow the cloud read.
    refreshWidgets(this.gladys);
    logger.info(`Bold cloud read: ${locks.length} lock(s)`);
    return locks;
  }

  /** Publish the discovered devices: every lock of the last read. */
  async publishDevices() {
    await this.gladys.publishDiscoveredDevices(
      buildDiscoveredDevices(this.gladys, [...this.locks.values()]),
    );
  }

  /** Answer the "scan" of the Discovery screen: read the cloud again. */
  async scan() {
    if (this.client.isAuthorized) {
      try {
        await this.refresh();
        return;
      } catch {
        // Reported in the connection status: publish what is known.
      }
    }
    await this.publishDevices();
  }

  /** Connection test (manifest action): a message for under the button. */
  async testConnection() {
    if (!this.client.hasCredentials || !this.client.isAuthorized) {
      const code = this.client.hasCredentials
        ? BOLD_ERRORS.NOT_AUTHORIZED
        : BOLD_ERRORS.NOT_CONFIGURED;
      return this.#withRedirectHint(errorMessage(new BoldError(code)));
    }
    try {
      const locks = await this.refresh();
      return MESSAGES.connected(locks.length);
    } catch (err) {
      return errorMessage(err);
    }
  }

  /** Called once connected to Gladys: check the account, read the cloud. */
  async connect() {
    this.startPolling();
    if (!this.client.hasCredentials || !this.client.isAuthorized) {
      await this.#reportFailure(
        new BoldError(
          this.client.hasCredentials ? BOLD_ERRORS.NOT_AUTHORIZED : BOLD_ERRORS.NOT_CONFIGURED,
        ),
      );
      return;
    }
    await this.refresh().catch(() => {});
  }

  // --- Commands -----------------------------------------------------------------

  /** A lock of the last read, or a BoldError when it is unknown. */
  requireLock(lockId) {
    const lock = this.locks.get(String(lockId));
    if (!lock) {
      throw new BoldError(BOLD_ERRORS.UNKNOWN_LOCK, `Unknown Bold lock ${lockId}`);
    }
    return lock;
  }

  /** The Bold id of a lock from its Gladys device external_id. */
  lockIdOf(deviceExternalId) {
    const id = lockIdFromExternalId(this.gladys, deviceExternalId);
    if (!id) {
      throw new BoldError(BOLD_ERRORS.UNKNOWN_LOCK, `Not a Bold lock: ${deviceExternalId}`);
    }
    return id;
  }

  isUnlocked(lockId) {
    return (this.unlockedUntil.get(lockId) ?? 0) > this.now();
  }

  /** Unlock for the activation time Bold grants. Resolves `{ lock, seconds }`. */
  async unlock(lockId) {
    const lock = this.requireLock(lockId);
    if (!lock.canRemoteActivate) {
      throw new BoldError(BOLD_ERRORS.NO_PERMISSION, `No remote opening for ${lock.id}`);
    }
    const { activationTime } = await this.client.remoteActivation(lock.id);
    const seconds = activationTime || DEFAULT_ACTIVATION_SECONDS;
    logger.info(`Lock ${lock.id} unlocked for ${seconds} s`);
    this.unlockedUntil.set(lock.id, this.now() + seconds * 1000);
    clearTimeout(this.relockTimers.get(lock.id));
    // Bold locks lock themselves at the end of the activation time.
    this.relockTimers.set(
      lock.id,
      setTimeout(() => {
        this.relockTimers.delete(lock.id);
        this.unlockedUntil.delete(lock.id);
        this.#publishLockState(lock.id).catch((err) =>
          logger.error(`Relock state of ${lock.id} not published`, err),
        );
      }, seconds * 1000),
    );
    await this.#publishLockState(lock.id);
    return { lock, seconds };
  }

  /** Lock again before the end of the activation time. Resolves `{ lock }`. */
  async lock(lockId) {
    const lock = this.requireLock(lockId);
    await this.client.remoteDeactivation(lock.id);
    logger.info(`Lock ${lock.id} locked`);
    clearTimeout(this.relockTimers.get(lock.id));
    this.relockTimers.delete(lock.id);
    this.unlockedUntil.delete(lock.id);
    await this.#publishLockState(lock.id);
    return { lock };
  }

  /** `onSetValue`: the user acted on the lock feature in Gladys. */
  async setValue(device, feature, value) {
    const lockId = this.lockIdOf(device.external_id);
    if (feature.external_id !== lockIds(this.gladys, lockId).lock) {
      throw new Error(`Feature ${feature.external_id} is read-only`);
    }
    try {
      if (Number(value) === LOCK_STATE.UNLOCKED) {
        await this.unlock(lockId);
      } else if (Number(value) === LOCK_STATE.LOCKED) {
        await this.lock(lockId);
      } else {
        throw new Error(`Invalid lock value: ${value}`);
      }
    } catch (err) {
      if (!(err instanceof BoldError)) {
        throw err;
      }
      // The acknowledgement carries the message to the user: say why.
      await this.#reportIfAuth(err);
      throw new Error(errorMessage(err).en, { cause: err });
    }
  }

  // --- Bold account (OAuth2) ---------------------------------------------------

  /** `onOAuthAuthorizeUrl`: the Bold authorization page. */
  async authorizeUrl(redirectUri) {
    this.lastRedirectUri = redirectUri ?? null;
    if (redirectUri) {
      // Logged and shown: Bold registers the redirect URI with the client id.
      logger.info(`OAuth redirect URI to give Bold: ${redirectUri}`);
    }
    if (!this.client.hasCredentials) {
      const message = this.#withRedirectHint(
        errorMessage(new BoldError(BOLD_ERRORS.NOT_CONFIGURED)),
      );
      await this.gladys.setConnectionStatus(false, message).catch(() => {});
      throw new Error(message.en);
    }
    if (!this.client.isAuthorized && redirectUri) {
      await this.gladys
        .setConnectionStatus(false, MESSAGES.awaitingAuthorization(redirectUri))
        .catch(() => {});
    }
    const now = this.now();
    for (const [state, expiresAt] of this.oauthStates) {
      if (expiresAt <= now) {
        this.oauthStates.delete(state);
      }
    }
    const state = randomUUID();
    this.oauthStates.set(state, now + OAUTH_STATE_TTL_MS);
    return this.client.authorizeUrl({ redirectUri, state });
  }

  /** `onOAuthCallback`: Bold redirected back with an authorization code. */
  async oauthCallback({ code, state, redirectUri }) {
    const expiresAt = this.oauthStates.get(state);
    this.oauthStates.delete(state);
    if (!expiresAt || expiresAt <= this.now()) {
      throw new Error('Unknown or expired authorization request: click "Connect" again');
    }
    if (!code) {
      throw new Error('Bold did not grant the authorization');
    }
    await this.client.exchangeCode({ code, redirectUri: redirectUri ?? this.lastRedirectUri });
    logger.info('Bold account connected');
    await this.refresh().catch(() => {});
  }

  // --- Internals ----------------------------------------------------------------

  async #persistTokens(tokens) {
    const values = tokensToConfig(tokens);
    Object.assign(this.config, values);
    await this.gladys.setConfig(values);
  }

  #withRedirectHint(message) {
    return this.lastRedirectUri
      ? joinMessages(message, MESSAGES.redirectUriHint(this.lastRedirectUri))
      : message;
  }

  async #reportIfAuth(err) {
    if (isAuthError(err)) {
      await this.gladys.setConnectionStatus(false, errorMessage(err)).catch(() => {});
    }
  }

  async #reportFailure(err) {
    logger.warn(`Bold cloud unavailable: ${err.message}`);
    await this.gladys.setConnectionStatus(false, errorMessage(err)).catch(() => {});
    // The locks cannot be reached through Gladys while the cloud is not.
    const locks = [...this.locks.values()];
    if (locks.length > 0 && !isAuthError(err)) {
      await this.gladys
        .publishTransports(
          locks.map((lock) => ({
            external_id: lockIds(this.gladys, lock.id).device,
            transport: DEVICE_TRANSPORTS.UNREACHABLE,
          })),
        )
        .catch(() => {});
    }
  }

  async #publishLockState(lockId) {
    await this.gladys.publishChangedStates([
      {
        device_feature_external_id: lockIds(this.gladys, lockId).lock,
        state: this.isUnlocked(lockId) ? LOCK_STATE.UNLOCKED : LOCK_STATE.LOCKED,
      },
    ]);
  }

  async #publishStates(locks) {
    const states = [];
    for (const lock of locks) {
      const ids = lockIds(this.gladys, lock.id);
      states.push({
        device_feature_external_id: ids.lock,
        state: this.isUnlocked(lock.id) ? LOCK_STATE.UNLOCKED : LOCK_STATE.LOCKED,
      });
      if (lock.batteryLevel !== null) {
        states.push({ device_feature_external_id: ids.battery, state: lock.batteryLevel });
      }
    }
    if (states.length > 0) {
      await this.gladys.publishChangedStates(states, { heartbeat: STATE_HEARTBEAT_MS });
    }
  }

  async #publishTransports(locks) {
    if (locks.length === 0) {
      return;
    }
    await this.gladys.publishTransports(
      locks.map((lock) => {
        const external_id = lockIds(this.gladys, lock.id).device;
        if (!lock.gatewayId) {
          // Bluetooth only: no remote opening without a Bold Connect.
          return { external_id, transport: DEVICE_TRANSPORTS.UNREACHABLE };
        }
        if (!lock.canRemoteActivate) {
          return {
            external_id,
            transport: DEVICE_TRANSPORTS.CLOUD,
            degraded: true,
            message: errorMessage(new BoldError(BOLD_ERRORS.NO_PERMISSION)),
          };
        }
        return { external_id, transport: DEVICE_TRANSPORTS.CLOUD };
      }),
    );
  }

  /**
   * One event per transition, compared with the previous cloud read: the first
   * read only records the situation (a restart is not an event).
   */
  async #fireEvents(locks) {
    for (const lock of locks) {
      const device = lockIds(this.gladys, lock.id).device;
      const online = lock.gatewayId !== null;
      const batteryLow =
        lock.batteryLevel === null ? null : lock.batteryLevel < this.config.battery_low_threshold;
      const previous = this.observed.get(lock.id);
      this.observed.set(lock.id, {
        online,
        // An unknown level keeps the last known one, so a missing reading
        // followed by the same low level does not fire twice.
        batteryLow: batteryLow ?? previous?.batteryLow ?? null,
      });
      if (!previous) {
        continue;
      }
      if (previous.online !== online) {
        await this.#fire(SCENE_TRIGGERS.CONNECTION_CHANGED, {
          device,
          status: online ? CONNECTION_STATUS.ONLINE : CONNECTION_STATUS.OFFLINE,
        });
      }
      if (batteryLow === true && previous.batteryLow === false) {
        await this.#fire(SCENE_TRIGGERS.BATTERY_LOW, {
          device,
          battery_level: lock.batteryLevel,
        });
      }
    }
  }

  async #fire(key, data) {
    try {
      await this.gladys.publishSceneEvent(key, data);
    } catch (err) {
      logger.error(`Scene event ${key} not published`, err);
    }
  }
}
