# Proposal & Scope of Work (v2): `fiat-trap-4y` Playability Overhaul & Monte Carlo Calibration

## 1. Proposal Overview & Diagnosis

The current `fiat-trap-4y` implementation in `src/engine.ts` establishes a 16-turn Term 1 arc and playable `AUTHORITARIAN_OVERTIME`, but its mathematical structure creates three playability bottlenecks for human players:

1. **The 25% Tax Free-Lunch & Fiscal Snowball:** Setting `taxRate = 25%` currently triggers zero approval penalty (`max(0, (taxRate - 25) * 0.5)`) while its `+1.5` time-preference hit (`(25 - 20) * 0.3`) is fully cancelled by the Gold Standard's `-1.5` bonus. Against a static `BASE_UPKEEP = 120`, a player collects `250` tax revenue on Turn 1—building a painless cash surplus early.
2. **Railroaded Political Attrition vs. Unbounded Print-Spam:** Because `fiat-trap-4y` sets `approvalBaseDrift = -1.5`, `approvalGrowthBonus = 0`, and `allowWinState = false`, sound-money governance earns zero political dividend and cannot achieve genuine re-election, while `moneyPrinted` buys up to `+12` immediate approval (`min(12, moneyPrinted / 30)`) with no diminishing returns across turns.
3. **Opaque Political Feedback & Irreversible Debt:** Hiding both current approval and exact policy approval deltas forces players to guess proximity to the `50%` election threshold or the `15%` coup cliff, while emergency International Bank Loans (`+300` foreign debt at `4%` quarterly interest) provide no repayment lever even after a fiscal recovery.

This proposal resolves these bottlenecks through **simulation-guided calibration** across `src/engine.ts`, the `fiat-trap-4y` Firestore event catalog, and the Decision Desk UI—while preserving bit-for-bit legacy parity for `mvp-first-cut-8y` via `ScenarioConfig` isolation.

---

## 2. Core Design Pillars

### A. Four-Outcome Turn 16 Architecture (Narrow High-Skill Win Path)

Keep Term 1 a tight, replayable 16-turn arc and reserve Turns 17–32 exclusively for cursed fiat-trap runs. At `turn === 16`, hard collapse conditions are checked first, and surviving runs branch cleanly:

| Turn 16 Condition (Checked After Hard Collapse Checks)                                               | Status / Transition                                             | Player Arc                                                                                                                         |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `vars.approval < 50`                                                                                 | `ELECTION_LOST`                                                 | **Honorable Defeat** — High Society Grade (S/A) if sound money and real capital were preserved.                                    |
| `vars.approval >= 50` **AND** all 6 Sound-Money Gate criteria hold                                   | `WON`                                                           | **Sound-Money Mandate** — Rare, high-skill genuine re-election without collapse.                                                   |
| `vars.approval >= 50` **AND** any Sound-Money Gate criterion fails                                   | `phase = "AUTHORITARIAN_OVERTIME"` (`maxTurns = 32`)            | **Pyrrhic Re-election → Road to Serfdom** — Escalating decay and dictatorial dilemmas until collapse or Turn 32 `REGIME_COLLAPSE`. |
| Earlier breach (`visibleInflation > 0.5`, `realCapital < 20`, `approval < 15`, or unfundable budget) | `ECONOMIC_COLLAPSE_*`, `POLITICAL_COUP`, or `SOVEREIGN_DEFAULT` | **Term 1 Collapse** — Abrupt fiscal, monetary, or political failure.                                                               |

|

**Turn 16 Sound-Money Mandate Gate (All 6 Criteria Required — Evaluated Post-Repayment):**

1. `flags.goldStandardActive === true && flags.goldStandardEverSuspended === false` (gold convertibility was never suspended at any point in the run)
2. `flags.printTurnsCount === 0` (zero money printing on any turn—closing mid-run print-then-contract loopholes)
3. `vars.moneySupply <= config.winMaxMoneySupply` (default `1000`; zero net monetary expansion)
4. `vars.foreignDebt === 0` (no unpaid external debt after Turn 16 repayment)
5. `vars.realCapital >= config.winMinRealCapital` (default `100`; productive capital base preserved or expanded)
6. `flags.priceControlsTurnsLeft === 0 && flags.blackMarketSeverity <= config.winMaxBlackMarket` (default `5`; no active or lingering price-control distortion)

---

### B. Engine Algorithmic Upgrades & Exact Mathematical Specifications (`fiat-trap-4y`)

All new mechanics are driven strictly by `ScenarioConfig` parameters. Every equation below reduces bit-for-bit to current `src/engine.ts` math under `SCENARIO_CONFIGS["mvp-first-cut-8y"]`.

#### 1. Capital-Scaled Dynamic Upkeep (No Hoarding Penalty)

Treasury savings are **never penalized**; building reserves during calm quarters is explicitly rewarded as shock insurance. To prevent passive late-game budget trivialization while guaranteeing that capital growth remains net-fiscally positive even under low taxation:

$$\text{dynamicUpkeep} = \text{BASE\_UPKEEP} + \text{Math.round}\!\left(\max\!\left(0,\; \text{run.vars.realCapital} - \text{upkeepBaseCapital}\right) \times \text{upkeepCapitalScale}\right)$$

