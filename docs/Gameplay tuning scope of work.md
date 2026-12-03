Proposal & Scope of Work: fiat-trap-4y Playability Overhaul & Monte Carlo Calibration
1. Proposal Overview & Diagnosis
The current fiat-trap-4y implementation in src/engine.ts successfully establishes a 16-turn Term 1 arc and playable AUTHORITARIAN_OVERTIME, but its mathematical structure creates three playability bottlenecks for human players:
 * The 25% Tax Free-Lunch & Fiscal Snowball: Setting taxRate = 25% currently triggers zero approval penalty (max(0, (taxRate - 25) * 0.5)) while its +1.5 time-preference hit is cancelled out by the Gold Standard's -1.5 bonus. Against a static BASE_UPKEEP = 120, a player collects 250 tax revenue on Turn 1—building a painless surplus regardless of economic discipline.
 * Railroaded Political Attrition vs. Spiky Print-Spam: Because fiat-trap-4y sets approvalBaseDrift = -1.5, approvalGrowthBonus = 0, and allowWinState = false, prudent sound-money governance has zero political upside and cannot earn re-election, while moneyPrinted buys up to +12 immediate approval per turn with no diminishing returns.
 * Opaque Political Feedback & Irreversible Debt: Hiding both current approval and exact policy approval deltas forces humans to guess how close they are to the 50% election threshold or the 15% coup cliff, while emergency International Bank Loans (+300 foreign debt) offer no repayment mechanism even after a fiscal recovery.
This proposal resolves those issues through simulation-guided calibration across src/engine.ts, the fiat-trap-4y Firestore event catalog, and the Decision Desk UI—while preserving exact legacy parity for mvp-first-cut-8y via ScenarioConfig isolation.
2. Core Design Pillars
A. Four-Outcome Turn 16 Architecture (Narrow High-Skill Win Path)
Keep Term 1 a tight, replayable 16-turn arc and reserve Turns 17–32 exclusively for cursed fiat-trap runs. At turn === 16 (assuming no earlier collapse, coup, or default), outcomes branch cleanly:
| Turn 16 Condition | Status / Transition | Player Arc |
|---|---|---|
| approval < 50 | ELECTION_LOST | Honorable Defeat — High Society Grade (S/A) if sound money & capital were preserved. |
| approval >= 50 AND all 5 Sound-Money Gate criteria hold | WON | Sound-Money Mandate — Rare, high-skill genuine re-election without collapse. |
| approval >= 50 AND any Sound-Money Gate criterion is broken | phase = "AUTHORITARIAN_OVERTIME" (Turns 17–32) | Pyrrhic Re-election → Road to Serfdom — Escalating decay and dictatorial dilemmas until inevitable collapse. |
| Early breach (visibleInflation > 0.5, realCapital < 20, approval < 15, or unfundable budget) | ECONOMIC_COLLAPSE_*, POLITICAL_COUP, or SOVEREIGN_DEFAULT | Term 1 Collapse — Abrupt fiscal, monetary, or political failure. |
Turn 16 Sound-Money Mandate Gate (all 5 required):
 * flags.goldStandardActive === true (never suspended convertibility)
 * vars.moneySupply <= 1000 (zero net monetary debasement)
 * vars.foreignDebt === 0 (no unpaid external debt; any emergency loan was fully repaid)
 * vars.realCapital >= 100 (productive capital base preserved or expanded)
 * flags.priceControlsTurnsLeft === 0 && flags.blackMarketSeverity <= 5 (no active or lingering price-control distortion)
