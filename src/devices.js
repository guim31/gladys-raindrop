// -----------------------------------------------------------------------------
// Raindrop.io -> Gladys devices, all read only:
// - the account, `raindrop:<user id>`: bookmarks (all but the trash), unsorted
//   bookmarks, title of the latest bookmark;
// - one device per followed collection, `raindrop-collection:<collection id>`
//   (the system collection "Unsorted" is `-1`... written `unsorted`, since an
//   external id is safer without a minus sign): bookmarks, latest bookmark.
// Bookmarks are saved through the scene action and the widget form, never
// through a device feature.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as CAT,
  DEVICE_FEATURE_TYPES as TYPE,
} from '@gladysassistant/integration-sdk';
import { UNSORTED_ID } from './raindrop/model.js';
import { NAMES, NONE, UNSORTED, pick } from './texts.js';

export const ACCOUNT_TYPE = 'raindrop';
export const COLLECTION_TYPE = 'raindrop-collection';
const UNSORTED_KEY = 'unsorted';

const MAX_COUNT = 10_000_000;

export const accountIds = (gladys, userId) => gladys.externalIds(ACCOUNT_TYPE, String(userId));

const collectionKey = (collectionId) =>
  collectionId === UNSORTED_ID ? UNSORTED_KEY : String(collectionId);

export const collectionIds = (gladys, collectionId) =>
  gladys.externalIds(COLLECTION_TYPE, collectionKey(collectionId));

const readOnly = { read_only: true, has_feedback: false };

const counter = (name, externalId) => ({
  name,
  external_id: externalId,
  category: CAT.COUNTER_SENSOR,
  type: TYPE.SENSOR.INTEGER,
  ...readOnly,
  min: 0,
  max: MAX_COUNT,
  keep_history: true,
});

const textFeature = (name, externalId) => ({
  name,
  external_id: externalId,
  category: CAT.TEXT,
  type: TYPE.TEXT.TEXT,
  ...readOnly,
  min: 0,
  max: 0,
  keep_history: false,
});

const latestText = (latest, language) => (latest?.title || pick(NONE, language)).slice(0, 200);

/**
 * @param {object} gladys
 * @param {{ id: number, name: string }} user
 * @param {string} language
 */
export function buildAccountDevice(gladys, user, language) {
  const names = pick(NAMES, language);
  const ids = accountIds(gladys, user.id);
  return {
    name: 'Raindrop.io',
    external_id: ids.device,
    model: 'Raindrop.io',
    should_poll: false,
    features: [
      counter(names.bookmarks, ids.feature('bookmarks')),
      counter(names.unsorted, ids.feature('unsorted')),
      textFeature(names.latest, ids.feature('latest')),
    ],
    params: [{ name: 'RAINDROP_USER', value: String(user.name).slice(0, 100) }],
  };
}

export function buildAccountStates(gladys, userId, { total, unsorted }, latest, language) {
  const ids = accountIds(gladys, userId);
  return [
    { device_feature_external_id: ids.feature('bookmarks'), state: total },
    { device_feature_external_id: ids.feature('unsorted'), state: unsorted },
    { device_feature_external_id: ids.feature('latest'), text: latestText(latest, language) },
  ];
}

/** The title Gladys shows for a collection ("Unsorted" in the chosen language). */
export const collectionTitle = (collection, language) =>
  collection.id === UNSORTED_ID ? pick(UNSORTED, language) : collection.title;

/**
 * @param {object} gladys
 * @param {{ id: number, title: string }} collection
 * @param {string} language
 */
export function buildCollectionDevice(gladys, collection, language) {
  const names = pick(NAMES, language);
  const ids = collectionIds(gladys, collection.id);
  return {
    name: `Raindrop.io · ${collectionTitle(collection, language)}`.slice(0, 100),
    external_id: ids.device,
    model: 'Raindrop.io collection',
    should_poll: false,
    features: [
      counter(names.bookmarks, ids.feature('bookmarks')),
      textFeature(names.latest, ids.feature('latest')),
    ],
    params: [{ name: 'RAINDROP_COLLECTION_ID', value: String(collection.id) }],
  };
}

/**
 * @param {object} gladys
 * @param {number} collectionId
 * @param {number} count
 * @param {{ title: string } | null | undefined} latest undefined: not read yet
 */
export function buildCollectionStates(gladys, collectionId, count, latest, language) {
  const ids = collectionIds(gladys, collectionId);
  const states = [{ device_feature_external_id: ids.feature('bookmarks'), state: count }];
  if (latest !== undefined) {
    states.push({
      device_feature_external_id: ids.feature('latest'),
      text: latestText(latest, language),
    });
  }
  return states;
}

/**
 * What an external id of ours designates, or null:
 * `{ kind: 'account', id }` or `{ kind: 'collection', id }` (ids are numbers).
 */
export function parseDeviceId(gladys, externalId) {
  if (typeof externalId !== 'string') {
    return null;
  }
  for (const [kind, type] of [
    ['collection', COLLECTION_TYPE],
    ['account', ACCOUNT_TYPE],
  ]) {
    const prefix = gladys.externalId(`${type}:`);
    if (externalId.startsWith(prefix)) {
      const key = externalId.slice(prefix.length).split(':')[0];
      const id = key === UNSORTED_KEY ? UNSORTED_ID : Number(key);
      return key !== '' && Number.isInteger(id) ? { kind, id } : null;
    }
  }
  return null;
}
