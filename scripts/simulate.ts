import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { GameEvent, GameStatus, SocietyGrade } from "../src/types.ts";
import { DEFAULT_FIXTURE_PATH, resolveFallbackEvents } from "./exportEvents.ts";
import {
  ALL_AGENTS,
  TIER1_PERSONAS,
  TIER1_STATIC_BASELINES,
  TIER2_AGENT,
  TIER3_AGENT,
} from "./sim/agents.ts";
import { parseSeedRange } from "./sim/rng.ts";
import { indexEventCatalog, runSimulation } from "./sim/runner.ts";
import type { AgentPolicy, SimulationRunResult } from "./sim/types.ts";

export interface AgentSummaryStats {
  policyId: string;
  label: string;
  tier: 1 | 2 | 3;
  runs: number;
  outcomes: Record<GameStatus, number>;
  overtimeEntryRate: number;
  soundMoneyWinRate: number;
  avgCollapseTurn: number | null;
  earlyDeathRateLt8: number;
  gradeSpread: Record<SocietyGrade, number>;
  turn16ApprovalHistogram: Record<string, number>;
  treasuryPercentiles: Record<number, { p10: number; p50: number; p90: number }>;
}

export interface CardChoiceTelemetry {
  eventId: string;
  title: string;
  kind: string;
  totalSeen: number;
  choices: Array<{
    choiceId: string;
    label: string;
    picks: number;
    pickRate: number;
    dominatedFlag: "LOW_<5%" | "HIGH_>95%" | null;
  }>;
}

export interface BaselineReport {
  generatedAt: string;
  fixturePath: string;
  eventCount: number;
  seedSpec: string;
  seedCount: number;
  durationMs: number;
  deadSeedCount: number;
  deadSeeds: number[];
  agents: AgentSummaryStats[];
  cardTelemetry: CardChoiceTelemetry[];
}

const TREASURY_SAMPLE_TURNS = [1, 4, 8, 12, 16] as const;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
  return Math.round(sorted[idx] * 10) / 10;
}

function isCollapseStatus(status: GameStatus): boolean {
  return (
    status === "ECONOMIC_COLLAPSE_INFLATION" ||
    status === "ECONOMIC_COLLAPSE_CAPITAL" ||
    status === "POLITICAL_COUP" ||
    status === "SOVEREIGN_DEFAULT" ||
    status === "REGIME_COLLAPSE"
  );
}

export function summarizeAgentRuns(
  policy: AgentPolicy,
  results: readonly SimulationRunResult[],
): AgentSummaryStats {
  const outcomes: Record<GameStatus, number> = {
    ACTIVE: 0,
    WON: 0,
    ECONOMIC_COLLAPSE_INFLATION: 0,
    ECONOMIC_COLLAPSE_CAPITAL: 0,
    POLITICAL_COUP: 0,
    ELECTION_LOST: 0,
    REGIME_COLLAPSE: 0,
    SOVEREIGN_DEFAULT: 0,
  };
  const gradeSpread: Record<SocietyGrade, number> = { S: 0, A: 0, B: 0, C: 0, D: 0, F: 0 };
  const hist: Record<string, number> = {
    "<25": 0,
    "25-39": 0,
    "40-49": 0,
    "50-59": 0,
    "60+": 0,
  };

  let overtimeCount = 0;
  let soundMoneyWins = 0;
  let earlyDeaths = 0;
  const collapseTurns: number[] = [];
  const treasurySamples: Record<number, number[]> = { 1: [], 4: [], 8: [], 12: [], 16: [] };

  for (const r of results) {
    outcomes[r.status] += 1;
    if (r.enteredOvertime) overtimeCount += 1;
    if (r.status === "WON" && r.passedSoundMoneyCriteria) soundMoneyWins += 1;
    if (r.finalGrade) gradeSpread[r.finalGrade] += 1;

    if (isCollapseStatus(r.status)) {
      collapseTurns.push(r.finalTurn);
      if (r.finalTurn < 8) earlyDeaths += 1;
    }

    if (r.turn16Approval !== null) {
      const a = r.turn16Approval;
      if (a < 25) hist["<25"] += 1;
      else if (a < 40) hist["25-39"] += 1;
      else if (a < 50) hist["40-49"] += 1;
      else if (a < 60) hist["50-59"] += 1;
      else hist["60+"] += 1;
    }

    for (const t of TREASURY_SAMPLE_TURNS) {
      if (r.treasuryByTurn[t] !== undefined) {
        treasurySamples[t].push(r.treasuryByTurn[t]);
      }
    }
  }

  const treasuryPercentiles: Record<number, { p10: number; p50: number; p90: number }> = {};
  for (const t of TREASURY_SAMPLE_TURNS) {
    const sorted = [...treasurySamples[t]].sort((a, b) => a - b);
    treasuryPercentiles[t] = {
      p10: percentile(sorted, 0.1),
      p50: percentile(sorted, 0.5),
      p90: percentile(sorted, 0.9),
    };
  }

  const n = results.length || 1;
  return {
    policyId: policy.id,
    label: policy.label,
    tier: policy.tier,
    runs: results.length,
    outcomes,
    overtimeEntryRate: overtimeCount / n,
    soundMoneyWinRate: soundMoneyWins / n,
    avgCollapseTurn:
      collapseTurns.length > 0
        ? Math.round((collapseTurns.reduce((a, b) => a + b, 0) / collapseTurns.length) * 10) / 10
        : null,
    earlyDeathRateLt8: earlyDeaths / n,
    gradeSpread,
    turn16ApprovalHistogram: hist,
    treasuryPercentiles,
  };
}

