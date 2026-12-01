# 0001: Pre-Generated Firestore Content Instead of Live LLM Proxy

## Status
accepted

## Context
The original specification proposed a Firebase Cloud Function proxy calling Gemini Flash live on every turn, protected by a strict daily request cap (HTTP 429). We want zero runtime LLM latency, zero API cost/quota failures for players, and no `localStorage` content caching.

## Decision
Bulk-generate all narrative content (Inauguration Briefings, Regime-tagged Briefings, Shocks, Crises, Cabinet Policy Cards, and Post-Mortem Concept Explanations) into Cloud Firestore ahead of time, and query only the documents needed for the current Turn on demand. Content is stored directly in Firestore rather than committed as static JSON in the repository.

## Consequences
Players never hit a daily capacity wall or live LLM failure mid-run, and the game runs on Firebase's Spark tier without Cloud Functions. Narrative variety is bounded by the pre-generated catalog size, which can be expanded directly in Firestore without redeploying the frontend.
