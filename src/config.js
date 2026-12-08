// -----------------------------------------------------------------------------
// Integration configuration.
//
// The user fills in the `config_schema` of `gladys-assistant-integration.json`;
// the SDK fetches it (`gladys.getConfig()`) and notifies every change
// (`gladys.onConfigUpdated()`). This module only provides the defaults and
// normalizes the received object, so the rest of the code never deals with
// `undefined` or with numbers typed as strings.
//
// The OAuth2 tokens of the Bold account are stored in the same configuration,
// under keys that are NOT in the `config_schema` (TOKEN_KEYS): free internal
// storage, never shown in the UI, never sent to the browser.
// -----------------------------------------------------------------------------

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest (checked by test/manifest.test.js).
export const DEFAULT_CONFIG = {
  client_id: '',
  client_secret: '',
  // Seconds between two reads of the Bold cloud (battery, Bold Connect). The
  // Bold API rate-limits its clients: a lock state does not need more.
  poll_frequency: 900,
  // Battery level (%) under which the `battery_low` scene trigger fires.
  battery_low_threshold: 20,
};

// Config keys holding the Bold OAuth2 tokens (outside the config_schema).
export const TOKEN_KEYS = {
  ACCESS_TOKEN: 'bold_access_token',
  REFRESH_TOKEN: 'bold_refresh_token',
  EXPIRES_AT: 'bold_token_expires_at',
};

const POLL_FREQUENCY_RANGE = { min: 300, max: 21600 };
const BATTERY_THRESHOLD_RANGE = { min: 5, max: 50 };

function clampedNumber(value, fallback, { min, max }) {
  const number = Number(value);
  if (value === undefined || value === null || value === '' || !Number.isFinite(number)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, number));
}

function trimmedString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    client_id: trimmedString(raw.client_id),
    client_secret: trimmedString(raw.client_secret),
    poll_frequency: clampedNumber(
      raw.poll_frequency,
      DEFAULT_CONFIG.poll_frequency,
      POLL_FREQUENCY_RANGE,
    ),
    battery_low_threshold: clampedNumber(
      raw.battery_low_threshold,
      DEFAULT_CONFIG.battery_low_threshold,
      BATTERY_THRESHOLD_RANGE,
    ),
  };
}

/** The Bold tokens stored in a (normalized) config, or `null` when absent. */
export function tokensFromConfig(config) {
  const accessToken = config[TOKEN_KEYS.ACCESS_TOKEN];
  const refreshToken = config[TOKEN_KEYS.REFRESH_TOKEN];
  if (!accessToken || !refreshToken) {
    return null;
  }
  return {
    accessToken,
    refreshToken,
    expiresAt: Number(config[TOKEN_KEYS.EXPIRES_AT]) || 0,
  };
}

/** The config keys that persist a set of Bold tokens. */
export function tokensToConfig(tokens) {
  return {
    [TOKEN_KEYS.ACCESS_TOKEN]: tokens?.accessToken ?? '',
    [TOKEN_KEYS.REFRESH_TOKEN]: tokens?.refreshToken ?? '',
    [TOKEN_KEYS.EXPIRES_AT]: tokens?.expiresAt ?? 0,
  };
}
