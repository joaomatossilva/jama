## What to build

Implement the core folder-browsing slice: when a user opens a folder, Jama inspects that folder's direct contents, stores folder and media records in SQLite, and renders direct child folders separately from direct media. Reopening a known folder should use the cached metadata path so browsing stays fast without requiring a full-library crawl.

## Acceptance criteria

- [ ] Opening an unseen folder discovers only its direct child folders and direct media items and persists them in SQLite.
- [ ] Reopening a previously discovered folder serves cached folder contents immediately.
- [ ] Empty folders and folders containing only unsupported items still appear in normal folder browsing.

## Blocked by

- `01-open-configured-media-root.md`
