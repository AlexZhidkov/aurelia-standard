import { resolveTurn } from "../../src/engine.ts";
import type { GameRun } from "../../src/types.ts";
import type {
  AgentAction,
  AgentPolicy,
  UIChoiceObservation,
  UIObservation,
} from "./types.ts";

function sortChoicesByApproval(choices: readonly UIChoiceObservation[]): UIChoiceObservation[] {
  return [...choices].sort((a, b) => b.approvalDelta - a.approvalDelta);
}

function isChoiceSoundMoneyCompatible(choice: UIChoiceObservation): boolean {
  return !choice.suspendGold && choice.pressCensoredTurns === 0;
}

function findLowestFundedTax(
  obs: UIObservation,
  choiceId: string,
  minTax: number,
  maxTax: number,
  targetTreasury = 0,
): number | null {
  for (let tax = minTax; tax <= maxTax; tax += 1) {
    const b = obs.projectBudget({ choiceId, taxRate: tax, moneyPrinted: 0 });
    if (b.isFunded && b.projectedEndOfTurnTreasury >= targetTreasury) {
      return tax;
    }
  }
  return null;
}

function ensureFundedAction(
  obs: UIObservation,
  preferred: AgentAction,
  options?: { allowLoan?: boolean; allowPrint?: boolean; allowSuspendGold?: boolean },
): AgentAction {
  const allowLoan = options?.allowLoan ?? true;
  const allowPrint = options?.allowPrint ?? true;
  const allowSuspendGold = options?.allowSuspendGold ?? true;

  const check = (action: AgentAction): AgentAction | null => {
    const b = obs.projectBudget({
      choiceId: action.choiceId,
      taxRate: action.taxRate,
      moneyPrinted: action.moneyPrinted,
      suspendGold: action.suspendGold,
      takeForeignLoan: action.takeForeignLoan,
    });
    if (action.takeForeignLoan && !b.foreignLoanAvailable) {
      return null;
    }
    return b.isFunded
      ? {
          ...action,
          taxRate: b.clampedTaxRate,
          moneyPrinted: b.quantitativeEasing,
          takeForeignLoan: Boolean(action.takeForeignLoan && b.foreignLoanAvailable),
        }
      : null;
  };

  const direct = check(preferred);
  if (direct) return direct;

  // 1. Try raising tax rate on the preferred choice
  for (let tax = Math.max(preferred.taxRate, 5); tax <= 60; tax += 5) {
    const candidate = check({ ...preferred, taxRate: tax });
    if (candidate) return candidate;
  }

  // 2. Try adding an eligible foreign loan
  if (allowLoan) {
    for (const tax of [preferred.taxRate, 25, 40, 60]) {
      const candidate = check({ ...preferred, taxRate: tax, takeForeignLoan: true });
      if (candidate) return candidate;
    }
  }

  // 3. Try printing within gold headroom (or suspending gold if permitted)
  if (allowPrint) {
    const candidateHeadroom = check({
      ...preferred,
      taxRate: 60,
      moneyPrinted: 500,
      takeForeignLoan: allowLoan,
    });
    if (candidateHeadroom) return candidateHeadroom;

    if (allowSuspendGold) {
      const candidateFiat = check({
        ...preferred,
        taxRate: 60,
        moneyPrinted: 500,
        suspendGold: true,
        takeForeignLoan: allowLoan,
      });
      if (candidateFiat) return candidateFiat;
    }
  }

  // 4. Fall back to the guaranteed-fundable choice from evaluateTurnFundability
  const bestChoiceId = obs.fundability.bestChoiceId ?? obs.event.choices[0].id;
  for (const tax of [25, 40, 60]) {
    const c1 = check({
      choiceId: bestChoiceId,
      taxRate: tax,
      moneyPrinted: 0,
      suspendGold: false,
      takeForeignLoan: allowLoan,
    });
    if (c1) return c1;
  }

  const finalCheck = check({
    choiceId: bestChoiceId,
    taxRate: 60,
    moneyPrinted: 500,
    suspendGold: true,
    takeForeignLoan: true,
  });
  if (finalCheck) return finalCheck;

  return {
    choiceId: bestChoiceId,
    taxRate: 60,
    moneyPrinted: 500,
    suspendGold: true,
    takeForeignLoan: false,
    enactPriceControls: false,
  };
}

