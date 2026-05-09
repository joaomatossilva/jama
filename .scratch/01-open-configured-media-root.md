## What to build

Deliver the first end-to-end Jama flow as a single Next.js application that boots with one configured media root, assumes trusted-LAN deployment, and opens into a folder-first shell instead of a split frontend/backend architecture. The slice should prove the app can start, validate its root configuration, and render a usable root browsing entrypoint.

## Acceptance criteria

- [ ] Jama runs as a single deployable Next.js application with one configured media root.
- [ ] Opening the app lands in the folder-first browsing shell for the configured root.
- [ ] Invalid or unsafe media-root configuration is rejected with an explicit failure mode instead of silent fallback.

## Blocked by

None - can start immediately.
