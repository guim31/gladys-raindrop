// -----------------------------------------------------------------------------
// The Raindrop.io client and the plain-value helpers, against the fake
// Raindrop.io (bodies of the official documentation, 401 recorded on the real
// API): the requests sent, the errors told apart, the 429 and its reset time.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig } from '../src/config.js';
import { RaindropClient, RaindropError } from '../src/raindrop/client.js';
import {
  asLink,
  findCollections,
  isUnsortedName,
  parseNames,
  parseTags,
  summarizeRaindrop,
} from '../src/raindrop/model.js';
import { API, NOW, TOKEN, createRaindrop, fixture } from './helpers/fakeRaindrop.js';

const clientOf = (server, token = TOKEN) =>
  new RaindropClient({ token, fetch: server.fetch, timeout: 100, now: () => NOW, url: API });

async function failure(promise) {
  try {
    await promise;
  } catch (err) {
    assert.ok(err instanceof RaindropError, err.message);
    return err;
  }
  assert.fail('no error');
}

test('the documented calls: user, statistics, collections, newest bookmarks', async () => {
  const server = createRaindrop();
  const client = clientOf(server);
  const user = await client.user();
  assert.equal(user._id, 1000001);
  assert.deepEqual(await client.stats(), { total: 5, unsorted: 2 });
  const collections = await client.collections();
  assert.deepEqual(
    collections.map((c) => [c._id, c.title, c.count]),
    [
      [50000001, 'Recettes', 2],
      [50000002, 'À lire', 1],
      [50000003, 'Desserts', 0],
    ],
  );
  const page = await client.raindrops(0, 200);
  assert.equal(page.items.length, 5, 'the trash is left out');
  assert.equal(page.items[0].title, 'Risotto aux champignons');
  assert.deepEqual(server.state.requests, [
    'GET /user',
    'GET /user/stats',
    'GET /collections',
    'GET /collections/childrens',
    'GET /raindrops/0?sort=-created&perpage=50&page=0',
  ]);
  const unsorted = await client.raindrops(-1, 1);
  assert.equal(unsorted.items[0].title, 'Release notes');
  assert.equal(unsorted.count, 2);
});

test('saving: the link already there, then a new one in a collection with tags', async () => {
  const server = createRaindrop();
  const client = clientOf(server);
  assert.deepEqual(await client.existing('https://www.example.org/recettes/risotto'), [900000005]);
  assert.deepEqual(await client.existing('https://example.org/nothing'), []);
  const item = await client.create({
    link: 'https://example.org/pasta',
    title: 'Pasta',
    tags: ['dîner'],
    collectionId: 50000001,
  });
  assert.equal(item.collection.$id, 50000001);
  assert.deepEqual(item.tags, ['dîner']);
  assert.equal(server.state.raindrops.at(-1).link, 'https://example.org/pasta');
  assert.deepEqual(server.state.requests.slice(-1), ['POST /raindrop']);
});

test('a bad token: the 401 of the real API, never the token in the message', async () => {
  const server = createRaindrop();
  const err = await failure(clientOf(server, 'wrong-token-123').user());
  assert.equal(err.kind, 'unauthorized');
  assert.equal(err.message, '/user: Incorrect access_token');
  assert.ok(!err.message.includes('wrong-token-123'));
  assert.equal(fixture('unauthorized').errorMessage, 'Incorrect access_token');
  const empty = await failure(clientOf(server, '').stats());
  assert.equal(empty.kind, 'unauthorized');
});

test('past 120 requests a minute: 429, with the reset time of the headers', async () => {
  const server = createRaindrop();
  const client = clientOf(server);
  for (let i = 0; i < 120; i += 1) {
    await client.stats();
  }
  const err = await failure(client.stats());
  assert.equal(err.kind, 'rate_limited');
  assert.equal(err.status, 429);
  assert.equal(err.retryAt, NOW + 60_000);
});

test('a 429 without a reset header waits a minute', async () => {
  const client = new RaindropClient({
    token: TOKEN,
    now: () => NOW,
    fetch: async () => new Response('', { status: 429 }),
  });
  const err = await failure(client.user());
  assert.equal(err.retryAt, NOW + 60_000);
});

test('network errors, timeouts, a captive portal, a server error and a 404', async () => {
  const server = createRaindrop();
  server.goDown();
  assert.equal((await failure(clientOf(server).user())).kind, 'unreachable');
  server.goUp();
  server.state.html = true;
  assert.equal((await failure(clientOf(server).user())).kind, 'invalid');
  server.state.html = false;
  server.state.broken = true;
  const broken = await failure(clientOf(server).user());
  assert.equal(broken.kind, 'http');
  assert.equal(broken.message, '/user: Internal error');
  server.state.broken = false;
  assert.equal((await failure(clientOf(server).raindrops(123))).kind, 'not_found');
  const slow = new RaindropClient({
    token: TOKEN,
    timeout: 20,
    fetch: (url, init) =>
      new Promise((resolve, reject) => {
        // AbortSignal.timeout does not hold the event loop (Node 22): this does.
        const hold = setTimeout(() => resolve(new Response('{}')), 1000);
        init.signal.addEventListener('abort', () => {
          clearTimeout(hold);
          reject(init.signal.reason);
        });
      }),
  });
  assert.equal((await failure(slow.user())).kind, 'timeout');
});

test('bookmarks become plain values', () => {
  const [risotto, , , , video] = fixture('raindrops').items.map(summarizeRaindrop);
  assert.deepEqual(risotto, {
    id: 900000005,
    title: 'Risotto aux champignons',
    url: 'https://www.example.org/recettes/risotto',
    domain: 'example.org',
    excerpt: 'Un risotto crémeux en 30 minutes.',
    type: 'article',
    tags: ['dîner', 'italien'],
    collectionId: 50000001,
    created: '2026-12-04T18:20:11.000Z',
  });
  assert.equal(video.collectionId, -1);
  // No title yet (parsed in the background): the domain.
  assert.equal(
    summarizeRaindrop({ _id: 1, link: 'https://www.example.org/x', title: ' ' }).title,
    'example.org',
  );
});

test('names, tags and links typed by the user', () => {
  assert.deepEqual(parseTags(' dîner, #italien; dîner ,,'), ['dîner', 'italien']);
  assert.deepEqual(parseNames('Recettes, à lire ; A LIRE'), ['Recettes', 'à lire']);
  const collections = [
    { id: 1, title: 'À lire' },
    { id: 2, title: 'Recettes' },
  ];
  assert.deepEqual(
    findCollections(collections, 'a LIRE').map((c) => c.id),
    [1],
  );
  assert.deepEqual(
    findCollections(collections, '2').map((c) => c.id),
    [2],
  );
  for (const name of ['Unsorted', 'non triés', 'Non Tries', 'Unsortiert', 'sin ordenar', '-1']) {
    assert.ok(isUnsortedName(name), name);
  }
  assert.equal(asLink('www.example.org/a'), 'https://www.example.org/a');
  assert.equal(asLink('ftp://example.org'), null);
  assert.equal(asLink('two words'), null);
});

test('the configuration: token pasted with its scheme, interval, language', () => {
  assert.deepEqual(normalizeConfig({}), {
    token: '',
    collections: [],
    refreshMinutes: 15,
    language: 'fr',
  });
  assert.deepEqual(
    normalizeConfig({
      api_token: ' Bearer abc ',
      collections: 'Recettes,',
      refresh_minutes: '5',
      language: 'de',
    }),
    { token: 'abc', collections: ['Recettes'], refreshMinutes: 15, language: 'de' },
  );
});