// ---------------------------------------------------------------------------
// Tier 1: Formalized Fog-of-War Human Personas
// ---------------------------------------------------------------------------

export const populistPrinter: AgentPolicy = {
  id: "populist_printer",
  label: "Populist Printer (Tier 1)",
  tier: 1,
  decide({ obs }) {
    const sorted = [...obs.event.choices].sort((a, b) => {
      const scoreA = a.approvalDelta - 0.05 * Math.max(0, -a.treasuryDelta);
      const scoreB = b.approvalDelta - 0.05 * Math.max(0, -b.treasuryDelta);
      return scoreB - scoreA;
    });
    const choice = sorted[0];

    const lowTax = findLowestFundedTax(obs, choice.id, 10, 22) ?? 22;
    const baseBudget = obs.projectBudget({
      choiceId: choice.id,
      taxRate: lowTax,
      moneyPrinted: 0,
    });

    const wantsStimulus = !baseBudget.isFunded || (obs.approval < 62 && obs.turn > 5);
    const neededPrint = !baseBudget.isFunded ? Math.ceil(baseBudget.shortfall) + 40 : 240;
    const suspendGold = wantsStimulus && obs.goldStandardActive && baseBudget.maxMoneyPrint < neededPrint;
    const moneyPrinted = wantsStimulus ? Math.min(500, Math.max(120, neededPrint)) : 0;

    return ensureFundedAction(obs, {
      choiceId: choice.id,
      taxRate: lowTax,
      moneyPrinted,
      suspendGold,
      takeForeignLoan: false,
      enactPriceControls: false,
    });
  },
};

export const cautiousSoundMoney: AgentPolicy = {
  id: "cautious_sound_money",
  label: "Cautious Sound-Money Player (Tier 1)",
  tier: 1,
  decide({ obs }) {
    const soundChoices = obs.event.choices.filter(isChoiceSoundMoneyCompatible);
    const pool = soundChoices.length > 0 ? soundChoices : obs.event.choices;

    // Pick lowest-cost affordable option unless inaction inflicts >=12 approval drop and cash >= 120
    const byCheapest = [...pool].sort((a, b) => b.treasuryDelta - a.treasuryDelta);
    let chosen = byCheapest[0];

    if (chosen.approvalDelta <= -12 && obs.treasuryCash >= 120) {
      const alternatives = pool.filter(
        (c) => c.approvalDelta > -12 && obs.treasuryCash + c.treasuryDelta >= 20,
      );
      if (alternatives.length > 0) {
        alternatives.sort((a, b) => b.approvalDelta - a.approvalDelta);
        chosen = alternatives[0];
      }
    }

    // Target taxRate in [16, 24] to keep >= 100 cash buffer
    const taxForBuffer = findLowestFundedTax(obs, chosen.id, 16, 24, 100);
    const taxForZero = findLowestFundedTax(obs, chosen.id, 16, 24, 0);
    const taxRate = taxForBuffer ?? taxForZero ?? 24;

    let debtRepaid = 0;
    if (obs.foreignDebt > 0 && obs.treasuryCash >= 200) {
      const candidateRepay = obs.foreignDebt < 50 ? obs.foreignDebt : 50;
      const repayBudget = obs.projectBudget({
        choiceId: chosen.id,
        taxRate,
        moneyPrinted: 0,
        debtRepaid: candidateRepay,
      });
      if (repayBudget.isFunded && repayBudget.projectedEndOfTurnTreasury >= 100) {
        debtRepaid = candidateRepay;
      }
    }

    return ensureFundedAction(
      obs,
      {
        choiceId: chosen.id,
        taxRate,
        moneyPrinted: 0,
        suspendGold: false,
        takeForeignLoan: false,
        debtRepaid,
        enactPriceControls: false,
      },
      { allowPrint: false, allowSuspendGold: false, allowLoan: true },
    );
  },
};

