// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
// -----------------------------------------------------------------------------

import { parseNames } from './raindrop/model.js';

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

// Raindrop.io allows 120 requests a minute; a read takes five, plus one per
// added collection device whose count changed: 15 minutes at least keeps the
// integration far below, next to the user's other Raindrop.io apps.
export const REFRESH_MINUTES = ['15', '30', '60'];

export const DEFAULT_CONFIG = {
  api_token: '',
  collections: '',
  refresh_minutes: '15',
  language: 'fr',
};

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const refresh = String(source.refresh_minutes ?? '');
  return {
    // A token pasted with its scheme ("Bearer 1a2b...") works as well.
    token: text(source.api_token).replace(/^bearer\s+/i, ''),
    collections: parseNames(source.collections),
    refreshMinutes: Number(
      REFRESH_MINUTES.includes(refresh) ? refresh : DEFAULT_CONFIG.refresh_minutes,
    ),
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}
