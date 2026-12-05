# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-05

### Added

- A Raindrop.io device for the account: bookmarks, unsorted bookmarks and the
  title of the latest bookmark.
- One device per followed collection, "Unsorted" included: bookmarks and the
  title of its latest bookmark. Empty list: Unsorted and the first 30
  collections.
- The "Raindrop.io" dashboard widget: counters, the newest bookmarks of the
  account or of one collection, and a form to save a link with tags.
- Scene trigger "New Raindrop.io bookmark", filtered by collection, silent at
  installation and remembered across restarts.
- Scene actions "Save a link in Raindrop.io" (collection, tags, no duplicate)
  and "Read the latest Raindrop.io bookmarks".
- Reads every 15, 30 or 60 minutes; waits for the reset time on a 429 (120
  requests a minute).
- Texts and documentation in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-raindrop/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-raindrop/releases/tag/v1.0.0