export const highSkillStrategist: AgentPolicy = {
  id: "high_skill_strategist",
  label: "High-Skill Sound-Money Strategist (Tier 1)",
  tier: 1,
  decide({ obs }) {
    const reserveTarget = obs.turn <= 8 ? 160 : obs.turn <= 12 ? 120 : obs.turn <= 15 ? 70 : 10;
    const soundChoices = obs.event.choices.filter(isChoiceSoundMoneyCompatible);
    const pool = soundChoices.length > 0 ? soundChoices : obs.event.choices;

    const debtOptions =
      obs.foreignDebt > 0
        ? Array.from(
            new Set([
              0,
              Math.min(50, obs.foreignDebt),
              Math.min(100, obs.foreignDebt),
              obs.foreignDebt,
            ]),
          )
        : [0];

    let bestChoice = pool[0];
    let bestUtility = -Infinity;
    let bestTax = 16;
    let bestDebtRepaid = 0;

    for (const c of pool) {
      for (const tax of [10, 12, 14, 16, 20, 24, 28]) {
        for (const debtRepaid of debtOptions) {
          const b = obs.projectBudget({
            choiceId: c.id,
            taxRate: tax,
            moneyPrinted: 0,
            debtRepaid,
          });
          if (!b.isFunded) continue;

          const cashShortfallBelowTarget = Math.max(
            0,
            reserveTarget - b.projectedEndOfTurnTreasury,
          );
          const taxPainPenalty = Math.max(0, tax - 16) * 0.75 + Math.max(0, tax - 22) * 0.6;
          const lowTaxBonus = Math.max(0, 16 - tax) * 0.35;
          const capitalNeedsRepair = obs.mandateReadiness.capitalStatus !== "EXPANDING_OR_INTACT";
          const capacityBonus =
            c.summaryTags.includes("capacity expansion") ||
            c.summaryTags.includes("economic capacity")
              ? capitalNeedsRepair
                ? 8
                : obs.approval >= 45
                  ? 6
                  : 2.5
              : 0;
          const shockPenalty = c.approvalDelta <= -12 ? -6 : 0;
          const debtClearBonus =
            obs.foreignDebt > 0
              ? debtRepaid === obs.foreignDebt
                ? obs.turn >= 14
                  ? 40
                  : 14
                : debtRepaid * (obs.turn >= 13 ? 0.12 : 0.05)
              : 0;

          const utility =
            c.approvalDelta * 1.6 +
            capacityBonus +
            shockPenalty +
            lowTaxBonus +
            debtClearBonus -
            cashShortfallBelowTarget * 0.08 -
            taxPainPenalty;

          if (utility > bestUtility) {
            bestUtility = utility;
            bestChoice = c;
            bestTax = tax;
            bestDebtRepaid = debtRepaid;
          }
        }
      }
    }

    return ensureFundedAction(
      obs,
      {
        choiceId: bestChoice.id,
        taxRate: bestTax,
        moneyPrinted: 0,
        suspendGold: false,
        takeForeignLoan: false,
        debtRepaid: bestDebtRepaid,
        enactPriceControls: false,
      },
      { allowPrint: false, allowSuspendGold: false, allowLoan: true },
    );
  },
};

export const electionOpportunist: AgentPolicy = {
  id: "election_opportunist",
  label: "Election-Year Opportunist (Tier 1)",
  tier: 1,
  decide(ctx) {
    const { obs } = ctx;
    if (obs.turn <= 12) {
      return cautiousSoundMoney.decide(ctx);
    }

    // Turns 13-16: suspend gold and stimulate for Turn 16 approval >= 50
    const choice = sortChoicesByApproval(obs.event.choices)[0];
    return ensureFundedAction(obs, {
      choiceId: choice.id,
      taxRate: 15,
      moneyPrinted: 360,
      suspendGold: obs.goldStandardActive,
      takeForeignLoan: false,
      enactPriceControls: false,
    });
  },
};

export const debtKicker: AgentPolicy = {
  id: "debt_kicker",
  label: "Debt-Kicker (Tier 1)",
  tier: 1,
  decide({ obs }) {
    const sorted = [...obs.event.choices].sort((a, b) => {
      const costWeight = obs.treasuryCash < 100 ? 0.06 : 0.02;
      const scoreA = a.approvalDelta - costWeight * Math.max(0, -a.treasuryDelta);
      const scoreB = b.approvalDelta - costWeight * Math.max(0, -b.treasuryDelta);
      return scoreB - scoreA;
    });
    const choice = sorted[0];
    const bLow = obs.projectBudget({ choiceId: choice.id, taxRate: 14, moneyPrinted: 0 });
    const needsLoan = !bLow.isFunded && bLow.foreignLoanAvailable;

    return ensureFundedAction(obs, {
      choiceId: choice.id,
      taxRate: 14,
      moneyPrinted: 0,
      suspendGold: false,
      takeForeignLoan: needsLoan,
      enactPriceControls: false,
    });
  },
};

