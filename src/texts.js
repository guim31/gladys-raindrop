// -----------------------------------------------------------------------------
// Every text the container produces, in the four languages of the Gladys
// interface, with the words of the neighbour integrations (linkding,
// Karakeep): fr "favori", de "Lesezeichen", es "marcador". German says "du",
// Spanish "usted" (test/i18n.test.js).
// -----------------------------------------------------------------------------

/**
 * An action failure, shown in red by Gladys: the message is the
 * multi-language object itself, so Gladys picks the language of the user.
 */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

// Feature names (frozen by Gladys at creation).
export const NAMES = {
  en: { bookmarks: 'Bookmarks', unsorted: 'Unsorted bookmarks', latest: 'Latest bookmark' },
  fr: { bookmarks: 'Favoris', unsorted: 'Favoris non triés', latest: 'Dernier favori' },
  de: {
    bookmarks: 'Lesezeichen',
    unsorted: 'Unsortierte Lesezeichen',
    latest: 'Neuestes Lesezeichen',
  },
  es: { bookmarks: 'Marcadores', unsorted: 'Marcadores sin ordenar', latest: 'Último marcador' },
};

/** The name of the system collection "Unsorted" (Raindrop.io's own words). */
export const UNSORTED = { en: 'Unsorted', fr: 'Non triés', de: 'Unsortiert', es: 'Sin ordenar' };

/** The "Latest bookmark" text of an empty collection. */
export const NONE = { en: 'None', fr: 'Aucun', de: 'Keines', es: 'Ninguno' };

export const STATUS_TEXT = {
  en: {
    token: 'Enter the test token of a Raindrop.io app in the configuration.',
    unauthorized:
      'Raindrop.io refused the token: copy the test token of your app again (Settings → Integrations).',
    unreachable: 'Raindrop.io does not answer: check the Internet access of Gladys.',
    rate_limited: 'Raindrop.io limits the requests (120 a minute): the integration waits a moment.',
    error: 'Raindrop.io answered with an error: see the logs of the integration.',
    invalid_answer: 'Raindrop.io gave an unexpected answer: see the logs of the integration.',
  },
  fr: {
    token: "Saisissez le jeton de test d'une application Raindrop.io dans la configuration.",
    unauthorized:
      'Raindrop.io a refusé le jeton : recopiez le jeton de test de votre application (Settings → Integrations).',
    unreachable: "Raindrop.io ne répond pas : vérifiez l'accès à Internet de Gladys.",
    rate_limited:
      "Raindrop.io limite les requêtes (120 par minute) : l'intégration patiente un moment.",
    error: "Raindrop.io a répondu par une erreur : consultez les journaux de l'intégration.",
    invalid_answer:
      "Raindrop.io a fait une réponse inattendue : consultez les journaux de l'intégration.",
  },
  de: {
    token: 'Gib in der Konfiguration das Test-Token einer Raindrop.io-App ein.',
    unauthorized:
      'Raindrop.io hat das Token abgelehnt: Kopiere das Test-Token deiner App erneut (Settings → Integrations).',
    unreachable: 'Raindrop.io antwortet nicht: Prüfe den Internetzugang von Gladys.',
    rate_limited:
      'Raindrop.io begrenzt die Anfragen (120 pro Minute): Die Integration wartet einen Moment.',
    error: 'Raindrop.io hat mit einem Fehler geantwortet: Sieh dir die Logs der Integration an.',
    invalid_answer: 'Raindrop.io hat unerwartet geantwortet: Sieh dir die Logs der Integration an.',
  },
  es: {
    token: 'Introduzca el token de prueba de una aplicación de Raindrop.io en la configuración.',
    unauthorized:
      'Raindrop.io rechazó el token: copie de nuevo el token de prueba de su aplicación (Settings → Integrations).',
    unreachable: 'Raindrop.io no responde: compruebe el acceso a Internet de Gladys.',
    rate_limited:
      'Raindrop.io limita las solicitudes (120 por minuto): la integración espera un momento.',
    error: 'Raindrop.io respondió con un error: consulte los registros de la integración.',
    invalid_answer:
      'Raindrop.io dio una respuesta inesperada: consulte los registros de la integración.',
  },
};

/** "Test the connection" once Raindrop.io answered. */
export const TEST_TEXT = {
  en: (user, total, collections) =>
    `Connected to Raindrop.io as ${user}: ${total} bookmark(s), ${collections} collection(s).`,
  fr: (user, total, collections) =>
    `Connecté à Raindrop.io en tant que ${user} : ${total} favori(s), ${collections} collection(s).`,
  de: (user, total, collections) =>
    `Mit Raindrop.io verbunden als ${user}: ${total} Lesezeichen, ${collections} Sammlung(en).`,
  es: (user, total, collections) =>
    `Conectado a Raindrop.io como ${user}: ${total} marcador(es), ${collections} colección(es).`,
};

/** Appended to the test report: followed collections that do not exist. */
export const MISSING_TEXT = {
  en: (names) => ` Collections not found: ${names}.`,
  fr: (names) => ` Collections introuvables : ${names}.`,
  de: (names) => ` Sammlungen nicht gefunden: ${names}.`,
  es: (names) => ` Colecciones no encontradas: ${names}.`,
};

export const INIT_FAILED = {
  en: 'The integration could not start: see its logs.',
  fr: "L'intégration n'a pas pu démarrer : consultez ses journaux.",
  de: 'Die Integration konnte nicht starten: Sieh dir ihre Logs an.',
  es: 'La integración no pudo iniciarse: consulte sus registros.',
};

