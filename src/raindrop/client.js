// -----------------------------------------------------------------------------
// The REST API of Raindrop.io (`https://api.raindrop.io/rest/v1`), the few
// calls the integration needs, authenticated by the test token of a
// Raindrop.io app (`Authorization: Bearer <token>`).
//
// Facts from the official documentation (developer.raindrop.io) and, for the
// errors, from the real API (test/fixtures/raindrop/):
// - every answer is JSON with `result: true | false`; an error carries
//   `errorMessage` (401: `{ result: false, status: 401, errorMessage:
//   "Incorrect access_token", auth: false }`);
// - 120 requests per minute and per user; past that, 429 with
//   `X-RateLimit-Reset` (UTC epoch seconds);
// - `GET /raindrops/{collectionId}`: `0` is every bookmark but the trash, `-1`
//   the "Unsorted" collection; `sort=-created` (newest first), `perpage` 50 at
//   most;
// - `POST /import/url/exists` tells the ids of the links already saved
//   (`result: false, ids: []` when none is).
// -----------------------------------------------------------------------------

export const API_URL = 'https://api.raindrop.io/rest/v1';
export const DEFAULT_TIMEOUT = 15_000;
export const MAX_PER_PAGE = 50;

export class RaindropError extends Error {
  /**
   * @param {'unreachable' | 'unauthorized' | 'rate_limited' | 'timeout' | 'http' | 'invalid' | 'rejected' | 'not_found'} kind
   * @param {string} message never carries the token
   * @param {{ status?: number, retryAt?: number }} [extra]
   */
  constructor(kind, message, { status, retryAt } = {}) {
    super(message);
    this.name = 'RaindropError';
    this.kind = kind;
    this.status = status;
    /** 429: when Raindrop.io accepts requests again (ms since the epoch) */
    this.retryAt = retryAt;
  }
}

export class RaindropClient {
  /**
   * @param {object} options
   * @param {string} options.token
   * @param {typeof fetch} [options.fetch]
   * @param {number} [options.timeout]
   * @param {() => number} [options.now]
   * @param {string} [options.url] API base (tests)
   */
  constructor({ token, fetch: fetchImpl, timeout, now = Date.now, url = API_URL }) {
    this.token = token;
    this.fetch = fetchImpl ?? globalThis.fetch;
    this.timeout = timeout ?? DEFAULT_TIMEOUT;
    this.now = now;
    this.url = url;
  }

  async #send(method, path, body) {
    const headers = { Accept: 'application/json', Authorization: `Bearer ${this.token}` };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const where = path.split('?')[0];
    let response;
    let raw;
    try {
      response = await this.fetch(`${this.url}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeout),
      });
      raw = await response.text();
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new RaindropError('timeout', `No answer from Raindrop.io within ${this.timeout} ms`);
      }
      const cause = err?.cause?.code ?? err?.cause?.message ?? err?.message ?? 'error';
      throw new RaindropError('unreachable', `Raindrop.io unreachable (${cause})`);
    }
    let data;
    try {
      data = raw === '' ? null : JSON.parse(raw);
    } catch {
      // undefined: not JSON
    }
    if (!response.ok) {
      throw this.#fail(where, response, data);
    }
    if (data === undefined) {
      // A captive portal or a proxy page answering 200 in HTML.
      throw new RaindropError('invalid', `${where}: the answer is not JSON`);
    }
    return data;
  }

  #fail(where, response, data) {
    const status = response.status;
    const said = typeof data?.errorMessage === 'string' ? data.errorMessage : '';
    const detail = (said || `HTTP ${status}`).replace(/\s+/g, ' ').slice(0, 120);
    if (status === 401) {
      return new RaindropError('unauthorized', `${where}: ${detail}`, { status });
    }
    if (status === 429) {
      const reset = Number(response.headers.get('x-ratelimit-reset'));
      const retryAt = Number.isFinite(reset) && reset > 0 ? reset * 1000 : this.now() + 60_000;
      return new RaindropError('rate_limited', `${where}: too many requests`, {
        status,
        retryAt,
      });
    }
    if (status === 404) {
      return new RaindropError('not_found', `${where}: ${detail}`, { status });
    }
    // 403: refused for this account (a collection shared read only...), not the token.
    if (status === 400 || status === 403) {
      return new RaindropError('rejected', `${where}: ${detail}`, { status });
    }
    return new RaindropError('http', `${where}: ${detail}`, { status });
  }

  static #expect(ok, what) {
    if (!ok) {
      throw new RaindropError('invalid', `Raindrop.io did not answer ${what}`);
    }
  }

  /** `{ _id, fullName, ... }`: the owner of the token. */
  async user() {
    const data = await this.#send('GET', '/user');
    RaindropClient.#expect(data?.result === true && Number.isFinite(data.user?._id), 'the user');
    return data.user;
  }

  /** `{ total, unsorted }`, from `GET /user/stats` (`_id` 0 and -1). */
  async stats() {
    const data = await this.#send('GET', '/user/stats');
    RaindropClient.#expect(data?.result === true && Array.isArray(data.items), 'its statistics');
    const count = (id) => {
      const value = data.items.find((item) => item?._id === id)?.count;
      return Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
    };
    return { total: count(0), unsorted: count(-1) };
  }

  /** Every collection the user can see: the root ones, then the nested ones. */
  async collections() {
    const [root, nested] = await Promise.all([
      this.#send('GET', '/collections'),
      this.#send('GET', '/collections/childrens'),
    ]);
    RaindropClient.#expect(
      root?.result === true &&
        Array.isArray(root.items) &&
        nested?.result === true &&
        Array.isArray(nested.items),
      'its collections',
    );
    return [...root.items, ...nested.items];
  }

  /**
   * The newest bookmarks of a collection (0: all but the trash, -1: Unsorted).
   * @returns {Promise<{ items: object[], count: number }>}
   */
  async raindrops(collectionId, perPage = MAX_PER_PAGE) {
    const params = new URLSearchParams({
      sort: '-created',
      perpage: String(Math.min(Math.max(1, perPage), MAX_PER_PAGE)),
      page: '0',
    });
    const data = await this.#send(
      'GET',
      `/raindrops/${encodeURIComponent(collectionId)}?${params}`,
    );
    RaindropClient.#expect(data?.result === true && Array.isArray(data.items), 'its bookmarks');
    return { items: data.items, count: Number.isFinite(data.count) ? data.count : 0 };
  }

  /** The ids of the bookmarks already saved with this link ([] when none). */
  async existing(link) {
    const data = await this.#send('POST', '/import/url/exists', { urls: [link] });
    return Array.isArray(data?.ids) ? data.ids.filter(Number.isFinite) : [];
  }

  async raindrop(id) {
    const data = await this.#send('GET', `/raindrop/${encodeURIComponent(id)}`);
    RaindropClient.#expect(data?.result === true && data.item, 'the bookmark');
    return data.item;
  }

  /**
   * Save a link. Raindrop.io fills the title, the excerpt and the cover in the
   * background (`pleaseParse`) when they are not given.
   * @param {{ link: string, title?: string, tags?: string[], collectionId?: number }} raindrop
   */
  async create({ link, title, tags, collectionId }) {
    const body = { link, pleaseParse: {} };
    if (title) {
      body.title = title;
    }
    if (tags && tags.length > 0) {
      body.tags = tags;
    }
    if (Number.isInteger(collectionId)) {
      body.collection = { $id: collectionId };
    }
    const data = await this.#send('POST', '/raindrop', body);
    RaindropClient.#expect(
      data?.result === true && Number.isFinite(data.item?._id),
      'the saved bookmark',
    );
    return data.item;
  }
}
