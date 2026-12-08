import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOLD_ERRORS, BoldClient, BoldError, isAuthError, parseLocks } from '../src/bold.js';
import {
  CLIENT_ID,
  CLIENT_SECRET,
  REDIRECT_URI,
  boldLock,
  createFakeBold,
} from './helpers/fakeBold.js';

function connectedClient(bold, { expiresAt, onTokens } = {}) {
  const client = new BoldClient({ fetch: bold.fetch, onTokens });
  client.setCredentials({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET });
  const config = bold.connectedConfig(expiresAt);
  client.setTokens({
    accessToken: config.bold_access_token,
    refreshToken: config.bold_refresh_token,
    expiresAt: config.bold_token_expires_at,
  });
  return client;
}

test('the authorization URL follows the Bold integration guide', () => {
  const client = new BoldClient();
  client.setCredentials({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET });
  const url = new URL(client.authorizeUrl({ redirectUri: REDIRECT_URI, state: 'xyz' }));
  assert.equal(url.origin, 'https://auth.boldsmartlock.com');
  assert.equal(url.searchParams.get('client_id'), CLIENT_ID);
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('state'), 'xyz');
  assert.equal(url.searchParams.get('redirect_uri'), REDIRECT_URI);
  assert.equal(url.searchParams.get('client_secret'), null, 'the secret never reaches the browser');
});

test('no authorization URL without the client credentials', () => {
  const client = new BoldClient();
  assert.throws(
    () => client.authorizeUrl({ redirectUri: REDIRECT_URI, state: 'x' }),
    (err) => err.code === BOLD_ERRORS.NOT_CONFIGURED,
  );
});

test('the authorization code is exchanged for tokens, persisted before use', async () => {
  const bold = createFakeBold();
  const persisted = [];
  const client = new BoldClient({
    fetch: bold.fetch,
    now: () => 1_000_000,
    onTokens: async (tokens) => persisted.push(tokens),
  });
  client.setCredentials({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET });
  const tokens = await client.exchangeCode({ code: 'good-code', redirectUri: REDIRECT_URI });
  assert.equal(tokens.expiresAt, 1_000_000 + 86400 * 1000);
  assert.deepEqual(persisted, [tokens]);
  const [request] = bold.requests;
  assert.equal(request.headers['content-type'], 'application/x-www-form-urlencoded');
  assert.equal(request.form.grant_type, 'authorization_code');
  assert.equal(request.form.redirect_uri, REDIRECT_URI);
  assert.equal(client.isAuthorized, true);
});

test('a refused code clears the tokens and asks for a new connection', async () => {
  const bold = createFakeBold();
  const persisted = [];
  const client = new BoldClient({ fetch: bold.fetch, onTokens: async (t) => persisted.push(t) });
  client.setCredentials({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET });
  await assert.rejects(
    client.exchangeCode({ code: 'used-code', redirectUri: REDIRECT_URI }),
    (err) => err.code === BOLD_ERRORS.AUTH_EXPIRED && isAuthError(err),
  );
  assert.deepEqual(persisted, [null]);
});

test('listLocks sends the bearer token and keeps the locks only', async () => {
  const bold = createFakeBold({
    devices: [
      boldLock(),
      boldLock({ id: 2002, name: 'Bold Connect', type: { id: 2 } }),
      boldLock({ id: 3003, type: { id: 3 } }),
    ],
  });
  const client = connectedClient(bold);
  const locks = await client.listLocks();
  assert.deepEqual(
    locks.map((lock) => lock.id),
    ['1001'],
  );
  assert.match(bold.requests[0].headers.authorization, /^Bearer access-/);
  assert.deepEqual(locks[0], {
    id: '1001',
    name: 'Front door',
    model: 'SX-33',
    batteryLevel: 80,
    batteryLastMeasurement: '2026-12-01T10:00:00Z',
    gatewayId: '77',
    canRemoteActivate: true,
    firmwareVersion: 104,
    updateAvailable: false,
  });
});