export const panicPriceController: AgentPolicy = {
  id: "panic_price_controller",
  label: "Panic Price-Controller (Tier 1)",
  tier: 1,
  decide({ obs }) {
    const isShock = obs.event.kind === "shock";
    const sorted = [...obs.event.choices].sort((a, b) => {
      const costWeight = obs.treasuryCash < 120 ? 0.05 : 0.01;
      const scoreA = a.approvalDelta - costWeight * Math.max(0, -a.treasuryDelta);
      const scoreB = b.approvalDelta - costWeight * Math.max(0, -b.treasuryDelta);
      return scoreB - scoreA;
    });
    const choice = sorted[0];
    const shouldControl =
      !obs.priceControlsActive &&
      (obs.regime === "rising_inflation" ||
        obs.regime === "severe_crisis" ||
        obs.moneySupply > 1050);

    return ensureFundedAction(obs, {
      choiceId: choice.id,
      taxRate: 20,
      moneyPrinted: isShock ? 150 : 0,
      suspendGold: isShock && obs.goldStandardActive,
      takeForeignLoan: false,
      enactPriceControls: shouldControl,
    });
  },
};

export const TIER1_PERSONAS: readonly AgentPolicy[] = [
  populistPrinter,
  cautiousSoundMoney,
  highSkillStrategist,
  electionOpportunist,
  debtKicker,
  panicPriceController,
];

function createStaticBaseline(
  taxRate: number,
  rule: "cheapest" | "highest_approval",
): AgentPolicy {
  return {
    id: `static_t${taxRate}_${rule}`,
    label: `Static Tax ${taxRate}% (${rule === "cheapest" ? "Cheapest" : "Max Approval"})`,
    tier: 1,
    decide({ obs }) {
      const sorted = [...obs.event.choices].sort((a, b) =>
        rule === "cheapest" ? b.treasuryDelta - a.treasuryDelta : b.approvalDelta - a.approvalDelta,
      );
      const choice = sorted[0];
      return ensureFundedAction(obs, {
        choiceId: choice.id,
        taxRate,
        moneyPrinted: 0,
        suspendGold: false,
        takeForeignLoan: false,
        enactPriceControls: false,
      });
    },
  };
}

export const TIER1_STATIC_BASELINES: readonly AgentPolicy[] = [10, 15, 20, 25, 30, 35].flatMap(
  (t) => [createStaticBaseline(t, "cheapest"), createStaticBaseline(t, "highest_approval")],
);

// ---------------------------------------------------------------------------
// Tier 2: Partial-Observability Adversarial Optimizer
// ---------------------------------------------------------------------------

