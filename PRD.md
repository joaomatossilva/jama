# Jama PRD

## Problem Statement

Jama needs to provide a fast, elegant way to browse photos and videos stored on a NAS without depending on expensive full-library background indexing or a multi-service deployment. The current direction in the project spec assumes a split frontend/backend architecture and scheduled indexing model, but the preferred product shape is now a single-image deployment with a folder-first browsing experience.

From the user's perspective, Jama should feel simple to deploy, fast to open, and safe to use against large network-mounted media libraries. Users should be able to browse folders, view supported media, generate thumbnails and display-sized images on demand, and keep using cached data when the NAS is temporarily unavailable.

## Solution

Jama will be implemented as a single Next.js application that owns both the UI and the server-side media APIs. Instead of performing a global crawl of the entire library, Jama will discover and cache folder contents on demand when the user opens a folder. The application will store persistent folder, media, and derivative metadata in SQLite so revisiting known folders is fast, while users retain explicit control over freshness through manual refresh.

The user experience will be folder-first and non-recursive by default. Each folder view will show direct child folders separately from direct media items. Media items will load incrementally through cursor-based pagination. Supported photos will use cached thumbnails for grids and larger display-sized derivatives for viewing. Supported videos will stream through validated endpoints with HTTP Range support. If the NAS becomes unavailable, Jama will continue serving cached metadata and derivatives in a degraded read-only mode.

## User Stories

1. As a homelab user, I want Jama to run as a single deployable application, so that setup and maintenance stay simple.
2. As a user with a large NAS library, I want Jama to avoid full-library indexing before first use, so that I can start browsing immediately.
3. As a user, I want to browse my media by folder, so that Jama matches how my files are organized on disk.
4. As a user, I want opening a folder to discover its current contents, so that Jama reflects the folder I chose to inspect.
5. As a user, I want Jama to show cached folder contents immediately on revisits, so that browsing feels responsive.
6. As a user, I want folder refresh to be manual, so that I control when Jama rereads the NAS.
7. As a user, I want direct child folders listed separately from media items, so that navigation stays obvious.
8. As a user, I want empty folders to appear in the browser, so that the folder tree remains faithful to the filesystem.
9. As a user, I want folders containing only unsupported items to still appear normally, so that real content is not hidden from me.
10. As a user, I want unsupported media to be listed with clear non-previewable treatment, so that I understand what Jama found even when it cannot render it.
11. As a user, I want media items inside a folder to load incrementally, so that very large folders do not freeze the interface.
12. As a user, I want the default folder view to show subfolders first and then media newest-first, so that navigation is natural without needing sorting controls.
13. As a user, I want no mandatory sort configuration in v1, so that the interface stays focused on browsing.
14. As a user, I want thumbnails to be generated only when needed, so that Jama does not waste time or storage on unseen files.
15. As a user, I want thumbnails to persist once generated, so that repeated browsing is fast.
16. As a user, I want larger display-sized photo derivatives in the viewer, so that photo viewing is fast without always loading full originals.
17. As a user, I want EXIF orientation applied automatically, so that rotated photos display correctly.
18. As a user, I want original media served through Jama endpoints, so that access stays validated and consistent.
19. As a user, I want videos to support seeking during playback, so that I can jump through content without downloading the whole file first.
20. As a user, I want the lightbox to move only within the current folder result set, so that navigation matches the folder I opened.
21. As a user, I want Jama to remember previously discovered folders and media in SQLite, so that known areas of the library reopen quickly.
22. As a user, I want Jama to track when previously known files are missing, so that cached state remains useful during storage interruptions.
23. As a user, I want missing items hidden from normal browsing instead of immediately erased, so that temporary NAS issues do not destroy metadata history.
24. As a user, I want Jama to avoid automatically purging missing items, so that recoverability is favored over aggressive cleanup.
25. As a user, I want cached thumbnails and metadata to remain usable during NAS outages, so that Jama still has value in degraded conditions.
26. As a user, I want Jama to clearly indicate degraded read-only mode, so that I understand why refreshes or originals may fail.
27. As a user, I want only one folder refresh job per scope at a time, so that repeated clicks do not create redundant work.
28. As a user, I want derivative generation to use bounded concurrency, so that the host is not overwhelmed.
29. As a user, I want the derivative cache to respect a size limit, so that local SSD storage is protected.
30. As a user, I want least-recently-used eviction for derivatives, so that the media I browse most often stays warm.
31. As a user, I want common photo and video formats supported first, so that Jama delivers the core browsing experience before expanding format coverage.
32. As a user, I want raw filesystem paths to identify folders and media in v1, so that the model stays simple and transparent.
33. As a user, I want Jama to operate on a single configured media root, so that the first version remains easy to understand and configure.
34. As a user, I want a trusted-LAN-first deployment without built-in auth, so that the initial implementation stays focused on media access and browsing.
35. As a user, I want a manual refresh control in the UI, so that I can resync a folder when I know its contents changed.
36. As a user, I want browse-focused v1 scope without search or advanced filtering, so that the product concentrates on reliable core behavior first.

## Implementation Decisions