export function computeCardTelemetry(
  events: readonly GameEvent[],
  results: readonly SimulationRunResult[],
): CardChoiceTelemetry[] {
  const counts = new Map<string, Map<string, number>>();
  for (const r of results) {
    for (const pick of r.choicePicks) {
      let byChoice = counts.get(pick.eventId);
      if (!byChoice) {
        byChoice = new Map<string, number>();
        counts.set(pick.eventId, byChoice);
      }
      byChoice.set(pick.choiceId, (byChoice.get(pick.choiceId) ?? 0) + 1);
    }
  }

  return events.map((ev) => {
    const byChoice = counts.get(ev.id) ?? new Map<string, number>();
    let totalSeen = 0;
    for (const c of ev.choices) {
      totalSeen += byChoice.get(c.id) ?? 0;
    }

    const choices = ev.choices.map((c) => {
      const picks = byChoice.get(c.id) ?? 0;
      const pickRate = totalSeen > 0 ? picks / totalSeen : 0;
      let dominatedFlag: "LOW_<5%" | "HIGH_>95%" | null = null;
      if (totalSeen >= 20) {
        if (pickRate < 0.05) dominatedFlag = "LOW_<5%";
        else if (pickRate > 0.95) dominatedFlag = "HIGH_>95%";
      }
      return {
        choiceId: c.id,
        label: c.label,
        picks,
        pickRate: Math.round(pickRate * 1000) / 1000,
        dominatedFlag,
      };
    });

    return {
      eventId: ev.id,
      title: ev.title,
      kind: ev.kind,
      totalSeen,
      choices,
    };
  });
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function formatMarkdownReport(report: BaselineReport): string {
  const lines: string[] = [];
  lines.push("# Stage 1 Baseline Simulation Report (`fiat-trap-4y` Unmodified Engine)");
  lines.push("");
  lines.push(`- **Generated:** ${report.generatedAt}`);
  lines.push(`- **Fixture:** \`${report.fixturePath}\` (${report.eventCount} events)`);
  lines.push(`- **Seeds:** \`${report.seedSpec}\` (${report.seedCount} seeds per agent)`);
  lines.push(`- **Total Runtime:** ${(report.durationMs / 1000).toFixed(2)}s`);
  lines.push(`- **Dead Seeds (Tier 3 dies <= Turn 6):** ${report.deadSeedCount}`);
  lines.push("");

  lines.push("## 1. Outcome Distributions Across Agent Tiers");
  lines.push("");
  lines.push(
    "| Agent | Tier | WON | ELECTION_LOST | Overtime% | Inflation | Capital | Coup | Default | Avg Collapse | Early Death (<T8) |",
  );
  lines.push(
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  );

  for (const a of report.agents) {
    const n = a.runs || 1;
    lines.push(
      `| ${a.label} | T${a.tier} | ${pct(a.outcomes.WON / n)} | ${pct(a.outcomes.ELECTION_LOST / n)} | ${pct(a.overtimeEntryRate)} | ${pct(a.outcomes.ECONOMIC_COLLAPSE_INFLATION / n)} | ${pct(a.outcomes.ECONOMIC_COLLAPSE_CAPITAL / n)} | ${pct(a.outcomes.POLITICAL_COUP / n)} | ${pct(a.outcomes.SOVEREIGN_DEFAULT / n)} | ${a.avgCollapseTurn ?? "—"} | ${pct(a.earlyDeathRateLt8)} |`,
    );
  }
  lines.push("");

  lines.push("## 2. Baseline Diagnosis Highlights");
  lines.push("");
  const static25 = report.agents.find((a) => a.policyId === "static_t25_cheapest");
  const static15 = report.agents.find((a) => a.policyId === "static_t15_cheapest");
  if (static25 && static15) {
    lines.push(
      `- **25% Tax Snowball:** \`static_t25_cheapest\` reaches median Treasury **${static25.treasuryPercentiles[8]?.p50 ?? 0}** at Turn 8 and **${static25.treasuryPercentiles[16]?.p50 ?? 0}** at Turn 16 (vs. **${static15.treasuryPercentiles[8]?.p50 ?? 0}** and **${static15.treasuryPercentiles[16]?.p50 ?? 0}** for \`static_t15_cheapest\`).`,
    );
  }
  const maxWin = Math.max(...report.agents.map((a) => a.soundMoneyWinRate));
  lines.push(
    `- **Sound-Money Mandate Win Rate:** **${pct(maxWin)}** across all agents (confirming \`allowWinState = false\` on unmodified \`fiat-trap-4y\`).`,
  );

  const dominated = report.cardTelemetry.filter((c) =>
    c.choices.some((ch) => ch.dominatedFlag !== null),
  );
  lines.push(
    `- **Strictly Dominated Choices (<5% or >95% pick rate across Tier 1 personas):** ${dominated.length} of ${report.cardTelemetry.length} events exhibit dominated choices.`,
  );
  lines.push("");

  lines.push("## 3. Treasury Trajectory Percentiles, Society Grades & Turn 16 Approval Histogram");
  lines.push("");
  lines.push("| Agent | T4 (p10/p50/p90) | T8 (p10/p50/p90) | T16 (p10/p50/p90) | Grades (S/A/B/C/D/F) | T16 Approval (<25 / 25-39 / 40-49 / 50-59 / 60+) |");
  lines.push("| --- | --- | --- | --- | --- | --- |");
  for (const a of report.agents.filter((ag) => ag.tier !== 1 || !ag.policyId.startsWith("static_") || ag.policyId.includes("t25"))) {
    const fmt = (t: number) => {
      const p = a.treasuryPercentiles[t];
      return p ? `${p.p10}/${p.p50}/${p.p90}` : "—";
    };
    const g = a.gradeSpread;
    const h = a.turn16ApprovalHistogram;
    const histStr = `${h["<25"]}/${h["25-39"]}/${h["40-49"]}/${h["50-59"]}/${h["60+"]}`;
    lines.push(
      `| ${a.label} | ${fmt(4)} | ${fmt(8)} | ${fmt(16)} | ${g.S}/${g.A}/${g.B}/${g.C}/${g.D}/${g.F} | ${histStr} |`,
    );
  }
  lines.push("");

  lines.push("## 4. Dominated Card Choices (Tier 1 Personas)");
  lines.push("");
  if (dominated.length === 0) {
    lines.push("None detected.");
  } else {
    lines.push("| Event ID | Kind | Seen | Dominated Choices |");
    lines.push("| --- | --- | --- | --- |");
    for (const c of dominated.slice(0, 30)) {
      const flags = c.choices
        .filter((ch) => ch.dominatedFlag !== null)
        .map((ch) => `\`${ch.choiceId}\` (${pct(ch.pickRate)}, ${ch.dominatedFlag})`)
        .join(", ");
      lines.push(`| ${c.eventId} | ${c.kind} | ${c.totalSeen} | ${flags} |`);
    }
  }
  lines.push("");

  return lines.join("\n");
}

function loadEvents(fixturePath: string): GameEvent[] {
  if (existsSync(fixturePath)) {
    return JSON.parse(readFileSync(fixturePath, "utf8")) as GameEvent[];
  }
  return resolveFallbackEvents().events;
}

function parseArgs(argv: string[]) {
  let seedSpec = "1..1000";
  let fixturePath = DEFAULT_FIXTURE_PATH;
  let outJson = resolve(process.cwd(), "scripts/fixtures/stage1-baseline-report.json");
  let outMd = resolve(process.cwd(), "docs/stage1-baseline-report.md");
  let tiers = new Set([1, 2, 3]);

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--seeds" && argv[i + 1]) {
      seedSpec = argv[++i];
    } else if (arg === "--holdout" && argv[i + 1]) {
      seedSpec = argv[++i];
    } else if (arg === "--fixture" && argv[i + 1]) {
      fixturePath = resolve(process.cwd(), argv[++i]);
    } else if (arg === "--out-json" && argv[i + 1]) {
      outJson = resolve(process.cwd(), argv[++i]);
    } else if (arg === "--out-md" && argv[i + 1]) {
      outMd = resolve(process.cwd(), argv[++i]);
    } else if (arg === "--tiers" && argv[i + 1]) {
      tiers = new Set(argv[++i].split(",").map((x) => Number(x.trim())));
    }
  }

  return { seedSpec, fixturePath, outJson, outMd, tiers };
}

