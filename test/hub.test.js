// -----------------------------------------------------------------------------
// The hub end to end, against the SDK's fake Gladys and the fake Raindrop.io:
// devices and states, the "New bookmark" trigger, the scene actions, the
// widget, the connection status (bad token, 429), persistence.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { MemoryStore } from '../src/store.js';
import { STATUS_TEXT } from '../src/texts.js';
import { NOW, TOKEN, createRaindrop, settle } from './helpers/fakeRaindrop.js';
import {
  accountDevice,
  accountFeature,
  collectionDevice,
  collectionFeature,
  createAll,
  createWorld,
} from './helpers/world.js';

const RECETTES = 50000001;
const A_LIRE = 50000002;
const DESSERTS = 50000003;
const events = (fake) => fake.sceneEvents.filter((event) => event.key === 'bookmark_added');
const reads = (server, prefix) => server.state.requests.filter((r) => r.startsWith(prefix));

test('the account and one device per collection, states once added', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const devices = world.fake.discoveredDevices;
  assert.deepEqual(
    devices.map((d) => [d.name, d.external_id, d.should_poll]),
    [
      ['Raindrop.io', accountDevice(), false],
      ['Raindrop.io · Non triés', collectionDevice(-1), false],
      ['Raindrop.io · Recettes', collectionDevice(RECETTES), false],
      ['Raindrop.io · À lire', collectionDevice(A_LIRE), false],
      ['Raindrop.io · Desserts', collectionDevice(DESSERTS), false],
    ],
  );
  assert.deepEqual(
    devices[0].features.map((f) => f.name),
    ['Favoris', 'Favoris non triés', 'Dernier favori'],
  );
  // Not added yet: nothing published, no extra read.
  assert.equal(world.fake.states.length, 0);
  assert.equal(reads(world.server, 'GET /raindrops/').length, 1);
  await createAll(world.fake);
  const state = (id) => world.fake.lastState(id);
  assert.equal(state(accountFeature('bookmarks')), 5);
  assert.equal(state(accountFeature('unsorted')), 2);
  assert.equal(state(accountFeature('latest')), 'Risotto aux champignons');
  assert.equal(state(collectionFeature(RECETTES, 'bookmarks')), 2);
  assert.equal(state(collectionFeature(RECETTES, 'latest')), 'Risotto aux champignons');
  assert.equal(state(collectionFeature('unsorted', 'latest')), 'Release notes');
  assert.equal(state(collectionFeature(A_LIRE, 'latest')), 'Long read');
  assert.equal(state(collectionFeature(DESSERTS, 'bookmarks')), 0);
  assert.equal(state(collectionFeature(DESSERTS, 'latest')), 'Aucun');
  // Every newest bookmark was among the 50 newest of the account.
  assert.equal(reads(world.server, 'GET /raindrops/').length, 1);
  assert.ok(world.fake.widgetRefreshes.length > 0);
  assert.equal(world.fake.connectionStatus.connected, true);
});

test('the newest bookmark of a collection is read only when its count changed', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  // 50 newer bookmarks push "Long read" (À lire) out of the window.
  for (let i = 0; i < 50; i += 1) {
    world.server.addRaindrop({ link: `https://example.org/${i}` });
  }
  await world.hub.refresh();
  await createAll(world.fake);
  assert.deepEqual(reads(world.server, 'GET /raindrops/5'), [
    'GET /raindrops/50000001?sort=-created&perpage=1&page=0',
    'GET /raindrops/50000002?sort=-created&perpage=1&page=0',
  ]);
  assert.equal(world.fake.lastState(collectionFeature(A_LIRE, 'latest')), 'Long read');
  await world.hub.refresh();
  await world.hub.refresh();
  assert.equal(reads(world.server, 'GET /raindrops/5').length, 2, 'unchanged: not read again');
  // An old bookmark moved into "À lire": its count changes.
  world.server.state.raindrops.find((r) => r._id === 900000001).collection.$id = A_LIRE;
  await world.hub.refresh();
  assert.equal(reads(world.server, 'GET /raindrops/50000002').length, 2);
  assert.equal(world.fake.lastState(collectionFeature(A_LIRE, 'bookmarks')), 2);
});