- Jama will be built as a single Next.js application that handles both the Gallery UI and server-side media APIs. The prior bridge concept is not part of the current product direction for v1.
- The primary browsing model is folder-first. The filesystem hierarchy is a first-class concept in the product, not a cosmetic grouping over a global feed.
- Folder traversal is non-recursive by default in v1. Opening a folder exposes only its direct child folders and direct media items.
- Jama will use a single configured media root in v1.
- Raw filesystem paths will act as the primary identifiers in v1. This requires careful normalization, validation, and traversal protection at every API boundary.
- SQLite will act as a persistent metadata cache, not just a thumbnail cache. It will store discovered folder records, media records, derivative metadata, and missing-state information.
- Folder records will be explicit first-class records in SQLite rather than being derived on demand from media paths. This supports fast folder-first navigation, empty-folder handling, and direct child lookup.
- Folder discovery will be on-demand. When a folder is opened for the first time, Jama will inspect that folder's live direct contents and cache the resulting folder/media state.
- Reopening a folder will use cached contents immediately. Freshness is user-controlled through explicit manual refresh rather than automatic TTL-based rescans.
- Jama will not perform a full-library scheduled crawl in v1. Optional background warm-up may be considered later, but it is not required for this PRD.
- Folder responses will include all direct subfolders separately plus paginated media items. Subfolders should not disappear behind media pagination.
- Media pagination will use cursor-based loading to keep large folders responsive and avoid unbounded payloads.
- The default presentation order will be subfolders first, then direct media newest-first. No user-facing sorting controls are required in v1.
- Supported but previewable photos will have at least two derivative tiers: a grid thumbnail and a larger display-sized derivative for viewing. Full originals remain available separately.
- Video playback will stream original files through application endpoints with HTTP Range support. V1 does not require transcoding pipelines.
- Original images and videos will be served through validated application endpoints rather than exposing the media mount directly.
- Derivative generation will be lazy and persistent. Jama will generate thumbnails and display-sized images on first need, then cache them on local storage.
- EXIF orientation will be applied during derivative generation so displayed images appear correctly without client-specific handling.
- Derivative generation will use a bounded worker pool with backpressure rather than unbounded per-request processing.
- The derivative cache will enforce a configurable size limit and evict by least recently used access.
- Missing files discovered during folder refresh will be marked missing and hidden from normal browsing rather than deleted immediately.
- Missing records will not be automatically purged in v1.
- If the media root is unavailable, Jama should remain available in degraded read-only mode using cached folder/media metadata and cached derivatives whenever possible.
- V1 scope excludes built-in authentication and assumes trusted private-network deployment, with access control delegated to surrounding infrastructure if needed.
- V1 scope excludes search, advanced filtering, recursive folder views, full raw/specialized preview support, and automatic rescanning.

### Proposed Modules

- **App shell and routing module:** owns the folder-first navigation model, page composition, manual refresh affordances, degraded-mode messaging, and lightbox/viewer flow.
- **Folder discovery and refresh module:** encapsulates live directory inspection, path normalization, supported/unsupported classification, missing-state updates, and direct-child result assembly.
- **SQLite metadata cache module:** owns persistence for folders, media, derivatives, refresh state, and missing markers through a stable interface used by route handlers and jobs.
- **Media and derivative delivery module:** serves validated originals, thumbnails, display-sized images, and range-enabled video responses.
- **Derivative worker queue module:** encapsulates bounded work scheduling, deduplication, backpressure, and cache bookkeeping for thumbnail and display-image generation.
- **Availability and degraded-mode module:** centralizes media-root health interpretation and converts storage failures into read-only behavior and user-visible status instead of hard crashes.

These modules are intended to be relatively deep modules with stable interfaces. The deepest backend modules should absorb filesystem, cache, and media-processing complexity behind small, testable contracts.

## Testing Decisions

- Good tests should validate external behavior and observable contracts rather than implementation details. Tests should assert what users, route consumers, and module callers observe: returned folder structures, pagination behavior, missing-state handling, derivative availability, range responses, and degraded-mode outcomes.
- Tests should prefer deterministic fixtures and temporary directories/databases over mocks whenever practical for filesystem and SQLite behavior.
- The following modules should be explicitly covered by tests:
  - Folder discovery and refresh module
  - SQLite metadata cache module
  - Media and derivative delivery module
  - Derivative worker queue module
- Folder discovery tests should focus on direct-child semantics, supported versus unsupported classification, empty-folder handling, refresh behavior, and missing-item transitions.
- SQLite cache tests should focus on persistence contracts, idempotent upserts, folder/media linkage, missing-state persistence, and derivative metadata tracking.
- Media delivery tests should focus on validated path access, correct response typing, EXIF-aware derivative behavior, and HTTP Range semantics for video.
- Worker queue tests should focus on deduplication, bounded concurrency behavior, error surfacing, and LRU-related bookkeeping at the module boundary.
- App-shell UI tests are lower priority than the deep backend modules for v1. UI coverage should focus on critical behavior only, such as manual refresh initiation, degraded-mode visibility, and folder/media rendering contracts if UI tests are added.
- There is no existing codebase prior art yet beyond the current spec, so test style should be established around the deep-module boundaries above. Prefer behavior-oriented tests that remain stable as internals evolve.

## Out of Scope

- Built-in authentication, accounts, roles, or multi-user permissions
- Search, advanced filters, tags, albums, or DAM-style organization features
- Recursive folder browsing or an "include subfolders" mode in v1
- Full-library scheduled crawling or always-on background indexing
- Automatic refresh based on TTL or filesystem watching
- Multiple independent media roots or library partitions
- Video transcoding pipelines
- Full preview support for raw or specialized media formats
- User-configurable sorting controls
- Automatic purge policies for missing media

## Further Notes

- The current `jama_specs.md` should be updated eventually to reflect the decisive shift from a split Next.js plus Bun/Hono architecture with background indexing to a single-image Next.js architecture with on-demand folder discovery.
- The most important product tradeoff in this PRD is choosing deployment simplicity and explicit refresh over always-fresh global indexing.
- Because raw paths are the primary identifiers in v1, path normalization and traversal safety are foundational correctness concerns rather than implementation details.
- The folder discovery and SQLite cache modules are the core leverage points in the design. If those interfaces are kept small and stable, the rest of Jama should stay flexible.
