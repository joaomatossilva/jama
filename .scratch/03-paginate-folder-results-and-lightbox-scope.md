## What to build

Extend folder browsing so large folders stay responsive: direct child folders remain fully visible, media items load through cursor-based pagination, unsupported media is listed with a clear non-previewable treatment, and lightbox navigation stays scoped to the current folder result set rather than leaking into other folders.

## Acceptance criteria

- [ ] Folder responses show all direct subfolders separately from paginated media items.
- [ ] Media items load incrementally with cursor-based pagination and default to newest-first ordering.
- [ ] Unsupported media is visible with clear non-previewable treatment, and lightbox navigation stays within the current folder result set.

## Blocked by

- `02-browse-folder-on-demand-with-cache.md`
