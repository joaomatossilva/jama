## What to build

Harden derivative generation and storage so Jama remains safe to run on homelab hardware: derivative work should use bounded concurrency with deduplication and backpressure, and the derivative cache should enforce a configurable size limit with least-recently-used eviction so warm media stays fast without unbounded SSD growth.

## Acceptance criteria

- [ ] Concurrent requests for derivatives are deduplicated and processed through a bounded worker pool rather than unbounded per-request work.
- [ ] Derivative generation applies backpressure instead of overwhelming the host under load.
- [ ] The derivative cache respects a configurable size limit and evicts least-recently-used derivatives first.

## Blocked by

- `05-photo-derivatives-and-validated-originals.md`
