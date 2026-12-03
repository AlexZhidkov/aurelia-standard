Proposal & Scope of Work (v2): fiat-trap-4y Playability Overhaul & Monte Carlo Calibration
1. Proposal Overview & Diagnosis
The current fiat-trap-4y implementation in src/engine.ts establishes a 16-turn Term 1 arc and playable AUTHORITARIAN_OVERTIME, but its mathematical structure creates three playability bottlenecks for human players:
 * The 25% Tax Free-Lunch & Fiscal Snowball: Setting taxRate = 25% currently triggers zero approval penalty (max(0, (taxRate - 25) * 0.5)) while its +1.5 time-preference hit ((25 - 20) * 0.3) is fully cancelled by the Gold Standard's -1.5 bonus. Against a static BASE_UPKEEP = 120, a player collects 250 tax revenue on Turn 1—building a painless cash surplus early.
 * Railroaded Political Attrition vs. Unbounded Print-Spam: Because fiat-trap-4y sets approvalBaseDrift = -1.5, approvalGrowthBonus = 0, and allowWinState = false, sound-money governance earns zero political dividend and cannot achieve genuine re-election, while moneyPrinted buys up to +12 immediate approval (min(12, moneyPrinted / 30)) with no diminishing returns across turns.
 * Opaque Political Feedback & Irreversible Debt: Hiding both current approval and exact policy approval deltas forces players to guess proximity to the 50% election threshold or the 15% coup cliff, while emergency International Bank Loans (+300 foreign debt at 4% quarterly interest) provide no repayment lever even after a fiscal recovery.
This proposal resolves these bottlenecks through simulation-guided calibration across src/engine.ts, the fiat-trap-4y Firestore event catalog, and the Decision Desk UI—while preserving bit-for-bit legacy parity for mvp-first-cut-8y via ScenarioConfig isolation.
2. Core Design Pillars
A. Four-Outcome Turn 16 Architecture (Narrow High-Skill Win Path)
Keep Term 1 a tight, replayable 16-turn arc and reserve Turns 17–32 exclusively for cursed fiat-trap runs. At turn === 16, hard collapse conditions are checked first, and surviving runs branch cleanly:
| Turn 16 Condition (Checked After Hard Collapse Checks) | Status / Transition | Player Arc |
|---|---|---|
| vars.approval < 50 | ELECTION_LOST | Honorable Defeat — High Society Grade (S/A) if sound money and real capital were preserved. |
| vars.approval >= 50 AND all 6 Sound-Money Gate criteria hold | WON | Sound-Money Mandate — Rare, high-skill genuine re-election without collapse. |
| vars.approval >= 50 AND any Sound-Money Gate criterion fails | phase = "AUTHORITARIAN_OVERTIME" (maxTurns = 32) | Pyrrhic Re-election → Road to Serfdom — Escalating decay and dictatorial dilemmas until collapse or Turn 32 REGIME_COLLAPSE. |
| Earlier breach (visibleInflation > 0.5, realCapital < 20, approval < 15, or unfundable budget) | ECONOMIC_COLLAPSE_*, POLITICAL_COUP, or SOVEREIGN_DEFAULT | Term 1 Collapse — Abrupt fiscal, monetary, or political failure. |
Turn 16 Sound-Money Mandate Gate (All 6 Criteria Required — Evaluated Post-Repayment):
 * flags.goldStandardActive === true && flags.goldStandardEverSuspended === false (gold convertibility was never suspended at any point in the run)
 * flags.printTurnsCount === 0 (zero money printing on any turn—closing mid-run print-then-contract loopholes)
 * vars.moneySupply <= config.winMaxMoneySupply (default 1000; zero net monetary expansion)
 * vars.foreignDebt === 0 (no unpaid external debt after Turn 16 repayment)
 * vars.realCapital >= config.winMinRealCapital (default 100; productive capital base preserved or expanded)
 * flags.priceControlsTurnsLeft === 0 && flags.blackMarketSeverity <= config.winMaxBlackMarket (default 5; no active or lingering price-control distortion)
