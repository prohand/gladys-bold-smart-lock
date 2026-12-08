// -----------------------------------------------------------------------------
// Device type: BOLD SMART LOCK
//
// One Gladys device per lock of the Bold account, with two features:
//   - the lock itself (lock/binary: 1 locked, 0 unlocked, Gladys' LOCK.STATE
//     and LOCK.ACTION values): 0 unlocks the door for the activation time
//     Bold answers (remote activation), 1 locks it again before the end;
//   - the battery level (battery/integer, %), read from the Bold cloud.
//
// The Bold cloud does not report the bolt position: like the Home Assistant
// integration, the lock reads "unlocked" during the activation window Bold
// answered, and "locked" otherwise (Bold locks lock themselves again).
// Hence `has_feedback: false` on the lock feature.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';

export const DEVICE_TYPE = 'lock';

// Feature keys: part of the feature external_ids, so never renamed.
export const FEATURE = {
  LOCK: 'lock',
  BATTERY: 'battery',
};

// Gladys values of a lock/binary feature.
export const LOCK_STATE = { UNLOCKED: 0, LOCKED: 1 };

/** The external ids of a lock, from its Bold device id. */
export function lockIds(gladys, lockId) {
  const ids = gladys.externalIds(DEVICE_TYPE, lockId);
  return {
    device: ids.device,
    lock: ids.feature(FEATURE.LOCK),
    battery: ids.feature(FEATURE.BATTERY),
  };
}

/** The discovery payload of a lock (see parseLock in src/bold.js). */
export function buildLockDevice(gladys, lock) {
  const ids = lockIds(gladys, lock.id);
  const params = [{ name: 'bold_device_id', value: lock.id }];
  if (lock.model) {
    params.push({ name: 'model', value: String(lock.model) });
  }
  return {
    name: lock.name,
    external_id: ids.device,
    // Refreshed by the integration's own timer (one Bold call for every
    // lock), not by the Gladys poller.
    should_poll: false,
    params,
    features: [
      {
        name: 'Lock',
        external_id: ids.lock,
        category: DEVICE_FEATURE_CATEGORIES.LOCK,
        type: DEVICE_FEATURE_TYPES.LOCK.BINARY,
        min: 0,
        max: 1,
        read_only: false,
        has_feedback: false,
        keep_history: true,
      },
      {
        name: 'Battery',
        external_id: ids.battery,
        category: DEVICE_FEATURE_CATEGORIES.BATTERY,
        type: DEVICE_FEATURE_TYPES.BATTERY.INTEGER,
        unit: DEVICE_FEATURE_UNITS.PERCENT,
        min: 0,
        max: 100,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      },
    ],
  };
}

/**
 * The Bold device id behind a Gladys device or feature external_id, or `null`
 * when it is not one of this integration's locks.
 */
export function lockIdFromExternalId(gladys, externalId) {
  const prefix = gladys.externalIds(DEVICE_TYPE, '').device;
  if (typeof externalId !== 'string' || !externalId.startsWith(prefix)) {
    return null;
  }
  const rest = externalId.slice(prefix.length);
  const id = rest.split(':')[0];
  return id || null;
}
