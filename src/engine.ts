import type {
  ConceptTag,
  CrisisType,
  EconomicVars,
  EventKind,
  GameFlags,
  GameRun,
  GameStatus,
  PolicyChoice,
  PolicyDeltas,
  RegimeKey,
  ScenarioConfig,
  ScenarioId,
  SocietyGrade,
  TurnDecisionInput,
  TurnHistoryEntry,
} from "./types.ts";

export const MAX_TURNS = 32;
export const BASE_UPKEEP = 120;
export const FOREIGN_LOAN_AMOUNT = 300;
export const FOREIGN_LOAN_INTEREST_CUTOFF_RATIO = 0.5;
export const DEBT_QUARTERLY_RATE = 0.04;
export const NOMINAL_GDP_CAPITAL_SCALE = 10;
export const NOMINAL_GDP_STIMULUS_WEIGHT = 0.5;

export function getNominalGdp(snapshot: { nominalGdp?: number; realCapital: number }): number {
  return snapshot.nominalGdp ?? snapshot.realCapital * NOMINAL_GDP_CAPITAL_SCALE;
}

export const SCENARIO_CONFIGS: Record<ScenarioId, ScenarioConfig> = {
  "mvp-first-cut-8y": {
    id: "mvp-first-cut-8y",
    term1MaxTurns: 32,
    overtimeMaxTurns: null,
    cantillonLagTurns: 3,
    shockIntervalMin: 4,
    shockIntervalMax: 6,
    rawInflationPrintMultiplier: 1.8,
    rawInflationBackingPenalty: 0.15,
    timePreferenceInflationScale: 40,
    capitalGrowthFactor: 0.15,
    approvalInflationScale: 60,
    approvalGrowthBonus: 2,
    approvalBaseDrift: 0,
    overtimeDecayEscalation: 0,
    allowWinState: true,
  },
  "fiat-trap-4y": {
    id: "fiat-trap-4y",
    term1MaxTurns: 16,
    overtimeMaxTurns: 32,
    cantillonLagTurns: 2,
    shockIntervalMin: 2,
    shockIntervalMax: 3,
    rawInflationPrintMultiplier: 2.2,
    rawInflationBackingPenalty: 0.2,
    timePreferenceInflationScale: 50,
    capitalGrowthFactor: 0.18,
    approvalInflationScale: 70,
    approvalGrowthBonus: 0,
    approvalBaseDrift: -1.5,
    overtimeDecayEscalation: 0.03,
    allowWinState: false,
  },
};

export function getScenarioConfig(scenarioId: ScenarioId): ScenarioConfig {
  return SCENARIO_CONFIGS[scenarioId];
}

