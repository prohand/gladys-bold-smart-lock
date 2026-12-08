import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CONFIG,
  TOKEN_KEYS,
  normalizeConfig,
  tokensFromConfig,
  tokensToConfig,
} from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
});

test('normalizeConfig trims the Bold client credentials', () => {
  const config = normalizeConfig({ client_id: ' abc ', client_secret: ' s3cret\n' });
  assert.equal(config.client_id, 'abc');
  assert.equal(config.client_secret, 's3cret');
});

test('normalizeConfig coerces numeric strings coming from a form', () => {
  const config = normalizeConfig({ poll_frequency: '600', battery_low_threshold: '15' });
  assert.equal(config.poll_frequency, 600);
  assert.equal(config.battery_low_threshold, 15);
});

test('normalizeConfig keeps the numbers inside the manifest ranges', () => {
  const config = normalizeConfig({ poll_frequency: 5, battery_low_threshold: 99 });
  assert.equal(config.poll_frequency, 300, 'the Bold API is not polled more than every 5 min');
  assert.equal(config.battery_low_threshold, 50);
});

test('normalizeConfig falls back to the default for an empty or invalid number', () => {
  const config = normalizeConfig({ poll_frequency: '', battery_low_threshold: 'abc' });
  assert.equal(config.poll_frequency, DEFAULT_CONFIG.poll_frequency);
  assert.equal(config.battery_low_threshold, DEFAULT_CONFIG.battery_low_threshold);
});

test('the Bold tokens round-trip through the config', () => {
  const tokens = { accessToken: 'a', refreshToken: 'r', expiresAt: 1234 };
  const config = normalizeConfig(tokensToConfig(tokens));
  assert.deepEqual(tokensFromConfig(config), tokens);
});

test('no tokens in the config means no Bold account connected', () => {
  assert.equal(tokensFromConfig(normalizeConfig()), null);
  assert.equal(tokensFromConfig(normalizeConfig(tokensToConfig(null))), null);
  assert.equal(tokensFromConfig(normalizeConfig({ [TOKEN_KEYS.ACCESS_TOKEN]: 'a' })), null);
});
