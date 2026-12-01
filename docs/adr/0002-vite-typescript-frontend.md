# 0002: Minimal Vite + TypeScript Frontend

## Status
accepted

## Context
The original specification proposed a zero-build Vanilla HTML/CSS/JS frontend. With Firestore document schemas, discrete Regime classifications, and a multi-step deterministic economic engine, untyped JavaScript increases the risk of silent schema drift and math bugs.

## Decision
Use a minimal Vite + TypeScript setup with strict type checking and Vitest for unit-testing the economic engine, keeping the UI in pure HTML/CSS/TypeScript without any heavy frontend framework.

## Consequences
We gain compile-time safety across Firestore queries, GameRun state, and Turn resolution math, plus fast unit tests, at the small cost of a standard Vite build step (`npm run build`) before deploying to Firebase Hosting.
