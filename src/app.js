// -----------------------------------------------------------------------------
// SDK wiring: every handler of the integration, registered on a Gladys client
// before connect(). index.js calls it with the real client; the tests call it
// with the SDK's fake Gladys (and a fake Bold cloud), so they drive the very
// handlers Gladys reaches in production.
// -----------------------------------------------------------------------------

import { logger } from '@gladysassistant/integration-sdk';
import { BoldService } from './service.js';
import { SCENE_ACTIONS } from './scenes.js';
import { WIDGETS } from './widgets.js';

// Manifest actions: the buttons of the Configuration screen (manifest
// `actions`); the resolved message is shown under the button.
export const ACTIONS = {
  // Read the Bold cloud now and say how many locks it gave, or why it failed
  // (with the OAuth redirect URI to give Bold, once "Connect" was clicked).
  test_connection: (service) => service.testConnection(),
};

/**
 * Register every handler on `gladys`; resolves the Bold service behind them.
 * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
 * @param {object} [options] passed to BoldService (`fetch`, `now`)
 */
export function registerHandlers(gladys, options = {}) {
  const service = new BoldService(gladys, options);

  // Discovery screen: read the cloud again and publish the locks.
  gladys.onScanRequest(() => service.scan());

  // Lock / unlock from Gladys (device page, dashboard lock widget, scenes).
  gladys.onSetValue((device, feature, value) => service.setValue(device, feature, value));

  // Bold account: manifest field `bold_account`, type `oauth2`.
  gladys.onOAuthAuthorizeUrl((_key, redirectUri) => service.authorizeUrl(redirectUri));
  gladys.onOAuthCallback((_key, params) => service.oauthCallback(params));

  for (const [key, handler] of Object.entries(ACTIONS)) {
    gladys.onAction(key, (fields) => handler(service, fields));
  }

  for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(key, (fields) => handler(service, fields));
  }

  for (const [key, widget] of Object.entries(WIDGETS)) {
    gladys.onWidgetGet(key, (request) => widget.get(service, request));
    gladys.onWidgetAction(key, (actionKey, params, { settings }) =>
      widget.action(service, { actionKey, params, settings }),
    );
  }

  // The user saved the configuration (complete values). Also received after
  // the integration stores rotated tokens: only a new account is read again.
  gladys.onConfigUpdated(async (config) => {
    if (service.applyConfig(config)) {
      await service.connect();
    }
  });

  gladys.on('connected', async () => {
    try {
      service.applyConfig(await gladys.getConfig());
      await service.connect();
    } catch (err) {
      logger.error('Post-connection initialization failed', err);
    }
  });

  // Nothing can be published while Gladys is away: the next connection
  // restarts the timer and reads the cloud at once.
  gladys.on('disconnected', () => service.stopPolling());

  return service;
}
