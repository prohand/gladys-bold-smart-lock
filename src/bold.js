// -----------------------------------------------------------------------------
// Bold cloud API client.
//
// Bold locks speak Bluetooth only: the remote opening goes through the Bold
// cloud (api.boldsmartlock.com), which relays it to the lock through a Bold
// Connect gateway. Same API as the Home Assistant integration
// (lwestenberg/homeassistant_bold, Python library `bold_smart_lock`):
//   - OAuth2 authorization code grant, with a client id and a client secret
//     Bold provides on request (Bold "Integration guide");
//   - GET  /v1/effective-device-permissions      the devices of the account;
//   - POST /v1/devices/<id>/remote-activation    unlock, for `activationTime` s;
//   - POST /v1/devices/<id>/remote-deactivation  lock again before the end.
//
// The tokens are rotated on every refresh (the former access AND refresh
// tokens stop working), so each new pair is handed to `onTokens`, awaited,
// before it is used: the caller persists it.
// -----------------------------------------------------------------------------

export const BOLD_AUTHORIZE_URL = 'https://auth.boldsmartlock.com/';
export const BOLD_API_URL = 'https://api.boldsmartlock.com';

const TOKEN_PATH = '/v2/oauth/token';
const PERMISSIONS_PATH = '/v1/effective-device-permissions';
const devicePath = (id, operation) => `/v1/devices/${encodeURIComponent(id)}/${operation}`;

// `type.id` of a device in the Bold API.
export const BOLD_DEVICE_TYPES = { LOCK: 1, GATEWAY: 2, KEYFOB: 3 };

// Refresh the access token this long before it expires.
const TOKEN_REFRESH_MARGIN_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;

// Why a Bold call failed: each code has a translated message (src/messages.js).
export const BOLD_ERRORS = {
  NOT_CONFIGURED: 'not_configured',
  NOT_AUTHORIZED: 'not_authorized',
  AUTH_EXPIRED: 'auth_expired',
  TOO_MANY_REQUESTS: 'too_many_requests',
  GATEWAY_NOT_FOUND: 'gateway_not_found',
  FIRMWARE_OUTDATED: 'firmware_outdated',
  NO_PERMISSION: 'no_permission',
  UNKNOWN_LOCK: 'unknown_lock',
  API: 'api_error',
};

// `errorCode` values of the Bold API (see the `bold_smart_lock` library).
const API_ERROR_CODES = {
  TooManyRequests: BOLD_ERRORS.TOO_MANY_REQUESTS,
  gatewayNotFoundError: BOLD_ERRORS.GATEWAY_NOT_FOUND,
  DeviceFirmwareOutdated: BOLD_ERRORS.FIRMWARE_OUTDATED,
};

export class BoldError extends Error {
  constructor(code, message, status) {
    super(message ?? code);
    this.name = 'BoldError';
    this.code = code;
    this.status = status;
  }
}

