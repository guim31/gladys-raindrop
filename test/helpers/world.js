// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys (a real GladysIntegration on an
// in-memory transport), the integration wired on it by registerHandlers, and
// a fake Raindrop.io.
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { MemoryStore } from '../../src/store.js';
import { API, NOW, TOKEN, USER_ID, createRaindrop, settle } from './fakeRaindrop.js';

export const FAST_TIMINGS = { widgetGap: 0, requestTimeout: 200 };

export async function createWorld({
  clock = { now: NOW },
  server = createRaindrop({ clock }),
  config = { api_token: TOKEN },
  devices = [],
  connect = true,
  store = new MemoryStore(),
} = {}) {
  const gladys = createFakeGladys({ config, devices });
  const app = registerHandlers(gladys, {
    fetch: server.fetch,
    timings: FAST_TIMINGS,
    now: () => clock.now,
    store,
    apiUrl: API,
  });
  if (connect) {
    await gladys.connect();
    await settle(20);
  }
  return { gladys, app, hub: app.hub, server, store, clock, fake: gladys.fake };
}

export const accountDevice = (user = USER_ID) => `ext:test-integration:raindrop:${user}`;
export const accountFeature = (key, user = USER_ID) => `${accountDevice(user)}:${key}`;
export const collectionDevice = (id) =>
  `ext:test-integration:raindrop-collection:${id === -1 ? 'unsorted' : id}`;
export const collectionFeature = (id, key) => `${collectionDevice(id)}:${key}`;

/** Add every discovered device to Gladys, as the user would. */
export async function createAll(fake) {
  for (const device of fake.discoveredDevices) {
    await fake.deviceCreated(device);
  }
  await settle();
}
