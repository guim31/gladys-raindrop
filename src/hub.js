// -----------------------------------------------------------------------------
// The hub: the link to one Raindrop.io account and everything Gladys sees of
// it — the devices, their states, the connection status, the "New bookmark"
// scene event, the bookmarks read and saved by the scenes and the widget.
//
// Raindrop.io pushes nothing: the container reads it every `refresh_minutes`
// (15 by default) on its own timer (should_poll: false). A read is five
// requests — the user (once), the statistics, the root and nested
// collections, the 50 newest bookmarks — plus one per added collection
// device whose count changed and whose newest bookmark is not among those 50.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import {
  accountIds,
  buildAccountDevice,
  buildAccountStates,
  buildCollectionDevice,
  buildCollectionStates,
  collectionIds,
  collectionTitle,
  parseDeviceId,
} from './devices.js';
import { RaindropClient, RaindropError } from './raindrop/client.js';
import {
  TRASH_ID,
  UNSORTED_ID,
  asLink,
  findCollections,
  isUnsortedName,
  parseTags,
  summarizeCollection,
  summarizeRaindrop,
} from './raindrop/model.js';
import { MemoryStore } from './store.js';
import {
  ActionFailure,
  MISSING_TEXT,
  STATUS_TEXT,
  TEST_TEXT,
  commandMessage,
  entry,
} from './texts.js';

const logger = createLogger({ name: 'raindrop-hub' });

export const WIDGET_KEY = 'bookmarks';
export const TRIGGERS = { added: 'bookmark_added' };

export const DEFAULT_TIMINGS = {
  // requestWidgetRefresh is dropped by the core beyond one call per 10 s.
  widgetGap: 10_500,
  // An unchanged value is sent again before Gladys calls it stale (48 h).
  heartbeat: 6 * 3_600_000,
  requestTimeout: 15_000,
  // How long the bookmarks of a collection read for the widget are reused.
  widgetCache: 60_000,
  // The pause after a 429 without a usable X-RateLimit-Reset.
  rateLimitPause: 60_000,
};

export const LATEST_COUNT = 50;
// With no collection named in the configuration, the first ones become devices.
export const MAX_COLLECTIONS = 30;
// An import can bring many bookmarks at once: past that many in one read, the
// rest is recorded as seen without firing.
export const MAX_EVENTS_PER_READ = 10;
// Parallel reads of the newest bookmark of the collections.
const COLLECTION_READS_AT_ONCE = 4;
// The bookmarks saved by the integration itself are never announced (a scene
// bound to "New bookmark" that saves one would loop).
const MAX_OWN = 200;

/** A RaindropError (or anything else) -> the red message of an action. */
export function actionFailure(err) {
  if (err instanceof ActionFailure) {
    return err;
  }
  const kind = err instanceof RaindropError ? err.kind : 'unreachable';
  const detail = String(err?.message ?? '').replace(/^[^:]*: /, '');
  const code =
    {
      unauthorized: 'unauthorized',
      rate_limited: 'rate_limited',
      timeout: 'timeout',
      rejected: 'rejected',
      unreachable: 'unreachable',
    }[kind] ?? 'http';
  return new ActionFailure(commandMessage(code, { detail }));
}

export class Hub {
  constructor({ gladys, fetch, timings, now = Date.now, store, apiUrl }) {
    this.gladys = gladys;
    this.fetch = fetch;
    this.timings = { ...DEFAULT_TIMINGS, ...timings };
    this.now = now;
    this.apiUrl = apiUrl;
    this.store = store ?? new MemoryStore();
    this.config = { token: '', collections: [], refreshMinutes: 15, language: 'fr' };
    this.client = null;
    /** the owner of the token: { id, name } */
    this.user = null;
    /** { total, unsorted } */
    this.stats = null;
    /** every collection: [{ id, title, count }] */
    this.collections = [];
    /** the newest bookmarks of the account, summarized */
    this.latest = [];
    /** collection id -> { count, latest } (latest: a summary or null when empty) */
    this.collectionLatest = new Map();
    /** null (fine), or the kind of the last failure */
    this.failure = null;
    this.blockedUntil = 0;
    this.announced = false;
    this.lastStatus = '';
    /** what the trigger already saw: { userId, since, ids } */
    this.seen = null;
    this.own = new Set();
    this.eventFailing = false;
    this.devicesFailing = false;
    this.publishFailing = false;
    this.widgetLists = new Map();
    this.configuring = Promise.resolve();
    this.refreshTimer = null;
    this.refreshing = null;
    this.refreshAgain = false;
    this.widgetRefreshAt = -Infinity;
    this.widgetTimer = null;
    this.stopped = false;
  }

