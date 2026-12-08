import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { lockIds } from '../src/devices/index.js';
import { CONNECTION_STATUS, SCENE_TRIGGERS } from '../src/service.js';
import { boldLock } from './helpers/fakeBold.js';
import { startIntegration } from './helpers/setup.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const declarationOf = (list, key) => manifest[list].find((entry) => entry.key === key);
const keysOf = (list) => (list ?? []).map((entry) => entry.key);

// The core keeps only the keys a trigger declares (fields + variables).
function assertDeclaredData(event) {
  const trigger = declarationOf('scene_triggers', event.key);
  const declared = [...keysOf(trigger.fields), ...keysOf(trigger.variables)];
  for (const [key, value] of Object.entries(event.data)) {
    assert.ok(declared.includes(key), `${event.key}: data.${key} is not declared`);
    assert.ok(value === null || typeof value !== 'object', `data.${key} must be a primitive`);
  }
}

test('battery_low fires once when the battery drops below the threshold', async (t) => {
  const { gladys, bold, service } = await startIntegration(t, {
    config: { battery_low_threshold: 20 },
  });
  assert.equal(gladys.fake.sceneEvents.length, 0, 'the first read is not an event');

  bold.devices[0].batteryLevel = 25;
  await service.refresh();
  assert.equal(gladys.fake.sceneEvents.length, 0);

  bold.devices[0].batteryLevel = 18;
  await service.refresh();
  assert.equal(gladys.fake.sceneEvents.length, 1);
  const [event] = gladys.fake.sceneEvents;
  assert.equal(event.key, SCENE_TRIGGERS.BATTERY_LOW);
  assert.deepEqual(event.data, { device: lockIds(gladys, '1001').device, battery_level: 18 });
  assertDeclaredData(event);

  bold.devices[0].batteryLevel = 15;
  await service.refresh();
  assert.equal(gladys.fake.sceneEvents.length, 1, 'still low: no new event');

  bold.devices[0].batteryLevel = 100; // batteries replaced
  await service.refresh();
  bold.devices[0].batteryLevel = 10;
  await service.refresh();
  assert.equal(gladys.fake.sceneEvents.length, 2, 'low again after a replacement');
});

test('connection_changed fires when the Bold Connect is lost, then found again', async (t) => {
  const { gladys, bold, service } = await startIntegration(t);
  bold.devices[0].gateway = null;
  await service.refresh();
  bold.devices[0].gateway = { gatewayId: 77 };
  await service.refresh();
  await service.refresh();

  const events = gladys.fake.sceneEvents;
  assert.deepEqual(
    events.map((e) => [e.key, e.data.status]),
    [
      [SCENE_TRIGGERS.CONNECTION_CHANGED, CONNECTION_STATUS.OFFLINE],
      [SCENE_TRIGGERS.CONNECTION_CHANGED, CONNECTION_STATUS.ONLINE],
    ],
  );
  const options = declarationOf('scene_triggers', SCENE_TRIGGERS.CONNECTION_CHANGED)
    .fields.find((f) => f.key === 'status')
    .options.map((o) => o.value);
  for (const event of events) {
    assertDeclaredData(event);
    assert.ok(options.includes(event.data.status), 'the status is one of the filter options');
    assert.equal(event.data.device, lockIds(gladys, '1001').device);
  }
});

test('unlocking from a scene fires no scene event (no loops)', async (t) => {
  const { gladys } = await startIntegration(t);
  await gladys.fake.sceneAction('unlock', { device: lockIds(gladys, '1001').device });
  await gladys.fake.sceneAction('lock', { device: lockIds(gladys, '1001').device });
  assert.equal(gladys.fake.sceneEvents.length, 0);
});

function assertDeclaredOutputs(key, outputs) {
  const declared = keysOf(declarationOf('scene_actions', key).outputs);
  for (const name of Object.keys(outputs)) {
    assert.ok(declared.includes(name), `${key}: output "${name}" is not declared`);
  }
}

test('the unlock scene action opens the lock and returns the declared outputs', async (t) => {
  const { gladys, bold } = await startIntegration(t, { activationTime: 9 });
  const ack = await gladys.fake.sceneAction('unlock', { device: lockIds(gladys, '1001').device });
  assert.equal(ack.success, true);
  assert.deepEqual(ack.data.outputs, { unlocked: true, activation_seconds: 9, error: '' });
  assertDeclaredOutputs('unlock', ack.data.outputs);
  assert.equal(bold.requests.at(-1).path, '/v1/devices/1001/remote-activation');
});

test('a Bold refusal is an output of the scene action, not a failure', async (t) => {
  const { gladys, bold } = await startIntegration(t);
  bold.failures.push({ status: 200, body: { errorCode: 'TooManyRequests' } });
  const ack = await gladys.fake.sceneAction('unlock', { device: lockIds(gladys, '1001').device });
  assert.equal(ack.success, true);
  assert.equal(ack.data.outputs.unlocked, false);
  assert.match(ack.data.outputs.error, /Too many requests/);
  assertDeclaredOutputs('unlock', ack.data.outputs);
});

test('the lock scene action locks again', async (t) => {
  const { gladys, bold } = await startIntegration(t);
  const ack = await gladys.fake.sceneAction('lock', { device: lockIds(gladys, '1001').device });
  assert.deepEqual(ack.data.outputs, { locked: true, error: '' });
  assertDeclaredOutputs('lock', ack.data.outputs);
  assert.equal(bold.requests.at(-1).path, '/v1/devices/1001/remote-deactivation');
});

test('an unknown lock is reported through the error output', async (t) => {
  const { gladys } = await startIntegration(t);
  const ack = await gladys.fake.sceneAction('lock', { device: lockIds(gladys, '9999').device });
  assert.equal(ack.data.outputs.locked, false);
  assert.match(ack.data.outputs.error, /unknown/);
});

test('refresh_locks reads the cloud and counts the locks', async (t) => {
  const { gladys, bold } = await startIntegration(t);
  bold.devices.push(boldLock({ id: 1002 }));
  const ack = await gladys.fake.sceneAction('refresh_locks', {});
  assert.deepEqual(ack.data.outputs, { lock_count: 2, error: '' });
  assertDeclaredOutputs('refresh_locks', ack.data.outputs);
});
