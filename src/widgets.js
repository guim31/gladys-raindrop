// -----------------------------------------------------------------------------
// The "Raindrop.io" dashboard widget: the counters, the newest bookmarks — of
// the account or of the collection chosen in the widget — and a "Save" button
// opening a form (a link and its tags, Gladys 5.2.0 or later). The counters
// and the button can be hidden in the settings of the widget.
// -----------------------------------------------------------------------------

import { WIDGET_KEY } from './hub.js';
import { parseDeviceId } from './devices.js';
import { ActionFailure, SAVED_TEXT, commandMessage, entry, pick } from './texts.js';

export const MAX_ITEMS = 6;
export const SAVE_ACTION = 'save';

export const TEXT = {
  bookmarks: { en: 'Bookmarks', fr: 'Favoris', de: 'Lesezeichen', es: 'Marcadores' },
  unsorted: { en: 'Unsorted', fr: 'Non triés', de: 'Unsortiert', es: 'Sin ordenar' },
  save: {
    en: 'Save a link',
    fr: 'Enregistrer un lien',
    de: 'Link speichern',
    es: 'Guardar enlace',
  },
  url: { en: 'Link', fr: 'Lien', de: 'Link', es: 'Enlace' },
  tags: { en: 'Tags', fr: 'Tags', de: 'Tags', es: 'Etiquetas' },
  open: { en: 'Open the link', fr: 'Ouvrir le lien', de: 'Link öffnen', es: 'Abrir el enlace' },
  empty: {
    en: 'No bookmark to show yet.',
    fr: 'Aucun favori à afficher pour le moment.',
    de: 'Noch kein Lesezeichen anzuzeigen.',
    es: 'Todavía no hay ningún marcador que mostrar.',
  },
  unavailable: {
    en: 'Raindrop.io does not answer right now.',
    fr: 'Raindrop.io ne répond pas pour le moment.',
    de: 'Raindrop.io antwortet gerade nicht.',
    es: 'Raindrop.io no responde en este momento.',
  },
  waiting: {
    en: 'Waiting for Raindrop.io: check the configuration of the integration.',
    fr: "En attente de Raindrop.io : vérifiez la configuration de l'intégration.",
    de: 'Warte auf Raindrop.io: Prüfe die Konfiguration der Integration.',
    es: 'Esperando a Raindrop.io: compruebe la configuración de la integración.',
  },
};

const cut = (text, max) => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`);

function shortDate(iso, language) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleDateString(
    { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' }[language] ?? 'en-GB',
    { day: 'numeric', month: 'short' },
  );
}

/** One row of the list. */
export function bookmarkItem(bookmark, language) {
  const date = shortDate(bookmark.created, language);
  const where = bookmark.domain || '…';
  const item = {
    title: cut(bookmark.title || where, 60),
    subtitle: cut(date ? `${where} · ${date}` : where, 60),
  };
  if (bookmark.excerpt) {
    item.description = cut(bookmark.excerpt, 2000);
  }
  // The links of a card must be https.
  if (/^https:\/\//i.test(bookmark.url)) {
    item.links = [{ url: bookmark.url.slice(0, 2000), label: pick(TEXT.open, language) }];
  }
  return item;
}

/** The collection a widget shows: null for the whole account. */
function chosenCollection(hub, settings) {
  const parsed = parseDeviceId(hub.gladys, settings?.collection);
  return parsed?.kind === 'collection' ? parsed.id : null;
}

/** The name the user gave the device in Gladys, else the collection name. */
function deviceName(hub, externalId, collectionId) {
  const device = (hub.gladys.devices ?? []).find((d) => d.external_id === externalId);
  return device?.name || hub.collectionName(collectionId);
}

// The core wants the labels of form fields as multi-language objects.
function saveButton(language) {
  return {
    type: 'button',
    label: pick(TEXT.save, language),
    icon: 'plus',
    style: 'secondary',
    action: {
      key: SAVE_ACTION,
      fields: [
        { key: 'url', type: 'string', required: true, label: TEXT.url },
        { key: 'tags', type: 'string', required: false, label: TEXT.tags },
      ],
    },
  };
}

export async function buildContent(hub, { language = 'en', settings = {} } = {}) {
  if (!hub.loaded) {
    return {
      ttl_seconds: 60,
      components: [{ type: 'text', variant: 'body', text: pick(TEXT.waiting, language) }],
    };
  }
  const collectionId = chosenCollection(hub, settings);
  const components = [];
  if (collectionId !== null) {
    components.push({
      type: 'text',
      variant: 'heading',
      text: cut(deviceName(hub, settings.collection, collectionId), 40),
    });
  }
  if (settings?.show_counters !== false) {
    if (collectionId === null) {
      components.push(
        {
          type: 'value',
          label: pick(TEXT.bookmarks, language),
          value: hub.stats.total,
          icon: 'bookmark',
        },
        {
          type: 'value',
          label: pick(TEXT.unsorted, language),
          value: hub.stats.unsorted,
          icon: 'inbox',
        },
      );
    } else {
      components.push({
        type: 'value',
        label: pick(TEXT.bookmarks, language),
        value: hub.countOf(collectionId),
        icon: 'bookmark',
      });
    }
  }
  const bookmarks = await hub.bookmarksOf(collectionId, MAX_ITEMS);
  if (bookmarks === null) {
    components.push({ type: 'text', variant: 'caption', text: pick(TEXT.unavailable, language) });
  } else if (bookmarks.length === 0) {
    components.push({ type: 'text', variant: 'caption', text: pick(TEXT.empty, language) });
  } else {
    components.push({
      type: 'card-list',
      display: 'list',
      items: bookmarks.map((b) => bookmarkItem(b, language)),
    });
  }
  if (settings?.show_save !== false) {
    components.push(saveButton(language));
  }
  // The hub nudges the widget after every read and every save.
  return { ttl_seconds: 900, components };
}

async function action(hub, { actionKey, values, settings }) {
  if (actionKey !== SAVE_ACTION) {
    throw new Error(`Unknown action ${actionKey}`);
  }
  if (!values || typeof values.url !== 'string') {
    // A Gladys older than 5.2.0 relays the tap without the form.
    throw new ActionFailure(commandMessage('form'));
  }
  const collectionId = chosenCollection(hub, settings);
  const saved = await hub.save({
    url: values.url,
    tags: values.tags,
    // Saved in the collection the widget shows, else in "Unsorted".
    collectionId,
  });
  return { message: entry(SAVED_TEXT, saved.existed ? 'existed' : 'saved') };
}

export const WIDGETS = {
  [WIDGET_KEY]: {
    get: (hub, request) => buildContent(hub, request),
    action,
  },
};
