## What to build

Upgrade lightbox navigation so next/previous traverses the entire current folder result space through server-driven cursor fetching rather than only the currently loaded grid subset.

## Acceptance criteria

- [ ] Opening an item in lightbox allows next/previous traversal across the whole folder.
- [ ] Lightbox navigation fetches additional folder items on demand when boundaries of loaded media are reached.
- [ ] Navigation stays strictly scoped to the active folder and never leaks into other folders.

## Blocked by

- `.scratch/issue-02-folder-scoped-infinite-scroll.md`

