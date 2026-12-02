# Scope of Work: `fiat-trap-4y` Scenario & Multi-Scenario Architecture

## 1. Overview & Goals

Introduce a second playable Scenario (`fiat-trap-4y`, internal ID only) alongside the preserved original 8-year Scenario (`mvp-first-cut-8y`), and make `fiat-trap-4y` the active default for new Game Runs.

### Core Design of `fiat-trap-4y`
- **4-Year First Term (16 Turns)**: Players govern one election cycle (Turns 1–16) under faster inflation transmission (2-turn Cantillon lag), steeper inflation and capital erosion, tighter Shock cadence (every 2–3 Turns), and structural populist/press approval drag.
- **No Traditional `WON` State**:
  1. **Honorable Defeat** (`ELECTION_LOST` at Turn 16 with sound money intact): Honest monetary policy preserves real capital and sound money, but structural political headwinds keep approval below 50% at Turn 16. The Post-Mortem awards a high Society Grade (S/A) and frames saving the Republic's money as the true victory.
  2. **Term 1 Collapse** (`ECONOMIC_COLLAPSE_INFLATION`, `ECONOMIC_COLLAPSE_CAPITAL`, or `POLITICAL_COUP` in `TERM_1`): Reckless money printing or severe mismanagement collapses the economy or triggers a coup before Turn 16.
  3. **Pyrrhic Re-election → Authoritarian Overtime (`AUTHORITARIAN_OVERTIME`, Turns 17–32 max)**: Inflating to `approval >= 50` at Turn 16 wins re-election, triggering a playable second term. Lagged inflation hits hard, economic decay escalates each Turn, and Term 2 events force dictatorial policy choices (*Censor the Press*, *Confiscate Gold & Assets*, *Price Police & Rationing*, *Emergency Decree*) until inevitable collapse (`ECONOMIC_COLLAPSE_*`, `POLITICAL_COUP`, or forced `REGIME_COLLAPSE` at Turn 32). The Post-Mortem delivers a *"Road to Serfdom"* verdict contrasting the Turn 16 Pyrrhic victory with the ensuing collapse.
- **UI & Lever Constraints**:
  - Keep internal Scenario IDs (`mvp-first-cut-8y`, `fiat-trap-4y`) completely hidden from the UI.
  - Keep only the existing three Emergency Levers (*Suspend Gold Convertibility*, *International Bank Loan*, *Enact Price Controls*). Dictatorial measures are implemented strictly as policy choices on Term 2 event cards, not as a separate lever panel.

## 2. Out of Scope
- Scenario-selector / scenario-picker UI (switching Scenarios remains a code/config change for now).
- A separate "Dictatorial Levers" UI panel.
- Rebalancing or rewriting narrative content for `mvp-first-cut-8y`.

---

## 3. Implementation Tickets

Execute tickets in order (`Ticket 1` → `Ticket 2` → `Ticket 3` → `Ticket 4`). `Ticket 5` is a standalone, clean-context content-authoring task that depends on the schema finalized in `Ticket 1` and `Ticket 2`.

---

### Ticket 1: Firestore Multi-Scenario Migration & Security Rules

