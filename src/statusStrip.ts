import type { DecreeBeatState, FormattedMetricDelta } from "./decreeBeat.ts";
import {
  clamp,
  formatTurnCalendar,
  getMandateReadinessIndicators,
  getNominalGdp,
  type MandateReadinessIndicators,
} from "./engine.ts";
import type { GameRun } from "./types.ts";

export type ApprovalTone = "danger" | "warning" | "caution" | "stable" | "propaganda";

export interface StatusStripSnapshot {
  treasury: number;
  moneySupply: number;
  nominalGdp: number;
  nominalGdpDisplay: string;
  nominalGdpDeltaText: string;
  nominalGdpDeltaSign: "pos" | "neg" | "neutral";
  approvalCensored: boolean;
  approvalDisplay: string;
  approvalMeterPercent: number;
  approvalDeltaText: string;
  approvalDeltaSign: "pos" | "neg" | "neutral";
  approvalTone: ApprovalTone;
  approvalCue: string;
  year4Emphasis: boolean;
  mandateIndicators: MandateReadinessIndicators;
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
  if (roundedApproval < 25) return "danger";
  if (roundedApproval < 50) return "warning";
  if (roundedApproval <= 55) return "caution";
  return "stable";
}

const APPROVAL_CUES: Record<ApprovalTone, string> = {
  propaganda: "Press Censorship Active",
  danger: "Regime Stability Critical",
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

  const currentNominalGdp = getNominalGdp(run.vars);
  const nominalGdp = Math.round(currentNominalGdp);
  const nominalGdpDisplay = nominalGdp.toLocaleString("en-US");
  let nominalGdpDeltaText = "—";
  let nominalGdpDeltaSign: "pos" | "neg" | "neutral" = "neutral";

  if (run.history.length >= 2) {
    const prevNominalGdp = getNominalGdp(run.history[run.history.length - 2]);
    if (prevNominalGdp > 0) {
      const pct = Math.round(((currentNominalGdp - prevNominalGdp) / prevNominalGdp) * 1000) / 10;
      if (pct > 0) {
        nominalGdpDeltaText = `+${pct.toFixed(1)}%`;
        nominalGdpDeltaSign = "pos";
      } else if (pct < 0) {
        nominalGdpDeltaText = `${pct.toFixed(1)}%`;
        nominalGdpDeltaSign = "neg";
      } else {
        nominalGdpDeltaText = "0.0%";
      }
    }
  }

  const mandateIndicators = getMandateReadinessIndicators(run);

  const approvalCensored =
    run.phase === "AUTHORITARIAN_OVERTIME" && (run.flags.pressCensoredTurns ?? 0) > 0;

  if (approvalCensored) {
    return {
      treasury,
      moneySupply,
      nominalGdp,
      nominalGdpDisplay,
      nominalGdpDeltaText,
      nominalGdpDeltaSign,
      approvalCensored: true,
      approvalDisplay: "99%",
      approvalMeterPercent: 99,
      approvalDeltaText: "State Poll",
      approvalDeltaSign: "neutral",
      approvalTone: "propaganda",
      approvalCue: APPROVAL_CUES.propaganda,
      year4Emphasis: false,
      mandateIndicators,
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
  const isYear4 =
    run.phase === "TERM_1" && formatTurnCalendar(run.turn, run.maxTurns).year === 4;
  const year4Emphasis = isYear4 && approvalTone === "warning";
  const approvalCue = year4Emphasis
    ? "Year 4 Election Risk — Below 50%"
    : APPROVAL_CUES[approvalTone];

  return {
    treasury,
    moneySupply,
    nominalGdp,
    nominalGdpDisplay,
    nominalGdpDeltaText,
    nominalGdpDeltaSign,
    approvalCensored: false,
    approvalDisplay: `${roundedApproval}%`,
    approvalMeterPercent: roundedApproval,
    approvalDeltaText,
    approvalDeltaSign,
    approvalTone,
    approvalCue,
    year4Emphasis,
    mandateIndicators,
  };
}

type PillTone = "ok" | "warn" | "danger";

const CAPITAL_TONES: Record<MandateReadinessIndicators["capitalStatus"], PillTone> = {
  "Expanding / Intact": "ok",
  Eroding: "warn",
  "Contracting Severely": "danger",
};

const MARKET_TONES: Record<MandateReadinessIndicators["marketStatus"], PillTone> = {
  Clear: "ok",
  "Informal Leakage": "warn",
  "Shelves Strained": "danger",
};

const PRICE_TONES: Record<MandateReadinessIndicators["pricePressure"], PillTone> = {
  Stable: "ok",
  "Street Prices Heating Up": "danger",
};

const BULLION_TONES: Record<MandateReadinessIndicators["bullionStatus"], PillTone> = {
  Backed: "ok",
  "Bullion Thinning": "warn",
  "Convertibility Suspended": "danger",
};

function renderMandatePill(
  key: string,
  label: string,
  value: string,
  tone: PillTone,
  shifted = false,
): string {
  const classes = ["mandate-pill", `mandate-pill-${tone}`, shifted ? "mandate-pill-shifted" : ""]
    .filter(Boolean)
    .join(" ");
  const shiftedAttr = shifted ? ' data-shifted="true"' : "";
  return `<span class="${classes}" data-pill="${key}"${shiftedAttr}><span class="mandate-pill-label">${escapeHtml(label)}:</span> <span class="mandate-pill-value">${escapeHtml(value)}</span></span>`;
}

function renderMandateCues(
  indicators: MandateReadinessIndicators,
  decreeBeat?: DecreeBeatState | null,
): string {
  const shifts = decreeBeat?.mandateShifts;
  return `
    <div class="mandate-cues${decreeBeat ? " mandate-cues-beat" : ""}" aria-label="Mandate and Economic Conditions">
      ${renderMandatePill("productive-base", "Productive Base", indicators.capitalStatus, CAPITAL_TONES[indicators.capitalStatus], Boolean(shifts?.productiveBase))}
      ${renderMandatePill("market-integrity", "Market Integrity", indicators.marketStatus, MARKET_TONES[indicators.marketStatus], Boolean(shifts?.marketIntegrity))}
      ${renderMandatePill("street-price-pressure", "Street-Price Pressure", indicators.pricePressure, PRICE_TONES[indicators.pricePressure], Boolean(shifts?.streetPricePressure))}
      ${renderMandatePill("monetary-backing", "Monetary Backing", indicators.bullionStatus, BULLION_TONES[indicators.bullionStatus], Boolean(shifts?.monetaryBacking))}
    </div>
  `;
}

function renderStatusDelta(delta: FormattedMetricDelta, highlight: boolean): string {
  const classes = ["status-delta", `delta-${delta.sign}`, highlight ? "status-delta-beat" : ""]
    .filter(Boolean)
    .join(" ");
  return `<span class="${classes}">${escapeHtml(delta.text)}</span>`;
}

/**
 * Renders the top Status Strip (Treasury, Approval Rating, Money Supply, Nominal GDP)
 * and compact qualitative Mandate-readiness cues.
 * Accepts only resolved GameRun state so pending Decision Desk controls never live-preview.
 */
export function renderStatusStrip(run: GameRun, decreeBeat?: DecreeBeatState | null): string {
  const vm = getStatusStripViewModel(run);
  const thresholdMarks = vm.approvalCensored
    ? ""
    : `<span class="threshold-mark threshold-election" style="left: 50%" title="50% Election Threshold"></span>`;
  const isBeat = Boolean(decreeBeat);
  const beatItemClass = isBeat ? " status-item-beat" : "";
  const approvalClasses = [
    "status-item",
    `status-tone-${vm.approvalTone}`,
    vm.year4Emphasis ? "approval-year4-emphasis" : "",
    isBeat ? "status-item-beat" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const treasuryDeltaHtml = decreeBeat
    ? renderStatusDelta(decreeBeat.treasuryDelta, true)
    : "";
  const approvalDeltaHtml = decreeBeat
    ? renderStatusDelta(decreeBeat.approvalDelta, true)
    : renderStatusDelta({ text: vm.approvalDeltaText, sign: vm.approvalDeltaSign }, false);
  const moneySupplyDeltaHtml = decreeBeat
    ? renderStatusDelta(decreeBeat.moneySupplyDelta, true)
    : "";
  const nominalGdpDeltaHtml = decreeBeat
    ? renderStatusDelta(decreeBeat.nominalGdpDelta, true)
    : renderStatusDelta({ text: vm.nominalGdpDeltaText, sign: vm.nominalGdpDeltaSign }, false);

  return `
    <section class="status-strip${isBeat ? " status-strip-beat" : ""}" aria-label="Republic Status Strip">
      <div class="status-item status-tone-normal${beatItemClass}" data-metric="treasury">
        <span class="status-label">Treasury</span>
        <div class="status-value-row">
          <span class="status-value">${vm.treasury}</span>
          ${treasuryDeltaHtml}
        </div>
      </div>

      <div class="${approvalClasses}" data-metric="approval">
        <span class="status-label">Approval Rating</span>
        <div class="status-value-row">
          <span class="status-value">${escapeHtml(vm.approvalDisplay)}</span>
          ${approvalDeltaHtml}
        </div>
        <div class="approval-meter" aria-hidden="true">
          <div class="approval-meter-fill" style="width: ${vm.approvalMeterPercent}%"></div>
          ${thresholdMarks}
        </div>
        <span class="status-cue">${escapeHtml(vm.approvalCue)}</span>
      </div>

      <div class="status-item status-tone-normal${beatItemClass}" data-metric="money-supply">
        <span class="status-label">Money Supply</span>
        <div class="status-value-row">
          <span class="status-value">${vm.moneySupply}</span>
          ${moneySupplyDeltaHtml}
        </div>
      </div>

      <div class="status-item status-tone-normal${beatItemClass}" data-metric="nominal-gdp">
        <span class="status-label">Nominal GDP</span>
        <div class="status-value-row">
          <span class="status-value">${escapeHtml(vm.nominalGdpDisplay)}</span>
          ${nominalGdpDeltaHtml}
        </div>
      </div>
    </section>
    ${renderMandateCues(vm.mandateIndicators, decreeBeat)}
  `;
}
