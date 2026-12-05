// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`):
// - save_link: save a link in a collection, with tags — the link of a camera
//   clip, a recipe sent by message, a page to read later;
// - read_latest: the newest bookmarks, to send them in a message.
// A failure is thrown as an ActionFailure: Gladys shows it in red.
// -----------------------------------------------------------------------------

export const READ_COUNTS = ['1', '3', '5', '10'];
const DEFAULT_COUNT = 5;

export const SCENE_ACTIONS = {
  async save_link(hub, { fields = {} }) {
    const { id, title, existed } = await hub.save({
      url: fields.url,
      title: fields.title,
      collection: fields.collection,
      tags: fields.tags,
    });
    return { bookmark_id: id, title, already_saved: existed };
  },

  async read_latest(hub, { fields = {} }) {
    // An action gets no default from Gladys (#3155): an empty count is 5.
    const count = READ_COUNTS.includes(String(fields.count)) ? Number(fields.count) : DEFAULT_COUNT;
    const bookmarks = await hub.readLatest({ collection: fields.collection, count });
    return {
      count: bookmarks.length,
      bookmarks: bookmarks
        .map((b) => `${b.title} — ${b.url}`)
        .join('\n')
        .slice(0, 10_000),
      latest_title: bookmarks[0]?.title ?? '',
      latest_url: bookmarks[0]?.url ?? '',
    };
  },
};
