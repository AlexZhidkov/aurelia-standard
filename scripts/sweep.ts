import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { SCENARIO_CONFIGS } from "../src/engine.ts";
import type { GameEvent, ScenarioConfig } from "../src/types.ts";
import {
  ALL_AGENTS,
  TIER1_PERSONAS,
  TIER1_STATIC_BASELINES,
  TIER2_AGENT,
  TIER3_AGENT,
  cautiousSoundMoney,
  highSkillStrategist,
  populistPrinter,
} from "./sim/agents.ts";
import { createMulberry32, parseSeedRange } from "./sim/rng.ts";
import { indexEventCatalog, runSimulation } from "./sim/runner.ts";
import type { AgentPolicy, EventCatalogIndex, SimulationRunResult } from "./sim/types.ts";
import { computeCardTelemetry, summarizeAgentRuns } from "./simulate.ts";

export interface ParamBound {
  key: keyof TunableParams;
  min: number;
  max: number;
  step: number;
}

export interface TunableParams {
  upkeepBaseCapital: number;
  upkeepCapitalScale: number;
  taxLowBonusThreshold: number;
  taxLowApprovalBonusPerPct: number;
  taxPainStart: number;
  taxPainLinear: number;
  taxPainQuadratic: number;
  soundMoneyApprovalBonus: number;
  approvalBaseDrift: number;
  printApprovalCap: number;
  printTurnAttenuation: number;
  printSupplyFatigueScale: number;
  approvalInflationScale: number;
}

export const PARAM_BOUNDS: readonly ParamBound[] = [
  { key: "upkeepBaseCapital", min: 75, max: 100, step: 1 },
  { key: "upkeepCapitalScale", min: 0.25, max: 0.6, step: 0.05 },
  { key: "taxLowBonusThreshold", min: 12, max: 18, step: 1 },
  { key: "taxLowApprovalBonusPerPct", min: 0.05, max: 0.45, step: 0.05 },
  { key: "taxPainStart", min: 14, max: 19, step: 0.5 },
  { key: "taxPainLinear", min: 0.35, max: 0.7, step: 0.05 },
  { key: "taxPainQuadratic", min: 0.01, max: 0.04, step: 0.005 },
  { key: "soundMoneyApprovalBonus", min: 0.6, max: 2.8, step: 0.1 },
  { key: "approvalBaseDrift", min: -1.5, max: -0.2, step: 0.05 },
  { key: "printApprovalCap", min: 5, max: 10, step: 0.5 },
  { key: "printTurnAttenuation", min: 0.45, max: 0.85, step: 0.05 },
  { key: "printSupplyFatigueScale", min: 0.001, max: 0.006, step: 0.0005 },
  { key: "approvalInflationScale", min: 35, max: 85, step: 5 },
];

export function snapToStep(value: number, bound: ParamBound): number {
  const clamped = Math.min(bound.max, Math.max(bound.min, value));
  const steps = Math.round((clamped - bound.min) / bound.step);
  const snapped = bound.min + steps * bound.step;
  return Math.round(snapped * 10000) / 10000;
}

export function generateLhsCandidates(count: number, seed = 42): TunableParams[] {
  const rng = createMulberry32(seed);
  const perms: number[][] = PARAM_BOUNDS.map(() => {
    const arr = Array.from({ length: count }, (_, i) => i);
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  });

  const candidates: TunableParams[] = [];
  for (let i = 0; i < count; i += 1) {
    const raw: Record<string, number> = {};
    PARAM_BOUNDS.forEach((b, dim) => {
      const u = (perms[dim][i] + rng()) / count;
      raw[b.key] = snapToStep(b.min + u * (b.max - b.min), b);
    });
    candidates.push(raw as unknown as TunableParams);
  }
  return candidates;
}

export function withFiatTrapConfig<T>(override: Partial<ScenarioConfig>, fn: () => T): T {
  const original = { ...SCENARIO_CONFIGS["fiat-trap-4y"] };
  Object.assign(SCENARIO_CONFIGS["fiat-trap-4y"], override);
  try {
    return fn();
  } finally {
    Object.assign(SCENARIO_CONFIGS["fiat-trap-4y"], original);
  }
}

export interface SweepMetrics {
  populistCollapseRate: number;
  populistWinRate: number;
  cautiousHonorDefeatRate: number;
  cautiousWinRate: number;
  cautiousCollapseRate: number;
  cautiousEarlyDeathRate: number;
  strategistWinRate: number;
  strategistEarlyDeathRate: number;
  staticMaxWinRate: number;
  tier2WinRate: number;
  loopholeWinRate: number;
  deadSeedRate: number;
}

function hingeBandPenalty(val: number, min: number, max: number): number {
  if (val < min) return (min - val) ** 2;
  if (val > max) return (val - max) ** 2;
  return 0;
}

