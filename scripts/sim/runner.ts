import {
  clamp,
  classifyRegime,
  createInitialRunState,
  determineNextEventKind,
  evaluateTurnFundability,
  formatChoiceSummary,
  getLastVisibleInflation,
  getMandateReadinessIndicators,
  getNominalGdp,
  projectQuarterlyBudget,
  resolveSovereignDefault,
  resolveTurn,
} from "../../src/engine.ts";
import type { CrisisType, GameEvent, GamePhase, GameRun } from "../../src/types.ts";

function selectEventCandidate(
  events: readonly GameEvent[],
  usedIds: readonly string[],
  phase: GamePhase,
  rng: () => number,
): GameEvent | null {
  const phaseFiltered = events.filter((e) => e.phase === phase);
  const candidates = phaseFiltered.length > 0 ? phaseFiltered : events;
  if (candidates.length === 0) return null;
  const usedSet = new Set(usedIds);
  const unused = candidates.filter((item) => !usedSet.has(item.id));
  const pool = unused.length > 0 ? unused : candidates;
  const idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return pool[idx];
}
import { createMulberry32 } from "./rng.ts";
import type {
  AgentPolicy,
  EventCatalogIndex,
  SimulationRunResult,
  TurnChoicePick,
  UIChoiceObservation,
  UIObservation,
} from "./types.ts";

export function indexEventCatalog(events: readonly GameEvent[]): EventCatalogIndex {
  const byId = new Map<string, GameEvent>();
  const routine: GameEvent[] = [];
  const shock: GameEvent[] = [];
  const crisisByType = new Map<CrisisType, GameEvent[]>();

  for (const ev of events) {
    byId.set(ev.id, ev);
    if (ev.kind === "routine") {
      routine.push(ev);
    } else if (ev.kind === "shock") {
      shock.push(ev);
    } else if (ev.kind === "crisis" && ev.crisisType) {
      const list = crisisByType.get(ev.crisisType) ?? [];
      list.push(ev);
      crisisByType.set(ev.crisisType, list);
    }
  }

  return { all: events, byId, routine, shock, crisisByType };
}

export function drawEventForRun(
  run: GameRun,
  catalog: EventCatalogIndex,
  rng: () => number,
): { event: GameEvent; nextShockTurn: number; kind: "routine" | "shock" | "crisis" } {
  const selection = determineNextEventKind(run, rng);
  let pool: readonly GameEvent[];
  let usedIds: string[];

  if (selection.kind === "crisis" && selection.crisisType) {
    pool = catalog.crisisByType.get(selection.crisisType) ?? [];
    usedIds = [];
  } else if (selection.kind === "shock") {
    pool = catalog.shock;
    usedIds = run.shocks.usedShockIds;
  } else {
    pool = catalog.routine;
    usedIds = run.usedRoutineIds;
  }

  const chosen = selectEventCandidate([...pool], usedIds, run.phase, rng);
  if (!chosen) {
    throw new Error(
      `No event found in catalog for turn=${run.turn} kind=${selection.kind} crisis=${selection.crisisType ?? "none"}`,
    );
  }

  return {
    event: chosen,
    nextShockTurn: selection.nextShockTurn,
    kind: selection.kind,
  };
}

export function buildUIObservation(run: GameRun): UIObservation {
  const currentEvent = run.currentEvent;
  if (!currentEvent) {
    throw new Error(`buildUIObservation called with null currentEvent at turn ${run.turn}`);
  }

  const fundability = evaluateTurnFundability(run, currentEvent.choices);
  const lastHistory = run.history[run.history.length - 1];
  const pressCensored =
    run.phase === "AUTHORITARIAN_OVERTIME" && (run.flags.pressCensoredTurns ?? 0) > 0;
  const approval = pressCensored ? 99 : clamp(Math.round(run.vars.approval), 0, 100);

  const choices: UIChoiceObservation[] = currentEvent.choices.map((c) => ({
    id: c.id,
    label: c.label,
    treasuryDelta: c.deltas.treasuryCash ?? 0,
    approvalDelta: c.deltas.approval ?? 0,
    summaryTags: formatChoiceSummary(c.deltas, () => 0),
    suspendGold: Boolean(c.deltas.suspendGold),
    pressCensoredTurns: c.deltas.pressCensoredTurns ?? 0,
  }));

  const choiceMap = new Map(currentEvent.choices.map((c) => [c.id, c]));

  return {
    turn: run.turn,
    maxTurns: run.maxTurns,
    phase: run.phase,
    treasuryCash: Math.round(run.vars.treasuryCash),
    foreignDebt: Math.round(run.vars.foreignDebt),
    moneySupply: Math.round(run.vars.moneySupply),
    nominalGdp: Math.round(getNominalGdp(run.vars)),
    goldStandardActive: run.flags.goldStandardActive,
    priceControlsActive: run.flags.priceControlsTurnsLeft > 0,
    pressCensored,
    approval,
    lastTaxRate: lastHistory ? lastHistory.taxRate : 15,
    lastVisibleInflation: getLastVisibleInflation(run),
    regime: classifyRegime(run),
    mandateReadiness: getMandateReadinessIndicators(run),
    event: {
      id: currentEvent.id,
      kind: currentEvent.kind,
      crisisType: currentEvent.crisisType,
      title: currentEvent.title,
      choices,
    },
    fundability: {
      isFundable: fundability.isFundable,
      bestPossibleTreasury: fundability.bestPossibleTreasury,
      bestChoiceId: fundability.bestChoiceId,
    },
    projectBudget: ({ choiceId, taxRate, moneyPrinted, suspendGold, takeForeignLoan, debtRepaid }) => {
      const choice = choiceMap.get(choiceId);
      return projectQuarterlyBudget(run, {
        choiceDeltas: choice?.deltas,
        taxRate,
        moneyPrinted,
        suspendGold,
        takeForeignLoan,
        debtRepaid,
      });
    },
  };
}

