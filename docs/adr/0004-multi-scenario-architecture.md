# 0004: Multi-Scenario Architecture

## Status
accepted

## Context
The MVP stored a single 32-Turn game's narrative content in flat top-level Firestore collections (`content_events`, `content_briefings`) and hardcoded simulation constants in `src/engine.ts`. Adding a second, structurally different 4-year scenario (`fiat-trap-4y`) while preserving the original 8-year scenario (`mvp-first-cut-8y`) requires clean content isolation and scenario-specific tuning without duplicating engine code.

## Decision
1. Move scenario-specific narrative content under `scenarios/{scenarioId}/events` and `scenarios/{scenarioId}/briefings` (migrating the original scenario to `scenarios/mvp-first-cut-8y/...` and deleting the legacy top-level `content_events` and `content_briefings` collections after verification).
2. Keep `content_concepts` shared at the top level since Austrian economics Post-Mortem concepts apply across scenarios.
3. Tag `users/{uid}/runs/{runId}` documents with `scenarioId` and `phase` (`TERM_1` | `AUTHORITARIAN_OVERTIME`), wiping legacy runs during migration.
4. Keep a single shared simulation engine in `src/engine.ts` parameterized by a `ScenarioConfig` object rather than forking engine code.
5. Keep scenario IDs internal and hidden from the UI until a scenario selector is intentionally designed.

## Consequences
Switching the active scenario or adding future scenarios requires no schema migration and zero engine duplication. Existing flat-collection queries and legacy runs are retired in one clean cutover, and `firestore.rules` must be updated via the `firestore-rules-author` specialist before deploying.