B. Engine Algorithmic Upgrades (fiat-trap-4y Only)
All formula upgrades are gated by ScenarioConfig fields so mvp-first-cut-8y retains bit-for-bit legacy behavior:
 * Dynamic Upkeep (No Hoarding Penalty): Replace flat BASE_UPKEEP = 120 in fiat-trap-4y with modestly capital-scaled state upkeep (e.g., BASE_UPKEEP + max(0, realCapital - 100) * upkeepCapitalScale). Treasury savings are never penalized; building reserves during calm quarters is explicitly rewarded as shock insurance.
 * Convex Tax Curve: Eliminate the flat taxRate <= 25% plateau. Start tax approval and time-preference friction earlier (~16–18%), ramp pain convexly above 30%, and grant a modest approval/capital tailwind for disciplined low taxation (< 15%).
 * Earned Sound-Money Dividend & Printing Fatigue:
   * Sound-Money Dividend: Reward sustained positive capitalGrowth under goldStandardActive === true with a calibrated per-turn approval bonus (replacing approvalGrowthBonus: 0), making the narrow Turn 16 WON path earnable through disciplined compounding.
   * Printing Fatigue: Track repeated money printing explicitly (e.g., flags.printTurnsCount and/or cumulative excess money supply) so each subsequent printing turn delivers steeply diminishing short-term approval gains—closing print-spam loopholes.
 * Surgical Lever Addition — Repay Foreign Debt: Add a step-of-50 debt repayment control visible only when vars.foreignDebt > 0, validated inside projectQuarterlyBudget so repayments cannot push projectedEndOfTurnTreasury < 0. Repaying debt cuts future 4% quarterly interest, boosts finalScore, and restores Turn 16 WON eligibility once foreignDebt === 0, with no artificial immediate approval bonus.
C. Shock Economics & Calibrated UI Transparency
 * Steeper Shock-Inaction Penalties: Rebalance shock cards in scenarios/fiat-trap-4y/events so "ignore / refuse relief / do nothing" choices inflict steep upfront approval drops (e.g., -12 to -18), turning saved Treasury cash into a vital strategic asset.
 * Visible Approval HUD & Exact Choice Previews:
   * Display exact integer Approval: XX% in the top bar with color-coded warning states (amber when < 50% approaching Turn 16; red when < 25% nearing the 15% coup cliff).
   * Show exact signed Approval +/-N right beside exact Treasury +/-N on every Policy Card choice so trade-offs—especially ignoring shocks—are transparent and fair.
   * Deduplicate qualitative approval labels (MILD_APPROVAL_LOSS_LABELS, "Builds popular mandate", etc.) out of formatChoiceSummary so qualitative tags strictly describe hidden economic variables (realCapital, timePreference, goldReserves, blackMarketSeverity, growth penalties).
 * Preserved Macro Fog-of-War & Diegetic Danger Cues: Keep realCapital, timePreference, cantillonQueue, blackMarketSeverity, and the exact 15% coup cliff hidden during active play; add diegetic qualitative trend/warning signals (e.g., street prices heating up, shelves straining, gold reserves thinning) so collapses feel telegraphed rather than arbitrary.
