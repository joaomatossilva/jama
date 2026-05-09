## What to build

Deliver the complete photo-viewing path: Jama should lazily generate thumbnails for grids and larger display-sized derivatives for viewing, apply EXIF orientation during derivative generation, persist derivative metadata, and serve both derivatives and original images through validated application endpoints.

## Acceptance criteria

- [ ] Viewing a supported photo can request and receive a cached thumbnail and a larger display-sized derivative generated on demand.
- [ ] Rotated photos display correctly because EXIF orientation is applied during derivative generation.
- [ ] Original photo access goes through validated Jama endpoints instead of exposing the media mount directly.

## Blocked by

- `02-browse-folder-on-demand-with-cache.md`
