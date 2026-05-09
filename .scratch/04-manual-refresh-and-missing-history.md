## What to build

Add user-controlled refresh for a folder so Jama can rescan direct contents on demand, prevent duplicate refresh work for the same scope, and mark previously known items as missing when they disappear. Missing items should be hidden from normal browsing but retained in metadata history instead of being purged.

## Acceptance criteria

- [ ] The UI exposes a manual refresh action for a folder, and only one refresh job per folder scope can run at a time.
- [ ] Refresh updates cached folder contents based on current direct filesystem contents without introducing recursive crawling.
- [ ] Previously known items that are absent on refresh are marked missing and hidden from normal browsing rather than deleted.

## Blocked by

- `02-browse-folder-on-demand-with-cache.md`