  get language() {
    return this.config.language;
  }

  get loaded() {
    return this.stats !== null;
  }

  async start(config) {
    const saved = await this.store.load();
    const valid =
      Number.isFinite(saved.userId) && typeof saved.since === 'string' && Array.isArray(saved.ids);
    // A damaged file is a new baseline, not a crash on every read.
    this.seen = valid ? saved : null;
    await this.reconfigure(config);
  }

  /** One configuration change at a time: a second one waits for the first. */
  reconfigure(config) {
    const run = this.configuring.then(() => this.#reconfigure(config));
    this.configuring = run.catch(() => {});
    return run;
  }

  async #reconfigure(config) {
    const previous = this.config;
    this.config = config;
    const tokenChanged = previous.token !== config.token || !this.client;
    if (tokenChanged || previous.refreshMinutes !== config.refreshMinutes) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
    if (tokenChanged) {
      this.client = null;
      this.user = null;
      this.stats = null;
      this.collections = [];
      this.latest = [];
      this.collectionLatest.clear();
      this.widgetLists.clear();
      this.failure = null;
      this.blockedUntil = 0;
      this.announced = false;
      if (config.token) {
        this.client = new RaindropClient({
          token: config.token,
          fetch: this.fetch,
          timeout: this.timings.requestTimeout,
          now: this.now,
          url: this.apiUrl,
        });
      }
    }
    if (this.client && !this.refreshTimer) {
      this.refreshTimer = setInterval(
        () => this.refresh().catch((err) => logger.error('Read failed', err)),
        config.refreshMinutes * 60_000,
      );
      this.refreshTimer.unref?.();
    }
    if (tokenChanged) {
      await this.refresh();
    } else {
      // Language, collections or interval: same data, new devices and texts.
      this.gladys.forgetPublishedStates?.();
      await this.#update();
    }
    await this.updateConnectionStatus();
  }

  /** Gladys reconnected (it may have restarted): send everything again. */
  async resync(config) {
    this.gladys.forgetPublishedStates?.();
    this.lastStatus = '';
    await this.reconfigure(config);
  }

  async stop() {
    this.stopped = true;
    clearInterval(this.refreshTimer);
    clearTimeout(this.widgetTimer);
    this.refreshTimer = null;
    await this.store.flush();
  }

  // --- Reading Raindrop.io --------------------------------------------------

  /** Read Raindrop.io (one read at a time; a request during it runs once after). */
  refresh() {
    if (this.refreshing) {
      this.refreshAgain = true;
      return this.refreshing;
    }
    this.refreshing = (async () => {
      do {
        this.refreshAgain = false;
        try {
          await this.#refreshOnce();
        } catch (err) {
          // Never ends the loop: a read queued meanwhile (new token) still runs.
          logger.error('Read failed', err);
        }
      } while (this.refreshAgain && !this.stopped);
    })().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  get rateLimited() {
    return this.now() < this.blockedUntil;
  }

  async #refreshOnce() {
    const client = this.client;
    if (this.stopped) {
      return;
    }
    if (!client) {
      await this.publishDevices();
      return;
    }
    if (this.rateLimited) {
      logger.debug('Read skipped: Raindrop.io asked to wait');
      return;
    }
    let user;
    let stats;
    let collections;
    let page;
    try {
      if (!this.user) {
        const found = await client.user();
        user = { id: found._id, name: found.fullName || String(found._id) };
      } else {
        user = this.user;
      }
      [stats, collections, page] = await Promise.all([
        client.stats(),
        client.collections(),
        client.raindrops(0, LATEST_COUNT),
      ]);
    } catch (err) {
      if (client !== this.client) {
        return;
      }
      this.#fail(err);
      await this.updateConnectionStatus();
      return;
    }
    if (client !== this.client || this.stopped) {
      return;
    }
    this.user = user;
    this.stats = stats;
    this.collections = collections.map(summarizeCollection).filter((c) => Number.isFinite(c.id));
    this.latest = page.items.map(summarizeRaindrop);
    this.widgetLists.clear();
    await this.#readCollectionLatest(client);
    if (client !== this.client || this.stopped) {
      return;
    }
    this.#recover();
    await this.#update();
    await this.#announce(this.latest);
    await this.updateConnectionStatus();
  }

