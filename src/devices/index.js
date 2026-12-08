// -----------------------------------------------------------------------------
// Device registry.
//
// Bold Smart Lock publishes a single device type, the lock (src/devices/
// lock.js); the Bold Connect gateways are not devices of their own, they show
// as the transport badge of the locks they reach (see src/service.js).
// -----------------------------------------------------------------------------

import { buildLockDevice } from './lock.js';

export {
  DEVICE_TYPE,
  FEATURE,
  LOCK_STATE,
  buildLockDevice,
  lockIdFromExternalId,
  lockIds,
} from './lock.js';

/** The discovery payload of every known lock. */
export function buildDiscoveredDevices(gladys, locks) {
  return locks.map((lock) => buildLockDevice(gladys, lock));
}
