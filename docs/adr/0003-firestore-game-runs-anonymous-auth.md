# 0003: Firestore Game Runs with Firebase Anonymous Auth

## Status
accepted

## Context
The original specification stored active game state in browser `localStorage` (`aurelia_save_v1`). We want player state stored in Cloud Firestore and fetched on demand while preserving the "10 seconds to start, no sign-ups" player experience.

## Decision
Use Firebase Anonymous Authentication automatically on page load and persist each player's `GameRun` documents under `users/{uid}/runs/{runId}` in Cloud Firestore, protected by Firestore Security Rules.

## Consequences
Players start playing immediately with no login form while their runs persist in Firestore rather than `localStorage`. Anonymous accounts are tied to the browser session unless linked later, and all game data reads/writes remain scoped to each user's `uid`.