**Dependencies**: None  
**Key Files / Paths**:
- [firestore.rules](file:///home/alex/Source/aurelia-standard/firestore.rules)
- One-off migration script (e.g., in scratch or temporary Node/Admin script; do not commit secrets)
- Firestore collections: `content_events`, `content_briefings`, `content_concepts`, `scenarios/{scenarioId}/events`, `scenarios/{scenarioId}/briefings`, `users/{uid}/runs/{runId}`

**Goal**: Reorganize Firestore into scenario-scoped subcollections, migrate `mvp-first-cut-8y` cleanly, wipe legacy runs, and harden `firestore.rules`.

**Deliverables**:
1. **Migrate Legacy Content**:
   - Copy all documents from top-level `content_events` → `scenarios/mvp-first-cut-8y/events` (preserving document IDs and fields).
   - Copy all documents from top-level `content_briefings` → `scenarios/mvp-first-cut-8y/briefings` (preserving document IDs and fields).
   - Verify source and destination document counts match exactly before deleting top-level `content_events` and `content_briefings`.
   - Keep top-level `content_concepts` untouched (shared across all Scenarios).
2. **Create Scenario Metadata Docs**:
   - Create `scenarios/mvp-first-cut-8y` and `scenarios/fiat-trap-4y` metadata documents (e.g., `id`, `internalName`, `maxTurns`, `active`).
3. **Wipe Existing User Runs**:
   - Delete all existing documents under `users/{uid}/runs/{runId}` so no schema-incompatible legacy runs remain.
4. **Update `firestore.rules`**:
   - **Mandatory**: Delegate authoring/updating [firestore.rules](file:///home/alex/Source/aurelia-standard/firestore.rules) to the `firestore-rules-author` subagent.
   - Allow authenticated read-only access (`allow read: if isAuthenticated(); allow write: if false;`) on `scenarios/{scenarioId}`, `scenarios/{scenarioId}/events/{eventId}`, and `scenarios/{scenarioId}/briefings/{briefingId}`.
   - Remove rules for deleted top-level `content_events` and `content_briefings` (keep `content_concepts`).
   - Update `isValidRunStatus` to include `'REGIME_COLLAPSE'`.
   - Update `isValidGameRun` to require `scenarioId` (`'mvp-first-cut-8y' | 'fiat-trap-4y'`) and `phase` (`'TERM_1' | 'AUTHORITARIAN_OVERTIME'`), allow `maxTurns in [16, 32]`, and keep `turn` / `history` bounds compatible with up to 32-Turn Overtime (`turn <= 33`, `history.size() <= 33`).

**Acceptance Criteria**:
- `scenarios/mvp-first-cut-8y/events` and `scenarios/mvp-first-cut-8y/briefings` contain 100% of the original documents; old top-level `content_events` and `content_briefings` are deleted.
- Zero legacy documents remain in `users/*/runs/*`.
- `content_concepts` remains intact at top level.
- Updated `firestore.rules` deploys cleanly and passes rules validation.

---

### Ticket 2: `ScenarioConfig` & Parameterized Engine + Authoritarian Overtime

**Dependencies**: Ticket 1 (schema alignment)  
**Key Files / Paths**:
- [src/types.ts](file:///home/alex/Source/aurelia-standard/src/types.ts)
- [src/engine.ts](file:///home/alex/Source/aurelia-standard/src/engine.ts)
- [src/engine.test.ts](file:///home/alex/Source/aurelia-standard/src/engine.test.ts)

**Goal**: Parameterize the simulation engine with `ScenarioConfig` so `mvp-first-cut-8y` retains exact parity while `fiat-trap-4y` implements fast inflation, Term 1 political headwinds, and playable `AUTHORITARIAN_OVERTIME`.

**Deliverables**:
1. **Type Updates (`src/types.ts`)**:
   - Add `ScenarioId = "mvp-first-cut-8y" | "fiat-trap-4y"`.
   - Add `GamePhase = "TERM_1" | "AUTHORITARIAN_OVERTIME"`.
   - Add `"REGIME_COLLAPSE"` to `GameStatus`.
   - Add `scenarioId: ScenarioId` and `phase: GamePhase` to `GameRun`.
   - Add optional `phase?: GamePhase` to `GameEvent` (so Term 2 cards can be targeted to `AUTHORITARIAN_OVERTIME`).
   - Add optional `pressCensoredTurns?: number` to `GameFlags` and `PolicyDeltas` (activated by Term 2 censorship policy choices, influencing `classifyRegime` and/or approval dynamics).
   - Define `ScenarioConfig` interface covering: `id`, `term1MaxTurns`, `overtimeMaxTurns` (nullable/0 if no overtime), `cantillonLagTurns`, `shockIntervalMin`, `shockIntervalMax`, `rawInflationPrintMultiplier`, `rawInflationBackingPenalty`, `timePreferenceInflationScale`, `capitalGrowthGrowthBonus`, `approvalInflationScale`, `approvalGrowthBonus`, `approvalBaseDrift`, `overtimeDecayEscalation`, and `allowWinState`.
2. **Engine Parameterization (`src/engine.ts`)**:
   - Export `SCENARIO_CONFIGS: Record<ScenarioId, ScenarioConfig>` with:
     - `mvp-first-cut-8y`: Exact current constants (`term1MaxTurns: 32`, `cantillonLagTurns: 3`, `shockIntervalMin: 4`, `shockIntervalMax: 6`, `rawInflationPrintMultiplier: 1.8`, `allowWinState: true`, etc.).
     - `fiat-trap-4y`: `term1MaxTurns: 16`, `overtimeMaxTurns: 32`, `cantillonLagTurns: 2`, `shockIntervalMin: 2`, `shockIntervalMax: 3`, steeper inflation/time-preference multipliers, structural Term 1 approval drag (`approvalBaseDrift` negative / no honest-growth bonus), `allowWinState: false`.
   - Update `createInitialRunState(id, scenarioId = "fiat-trap-4y", rng, now)` to set `scenarioId`, `phase: "TERM_1"`, `maxTurns` from config, and `pressCensoredTurns: 0`.
   - Update `resolveTurn`:
     - Use `SCENARIO_CONFIGS[run.scenarioId]` for Cantillon lag (`turn + config.cantillonLagTurns`), inflation, capital growth, and approval math.
     - In `fiat-trap-4y` at `turn === 16` (`TERM_1`): if `approval < 50`, end with `ELECTION_LOST`; if `approval >= 50` (and no collapse/coup occurred this turn), transition `phase` to `"AUTHORITARIAN_OVERTIME"`, advance `turn` to `17`, and set `maxTurns` to `32` (remaining `"ACTIVE"`).
     - In `AUTHORITARIAN_OVERTIME` (`turns 17..32`): apply escalating per-turn inflation/capital/approval decay (`overtimeDecayEscalation`); if the player survives to `turn >= 32` without hitting `ECONOMIC_COLLAPSE_*` or `POLITICAL_COUP`, force `status = "REGIME_COLLAPSE"`.
   - Update `classifyRegime` and `formatTurnCalendar` to handle `phase === "AUTHORITARIAN_OVERTIME"` and `pressCensoredTurns > 0` cleanly.
3. **Automated Strategy & Regression Tests (`src/engine.test.ts`)**:
   - Verify `mvp-first-cut-8y` produces identical behavior to existing tests.
   - Add automated strategy simulation tests for `fiat-trap-4y`:
     - **Pure Sound Money Optimal Run**: `moneyPrinted === 0`, `goldStandardActive === true`, optimal policy choices → finishes Turn 16 with `15 < approval < 50` (`ELECTION_LOST`), healthy `realCapital`, and high `finalGrade` (`S` or `A`).
     - **Reckless Inflation Run**: heavy printing early → triggers `ECONOMIC_COLLAPSE_INFLATION` or `ECONOMIC_COLLAPSE_CAPITAL` within Term 1.
     - **Pyrrhic Re-election Run**: timed Term 1 stimulus lifts `approval >= 50` at Turn 16 → enters `AUTHORITARIAN_OVERTIME` and inevitably ends in collapse (`ECONOMIC_COLLAPSE_*`, `POLITICAL_COUP`, or `REGIME_COLLAPSE` by Turn 32), never `WON`.

**Acceptance Criteria**:
- `npm test` (or `vitest`) passes with all existing `mvp-first-cut-8y` tests preserved and all three `fiat-trap-4y` strategy simulations green.

---

### Ticket 3: Scenario-Scoped Repositories & Active Default Switch

**Dependencies**: Ticket 1, Ticket 2  
**Key Files / Paths**:
- [src/contentRepository.ts](file:///home/alex/Source/aurelia-standard/src/contentRepository.ts)
- [src/runRepository.ts](file:///home/alex/Source/aurelia-standard/src/runRepository.ts)

**Goal**: Scope Firestore reads and run persistence by `scenarioId`, and point new runs to `fiat-trap-4y` by default.

**Deliverables**:
1. **`src/contentRepository.ts`**:
   - Parameterize `fetchEventForTurn(scenarioId, kind, usedIds, crisisType?, phase?)`, `fetchInaugurationBriefing(scenarioId)`, and `fetchRegimeBriefing(scenarioId, regime, usedBriefingIds)` to query `scenarios/{scenarioId}/events` and `scenarios/{scenarioId}/briefings`.
   - When `phase === "AUTHORITARIAN_OVERTIME"`, prefer events tagged `phase === "AUTHORITARIAN_OVERTIME"` (with safe fallback if pool is exhausted).
   - Keep `fetchConceptExplanations` querying top-level `content_concepts`.
2. **`src/runRepository.ts`**:
   - Define `ACTIVE_SCENARIO_ID: ScenarioId = "fiat-trap-4y"` (internal constant, never displayed in UI).
   - Update `createNewRun(uid, scenarioId = ACTIVE_SCENARIO_ID)` to initialize `createInitialRunState(runId, scenarioId)` and fetch inauguration/first event from that scenario's subcollections.
   - Update `loadLatestRun(uid, scenarioId = ACTIVE_SCENARIO_ID)` to filter runs by `scenarioId == ACTIVE_SCENARIO_ID` (ordered by `updatedAt desc`, `limit(1)`), creating the required composite index in [firestore.indexes.json](file:///home/alex/Source/aurelia-standard/firestore.indexes.json) if needed.

**Acceptance Criteria**:
- New players automatically start a `fiat-trap-4y` run reading from `scenarios/fiat-trap-4y/...`.
- Switching `ACTIVE_SCENARIO_ID` back to `"mvp-first-cut-8y"` loads the legacy 8-year game with zero other code changes.

---

### Ticket 4: UI & Three-Path Post-Mortem Updates

**Dependencies**: Ticket 2, Ticket 3  
**Key Files / Paths**:
- [src/main.ts](file:///home/alex/Source/aurelia-standard/src/main.ts)
- [src/styles.css](file:///home/alex/Source/aurelia-standard/src/styles.css)
- [src/postMortemChart.ts](file:///home/alex/Source/aurelia-standard/src/postMortemChart.ts)

**Goal**: Support the 16-Turn Term 1 calendar, Authoritarian Overtime transition, and three distinct `fiat-trap-4y` Post-Mortem verdicts without exposing internal Scenario IDs or adding a Dictatorial Levers panel.

**Deliverables**:
1. **Header & Turn Calendar (`src/main.ts`)**:
   - Display Term 1 countdown to the Year 4 Election (Turn 16).
   - When `phase === "AUTHORITARIAN_OVERTIME"`, update the term/header indicator to reflect Second Term / Emergency Rule (Turns 17+) without exposing internal IDs.
   - Keep only the existing three Emergency Levers in the UI; do not add a Dictatorial Levers panel.
   - Pass `run.scenarioId` and `run.phase` into `contentRepository` calls on turn resolution.
2. **Three-Path Post-Mortem (`src/main.ts`, `src/styles.css`, `src/postMortemChart.ts`)**:
   - Preserve existing `mvp-first-cut-8y` Post-Mortem rendering when `run.scenarioId === "mvp-first-cut-8y"`.
   - For `fiat-trap-4y`, branch the Post-Mortem verdict by outcome:
     1. **Honorable Defeat** (`ELECTION_LOST` in `TERM_1`): Celebrates leaving office with sound money and real capital intact despite losing the election; highlights the high Society Grade.
     2. **Term 1 Collapse** (`ECONOMIC_COLLAPSE_*` or `POLITICAL_COUP` in `TERM_1`): Standard collapse Post-Mortem explaining how inflation/capital destruction ended the first term early.
     3. **Road to Serfdom** (any collapse/coup/`REGIME_COLLAPSE` in `AUTHORITARIAN_OVERTIME`): Explicitly contrasts the Turn 16 Pyrrhic re-election against the ensuing hyperinflation, dictatorial policy choices, and inevitable second-term collapse.
   - Ensure `postMortemChart.ts` handles variable-length runs (16 turns vs. 17–32 Overtime turns) cleanly.

**Acceptance Criteria**:
- TypeScript build (`npm run build`) succeeds with zero errors.
- No internal Scenario ID (`fiat-trap-4y`, `mvp-first-cut-8y`) appears anywhere in rendered DOM text.
- All three `fiat-trap-4y` endings render distinct, accurate Post-Mortem verdicts and charts.

---

### Ticket 5: `fiat-trap-4y` Narrative Content Authoring & Seeding (Clean-Context Task)

**Dependencies**: Ticket 1 & Ticket 2 schemas finalized  
**Execution Note**: Run this ticket in a **fresh, clean LLM context** using the specification below as the authoring brief.

#### A. Target Firestore Paths
- Events: `scenarios/fiat-trap-4y/events/{eventId}`
- Briefings: `scenarios/fiat-trap-4y/briefings/{briefingId}`
- Concepts: Top-level `content_concepts` is **reused** — do not duplicate or overwrite it.

#### B. Required JSON Schemas

##### 1. Event Document (`scenarios/fiat-trap-4y/events/{eventId}`)
```json
{
  "id": "ft4_routine_01",
  "kind": "routine",
  "phase": "TERM_1",
  "title": "Municipal Wage Demands",
  "description": "Public transit workers threaten a walkout unless wages are indexed to living costs.",
  "choices": [
    {
      "id": "hold_line",
      "label": "Reject Indexing & Hold Fiscal Line",
      "summary": "Maintains budget discipline · Tests public patience",
      "deltas": {
        "approval": -6,
        "treasuryCash": 10,
        "timePreference": -1
      },
      "conceptTag": "SOUND_MONEY"
    },
    {
      "id": "grant_raise",
      "label": "Fund Wage Indexing via Treasury Credit",
      "summary": "Builds popular mandate · Major public outlay",
      "deltas": {
        "approval": 6,
        "treasuryCash": -90,
        "timePreference": 3
      },
      "conceptTag": "CANTILLON_EFFECT"
    }
  ]
}
```
- `kind`: `"routine" | "shock" | "crisis"`
- `crisisType` (required iff `kind === "crisis"`): `"GOLD_RUN" | "EMPTY_SHELVES" | "DEBT_SQUEEZE"`
- `phase` (optional, recommended on all `fiat-trap-4y` events): `"TERM_1" | "AUTHORITARIAN_OVERTIME"`
- `choices[].conceptTag` (optional): `"SOUND_MONEY" | "FIAT_TRANSITION" | "CANTILLON_EFFECT" | "TIME_PREFERENCE" | "DEBT_SLAVERY" | "PRICE_CONTROLS"`
- `choices[].deltas` allowed fields:
  - `treasuryCash?: number`
  - `approval?: number`
  - `realCapital?: number`
  - `goldReserves?: number`
  - `timePreference?: number`
  - `blackMarketSeverity?: number`
  - `capitalGrowthPenaltyTurns?: number`
  - `suspendGold?: boolean`
  - `pressCensoredTurns?: number` (new for Term 2 censorship choices)

##### 2. Briefing Document (`scenarios/fiat-trap-4y/briefings/{briefingId}`)
```json
{
  "id": "ft4_press_gold_calm_01",
  "channel": "press",
  "regime": "gold_calm",
  "channelRegime": "press:gold_calm",
  "headline": "MINISTRY HOARDS BULLION WHILE FACTORIES IDLE",
  "subhead": "Opposition economists warn rigid gold peg starves working families",
  "body": "Two-to-four sentence in-character 1930s dispatch..."
}
```
- `channel`: `"press" | "treasury" | "guild"`
  - `press` uses `headline`, `subhead`, `body` (*The Aurelia Chronicle*)
  - `treasury` uses `subject`, `body` (*Treasury Memo*)
  - `guild` uses `subject`, `body` (*Merchant Guild Dispatch*)
- `regime`: `"inauguration" | "gold_calm" | "tight_budget" | "fiat_boom" | "rising_inflation" | "price_controls" | "pre_election" | "severe_crisis"`
- `channelRegime`: exact string `"${channel}:${regime}"` (used by Firestore `where("channelRegime", "==", ...)` query).

#### C. Recommended Content Pool Sizes
- **Term 1 Events (`phase: "TERM_1"`)**:
  - `routine` (Cabinet Policy Cards): **14–16 cards** (enough for a full 16-Turn Term 1 without repeats).
  - `shock` (Shocks): **8–10 cards** (for 2–3 Turn Shock cadence).
  - `crisis` (Crises): **2–3 cards per `crisisType`** (`GOLD_RUN`, `EMPTY_SHELVES`, `DEBT_SQUEEZE` = 6–9 cards).
- **Term 2 Events (`phase: "AUTHORITARIAN_OVERTIME"`)**:
  - `routine` (Authoritarian Dilemma Cards): **10–12 cards** featuring escalating dictatorial policy choices.
  - `crisis` (Term 2 Crises): **2 cards per `crisisType`** (6 cards) reflecting late-stage shortages, currency flight, and civil unrest.
- **Briefings**:
  - `inauguration`: 1 per channel (3 docs).
  - Each active `regime` (`gold_calm`, `tight_budget`, `fiat_boom`, `rising_inflation`, `price_controls`, `pre_election`, `severe_crisis`): **3–4 variations per channel** (63–84 docs total).

#### D. Editorial Voice & Two-Act Press Arc
- **Term 1 (*The Aurelia Chronicle* — Hostile Populist/Keynesian Opposition)**:
  - Relentlessly critical of the government during sound-money restraint: attacks balanced budgets and gold convertibility as "callous austerity," "banker orthodoxy," and "starving the republic."
  - Praises deficit spending, credit expansion, and stimulus as "bold modern statecraft" until inflation visibly erodes wages, at which point it pivots to blaming government incompetence.
- **Term 2 (*The Aurelia Chronicle* — Scapegoating & State-Censored Propaganda)**:
  - Once inflation spirals in Authoritarian Overtime (and especially when censorship is active), *The Aurelia Chronicle* shifts into shrill scapegoating ("speculators, foreign saboteurs, and merchant hoarders") or absurd state-approved optimism ("record harvests and patriotic price stability") that **starkly contrasts** with the grim numbers and empty warehouses reported in the *Treasury Memo* and *Merchant Guild Dispatch*.

#### E. Required Term 2 Dictatorial Policy Choices (Examples to Include)
Author these as `choices` on `AUTHORITARIAN_OVERTIME` event cards (never as separate levers):
- **Censor the Press**: Suppresses opposition newspapers (`pressCensoredTurns: 3`, temporary `approval` boost, `timePreference` / `blackMarketSeverity` penalty, `conceptTag: "PRICE_CONTROLS"` or `"TIME_PREFERENCE"`).
- **Confiscate Gold & Private Bullion**: Seizes private/guild reserves (`goldReserves` gain, `treasuryCash` boost, severe `realCapital` hit and `approval` backlash, `conceptTag: "FIAT_TRANSITION"`).
- **Price Police & Rationing**: Deploys enforcement squads (`blackMarketSeverity` / `capitalGrowthPenaltyTurns` trade-off, temporary `approval` pop vs. capital destruction, `conceptTag: "PRICE_CONTROLS"`).
- **Emergency Decree (Suspend Parliament / Forced Labor Bonds)**: Buys 1–2 turns of fiscal/political breathing room at catastrophic long-term `realCapital` and `timePreference` cost.

#### F. Seeding & Verification
- Seed all authored JSON into `scenarios/fiat-trap-4y/events` and `scenarios/fiat-trap-4y/briefings` via Firebase Admin SDK.
- Verify every `channelRegime` has at least one document, all `crisisType` values are covered, and both `TERM_1` and `AUTHORITARIAN_OVERTIME` event pools are populated.
