# Raindrop.io for Gladys Assistant

A [Gladys Assistant](https://gladysassistant.com) integration for
[Raindrop.io](https://raindrop.io), the bookmark manager: follow your counters
and collections, react when a bookmark is added, and save links from scenes or
from the dashboard. Cloud: Gladys talks to the official Raindrop.io REST API.

**Developed without a Raindrop.io account: feedback welcome.** The tests run
against a fake server faithful to the
[official API documentation](https://developer.raindrop.io); the answer of the
real API to a bad token was recorded for them.

## Features

- **A Raindrop.io device** (the account): bookmarks, unsorted bookmarks, and
  the title of the latest bookmark.
- **One device per followed collection** ("Unsorted" included): bookmarks and
  the title of its latest bookmark.
- **Dashboard widget** "Raindrop.io": counters, the newest bookmarks (of the
  account or of one collection) with their links, and a **Save a link** button
  opening a form. Counters and button can be hidden.
- **Scene trigger** "New Raindrop.io bookmark", filtered by collection, silent
  at installation, remembered across restarts.
- **Scene actions**: "Save a link in Raindrop.io" (collection, tags, no
  duplicate) and "Read the latest Raindrop.io bookmarks" (to send them in a
  message).
- Texts in English, French, German and Spanish.

## Requirements

- Gladys Assistant 5.2 or later (the widget form), with Internet access.
- A Raindrop.io account and the test token of an app: Raindrop.io → Settings →
  Integrations → Create new app → Create test token.

## Installation

1. In Gladys, open **Integrations → Install from GitHub** and enter
   `https://github.com/guim31/gladys-raindrop` (or find **Raindrop.io** in the
   catalog).
2. In **Configuration**, paste the test token. Save.
3. Add the devices you want from the **Discover** tab.

The user guide is in [`docs/en.md`](docs/en.md) (also in
[French](docs/fr.md), [German](docs/de.md) and [Spanish](docs/es.md)); Gladys
links it from the Configuration screen.

## How it works

Raindrop.io pushes nothing: the container reads it every 15 minutes by default
(30 or 60) with five requests — `GET /user` (once), `/user/stats`,
`/collections`, `/collections/childrens` and the 50 newest bookmarks
(`/raindrops/0`) — plus `/raindrops/{collection}` for an added collection
device whose count changed and whose newest bookmark is not among those 50.
The devices are published with `should_poll: false`; only changed states are
sent to Gladys. Saves use `POST /import/url/exists` (no duplicate) and
`POST /raindrop` with `pleaseParse`, so Raindrop.io fills the title and the
cover. The API allows 120 requests a minute per user: on a 429, the
integration waits until `X-RateLimit-Reset`.

## Limitations

- One Raindrop.io account, the owner of the token (the test token of an app,
  not OAuth).
- The trigger fires at the next read, not instantly; at most ten events per
  read.
- Nothing is ever deleted, moved nor changed in Raindrop.io.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests run against the SDK's fake Gladys and a fake Raindrop.io
(`test/helpers/fakeRaindrop.js`) answering the bodies of the official
documentation (`test/fixtures/raindrop/`, anonymized): rate limit, bad token,
collections, Unsorted, already saved links.

## Credits

- [Raindrop.io](https://raindrop.io) and its
  [developer documentation](https://developer.raindrop.io), by Rustem
  Mussabekov: this integration only talks to the public REST API.
- The Raindrop.io logo on the cover belongs to Raindrop.io; it comes from the
  official website and only names the service the integration connects to.

## Disclaimer

This project is not affiliated with, endorsed or sponsored by Raindrop.io.

## License

Apache-2.0, see [`LICENSE`](LICENSE).
