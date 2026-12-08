import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { lockIds } from '../src/devices/index.js';
import { BOLD_LOCK_WIDGET, WIDGET_ACTIONS, WIDGETS, refreshWidgets } from '../src/widgets.js';
import { boldLock } from './helpers/fakeBold.js';
import { startIntegration } from './helpers/setup.js';

const getContent = async (gladys, settings) => {
  const ack = await gladys.fake.widgetGet(BOLD_LOCK_WIDGET, { settings, language: 'en' });
  assert.equal(ack.success, true);
  return ack.data.content;
};

test('the bold_lock content is rendered exactly as sent', async (t) => {
  const { gladys } = await startIntegration(t);
  const content = await getContent(gladys, { lock: lockIds(gladys, '1001').device });
  assert.deepEqual(validateWidgetContent(content), []);
});

test('the live tiles reference the features the integration publishes', async (t) => {
  const { gladys } = await startIntegration(t);
  const featureIds = new Set(
    gladys.fake.discoveredDevices.flatMap((d) => d.features.map((f) => f.external_id)),
  );
  const content = await getContent(gladys, { lock: lockIds(gladys, '1001').device });
  const tiles = content.components.filter((c) => c.device_feature);
  assert.equal(tiles.length, 2, 'lock and battery');
  for (const tile of tiles) {
    assert.ok(featureIds.has(tile.device_feature), `unknown feature ${tile.device_feature}`);
  }
});

test('the status rows show the Bold Connect, the permission and the firmware', async (t) => {
  const { gladys } = await startIntegration(t, {
    devices: [boldLock({ gateway: null, actualFirmwareVersion: 1, requiredFirmwareVersion: 2 })],
  });
  const content = await getContent(gladys, { lock: lockIds(gladys, '1001').device });
  assert.deepEqual(validateWidgetContent(content), []);
  const { items } = content.components.find((c) => c.type === 'status');
  assert.deepEqual(
    items.map((item) => item.color),
    ['danger', 'success', 'warning'],
  );
});

test('the unlock button asks for a confirmation', async (t) => {
  const { gladys } = await startIntegration(t);
  const content = await getContent(gladys, { lock: lockIds(gladys, '1001').device });
  const unlock = content.components.find((c) => c.action?.key === WIDGET_ACTIONS.UNLOCK);
  assert.equal(unlock.action.confirm, true);
});

test('every button action is handled and answers a short translated toast', async (t) => {
  const { gladys, bold } = await startIntegration(t);
  const content = await getContent(gladys, { lock: lockIds(gladys, '1001').device });
  const buttons = content.components.filter((c) => c.type === 'button' && c.action);
  assert.equal(buttons.length, 2);
  for (const { action } of buttons) {
    const ack = await gladys.fake.widgetAction(BOLD_LOCK_WIDGET, action.key, action.params);
    assert.equal(ack.success, true);
    const toast = ack.data.message;
    assert.ok(toast.en && toast.fr && toast.de && toast.es, 'translated');
    assert.ok(toast.en.length <= 200, 'toasts are capped at 200 characters');
  }
  assert.deepEqual(
    bold.requests.slice(-2).map((r) => r.path),
    ['/v1/devices/1001/remote-activation', '/v1/devices/1001/remote-deactivation'],
  );
});

test('a Bold refusal answers a translated toast', async (t) => {
  const { gladys, bold } = await startIntegration(t);
  bold.failures.push({ status: 200, body: { errorCode: 'gatewayNotFoundError' } });
  const ack = await gladys.fake.widgetAction(BOLD_LOCK_WIDGET, WIDGET_ACTIONS.UNLOCK, {
    device: lockIds(gladys, '1001').device,
  });
  assert.match(ack.data.message.en, /Bold Connect/);
});

test('an unknown widget action fails, so the user sees the error', async (t) => {
  const { gladys } = await startIntegration(t);
  const ack = await gladys.fake.widgetAction(BOLD_LOCK_WIDGET, 'unknown', {
    device: lockIds(gladys, '1001').device,
  });
  assert.equal(ack.success, false);
  assert.match(ack.error, /Unknown widget action/);
});

test('a widget without a known lock invites to choose one', async (t) => {
  const { gladys } = await startIntegration(t);
  for (const settings of [{}, { lock: lockIds(gladys, '9999').device }, { lock: 'other' }]) {
    const content = await getContent(gladys, settings);
    assert.deepEqual(validateWidgetContent(content), []);
    assert.equal(content.components[0].type, 'text');
  }
});

test('a disconnected account is said on the widget', async (t) => {
  const { gladys, service } = await startIntegration(t);
  service.client.setTokens(null);
  const content = await getContent(gladys, { lock: lockIds(gladys, '1001').device });
  assert.deepEqual(validateWidgetContent(content), []);
  assert.match(content.components[0].text.en, /not connected/);
});

test('every cloud read nudges the widgets', async (t) => {
  const { gladys } = await startIntegration(t);
  assert.ok(gladys.fake.widgetRefreshes.includes(BOLD_LOCK_WIDGET));
  const fresh = (await startIntegration(t, { connected: false })).gladys;
  refreshWidgets(fresh);
  assert.deepEqual(fresh.fake.widgetRefreshes, Object.keys(WIDGETS));
});