export function attachTurn1Event(
  run: GameRun,
  catalog: EventCatalogIndex,
  rng: () => number,
): GameRun {
  const firstEvent = selectEventCandidate([...catalog.routine], [], "TERM_1", rng);
  if (!firstEvent) {
    throw new Error("No TERM_1 routine event found for Turn 1");
  }
  return {
    ...run,
    usedRoutineIds: [firstEvent.id],
    currentEvent: firstEvent,
  };
}

export function runSimulation(
  seed: number,
  catalog: EventCatalogIndex,
  policy: AgentPolicy,
): SimulationRunResult {
  const rng = createMulberry32(seed);
  let run = createInitialRunState(`sim_${policy.id}_${seed}`, "fiat-trap-4y", rng, 0);
  run = attachTurn1Event(run, catalog, rng);

  const treasuryByTurn: Record<number, number> = {
    1: run.vars.treasuryCash,
  };
  const choicePicks: TurnChoicePick[] = [];
  let enteredOvertime = false;
  let turn16Approval: number | null = null;
  let turn16ForeignDebt: number | null = null;
  let turn16GoldStandardActive: boolean | null = null;
  let turn16MoneySupply: number | null = null;
  let turn16RealCapital: number | null = null;
  let loanTurnsCount = 0;
  let printedEver = false;
  let suspendedGoldEver = !run.flags.goldStandardActive;

  while (run.status === "ACTIVE") {
    const currentEvent = run.currentEvent!;
    const fundability = evaluateTurnFundability(run, currentEvent.choices);
    if (!fundability.isFundable) {
      run = resolveSovereignDefault(run, run.turn);
      break;
    }

    const obs = buildUIObservation(run);
    const action = policy.decide({
      obs,
      seed,
      catalog: policy.tier === 3 ? catalog : undefined,
      run: policy.tier === 3 ? run : undefined,
    });

    const chosen =
      currentEvent.choices.find((c) => c.id === action.choiceId) ?? currentEvent.choices[0];

    choicePicks.push({ eventId: currentEvent.id, choiceId: chosen.id });

    const resolved = resolveTurn(
      run,
      {
        choiceId: chosen.id,
        choiceTitle: chosen.label,
        choiceDeltas: chosen.deltas,
        choiceConceptTag: chosen.conceptTag,
        taxRate: action.taxRate,
        moneyPrinted: action.moneyPrinted,
        debtRepaid: action.debtRepaid ?? 0,
        emergencyActions: {
          suspendGold: action.suspendGold,
          takeForeignLoan: action.takeForeignLoan,
          enactPriceControls: action.enactPriceControls,
        },
      },
      run.turn,
    );

    const lastEntry = resolved.history[resolved.history.length - 1];
    if (lastEntry.loanTaken > 0) loanTurnsCount += 1;
    if (lastEntry.moneyPrinted > 0) printedEver = true;
    if (!resolved.flags.goldStandardActive) suspendedGoldEver = true;

    const resolvedTurnNum = lastEntry.turn;
    treasuryByTurn[resolvedTurnNum] = resolved.vars.treasuryCash;

    if (resolvedTurnNum === 16) {
      turn16Approval = resolved.vars.approval;
      turn16ForeignDebt = resolved.vars.foreignDebt;
      turn16GoldStandardActive = resolved.flags.goldStandardActive;
      turn16MoneySupply = resolved.vars.moneySupply;
      turn16RealCapital = resolved.vars.realCapital;
    }

    if (resolved.phase === "AUTHORITARIAN_OVERTIME") {
      enteredOvertime = true;
    }

    if (resolved.status !== "ACTIVE") {
      run = resolved;
      break;
    }

    const next = drawEventForRun(resolved, catalog, rng);
    run = {
      ...resolved,
      shocks: {
        nextShockTurn: next.nextShockTurn,
        usedShockIds:
          next.kind === "shock"
            ? [...resolved.shocks.usedShockIds, next.event.id]
            : resolved.shocks.usedShockIds,
      },
      usedRoutineIds:
        next.kind === "routine"
          ? [...resolved.usedRoutineIds, next.event.id]
          : resolved.usedRoutineIds,
      currentEvent: next.event,
    };
  }

  const passedSoundMoneyCriteria =
    turn16Approval !== null &&
    turn16Approval >= 50 &&
    !suspendedGoldEver &&
    !printedEver &&
    (turn16MoneySupply ?? Infinity) <= 1000 &&
    (turn16ForeignDebt ?? Infinity) === 0 &&
    (turn16RealCapital ?? 0) >= 100 &&
    run.flags.priceControlsTurnsLeft === 0 &&
    run.flags.blackMarketSeverity <= 5;

  return {
    seed,
    policyId: policy.id,
    status: run.status,
    endReason: run.endReason,
    finalTurn: run.turn,
    enteredOvertime,
    finalScore: run.finalScore,
    finalGrade: run.finalGrade,
    turn16Approval,
    turn16ForeignDebt,
    turn16GoldStandardActive,
    turn16MoneySupply,
    turn16RealCapital,
    treasuryByTurn,
    choicePicks,
    passedSoundMoneyCriteria,
    loanTurnsCount,
    printedEver,
    suspendedGoldEver,
  };
}
