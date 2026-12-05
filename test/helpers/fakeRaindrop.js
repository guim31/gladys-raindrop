// -----------------------------------------------------------------------------
// A fake Raindrop.io behind a `fetch` function, faithful to the official
// documentation (developer.raindrop.io): it starts from the bodies of the
// documentation (test/fixtures/raindrop/, anonymized), keeps the bookmarks and
// collections in memory, and answers like the real API:
// - 401 `{ result: false, errorMessage: "Incorrect access_token" }` for a bad
//   token (recorded on the real API), "Unauthorized" without one;
// - 120 requests a minute per user, then 429 with `X-RateLimit-Limit`,
//   `RateLimit-Remaining` and `X-RateLimit-Reset` (epoch seconds), as
//   documented (the body of the 429 is not documented: a JSON error here);
// - `GET /raindrops/{id}`: `0` every bookmark but the trash, `-1` Unsorted,
//   `sort=-created`, `perpage` capped at 50.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';

export const API = 'https://api.raindrop.io/rest/v1';
export const TOKEN = 'a1b2c3d4-0000-4000-8000-000000000001';
// 2026-12-05, 08:00 UTC: just after the newest bookmark of the fixtures.
export const NOW = Date.parse('2026-12-05T08:00:00.000Z');
export const USER_ID = 1000001;

export const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/raindrop/${name}.json`, import.meta.url), 'utf8'));

export const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

let counter = 0;

export function createRaindrop({ clock = { now: NOW } } = {}) {
  const collectionsBody = fixture('collections');
  const childrensBody = fixture('childrens');
  const state = {
    user: fixture('user').user,
    raindrops: [...fixture('raindrops').items, ...fixture('trash').items].map((r) =>
      structuredClone(r),
    ),
    root: structuredClone(collectionsBody.items),
    nested: structuredClone(childrensBody.items),
    down: false,
    html: false,
    broken: false,
    requests: [],
    /** epoch ms of the requests of the current minute */
    window: [],
    limit: 120,
    clock,
    created: Date.parse('2026-12-04T18:20:11.000Z'),
  };

  const answer = (status, body, headers = {}) =>
    new Response(body === null ? null : typeof body === 'string' ? body : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
    });

  const inCollection = (id) => (r) =>
    id === 0 ? r.collection.$id !== -99 : r.collection.$id === id;

  const countOf = (id) => state.raindrops.filter(inCollection(id)).length;

  const withCounts = (collection) => ({ ...collection, count: countOf(collection._id) });

  function newest(list) {
    return [...list].sort((a, b) =>
      a.created === b.created ? b._id - a._id : a.created < b.created ? 1 : -1,
    );
  }

  /** Add a bookmark as a user would (browser extension, mobile app...). */
  function addRaindrop({
    title = 'A new page',
    link = 'https://example.org/new',
    collection = -1,
    tags = [],
    excerpt = '',
    created,
  } = {}) {
    // Real time goes on: never older than the clock nor the previous one.
    state.created = Math.max(state.created + 60_000, state.clock.now);
    const at = created ?? new Date(state.created).toISOString();
    const raindrop = {
      _id: 910000000 + (counter += 1),
      link,
      title,
      excerpt,
      note: '',
      type: 'link',
      user: { $id: USER_ID },
      cover: '',
      media: [],
      tags,
      important: false,
      removed: false,
      created: at,
      lastUpdate: at,
      domain: new URL(link).hostname,
      collection: { $id: collection },
      collectionId: collection,
      highlights: [],
    };
    state.raindrops.push(raindrop);
    return raindrop;
  }

  function remove(id) {
    state.raindrops = state.raindrops.filter((r) => r._id !== id);
  }

  async function fetch(url, init = {}) {
    const { pathname, searchParams } = new URL(url);
    const path = pathname.replace(/^\/rest\/v1/, '');
    const method = init.method ?? 'GET';
    state.requests.push(`${method} ${path}${searchParams.size ? `?${searchParams}` : ''}`);
    if (state.down) {
      throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } });
    }
    if (state.html) {
      return new Response('<html>Captive portal</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    }
    const auth = init.headers?.Authorization;
    if (!auth) {
      return answer(401, fixture('unauthorized-no-token'));
    }
    if (auth !== `Bearer ${TOKEN}`) {
      return answer(401, fixture('unauthorized'));
    }
    const now = state.clock.now;
    state.window = state.window.filter((at) => now - at < 60_000);
    const reset = Math.ceil(((state.window[0] ?? now) + 60_000) / 1000);
    if (state.window.length >= state.limit) {
      return answer(
        429,
        { result: false, errorMessage: 'Too Many Requests' },
        {
          'X-RateLimit-Limit': String(state.limit),
          'RateLimit-Remaining': '0',
          'X-RateLimit-Reset': String(reset),
        },
      );
    }
    state.window.push(now);
    if (state.broken) {
      return answer(500, { result: false, errorMessage: 'Internal error' });
    }
    const body = init.body ? JSON.parse(init.body) : undefined;

    if (method === 'GET' && path === '/user') {
      return answer(200, { result: true, user: state.user });
    }
    if (method === 'GET' && path === '/user/stats') {
      const stats = fixture('stats');
      stats.items = [
        { _id: 0, count: countOf(0) },
        { _id: -1, count: countOf(-1) },
        { _id: -99, count: countOf(-99) },
      ];
      return answer(200, stats);
    }
    if (method === 'GET' && path === '/collections') {
      return answer(200, { result: true, items: state.root.map(withCounts) });
    }
    if (method === 'GET' && path === '/collections/childrens') {
      return answer(200, { result: true, items: state.nested.map(withCounts) });
    }
    let match = path.match(/^\/raindrops\/(-?\d+)$/);
    if (method === 'GET' && match) {
      const id = Number(match[1]);
      const known = id <= 0 || [...state.root, ...state.nested].some((c) => c._id === id);
      if (!known) {
        return answer(404, fixture('not-found'));
      }
      const perPage = Math.min(Number(searchParams.get('perpage') ?? 25), 50);
      const page = Number(searchParams.get('page') ?? 0);
      const list = newest(state.raindrops.filter(inCollection(id)));
      return answer(200, {
        result: true,
        items: list.slice(page * perPage, (page + 1) * perPage),
        count: list.length,
        collectionId: id,
      });
    }
    match = path.match(/^\/raindrop\/(\d+)$/);
    if (method === 'GET' && match) {
      const found = state.raindrops.find((r) => r._id === Number(match[1]));
      return found ? answer(200, { result: true, item: found }) : answer(404, fixture('not-found'));
    }
    if (method === 'POST' && path === '/import/url/exists') {
      const ids = state.raindrops
        .filter((r) => r.collection.$id !== -99 && body.urls.includes(r.link))
        .map((r) => r._id);
      return answer(200, { result: ids.length > 0, ids });
    }
    if (method === 'POST' && path === '/raindrop') {
      if (typeof body?.link !== 'string' || body.link === '') {
        return answer(400, { result: false, error: 'link', errorMessage: 'link is required' });
      }
      const collection = body.collection?.$id ?? -1;
      const raindrop = addRaindrop({
        link: body.link,
        // pleaseParse: Raindrop.io fills the title later; the domain meanwhile.
        title: body.title ?? new URL(body.link).hostname,
        collection,
        tags: body.tags ?? [],
      });
      return answer(200, { result: true, item: raindrop });
    }
    return answer(404, fixture('not-found'));
  }

  return {
    state,
    fetch,
    addRaindrop,
    remove,
    goDown: () => {
      state.down = true;
    },
    goUp: () => {
      state.down = false;
    },
  };
}
