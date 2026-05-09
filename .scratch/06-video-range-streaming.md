## What to build

Deliver the complete video playback path for supported formats: Jama should expose validated media endpoints for originals and support HTTP Range requests so users can seek during playback without downloading the whole file up front.

## Acceptance criteria

- [ ] Supported videos can be opened from folder browsing and streamed through Jama endpoints.
- [ ] Video responses support HTTP Range requests so seeking works during playback.
- [ ] Invalid, out-of-root, or unsafe path requests are rejected explicitly.

## Blocked by

- `02-browse-folder-on-demand-with-cache.md`