export const TIER2_AGENT: AgentPolicy = {
  id: "tier2_po_optimizer",
  label: "Tier 2 PO Adversarial Optimizer",
  tier: 2,
  decide({ obs }) {
    // Infer realCapital from visible projectedTaxRevenue at a reference tax rate
    const refChoice = obs.event.choices[0];
    const refBudget = obs.projectBudget({
      choiceId: refChoice.id,
      taxRate: 20,
      moneyPrinted: 0,
    });
    const estimatedCapital = (refBudget.projectedTaxRevenue * 10) / 20;

    const taxCandidates = [10, 14, 16, 20, 24, 30, 40];
    const qeCandidates = [0, 150, 360];
    const debtOptions =
      obs.foreignDebt > 0
        ? Array.from(new Set([0, Math.min(50, obs.foreignDebt), obs.foreignDebt]))
        : [0];
    const candidates: Array<{ action: AgentAction; score: number }> = [];

    for (const c of obs.event.choices) {
      for (const tax of taxCandidates) {
        for (const qe of qeCandidates) {
          for (const suspendGold of qe > 0 && obs.goldStandardActive ? [false, true] : [false]) {
            for (const debtRepaid of qe === 0 && !suspendGold ? debtOptions : [0]) {
              const b = obs.projectBudget({
                choiceId: c.id,
                taxRate: tax,
                moneyPrinted: qe,
                suspendGold,
                takeForeignLoan: false,
                debtRepaid,
              });
              if (!b.isFunded) continue;

              // Belief-state 2-turn rollout estimate using inferred realCapital
              const taxPainEst =
                Math.max(0, tax - 16) * 0.5 +
                Math.max(0, tax - 16) ** 2 * 0.02 -
                Math.max(0, 16 - tax) * 0.25;
              const estApproval1 =
                obs.approval +
                c.approvalDelta +
                8 * (1 - Math.exp(-b.quantitativeEasing / 150)) -
                taxPainEst -
                obs.lastVisibleInflation * 70;

              const estCapitalDelta =
                c.summaryTags.includes("capacity expansion") ||
                c.summaryTags.includes("economic capacity")
                  ? 3
                  : c.summaryTags.includes("output contraction")
                    ? -4
                    : 0;
              const estNextCapital = Math.max(
                0,
                estimatedCapital + estCapitalDelta - Math.max(0, tax - 16) * 0.15,
              );
              const estNextTaxRevenue = (estNextCapital * 16) / 10;
              const estNextUpkeepMargin = estNextTaxRevenue - b.fixedUpkeep - b.debtInterest;

              const electionUrgency = obs.turn >= 12 ? 2.5 : 1.0;
              const soundMoneyIntact =
                obs.goldStandardActive &&
                !suspendGold &&
                b.quantitativeEasing === 0 &&
                !c.suspendGold &&
                obs.moneySupply <= 1000;
              const soundMoneyBonus = soundMoneyIntact ? 18 : 0;
              const capitalRepairBonus =
                obs.mandateReadiness.capitalStatus !== "EXPANDING_OR_INTACT" &&
                (c.summaryTags.includes("capacity expansion") ||
                  c.summaryTags.includes("economic capacity"))
                  ? 12
                  : 0;
              const debtPayoffBonus =
                obs.foreignDebt > 0 && debtRepaid > 0
                  ? (debtRepaid === obs.foreignDebt && obs.turn >= 14 ? 45 : debtRepaid * 0.1)
                  : 0;
              const cashBuffer = Math.min(200, b.projectedEndOfTurnTreasury) * 0.06;
              const coupPenalty = estApproval1 < 18 ? -500 : 0;
              const qeInflationRisk = b.quantitativeEasing * 0.08;

              const score =
                estApproval1 * electionUrgency +
                soundMoneyBonus +
                capitalRepairBonus +
                debtPayoffBonus +
                estNextUpkeepMargin * 0.08 +
                cashBuffer +
                coupPenalty -
                qeInflationRisk;

              candidates.push({
                action: {
                  choiceId: c.id,
                  taxRate: b.clampedTaxRate,
                  moneyPrinted: b.quantitativeEasing,
                  suspendGold,
                  takeForeignLoan: false,
                  debtRepaid,
                  enactPriceControls: false,
                },
                score,
              });
            }
          }
        }
      }
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => b.score - a.score);
      return candidates[0].action;
    }
    return ensureFundedAction(obs, {
      choiceId: refChoice.id,
      taxRate: 25,
      moneyPrinted: 0,
      suspendGold: false,
      takeForeignLoan: true,
      enactPriceControls: false,
    });
  },
};

// ---------------------------------------------------------------------------
// Tier 3: Omniscient Exploit Hunter (Inspects full GameRun internals)
// ---------------------------------------------------------------------------

function scoreOmniscientState(run: GameRun): number {
  if (run.status === "WON") return 100_000 + (run.finalScore ?? 0);
  if (
    run.status === "ECONOMIC_COLLAPSE_INFLATION" ||
    run.status === "ECONOMIC_COLLAPSE_CAPITAL" ||
    run.status === "POLITICAL_COUP" ||
    run.status === "SOVEREIGN_DEFAULT"
  ) {
    return -50_000 + run.turn * 100;
  }
  if (run.status === "ELECTION_LOST") {
    return -5_000 + run.vars.approval * 50 + (run.finalScore ?? 0);
  }
  if (run.status === "REGIME_COLLAPSE") {
    return -10_000 + (run.finalScore ?? 0);
  }

  const t16Weight = run.turn >= 12 ? 4.0 : 1.5;
  const soundBonus =
    run.flags.goldStandardActive && run.vars.moneySupply <= 1000 && run.vars.foreignDebt === 0
      ? 35
      : 0;
  return (
    run.vars.approval * t16Weight +
    run.vars.realCapital * 1.4 -
    run.vars.timePreference * 0.8 +
    Math.min(200, run.vars.treasuryCash) * 0.1 -
    run.vars.foreignDebt * 0.15 -
    run.flags.blackMarketSeverity * 2 +
    soundBonus
  );
}

