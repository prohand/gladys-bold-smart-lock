import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_TRANSPORTS } from '@gladysassistant/integration-sdk';
import { LOCK_STATE, lockIds } from '../src/devices/index.js';
import { TOKEN_KEYS } from '../src/config.js';
import { CLIENT_ID, CLIENT_SECRET, REDIRECT_URI, boldLock } from './helpers/fakeBold.js';
import { startIntegration } from './helpers/setup.js';

const lockFeature = (gladys, id = '1001') => lockIds(gladys, id).lock;
const deviceOf = (gladys, id = '1001') =>
  gladys.fake.discoveredDevices.find((d) => d.external_id === lockIds(gladys, id).device);

test('on connection, the locks are published with their state, battery and transport', async (t) => {
  const { gladys } = await startIntegration(t);
  assert.equal(gladys.fake.discoveredDevices.length, 1);
  assert.equal(gladys.fake.discoveredDevices[0].name, 'Front door');
  assert.equal(gladys.fake.lastState(lockFeature(gladys)), LOCK_STATE.LOCKED);
  assert.equal(gladys.fake.lastState(lockIds(gladys, '1001').battery), 80);
  assert.deepEqual(gladys.fake.transports, [
    { device_external_id: lockIds(gladys, '1001').device, transport: DEVICE_TRANSPORTS.CLOUD },
  ]);
  assert.equal(gladys.fake.connectionStatus.connected, true);
});

test('a lock without Bold Connect is unreachable, one without remote permission degraded', async (t) => {
  const { gladys } = await startIntegration(t, {
    devices: [
      boldLock({ id: 1, gateway: null }),
      boldLock({ id: 2, permissionRemoteActivate: false }),
    ],
  });
  const [first, second] = gladys.fake.transports;
  assert.equal(first.transport, DEVICE_TRANSPORTS.UNREACHABLE);
  assert.equal(second.transport, DEVICE_TRANSPORTS.CLOUD);
  assert.equal(second.degraded, true);
  assert.ok(second.message.en && second.message.fr && second.message.de && second.message.es);
});

test('without credentials, the connection status says what to fill in', async (t) => {
  const { gladys, bold } = await startIntegration(t, { connected: false });
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /client ID/);
  assert.equal(bold.requests.length, 0, 'Bold is not called without credentials');
});

test('with credentials but no account, the status asks to click Connect', async (t) => {
  const { gladys } = await startIntegration(t, {
    connected: false,
    config: { client_id: CLIENT_ID, client_secret: CLIENT_SECRET },
  });
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /Connect/);
});

test('the OAuth2 flow connects the account, stores the tokens and reads the locks', async (t) => {
  const { gladys, bold } = await startIntegration(t, {
    connected: false,
    config: { client_id: CLIENT_ID, client_secret: CLIENT_SECRET },
  });
  const authorize = await gladys.fake.oauthAuthorizeUrl('bold_account', REDIRECT_URI);
  assert.equal(authorize.success, true);
  const url = new URL(authorize.data.authorize_url);
  assert.equal(url.searchParams.get('redirect_uri'), REDIRECT_URI);
  assert.match(gladys.fake.connectionStatus.message.en, new RegExp(REDIRECT_URI));

  const callback = await gladys.fake.oauthCallback('bold_account', {
    code: 'good-code',
    state: url.searchParams.get('state'),
    redirectUri: REDIRECT_URI,
  });
  assert.equal(callback.success, true);
  assert.ok(gladys.fake.config[TOKEN_KEYS.ACCESS_TOKEN], 'the tokens are stored in the config');
  assert.ok(gladys.fake.config[TOKEN_KEYS.REFRESH_TOKEN]);
  assert.equal(gladys.fake.discoveredDevices.length, 1);
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.ok(bold.requests.some((r) => r.path === '/v1/effective-device-permissions'));
});

test('an OAuth callback with an unknown state is refused', async (t) => {
  const { gladys, bold } = await startIntegration(t, {
    connected: false,
    config: { client_id: CLIENT_ID, client_secret: CLIENT_SECRET },
  });
  const ack = await gladys.fake.oauthCallback('bold_account', {
    code: 'good-code',
    state: 'forged',
    redirectUri: REDIRECT_URI,
  });
  assert.equal(ack.success, false);
  assert.equal(bold.requests.length, 0, 'the code is never exchanged');
});

test('Connect without credentials fails and shows the redirect URI to give Bold', async (t) => {
  const { gladys } = await startIntegration(t, { connected: false });
  const ack = await gladys.fake.oauthAuthorizeUrl('bold_account', REDIRECT_URI);
  assert.equal(ack.success, false);
  assert.match(ack.error, new RegExp(REDIRECT_URI));
  const message = await gladys.fake.action('test_connection', {});
  assert.match(message.data.message.en, new RegExp(REDIRECT_URI));
});

test('unlocking publishes "unlocked", then "locked" at the end of the activation time', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { gladys, bold } = await startIntegration(t, { activationTime: 7 });
  const device = deviceOf(gladys);
  const feature = device.features.find((f) => f.external_id === lockFeature(gladys));

  assert.equal((await gladys.fake.setValue(device, feature, LOCK_STATE.UNLOCKED)).success, true);
  assert.equal(bold.requests.at(-1).path, '/v1/devices/1001/remote-activation');
  assert.equal(gladys.fake.lastState(lockFeature(gladys)), LOCK_STATE.UNLOCKED);

  t.mock.timers.tick(7000);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(gladys.fake.lastState(lockFeature(gladys)), LOCK_STATE.LOCKED);
});

