// -----------------------------------------------------------------------------
// Scene actions (SDK v0.14+, Gladys 5.1+).
//
// Each action declared in the manifest `scene_actions` is handled here, keyed
// by its `key`; index.js registers them with `gladys.onSceneAction`. The
// `fields` arrive resolved (a `"source": "devices"` field is the chosen device
// external_id). A scene action is never a condition: a Bold refusal (no Bold
// Connect, too many requests...) resolves `false` outputs and an `error` text
// the scene author can test, instead of failing the action.
//
// The scene TRIGGERS (`battery_low`, `connection_changed`) are fired by
// src/service.js from the cloud reads, never as a consequence of these
// actions: a scene bound to them could otherwise loop through the integration.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { BoldError } from './bold.js';
import { errorMessage } from './messages.js';

const logger = createLogger({ name: 'scenes' });

async function boldOutcome(run, failed) {
  try {
    return await run();
  } catch (err) {
    if (!(err instanceof BoldError)) {
      throw err;
    }
    logger.warn(`Scene action refused by Bold: ${err.message}`);
    return { ...failed, error: errorMessage(err).en };
  }
}

export const SCENE_ACTIONS = {
  async unlock(service, fields) {
    logger.info(`Scene action unlock <- ${fields.device}`);
    return boldOutcome(
      async () => {
        const { seconds } = await service.unlock(service.lockIdOf(fields.device));
        return { unlocked: true, activation_seconds: seconds, error: '' };
      },
      { unlocked: false, activation_seconds: 0 },
    );
  },

  async lock(service, fields) {
    logger.info(`Scene action lock <- ${fields.device}`);
    return boldOutcome(
      async () => {
        await service.lock(service.lockIdOf(fields.device));
        return { locked: true, error: '' };
      },
      { locked: false },
    );
  },

  async refresh_locks(service) {
    logger.info('Scene action refresh_locks');
    return boldOutcome(
      async () => {
        const locks = await service.refresh();
        return { lock_count: locks.length, error: '' };
      },
      { lock_count: 0 },
    );
  },
};
