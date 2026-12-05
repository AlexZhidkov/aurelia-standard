import { formatTurnCalendar, getNominalGdp } from "./engine.ts";
import type { GamePhase, GameRun, GameStatus } from "./types.ts";

export type PostMortemTone = "honorable" | "collapse" | "victory" | "neutral";

export interface PostMortemVerdict {
  badge: string;
  title: string;
  detail: string;
  tone: PostMortemTone;
}

function describeLegacyVerdict(status: GameStatus): PostMortemVerdict {
  const badge = "The Austrian Post-Mortem";
  switch (status) {
    case "WON":
      return {
        badge,
        title: "Full Term Completed",
        detail: "You governed the Republic of Aurelia through all 32 quarters (8 years).",
        tone: "victory",
      };
    case "ECONOMIC_COLLAPSE_INFLATION":
      return {
        badge,
        title: "Hyperinflation Collapse",
        detail: "Street prices spiraled beyond 50% quarterly inflation, destroying the currency.",
        tone: "collapse",
      };
    case "ECONOMIC_COLLAPSE_CAPITAL":
      return {
        badge,
        title: "Capital Destruction",
        detail: "Productive factories, farms, and tools eroded below sustainable levels.",
        tone: "collapse",
      };
    case "POLITICAL_COUP":
      return {
        badge,
        title: "Cabinet Overthrown",
        detail: "Public approval collapsed below 15%, triggering riots and a military coup.",
        tone: "collapse",
      };
    case "ELECTION_LOST":
      return {
        badge,
        title: "Election Defeat",
        detail: "Voters rejected your administration at the ballot box with approval below 50%.",
        tone: "neutral",
      };
    case "REGIME_COLLAPSE":
      return {
        badge,
        title: "Regime Collapse",
        detail: "Emergency rule collapsed under runaway inflation and institutional breakdown.",
        tone: "collapse",
      };
    case "SOVEREIGN_DEFAULT":
      return {
        badge,
        title: "Sovereign Default",
        detail:
          "Foreign debt service overwhelmed the Treasury, cutting off external credit and leaving the Republic unable to fund its quarterly obligations.",
        tone: "collapse",
      };
    default:
      return { badge, title: "Term Ended", detail: "", tone: "neutral" };
  }
}