test('the container reads Raindrop.io on its own timer, without onPoll', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const world = await createWorld();
  t.after(() => world.app.stop());
  await createAll(world.fake);
  world.server.addRaindrop({ title: 'Read me', collection: RECETTES });
  t.mock.timers.tick(14 * 60_000);
  await settle(20);
  assert.equal(world.fake.lastState(accountFeature('bookmarks')), 5, 'not before 15 minutes');
  t.mock.timers.tick(60_000);
  await settle(20);
  assert.equal(world.fake.lastState(accountFeature('bookmarks')), 6);
  assert.equal(world.fake.lastState(collectionFeature(RECETTES, 'latest')), 'Read me');
  assert.equal(events(world.fake).length, 1);
});

test('new bookmark: silent baseline, one event per bookmark, never twice', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  assert.equal(events(world.fake).length, 0, 'nothing already there is announced');
  world.server.addRaindrop({
    title: 'Tiramisu',
    link: 'https://www.example.org/tiramisu',
    collection: DESSERTS,
    tags: ['dessert', 'italien'],
    excerpt: 'Sans cuisson.',
  });
  world.server.addRaindrop({ title: 'Later', link: 'https://example.com/later' });
  await world.hub.refresh();
  await world.hub.refresh();
  const fired = events(world.fake);
  assert.equal(fired.length, 2);
  assert.deepEqual(fired[0].data, {
    collection: collectionDevice(DESSERTS),
    collection_name: 'Desserts',
    title: 'Tiramisu',
    url: 'https://www.example.org/tiramisu',
    domain: 'www.example.org',
    excerpt: 'Sans cuisson.',
    tags: 'dessert, italien',
    bookmark_id: fired[0].data.bookmark_id,
  });
  assert.equal(fired[1].data.collection, collectionDevice(-1));
  assert.equal(fired[1].data.collection_name, 'Non triés');
});

test('a deleted bookmark does not make an older one look new; a burst is capped', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  for (let i = 0; i < 45; i += 1) {
    world.server.addRaindrop({ link: `https://example.org/${i}` });
  }
  await world.hub.refresh();
  assert.equal(events(world.fake).length, 10, 'ten at most per read');
  assert.equal(events(world.fake).at(-1).data.url, 'https://example.org/44', 'the newest ones');
  await world.hub.refresh();
  assert.equal(events(world.fake).length, 10, 'the rest is recorded as seen');
  // 50 in the window; one deleted lets the oldest slide in again.
  world.server.remove(world.server.state.raindrops.find((r) => r.link.endsWith('/44'))._id);
  await world.hub.refresh();
  assert.equal(events(world.fake).length, 10);
});

test('what was seen survives a restart; what came meanwhile is announced', async (t) => {
  const store = new MemoryStore();
  const server = createRaindrop();
  const first = await createWorld({ server, store });
  await first.app.stop();
  server.addRaindrop({ title: 'While stopped' });
  const second = await createWorld({ server, store });
  t.after(() => second.app.stop());
  assert.deepEqual(
    events(second.fake).map((e) => e.data.title),
    ['While stopped'],
  );
});

test('save_link: in a collection, tagged, never announced; already saved; Unsorted', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  await createAll(world.fake);
  let ack = await world.fake.sceneAction('save_link', {
    url: 'https://example.org/pasta',
    title: 'Pâtes',
    collection: 'recettes',
    tags: 'dîner, #rapide',
  });
  assert.equal(ack.success, true, ack.error);
  assert.equal(ack.data.outputs.title, 'Pâtes');
  assert.equal(ack.data.outputs.already_saved, false);
  const saved = world.server.state.raindrops.at(-1);
  assert.equal(saved.collection.$id, RECETTES);
  assert.deepEqual(saved.tags, ['dîner', 'rapide']);
  assert.equal(ack.data.outputs.bookmark_id, saved._id);
  await settle(20);
  await world.hub.refresh();
  assert.equal(events(world.fake).length, 0, 'a saved link is not announced (no loop)');
  assert.equal(world.fake.lastState(collectionFeature(RECETTES, 'bookmarks')), 3);
  assert.equal(world.fake.lastState(collectionFeature(RECETTES, 'latest')), 'Pâtes');

  ack = await world.fake.sceneAction('save_link', {
    url: 'https://www.example.org/recettes/risotto',
    collection: 'À lire',
  });
  assert.equal(ack.success, true);
  assert.deepEqual(ack.data.outputs, {
    bookmark_id: 900000005,
    title: 'Risotto aux champignons',
    already_saved: true,
  });
  assert.equal(world.server.state.raindrops.filter((r) => r._id === 900000005).length, 1);

  ack = await world.fake.sceneAction('save_link', { url: 'www.example.org/inbox' });
  assert.equal(ack.success, true);
  assert.equal(world.server.state.raindrops.at(-1).collection.$id, -1);
  assert.equal(world.server.state.raindrops.at(-1).link, 'https://www.example.org/inbox');
  // A nested collection, by its name.
  await world.fake.sceneAction('save_link', {
    url: 'https://example.org/cake',
    collection: 'Desserts',
  });
  assert.equal(world.server.state.raindrops.at(-1).collection.$id, DESSERTS);
});

