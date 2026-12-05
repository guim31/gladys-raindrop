// What reaches `docker logs` at the default level (info): the lifecycle only.
// A normal cycle (reads, published states, events, polls) writes nothing at
// info, an outage logs one line, and its recovery one more.
//
// The SDK logger writes through console.log (debug, info) and console.error
// (warn, error), re-reading LOG_LEVEL on every call: the tests capture both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRaindrop } from './helpers/fakeRaindrop.js';
import { collectionDevice, createAll, createWorld } from './helpers/world.js';

function captureLogs(t) {
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = 'debug';
  const captured = [];
  const record = (...args) => captured.push(args.map(String).join(' '));
  t.mock.method(console, 'log', record);
  t.mock.method(console, 'error', record);
  t.after(() => {
    if (previous === undefined) {
      delete process.env.LOG_LEVEL;
    } else {
      process.env.LOG_LEVEL = previous;
    }
  });
  return {
    all: () => [...captured],
    lines: () =>
      captured.filter((line) => !line.includes('[DEBUG]') && line.includes('[raindrop-')),
    reset: () => captured.splice(0),
  };
}

test('a normal cycle writes nothing at info: reads, states, events, polls', async (t) => {
  const logs = captureLogs(t);
  const world = await createWorld();
  t.after(() => world.app.stop());
  await createAll(world.fake);
  const start = logs.lines();
  assert.deepEqual(start.length, 1, start.join('\n'));
  assert.match(start[0], /Connected to Raindrop\.io \(5 bookmarks\)/);
  logs.reset();
  for (let i = 0; i < 5; i += 1) {
    world.server.addRaindrop({ link: `https://example.org/${i}`, collection: 50000002 });
    await world.hub.refresh();
  }
  await world.fake.poll(world.fake.discoveredDevices[0]);
  await world.fake.widgetGet('bookmarks', {
    settings: { collection: collectionDevice(50000001) },
  });
  assert.equal(world.fake.sceneEvents.length, 5, 'events were fired');
  assert.deepEqual(logs.lines(), [], 'nothing at info or above');
});

test('one line per save asked by the user, without the link', async (t) => {
  const logs = captureLogs(t);
  const world = await createWorld();
  t.after(() => world.app.stop());
  logs.reset();
  await world.fake.sceneAction('save_link', {
    url: 'https://example.org/secret-plans',
    collection: 'Recettes',
    tags: 'a, b',
  });
  const lines = logs.lines();
  assert.equal(lines.length, 1, lines.join('\n'));
  assert.match(lines[0], /\[INFO\].*Link saved in a collection, 2 tag\(s\)/);
  assert.ok(!lines[0].includes('secret-plans'), 'the link is not logged');
});

test('Raindrop.io down: one warning, nothing per attempt, one line when it is back', async (t) => {
  const logs = captureLogs(t);
  const world = await createWorld();
  t.after(() => world.app.stop());
  logs.reset();
  world.server.goDown();
  for (let i = 0; i < 4; i += 1) {
    await world.hub.refresh();
  }
  const down = logs.lines();
  assert.equal(down.length, 1, down.join('\n'));
  assert.match(down[0], /\[WARN\].*Raindrop\.io unreachable \(ENOTFOUND\)/);
  logs.reset();
  world.server.goUp();
  await world.hub.refresh();
  const back = logs.lines();
  assert.equal(back.length, 1, back.join('\n'));
  assert.match(back[0], /\[INFO\].*Raindrop\.io answers again \(5 bookmarks\)/);
});

test('the token never reaches the logs', async (t) => {
  const logs = captureLogs(t);
  for (const token of ['s3cr3t-wrong-token', 'a1b2c3d4-0000-4000-8000-000000000001']) {
    const world = await createWorld({
      server: createRaindrop(),
      config: { api_token: token },
    });
    await world.hub.refresh();
    await world.fake.sceneAction('save_link', { url: 'https://example.org/x' });
    await world.app.stop();
  }
  const all = logs.all().join('\n');
  for (const secret of ['s3cr3t-wrong-token', 'a1b2c3d4-0000-4000-8000-000000000001']) {
    assert.ok(!all.includes(secret), secret);
  }
});
