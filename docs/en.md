# Raindrop.io

Connect Gladys to [Raindrop.io](https://raindrop.io), the bookmark manager:
follow your counters and collections, react when a bookmark is added, and save
links from your scenes or from the dashboard. Gladys talks to the Raindrop.io
cloud API over the Internet.

Developed without a Raindrop.io account: tested against a fake server
faithful to the official API documentation. Feedback welcome on the Gladys
forum.

## Prerequisites

- Gladys Assistant 5.2 or later, with Internet access.
- A Raindrop.io account (free or Pro).
- A test token: in Raindrop.io, open **Settings → Integrations**, click
  **Create new app** (any name, for example `Gladys`), open the app and click
  **Create test token**. The token gives access to your own account only.

## Configuration

1. Open the **Configuration** tab of the integration.
2. Paste the **Test token**.
3. **Collections to follow** (optional): the names of the collections that
   become devices, separated by commas (`Unsorted, Recipes`), upper or lower
   case alike. Empty: **Unsorted** and your first 30 collections.
4. **Read Raindrop.io every**: 15 (default), 30 or 60 minutes. New bookmarks
   are announced at the next read.
5. **Language of names and messages** sets the feature names (fixed when a
   device is added) and the texts of the integration. French by default.
6. Save, then use **Test the connection**: it shows your name, the number of
   bookmarks and collections, and the followed collections it cannot find.
7. In the **Discovery** tab, add the devices you want.

## Devices

**Raindrop.io** (your account):

| Feature            | Value                                        |
| ------------------ | -------------------------------------------- |
| Bookmarks          | number of bookmarks, trash excepted          |
| Unsorted bookmarks | bookmarks in **Unsorted**, still to be filed |
| Latest bookmark    | title of the newest bookmark, or "None"      |

**Raindrop.io · _collection_** (one per followed collection, **Unsorted**
included):

| Feature         | Value                                                     |
| --------------- | --------------------------------------------------------- |
| Bookmarks       | number of bookmarks in the collection                     |
| Latest bookmark | title of the newest bookmark of the collection, or "None" |

The counters keep their history: a chart shows how your reading list grows.

## Dashboard widget

**Raindrop.io**: the counters, the six newest bookmarks and a **Save a link**
button. In the widget settings, **Collection** shows one collection only (its
name in Gladys, its counter and its newest bookmarks); **Show the counters**
and **Show the Save button** hide those blocks. Tap a bookmark to read its
description and open the link. **Save a link** opens a form: a link and tags
(separated by commas); the link is saved in the collection of the widget, or in
**Unsorted**.

## Scene triggers

- **New Raindrop.io bookmark**: a bookmark is added to Raindrop.io, from the
  browser extension, the mobile app or the web app. The **Collection** filter
  keeps only one collection (the collections added as devices are offered);
  empty, any collection. The bookmarks saved by this integration are not
  announced.

Variables: **Title**, **Link**, **Website**, **Description**, **Tags**
(separated by commas), **Collection** (its name) and **Bookmark id**.

The first read after the installation is silent: the bookmarks already there
are not announced. At most ten events are fired per read; the rest is counted
as seen.

## Scene actions

- **Save a link in Raindrop.io**: **Link** (required), and optionally
  **Title** (empty: Raindrop.io reads the title of the page), **Collection**
  (the name of an existing collection; empty: **Unsorted**) and **Tags**
  (separated by commas). Returns **Bookmark id**, **Title** and **Already
  saved**: a link already in Raindrop.io is left as it is, without a duplicate.
- **Read the latest Raindrop.io bookmarks**: **Collection** (empty: every
  collection) and **Number of bookmarks** (1, 3, 5 or 10). Returns the
  **Number of bookmarks read**, the **Bookmarks, one per line** (title and
  link), and the **Title** and **Address of the newest bookmark**, to put in a
  message.

A failure (no link, unknown collection, nothing to read, refused token) shows
in red in the scene logs. Without a number of bookmarks, 5 are read.

## Scene examples

- **Camera clips**: a camera integration that gives the link of its clips
  (Frigate, Shinobi…) fires its trigger → **Save a link in Raindrop.io** with
  that link, collection `Camera`, tag `doorbell`.
- **Morning digest**: every day at 8:00 → **Read the latest Raindrop.io
  bookmarks** of `To read`, 3 bookmarks → send a message with **Bookmarks, one
  per line**.
- **Inbox to sort**: every Sunday at 10:00 → continue only if **Unsorted
  bookmarks** is above 20 → send a message "Time to sort Raindrop.io".
- **New recipe**: trigger **New Raindrop.io bookmark**, collection
  `Recipes` → send a message "New recipe: {{triggerEvent.data.title}}
  {{triggerEvent.data.url}}".

## Troubleshooting

- **"Raindrop.io refused the token"**: the token was deleted or mistyped. In
  Raindrop.io → Settings → Integrations, open your app and create a new test
  token.
- **"Raindrop.io limits the requests"**: the API allows 120 requests a minute
  per user, shared with your other Raindrop.io apps. The integration waits for
  the time Raindrop.io gives, then reads again by itself.
- **"Raindrop.io does not answer"**: check that Gladys reaches the Internet.
- **"No collection … in Raindrop.io"**: the collection name of the scene
  action must match an existing collection. Create it in Raindrop.io first.
- To see more in the logs of the integration, set `LOG_LEVEL=debug`.

## Limits

- One Raindrop.io account: the owner of the token.
- The trigger fires at the next read (15 minutes by default), not instantly:
  the Raindrop.io API pushes nothing.
- A read takes five requests, plus one per added collection device whose count
  changed and whose newest bookmark is not among the 50 newest of the account:
  far below the 120 requests a minute of the API.
- The integration never deletes, moves nor changes a bookmark.
- Not affiliated with Raindrop.io.