function nextShockInterval(config: ScenarioConfig, rng: () => number): number {
  const span = config.shockIntervalMax - config.shockIntervalMin + 1;
  return config.shockIntervalMin + Math.floor(rng() * span);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function createInitialRunState(
  id: string,
  scenarioId: ScenarioId = "fiat-trap-4y",
  rng: () => number = Math.random,
  now: number = Date.now(),
): GameRun {
  const config = getScenarioConfig(scenarioId);
  const nextShockTurn = nextShockInterval(config, rng);

  return {
    id,
    scenarioId,
    phase: "TERM_1",
    turn: 1,
    maxTurns: config.term1MaxTurns,
    status: "ACTIVE",
    endReason: null,
    finalScore: null,
    finalGrade: null,
    vars: {
      goldReserves: 1000,
      moneySupply: 1000,
      realCapital: 100,
      timePreference: 20,
      foreignDebt: 0,
      approval: 60,
      treasuryCash: 150,
      priceIndex: 1,
      nominalGdp: 1000,
    },
    flags: {
      goldStandardActive: true,
      priceControlsTurnsLeft: 0,
      blackMarketSeverity: 0,
      capitalGrowthPenaltyTurns: 0,
      pressCensoredTurns: 0,
    },
    cantillonQueue: [],
    shocks: {
      nextShockTurn,
      usedShockIds: [],
    },
    usedRoutineIds: [],
    usedBriefingIds: [],
    history: [
      {
        turn: 1,
        decisionTitle: "Inauguration Baseline",
        taxRate: 15,
        moneyPrinted: 0,
        loanTaken: 0,
        taxRevenue: 150,
        inflationRate: 0,
        realCapital: 100,
        nominalGdp: 1000,
        moneySupply: 1000,
        approval: 60,
        treasuryCash: 150,
        foreignDebt: 0,
        goldStandardActive: true,
        conceptTags: [],
      },
    ],
    currentEvent: null,
    currentBriefings: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function getLastVisibleInflation(run: GameRun): number {
  if (run.history.length === 0) return 0;
  return run.history[run.history.length - 1].inflationRate;
}

export function getLastTaxRevenue(run: GameRun): number {
  if (run.history.length === 0) return 150;
  return run.history[run.history.length - 1].taxRevenue;
}

export function getMaxMoneyPrint(vars: EconomicVars, flags: GameFlags): number {
  if (!flags.goldStandardActive) {
    return 500;
  }
  const headroom = Math.floor(vars.goldReserves - vars.moneySupply);
  return clamp(headroom, 0, 500);
}

export interface QuarterlyBudgetInput {
  choiceDeltas?: PolicyDeltas;
  taxRate: number;
  moneyPrinted: number;
  suspendGold?: boolean;
  takeForeignLoan?: boolean;
}

export interface QuarterlyBudgetProjection {
  currentTreasuryCash: number;
  projectedTaxRevenue: number;
  fixedUpkeep: number;
  debtInterest: number;
  policyDelta: number;
  quantitativeEasing: number;
  internationalBankLoan: number;
  foreignLoanAvailable: boolean;
  projectedEndOfTurnTreasury: number;
  shortfall: number;
  isFunded: boolean;
  clampedTaxRate: number;
  maxMoneyPrint: number;
}

export interface TurnFundability {
  isFundable: boolean;
  bestPossibleTreasury: number;
  bestChoiceId: string | null;
  bestBudget: QuarterlyBudgetProjection;
}

export class InsufficientTreasuryError extends Error {
  readonly projectedTreasury: number;
  readonly shortfall: number;

  constructor(projectedTreasury: number, shortfall: number) {
    super(
      `Projected end-of-turn Treasury (${projectedTreasury.toFixed(1)}) is below 0; shortfall is ${shortfall.toFixed(1)}.`,
    );
    this.name = "InsufficientTreasuryError";
    this.projectedTreasury = projectedTreasury;
    this.shortfall = shortfall;
  }
}

export class ForeignLoanUnavailableError extends Error {
  readonly debtInterest: number;
  readonly projectedTaxRevenue: number;

  constructor(debtInterest: number, projectedTaxRevenue: number) {
    super(
      `International Bank Loan is unavailable: quarterly debt interest (${debtInterest.toFixed(1)}) is at least 50% of projected tax revenue (${projectedTaxRevenue.toFixed(1)}).`,
    );
    this.name = "ForeignLoanUnavailableError";
    this.debtInterest = debtInterest;
    this.projectedTaxRevenue = projectedTaxRevenue;
  }
}

/**
 * Returns true when foreign creditors will still extend a new International Bank Loan
 * (quarterly debt interest is strictly below 50% of projected tax revenue, or debt interest is 0).
 */
export function isForeignLoanAvailable(
  debtInterest: number,
  projectedTaxRevenue: number,
): boolean {
  if (debtInterest <= 0) {
    return true;
  }
  return debtInterest < projectedTaxRevenue * FOREIGN_LOAN_INTEREST_CUTOFF_RATIO - 1e-9;
}

/**
 * Projects the Republic's quarterly Treasury balance and funding gate status
 * for a candidate policy choice and Policy Lever configuration.
 */
export function projectQuarterlyBudget(
  run: GameRun,
  input: QuarterlyBudgetInput,
): QuarterlyBudgetProjection {
  const deltas = input.choiceDeltas ?? {};
  const effectiveRealCapital = Math.max(0, run.vars.realCapital + (deltas.realCapital ?? 0));
  const effectiveGoldReserves = Math.max(0, run.vars.goldReserves + (deltas.goldReserves ?? 0));
  const effectiveGoldStandardActive =
    run.flags.goldStandardActive && !deltas.suspendGold && !input.suspendGold;

  const clampedTaxRate = clamp(Math.round(input.taxRate), 5, 60);
  const maxMoneyPrint = getMaxMoneyPrint(
    { ...run.vars, goldReserves: effectiveGoldReserves },
    { ...run.flags, goldStandardActive: effectiveGoldStandardActive },
  );
  const quantitativeEasing = clamp(Math.round(input.moneyPrinted), 0, maxMoneyPrint);

  const currentTreasuryCash = run.vars.treasuryCash;
  const projectedTaxRevenue = (effectiveRealCapital * clampedTaxRate) / 10;
  const fixedUpkeep = BASE_UPKEEP;
  const debtInterest = run.vars.foreignDebt * DEBT_QUARTERLY_RATE;
  const foreignLoanAvailable = isForeignLoanAvailable(debtInterest, projectedTaxRevenue);
  const internationalBankLoan =
    input.takeForeignLoan && foreignLoanAvailable ? FOREIGN_LOAN_AMOUNT : 0;
  const policyDelta = deltas.treasuryCash ?? 0;

  const rawProjected =
    currentTreasuryCash +
    projectedTaxRevenue +
    policyDelta +
    quantitativeEasing +
    internationalBankLoan -
    fixedUpkeep -
    debtInterest;
  const projectedEndOfTurnTreasury = Math.abs(rawProjected) < 1e-9 ? 0 : rawProjected;
  const isFunded = projectedEndOfTurnTreasury >= 0;
  const shortfall = isFunded ? 0 : -projectedEndOfTurnTreasury;

  return {
    currentTreasuryCash,
    projectedTaxRevenue,
    fixedUpkeep,
    debtInterest,
    policyDelta,
    quantitativeEasing,
    internationalBankLoan,
    foreignLoanAvailable,
    projectedEndOfTurnTreasury,
    shortfall,
    isFunded,
    clampedTaxRate,
    maxMoneyPrint,
  };
}

/**
 * Evaluates whether any valid combination of policy choice, maximum 60% Tax Rate,
 * Quantitative Easing, and eligible International Bank Loan can yield Treasury >= 0.
 */
export function evaluateTurnFundability(
  run: GameRun,
  choices: readonly PolicyChoice[] = run.currentEvent?.choices ?? [],
): TurnFundability {
  if (choices.length === 0) {
    const bestBudget = projectQuarterlyBudget(run, {
      taxRate: 60,
      moneyPrinted: 500,
      suspendGold: true,
      takeForeignLoan: true,
    });
    return {
      isFundable: bestBudget.isFunded,
      bestPossibleTreasury: bestBudget.projectedEndOfTurnTreasury,
      bestChoiceId: null,
      bestBudget,
    };
  }

  let bestChoiceId: string | null = null;
  let bestBudget: QuarterlyBudgetProjection | null = null;

  for (const choice of choices) {
    const candidate = projectQuarterlyBudget(run, {
      choiceDeltas: choice.deltas,
      taxRate: 60,
      moneyPrinted: 500,
      suspendGold: true,
      takeForeignLoan: true,
    });
    if (
      bestBudget === null ||
      candidate.projectedEndOfTurnTreasury > bestBudget.projectedEndOfTurnTreasury
    ) {
      bestBudget = candidate;
      bestChoiceId = choice.id;
    }
  }

  return {
    isFundable: bestBudget!.isFunded,
    bestPossibleTreasury: bestBudget!.projectedEndOfTurnTreasury,
    bestChoiceId,
    bestBudget: bestBudget!,
  };
}

export function computeSocietyGrade(score: number): SocietyGrade {
  if (score >= 110) return "S";
  if (score >= 90) return "A";
  if (score >= 75) return "B";
  if (score >= 60) return "C";
  if (score >= 45) return "D";
  return "F";
}

export function computeFinalScore(vars: EconomicVars, flags: GameFlags): number {
  const soundMoneyScore =
    (flags.goldStandardActive ? 40 : 0) +
    Math.max(0, 60 - Math.max(0, vars.moneySupply - 1000) / 50);

  return vars.realCapital * 0.6 + soundMoneyScore * 0.4 - vars.foreignDebt / 50;
}

export function resolveTurn(
  run: GameRun,
  decision: TurnDecisionInput,
  now: number = Date.now(),
): GameRun {
  if (run.status !== "ACTIVE") {
    return run;
  }

  const budget = projectQuarterlyBudget(run, {
    choiceDeltas: decision.choiceDeltas,
    taxRate: decision.taxRate,
    moneyPrinted: decision.moneyPrinted,
    suspendGold: decision.emergencyActions.suspendGold,
    takeForeignLoan: decision.emergencyActions.takeForeignLoan,
  });
  if (decision.emergencyActions.takeForeignLoan && !budget.foreignLoanAvailable) {
    throw new ForeignLoanUnavailableError(budget.debtInterest, budget.projectedTaxRevenue);
  }
  if (!budget.isFunded) {
    throw new InsufficientTreasuryError(budget.projectedEndOfTurnTreasury, budget.shortfall);
  }

  const config = getScenarioConfig(run.scenarioId);
  const turn = run.turn;
  let phase = run.phase;
  let maxTurns = run.maxTurns;
  const vars: EconomicVars = { ...run.vars };
  const flags: GameFlags = { ...run.flags };
  const tags = new Set<ConceptTag>();

  // Apply Policy Card choice deltas (treasuryCash is applied via budget.projectedEndOfTurnTreasury)
  const deltas = decision.choiceDeltas;
  if (deltas.approval) vars.approval += deltas.approval;
  if (deltas.realCapital) vars.realCapital = Math.max(0, vars.realCapital + deltas.realCapital);
  if (deltas.goldReserves) vars.goldReserves = Math.max(0, vars.goldReserves + deltas.goldReserves);
  if (deltas.timePreference) vars.timePreference = clamp(vars.timePreference + deltas.timePreference, 5, 100);
  if (deltas.blackMarketSeverity) {
    flags.blackMarketSeverity = Math.max(0, flags.blackMarketSeverity + deltas.blackMarketSeverity);
  }
  if (deltas.capitalGrowthPenaltyTurns) {
    flags.capitalGrowthPenaltyTurns = Math.max(
      flags.capitalGrowthPenaltyTurns,
      deltas.capitalGrowthPenaltyTurns,
    );
  }
  if (deltas.suspendGold && flags.goldStandardActive) {
    flags.goldStandardActive = false;
    tags.add("FIAT_TRANSITION");
  }
  if (deltas.pressCensoredTurns && deltas.pressCensoredTurns > 0) {
    flags.pressCensoredTurns = Math.max(
      flags.pressCensoredTurns ?? 0,
      deltas.pressCensoredTurns,
    );
  }
  if (decision.choiceConceptTag) {
    tags.add(decision.choiceConceptTag);
  }

  if (decision.emergencyActions.suspendGold && flags.goldStandardActive) {
    flags.goldStandardActive = false;
    tags.add("FIAT_TRANSITION");
  }

  // Apply standing Policy Levers
  const loanTaken = budget.internationalBankLoan;
  if (loanTaken > 0) {
    tags.add("DEBT_SLAVERY");
  }
  if (decision.emergencyActions.enactPriceControls && flags.priceControlsTurnsLeft === 0) {
    flags.priceControlsTurnsLeft = 2;
    tags.add("PRICE_CONTROLS");
  }

  const taxRate = budget.clampedTaxRate;
  const moneyPrinted = budget.quantitativeEasing;

  // Step 1: Fiscal Collection & Debt Service
  const taxRevenue = budget.projectedTaxRevenue;
  const debtInterest = budget.debtInterest;
  vars.treasuryCash = budget.projectedEndOfTurnTreasury;
  vars.foreignDebt += loanTaken;

  if (vars.foreignDebt > 0 && debtInterest > taxRevenue * 0.5) {
    tags.add("DEBT_SLAVERY");
  }

  // Step 2: Cantillon Delay Queue
  const queue = run.cantillonQueue.map((item) => ({ ...item }));
  if (moneyPrinted > 0) {
    vars.moneySupply += moneyPrinted;
    queue.push({ dueTurn: turn + config.cantillonLagTurns, moneyAdded: moneyPrinted });
    vars.approval += Math.min(12, moneyPrinted / 30);
    tags.add("CANTILLON_EFFECT");
  }

  // Step 3: Lagged Inflation Calculation
  let maturedPrint = 0;
  const remainingQueue = [];
  for (const entry of queue) {
    if (entry.dueTurn === turn) {
      maturedPrint += entry.moneyAdded;
    } else {
      remainingQueue.push(entry);
    }
  }

  const overtimeTurns =
    phase === "AUTHORITARIAN_OVERTIME"
      ? Math.max(1, turn - config.term1MaxTurns)
      : 0;
  const overtimeInflationDecay = overtimeTurns * config.overtimeDecayEscalation;

  const backingRatio = vars.moneySupply > 0 ? vars.goldReserves / vars.moneySupply : 1;
  const rawInflation =
    (vars.moneySupply > 0 ? (maturedPrint / vars.moneySupply) * config.rawInflationPrintMultiplier : 0) +
    Math.max(0, (1 - backingRatio) * config.rawInflationBackingPenalty) +
    overtimeInflationDecay;

  let visibleInflation: number;
  if (flags.priceControlsTurnsLeft > 0) {
    visibleInflation = 0.02;
    flags.blackMarketSeverity += rawInflation * 100;
    flags.priceControlsTurnsLeft -= 1;
    tags.add("PRICE_CONTROLS");
  } else {
    visibleInflation = rawInflation + flags.blackMarketSeverity * 0.005;
    flags.blackMarketSeverity = Math.max(0, flags.blackMarketSeverity - 10);
  }

  if (maturedPrint > 0 && visibleInflation > 0.08) {
    tags.add("CANTILLON_EFFECT");
  }

  // Step 4: Time Preference & Real Capital (Austrian Core)
  vars.timePreference = clamp(
    vars.timePreference +
      visibleInflation * config.timePreferenceInflationScale +
      Math.max(0, (taxRate - 20) * 0.3) -
      (flags.goldStandardActive ? 1.5 : 0),
    5,
    100,
  );

  const tradePenalty = flags.capitalGrowthPenaltyTurns > 0 ? 1.5 : 0;
  if (flags.capitalGrowthPenaltyTurns > 0) {
    flags.capitalGrowthPenaltyTurns -= 1;
  }

  const overtimeCapitalDrag =
    overtimeTurns > 0 && config.overtimeDecayEscalation > 0 ? overtimeTurns * 0.35 : 0;

  const capitalGrowth =
    (35 - vars.timePreference) * config.capitalGrowthFactor -
    flags.blackMarketSeverity * 0.08 -
    tradePenalty -
    overtimeCapitalDrag;
  vars.realCapital = Math.max(0, vars.realCapital + capitalGrowth);

  if (capitalGrowth < 0) {
    tags.add("TIME_PREFERENCE");
  }

  // Step 4b: Nominal GDP (headline output in current money terms)
  const prevPriceIndex = vars.priceIndex ?? 1;
  vars.priceIndex = prevPriceIndex * (1 + Math.max(0, visibleInflation));
  const pendingStimulus = remainingQueue.reduce((sum, item) => sum + item.moneyAdded, 0);
  vars.nominalGdp = Math.max(
    0,
    vars.realCapital * NOMINAL_GDP_CAPITAL_SCALE * vars.priceIndex +
      pendingStimulus * NOMINAL_GDP_STIMULUS_WEIGHT,
  );

  // Step 5: Political Approval
  const pressCensored = (flags.pressCensoredTurns ?? 0) > 0;
  const effectiveBaseDrift = pressCensored
    ? Math.max(0, config.approvalBaseDrift)
    : config.approvalBaseDrift;
  if (pressCensored) {
    flags.pressCensoredTurns = (flags.pressCensoredTurns ?? 0) - 1;
  }

  vars.approval = clamp(
    vars.approval -
      visibleInflation * config.approvalInflationScale -
      Math.max(0, (taxRate - 25) * 0.5) -
      flags.blackMarketSeverity * 0.3 +
      (capitalGrowth > 0 ? config.approvalGrowthBonus : -3) +
      effectiveBaseDrift,
    0,
    100,
  );

  // Step 6: Check Lose Conditions / Term Transition
  let status: GameStatus = "ACTIVE";
  let endReason: GameStatus | null = null;
  let finalScore: number | null = null;
  let finalGrade: SocietyGrade | null = null;

  if (visibleInflation > 0.5) {
    status = "ECONOMIC_COLLAPSE_INFLATION";
    endReason = status;
  } else if (vars.realCapital < 20) {
    status = "ECONOMIC_COLLAPSE_CAPITAL";
    endReason = status;
  } else if (vars.approval < 15) {
    status = "POLITICAL_COUP";
    endReason = status;
  } else if (phase === "AUTHORITARIAN_OVERTIME") {
    if (turn >= maxTurns) {
      status = "REGIME_COLLAPSE";
      endReason = status;
    }
  } else if ((turn === 16 || turn === maxTurns) && vars.approval < 50) {
    status = "ELECTION_LOST";
    endReason = status;
  } else if (turn === config.term1MaxTurns && config.overtimeMaxTurns !== null) {
    phase = "AUTHORITARIAN_OVERTIME";
    maxTurns = config.overtimeMaxTurns;
  } else if (turn >= maxTurns && config.allowWinState) {
    // Step 7: Win Condition & Grading
    status = "WON";
    endReason = "WON";
    tags.add("SOUND_MONEY");
  }

  if (status !== "ACTIVE") {
    tags.add("SOUND_MONEY");
    finalScore = Math.round(computeFinalScore(vars, flags) * 10) / 10;
    finalGrade = computeSocietyGrade(finalScore);
  }

  const entry: TurnHistoryEntry = {
    turn,
    decisionTitle: decision.choiceTitle,
    taxRate,
    moneyPrinted,
    loanTaken,
    taxRevenue,
    inflationRate: visibleInflation,
    realCapital: vars.realCapital,
    nominalGdp: vars.nominalGdp,
    moneySupply: vars.moneySupply,
    approval: vars.approval,
    treasuryCash: vars.treasuryCash,
    foreignDebt: vars.foreignDebt,
    goldStandardActive: flags.goldStandardActive,
    conceptTags: Array.from(tags),
  };

  const nextTurn = status === "ACTIVE" ? turn + 1 : turn;

  return {
    ...run,
    phase,
    turn: nextTurn,
    maxTurns,
    status,
    endReason,
    finalScore,
    finalGrade,
    vars,
    flags,
    cantillonQueue: remainingQueue,
    history: [...run.history, entry],
    updatedAt: now,
  };
}

/**
 * Ends an active Game Run in SOVEREIGN_DEFAULT when the current Turn is mathematically unfundable.
 */
export function resolveSovereignDefault(
  run: GameRun,
  now: number = Date.now(),
): GameRun {
  if (run.status !== "ACTIVE") {
    return run;
  }

  const fundability = evaluateTurnFundability(run);
  if (fundability.isFundable) {
    throw new Error("Turn is still fundable; cannot declare Sovereign Default.");
  }

  const vars: EconomicVars = { ...run.vars };
  const flags: GameFlags = { ...run.flags };
  const finalScore = Math.round(computeFinalScore(vars, flags) * 10) / 10;
  const finalGrade = computeSocietyGrade(finalScore);
  const lastEntry = run.history[run.history.length - 1];

  const entry: TurnHistoryEntry = {
    turn: run.turn,
    decisionTitle: "Sovereign Default",
    taxRate: lastEntry?.taxRate ?? 15,
    moneyPrinted: 0,
    loanTaken: 0,
    taxRevenue: lastEntry?.taxRevenue ?? 0,
    inflationRate: lastEntry?.inflationRate ?? 0,
    realCapital: vars.realCapital,
    nominalGdp: getNominalGdp(vars),
    moneySupply: vars.moneySupply,
    approval: vars.approval,
    treasuryCash: vars.treasuryCash,
    foreignDebt: vars.foreignDebt,
    goldStandardActive: flags.goldStandardActive,
    conceptTags: ["DEBT_SLAVERY", "SOUND_MONEY"],
  };

  return {
    ...run,
    status: "SOVEREIGN_DEFAULT",
    endReason: "SOVEREIGN_DEFAULT",
    finalScore,
    finalGrade,
    vars,
    flags,
    history: [...run.history, entry],
    updatedAt: now,
  };
}

export interface NextEventSelection {
  kind: EventKind;
  crisisType?: CrisisType;
  nextShockTurn: number;
}

export function determineNextEventKind(
  run: GameRun,
  rng: () => number = Math.random,
): NextEventSelection {
  const { vars, flags, shocks, turn } = run;
  const lastTaxRevenue = getLastTaxRevenue(run);

  if (flags.goldStandardActive && vars.goldReserves < vars.moneySupply * 0.4) {
    return { kind: "crisis", crisisType: "GOLD_RUN", nextShockTurn: shocks.nextShockTurn };
  }

  if (flags.blackMarketSeverity > 30) {
    return { kind: "crisis", crisisType: "EMPTY_SHELVES", nextShockTurn: shocks.nextShockTurn };
  }

  if (vars.foreignDebt > 0 && vars.foreignDebt * DEBT_QUARTERLY_RATE > lastTaxRevenue * 0.5) {
    return { kind: "crisis", crisisType: "DEBT_SQUEEZE", nextShockTurn: shocks.nextShockTurn };
  }

  if (run.phase !== "AUTHORITARIAN_OVERTIME" && turn >= shocks.nextShockTurn) {
    const config = getScenarioConfig(run.scenarioId);
    const interval = nextShockInterval(config, rng);
    return { kind: "shock", nextShockTurn: turn + interval };
  }

  return { kind: "routine", nextShockTurn: shocks.nextShockTurn };
}

export function classifyRegime(run: GameRun): RegimeKey {
  const { vars, flags, turn, phase } = run;
  const lastInflation = getLastVisibleInflation(run);

  if (
    lastInflation > 0.25 ||
    vars.approval < 30 ||
    vars.realCapital < 45 ||
    (phase === "AUTHORITARIAN_OVERTIME" && turn >= 29)
  ) {
    return "severe_crisis";
  }
  if (
    flags.priceControlsTurnsLeft > 0 ||
    flags.blackMarketSeverity > 15 ||
    (flags.pressCensoredTurns ?? 0) > 0
  ) {
    return "price_controls";
  }
  if ((turn >= 13 && turn <= 16) || (phase === "TERM_1" && turn >= 29)) {
    return "pre_election";
  }
  if (lastInflation > 0.08 || phase === "AUTHORITARIAN_OVERTIME") {
    return "rising_inflation";
  }
  if (!flags.goldStandardActive && vars.moneySupply > 1100) {
    return "fiat_boom";
  }
  if (vars.treasuryCash < 60) {
    return "tight_budget";
  }
  return "gold_calm";
}

export function formatTurnCalendar(turn: number, maxTurns: number): {
  year: number;
  quarter: number;
  quartersToElection: number;
  electionNumber: number;
} {
  const year = Math.floor((turn - 1) / 4) + 1;
  const quarter = ((turn - 1) % 4) + 1;
  const nextElectionTurn = turn <= 16 ? 16 : maxTurns;
  const electionNumber = turn <= 16 ? 1 : 2;
  const quartersToElection = Math.max(0, nextElectionTurn - turn);
  return { year, quarter, quartersToElection, electionNumber };
}

export const MILD_APPROVAL_LOSS_LABELS = [
  "Costs political capital",
  "Voter backlash risk",
  "Tests public patience",
  "Strains public support",
  "Risks polling dip",
] as const;

interface SignedDeltaSpec {
  strongThreshold: number;
  mildPos: string | readonly string[];
  strongPos: string | readonly string[];
  mildNeg: string | readonly string[];
  strongNeg: string | readonly string[];
}

function describeSignedDelta(
  value: number | undefined,
  spec: SignedDeltaSpec,
  rng: () => number,
): string | null {
  if (!value) return null;
  const tier =
    value > 0
      ? value >= spec.strongThreshold
        ? spec.strongPos
        : spec.mildPos
      : value <= -spec.strongThreshold
        ? spec.strongNeg
        : spec.mildNeg;
  if (typeof tier === "string") {
    return tier;
  }
  const index = Math.min(tier.length - 1, Math.floor(rng() * tier.length));
  return tier[index];
}

/**
 * Formats the exact signed Treasury cost or windfall of a policy choice.
 */
export function formatChoiceTreasuryDelta(deltas: PolicyDeltas): string {
  const amount = Math.round(deltas.treasuryCash ?? 0);
  if (amount > 0) return `Treasury +${amount}`;
  if (amount < 0) return `Treasury ${amount}`;
  return "Treasury 0";
}

/**
 * Formats non-fiscal policy deltas into qualitative, number-free Keynesian/socialist
 * briefing tags with mild and strong magnitude tiers.
 */
export function formatChoiceSummary(
  deltas: PolicyDeltas,
  rng: () => number = Math.random,
): string {
  const parts: string[] = [];

  if (deltas.suspendGold) {
    parts.push("Modernizes monetary policy");
  }
  if (deltas.pressCensoredTurns && deltas.pressCensoredTurns > 0) {
    parts.push("Restricts opposition press");
  }

  const signedSpecs: Array<[number | undefined, SignedDeltaSpec]> = [
    [
      deltas.approval,
      {
        strongThreshold: 8,
        mildPos: "Builds popular mandate",
        strongPos: "Surging popular mandate",
        mildNeg: MILD_APPROVAL_LOSS_LABELS,
        strongNeg: "Severe working-class backlash",
      },
    ],
    [
      deltas.realCapital,
      {
        strongThreshold: 6,
        mildPos: "Boosts economic capacity",
        strongPos: "Major capacity expansion",
        mildNeg: "Short-term output headwind",
        strongNeg: "Severe output contraction",
      },
    ],
    [
      deltas.goldReserves,
      {
        strongThreshold: 150,
        mildPos: "Bolsters bullion reserves",
        strongPos: "Major reserve expansion",
        mildNeg: "Draws down idle reserves",
        strongNeg: "Heavy reserve drawdown",
      },
    ],
    [
      deltas.timePreference,
      {
        strongThreshold: 6,
        mildPos: "Lifts consumer demand",
        strongPos: "Surging consumer demand",
        mildNeg: "Dampens spending velocity",
        strongNeg: "Sharp spending slowdown",
      },
    ],
    [
      deltas.blackMarketSeverity,
      {
        strongThreshold: 6,
        mildPos: "Shadow-market leakage",
        strongPos: "Widespread informal leakage",
        mildNeg: "Curbs informal markets",
        strongNeg: "Strong market compliance",
      },
    ],
  ];

  for (const [value, spec] of signedSpecs) {
    const label = describeSignedDelta(value, spec, rng);
    if (label) parts.push(label);
  }

  if (deltas.capitalGrowthPenaltyTurns && deltas.capitalGrowthPenaltyTurns > 0) {
    parts.push(
      deltas.capitalGrowthPenaltyTurns >= 3
        ? "Prolonged growth drag"
        : "Temporary growth drag",
    );
  }

  return parts.length > 0 ? parts.join(" · ") : "Maintains policy consensus";
}