export function computeLoss(m: SweepMetrics): number {
  const HARD_WEIGHT = 100;
  const BAND_WEIGHT = 10;

  const hardLoss =
    HARD_WEIGHT *
    (m.loopholeWinRate ** 2 +
      m.deadSeedRate ** 2 +
      m.populistWinRate ** 2 +
      hingeBandPenalty(m.staticMaxWinRate, 0, 0.1) +
      hingeBandPenalty(m.tier2WinRate, 0, 0.55));

  const bandLoss =
    BAND_WEIGHT *
    (hingeBandPenalty(m.populistCollapseRate, 0.75, 0.95) +
      hingeBandPenalty(m.cautiousHonorDefeatRate, 0.6, 0.8) +
      hingeBandPenalty(m.cautiousWinRate, 0.05, 0.15) +
      hingeBandPenalty(m.cautiousCollapseRate, 0, 0.149) +
      hingeBandPenalty(m.strategistWinRate, 0.2, 0.4) +
      hingeBandPenalty(m.cautiousEarlyDeathRate, 0, 0.099) +
      hingeBandPenalty(m.strategistEarlyDeathRate, 0, 0.099));

  // Small centering tie-breaker toward midpoints of target bands
  const centerLoss =
    0.05 *
    ((m.populistCollapseRate - 0.85) ** 2 +
      (m.cautiousHonorDefeatRate - 0.7) ** 2 +
      (m.cautiousWinRate - 0.1) ** 2 +
      (m.strategistWinRate - 0.3) ** 2);

  return Math.round((hardLoss + bandLoss + centerLoss) * 100000) / 100000;
}

function isCollapseStatus(status: string): boolean {
  return (
    status === "ECONOMIC_COLLAPSE_INFLATION" ||
    status === "ECONOMIC_COLLAPSE_CAPITAL" ||
    status === "POLITICAL_COUP" ||
    status === "SOVEREIGN_DEFAULT" ||
    status === "REGIME_COLLAPSE"
  );
}

function isTerm1Collapse(status: string, enteredOvertime: boolean): boolean {
  return !enteredOvertime && isCollapseStatus(status);
}

export function evaluateCandidate(
  params: TunableParams,
  catalog: EventCatalogIndex,
  seeds: readonly number[],
  fastMode: boolean,
): { loss: number; metrics: SweepMetrics } {
  return withFiatTrapConfig(params, () => {
    const runAgent = (agent: AgentPolicy): SimulationRunResult[] =>
      seeds.map((s) => runSimulation(s, catalog, agent));

    const popRuns = runAgent(populistPrinter);
    const cauRuns = runAgent(cautiousSoundMoney);
    const strRuns = runAgent(highSkillStrategist);
    const t2Runs = runAgent(TIER2_AGENT);

    const staticAgents = fastMode
      ? [
          TIER1_STATIC_BASELINES[2], // t15_cheapest
          TIER1_STATIC_BASELINES[3], // t15_max_app
          TIER1_STATIC_BASELINES[6], // t25_cheapest
          TIER1_STATIC_BASELINES[7], // t25_max_app
        ]
      : TIER1_STATIC_BASELINES;
    const staticRunsList = staticAgents.map(runAgent);
    const staticMaxWinRate = Math.max(
      ...staticRunsList.map(
        (runs) => runs.filter((r) => r.status === "WON").length / (runs.length || 1),
      ),
    );

    const t3Runs = fastMode ? [] : runAgent(TIER3_AGENT);
    const allRuns = [...popRuns, ...cauRuns, ...strRuns, ...t2Runs, ...staticRunsList.flat(), ...t3Runs];
    const loopholeWins = allRuns.filter(
      (r) => r.status === "WON" && (r.printedEver || r.suspendedGoldEver || !r.passedSoundMoneyCriteria),
    ).length;

    const deadSeeds = fastMode
      ? 0
      : t3Runs.filter((r) => isCollapseStatus(r.status) && r.finalTurn <= 6).length;

    const n = seeds.length || 1;
    const metrics: SweepMetrics = {
      populistCollapseRate: popRuns.filter((r) => isCollapseStatus(r.status)).length / n,
      populistWinRate: popRuns.filter((r) => r.status === "WON").length / n,
      cautiousHonorDefeatRate: cauRuns.filter((r) => r.status === "ELECTION_LOST").length / n,
      cautiousWinRate: cauRuns.filter((r) => r.status === "WON").length / n,
      cautiousCollapseRate:
        cauRuns.filter((r) => isTerm1Collapse(r.status, r.enteredOvertime)).length / n,
      cautiousEarlyDeathRate:
        cauRuns.filter((r) => isCollapseStatus(r.status) && r.finalTurn < 8).length / n,
      strategistWinRate: strRuns.filter((r) => r.status === "WON").length / n,
      strategistEarlyDeathRate:
        strRuns.filter((r) => isCollapseStatus(r.status) && r.finalTurn < 8).length / n,
      staticMaxWinRate,
      tier2WinRate: t2Runs.filter((r) => r.status === "WON").length / n,
      loopholeWinRate: loopholeWins / (allRuns.length || 1),
      deadSeedRate: fastMode ? 0 : deadSeeds / n,
    };

    return { loss: computeLoss(metrics), metrics };
  });
}

