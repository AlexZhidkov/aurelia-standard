import { clamp } from "./engine.ts";
import type { GameRun } from "./types.ts";

export type ApprovalTone = "danger" | "warning" | "caution" | "stable" | "propaganda";

export interface StatusStripSnapshot {
  treasury: number;
  moneySupply: number;
  approvalCensored: boolean;
  approvalDisplay: string;
  approvalMeterPercent: number;
  approvalDeltaText: string;
  approvalDeltaSign: "pos" | "neg" | "neutral";
  approvalTone: ApprovalTone;
  approvalCue: string;
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getApprovalTone(roundedApproval: number): Exclude<ApprovalTone, "propaganda"> {
  if (roundedApproval <= 25) return "danger";
  if (roundedApproval < 50) return "warning";
  if (roundedApproval <= 55) return "caution";
  return "stable";
}

const APPROVAL_CUES: Record<ApprovalTone, string> = {
  propaganda: "Press Censorship Active",
  danger: "Near 15% coup danger",
  warning: "Below 50% election",
  caution: "Near 50% election",
  stable: "Above 50% election",
};

/**
 * Computes the Status Strip display state strictly from resolved GameRun state.
 */
export function getStatusStripViewModel(run: GameRun): StatusStripSnapshot {
  const treasury = Math.round(run.vars.treasuryCash);
  const moneySupply = Math.round(run.vars.moneySupply);

  const approvalCensored =
    run.phase === "AUTHORITARIAN_OVERTIME" && (run.flags.pressCensoredTurns ?? 0) > 0;

  if (approvalCensored) {
    return {
      treasury,
      moneySupply,
      approvalCensored: true,
      approvalDisplay: "99%",
      approvalMeterPercent: 99,
      approvalDeltaText: "State Poll",
      approvalDeltaSign: "neutral",
      approvalTone: "propaganda",
      approvalCue: APPROVAL_CUES.propaganda,
    };
  }

  const roundedApproval = clamp(Math.round(run.vars.approval), 0, 100);
  let approvalDeltaText = "—";
  let approvalDeltaSign: "pos" | "neg" | "neutral" = "neutral";

  if (run.history.length >= 2) {
    const prevApproval = clamp(Math.round(run.history[run.history.length - 2].approval), 0, 100);
    const delta = roundedApproval - prevApproval;
    if (delta > 0) {
      approvalDeltaText = `+${delta}%`;
      approvalDeltaSign = "pos";
    } else if (delta < 0) {
      approvalDeltaText = `${delta}%`;
      approvalDeltaSign = "neg";
    } else {
      approvalDeltaText = "0%";
    }
  }

  const approvalTone = getApprovalTone(roundedApproval);

  return {
    treasury,
    moneySupply,
    approvalCensored: false,
    approvalDisplay: `${roundedApproval}%`,
    approvalMeterPercent: roundedApproval,
    approvalDeltaText,
    approvalDeltaSign,
    approvalTone,
    approvalCue: APPROVAL_CUES[approvalTone],
  };
}

/**
 * Renders the top Status Strip (Treasury, Approval Rating, Money Supply).
 * Accepts only resolved GameRun state so pending Decision Desk controls never live-preview.
 */
export function renderStatusStrip(run: GameRun): string {
  const vm = getStatusStripViewModel(run);
  const thresholdMarks = vm.approvalCensored
    ? ""
    : `<span class="threshold-mark threshold-coup" style="left: 15%" title="15% Coup Threshold"></span>
       <span class="threshold-mark threshold-election" style="left: 50%" title="50% Election Threshold"></span>`;

  return `
    <section class="status-strip" aria-label="Republic Status Strip">
      <div class="status-item status-tone-normal" data-metric="treasury">
        <span class="status-label">Treasury</span>
        <div class="status-value-row">
          <span class="status-value">${vm.treasury}</span>
        </div>
      </div>

      <div class="status-item status-tone-${vm.approvalTone}" data-metric="approval">
        <span class="status-label">Approval Rating</span>
        <div class="status-value-row">
          <span class="status-value">${escapeHtml(vm.approvalDisplay)}</span>
          <span class="status-delta delta-${vm.approvalDeltaSign}">${escapeHtml(vm.approvalDeltaText)}</span>
        </div>
        <div class="approval-meter" aria-hidden="true">
          <div class="approval-meter-fill" style="width: ${vm.approvalMeterPercent}%"></div>
          ${thresholdMarks}
        </div>
        <span class="status-cue">${escapeHtml(vm.approvalCue)}</span>
      </div>

      <div class="status-item status-tone-normal" data-metric="money-supply">
        <span class="status-label">Money Supply</span>
        <div class="status-value-row">
          <span class="status-value">${vm.moneySupply}</span>
        </div>
      </div>
    </section>
  `;
}