test('save_link fails in red: no link, unknown collection, bad token, nothing saved', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const before = world.server.state.raindrops.length;
  let ack = await world.fake.sceneAction('save_link', { url: 'not a link' });
  assert.equal(ack.success, false);
  assert.equal(ack.error.fr, 'Saisissez un lien commençant par http:// ou https://.');
  ack = await world.fake.sceneAction('save_link', {
    url: 'https://example.org/x',
    collection: 'Voyages',
  });
  assert.equal(ack.success, false);
  assert.equal(ack.error.fr, 'Aucune collection « Voyages » dans Raindrop.io.');
  assert.equal(ack.error.es, 'No hay ninguna colección «Voyages» en Raindrop.io.');
  // A collection created since the last read is found.
  world.server.state.root.push({ _id: 50000009, title: 'Voyages', count: 0 });
  ack = await world.fake.sceneAction('save_link', {
    url: 'https://example.org/x',
    collection: 'Voyages',
  });
  assert.equal(ack.success, true, ack.error?.en);
  assert.equal(world.server.state.raindrops.length, before + 1);

  const wrong = await createWorld({ config: { api_token: 'wrong-token' } });
  t.after(() => wrong.app.stop());
  ack = await wrong.fake.sceneAction('save_link', { url: 'https://example.org/y' });
  assert.equal(ack.success, false);
  assert.equal(ack.error.fr, "Raindrop.io a refusé le jeton : rien n'a été fait.");
  const none = await createWorld({ config: {} });
  t.after(() => none.app.stop());
  ack = await none.fake.sceneAction('save_link', { url: 'https://example.org/y' });
  assert.equal(ack.success, false);
  assert.match(ack.error.de, /Test-Token/);
  assert.equal(world.server.state.raindrops.length, before + 1);
});

test('read_latest: the account or one collection, red for an unknown one', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  let ack = await world.fake.sceneAction('read_latest', {});
  assert.equal(ack.success, true);
  assert.equal(ack.data.outputs.count, 5);
  assert.equal(ack.data.outputs.latest_title, 'Risotto aux champignons');
  assert.equal(
    ack.data.outputs.bookmarks.split('\n')[1],
    'Release notes — https://example.com/blog/release-notes',
  );
  ack = await world.fake.sceneAction('read_latest', { collection: 'Recettes', count: '1' });
  assert.deepEqual(ack.data.outputs, {
    count: 1,
    bookmarks: 'Risotto aux champignons — https://www.example.org/recettes/risotto',
    latest_title: 'Risotto aux champignons',
    latest_url: 'https://www.example.org/recettes/risotto',
  });
  ack = await world.fake.sceneAction('read_latest', { collection: 'Desserts' });
  assert.equal(ack.success, false, 'nothing to read is red');
  assert.equal(ack.error.fr, 'Aucun favori à lire dans Raindrop.io.');
  ack = await world.fake.sceneAction('read_latest', { collection: 'Nope' });
  assert.equal(ack.success, false);
  assert.match(ack.error.en, /No collection "Nope"/);
});

test('a bad token: red status, test in red, nothing published', async (t) => {
  const world = await createWorld({ config: { api_token: 'wrong-token' } });
  t.after(() => world.app.stop());
  assert.deepEqual(world.fake.connectionStatus, {
    connected: false,
    message: {
      en: STATUS_TEXT.en.unauthorized,
      fr: STATUS_TEXT.fr.unauthorized,
      de: STATUS_TEXT.de.unauthorized,
      es: STATUS_TEXT.es.unauthorized,
    },
  });
  assert.deepEqual(world.fake.discoveredDevices, []);
  const ack = await world.fake.action('test_connection', {});
  assert.equal(ack.success, false);
  assert.equal(ack.error.fr, STATUS_TEXT.fr.unauthorized);
  // The right token, typed again.
  await world.fake.configUpdated({ api_token: `Bearer ${TOKEN}` });
  await settle(20);
  assert.equal(world.fake.connectionStatus.connected, true);
  assert.equal(world.fake.discoveredDevices.length, 5);
});