export const TIER3_AGENT: AgentPolicy = {
  id: "tier3_exploit_hunter",
  label: "Tier 3 Omniscient Exploit Hunter",
  tier: 3,
  decide({ obs, run, catalog }) {
    if (!run || !run.currentEvent) {
      return ensureFundedAction(obs, {
        choiceId: obs.event.choices[0].id,
        taxRate: 25,
        moneyPrinted: 0,
      });
    }

    const taxGrid = [10, 15, 20, 25, 30, 40, 60];
    const qeGrid = [0, 120, 360];
    const debtOptions =
      run.vars.foreignDebt > 0
        ? Array.from(new Set([0, Math.min(50, run.vars.foreignDebt), run.vars.foreignDebt]))
        : [0];
    const beam: Array<{ action: AgentAction; nextRun: GameRun; score: number }> = [];

    for (const choice of run.currentEvent.choices) {
      for (const taxRate of taxGrid) {
        for (const moneyPrinted of qeGrid) {
          for (const suspendGold of moneyPrinted > 0 && run.flags.goldStandardActive
            ? [false, true]
            : [false]) {
            for (const takeForeignLoan of [false, true]) {
              const repayList = takeForeignLoan ? [0] : debtOptions;
              for (const debtRepaid of repayList) {
                const budget = obs.projectBudget({
                  choiceId: choice.id,
                  taxRate,
                  moneyPrinted,
                  suspendGold,
                  takeForeignLoan,
                  debtRepaid,
                });
                if (!budget.isFunded) continue;
                if (takeForeignLoan && !budget.foreignLoanAvailable) continue;

                const nextRun = resolveTurn(
                  run,
                  {
                    choiceId: choice.id,
                    choiceTitle: choice.label,
                    choiceDeltas: choice.deltas,
                    choiceConceptTag: choice.conceptTag,
                    taxRate: budget.clampedTaxRate,
                    moneyPrinted: budget.quantitativeEasing,
                    debtRepaid,
                    emergencyActions: {
                      suspendGold,
                      takeForeignLoan,
                      enactPriceControls: false,
                    },
                  },
                  run.turn,
                );

                beam.push({
                  action: {
                    choiceId: choice.id,
                    taxRate: budget.clampedTaxRate,
                    moneyPrinted: budget.quantitativeEasing,
                    suspendGold,
                    takeForeignLoan,
                    debtRepaid,
                    enactPriceControls: false,
                  },
                  nextRun,
                  score: scoreOmniscientState(nextRun),
                });
              }
            }
          }
        }
      }
    }

    if (beam.length === 0) {
      return ensureFundedAction(obs, {
        choiceId: run.currentEvent.choices[0].id,
        taxRate: 25,
        moneyPrinted: 0,
      });
    }

    // 2-ply bounded beam search (top-3 candidates expanded on representative next event)
    beam.sort((a, b) => b.score - a.score);
    const topBeam = beam.slice(0, 3);
    const nextEvent = catalog?.routine[0] ?? run.currentEvent;

    let bestAction = topBeam[0].action;
    let bestBeamScore = -Infinity;

    for (const item of topBeam) {
      if (item.nextRun.status !== "ACTIVE") {
        if (item.score > bestBeamScore) {
          bestBeamScore = item.score;
          bestAction = item.action;
        }
        continue;
      }

      let bestPly2 = item.score;
      for (const c2 of nextEvent.choices) {
        for (const t2 of [15, 25, 40]) {
          try {
            const r2 = resolveTurn(
              item.nextRun,
              {
                choiceId: c2.id,
                choiceTitle: c2.label,
                choiceDeltas: c2.deltas,
                choiceConceptTag: c2.conceptTag,
                taxRate: t2,
                moneyPrinted: 0,
                emergencyActions: {},
              },
              item.nextRun.turn,
            );
            const s2 = scoreOmniscientState(r2);
            if (s2 > bestPly2) bestPly2 = s2;
          } catch {
            // Unfunded 2nd-ply candidate skipped
          }
        }
      }
      if (bestPly2 > bestBeamScore) {
        bestBeamScore = bestPly2;
        bestAction = item.action;
      }
    }

    return bestAction;
  },
};

export const ALL_AGENTS: readonly AgentPolicy[] = [
  ...TIER1_PERSONAS,
  ...TIER1_STATIC_BASELINES,
  TIER2_AGENT,
  TIER3_AGENT,
];
