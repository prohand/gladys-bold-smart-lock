import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { parseLocks } from '../src/bold.js';
import {
  LOCK_STATE,
  buildDiscoveredDevices,
  buildLockDevice,
  lockIdFromExternalId,
  lockIds,
} from '../src/devices/index.js';
import { boldLock } from './helpers/fakeBold.js';

const gladys = createFakeGladys();
const locks = parseLocks([boldLock(), boldLock({ id: 1002, name: 'Garage', batteryLevel: null })]);

test('Gladys accepts the discovery payload', async () => {
  // The SDK fake checks the payload like the host API: external_id prefix,
  // known category/type/unit, and the columns every feature needs.
  const fresh = createFakeGladys();
  await fresh.publishDiscoveredDevices(buildDiscoveredDevices(fresh, locks));
  assert.equal(fresh.fake.discoveredDevices.length, 2);
});

test('every feature carries the columns Gladys needs to create it', () => {
  for (const device of buildDiscoveredDevices(gladys, locks)) {
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name ?? feature.external_id}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min must be a finite number`);
      assert.ok(Number.isFinite(feature.max), `${where}: max must be a finite number`);
      assert.ok(feature.min <= feature.max, `${where}: min must not exceed max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
    }
  }
});

test('a lock carries a controllable lock feature and a battery feature', () => {
  const device = buildLockDevice(gladys, locks[0]);
  const lock = device.features.find((f) => f.category === DEVICE_FEATURE_CATEGORIES.LOCK);
  assert.equal(lock.type, DEVICE_FEATURE_TYPES.LOCK.BINARY);
  assert.equal(lock.read_only, false);
  assert.deepEqual([lock.min, lock.max], [LOCK_STATE.UNLOCKED, LOCK_STATE.LOCKED]);
  const battery = device.features.find((f) => f.category === DEVICE_FEATURE_CATEGORIES.BATTERY);
  assert.equal(battery.type, DEVICE_FEATURE_TYPES.BATTERY.INTEGER);
  assert.deepEqual([battery.min, battery.max, battery.read_only], [0, 100, true]);
});

test('the external ids are built from the Bold device id, never from the name', () => {
  const renamed = buildLockDevice(gladys, { ...locks[0], name: 'Renamed' });
  assert.equal(renamed.external_id, buildLockDevice(gladys, locks[0]).external_id);
  assert.equal(renamed.external_id, gladys.externalIds('lock', '1001').device);
  assert.equal(lockIds(gladys, '1001').lock, 'ext:test-integration:lock:1001:lock');
  assert.equal(lockIds(gladys, '1001').battery, 'ext:test-integration:lock:1001:battery');
});

test('the locks are refreshed by the integration timer, not by the Gladys poller', () => {
  for (const device of buildDiscoveredDevices(gladys, locks)) {
    assert.equal(device.should_poll, false);
    assert.equal(device.poll_frequency, undefined);
  }
});

test('lockIdFromExternalId routes a device or feature id back to the Bold id', () => {
  const ids = lockIds(gladys, '1001');
  assert.equal(lockIdFromExternalId(gladys, ids.device), '1001');
  assert.equal(lockIdFromExternalId(gladys, ids.lock), '1001');
  assert.equal(lockIdFromExternalId(gladys, 'ext:test-integration:other:1'), null);
  assert.equal(lockIdFromExternalId(gladys, undefined), null);
});