  /** The count of a collection (Unsorted: from the statistics). */
  countOf(collectionId) {
    if (collectionId === UNSORTED_ID) {
      return this.stats?.unsorted ?? 0;
    }
    return this.collections.find((c) => c.id === collectionId)?.count ?? 0;
  }

  /**
   * The newest bookmark of every collection device the user added. The 50
   * newest bookmarks of the account give it for free when it is among them;
   * otherwise it is read again only when the count of the collection changed.
   * @param {RaindropClient} client
   * @param {number[]} [only] read these collections only (a device just added)
   */
  async #readCollectionLatest(client, only) {
    const wanted = only ?? this.#createdCollectionIds();
    const toRead = [];
    for (const id of wanted) {
      const count = this.countOf(id);
      const inWindow = this.latest.find((b) => b.collectionId === id);
      const known = this.collectionLatest.get(id);
      if (inWindow) {
        this.collectionLatest.set(id, { count, latest: inWindow });
      } else if (count === 0) {
        this.collectionLatest.set(id, { count, latest: null });
      } else if (!known || known.count !== count) {
        toRead.push({ id, count });
      }
    }
    // A few at a time: "Test the connection" waits for this read (30 s).
    const worker = async () => {
      while (toRead.length > 0 && client === this.client && !this.rateLimited) {
        const { id, count } = toRead.shift();
        try {
          const { items } = await client.raindrops(id, 1);
          if (client === this.client) {
            this.collectionLatest.set(id, {
              count,
              latest: items[0] ? summarizeRaindrop(items[0]) : null,
            });
          }
        } catch (err) {
          // The counters are right anyway; the title waits for the next read.
          logger.debug(`Latest bookmark of collection ${id} not read: ${err.message}`);
          if (err instanceof RaindropError && err.kind === 'rate_limited') {
            this.#block(err);
          }
        }
      }
    };
    await Promise.all(Array.from({ length: COLLECTION_READS_AT_ONCE }, worker));
  }

  /** Devices, states and widget from the last read. */
  async #update() {
    await this.publishDevices();
    await this.publishStates();
    this.refreshWidget();
  }

  #block(err) {
    this.blockedUntil = Math.max(
      this.now() + 1_000,
      Number.isFinite(err.retryAt) ? err.retryAt : this.now() + this.timings.rateLimitPause,
    );
  }

  #fail(err) {
    const kind = err instanceof RaindropError ? err.kind : 'unreachable';
    if (this.failure === null) {
      logger.warn(`Raindrop.io: ${err.message}`);
    } else {
      logger.debug(`Raindrop.io still failing: ${err.message}`);
    }
    this.failure = kind;
    if (kind === 'rate_limited') {
      this.#block(err);
    }
    if (kind === 'unauthorized') {
      this.user = null;
    }
  }

  #recover() {
    const total = this.stats.total;
    if (this.failure !== null) {
      logger.info(`Raindrop.io answers again (${total} bookmarks)`);
    } else if (!this.announced) {
      logger.info(`Connected to Raindrop.io (${total} bookmarks)`);
    }
    this.announced = true;
    this.failure = null;
  }

  // --- Followed collections -------------------------------------------------

  /**
   * The collections that become devices: the ones named in the
   * configuration, or "Unsorted" and the first collections when none is.
   * @returns {{ followed: { id: number, title: string }[], missing: string[] }}
   */
  followed() {
    const unsorted = { id: UNSORTED_ID, title: 'Unsorted' };
    if (this.config.collections.length === 0) {
      return {
        followed: [unsorted, ...this.collections].slice(0, MAX_COLLECTIONS),
        missing: [],
      };
    }
    const followed = [];
    const missing = [];
    for (const name of this.config.collections) {
      const found = isUnsortedName(name) ? [unsorted] : findCollections(this.collections, name);
      if (found.length === 0) {
        missing.push(name);
      }
      for (const collection of found) {
        if (!followed.some((c) => c.id === collection.id)) {
          followed.push(collection);
        }
      }
    }
    return { followed: followed.slice(0, MAX_COLLECTIONS), missing };
  }

  /** The name of a collection, as Raindrop.io shows it. */
  collectionName(collectionId) {
    if (collectionId === UNSORTED_ID) {
      return collectionTitle({ id: UNSORTED_ID }, this.language);
    }
    return this.collections.find((c) => c.id === collectionId)?.title ?? String(collectionId);
  }

  /**
   * The collection a scene or a form names: '' or "Unsorted" -> Unsorted.
   * @returns {Promise<number>}
   */
  async resolveCollection(name) {
    const typed = typeof name === 'string' ? name.trim() : '';
    if (typed === '' || isUnsortedName(typed)) {
      return UNSORTED_ID;
    }
    let found = findCollections(this.collections, typed);
    if (found.length === 0 && this.client) {
      // Created since the last read?
      const fresh = (await this.client.collections())
        .map(summarizeCollection)
        .filter((c) => Number.isFinite(c.id));
      this.collections = fresh;
      found = findCollections(fresh, typed);
    }
    if (found.length === 0) {
      throw new ActionFailure(commandMessage('collection', { name: typed.slice(0, 60) }));
    }
    return found[0].id;
  }

  // --- Scene event ----------------------------------------------------------

  /**
   * Fire the bookmarks added since the last read. The first read of an
   * account is a silent baseline: installing the integration announces
   * nothing already there.
   * @param {object[]} latest the newest bookmarks, summarized
   */
  async #announce(latest) {
    const userId = this.user.id;
    const known = this.seen?.userId === userId ? this.seen : null;
    let added = [];
    if (known) {
      const seenIds = new Set(known.ids);
      // A bookmark deleted lets an older one slide into the window: its date
      // keeps it from being announced as new.
      added = latest
        .filter((b) => !seenIds.has(b.id) && b.created >= known.since && !this.own.has(b.id))
        .reverse();
    }
    if (added.length > MAX_EVENTS_PER_READ) {
      logger.info(`${added.length} new bookmarks at once: ${MAX_EVENTS_PER_READ} announced`);
    }
    // An event Gladys did not take (disconnected, restarting) is not
    // recorded: the next read fires it again.
    const failed = new Set();
    // Past the cap, the newest ones are announced.
    for (const bookmark of added.slice(-MAX_EVENTS_PER_READ)) {
      logger.debug(`${TRIGGERS.added}: ${bookmark.id}`);
      try {
        await this.gladys.publishSceneEvent(TRIGGERS.added, this.eventData(bookmark));
        if (this.eventFailing) {
          logger.info('Scene events accepted again');
        }
        this.eventFailing = false;
      } catch (err) {
        // A refusal for good (4xx but 429) is not retried: it would be
        // refused at every read.
        const status = err?.status;
        const final = Number.isInteger(status) && status >= 400 && status < 500 && status !== 429;
        if (!final) {
          failed.add(bookmark.id);
        }
        if (this.eventFailing) {
          logger.debug(`Cannot fire ${TRIGGERS.added}: ${err.message}`);
        } else {
          logger.warn(`Cannot fire ${TRIGGERS.added}: ${err.message}`);
        }
        this.eventFailing = true;
      }
    }
    const dates = (list) =>
      list
        .map((b) => b.created)
        .filter(Boolean)
        .sort();
    // The date from which a bookmark counts as new: the newest one seen, or
    // the oldest one Gladys refused, so that it is fired again.
    const refused = dates(latest.filter((b) => failed.has(b.id)));
    const newest = [known?.since ?? '', ...dates(latest)].sort().at(-1);
    const next = {
      userId,
      since: refused.length > 0 ? refused[0] : newest,
      ids: latest.map((b) => b.id).filter((id) => !failed.has(id)),
    };
    for (const id of next.ids) {
      this.own.delete(id);
    }
    if (JSON.stringify(next) !== JSON.stringify(this.seen)) {
      this.seen = next;
      await this.store.save(next);
    }
  }

  eventData(bookmark) {
    return {
      collection: collectionIds(this.gladys, bookmark.collectionId).device,
      collection_name: this.collectionName(bookmark.collectionId).slice(0, 1000),
      title: bookmark.title.slice(0, 1000),
      url: bookmark.url.slice(0, 1000),
      domain: bookmark.domain.slice(0, 1000),
      excerpt: bookmark.excerpt.slice(0, 1000),
      tags: bookmark.tags.join(', ').slice(0, 1000),
      bookmark_id: bookmark.id,
    };
  }

  // --- Devices and states ---------------------------------------------------

  #isCreated(externalId) {
    return (this.gladys.devices ?? []).some((device) => device.external_id === externalId);
  }

  #createdCollectionIds() {
    return this.followed()
      .followed.map((c) => c.id)
      .filter((id) => this.#isCreated(collectionIds(this.gladys, id).device));
  }

  buildDevices() {
    if (!this.user || !this.stats) {
      return [];
    }
    return [
      buildAccountDevice(this.gladys, this.user, this.language),
      ...this.followed().followed.map((c) => buildCollectionDevice(this.gladys, c, this.language)),
    ];
  }

  async publishDevices() {
    if (this.stopped) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(this.buildDevices());
    } catch (err) {
      if (this.devicesFailing) {
        logger.debug(`Cannot publish the devices: ${err.message}`);
      } else {
        logger.warn(`Cannot publish the devices: ${err.message}`);
      }
      this.devicesFailing = true;
      return;
    }
    this.devicesFailing = false;
  }

  /**
   * The states of the devices the user added (Gladys drops the others).
   * @param {string} [force] the external id of a device just added
   */
  async publishStates(force) {
    if (!this.user || !this.stats || this.stopped) {
      return;
    }
    const created = (id) => id === force || this.#isCreated(id);
    const states = [];
    if (created(accountIds(this.gladys, this.user.id).device)) {
      states.push(
        ...buildAccountStates(this.gladys, this.user.id, this.stats, this.latest[0], this.language),
      );
    }
    for (const collection of this.followed().followed) {
      if (created(collectionIds(this.gladys, collection.id).device)) {
        states.push(
          ...buildCollectionStates(
            this.gladys,
            collection.id,
            this.countOf(collection.id),
            this.collectionLatest.get(collection.id)?.latest,
            this.language,
          ),
        );
      }
    }
    if (states.length === 0) {
      return;
    }
    try {
      await this.gladys.publishChangedStates(states, { heartbeat: this.timings.heartbeat });
    } catch (err) {
      if (this.publishFailing) {
        logger.debug(`Cannot publish the states: ${err.message}`);
      } else {
        logger.warn(`Cannot publish the states: ${err.message}`);
      }
      this.publishFailing = true;
      return;
    }
    if (this.publishFailing) {
      logger.info('States published again');
    }
    this.publishFailing = false;
  }

  /** The user added a device: states sent before were dropped by Gladys. */
  async onDeviceCreated(device) {
    const parsed = parseDeviceId(this.gladys, device?.external_id);
    if (!parsed || !this.user) {
      return;
    }
    if (parsed.kind === 'account' && parsed.id !== this.user.id) {
      return;
    }
    if (
      parsed.kind === 'collection' &&
      this.client &&
      !this.rateLimited &&
      !this.collectionLatest.has(parsed.id)
    ) {
      await this.#readCollectionLatest(this.client, [parsed.id]);
    }
    this.gladys.forgetPublishedStates?.(device.external_id);
    await this.publishStates(device.external_id);
    this.refreshWidget();
  }

  /** onPoll (the devices are not polled: the container reads on its timer). */
  async poll(device) {
    if (parseDeviceId(this.gladys, device?.external_id)) {
      this.gladys.forgetPublishedStates?.(device.external_id);
      await this.publishStates(device.external_id);
    }
  }

  // --- Widget ---------------------------------------------------------------

  /** Nudge the open dashboards, with a trailing call inside the core's 10 s gap. */
  refreshWidget() {
    if (this.stopped) {
      return;
    }
    const wait = this.widgetRefreshAt + this.timings.widgetGap - this.now();
    if (wait <= 0) {
      this.widgetRefreshAt = this.now();
      this.gladys.requestWidgetRefresh(WIDGET_KEY);
      return;
    }
    if (!this.widgetTimer) {
      this.widgetTimer = setTimeout(() => {
        this.widgetTimer = null;
        this.refreshWidget();
      }, wait);
      this.widgetTimer.unref?.();
    }
  }

  /**
   * The newest bookmarks of the account (collectionId null), or of one
   * collection (read on demand, reused a minute). Null when Raindrop.io
   * cannot be read.
   */
  async bookmarksOf(collectionId, count) {
    if (!this.loaded || this.failure !== null) {
      return null;
    }
    if (collectionId === null) {
      return this.latest.slice(0, count);
    }
    const cached = this.widgetLists.get(collectionId);
    if (cached && cached.asked >= count && this.now() - cached.at < this.timings.widgetCache) {
      return cached.bookmarks.slice(0, count);
    }
    if (this.rateLimited) {
      return null;
    }
    const client = this.client;
    try {
      const { items } = await client.raindrops(collectionId, count);
      const bookmarks = items.map(summarizeRaindrop);
      if (client === this.client) {
        this.widgetLists.set(collectionId, { at: this.now(), asked: count, bookmarks });
      }
      return bookmarks;
    } catch (err) {
      logger.debug(`Bookmarks of collection ${collectionId} not read: ${err.message}`);
      if (err instanceof RaindropError && err.kind === 'rate_limited') {
        this.#block(err);
      }
      return null;
    }
  }

  // --- Connection status ----------------------------------------------------

  statusKey() {
    if (!this.config.token) {
      return 'token';
    }
    if (this.failure) {
      return (
        {
          unauthorized: 'unauthorized',
          rate_limited: 'rate_limited',
          invalid: 'invalid_answer',
          http: 'error',
          rejected: 'error',
          not_found: 'error',
        }[this.failure] ?? 'unreachable'
      );
    }
    return null;
  }

  statusMessage() {
    const key = this.statusKey();
    return key ? entry(STATUS_TEXT, key) : null;
  }

  async updateConnectionStatus() {
    if (this.stopped) {
      return;
    }
    // Nothing to say before the first answer or failure.
    if (this.client && !this.loaded && this.failure === null) {
      return;
    }
    const message = this.statusMessage();
    const connected = Boolean(this.client) && this.loaded && this.failure === null;
    const fingerprint = JSON.stringify({ connected, message });
    if (fingerprint === this.lastStatus) {
      return;
    }
    try {
      await this.gladys.setConnectionStatus(connected, message ?? undefined);
      // Recorded once Gladys took it: a failed call is sent again next time.
      this.lastStatus = fingerprint;
    } catch (err) {
      logger.warn(`Cannot set the connection status: ${err.message}`);
    }
  }

  // --- Actions --------------------------------------------------------------

  #requireClient() {
    if (!this.client) {
      throw new ActionFailure(commandMessage('token'));
    }
    if (this.rateLimited) {
      throw new ActionFailure(commandMessage('rate_limited'));
    }
    return this.client;
  }

  /** "Test the connection": a fresh read, then its outcome (red on failure). */
  async testReport() {
    this.#requireClient();
    await this.refresh();
    const message = this.statusMessage();
    if (message) {
      throw new ActionFailure(message);
    }
    const { missing } = this.followed();
    return Object.fromEntries(
      Object.entries(TEST_TEXT).map(([language, render]) => [
        language,
        (
          render(this.user.name, this.stats.total, this.collections.length) +
          (missing.length > 0 ? MISSING_TEXT[language](missing.join(', ')) : '')
        ).slice(0, 200),
      ]),
    );
  }

  /**
   * Save a link in a collection, with tags. A link already saved is left as
   * it is: Raindrop.io would keep a duplicate.
   * @param {object} request
   * @param {unknown} request.url
   * @param {unknown} [request.title]
   * @param {unknown} [request.collection] a collection name (scenes)
   * @param {number | null} [request.collectionId] a collection id (widget)
   * @param {unknown} [request.tags] comma-separated tag names
   * @returns {Promise<{ id: number, title: string, existed: boolean }>}
   */
  async save({ url, title, collection, collectionId: chosen, tags }) {
    const link = asLink(url);
    if (!link) {
      throw new ActionFailure(commandMessage('url'));
    }
    const client = this.#requireClient();
    try {
      // The collection first: a typo fails in red, even for a link already saved.
      const collectionId = Number.isInteger(chosen)
        ? chosen
        : await this.resolveCollection(collection);
      const saved = await this.#alreadySaved(client, link);
      if (saved) {
        logger.info('Link already saved, left as it is');
        return { id: saved.id, title: saved.title, existed: true };
      }
      const tagNames = parseTags(tags);
      const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 1000) : '';
      let item;
      try {
        item = await client.create({ link, title: cleanTitle, tags: tagNames, collectionId });
      } catch (err) {
        if (err instanceof RaindropError && err.kind === 'timeout') {
          // The request may have reached Raindrop.io.
          throw new ActionFailure(commandMessage('timeout_save'));
        }
        throw err;
      }
      const created = summarizeRaindrop(item);
      this.#remember(created.id);
      logger.info(
        `Link saved${collectionId === UNSORTED_ID ? '' : ' in a collection'}` +
          `${tagNames.length ? `, ${tagNames.length} tag(s)` : ''}`,
      );
      // The counters and the widget follow without waiting for the timer.
      this.refresh().catch(() => {});
      return { id: created.id, title: created.title, existed: false };
    } catch (err) {
      if (err instanceof RaindropError && err.kind === 'rate_limited') {
        this.#block(err);
      }
      throw actionFailure(err);
    }
  }

  /**
   * The bookmark already saved with this link, or null. The documentation
   * does not say whether `/import/url/exists` skips the trash: a bookmark in
   * the trash, or gone, does not count.
   */
  async #alreadySaved(client, link) {
    const ids = await client.existing(link);
    for (const id of ids.slice(0, 3)) {
      try {
        const item = await client.raindrop(id);
        const found = summarizeRaindrop(item);
        if (found.collectionId !== TRASH_ID && item?.removed !== true) {
          return { ...found, id: found.id || id };
        }
      } catch (err) {
        if (!(err instanceof RaindropError && err.kind === 'not_found')) {
          throw err;
        }
      }
    }
    return null;
  }

  /**
   * The newest bookmarks, of the account or of a collection, for a scene.
   * @returns {Promise<object[]>}
   */
  async readLatest({ collection, count }) {
    const client = this.#requireClient();
    try {
      const typed = typeof collection === 'string' ? collection.trim() : '';
      const collectionId = typed === '' ? 0 : await this.resolveCollection(typed);
      const { items } = await client.raindrops(collectionId, count);
      if (items.length === 0) {
        throw new ActionFailure(commandMessage('empty'));
      }
      return items.map(summarizeRaindrop);
    } catch (err) {
      if (err instanceof RaindropError && err.kind === 'rate_limited') {
        this.#block(err);
      }
      throw actionFailure(err);
    }
  }

  #remember(id) {
    this.own.add(id);
    if (this.own.size > MAX_OWN) {
      this.own.delete(this.own.values().next().value);
    }
  }
}