test('an access token about to expire is rotated first, and the new pair persisted', async () => {
  const bold = createFakeBold();
  const persisted = [];
  const client = connectedClient(bold, {
    expiresAt: Date.now() + 60_000,
    onTokens: async (tokens) => persisted.push(tokens),
  });
  await client.listLocks();
  assert.equal(bold.requests[0].form.grant_type, 'refresh_token');
  assert.equal(persisted.length, 1);
  assert.equal(client.tokens.accessToken, persisted[0].accessToken);
});

test('a 401 rotates the tokens once and retries', async () => {
  const bold = createFakeBold();
  const client = connectedClient(bold);
  bold.validAccessTokens.clear(); // revoked server-side, refresh token still valid
  const locks = await client.listLocks();
  assert.equal(locks.length, 1);
  assert.deepEqual(
    bold.requests.map((r) => r.path),
    ['/v1/effective-device-permissions', '/v2/oauth/token', '/v1/effective-device-permissions'],
  );
});

test('concurrent calls share one token rotation', async () => {
  const bold = createFakeBold();
  const client = connectedClient(bold, { expiresAt: 0 });
  await Promise.all([client.listLocks(), client.listLocks(), client.remoteActivation('1001')]);
  assert.equal(bold.requests.filter((r) => r.path === '/v2/oauth/token').length, 1);
});

test('a revoked refresh token means reconnecting the account', async () => {
  const bold = createFakeBold();
  const client = connectedClient(bold, { expiresAt: 0 });
  bold.validRefreshTokens.clear();
  await assert.rejects(client.listLocks(), (err) => err.code === BOLD_ERRORS.AUTH_EXPIRED);
  assert.equal(client.isAuthorized, false);
});

test('remoteActivation resolves the activation time', async () => {
  const bold = createFakeBold({ activationTime: 12 });
  const client = connectedClient(bold);
  assert.deepEqual(await client.remoteActivation('1001'), { activationTime: 12 });
  assert.equal(bold.requests[0].method, 'POST');
  assert.equal(bold.requests[0].path, '/v1/devices/1001/remote-activation');
});

test('the Bold error codes are mapped', async () => {
  const bold = createFakeBold();
  const client = connectedClient(bold);
  const cases = [
    [{ status: 200, body: { errorCode: 'TooManyRequests' } }, BOLD_ERRORS.TOO_MANY_REQUESTS],
    [{ status: 400, body: { errorCode: 'gatewayNotFoundError' } }, BOLD_ERRORS.GATEWAY_NOT_FOUND],
    [{ status: 200, body: { errorCode: 'DeviceFirmwareOutdated' } }, BOLD_ERRORS.FIRMWARE_OUTDATED],
    [{ status: 429, body: {} }, BOLD_ERRORS.TOO_MANY_REQUESTS],
    [{ status: 403, body: {} }, BOLD_ERRORS.NO_PERMISSION],
    [{ status: 500, body: { errorCode: 'Boom' } }, BOLD_ERRORS.API],
  ];
  for (const [failure, code] of cases) {
    bold.failures.push(failure);
    await assert.rejects(
      client.remoteDeactivation('1001'),
      (err) => err instanceof BoldError && err.code === code,
      `${JSON.stringify(failure)} -> ${code}`,
    );
  }
});

test('parseLocks tolerates missing fields and duplicate permissions', () => {
  const locks = parseLocks({
    content: [
      { id: 5, type: { id: 1 }, permissionRemoteActivate: false },
      { id: 5, type: { id: 1 }, name: 'Back door', permissionRemoteActivate: true },
      { type: { id: 1 } },
      null,
    ],
  });
  assert.equal(locks.length, 1);
  assert.equal(locks[0].name, 'Back door', 'the entry granting the remote opening wins');
  assert.equal(locks[0].batteryLevel, null);
  assert.equal(locks[0].gatewayId, null);
  assert.deepEqual(parseLocks(undefined), []);
});

test('a firmware older than the required one is an available update', () => {
  const [lock] = parseLocks([
    boldLock({ actualFirmwareVersion: 99, requiredFirmwareVersion: 104 }),
  ]);
  assert.equal(lock.updateAvailable, true);
});