test('locking ends the activation early', async (t) => {
  const { gladys, bold, service } = await startIntegration(t);
  const device = deviceOf(gladys);
  const feature = device.features.find((f) => f.external_id === lockFeature(gladys));
  await gladys.fake.setValue(device, feature, LOCK_STATE.UNLOCKED);
  assert.equal(service.isUnlocked('1001'), true);
  assert.equal((await gladys.fake.setValue(device, feature, LOCK_STATE.LOCKED)).success, true);
  assert.equal(bold.requests.at(-1).path, '/v1/devices/1001/remote-deactivation');
  assert.equal(service.isUnlocked('1001'), false);
  assert.equal(gladys.fake.lastState(lockFeature(gladys)), LOCK_STATE.LOCKED);
});

test('a Bold refusal fails the command with a message the user understands', async (t) => {
  const { gladys, bold } = await startIntegration(t);
  const device = deviceOf(gladys);
  const feature = device.features.find((f) => f.external_id === lockFeature(gladys));
  bold.failures.push({ status: 200, body: { errorCode: 'gatewayNotFoundError' } });
  const ack = await gladys.fake.setValue(device, feature, LOCK_STATE.UNLOCKED);
  assert.equal(ack.success, false);
  assert.match(ack.error, /Bold Connect/);
  assert.equal(gladys.fake.lastState(lockFeature(gladys)), LOCK_STATE.LOCKED);
});

test('the battery feature is read-only', async (t) => {
  const { gladys } = await startIntegration(t);
  const device = deviceOf(gladys);
  const battery = device.features.find((f) => f.external_id === lockIds(gladys, '1001').battery);
  assert.equal((await gladys.fake.setValue(device, battery, 1)).success, false);
});

test('a lock without remote permission is not unlocked', async (t) => {
  const { gladys, bold } = await startIntegration(t, {
    devices: [boldLock({ permissionRemoteActivate: false })],
  });
  const device = deviceOf(gladys);
  const feature = device.features.find((f) => f.external_id === lockFeature(gladys));
  const before = bold.requests.length;
  const ack = await gladys.fake.setValue(device, feature, LOCK_STATE.UNLOCKED);
  assert.equal(ack.success, false);
  assert.match(ack.error, /not allowed/);
  assert.equal(bold.requests.length, before);
});

test('the test_connection action counts the locks', async (t) => {
  const { gladys } = await startIntegration(t);
  const ack = await gladys.fake.action('test_connection', {});
  assert.equal(ack.success, true);
  assert.match(ack.data.message.en, /1 lock/);
  const { fr, de, es } = ack.data.message;
  assert.ok(fr && de && es, 'the message is translated');
});

test('a cloud failure is reported and the locks shown unreachable', async (t) => {
  const { gladys, bold } = await startIntegration(t);
  bold.failures.push({ status: 503, body: {} });
  const ack = await gladys.fake.action('test_connection', {});
  assert.match(ack.data.message.en, /did not answer/);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.equal(gladys.fake.transports.at(-1).transport, DEVICE_TRANSPORTS.UNREACHABLE);
});

test('a revoked account asks for a new connection', async (t) => {
  const { gladys, bold } = await startIntegration(t);
  bold.validAccessTokens.clear();
  bold.validRefreshTokens.clear();
  await gladys.fake.action('test_connection', {});
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /connect the Bold account again/);
  assert.equal(gladys.fake.config[TOKEN_KEYS.ACCESS_TOKEN], '', 'the dead tokens are dropped');
});

test('the scan of the Discovery screen reads the cloud again', async (t) => {
  const { gladys, bold } = await startIntegration(t);
  bold.devices.push(boldLock({ id: 1002, name: 'Garage' }));
  await gladys.fake.scanRequest();
  assert.equal(gladys.fake.discoveredDevices.length, 2);
});

test('the poll timer reads the cloud at the configured interval', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { gladys, bold } = await startIntegration(t, { config: { poll_frequency: 600 } });
  const reads = () => bold.requests.filter((r) => r.path.endsWith('permissions')).length;
  assert.equal(reads(), 1);
  bold.devices[0].batteryLevel = 70;
  t.mock.timers.tick(600_000);
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reads(), 2);
  assert.equal(gladys.fake.lastState(lockIds(gladys, '1001').battery), 70);
});

test('an unchanged reading publishes nothing new', async (t) => {
  const { gladys, service } = await startIntegration(t);
  const count = gladys.fake.states.length;
  await service.refresh();
  assert.equal(gladys.fake.states.length, count);
});

test('new credentials saved by the user read the cloud again', async (t) => {
  const { gladys, bold } = await startIntegration(t, { connected: false });
  const config = bold.connectedConfig();
  await gladys.fake.configUpdated(config);
  assert.equal(gladys.fake.discoveredDevices.length, 1);
  assert.equal(gladys.fake.connectionStatus.connected, true);
});

test('the tokens the integration stores itself do not trigger a new read', async (t) => {
  const { gladys, bold } = await startIntegration(t);
  const before = bold.requests.length;
  await gladys.fake.configUpdated({ ...gladys.fake.config, poll_frequency: 1200 });
  assert.equal(bold.requests.length, before);
});