test('429: the integration waits for the reset time, actions fail in red, then recovers', async (t) => {
  const clock = { now: NOW };
  const world = await createWorld({ clock });
  t.after(() => world.app.stop());
  await createAll(world.fake);
  // Another app of the user spent the minute.
  world.server.state.window = Array(120).fill(clock.now);
  await world.hub.refresh();
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.equal(world.fake.connectionStatus.message.fr, STATUS_TEXT.fr.rate_limited);
  const sent = world.server.state.requests.length;
  await world.hub.refresh();
  assert.equal(world.server.state.requests.length, sent, 'no request before the reset');
  let ack = await world.fake.sceneAction('save_link', { url: 'https://example.org/z' });
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /120 par minute/);
  ack = await world.fake.action('test_connection', {});
  assert.equal(ack.success, false);
  assert.equal(world.server.state.requests.length, sent);
  // The minute is over.
  clock.now += 61_000;
  await world.hub.refresh();
  assert.equal(world.fake.connectionStatus.connected, true);
  ack = await world.fake.sceneAction('save_link', { url: 'https://example.org/z' });
  assert.equal(ack.success, true);
});

test('Raindrop.io unreachable or a captive portal: red status, then green again', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  world.server.goDown();
  await world.hub.refresh();
  assert.equal(world.fake.connectionStatus.message.en, STATUS_TEXT.en.unreachable);
  world.server.goUp();
  world.server.state.html = true;
  await world.hub.refresh();
  assert.equal(world.fake.connectionStatus.message.en, STATUS_TEXT.en.invalid_answer);
  world.server.state.html = false;
  await world.hub.refresh();
  assert.equal(world.fake.connectionStatus.connected, true);
});

test('test_connection: who, how many, and the followed collections not found', async (t) => {
  const world = await createWorld({
    config: { api_token: TOKEN, collections: 'Recettes, Voyages, non triés', language: 'en' },
  });
  t.after(() => world.app.stop());
  assert.deepEqual(
    world.fake.discoveredDevices.map((d) => d.name),
    ['Raindrop.io', 'Raindrop.io · Recettes', 'Raindrop.io · Unsorted'],
  );
  const ack = await world.fake.action('test_connection', {});
  assert.equal(ack.success, true);
  assert.equal(
    ack.data.message.fr,
    'Connecté à Raindrop.io en tant que Camille Demo : 5 favori(s), 3 collection(s). Collections introuvables : Voyages.',
  );
});

test('a new language or collection list: same data, new devices, no new read', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const sent = world.server.state.requests.length;
  await world.fake.configUpdated({ api_token: TOKEN, language: 'de', collections: 'À lire' });
  await settle(20);
  assert.equal(world.server.state.requests.length, sent);
  assert.deepEqual(
    world.fake.discoveredDevices.map((d) => d.name),
    ['Raindrop.io', 'Raindrop.io · À lire'],
  );
  assert.equal(world.fake.discoveredDevices[0].features[1].name, 'Unsortierte Lesezeichen');
});