D. Clean-Slate Schema & Data Reset
Backwards compatibility with existing saved runs is explicitly out of scope. Schema updates (GameFlags, TurnDecisionInput, TurnHistoryEntry, ScenarioConfig, firestore.rules) will be designed cleanly without legacy shims, and all existing player run documents under users/*/runs/* will be deleted as part of rollout.
3. Monte Carlo Simulation Strategy & Target KPIs
Because src/engine.ts is deterministic TypeScript, balance will be validated quantitatively using a two-stage CLI harness (scripts/simulate.ts + scripts/sweep.ts) backed by a local JSON snapshot exported from scenarios/fiat-trap-4y/events.
Agent Observability Tiers
 * Fog-of-War Human Personas (1:1 with Updated UI): Observe only turn, phase, treasuryCash, foreignDebt, goldStandardActive, exact vars.approval, regime/briefing cues, and each choice's exact treasuryCash & approval deltas plus non-approval qualitative tags. Strictly blind to realCapital, timePreference, cantillonQueue, blackMarketSeverity, and hidden card deltas.
 * Omniscient Exploit Hunter: Reads full GameRun state and runs greedy/beam lookahead strictly to discover degenerate loops, verify no static exploit exists, and confirm the theoretical WON ceiling remains tightly bounded.
Quantitative Acceptance Bands (≥ 1,000 Seeded Runs per Persona)
| Agent / Persona | Strategy Profile | Target Outcome Band |
|---|---|---|
| Populist Printer (Fog-of-War) | Chases positive approval choices; suspends gold / prints when cash is tight or polls dip. | 75–95% Term 1 or Overtime collapse; 0% Sound-Money WON. |
| Cautious Sound-Money Player (Fog-of-War) | Never prints; moderate taxes; avoids debt when possible; reacts defensively to shocks. | 60–80% Honorable Defeat (Grade A/S); 5–15% Sound-Money WON; < 15% Term 1 collapse/default. |
| High-Skill Sound-Money Strategist (Fog-of-War) | Builds cash buffer during calm quarters, manages convex tax bands tightly, funds high-penalty shocks, uses & repays emergency loans cleanly. | 20–40% Sound-Money WON; remaining runs largely nail-biter Honorable Defeats (42 <= approval <= 49 at Turn 16). |
| Election-Year Opportunist / Debt-Kicker / Panic Price-Controller (Fog-of-War) | Late-term stimulus, serial foreign borrowing, or price-control abuse. | Distinct failure signatures: Opportunist frequently hits AUTHORITARIAN_OVERTIME; Debt-Kicker hits DEBT_SQUEEZE/SOVEREIGN_DEFAULT; Price-Controller triggers EMPTY_SHELVES. |
| Static Set-and-Forget Bot (Anti-Exploit) | Fixed tax rate (any constant 5–60%) + deterministic choice index (always cheapest or highest approval). | ≤ 10% Sound-Money WON; cannot sustain an unbreakable Treasury snowball. |
| Omniscient Exploit Hunter (Oracle) | Beam/lookahead optimizer with full state visibility. | 0% loophole wins (never wins after printing/breaking gold); documents upper bound on WON rate and exposes any strictly dominated cards. |
| Global Pacing & Card Health | Measured across all non-reckless Fog-of-War runs. | < 10% sudden deaths before Turn 8; ≥ 30% of turns present non-obvious card/tax trade-offs (zero strictly dominated routine/shock choices). |
4. Ticketed Scope of Work
Execute tickets sequentially (Ticket 1 → Ticket 2 → Ticket 3 → Ticket 4 → Ticket 5 → Ticket 6). Implementation is deferred to separate execution sessions.
Ticket 1: Event Catalog Snapshot & Stage 1 Baseline Simulation Harness
Dependencies: None
Key Files / Paths:
 * scripts/exportEvents.ts (new)
 * scripts/fixtures/fiat-trap-4y-events.json (generated fixture)
 * scripts/simulate.ts (new)
 * package.json (add sim:export, sim:baseline scripts)
Goal: Export the live scenarios/fiat-trap-4y/events catalog to a deterministic local fixture and run 1,000+ seeded Monte Carlo playthroughs per persona against the unmodified src/engine.ts to establish an objective baseline before changing any math.
Deliverables:
 * Event Snapshot Exporter (scripts/exportEvents.ts): Uses Firebase Admin SDK (no committed credentials) to dump all scenarios/fiat-trap-4y/events documents into scripts/fixtures/fiat-trap-4y-events.json, sorted deterministically by ID. Include a synthetic fallback deck generator only if local credentials are unavailable in CI.
 * Deterministic RNG & Turn Runner (scripts/simulate.ts): Runs complete games directly against createInitialRunState, determineNextEventKind, evaluateTurnFundability, resolveTurn, and resolveSovereignDefault using seeded PRNGs so every run is 100% reproducible.
 * Two-Tier Agent Suite:
   * Implement the Fog-of-War observation wrapper (exposing turn, phase, treasuryCash, foreignDebt, goldStandardActive, approval, regime, and choice treasuryCash/approval deltas + non-approval summary tags) and all 6 human personas plus Static Set-and-Forget baselines.
   * Implement the Omniscient Exploit Hunter (beam/lookahead search with full state inspection).
 * Stage 1 Baseline Report: Output JSON + Markdown summary capturing outcome distributions, average collapse turn, Turn 16 approval histogram, final Society Grade spread, Treasury trajectory percentiles (p10/p50/p90), and per-card choice pick rates (flagging strictly dominated choices).
Acceptance Criteria:
 * Running npm run sim:baseline executes ≥ 1,000 seeded runs per persona in under 15 seconds with zero crashes or unhandled InsufficientTreasuryError / ForeignLoanUnavailableError exceptions.
 * Baseline report quantitatively documents the 25% tax snowball, 0% genuine win rate, and any dominated cards in the existing fiat-trap-4y event pool.
Ticket 2: fiat-trap-4y Algorithmic Upgrades, Debt Repayment & Turn 16 Win Gate
Dependencies: Ticket 1
Key Files / Paths:
 * src/types.ts
 * src/engine.ts
Goal: Implement the four structural fiat-trap-4y improvements cleanly behind ScenarioConfig while keeping mvp-first-cut-8y mathematically identical.
Deliverables:
 * Clean Type & Config Extensions (src/types.ts):
   * Extend ScenarioConfig with fiat-trap-4y parameters (with legacy-equivalent defaults on mvp-first-cut-8y):
     * Dynamic upkeep slope (upkeepCapitalScale, upkeepBaseCapital)
     * Convex tax curve parameters (taxFreeThreshold, taxLowBonusRate, taxPainLinear, taxPainQuadratic, taxTimePrefStart)
     * Sound-money dividend (soundMoneyApprovalBonus, soundMoneyMinGrowth) and printing fatigue (printFatigueDecay, printApprovalCap)
     * Turn 16 Sound-Money Mandate toggle (allowSoundMoneyWin: boolean) and thresholds (winMinRealCapital, winMaxMoneySupply, winMaxBlackMarket)
   * Add printTurnsCount: number to GameFlags (initialized to 0).
   * Add debtRepaid: number to TurnDecisionInput (or inside QuarterlyBudgetInput) and TurnHistoryEntry.
 * Engine Formulas (src/engine.ts):
   * Dynamic Upkeep: Compute quarterly upkeep inside projectQuarterlyBudget using ScenarioConfig so both the UI budget preview and resolveTurn stay identical (mvp-first-cut-8y stays fixed at 120).
   * Repay Foreign Debt: Validate debtRepaid (non-negative multiple of 50, capped at run.vars.foreignDebt), subtract it from projectedEndOfTurnTreasury in projectQuarterlyBudget (enforcing isFunded), and deduct it from vars.foreignDebt in resolveTurn. Update evaluateTurnFundability to always evaluate fundability at debtRepaid = 0.
   * Convex Tax Curve: Update Step 4 (timePreference) and Step 5 (approval) in resolveTurn to apply the config-driven convex tax curve for fiat-trap-4y while keeping the exact legacy linear piecewise formula for mvp-first-cut-8y.
   * Sound-Money Dividend & Printing Fatigue: Increment flags.printTurnsCount whenever moneyPrinted > 0, scaling immediate print-approval gain down monotonically on repeated prints. Grant the Sound-Money approval dividend when goldStandardActive === true, capitalGrowth >= soundMoneyMinGrowth, and visibleInflation stays contained.
   * Turn 16 Win Gate: At turn === config.term1MaxTurns with approval >= 50 in fiat-trap-4y, check all five Sound-Money Mandate criteria. Transition to status = "WON" if all hold; otherwise enter phase = "AUTHORITARIAN_OVERTIME".
 * Choice Summary Helpers (src/engine.ts):
   * Add formatChoiceApprovalDelta(deltas: PolicyDeltas): string (e.g., Approval +6, Approval -15, Approval 0) alongside formatChoiceTreasuryDelta.
   * Remove approval entries from formatChoiceSummary so qualitative tags never duplicate the numeric approval badge.
Acceptance Criteria:
 * All existing mvp-first-cut-8y unit tests pass with zero numeric drift.
 * projectQuarterlyBudget accurately rejects any debtRepaid that would push Treasury negative or exceed vars.foreignDebt.
 * Turn 16 cleanly produces ELECTION_LOST, WON, or AUTHORITARIAN_OVERTIME across all five gate edge cases.
Ticket 3: Stage 2 Parameter & Event-Delta Sweep + Calibration Report
Dependencies: Ticket 1, Ticket 2
Key Files / Paths:
 * scripts/sweep.ts (new)
 * scripts/fixtures/fiat-trap-4y-events.rebalanced.json (generated candidate)
 * docs/fiat-trap-4y-balance-report.md (deliverable report)
 * src/engine.ts (lock winning SCENARIO_CONFIGS["fiat-trap-4y"] values)
Goal: Run systematic parameter sweeps and event-delta audits against the KPI bands in Section 3 to select mathematically verified constants and shock-inaction deltas—eliminating guesswork.
Deliverables:
 * Event-Card Audit: Analyze Stage 1 + Ticket 2 telemetry across every card in fiat-trap-4y-events.json to flag:
   * Shock cards whose "ignore / refuse relief" choice has too mild an approval drop (> -10), proposing calibrated -12 to -18 deltas.
   * Routine/shock cards with strictly dominated choices (picked < 5% or > 95% across personas) or unpayable early-game spikes.
 * Multi-Objective Parameter Sweep (scripts/sweep.ts): Sweep candidate fiat-trap-4y ScenarioConfig vectors (upkeep slope, tax convexity, sound-money dividend, printing fatigue, base drift) over the rebalanced event fixture, scoring each candidate strictly against all Section 3 KPI bands.
 * Before vs. After Calibration Report (docs/fiat-trap-4y-balance-report.md): Document the winning parameter vector, exact per-card delta diffs, full persona outcome tables (baseline vs. tuned), Turn 16 approval distributions, Omniscient Exploit Hunter findings, and confirmation of zero exploitable set-and-forget strategies.
 * Lock Constants: Commit the winning SCENARIO_CONFIGS["fiat-trap-4y"] values into src/engine.ts.
Acceptance Criteria:
 * Winning parameter set + rebalanced event fixture satisfies 100% of Section 3 KPI bands across ≥ 1,000 seeded runs per persona.
 * Omniscient Exploit Hunter confirms zero loophole WON outcomes and zero unbreakable fiscal snowballs.
Ticket 4: Firestore Event Rebalancing, Rules Update & Clean-Slate Data Wipe
Dependencies: Ticket 2, Ticket 3
Key Files / Paths:
 * firestore.rules (must be authored/updated by the firestore-rules-author subagent per repo convention)
 * One-off admin sync & wipe script (temporary / scratch; never commit credentials)
 * Firestore collections: scenarios/fiat-trap-4y/events, scenarios/fiat-trap-4y/briefings, users/{uid}/runs/{runId}
Goal: Apply the calibrated event deltas and targeted briefing additions to Firestore, update security rules for the clean schema, and delete all old player runs.
Deliverables:
 * Update scenarios/fiat-trap-4y/events: Seed the calibrated event deltas from Ticket 3—specifically enforcing steep -12 to -18 approval drops on shock-inaction choices and fixing any dominated routine cards—while ensuring every choice's summary matches the deduplicated non-approval format.
 * Targeted Briefing Additions (scenarios/fiat-trap-4y/briefings): Add or refine targeted danger-state briefings if telemetry identifies thin pools under tight_budget or severe_crisis regimes. Keep top-level content_concepts untouched.
 * Update firestore.rules: Delegate to firestore-rules-author subagent to validate the new clean schema fields (flags.printTurnsCount, history[].debtRepaid, WON allowed as terminal status for fiat-trap-4y, etc.) without legacy backwards-compatibility branches.
 * Delete All Old Player Data: Execute an audited batch deletion of all existing documents under users/{uid}/runs/{runId} (leaving scenarios/* and content_concepts/* intact).
Acceptance Criteria:
 * Zero documents remain under users/*/runs/*.
 * Live scenarios/fiat-trap-4y/events matches fiat-trap-4y-events.rebalanced.json 1:1.
 * Updated firestore.rules deploys cleanly and passes rules validation.
Ticket 5: UI Transparency, Repay Foreign Debt Control & Four-Path Post-Mortem
Dependencies: Ticket 2, Ticket 4
Key Files / Paths:
 * src/main.ts
 * src/styles.css
 * src/postMortemChart.ts
Goal: Surface exact Approval polling and choice deltas, add the Repay Foreign Debt control, provide diegetic macro danger cues, and render all four fiat-trap-4y Post-Mortem verdicts cleanly.
Deliverables:
 * Top Bar Approval HUD (src/main.ts, src/styles.css):
   * Render exact rounded integer Approval: XX% in the main header.
   * Apply semantic visual states: neutral/healthy (>= 50%), amber election warning (25–49%, heightened emphasis in Year 4), and red coup-danger pulse (< 25%)—without exposing the exact 15% coup cutoff or raw macro internals (realCapital, timePreference, cantillonQueue).
   * Add compact diegetic trend/status pills driven by classifyRegime and safe qualitative flags (e.g., Street Prices Rising, Shelves Strained, Bullion Thinning) to telegraph imminent collapse cliffs.
 * Policy Card Choice Badges (src/main.ts):
   * Display exact signed Approval +/-N (formatChoiceApprovalDelta) next to Treasury +/-N (formatChoiceTreasuryDelta) on every choice button.
   * Render formatChoiceSummary strictly for hidden economic effects (no duplicated approval text).
 * Repay Foreign Debt Control (src/main.ts, src/styles.css):
   * Render a clean stepper/slider (0 to vars.foreignDebt in increments of 50) on the Decision Desk only when vars.foreignDebt > 0.
   * Wire live updates into projectQuarterly