export function runBaselineCli(argv: string[] = process.argv.slice(2)): BaselineReport {
  const { seedSpec, fixturePath, outJson, outMd, tiers } = parseArgs(argv);
  const seeds = parseSeedRange(seedSpec);
  const events = loadEvents(fixturePath);
  const catalog = indexEventCatalog(events);

  const selectedAgents: AgentPolicy[] = [];
  if (tiers.has(1)) {
    selectedAgents.push(...TIER1_PERSONAS, ...TIER1_STATIC_BASELINES);
  }
  if (tiers.has(2)) {
    selectedAgents.push(TIER2_AGENT);
  }
  if (tiers.has(3)) {
    selectedAgents.push(TIER3_AGENT);
  }
  if (selectedAgents.length === 0) {
    selectedAgents.push(...ALL_AGENTS);
  }

  const startMs = Date.now();
  const agentSummaries: AgentSummaryStats[] = [];
  const tier1PersonaResults: SimulationRunResult[] = [];
  const deadSeeds: number[] = [];

  for (const agent of selectedAgents) {
    const results: SimulationRunResult[] = [];
    for (const seed of seeds) {
      const res = runSimulation(seed, catalog, agent);
      results.push(res);
      if (agent.tier === 1 && !agent.id.startsWith("static_")) {
        tier1PersonaResults.push(res);
      }
      if (agent.id === "tier3_exploit_hunter" && isCollapseStatus(res.status) && res.finalTurn <= 6) {
        deadSeeds.push(seed);
      }
    }
    agentSummaries.push(summarizeAgentRuns(agent, results));
  }

  const durationMs = Date.now() - startMs;
  const cardTelemetry = computeCardTelemetry(events, tier1PersonaResults);

  const report: BaselineReport = {
    generatedAt: new Date().toISOString(),
    fixturePath,
    eventCount: events.length,
    seedSpec,
    seedCount: seeds.length,
    durationMs,
    deadSeedCount: deadSeeds.length,
    deadSeeds,
    agents: agentSummaries,
    cardTelemetry,
  };

  mkdirSync(dirname(outJson), { recursive: true });
  writeFileSync(outJson, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  mkdirSync(dirname(outMd), { recursive: true });
  writeFileSync(outMd, formatMarkdownReport(report), "utf8");

  return report;
}

const isCli =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isCli) {
  const report = runBaselineCli();
  console.log(
    `Stage 1 baseline complete: ${report.agents.length} agents × ${report.seedCount} seeds in ${(report.durationMs / 1000).toFixed(2)}s (dead seeds: ${report.deadSeedCount})`,
  );
}
