// -----------------------------------------------------------------------------
// Raindrop.io answers -> plain values: bookmark summaries, collections, tags
// and links typed by the user. No I/O here.
// -----------------------------------------------------------------------------

export const UNSORTED_ID = -1;
export const TRASH_ID = -99;

const clean = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

/** `https://www.example.org/a` -> `example.org`; '' when not a URL. */
export function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * The few fields Gladys shows of a bookmark ("raindrop").
 * @param {object} raindrop
 */
export function summarizeRaindrop(raindrop) {
  const url = typeof raindrop?.link === 'string' ? raindrop.link : '';
  const domain = clean(raindrop?.domain) || domainOf(url);
  const collectionId = Number(raindrop?.collection?.$id ?? raindrop?.collectionId);
  return {
    id: Number.isFinite(raindrop?._id) ? raindrop._id : 0,
    title: clean(raindrop?.title) || domain || url,
    url,
    domain,
    excerpt: clean(raindrop?.excerpt),
    type: clean(raindrop?.type) || 'link',
    tags: Array.isArray(raindrop?.tags) ? raindrop.tags.map(clean).filter(Boolean) : [],
    collectionId: Number.isFinite(collectionId) ? collectionId : UNSORTED_ID,
    created: typeof raindrop?.created === 'string' ? raindrop.created : '',
  };
}

/** `{ id, title, count }` of a collection of `GET /collections`. */
export function summarizeCollection(collection) {
  return {
    id: Number(collection?._id),
    title: clean(collection?.title) || String(collection?._id ?? ''),
    count: Number.isFinite(collection?.count) && collection.count > 0 ? collection.count : 0,
  };
}

export const MAX_TAGS = 20;

/** `"recettes, #dîner; recettes"` -> `['recettes', 'dîner']` */
export function parseTags(raw) {
  if (typeof raw !== 'string') {
    return [];
  }
  const seen = new Set();
  const tags = [];
  for (const part of raw.split(/[,;\n]/)) {
    const tag = clean(part).replace(/^#+/, '').slice(0, 100).trim();
    const key = tag.toLocaleLowerCase();
    if (tag !== '' && !seen.has(key)) {
      seen.add(key);
      tags.push(tag);
    }
  }
  return tags.slice(0, MAX_TAGS);
}

/** Names typed for the collection "Unsorted", in the languages of Gladys. */
const UNSORTED_NAMES = ['unsorted', 'non triés', 'non tries', 'unsortiert', 'sin ordenar', '-1'];

export const fold = (value) =>
  clean(value).normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

const UNSORTED_FOLDED = new Set(UNSORTED_NAMES.map(fold));

/** True when a typed name means the collection "Unsorted". */
export const isUnsortedName = (name) => UNSORTED_FOLDED.has(fold(name));

/**
 * The collections a name designates: same title (case and accents ignored),
 * or the collection id typed as a number. "Unsorted" is handled by the caller.
 * @param {{ id: number, title: string }[]} collections
 */
export function findCollections(collections, name) {
  const wanted = fold(name);
  if (wanted === '') {
    return [];
  }
  return collections.filter((c) => fold(c.title) === wanted || String(c.id) === wanted);
}

/** `"Recettes, À lire"` -> `['Recettes', 'À lire']` */
export function parseNames(raw) {
  if (typeof raw !== 'string') {
    return [];
  }
  const seen = new Set();
  return raw
    .split(/[,;\n]/)
    .map(clean)
    .filter((name) => {
      const key = fold(name);
      if (key === '' || seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
}

/**
 * A link typed in a form or a scene: `https://...`, `http://...`, or
 * `www.example.org/...` (https assumed). Null when it is not one.
 */
export function asLink(raw) {
  const text = clean(raw);
  if (text === '' || /\s/.test(text)) {
    return null;
  }
  const candidate = /^www\./i.test(text) ? `https://${text}` : text;
  try {
    const url = new URL(candidate);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname ? candidate : null;
  } catch {
    return null;
  }
}
