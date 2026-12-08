// -----------------------------------------------------------------------------
// A fake Bold cloud, passed to the integration as its `fetch`: the tests never
// touch the network. It answers the endpoints of src/bold.js like the Bold API
// (OAuth2 token rotation, effective-device-permissions, remote activation) and
// records every request.
// -----------------------------------------------------------------------------

export const CLIENT_ID = 'client-123';
export const CLIENT_SECRET = 'secret-456';
export const REDIRECT_URI = 'https://gladys.local/dashboard/integration/oauth/callback';

/** A Bold lock entry, as `effective-device-permissions` returns it. */
export function boldLock(overrides = {}) {
  return {
    id: 1001,
    name: 'Front door',
    type: { id: 1, description: 'Lock' },
    model: { model: 'SX-33' },
    actualFirmwareVersion: 104,
    requiredFirmwareVersion: 104,
    batteryLevel: 80,
    batteryLastMeasurement: '2026-12-01T10:00:00Z',
    gateway: { gatewayId: 77 },
    permissionRemoteActivate: true,
    ...overrides,
  };
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export function createFakeBold({ devices = [boldLock()], activationTime = 7 } = {}) {
  let tokenCounter = 0;
  const bold = {
    devices,
    activationTime,
    requests: [],
    validAccessTokens: new Set(),
    validRefreshTokens: new Set(),
    // Next answers of the device endpoints, consumed first: { status, body }.
    failures: [],
    codes: new Set(['good-code']),

    issueTokens() {
      tokenCounter += 1;
      const tokens = { access: `access-${tokenCounter}`, refresh: `refresh-${tokenCounter}` };
      bold.validAccessTokens.add(tokens.access);
      bold.validRefreshTokens.add(tokens.refresh);
      return tokens;
    },

    /** Tokens as stored in the integration config after a connection. */
    connectedConfig(expiresAt = Date.now() + 24 * 3600 * 1000) {
      const { access, refresh } = bold.issueTokens();
      return {
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        bold_access_token: access,
        bold_refresh_token: refresh,
        bold_token_expires_at: expiresAt,
      };
    },

    async fetch(url, init = {}) {
      const { pathname } = new URL(url);
      const method = init.method ?? 'GET';
      const request = { method, path: pathname, headers: init.headers ?? {}, body: init.body };
      bold.requests.push(request);

      if (pathname === '/v2/oauth/token') {
        const form = new URLSearchParams(init.body);
        request.form = Object.fromEntries(form);
        if (form.get('client_id') !== CLIENT_ID || form.get('client_secret') !== CLIENT_SECRET) {
          return json(401, { error: 'invalid_client' });
        }
        if (form.get('grant_type') === 'authorization_code') {
          if (!bold.codes.has(form.get('code'))) {
            return json(400, { error: 'invalid_grant' });
          }
          bold.codes.delete(form.get('code'));
        } else if (form.get('grant_type') === 'refresh_token') {
          if (!bold.validRefreshTokens.has(form.get('refresh_token'))) {
            return json(400, { error: 'invalid_grant' });
          }
          // Rotation: both former tokens die.
          bold.validRefreshTokens.clear();
          bold.validAccessTokens.clear();
        } else {
          return json(400, { error: 'unsupported_grant_type' });
        }
        const { access, refresh } = bold.issueTokens();
        return json(200, {
          access_token: access,
          refresh_token: refresh,
          token_type: 'Bearer',
          expires_in: 86400,
        });
      }

      const token = (request.headers.authorization ?? '').replace(/^Bearer /, '');
      if (!bold.validAccessTokens.has(token)) {
        return json(401, { errorCode: 'Unauthorized' });
      }
      if (bold.failures.length > 0) {
        const { status, body } = bold.failures.shift();
        return json(status, body);
      }
      if (method === 'GET' && pathname === '/v1/effective-device-permissions') {
        return json(200, bold.devices);
      }
      const match = pathname.match(
        /^\/v1\/devices\/([^/]+)\/(remote-activation|remote-deactivation)$/,
      );
      if (method === 'POST' && match) {
        if (!bold.devices.some((device) => String(device.id) === match[1])) {
          return json(404, { errorCode: 'DeviceNotFound' });
        }
        return match[2] === 'remote-activation'
          ? json(200, { errorCode: 'OK', activationTime: bold.activationTime })
          : json(200, { errorCode: 'OK' });
      }
      return json(404, { errorCode: 'NotFound' });
    },
  };
  bold.fetch = bold.fetch.bind(bold);
  return bold;
}
