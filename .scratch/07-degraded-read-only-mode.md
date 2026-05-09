## What to build

Make Jama resilient to storage outages: when the media root becomes unavailable, the app should stay up, serve cached folder and media metadata plus cached derivatives where possible, surface that the system is in degraded read-only mode, and fail refresh/original-access operations in a controlled way.

## Acceptance criteria

- [ ] When the media root is unavailable, Jama still renders previously discovered folders and cached derivatives from local state.
- [ ] The UI clearly indicates degraded read-only mode.
- [ ] Refresh attempts and uncached original-media requests fail explicitly without crashing the app.

## Blocked by

- `02-browse-folder-on-demand-with-cache.md`
- `04-manual-refresh-and-missing-history.md`
- `05-photo-derivatives-and-validated-originals.md`
