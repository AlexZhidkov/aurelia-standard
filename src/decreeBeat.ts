import { clamp, getMandateReadinessIndicators, getNominalGdp } from "./engine.ts";
import type { GameRun } from "./types.ts";

export const DECREE_BEAT_DURATION_MS = 1200;

export type DeltaSign = "pos" | "neg" | "neutral";

export interface NumericMetricDelta {
  value: number;
  text: string;
  sign: DeltaSign;
}

export interface FormattedMetricDelta {
  text: string;
  sign: DeltaSign;
}

export interface MandatePillShifts {
  productiveBase: boolean;
  marketIntegrity: boolean;
  streetPricePressure: boolean;
  monetaryBacking: boolean;
}

export interface DecreeBeatState {
  stampLabel: "DECREE ENACTED" | "EMERGENCY DECREE";
  isOvertime: boolean;
  resolvedRun: GameRun;
  treasuryDelta: NumericMetricDelta;
  moneySupplyDelta: NumericMetricDelta;
  approvalDelta: FormattedMetricDelta;
  nominalGdpDelta: FormattedMetricDelta;
  mandateShifts: MandatePillShifts;
}

function formatIntegerDelta(current: number, previous: number, suffix = ""): NumericMetricDelta {
  const value = Math.round(current) - Math.round(previous);
  if (value > 0) {
    return { value, text: `+${value}${suffix}`, sign: "pos" };
  }
  if (value < 0) {
    return { value, text: `${value}${suffix}`, sign: "neg" };
  }
  return { value: 0, text: `0${suffix}`, sign: "neutral" };
}

function formatPercentChangeDelta(current: number, previous: number): FormattedMetricDelta {
  if (previous <= 0) {
    return { text: "—", sign: "neutral" };
  }
  const pct = Math.round(((current - previous) / previous) * 1000) / 10;
  if (pct > 0) {
    return { text: `+${pct.toFixed(1)}%`, sign: "pos" };
  }
  if (pct < 0) {
    return { text: `${pct.toFixed(1)}%`, sign: "neg" };
  }
  return { text: "0.0%", sign: "neutral" };
}

/**
 * Builds the Quarter Decree Beat view state comparing the enacted Quarter's
 * starting run against the newly resolved run.
 */
export function createDecreeBeat(previousRun: GameRun, resolvedRun: GameRun): DecreeBeatState {
  const isOvertime = previousRun.phase === "AUTHORITARIAN_OVERTIME";
  const stampLabel = isOvertime ? "EMERGENCY DECREE" : "DECREE ENACTED";

  const treasuryDelta = formatIntegerDelta(
    resolvedRun.vars.treasuryCash,
    previousRun.vars.treasuryCash,
  );
  const moneySupplyDelta = formatIntegerDelta(
    resolvedRun.vars.moneySupply,
    previousRun.vars.moneySupply,
  );

  const approvalCensored =
    resolvedRun.phase === "AUTHORITARIAN_OVERTIME" &&
    (resolvedRun.flags.pressCensoredTurns ?? 0) > 0;

  const approvalDelta: FormattedMetricDelta = approvalCensored
    ? { text: "State Poll", sign: "neutral" }
    : formatIntegerDelta(
        clamp(Math.round(resolvedRun.vars.approval), 0, 100),
        clamp(Math.round(previousRun.vars.approval), 0, 100),
        "%",
      );

  const nominalGdpDelta = formatPercentChangeDelta(
    getNominalGdp(resolvedRun.vars),
    getNominalGdp(previousRun.vars),
  );

  const prevMandate = getMandateReadinessIndicators(previousRun);
  const nextMandate = getMandateReadinessIndicators(resolvedRun);

  return {
    stampLabel,
    isOvertime,
    resolvedRun,
    treasuryDelta,
    moneySupplyDelta,
    approvalDelta,
    nominalGdpDelta,
    mandateShifts: {
      productiveBase: prevMandate.capitalStatus !== nextMandate.capitalStatus,
      marketIntegrity: prevMandate.marketStatus !== nextMandate.marketStatus,
      streetPricePressure: prevMandate.pricePressure !== nextMandate.pricePressure,
      monetaryBacking: prevMandate.bullionStatus !== nextMandate.bullionStatus,
    },
  };
}