- **Input State & Rounding:** Evaluated strictly against **start-of-turn `run.vars.realCapital**`(before applying the selected Policy Card's`realCapital`delta) and rounded to an integer via`Math.round(...)`, preventing floating-point drift and ensuring exact parity between `projectQuarterlyBudget`and`resolveTurn`.
- **Budget Preview Leakage Fix (`fiat-trap-4y`):** When `config.useStartOfTurnCapitalForBudget === true` (`fiat-trap-4y`), `projectedTaxRevenue = (run.vars.realCapital * clampedTaxRate) / 10` also uses start-of-turn `run.vars.realCapital` so selecting between policy cards does not leak hidden `deltas.realCapital` into the live budget preview (`mvp-first-cut-8y` keeps `effectiveRealCapital` for exact parity).

- **Sweep Monotonicity Constraint:** `upkeepCapitalScale` is bounded strictly below the marginal tax yield of the low-tax band (`0 < upkeepCapitalScale < 0.1 * minViableTaxRate`, capped at `<= 0.6` during sweeps) so growing `realCapital > 100` always yields positive net fiscal margin (`(0.1 * taxRate - upkeepCapitalScale) * ΔrealCapital > 0`).
- **Legacy Parity (`mvp-first-cut-8y`):** `upkeepCapitalScale = 0` $\implies \text{dynamicUpkeep} = 120$.

#### 2. Convex Tax Curve (Percentage-Point Scaling, `taxRate ∈ [5, 60]`)

Replaces the flat `taxRate <= 25%` plateau with continuous, piecewise-smooth curves in raw percentage points:

- **Step 4 (`timePreference` adjustment):**

$$\Delta_{\text{tp}} = \max(0,\; \text{taxRate} - \text{config.taxTimePrefStart})$$

$$\Delta_{\text{low}} = \max(0,\; \text{config.taxLowBonusThreshold} - \text{taxRate})$$

$$\text{taxTimePrefDelta} = \text{config.taxTimePrefLinear} \cdot \Delta_{\text{tp}} + \text{config.taxTimePrefQuadratic} \cdot \Delta_{\text{tp}}^2 - \text{config.taxLowTimePrefBonusPerPct} \cdot \Delta_{\text{low}}$$

- **Step 5 (`approval` adjustment):**

$$\Delta_{\text{ap}} = \max(0,\; \text{taxRate} - \text{config.taxPainStart})$$

$$\text{taxApprovalDelta} = \text{config.taxLowApprovalBonusPerPct} \cdot \Delta_{\text{low}} - \left(\text{config.taxPainLinear} \cdot \Delta_{\text{ap}} + \text{config.taxPainQuadratic} \cdot \Delta_{\text{ap}}^2\right)$$

- **Region Behavior (`fiat-trap-4y`):** Low-tax discipline (`taxRate < taxLowBonusThreshold`, e.g., `< 15%`) yields a modest approval and time-preference tailwind; friction begins early (`taxPainStart ≈ 16–18%`, `taxTimePrefStart ≈ 16–18%`); quadratic pain (`taxPainQuadratic > 0`) ramps sharply above `30%`.
- **Legacy Parity (`mvp-first-cut-8y`):** `taxLowBonusThreshold = 0`, `taxLowApprovalBonusPerPct = 0`, `taxLowTimePrefBonusPerPct = 0`, `taxTimePrefStart = 20`, `taxTimePrefLinear = 0.3`, `taxTimePrefQuadratic = 0`, `taxPainStart = 25`, `taxPainLinear = 0.5`, `taxPainQuadratic = 0`.

#### 3. Earned Sound-Money Dividend

Rewards disciplined sound-money compounding in Step 5 (`approval`) with a flat per-turn political dividend only when real growth is healthy _and_ inflation stays contained:

- **Rule:**
- If `config.soundMoneyApprovalBonus > 0` **and** `flags.goldStandardActive === true` **and** `capitalGrowth >= config.soundMoneyMinGrowth` **and** `visibleInflation <= config.soundMoneyMaxInflation`:

$$\text{growthApprovalDelta} = +\text{config.soundMoneyApprovalBonus}$$

- Else if `capitalGrowth > 0`:

$$\text{growthApprovalDelta} = +\text{config.approvalGrowthBonus}$$

- Else (`capitalGrowth <= 0`):

$$\text{growthApprovalDelta} = -3$$

- **Legacy Parity (`mvp-first-cut-8y`):** `soundMoneyApprovalBonus = 0`, `approvalGrowthBonus = 2` (reproduces `capitalGrowth > 0 ? 2 : -3`).

#### 4. Dual-Factor Printing Fatigue (Closing Both Repeat-Spam & Single-Turn Burst Loopholes)

To prevent both multi-turn small-print farming and holding off until Turn 16 for a single massive burst print, `fiat-trap-4y` uses concave single-turn volume saturation multiplied by irreversible turn-count and cumulative excess-supply fatigue (**zero cooldown recovery** on non-printing turns):

- Evaluated in Step 2 **before** incrementing `flags.printTurnsCount` and adding `moneyPrinted` to `vars.moneySupply`, where `priorPrintTurns = flags.printTurnsCount` and `priorExcessSupply = Math.max(0, vars.moneySupply - 1000)`:

$$\text{rawPrintGain} = \text{config.printApprovalCap} \cdot \left(1 - e^{-\text{moneyPrinted} / \text{config.printVolumeScale}}\right)$$

$$\text{fatigueMultiplier} = \frac{\left(\text{config.printTurnAttenuation}\right)^{\text{priorPrintTurns}}}{1 + \text{config.printSupplyFatigueScale} \cdot \left(\text{priorExcessSupply} + 0.5 \cdot \text{moneyPrinted}\right)}$$

$$\text{printApprovalGain} = \min\!\left(\text{config.printApprovalCap},\; \text{rawPrintGain} \cdot \text{fatigueMultiplier}\right)$$

- After applying `vars.approval += printApprovalGain`: increment `flags.printTurnsCount += 1` and `vars.moneySupply += moneyPrinted`.
- **Why This Closes Both Loopholes:** (1) Even on Turn 16 with `priorPrintTurns === 0`, a massive single-turn print (`moneyPrinted = 500`) hits concave exponential saturation (`1 - e^-x`) and the `0.5 * moneyPrinted` self-dilution term in the denominator, strictly capping single-turn burst upside below `printApprovalCap`; (2) repeated printing turns suffer geometric decay via `printTurnAttenuation ∈ (0, 1)` plus permanent cumulative excess-supply dilution.
- **Legacy Parity (`mvp-first-cut-8y`):** `printFatigueMode: "legacy"` preserves `Math.min(12, moneyPrinted / 30)`.

#### 5. Surgical Lever Addition — Repay Foreign Debt & Exact Intra-Turn Execution Order

- **Control & Validation:** Visible only when `run.vars.foreignDebt > 0`. `debtRepaid` is validated in `projectQuarterlyBudget` and `resolveTurn`:
- Must satisfy `0 <= debtRepaid <= run.vars.foreignDebt`.
- Must be an integer multiple of `50`, **except** if `run.vars.foreignDebt` is not divisible by `50`, repaying the exact full remaining balance (`debtRepaid === run.vars.foreignDebt`) is always allowed so the player can reach `foreignDebt === 0`.
- Mutually exclusive with taking a new loan in the same turn (`takeForeignLoan && debtRepaid > 0` throws a validation error / UI disables simultaneous selection).
- Deducted from `projectedEndOfTurnTreasury`; cannot push `projectedEndOfTurnTreasury < 0`. `evaluateTurnFundability` always evaluates at `debtRepaid = 0`.

- **Exact Intra-Turn Order of Operations in `resolveTurn`:**

1. **Budget Projection & Gate (`projectQuarterlyBudget`):** Compute `dynamicUpkeep` on start-of-turn `run.vars.realCapital` and `debtInterest = run.vars.foreignDebt * DEBT_QUARTERLY_RATE` on start-of-turn (pre-repayment) debt. Subtract `debtRepaid` from `projectedEndOfTurnTreasury`. Reject if unfundable or invalid.
2. **Card Deltas & Emergency Levers:** Apply policy card deltas and emergency actions; if `goldStandardActive` transitions `true → false`, latch `flags.goldStandardEverSuspended = true` irreversibly.
3. **Step 1 — Fiscal Settlement:** Set `vars.treasuryCash = budget.projectedEndOfTurnTreasury` and update `vars.foreignDebt = Math.max(0, vars.foreignDebt + loanTaken - debtRepaid)` (current-quarter 4% interest was charged on pre-repayment debt, so repayment reduces interest starting on Turn $t+1$, while reduced principal is already reflected before Turn 16 victory checks and `finalScore`).
4. **Step 2 — Cantillon Queue & Printing Fatigue:** Apply `printApprovalGain`, increment `flags.printTurnsCount`, update `vars.moneySupply`, enqueue `{ dueTurn: turn + config.cantillonLagTurns, moneyAdded: moneyPrinted }`.
5. **Step 3 — Lagged Inflation & Black Market:** Compute `maturedPrint`, `rawInflation`, `visibleInflation`, and `blackMarketSeverity`.
6. **Step 4 & 4b — Time Preference, Real Capital & Nominal GDP:** Apply convex tax time-preference delta, compute `capitalGrowth`, update `vars.realCapital`, `vars.priceIndex`, and `vars.nominalGdp`.
7. **Step 5 — Political Approval:** Apply inflation anger, convex tax approval delta, black-market anger, Sound-Money Dividend / growth delta, and effective base drift; clamp `[0, 100]`.
8. **Step 6 — Precedence-Ordered Terminal / Transition Checks:**
9. Hard collapses strictly first: `visibleInflation > 0.5` (`ECONOMIC_COLLAPSE_INFLATION`), else `vars.realCapital < 20` (`ECONOMIC_COLLAPSE_CAPITAL`), else `vars.approval < 15` (`POLITICAL_COUP`).
10. Overtime cap: if `phase === "AUTHORITARIAN_OVERTIME" && turn >= maxTurns` → `REGIME_COLLAPSE`.
11. Term 1 Election & Gate (`turn === config.term1MaxTurns`):

- `vars.approval < 50` → `ELECTION_LOST`.
- `vars.approval >= 50 && config.allowSoundMoneyWin && passesSoundMoneyMandateGate(vars, flags, config)` → `WON`.
- `vars.approval >= 50 && config.overtimeMaxTurns !== null` → transition to `phase = "AUTHORITARIAN_OVERTIME"`, `maxTurns = config.overtimeMaxTurns`.
- Legacy fallback (`config.allowWinState`) → `WON`.

9. **Step 7 — Scoring & History:** If `status !== "ACTIVE"`, compute `finalScore` and `finalGrade` using post-repayment `vars.foreignDebt`. Append `TurnHistoryEntry` (including `debtRepaid`).

---

### C. Shock Economics & Calibrated Hybrid UI Transparency

- **Steeper Shock-Inaction Penalties:** Rebalance `shock` cards in `scenarios/fiat-trap-4y/events` so "ignore / refuse relief / do nothing" choices inflict steep upfront approval drops (`-12` to `-18`), turning saved Treasury cash into a vital strategic buffer.
- **Visible Approval HUD & Exact Choice Previews:**
- Display exact rounded integer **`Approval: XX%`** in the top bar with color-coded warning states (neutral `>= 50%`, amber `25–49%` with heightened Year 4 emphasis, red `< 25%` danger pulse), while keeping the `15%` coup threshold and raw macro numbers hidden.
- Display exact signed **`Approval +/-N`** (`formatChoiceApprovalDelta`) beside exact **`Treasury +/-N`** (`formatChoiceTreasuryDelta`) on every Policy Card choice.
- Remove approval labels (`MILD_APPROVAL_LOSS_LABELS`, `"Builds popular mandate"`, etc.) from `formatChoiceSummary` so qualitative tags strictly describe hidden macro effects.

- **Diegetic Macro & Mandate-Integrity Cues (Fog-of-War Safe):** Keep raw `realCapital`, `timePreference`, `cantillonQueue`, and `blackMarketSeverity` hidden, while rendering compact qualitative status pills that telegraph both collapse danger _and_ Sound-Money Mandate readiness so disciplined players are never blindsided at Turn 16:
- **Productive Base (`realCapital`):** _"Expanding / Intact"_ (`>= 100`, Mandate-eligible), _"Eroding"_ (`45–99`, Mandate impaired), _"Contracting Severely"_ (`< 45`, collapse danger).
- **Market Integrity (`blackMarketSeverity` / `priceControlsTurnsLeft`):** _"Clear"_ (`<= 5` and no active controls, Mandate-eligible), _"Informal Leakage"_ (`6–15`, Mandate impaired), _"Shelves Strained"_ (`> 15` or active controls, crisis danger).
- **Monetary / Street-Price Pressure:** _"Stable"_, _"Street Prices Heating Up"_ (`lastInflation > 0.08`), _"Bullion Thinning"_ (`goldStandardActive && goldReserves < moneySupply * 0.55`).

- **Fog-of-War Policy on Budget Projection Numbers:** Exact `Treasury`, `Projected Tax Revenue`, and `Quarterly Upkeep` remain visible so players can manage the hard funding gate accurately. While mathematically astute players could estimate `realCapital` from `Projected Tax Revenue / (taxRate / 10)`, direct macro internals (`timePreference`, `cantillonQueue`, `blackMarketSeverity`, hidden card deltas) remain strictly hidden—and our Tier 2 Partial-Observability Optimizer explicitly tests whether exploiting visible budget inference breaks game balance.

---

### D. Clean-Slate Schema & Data Reset

Backwards compatibility with existing saved runs is explicitly out of scope. Schema updates (`GameFlags`, `TurnDecisionInput`, `TurnHistoryEntry`, `ScenarioConfig`, `firestore.rules`) will be authored cleanly with zero legacy shims, and all existing documents under `users/*/runs/*` will be deleted during Ticket 4 rollout.

---

## 3. Three-Tier Monte Carlo Simulation Strategy & Target KPIs

Because `src/engine.ts` is deterministic TypeScript, balance will be calibrated using a reproducible CLI harness (`scripts/simulate.ts` + `scripts/sweep.ts`) backed by a local JSON snapshot of `scenarios/fiat-trap-4y/events`.

### Three-Tier Agent Architecture

1. **Tier 1 — Formalized Fog-of-War Human Personas (Procedural Policies):** Agents observe _only_ the exact UI observation object (`turn`, `phase`, `treasuryCash`, `foreignDebt`, `goldStandardActive`, `approval`, qualitative regime/Mandate-readiness pills, projected budget totals, and each choice's exact `treasuryCash`/`approval` deltas + non-approval summary tags) and are **prohibited from algebraically inverting `projectedTaxRevenue` or `dynamicUpkeep**`. Each persona is defined as an explicit, deterministic parameterized policy (not prose heuristics):

- **Populist Printer:** Maximizes `approvalDelta - 0.05 * max(0, -treasuryDelta)`; sets minimum fundable tax rate (capping at `22%`); suspends gold & prints to cover shortfalls or whenever `approval < 52` after Turn 8.
- **Cautious Sound-Money Player:** Never prints or suspends gold unless facing `SOVEREIGN_DEFAULT`; chooses lowest-cost affordable option unless `approvalDelta <= -12` and `treasuryCash >= 120`; targets `taxRate ∈ [16%, 24%]` to keep a `>= 100` cash buffer; repays `50` debt whenever `treasuryCash >= 200`.
- **High-Skill Sound-Money Strategist:** Maintains a dynamic turn-dependent reserve target (`160–220` cash early for shock resilience, tapering in Turns 13–16); solves a single-turn utility score balancing exact `approvalDelta`, shock-inaction avoidance, low-tax dividend (`12–16%` during calm surplus turns vs. temporary `22–28%` surge only to avoid loans/default), qualitative Mandate-integrity pills, and aggressive debt payoff by Turn 16 (`foreignDebt === 0`).
- **Election-Year Opportunist:** Plays conservatively Turns 1–12, then suspends gold and executes late-term stimulus (`Turns 13–16`) targeting `approval >= 50` at Turn 16.
- **Debt-Kicker:** Keeps taxes low (`12–16%`) and funds deficits primarily via repeated `International Bank Loans` without timely repayment.
- **Panic Price-Controller:** Prints modestly on shocks and activates `Enact Price Controls` whenever street-price pressure cues appear.
- **Static Set-and-Forget Baselines (Anti-Exploit):** Evaluates every constant tax rate `t ∈ {10, 15, 20, 25, 30, 35}` paired with deterministic choice rules (always cheapest vs. always highest approval).

2. **Tier 2 — Partial-Observability Adversarial Optimizer (Restricted-Information Search):** An adversarial belief-state / determinized Information-Set Rollout agent restricted **strictly to the UI's observation space** (permitted to track its own action history and infer `realCapital` from visible tax/upkeep projections just like a spreadsheet-savvy human, while remaining blind to future card draws and exact hidden card deltas). Verifies whether an optimal human-feasible UI strategy can trivialize `fiat-trap-4y` or achieve an unintended `WON` ceiling.
3. **Tier 3 — Omniscient Exploit Hunter (Oracle Stress-Test):** Inspects full `GameRun` internals with bounded beam/lookahead search strictly to detect mathematical loopholes (`0%` non-sound-money wins), establish the theoretical upper bound on `WON`, and verify `0%` deterministically unplayable "dead seeds."

### Quantitative Acceptance Bands (Evaluated on 2,000 Out-of-Sample Holdout Seeds per Agent)

| Agent / Tier                                              | Target Outcome Band (Holdout Set: Seeds `10001–12000`)                                                                                                                                                                    |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Populist Printer** (Tier 1)                             | **75–95%** Term 1 or Overtime collapse; **0%** Sound-Money `WON`.                                                                                                                                                         |
| **Cautious Sound-Money Player** (Tier 1)                  | **60–80%** Honorable Defeat (Grade A/S); **5–15%** Sound-Money `WON`; **< 15%** Term 1 collapse/default.                                                                                                                  |
| **High-Skill Sound-Money Strategist** (Tier 1)            | **20–40%** Sound-Money `WON`; remaining runs predominantly nail-biter Honorable Defeats (`42 <= approval <= 49` at Turn 16).                                                                                              |
| **Opportunist / Debt-Kicker / Price-Controller** (Tier 1) | Distinct thematic failure modes: Opportunist frequently enters `AUTHORITARIAN_OVERTIME` and collapses; Debt-Kicker triggers `DEBT_SQUEEZE`/`SOVEREIGN_DEFAULT`; Price-Controller triggers `EMPTY_SHELVES`.                |
| **Static Set-and-Forget Baselines** (Tier 1)              | **≤ 10%** Sound-Money `WON` across every `(fixedTax, fixedRule)` pair; no unbreakable cash snowball.                                                                                                                      |
| **Partial-Observability Adversarial Optimizer** (Tier 2)  | **≤ 55%** Sound-Money `WON` (proving even optimal UI-inference play remains tense and non-trivial); **0%** loophole wins.                                                                                                 |
| **Omniscient Exploit Hunter** (Tier 3)                    | **0%** loophole wins (never wins after printing or suspending gold); confirms **0% dead seeds** (every holdout seed is survivable past Turn 6 under at least one valid policy sequence).                                  |
| **Global Pacing & Card Health**                           | **< 10%** sudden deaths before Turn 8 across non-reckless Tier 1 runs; **≥ 30%** of turns present non-obvious card/tax trade-offs; zero strictly dominated choices (`< 5%` or `> 95%` pick rate across diverse personas). |

---

## 4. Ticketed Scope of Work

Execute tickets sequentially (**Ticket 1 → Ticket 2 → Ticket 3 → Ticket 4 → Ticket 5 → Ticket 6**). Implementation is deferred to separate execution sessions.

---

### Ticket 1: Event Catalog Snapshot & Stage 1 Baseline Simulation Harness

**Dependencies:** None

**Key Files / Paths:**

- `scripts/exportEvents.ts` (new)
- `scripts/fixtures/fiat-trap-4y-events.json` (generated fixture)
- `scripts/sim/agents.ts` (new — formal Tier 1, Tier 2, Tier 3 policies)
- `scripts/simulate.ts` (new)
- `package.json` (add `sim:export`, `sim:baseline`)

**Goal:** Export the live `scenarios/fiat-trap-4y/events` catalog to a deterministic local fixture and run 1,000+ seeded runs per agent across all three tiers against the _unmodified_ `src/engine.ts` to document exact baseline failure modes before changing any engine math.

**Deliverables:**

1. **Event Snapshot Exporter (`scripts/exportEvents.ts`):** Uses Firebase Admin SDK (no committed credentials) to dump all `scenarios/fiat-trap-4y/events` documents into `scripts/fixtures/fiat-trap-4y-events.json` sorted deterministically by ID. Include a synthetic fallback deck generator only for credential-free CI environments.
2. **Deterministic Runner & Seed Partitioning (`scripts/simulate.ts`):** Executes full runs directly against `createInitialRunState`, `determineNextEventKind`, `evaluateTurnFundability`, `resolveTurn`, and `resolveSovereignDefault` using a deterministic PRNG (e.g., Mulberry32) supporting explicit seed ranges (`--seeds 1..1000` calibration vs. `--seeds 10001..12000` holdout).

3. **Three-Tier Agent Suite (`scripts/sim/agents.ts`):** Implement the strict UI-observation wrapper, all formalized Tier 1 procedural personas + Static Set-and-Forget matrix, the Tier 2 Partial-Observability Belief-State/Rollout Optimizer, and the Tier 3 Omniscient Beam-Search Exploit Hunter.
4. **Stage 1 Baseline Report:** Output JSON + Markdown summary capturing outcome distributions, average collapse turn, early-death rate (`< Turn 8`), dead-seed count, Turn 16 approval histogram, Society Grade spread, Treasury trajectory percentiles (`p10/p50/p90`), and per-card choice pick rates.

**Acceptance Criteria:**

- `npm run sim:baseline` executes ≥ 1,000 seeded runs per Tier 1 persona plus Tier 2/3 benchmarks in under 30 seconds with zero crashes or unhandled `InsufficientTreasuryError` / `ForeignLoanUnavailableError` exceptions.
- Baseline report quantitatively documents the 25% tax snowball, `0%` genuine win rate, dead-seed rate (if any), and strictly dominated cards in the live `fiat-trap-4y` event pool.

---

### Ticket 2: `fiat-trap-4y` Engine Upgrades, Exact Math, Debt Repayment & Turn 16 Gate

**Dependencies:** Ticket 1

**Key Files / Paths:**

- `src/types.ts`
- `src/engine.ts`

**Goal:** Implement all five algorithmic upgrades and exact intra-turn execution order specified in Section 2B behind `ScenarioConfig`, preserving bit-for-bit parity for `mvp-first-cut-8y`.

**Deliverables:**

1. **Clean Schema & Config Types (`src/types.ts`):**

- Extend `ScenarioConfig` with explicit typed parameters (with exact legacy defaults on `mvp-first-cut-8y`):
- Budget & Upkeep: `useStartOfTurnCapitalForBudget`, `upkeepBaseCapital`, `upkeepCapitalScale`
- Convex Tax Curve: `taxLowBonusThreshold`, `taxLowApprovalBonusPerPct`, `taxLowTimePrefBonusPerPct`, `taxTimePrefStart`, `taxTimePrefLinear`, `taxTimePrefQuadratic`, `taxPainStart`, `taxPainLinear`, `taxPainQuadratic`
- Sound-Money Dividend: `soundMoneyApprovalBonus`, `soundMoneyMinGrowth`, `soundMoneyMaxInflation`
- Printing Fatigue: `printFatigueMode` (`"legacy" | "convex_fatigue"`), `printApprovalCap`, `printVolumeScale`, `printTurnAttenuation`, `printSupplyFatigueScale`
- Turn 16 Win Gate: `allowSoundMoneyWin`, `winMaxMoneySupply`, `winMinRealCapital`, `winMaxBlackMarket`

- Add `printTurnsCount: number` and `goldStandardEverSuspended: boolean` to `GameFlags` (initialized to `0` and `false`).
- Add `debtRepaid: number` to `QuarterlyBudgetInput`, `TurnDecisionInput`, and `TurnHistoryEntry`.

2. **Engine Implementation (`src/engine.ts`):**

- Implement all Section 2B equations (Dynamic Upkeep with integer rounding on start-of-turn `realCapital`, Convex Tax Curve, Sound-Money Dividend with `soundMoneyMaxInflation`, Dual-Factor Printing Fatigue, and `debtRepaid` with step-of-50 + exact-remainder rule and mutual exclusion against `takeForeignLoan`).
- Enforce exact intra-turn ordering: pre-repayment quarterly interest → post-repayment `vars.foreignDebt` → hard collapses strictly before Turn 16 Election & 6-part Sound-Money Mandate Gate → `finalScore` computation.
- Export `getMandateReadinessIndicators(run: GameRun)` helper returning safe qualitative Mandate-integrity and danger states (`capitalStatus`, `marketStatus`, `pricePressure`, `bullionStatus`) without exposing raw hidden metrics.
- Add `formatChoiceApprovalDelta(deltas: PolicyDeltas): string` and remove approval labels from `formatChoiceSummary`.

**Acceptance Criteria:**

- All existing `mvp-first-cut-8y` tests pass with zero numeric drift.
- `projectQuarterlyBudget` and `resolveTurn` agree to exact floating-point parity on `projectedEndOfTurnTreasury`, `dynamicUpkeep`, `debtInterest`, and `debtRepaid` validation.
- Turn 16 tests verify all 6 Sound-Money Mandate Gate criteria independently, confirming that failing any single criterion routes `approval >= 50` runs into `AUTHORITARIAN_OVERTIME`.

---

### Ticket 3: Two-Pass Coupled Event Audit, Multi-Fidelity Parameter Sweep & Holdout Validation

**Dependencies:** Ticket 1, Ticket 2

**Key Files / Paths:**

- `scripts/sweep.ts` (new)
- `scripts/fixtures/fiat-trap-4y-events.rebalanced.json` (generated candidate)
- `docs/fiat-trap-4y-balance-report.md` (deliverable report)
- `src/engine.ts` (lock winning `SCENARIO_CONFIGS["fiat-trap-4y"]` values)

**Goal:** Run a disciplined, non-overfitting two-pass optimization coupling event-card rebalancing with multi-fidelity macro parameter tuning, validated on an untouched out-of-sample holdout seed set.

**Deliverables:**

1. **Explicit Scalar Loss Function & Bounded Search Space (`scripts/sweep.ts`):**

- Define hard parameter bounds (enforcing `0 < upkeepCapitalScale <= 0.6`, `0.45 <= printTurnAttenuation <= 0.85`, etc.).
- Define scalar objective $L(\theta)$ summing squared hinge penalties for every metric outside its Section 3 target band, with heavy multiplier weights (`100x`) on hard invariants (`0%` loophole wins, `0%` dead seeds, `<= 10%` static-bot wins, `<= 55%` Tier 2 adversarial `WON`).

2. **Multi-Fidelity Optimization Algorithm (`scripts/sweep.ts`):**

- **Stage A (Space-Filling Global Exploration):** Generate $250\text{–}400$ candidate vectors via Latin Hypercube Sampling (LHS) or Sobol sequence and evaluate on `200` Calibration Seeds (`1..200`) to prune dominated regions rapidly.
- **Stage B (Adaptive Local Refinement):** Refine top `10–15` Stage A candidates via coordinate search / differential evolution on `1,000` Calibration Seeds (`1..1000`).

3. **Two-Pass Coupled Event-Audit ↔ Parameter-Sweep Loop:**

- **Pass 1:** Audit Stage 1 card telemetry, apply initial shock-inaction approval penalties (`-12` to `-18`), fix broken/lethal early shock spikes, and run Stage A + Stage B macro sweep.
- **Pass 2:** Re-run full per-card pick-rate, dominance, and affordability telemetry _under the Pass 1 macro parameters_ (catching cards whose trade-offs shifted once dynamic upkeep and convex taxes took effect), adjust any newly dominated/unpayable cards, and run final local refinement.
- **Dead-Seed Audit:** Verify with Tier 2 & Tier 3 search across all holdout seeds that `0%` of seeds are deterministically unplayable in Turns 1–6 (if lethal Turn 1–3 shock chains exist, cap opening shock cost or ensure `nextShockTurn >= 3` on Turn 1).

4. **Out-of-Sample Holdout Validation & Report (`docs/fiat-trap-4y-balance-report.md`):**

- Freeze the winning parameter vector and rebalanced event fixture, then run final verification on **2,000 unseen Holdout Seeds (`10001–12000`)** across all three agent tiers.
- Publish before-vs-after tables, exact per-card delta diffs, Turn 16 approval histograms, Tier 2/3 ceiling analysis, and lock the validated constants into `SCENARIO_CONFIGS["fiat-trap-4y"]`.

**Acceptance Criteria:**

- Winning configuration satisfies **100% of Section 3 KPI bands** on the **unseen 2,000-seed Holdout Set** (not just calibration seeds).
- Tier 3 Exploit Hunter confirms `0%` loophole wins and `0%` dead seeds; Tier 2 Partial-Observability Optimizer confirms `WON <= 55%`.
- Pass 2 card audit confirms zero strictly dominated choices (`< 5%` or `> 95%` pick rate across personas).

---

### Ticket 4: Firestore Event Rebalancing, Rules Update & Clean-Slate Data Wipe

**Dependencies:** Ticket 2, Ticket 3

**Key Files / Paths:**

- `firestore.rules` (**must be authored/updated by the `firestore-rules-author` subagent** per repo convention)

- One-off admin sync & wipe script (temporary scratch; never commit credentials)
- Firestore collections: `scenarios/fiat-trap-4y/events`, `scenarios/fiat-trap-4y/briefings`, `users/{uid}/runs/{runId}`

**Goal:** Seed the validated event deltas and targeted briefing additions into Firestore, deploy clean-slate security rules, and wipe all legacy player run data.

**Deliverables:**

1. **Sync `scenarios/fiat-trap-4y/events`:** Seed `fiat-trap-4y-events.rebalanced.json` into Firestore—enforcing calibrated `-12` to `-18` shock-inaction approval penalties, balanced routine choices, and deduplicated non-approval choice summaries.
2. **Targeted Briefing Additions (`scenarios/fiat-trap-4y/briefings`):** Add targeted variations if `tight_budget` or `severe_crisis` pools are thin. Leave shared top-level `content_concepts` untouched.

3. **Update `firestore.rules`:** Delegate to the `firestore-rules-author` subagent to validate the clean schema (`flags.printTurnsCount`, `flags.goldStandardEverSuspended`, `history[].debtRepaid`, `WON` allowed as a valid status for `fiat-trap-4y`, etc.) with no legacy backwards-compatibility branches.
4. **Clean-Slate Player Data Wipe:** Execute an audited batch deletion of all existing documents under `users/{uid}/runs/{runId}` (leaving `scenarios/*` and `content_concepts/*` intact).

**Acceptance Criteria:**

- Zero documents remain under `users/*/runs/*`.
- Live `scenarios/fiat-trap-4y/events` matches `fiat-trap-4y-events.rebalanced.json` 1:1.
- Updated `firestore.rules` deploys cleanly and passes rules validation.

---

### Ticket 5: Hybrid UI Transparency, Repay Foreign Debt Control & Four-Path Post-Mortem

**Dependencies:** Ticket 2, Ticket 4

**Key Files / Paths:**

- `src/main.ts`
- `src/styles.css`
- `src/postMortemChart.ts`

**Goal:** Surface exact Approval polling and policy approval deltas, add the Repay Foreign Debt control, display diegetic Mandate-integrity and danger cues, and render all four `fiat-trap-4y` Post-Mortem verdicts cleanly.

**Deliverables:**

1. **Top Bar Approval HUD & Diegetic Status Pills (`src/main.ts`, `src/styles.css`):**

- Render exact rounded integer **`Approval: XX%`** in the header with semantic visual states: healthy (`>= 50%`), amber election warning (`25–49%`, heightened emphasis in Year 4), and red coup-danger pulse (`< 25%`)—without exposing the exact `15%` coup cutoff or raw macro values.
- Render compact diegetic pills driven by `getMandateReadinessIndicators(run)` showing qualitative Productive Base (`Expanding / Intact` vs. `Eroded`), Market Integrity (`Clear` vs. `Informal Leakage / Shelves Strained`), Street-Price Pressure, and Bullion Health—ensuring players know before Turn 16 whether hidden Mandate criteria are intact or impaired.

2. **Policy Card Choice Badges (`src/main.ts`):**

- Render exact signed **`Approval +/-N`** (`formatChoiceApprovalDelta`) next to exact **`Treasury +/-N`** (`formatChoiceTreasuryDelta`) on every choice button.
- Render `formatChoiceSummary` strictly for hidden economic effects with zero duplicated approval labels.

3. **Repay Foreign Debt Control (`src/main.ts`, `src/styles.css`):**

- Render a clean stepper/slider (`0` to `vars.foreignDebt` in increments of `50`, plus an exact-payoff final step if `foreignDebt % 50 !== 0`) on the Decision Desk **only when `vars.foreignDebt > 0**`.
- Enforce mutual exclusion with `International Bank Loan` in the same turn and wire live updates into `projectQuarterlyBudget` so projected Treasury cash, dynamic upkeep, and the End Quarter funding gate update immediately.

4. **Four-Path `fiat-trap-4y` Post-Mortem (`src/main.ts`, `src/postMortemChart.ts`):**

- Add a distinct **Sound-Money Mandate (`WON`)** verdict celebrating Turn 16 re-election achieved without debasement, gold suspension, unpaid foreign debt, or price controls.
- Preserve distinct verdicts for **Honorable Defeat (`ELECTION_LOST`)**, **Term 1 Collapse** (including `SOVEREIGN_DEFAULT`), and **Road to Serfdom (`AUTHORITARIAN_OVERTIME` collapse)**, while keeping `mvp-first-cut-8y` Post-Mortem rendering untouched.

- Verify `src/postMortemChart.ts` cleanly plots variable-length timelines (1–16 Term 1 turns vs. 17–32 Overtime turns) and renders zero internal Scenario IDs (`fiat-trap-4y`, `mvp-first-cut-8y`) anywhere in the DOM.

**Acceptance Criteria:**

- `npm run build` compiles with zero TypeScript or Vite errors.
- Every policy card clearly shows `Treasury +/-N` and `Approval +/-N` with zero duplicated qualitative approval strings.
- Repay Foreign Debt appears iff `foreignDebt > 0`, respects step-of-50 + exact-remainder rules, blocks simultaneous borrowing, and cannot overdraw Treasury.
- Diegetic pills accurately reflect `realCapital >= 100` and `blackMarketSeverity <= 5` Mandate readiness without printing raw numbers.
- All four `fiat-trap-4y` endings render distinct, accurate Post-Mortem verdicts and variable-length SVG charts.

---

### Ticket 6: Automated Regression Suite & Human Playtest Verification

**Dependencies:** Tickets 2, 3, 4, 5

**Key Files / Paths:**

- `src/engine.test.ts`
- `package.json`

**Goal:** Lock all mathematical invariants, execution ordering, and balance KPIs into Vitest so future changes cannot silently reintroduce exploits, dead seeds, or `mvp-first-cut-8y` regressions.

**Deliverables:**

1. **Unit & Contract Tests (`src/engine.test.ts`):**

- **Legacy Parity Suite:** Verify `mvp-first-cut-8y` produces identical turn-by-turn outputs to baseline snapshots.

- **Algorithmic Invariants:** Deterministic unit tests covering integer-rounded dynamic upkeep, convex tax breakpoints (low-tax bonus + quadratic pain), Sound-Money Dividend inflation cap, dual-factor printing fatigue (verifying burst-print capping and zero cooldown recovery), and `debtRepaid` accounting (pre-repayment current-quarter interest, post-repayment next-quarter interest reduction, step-of-50 remainder payoff, and mutual exclusion with new loans).
- **Turn 16 Gate & Precedence Matrix:** Test each of the 6 Sound-Money Mandate Gate criteria failing individually (verifying fallback to `AUTHORITARIAN_OVERTIME`), verify mid-run print-then-contract fails via `flags.printTurnsCount > 0`, and verify hard collapse conditions preempt Turn 16 `WON`/`ELECTION_LOST`.

2. **Fast Seeded CI Regression (`src/engine.test.ts`):** Run a deterministic 200-seed holdout smoke simulation across key Tier 1 personas using the committed rebalanced event fixture to assert zero crashes, `0%` loophole wins, `0%` dead seeds, and broad KPI compliance in CI.
3. **Human Playtest Sign-Off Checklist:** Execute 4–5 manual browser playthroughs covering: (a) genuine Sound-Money Mandate (`WON`) attempt, (b) shock-ignoring austerity defeat (`ELECTION_LOST` / `POLITICAL_COUP`), (c) emergency foreign loan → full repayment recovery arc, and (d) Turn 16 Pyrrhic re-election → `AUTHORITARIAN_OVERTIME` collapse, confirming subjective tension, clarity of `Approval +/-N` and Mandate pills, and zero console/Firestore errors.

**Acceptance Criteria:**

- `npm test` and `npm run build` pass cleanly.
- Manual browser playtest confirms all four outcome arcs feel tense, transparent, fair, and replayable.

---

## 5. Out of Scope

- Rebalancing `mvp-first-cut-8y` math or narrative content.
- Exposing raw hidden economic internals (`realCapital`, `timePreference`, `cantillonQueue`, `blackMarketSeverity`) or live tax/print slider approval math during active gameplay.
- Adding a scenario-picker UI, central-bank interest rate lever, discretionary spending slider, or separate Dictatorial Levers panel.
- Preserving or migrating legacy user run documents under `users/*/runs/*`.
