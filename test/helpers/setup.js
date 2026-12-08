// Start the integration (src/app.js) against the SDK's fake Gladys and a fake
// Bold cloud, like the container does against the real ones.

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { createFakeBold } from './fakeBold.js';

export async function startIntegration(t, { connected = true, config = {}, ...boldOptions } = {}) {
  const bold = createFakeBold(boldOptions);
  const gladys = createFakeGladys({
    config: { ...(connected ? bold.connectedConfig() : {}), ...config },
  });
  const service = registerHandlers(gladys, { fetch: bold.fetch });
  // The poll timer and the relock timers would keep the test process alive.
  t.after(() => service.stop());
  await gladys.connect();
  return { bold, gladys, service };
}
