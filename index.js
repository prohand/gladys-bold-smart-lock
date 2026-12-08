// -----------------------------------------------------------------------------
// Entry point of the Bold Smart Lock integration for Gladys.
//
// The Gladys supervisor provides GLADYS_HOST_API_URL, GLADYS_INTEGRATION_TOKEN
// and GLADYS_INTEGRATION_SELECTOR: `new GladysIntegration()` reads them. The
// handlers live in src/app.js (registered before connect()), the logic in
// src/service.js.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { registerHandlers } from './src/app.js';

const gladys = new GladysIntegration();
const service = registerHandlers(gladys);

// SIGTERM / SIGINT from the supervisor: stop the timers, disconnect, exit 0.
gladys.handleShutdown(() => service.stop());

logger.info('Starting the Bold Smart Lock integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