test('widget: counters, newest bookmarks, one collection, settings that hide', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const get = async (settings = {}, language = 'en') =>
    (await world.fake.widgetGet('bookmarks', { settings, language })).data.content;
  const all = await get();
  assert.deepEqual(validateWidgetContent(all), []);
  assert.deepEqual(
    all.components.filter((c) => c.type === 'value').map((c) => [c.label, c.value]),
    [
      ['Bookmarks', 5],
      ['Unsorted', 2],
    ],
  );
  const list = all.components.find((c) => c.type === 'card-list');
  assert.equal(list.items.length, 5);
  assert.deepEqual(list.items[0], {
    title: 'Risotto aux champignons',
    subtitle: 'example.org · 4 Dec',
    description: 'Un risotto crémeux en 30 minutes.',
    links: [{ url: 'https://www.example.org/recettes/risotto', label: 'Open the link' }],
  });

  await createAll(world.fake);
  const recettes = world.gladys.devices.find((d) => d.external_id === collectionDevice(RECETTES));
  const refreshes = world.fake.widgetRefreshes.length;
  await world.fake.deviceUpdated({ ...recettes, name: 'Mes recettes' });
  await settle();
  assert.ok(world.fake.widgetRefreshes.length > refreshes, 'a renamed device refreshes the widget');
  const one = await get({ collection: recettes.external_id }, 'fr');
  assert.deepEqual(validateWidgetContent(one), []);
  assert.equal(one.components[0].text, 'Mes recettes', 'the name given in Gladys');
  assert.deepEqual(
    one.components.find((c) => c.type === 'card-list').items.map((i) => i.title),
    ['Risotto aux champignons', 'Tarte aux pommes'],
  );
  assert.equal(one.components.find((c) => c.type === 'button').label, 'Enregistrer un lien');

  const bare = await get({ show_counters: false, show_save: false, collection: accountDevice() });
  assert.deepEqual(
    bare.components.map((c) => c.type),
    ['card-list'],
  );
  const empty = await get({ collection: collectionDevice(DESSERTS) });
  assert.ok(empty.components.some((c) => c.text === 'No bookmark to show yet.'));
});

test('widget form: saved in the collection of the widget, red when refused', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const act = (values, settings = {}) =>
    world.fake.widgetAction('bookmarks', 'save', {}, { settings, values });
  let ack = await act(
    { url: 'https://example.org/gnocchi', tags: 'dîner' },
    { collection: collectionDevice(RECETTES) },
  );
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  assert.equal(ack.data.message.fr, 'Lien enregistré dans Raindrop.io.');
  assert.equal(world.server.state.raindrops.at(-1).collection.$id, RECETTES);
  ack = await act({ url: 'https://example.org/gnocchi' });
  assert.equal(ack.data.message.en, 'Link already in Raindrop.io.');
  ack = await act({ url: 'nope' });
  assert.equal(ack.success, false);
  assert.match(ack.error.de, /http:\/\//);
  ack = await act(undefined);
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /5\.2/);
});

test('a waiting widget before the first answer, and onPoll republishes', async (t) => {
  const world = await createWorld({ config: {} });
  t.after(() => world.app.stop());
  const content = (await world.fake.widgetGet('bookmarks', { settings: {}, language: 'fr' })).data
    .content;
  assert.match(content.components[0].text, /En attente de Raindrop\.io/);
  assert.equal(world.fake.connectionStatus.message.fr, STATUS_TEXT.fr.token);

  const ready = await createWorld();
  t.after(() => ready.app.stop());
  await createAll(ready.fake);
  const count = ready.fake.states.length;
  await ready.fake.poll(ready.fake.discoveredDevices[0]);
  assert.equal(ready.fake.states.length, count + 3, 'the three states of the account');
});

test('review fixes: a link in the trash is saved again; unknown collection of a saved link', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  // The documentation does not say whether /import/url/exists skips the trash.
  const real = world.hub.client.fetch;
  world.hub.client.fetch = async (url, init) =>
    url.endsWith('/import/url/exists')
      ? new Response(JSON.stringify({ result: true, ids: [900000000] }))
      : real(url, init);
  let ack = await world.fake.sceneAction('save_link', { url: 'https://example.org/old' });
  assert.equal(ack.success, true, JSON.stringify(ack.error));
  assert.equal(ack.data.outputs.already_saved, false);
  assert.equal(world.server.state.raindrops.at(-1).collection.$id, -1);
  ack = await world.fake.sceneAction('save_link', {
    url: 'https://www.example.org/recettes/risotto',
    collection: 'Voyages',
  });
  assert.equal(ack.success, false, 'a typo in the collection is red, even for a saved link');
});

test('review fixes: a 403 is a refusal, not a bad token', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const real = world.hub.client.fetch;
  world.hub.client.fetch = async (url, init) =>
    url.endsWith('/raindrop')
      ? new Response(JSON.stringify({ result: false, errorMessage: 'no access' }), { status: 403 })
      : real(url, init);
  const ack = await world.fake.sceneAction('save_link', { url: 'https://example.org/ro' });
  assert.equal(ack.success, false);
  assert.equal(ack.error.en, 'Raindrop.io refused the request: no access');
  assert.equal(world.fake.connectionStatus.connected, true);
});