/** Whether an error means the user has to connect the Bold account again. */
export function isAuthError(err) {
  return (
    err instanceof BoldError &&
    [BOLD_ERRORS.NOT_AUTHORIZED, BOLD_ERRORS.AUTH_EXPIRED, BOLD_ERRORS.NOT_CONFIGURED].includes(
      err.code,
    )
  );
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function errorFromResponse(response, body, what) {
  const mapped = API_ERROR_CODES[body?.errorCode];
  if (mapped) {
    return new BoldError(mapped, `${what}: ${body.errorCode}`, response.status);
  }
  if (response.status === 429) {
    return new BoldError(BOLD_ERRORS.TOO_MANY_REQUESTS, `${what}: HTTP 429`, 429);
  }
  if (response.status === 403) {
    return new BoldError(BOLD_ERRORS.NO_PERMISSION, `${what}: HTTP 403`, 403);
  }
  const detail = body?.errorCode ?? `HTTP ${response.status}`;
  return new BoldError(BOLD_ERRORS.API, `${what}: ${detail}`, response.status);
}

/**
 * A lock of the account, from an entry of `effective-device-permissions`.
 * Only the fields the integration uses, typed.
 */
export function parseLock(raw) {
  const batteryLevel = Number(raw.batteryLevel);
  const actual = Number(raw.actualFirmwareVersion);
  const required = Number(raw.requiredFirmwareVersion);
  const gatewayId = raw.gateway?.gatewayId;
  return {
    id: String(raw.id),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : `Bold ${raw.id}`,
    model: raw.model?.model ?? null,
    batteryLevel:
      raw.batteryLevel !== undefined && raw.batteryLevel !== null && Number.isFinite(batteryLevel)
        ? Math.min(100, Math.max(0, Math.round(batteryLevel)))
        : null,
    batteryLastMeasurement: raw.batteryLastMeasurement ?? null,
    gatewayId: gatewayId === undefined || gatewayId === null ? null : String(gatewayId),
    canRemoteActivate: raw.permissionRemoteActivate === true,
    firmwareVersion: raw.actualFirmwareVersion ?? null,
    updateAvailable: Number.isFinite(actual) && Number.isFinite(required) && actual < required,
  };
}

/** The locks among the devices of `effective-device-permissions`. */
export function parseLocks(body) {
  // The endpoint answers a plain array; a paged `{ content: [...] }` is
  // accepted too, as the former Bold API returned.
  const list = Array.isArray(body) ? body : Array.isArray(body?.content) ? body.content : [];
  const locks = new Map();
  for (const raw of list) {
    if (raw?.id === undefined || raw?.id === null) {
      continue;
    }
    if (raw.type?.id !== BOLD_DEVICE_TYPES.LOCK) {
      continue;
    }
    // A lock shared through several permissions shows up several times:
    // keep the entry that grants the remote opening.
    const lock = parseLock(raw);
    const known = locks.get(lock.id);
    if (!known || (!known.canRemoteActivate && lock.canRemoteActivate)) {
      locks.set(lock.id, lock);
    }
  }
  return [...locks.values()];
}

export class BoldClient {
  /**
   * @param {object} [options]
   * @param {typeof fetch} [options.fetch] HTTP client (the tests pass a fake Bold)
   * @param {() => number} [options.now] clock, in ms
   * @param {(tokens: object | null) => Promise<void>} [options.onTokens]
   *   called with every new token pair (or `null` when they are revoked),
   *   awaited before the tokens are used
   */
  constructor({ fetch = (...args) => globalThis.fetch(...args), now = Date.now, onTokens } = {}) {
    this.fetch = fetch;
    this.now = now;
    this.onTokens = onTokens ?? (async () => {});
    this.clientId = '';
    this.clientSecret = '';
    this.tokens = null;
    this.refreshing = null;
  }

  setCredentials({ clientId, clientSecret }) {
    this.clientId = clientId ?? '';
    this.clientSecret = clientSecret ?? '';
  }

  /** Adopt tokens read back from the configuration (nothing persisted). */
  setTokens(tokens) {
    this.tokens = tokens ?? null;
  }

  get hasCredentials() {
    return Boolean(this.clientId && this.clientSecret);
  }

  get isAuthorized() {
    return this.hasCredentials && this.tokens !== null;
  }

  /** URL of the Bold page where the user allows Gladys to reach the account. */
  authorizeUrl({ redirectUri, state }) {
    this.#assertCredentials();
    const query = new URLSearchParams({
      client_id: this.clientId,
      response_type: 'code',
      state,
      redirect_uri: redirectUri,
    });
    return `${BOLD_AUTHORIZE_URL}?${query}`;
  }

  /** Exchange the authorization code the redirect carried for tokens. */
  async exchangeCode({ code, redirectUri }) {
    this.#assertCredentials();
    return this.#tokenRequest({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    });
  }

  /**
   * Rotate the tokens. Single flight: concurrent callers share one request,
   * since the first rotation invalidates the refresh token the others hold.
   */
  async refreshTokens() {
    if (!this.refreshing) {
      this.refreshing = (async () => {
        if (!this.tokens?.refreshToken) {
          throw new BoldError(BOLD_ERRORS.NOT_AUTHORIZED, 'No Bold account connected');
        }
        return this.#tokenRequest({
          grant_type: 'refresh_token',
          refresh_token: this.tokens.refreshToken,
        });
      })().finally(() => {
        this.refreshing = null;
      });
    }
    return this.refreshing;
  }

  /** Every lock of the account. */
  async listLocks() {
    return parseLocks(await this.#request('GET', PERMISSIONS_PATH, 'List the devices'));
  }

  /** Unlock a lock; resolves the number of seconds it stays open. */
  async remoteActivation(lockId) {
    const body = await this.#request('POST', devicePath(lockId, 'remote-activation'), 'Unlock');
    const seconds = Number(body?.activationTime);
    return { activationTime: Number.isFinite(seconds) && seconds > 0 ? seconds : 0 };
  }

  /** Lock a lock again before the end of its activation time. */
  async remoteDeactivation(lockId) {
    await this.#request('POST', devicePath(lockId, 'remote-deactivation'), 'Lock');
  }

  #assertCredentials() {
    if (!this.hasCredentials) {
      throw new BoldError(BOLD_ERRORS.NOT_CONFIGURED, 'Bold client id or secret missing');
    }
  }

  async #tokenRequest(fields) {
    const response = await this.fetch(`${BOLD_API_URL}${TOKEN_PATH}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body: new URLSearchParams({
        ...fields,
        client_id: this.clientId,
        client_secret: this.clientSecret,
      }).toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const body = await readJson(response);
    if (!response.ok || !body?.access_token || !body?.refresh_token) {
      if (response.status === 400 || response.status === 401) {
        // Refused grant: the code was used or expired, the refresh token was
        // revoked, or the client credentials are wrong. Only a new
        // authorization fixes it.
        this.tokens = null;
        await this.onTokens(null);
        throw new BoldError(
          BOLD_ERRORS.AUTH_EXPIRED,
          `Bold refused the authorization (HTTP ${response.status})`,
          response.status,
        );
      }
      throw errorFromResponse(response, body, 'Bold authorization');
    }
    const expiresIn = Number(body.expires_in);
    const tokens = {
      accessToken: body.access_token,
      refreshToken: body.refresh_token,
      expiresAt: this.now() + (Number.isFinite(expiresIn) ? expiresIn : 3600) * 1000,
    };
    // Persist BEFORE use: the former tokens are already dead.
    await this.onTokens(tokens);
    this.tokens = tokens;
    return tokens;
  }

  async #accessToken() {
    this.#assertCredentials();
    if (!this.tokens) {
      throw new BoldError(BOLD_ERRORS.NOT_AUTHORIZED, 'No Bold account connected');
    }
    if (this.tokens.expiresAt - TOKEN_REFRESH_MARGIN_MS <= this.now()) {
      await this.refreshTokens();
    }
    return this.tokens.accessToken;
  }

  async #request(method, path, what, retried = false) {
    const accessToken = await this.#accessToken();
    const response = await this.fetch(`${BOLD_API_URL}${path}`, {
      method,
      headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.status === 401 && !retried) {
      // Revoked or rotated elsewhere: one rotation, one retry.
      await this.refreshTokens();
      return this.#request(method, path, what, true);
    }
    if (response.status === 401) {
      throw new BoldError(BOLD_ERRORS.AUTH_EXPIRED, `${what}: HTTP 401`, 401);
    }
    const body = await readJson(response);
    if (!response.ok || (body?.errorCode !== undefined && body.errorCode !== 'OK')) {
      throw errorFromResponse(response, body, what);
    }
    return body;
  }
}
