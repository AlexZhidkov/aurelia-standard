import { formatTurnCalendar, getNominalGdp, NOMINAL_GDP_CAPITAL_SCALE } from "./engine.ts";
import type { TurnHistoryEntry } from "./types.ts";

function formatCompactQuarter(turn: number): string {
  const cal = formatTurnCalendar(turn, 16);
  return `Y${cal.year} Q${cal.quarter}`;
}

export function renderPostMortemChartSvg(
  history: TurnHistoryEntry[],
  options?: { isOvertime?: boolean },
): string {
  const width = 760;
  const height = 270;
  const padLeft = 48;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  if (history.length <= 1) {
    return `<svg viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Economic history chart"><text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="#4e5a65" font-family="DM Sans, system-ui, sans-serif" font-size="13">Insufficient quarters recorded</text></svg>`;
  }

  const maxMoney = Math.max(1500, ...history.map((h) => h.moneySupply));
  const maxNominalOrScaledCapital = Math.max(
    1500,
    ...history.map((h) => Math.max(getNominalGdp(h), h.realCapital * NOMINAL_GDP_CAPITAL_SCALE)),
  );
  const maxInflation = Math.max(0.25, ...history.map((h) => h.inflationRate));

  const xFor = (idx: number): number =>
    padLeft + (idx / Math.max(1, history.length - 1)) * plotW;

  const yForNormalized = (value: number, maxVal: number): number =>
    padTop + plotH - Math.min(1, Math.max(0, value / maxVal)) * plotH;

  const moneyPoints = history
    .map((h, i) => `${xFor(i).toFixed(1)},${yForNormalized(h.moneySupply, maxMoney).toFixed(1)}`)
    .join(" ");

  const nominalGdpPoints = history
    .map(
      (h, i) =>
        `${xFor(i).toFixed(1)},${yForNormalized(getNominalGdp(h), maxNominalOrScaledCapital).toFixed(1)}`,
    )
    .join(" ");

  const capitalPoints = history
    .map(
      (h, i) =>
        `${xFor(i).toFixed(1)},${yForNormalized(h.realCapital * NOMINAL_GDP_CAPITAL_SCALE, maxNominalOrScaledCapital).toFixed(1)}`,
    )
    .join(" ");

  const inflationPoints = history
    .map((h, i) => `${xFor(i).toFixed(1)},${yForNormalized(h.inflationRate, maxInflation).toFixed(1)}`)
    .join(" ");

  const firstTurn = history[0].turn;
  const lastTurn = history[history.length - 1].turn;

  let boundaryMarker = "";
  if (options?.isOvertime && lastTurn > 16) {
    let t16Idx = -1;
    for (let i = history.length - 1; i >= 0; i -= 1) {
      if (history[i].turn === 16) {
        t16Idx = i;
        break;
      }
    }
    if (t16Idx > 0 && t16Idx < history.length - 1) {
      const bx = xFor(t16Idx);
      const label = "Y4 Q4 · Term 2";
      const alignEnd = bx > padLeft + plotW - 72;
      const anchor = alignEnd ? "end" : "start";
      const textX = alignEnd
        ? Math.max(padLeft + 4, bx - 4)
        : Math.min(padLeft + plotW - 4, bx + 4);
      boundaryMarker = `
      <line x1="${bx.toFixed(1)}" y1="${padTop}" x2="${bx.toFixed(1)}" y2="${padTop + plotH}" stroke="#9e2a2b" stroke-width="1" stroke-dasharray="3 3" />
      <text x="${textX.toFixed(1)}" y="${padTop + 12}" text-anchor="${anchor}" font-family="DM Sans, system-ui, sans-serif" font-size="11" font-weight="600" fill="#9e2a2b">${label}</text>`;
    }
  }

  return `
    <svg viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Nominal GDP, Real Capital, Money Supply, and Visible Inflation Chart">
      <line x1="${padLeft}" y1="${padTop}" x2="${padLeft}" y2="${padTop + plotH}" stroke="#1c2530" stroke-width="1.5" />
      <line x1="${padLeft}" y1="${padTop + plotH}" x2="${padLeft + plotW}" y2="${padTop + plotH}" stroke="#1c2530" stroke-width="1.5" />
      <line x1="${padLeft}" y1="${padTop + plotH * 0.5}" x2="${padLeft + plotW}" y2="${padTop + plotH * 0.5}" stroke="#d5dce0" stroke-dasharray="4 4" />${boundaryMarker}
      <polyline data-series="money-supply" fill="none" stroke="#94600c" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${moneyPoints}" />
      <polyline data-series="nominal-gdp" fill="none" stroke="#1e4e8c" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${nominalGdpPoints}" />
      <polyline data-series="real-capital" fill="none" stroke="#1b5e42" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${capitalPoints}" />
      <polyline data-series="inflation" fill="none" stroke="#9e2a2b" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${inflationPoints}" />
      <text x="${padLeft}" y="${height - 10}" font-family="DM Sans, system-ui, sans-serif" font-size="11" font-weight="500" fill="#4e5a65">${formatCompactQuarter(firstTurn)}</text>
      <text x="${padLeft + plotW}" y="${height - 10}" text-anchor="end" font-family="DM Sans, system-ui, sans-serif" font-size="11" font-weight="500" fill="#4e5a65">${formatCompactQuarter(lastTurn)}</text>
      <text x="${padLeft - 8}" y="${padTop + 8}" text-anchor="end" font-family="DM Sans, system-ui, sans-serif" font-size="10" fill="#4e5a65">High</text>
      <text x="${padLeft - 8}" y="${padTop + plotH}" text-anchor="end" font-family="DM Sans, system-ui, sans-serif" font-size="10" fill="#4e5a65">0</text>
    </svg>
  `;
}