function parseArg(args: string[], flag: string, fallback: string): string {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
}

export function runSweepCli(argv: string[] = process.argv.slice(2)): void {
  const fixturePath = resolve(
    parseArg(argv, "--fixture", "scripts/fixtures/fiat-trap-4y-events.rebalanced.json"),
  );
  const lhsCount = Number(parseArg(argv, "--lhs", "250"));
  const stageASeeds = parseSeedRange(parseArg(argv, "--stage-a-seeds", "1..200"));
  const stageBSeeds = parseSeedRange(parseArg(argv, "--stage-b-seeds", "1..1000"));
  const topK = Number(parseArg(argv, "--top", "10"));
  const outPath = resolve(parseArg(argv, "--out", "scripts/fixtures/sweep-result.json"));

  const events = JSON.parse(readFileSync(fixturePath, "utf8")) as GameEvent[];
  const catalog = indexEventCatalog(events);

  const startedAt = Date.now();
  console.log(`Stage A: Evaluating ${lhsCount} LHS candidates on ${stageASeeds.length} calibration seeds...`);

  const lhsCandidates = generateLhsCandidates(lhsCount, 2026);
  const stageAResults = lhsCandidates
    .map((params, idx) => {
      const res = evaluateCandidate(params, catalog, stageASeeds, true);
      if ((idx + 1) % 50 === 0) {
        console.log(`  Stage A progress: ${idx + 1}/${lhsCount}`);
      }
      return { params, ...res };
    })
    .sort((a, b) => a.loss - b.loss);

  console.log(`Stage A best loss: ${stageAResults[0].loss} (strategistWin=${(stageAResults[0].metrics.strategistWinRate * 100).toFixed(1)}%, tier2Win=${(stageAResults[0].metrics.tier2WinRate * 100).toFixed(1)}%)`);

  console.log(`Stage B: Refining top ${topK} candidates on ${stageBSeeds.length} calibration seeds...`);
  const topSeeds = stageAResults.slice(0, topK);

  let bestOverall = {
    params: topSeeds[0].params,
    ...evaluateCandidate(topSeeds[0].params, catalog, stageBSeeds, false),
  };

  for (let i = 0; i < topSeeds.length; i += 1) {
    let current = {
      params: { ...topSeeds[i].params },
      ...evaluateCandidate(topSeeds[i].params, catalog, stageBSeeds, false),
    };
    if (current.loss < bestOverall.loss) bestOverall = current;

    // Coordinate search (1 pass per top candidate)
    for (const bound of PARAM_BOUNDS) {
      for (const dir of [-1, 1]) {
        const nextVal = snapToStep(current.params[bound.key] + dir * bound.step, bound);
        if (nextVal === current.params[bound.key]) continue;
        const candidateParams = { ...current.params, [bound.key]: nextVal };
        const res = evaluateCandidate(candidateParams, catalog, stageBSeeds, false);
        if (res.loss < current.loss) {
          current = { params: candidateParams, ...res };
          if (current.loss < bestOverall.loss) bestOverall = current;
        }
      }
    }
    console.log(`  Stage B candidate ${i + 1}/${topK}: loss=${current.loss}`);
  }

  // Also compute Tier 1 card telemetry on the winning config over calibration seeds
  const cardTelemetry = withFiatTrapConfig(bestOverall.params, () => {
    const t1Runs = TIER1_PERSONAS.flatMap((p) =>
      stageBSeeds.map((s) => runSimulation(s, catalog, p)),
    );
    return computeCardTelemetry(events, t1Runs);
  });

  const dominatedEvents = cardTelemetry.filter((c) => c.choices.some((ch) => ch.dominatedFlag !== null));
  const payload = {
    generatedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    fixturePath,
    bestParams: bestOverall.params,
    calibrationLoss: bestOverall.loss,
    calibrationMetrics: bestOverall.metrics,
    dominatedEventCount: dominatedEvents.length,
    dominatedEvents,
  };

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n", "utf8");
  console.log(`Sweep complete in ${(payload.durationMs / 1000).toFixed(2)}s. Best loss=${bestOverall.loss}, dominatedEvents=${dominatedEvents.length}`);
  console.log(`Best params:`, JSON.stringify(bestOverall.params));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runSweepCli();
}