// Errors of the actions, the scene actions and the widget form. `{name}` is a
// collection name, `{detail}` the reason Raindrop.io gave.
export const COMMAND_ERRORS = {
  en: {
    token: 'Enter the test token of a Raindrop.io app in the configuration first.',
    url: 'Enter a link starting with http:// or https://.',
    collection: 'No collection "{name}" in Raindrop.io.',
    unreachable: 'Raindrop.io does not answer: nothing was done.',
    unauthorized: 'Raindrop.io refused the token: nothing was done.',
    rate_limited: 'Raindrop.io limits the requests (120 a minute): try again in a minute.',
    timeout: 'Raindrop.io answered too late: try again in a moment.',
    timeout_save: 'Raindrop.io answered too late: the bookmark may have been saved anyway.',
    empty: 'No bookmark to read in Raindrop.io.',
    rejected: 'Raindrop.io refused the request: {detail}',
    http: 'Raindrop.io answered with an error: {detail}',
    form: 'Update Gladys to 5.2 or later to use this form.',
  },
  fr: {
    token:
      "Saisissez d'abord le jeton de test d'une application Raindrop.io dans la configuration.",
    url: 'Saisissez un lien commençant par http:// ou https://.',
    collection: 'Aucune collection « {name} » dans Raindrop.io.',
    unreachable: "Raindrop.io ne répond pas : rien n'a été fait.",
    unauthorized: "Raindrop.io a refusé le jeton : rien n'a été fait.",
    rate_limited: 'Raindrop.io limite les requêtes (120 par minute) : réessayez dans une minute.',
    timeout: 'Raindrop.io a répondu trop tard : réessayez dans un moment.',
    timeout_save:
      'Raindrop.io a répondu trop tard : le favori a peut-être été enregistré quand même.',
    empty: 'Aucun favori à lire dans Raindrop.io.',
    rejected: 'Raindrop.io a refusé la demande : {detail}',
    http: 'Raindrop.io a répondu par une erreur : {detail}',
    form: 'Mettez Gladys à jour (5.2 ou plus) pour utiliser ce formulaire.',
  },
  de: {
    token: 'Gib zuerst in der Konfiguration das Test-Token einer Raindrop.io-App ein.',
    url: 'Gib einen Link ein, der mit http:// oder https:// beginnt.',
    collection: 'Keine Sammlung „{name}“ in Raindrop.io.',
    unreachable: 'Raindrop.io antwortet nicht: Es wurde nichts gemacht.',
    unauthorized: 'Raindrop.io hat das Token abgelehnt: Es wurde nichts gemacht.',
    rate_limited:
      'Raindrop.io begrenzt die Anfragen (120 pro Minute): Versuch es in einer Minute noch einmal.',
    timeout: 'Raindrop.io hat zu spät geantwortet: Versuch es gleich noch einmal.',
    timeout_save:
      'Raindrop.io hat zu spät geantwortet: Das Lesezeichen wurde vielleicht trotzdem gespeichert.',
    empty: 'Kein Lesezeichen zum Lesen in Raindrop.io.',
    rejected: 'Raindrop.io hat die Anfrage abgelehnt: {detail}',
    http: 'Raindrop.io hat mit einem Fehler geantwortet: {detail}',
    form: 'Aktualisiere Gladys auf 5.2 oder neuer, um dieses Formular zu nutzen.',
  },
  es: {
    token:
      'Introduzca primero el token de prueba de una aplicación de Raindrop.io en la configuración.',
    url: 'Introduzca un enlace que empiece por http:// o https://.',
    collection: 'No hay ninguna colección «{name}» en Raindrop.io.',
    unreachable: 'Raindrop.io no responde: no se ha hecho nada.',
    unauthorized: 'Raindrop.io rechazó el token: no se ha hecho nada.',
    rate_limited:
      'Raindrop.io limita las solicitudes (120 por minuto): vuelva a intentarlo en un minuto.',
    timeout: 'Raindrop.io respondió demasiado tarde: vuelva a intentarlo en un momento.',
    timeout_save:
      'Raindrop.io respondió demasiado tarde: puede que el marcador se haya guardado de todos modos.',
    empty: 'Ningún marcador que leer en Raindrop.io.',
    rejected: 'Raindrop.io rechazó la solicitud: {detail}',
    http: 'Raindrop.io respondió con un error: {detail}',
    form: 'Actualice Gladys a la versión 5.2 o posterior para usar este formulario.',
  },
};

/** The toast of the widget form. */
export const SAVED_TEXT = {
  en: { saved: 'Link saved in Raindrop.io.', existed: 'Link already in Raindrop.io.' },
  fr: {
    saved: 'Lien enregistré dans Raindrop.io.',
    existed: 'Lien déjà présent dans Raindrop.io.',
  },
  de: { saved: 'Link in Raindrop.io gespeichert.', existed: 'Link ist schon in Raindrop.io.' },
  es: {
    saved: 'Enlace guardado en Raindrop.io.',
    existed: 'El enlace ya está en Raindrop.io.',
  },
};

/** A coded message in every language, details filled in. */
export function commandMessage(code, values = {}) {
  return Object.fromEntries(
    Object.entries(COMMAND_ERRORS).map(([language, table]) => [
      language,
      (table[code] ?? table.http)
        .replace('{name}', values.name ?? '')
        .replace('{detail}', values.detail ?? '')
        .slice(0, 200),
    ]),
  );
}

/** One multi-language object from a table keyed by language, then by code. */
export const entry = (table, key) =>
  Object.fromEntries(Object.entries(table).map(([language, texts]) => [language, texts[key]]));

export const pick = (table, language) => table[language] ?? table.en;