B. Engine Algorithmic Upgrades & Exact Mathematical Specifications (fiat-trap-4y)
All new mechanics are driven strictly by ScenarioConfig parameters. Every equation below reduces bit-for-bit to current src/engine.ts math under SCENARIO_CONFIGS["mvp-first-cut-8y"].
1. Capital-Scaled Dynamic Upkeep (No Hoarding Penalty)
Treasury savings are never penalized; building reserves during calm quarters is explicitly rewarded as shock insurance. To prevent passive late-game budget trivialization while guaranteeing that capital growth remains net-fiscally positive even under low taxation:
 * Input State & Rounding: Evaluated strictly against start-of-turn run.vars.realCapital (before applying the selected Policy Card's realCapital delta) and rounded to an integer via Math.round(...), preventing floating-point drift and ensuring exact parity between projectQuarterlyBudget and resolveTurn.
 * Budget Preview Leakage Fix (fiat-trap-4y): When config.useStartOfTurnCapitalForBudget === true (fiat-trap-4y), projectedTaxRevenue = (run.vars.realCapital * clampedTaxRate) / 10 also uses start-of-turn run.vars.realCapital so selecting between policy cards does not leak hidden deltas.realCapital into the live budget preview (mvp-first-cut-8y keeps effectiveRealCapital for exact parity).
 * Sweep Monotonicity Constraint: upkeepCapitalScale is bounded strictly below the marginal tax yield of the low-tax band (0 < upkeepCapitalScale < 0.1 * minViableTaxRate, capped at <= 0.6 during sweeps) so growing realCapital > 100 always yields positive net fiscal margin ((0.1 * taxRate - upkeepCapitalScale) * ΔrealCapital > 0).
 * Legacy Parity (mvp-first-cut-8y): upkeepCapitalScale = 0 \implies \text{dynamicUpkeep} = 120.
2. Convex Tax Curve (Percentage-Point Scaling, taxRate ∈ [5, 60])
Replaces the flat taxRate <= 25% plateau with continuous, piecewise-smooth curves in raw percentage points:
 * Step 4 (timePreference adjustment):
   
 * Step 5 (approval adjustment):
   
 * Region Behavior (fiat-trap-4y): Low-tax discipline (taxRate < taxLowBonusThreshold, e.g., < 15%) yields a modest approval and time-preference tailwind; friction begins early (taxPainStart ≈ 16–18%, taxTimePrefStart ≈ 16–18%); quadratic pain (taxPainQuadratic > 0) ramps sharply above 30%.
 * Legacy Parity (mvp-first-cut-8y): taxLowBonusThreshold = 0, taxLowApprovalBonusPerPct = 0, taxLowTimePrefBonusPerPct = 0, taxTimePrefStart = 20, taxTimePrefLinear = 0.3, taxTimePrefQuadratic = 0, taxPainStart = 25, taxPainLinear = 0.5, taxPainQuadratic = 0.
3. Earned Sound-Money Dividend
Rewards disciplined sound-money compounding in Step 5 (approval) with a flat per-turn political dividend only when real growth is healthy and inflation stays contained:
 * Rule:
   * If config.soundMoneyApprovalBonus > 0 and flags.goldStandardActive === true and capitalGrowth >= config.soundMoneyMinGrowth and visibleInflation <= config.soundMoneyMaxInflation:
     
   * Else if capitalGrowth > 0:
     
   * Else (capitalGrowth <= 0):
     
 * Legacy Parity (mvp-first-cut-8y): soundMoneyApprovalBonus = 0, approvalGrowthBonus = 2 (reproduces capitalGrowth > 0 ? 2 : -3).
4. Dual-Factor Printing Fatigue (Closing Both Repeat-Spam & Single-Turn Burst Loopholes)
To prevent both multi-turn small-print farming and holding off until Turn 16 for a single massive burst print, fiat-trap-4y uses concave single-turn volume saturation multiplied by irreversible turn-count and cumulative excess-supply fatigue (zero cooldown recovery on non-printing turns):
 * Evaluated in Step 2 before incrementing flags.printTurnsCount and adding moneyPrinted to vars.moneySupply, where priorPrintTurns = flags.printTurnsCount and priorExcessSupply = Math.max(0, vars.moneySupply - 1000):
   
 * After applying vars.approval += printApprovalGain: increment flags.printTurnsCount += 1 and vars.moneySupply += moneyPrinted.
 * Why This Closes Both Loopholes: (1) Even on Turn 16 with priorPrintTurns === 0, a massive single-turn print (moneyPrinted = 500) hits concave exponential saturation (1 - e^-x) and the 0.5 * moneyPrinted self-dilution term in the denominator, strictly capping single-turn burst upside below printApprovalCap; (2) repeated printing turns suffer geometric decay via printTurnAttenuation ∈ (0, 1) plus permanent cumulative excess-supply dilution.
 * Legacy Parity (mvp-first-cut-8y): printFatigueMode: "legacy" preserves Math.min(12, moneyPrinted / 30).
5. Surgical Lever Addition — Repay Foreign Debt & Exact Intra-Turn Execution Order
 * Control & Validation: Visible only when run.vars.foreignDebt > 0. debtRepaid is validated in projectQuarterlyBudget and resolveTurn:
   * Must satisfy 0 <= debtRepaid <= run.vars.foreignDebt.
   * Must be an integer multiple of 50, except if run.vars.foreignDebt is not divisible by 50, repaying the exact full remaining balance (debtRepaid === run.vars.foreignDebt) is always allowed so the player can reach foreignDebt === 0.
   * Mutually exclusive with taking a new loan in the same turn (takeForeignLoan && debtRepaid > 0 throws a validation error / UI disables simultaneous selection).
   * Deducted from projectedEndOfTurnTreasury; cannot push projectedEndOfTurnTreasury < 0. evaluateTurnFundability always evaluates at debtRepaid = 0.
 * Exact Intra-Turn Order of Operations in resolveTurn:
   * Budget Projection & Gate (projectQuarterlyBudget): Compute dynamicUpkeep on start-of-turn run.vars.realCapital and debtInterest = run.vars.foreignDebt * DEBT_QUARTERLY_RATE on start-of-turn (pre-repayment) debt. Subtract debtRepaid from projectedEndOfTurnTreasury. Reject if unfundable or invalid.
   * Card Deltas & Emergency Levers: Apply policy card deltas and emergency actions; if goldStandardActive transitions true → false, latch flags.goldStandardEverSuspended = true irreversibly.
   * Step 1 — Fiscal Settlement: Set vars.treasuryCash = budget.projectedEndOfTurnTreasury and update vars.foreignDebt = Math.max(0, vars.foreignDebt + loanTaken - debtRepaid) (current-quarter 4% interest was charged on pre-repayment debt, so repayment reduces interest starting on Turn t+1, while reduced principal is already reflected before Turn 16 victory checks and finalScore).
   * Step 2 — Cantillon Queue & Printing Fatigue: Apply printApprovalGain, increment flags.printTurnsCount, update vars.moneySupply, enqueue { dueTurn: turn + config.cantillonLagTurns, moneyAdded: moneyPrinted }.
   * Step 3 — Lagged Inflation & Black Market: Compute maturedPrint, rawInflation, visibleInflation, and blackMarketSeverity.
   * Step 4 & 4b — Time Preference, Real Capital & Nominal GDP: Apply convex tax time-preference delta, compute capitalGrowth, update vars.realCapital, vars.priceIndex, and vars.nominalGdp.
   * Step 5 — Political Approval: Apply inflation anger, convex tax approval delta, black-market anger, Sound-Money Dividend / growth delta, and effective base drift; clamp [0, 100].
   * Step 6 — Precedence-Ordered Terminal / Transition Checks:
     * Hard collapses strictly first: visibleInflation > 0.5 (ECONOMIC_COLLAPSE_INFLATION), else vars.realCapital < 20 (ECONOMIC_COLLAPSE_CAPITAL), else vars.approval < 15 (POLITICAL_COUP).
     * Overtime cap: if phase === "AUTHORITARIAN_OVERTIME" && turn >= maxTurns → REGIME_COLLAPSE.
     * Term 1 Election & Gate (turn === config.term1MaxTurns):
       * vars.approval < 50 → ELECTION_LOST.
       * vars.approval >= 50 && config.allowSoundMoneyWin && passesSoundMoneyMandateGate(vars, flags, config) → WON.
       * vars.approval >= 50 && config.overtimeMaxTurns !== null → transition to phase = "AUTHORITARIAN_OVERTIME", maxTurns = config.overtimeMaxTurns.
       * Legacy fallback (config.allowWinState) → WON.
   * Step 7 — Scoring & History: If status !== "ACTIVE", compute finalScore and finalGrade using post-repayment vars.foreignDebt. Append TurnHistoryEntry (including debtRepaid).
C. Shock Economics & Calibrated Hybrid UI Transparency
 * Steeper Shock-Inaction Penalties: Rebalance shock cards in scenarios/fiat-trap-4y/events so "ignore / refuse relief / do nothing" choices inflict steep upfront approval drops (-12 to -18), turning saved Treasury cash into a vital strategic buffer.
 * Visible Approval HUD & Exact Choice Previews:
   * Display exact rounded integer Approval: XX% in the top bar with color-coded warning states (neutral >= 50%, amber 25–49% with heightened Year 4 emphasis, red < 25% danger pulse), while keeping the 15% coup threshold and raw macro numbers hidden.
   * Display exact signed Approval +/-N (formatChoiceApprovalDelta) beside exact Treasury +/-N (formatChoiceTreasuryDelta) on every Policy Card choice.
   * Remove approval labels (MILD_APPROVAL_LOSS_LABELS, "Builds popular mandate", etc.) from formatChoiceSummary so qualitative tags strictly describe hidden macro effects.
 * Diegetic Macro & Mandate-Integrity Cues (Fog-of-War Safe): Keep raw realCapital, timePreference, cantillonQueue, and blackMarketSeverity hidden, while rendering compact qualitative status pills that telegraph both collapse danger and Sound-Money Mandate readiness so disciplined players are never blindsided at Turn 16:
   * Productive Base (realCapital): "Expanding / Intact" (>= 100, Mandate-eligible), "Eroding" (45–99, Mandate impaired), "Contracting Severely" (< 45, collapse danger).
   * Market Integrity (blackMarketSeverity / priceControlsTurnsLeft): "Clear" (<= 5 and no active controls, Mandate-eligible), "Informal Leakage" (6–15, Mandate impaired), "Shelves Strained" (> 15 or active controls, crisis danger).
   * Monetary / Street-Price Pressure: "Stable", "Street Prices Heating Up" (lastInflation > 0.08), "Bullion Thinning" (goldStandardActive && goldReserves < moneySupply * 0.55).
 * Fog-of-War Policy on Budget Projection Numbers: Exact Treasury, Projected Tax Revenue, and Quarterly Upkeep remain visible so players can manage the hard funding gate accurately. While mathematically astute players could estimate realCapital from Projected Tax Revenue / (taxRate / 10), direct macro internals (timePreference, cantillonQueue, blackMarketSeverity, hidden card deltas) remain strictly hidden—and our Tier 2 Partial-Observability Optimizer explicitly tests whether exploiting visible budget inference breaks game balance.
D. Clean-Slate Schema & Data Reset
Backwards compatibility with existing saved runs is explicitly out of scope. Schema updates (GameFlags, TurnDecisionInput, TurnHistoryEntry, ScenarioConfig, firestore.rules) will be authored cleanly with zero legacy shims, and all existing documents under users/*/runs/* will be deleted during Ticket 4 rollout.
3. Three-Tier Monte Carlo Simulation Strategy & Target KPIs
Because src/engine.ts is deterministic TypeScript, balance will be calibrated using a reproducible CLI harness (scripts/simulate.ts + scripts/sweep.ts) backed by a local JSON snapshot of scenarios/fiat-trap-4y/events.
Three-Tier Agent Architecture
 * Tier 1 — Formalized Fog-of-War Human Personas (Procedural Policies): Agents observe only the exact UI observation object (turn, phase, treasuryCash, foreignDebt, goldStandardActive, approval, qualitative regime/Mandate-readiness pills, projected budget totals, and each choice's exact treasuryCash/approval deltas + non-approval summary tags) and are prohibited from algebraically inverting projectedTaxRevenue or dynamicUpkeep. Each persona is defined as an explicit, deterministic parameterized policy (not prose heuristics):
   * Populist Printer: Maximizes approvalDelta - 0.05 * max(0, -treasuryDelta); sets minimum fundable tax rate (capping at 22%); suspends gold & prints to cover shortfalls or whenever approval < 52 after Turn 8.
   * Cautious Sound-Money Player: Never prints or suspends gold unless facing SOVEREIGN_DEFAULT; chooses lowest-cost affordable option unless approvalDelta <= -12 and treasuryCash >= 120; targets taxRate ∈ [16%, 24%] to keep a >= 100 cash buffer; repays 50 debt whenever treasuryCash >= 200.
   * High-Skill Sound-Money Strategist: Maintains a dynamic turn-dependent reserve target (160–220 cash early for shock resilience, tapering in Turns 13–16); solves a single-turn utility score balancing exact approvalDelta, shock-inaction avoidance, low-tax dividend (12–16% during calm surplus turns vs. temporary 22–28% surge only to avoid loans/default), qualitative Mandate-integrity pills, and aggressive debt payoff by Turn 16 (foreignDebt === 0).
   * Election-Year Opportunist: Plays conservatively Turns 1–12, then suspends gold and executes late-term stimulus (Turns 13–16) targeting approval >= 50 at Turn 16.
   * Debt-Kicker: Keeps taxes low (12–16%) and funds deficits primarily via repeated International Bank Loans without timely repayment.
   * Panic Price-Controller: Prints modestly on shocks and activates Enact Price Controls whenever street-price pressure cues appear.
   * Static Set-and-Forget Baselines (Anti-Exploit): Evaluates every constant tax rate t ∈ {10, 15, 20, 25, 30, 35} paired with deterministic choice rules (always cheapest vs. always highest approval).
 * Tier 2 — Partial-Observability Adversarial Optimizer (Restricted-Information Search): An adversarial belief-state / determinized Information-Set Rollout agent restricted strictly to the UI's observation space (permitted to track its own action history and infer realCapital from visible tax/upkeep projections just like a spreadsheet-savvy human, while remaining blind to future card draws and exact hidden card deltas). Verifies whether an optimal human-feasible UI strategy can trivialize fiat-trap-4y or achieve an unintended WON ceiling.
 * Tier 3 — Omniscient Exploit Hunter (Oracle Stress-Test): Inspects full GameRun internals with bounded beam/lookahead search strictly to detect mathematical loopholes (0% non-sound-money wins), establish the theoretical upper bound on WON, and verify 0% deterministically unplayable "dead seeds."
Quantitative Acceptance Bands (Evaluated on 2,000 Out-of-Sample Holdout Seeds per Agent)
| A