export function describePostMortemVerdict(run: GameRun): PostMortemVerdict {
  if (run.scenarioId !== "fiat-trap-4y") {
    return describeLegacyVerdict(run.status);
  }

  if (run.status === "WON") {
    return {
      badge: "Sound-Money Mandate",
      title: "Re-elected on the Gold Standard",
      detail:
        "You defended convertibility, held the Money Supply steady, cleared foreign debt, and expanded Real Capital to win a decisive Year 4 democratic mandate.",
      tone: "victory",
    };
  }

  if (run.status === "ELECTION_LOST") {
    const soundMoneyIntact =
      run.turn === 16 &&
      run.flags.goldStandardActive &&
      run.vars.moneySupply <= 1050 &&
      (run.finalGrade === "S" || run.finalGrade === "A");
    if (soundMoneyIntact) {
      return {
        badge: "Honorable Defeat",
        title: "You Saved the Republic's Sound Money",
        detail: `Voters rejected austerity at the Year 4 ballot box, yet your defense of the gold standard and real capital preserved Aurelia's prosperity (Society Grade ${run.finalGrade}).`,
        tone: "honorable",
      };
    }

    return {
      badge: "Term 1 Defeat",
      title: "Election Defeat",
      detail: "Voters rejected your administration at the Year 4 ballot box with approval below 50%.",
      tone: "neutral",
    };
  }

  if (run.phase === "TERM_1") {
    switch (run.status) {
      case "ECONOMIC_COLLAPSE_INFLATION":
        return {
          badge: "Term 1 Collapse",
          title: "First-Term Hyperinflation Collapse",
          detail: "Unchecked monetary expansion overwhelmed the 2-quarter Cantillon lag, shattering prices before the Year 4 election.",
          tone: "collapse",
        };
      case "ECONOMIC_COLLAPSE_CAPITAL":
        return {
          badge: "Term 1 Collapse",
          title: "First-Term Capital Destruction",
          detail: "Rising time preference and market distortions hollowed out productive factories and farms before Term 1 could finish.",
          tone: "collapse",
        };
      case "POLITICAL_COUP":
        return {
          badge: "Term 1 Collapse",
          title: "First-Term Cabinet Overthrown",
          detail: "Public approval plunged below 15% under economic distress, triggering riots and a military coup before the Year 4 election.",
          tone: "collapse",
        };
      case "SOVEREIGN_DEFAULT":
        return {
          badge: "Term 1 Collapse",
          title: "First-Term Sovereign Default",
          detail:
            "Mounting foreign debt interest crossed half of tax revenue, severing external credit and leaving the Treasury mathematically unable to fund the quarter before the Year 4 election.",
          tone: "collapse",
        };
    }
  }

  if (run.phase === "AUTHORITARIAN_OVERTIME") {
    const badge = "Road to Serfdom";
    switch (run.status) {
      case "ECONOMIC_COLLAPSE_INFLATION":
        return {
          badge,
          title: "Pyrrhic Victory Consumed by Hyperinflation",
          detail:
            "The Year 4, Q4 stimulus secured re-election, but second-term money printing and dictatorial decrees could not outrun the currency's destruction.",
          tone: "collapse",
        };
      case "ECONOMIC_COLLAPSE_CAPITAL":
        return {
          badge,
          title: "Pyrrhic Victory Ended in Capital Ruin",
          detail:
            "Buying re-election in Year 4, Q4 unleashed runaway inflation and hollowed out the Republic's productive base; emergency rationing and asset seizures accelerated the collapse.",
          tone: "collapse",
        };
      case "POLITICAL_COUP":
        return {
          badge,
          title: "Pyrrhic Re-election Overthrown",
          detail:
            "Year 4, Q4 stimulus could not buy lasting legitimacy; second-term hyperinflation, press censorship, and shortages provoked a military coup.",
          tone: "collapse",
        };
      case "SOVEREIGN_DEFAULT":
        return {
          badge,
          title: "Pyrrhic Victory Ended in Sovereign Default",
          detail:
            "Buying re-election in Year 4, Q4 piled debt service onto a shrinking real economy until foreign creditors cut off lending and the regime defaulted on its obligations.",
          tone: "collapse",
        };
      case "REGIME_COLLAPSE":
      default:
        return {
          badge,
          title: "The Road to Serfdom Complete",
          detail:
            "The Year 4, Q4 Pyrrhic re-election trapped the Republic in escalating inflation and authoritarian decrees until the regime collapsed under its own weight.",
          tone: "collapse",
        };
    }
  }

  return describeLegacyVerdict(run.status);
}

export function formatElectionCountdown(
  turn: number,
  maxTurns: number,
  phase: GamePhase = "TERM_1",
): string {
  if (phase === "AUTHORITARIAN_OVERTIME") {
    return "Second Term · Emergency Rule";
  }
  const cal = formatTurnCalendar(turn, maxTurns);
  const label = maxTurns <= 16 ? "Year 4 Election" : `Election #${cal.electionNumber}`;
  if (cal.quartersToElection === 0) {
    return `${label} This Quarter`;
  }
  const unit = cal.quartersToElection === 1 ? "Quarter" : "Quarters";
  return `${cal.quartersToElection} ${unit} to ${label}`;
}

export function renderPostMortemMetrics(run: GameRun): string {
  const finalEntry = run.history[run.history.length - 1];
  const finalNominalGdp = Math.round(getNominalGdp(finalEntry)).toLocaleString("en-US");

  return `
          <div class="postmortem-metrics" aria-label="Final Economic Metrics">
            <div class="postmortem-metric">
              <span class="postmortem-metric-label">Final Nominal GDP:</span>
              <strong class="postmortem-metric-value">${finalNominalGdp}</strong>
            </div>
            <div class="postmortem-metric">
              <span class="postmortem-metric-label">Final Real Capital:</span>
              <strong class="postmortem-metric-value">${finalEntry.realCapital.toFixed(1)}</strong>
            </div>
            <div class="postmortem-metric">
              <span class="postmortem-metric-label">Money Supply:</span>
              <strong class="postmortem-metric-value">${Math.round(finalEntry.moneySupply)}</strong>
            </div>
            <div class="postmortem-metric">
              <span class="postmortem-metric-label">Foreign Debt:</span>
              <strong class="postmortem-metric-value">${Math.round(finalEntry.foreignDebt)}</strong>
            </div>
            <div class="postmortem-metric">
              <span class="postmortem-metric-label">Score:</span>
              <strong class="postmortem-metric-value">${run.finalScore ?? 0}</strong>
            </div>
          </div>
  `;
}
