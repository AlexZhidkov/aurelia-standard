import {
  getBriefingPersonaViewModel,
  type BriefingPersonaViewModel,
} from "./briefingPersonas.ts";
import type { DecreeBeatState } from "./decreeBeat.ts";
import {
  evaluateTurnFundability,
  formatChoiceApprovalDelta,
  formatChoiceSummary,
  formatChoiceTreasuryDelta,
  formatTurnCalendar,
  projectQuarterlyBudget,
  type QuarterlyBudgetProjection,
  type TurnFundability,
} from "./engine.ts";
import { escapeHtml, renderStatusStrip } from "./statusStrip.ts";
import type { GameRun } from "./types.ts";

export { escapeHtml };

export interface DecisionDeskControls {
  mobileTab: "briefings" | "decisions";
  selectedChoiceId: string | null;
  choiceSummaries: Record<string, string>;
  taxRate: number;
  moneyPrinted: number;
  suspendGold: boolean;
  takeForeignLoan: boolean;
  debtRepaid: number;
  enactPriceControls: boolean;
  submitting: boolean;
  error: string | null;
}

export type TurnDeskControls = Omit<DecisionDeskControls, "submitting" | "error">;

/**
 * Builds the default per-turn Decision Desk controls, always starting mobile
 * viewports on the Briefing Desk.
 */
export function createTurnDeskControls(run: GameRun): TurnDeskControls {
  const choices = run.currentEvent?.choices ?? [];
  const lastHistory = run.history[run.history.length - 1];
  return {
    mobileTab: "briefings",
    selectedChoiceId: choices[0]?.id ?? null,
    choiceSummaries: Object.fromEntries(
      choices.map((choice) => [choice.id, formatChoiceSummary(choice.deltas)]),
    ),
    taxRate: lastHistory ? lastHistory.taxRate : 15,
    moneyPrinted: 0,
    suspendGold: false,
    takeForeignLoan: false,
    debtRepaid: 0,
    enactPriceControls: false,
  };
}

/**
 * Returns valid discrete foreign debt repayment amounts: 0, multiples of 50,
 * and the exact remaining balance when foreignDebt is not divisible by 50.
 */
export function getDebtRepaymentOptions(foreignDebt: number): number[] {
  if (!Number.isFinite(foreignDebt) || foreignDebt <= 0) {
    return [0];
  }
  const options: number[] = [0];
  for (let amount = 50; amount <= foreignDebt; amount += 50) {
    options.push(amount);
  }
  if (foreignDebt % 50 !== 0) {
    options.push(foreignDebt);
  }
  return options;
}

/**
 * Normalizes loan and repayment flags so they remain mutually exclusive.
 */
export function normalizeLoanAndRepayment(
  takeForeignLoan: boolean,
  debtRepaid: number,
): { takeForeignLoan: boolean; debtRepaid: number } {
  return {
    takeForeignLoan,
    debtRepaid: takeForeignLoan ? 0 : debtRepaid,
  };
}

/**
 * Returns the next valid affordable debt repayment amount for a stepper delta (-1 or +1),
 * or null if the step is out of bounds or would overdraw projected Treasury.
 */
export function getNextAffordableDebtRepayment(
  foreignDebt: number,
  budget: QuarterlyBudgetProjection,
  delta: -1 | 1,
): number | null {
  const options = getDebtRepaymentOptions(foreignDebt);
  const currentIdx = options.indexOf(budget.debtRepaid);
  const nextIdx = (currentIdx === -1 ? 0 : currentIdx) + delta;
  if (nextIdx < 0 || nextIdx >= options.length) {
    return null;
  }
  const candidate = options[nextIdx]!;
  if (delta > 0) {
    const projectedAtZeroRepay = budget.projectedEndOfTurnTreasury + budget.debtRepaid;
    if (projectedAtZeroRepay - candidate < -1e-9) {
      return null;
    }
  }
  return candidate;
}

function formatParagraphs(text: string): string {
  return text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p)}</p>`)
    .join("");
}

function getDeltaClass(value: number | undefined, prefix: string): string {
  const amount = Math.round(value ?? 0);
  if (amount > 0) return `${prefix}-pos`;
  if (amount < 0) return `${prefix}-neg`;
  return `${prefix}-neutral`;
}

function formatSignedAmount(value: number): { text: string; tone: "pos" | "neg" | "neutral" } {
  const rounded = Math.round(value);
  if (rounded > 0) return { text: `+${rounded}`, tone: "pos" };
  if (rounded < 0) return { text: String(rounded), tone: "neg" };
  return { text: "0", tone: "neutral" };
}

function renderBudgetRow(
  key: string,
  label: string,
  valueText: string,
  tone: "pos" | "neg" | "neutral",
  isTotal = false,
): string {
  return `
    <div class="budget-row${isTotal ? " budget-row-total" : ""}" data-budget-row="${key}">
      <dt>${escapeHtml(label)}</dt>
      <dd class="budget-val ${tone}">${escapeHtml(valueText)}</dd>
    </div>
  `;
}

/**
 * Renders the International Bank Loan toggle, disabling it with a clear credit-cutoff
 * explanation when quarterly debt interest is at least 50% of projected tax revenue.
 */
export function renderForeignLoanToggle(
  budget: QuarterlyBudgetProjection,
  takeForeignLoan: boolean,
  debtRepaid = 0,
): string {
  if (debtRepaid > 0) {
    return `<label class="lever-toggle disabled">
        <input type="checkbox" id="lever-foreign-loan" disabled />
        <span><strong>International Bank Loan (Unavailable — Repaying Debt)</strong> — Foreign debt cannot be borrowed and repaid in the same quarter.</span>
      </label>`;
  }

  if (!budget.foreignLoanAvailable) {
    return `<label class="lever-toggle disabled">
        <input type="checkbox" id="lever-foreign-loan" disabled />
        <span><strong>International Bank Loan (Unavailable — Credit Cutoff)</strong> — Foreign creditors refuse new loans while quarterly debt interest (${Math.round(budget.debtInterest)}) is at least 50% of projected tax revenue (${Math.round(budget.projectedTaxRevenue)}).</span>
      </label>`;
  }

  return `<label class="lever-toggle">
        <input type="checkbox" id="lever-foreign-loan" ${takeForeignLoan ? "checked" : ""} />
        <span><strong>International Bank Loan (+300 Treasury)</strong> — Immediate Treasury relief; adds 300 foreign debt at 4% quarterly interest.</span>
      </label>`;
}

/**
 * Renders the Repay Foreign Debt stepper when foreignDebt > 0, enforcing
 * discrete 50-unit steps (plus exact remainder), mutual exclusion with new
 * loans, and Treasury overdraw prevention.
 */
export function renderRepayDebtControl(
  foreignDebt: number,
  budget: QuarterlyBudgetProjection,
  takeForeignLoan: boolean,
  submitting = false,
): string {
  if (foreignDebt <= 0) {
    return "";
  }

  const canDecrease =
    !takeForeignLoan && !submitting && getNextAffordableDebtRepayment(foreignDebt, budget, -1) !== null;
  const nextCandidate = getNextAffordableDebtRepayment(foreignDebt, budget, 1);
  const canIncrease = !takeForeignLoan && !submitting && nextCandidate !== null;
  const options = getDebtRepaymentOptions(foreignDebt);
  const currentIdx = options.indexOf(budget.debtRepaid);
  const hasHigherStep = currentIdx >= 0 && currentIdx + 1 < options.length;
  const nextWouldOverdraw =
    !takeForeignLoan && ((hasHigherStep && nextCandidate === null) || (budget.debtRepaid > 0 && !budget.isFunded));

  const hint = takeForeignLoan
    ? "Unavailable while taking an International Bank Loan this quarter."
    : nextWouldOverdraw
      ? `Further repayment would overdraw Treasury. Remaining debt: ${Math.round(foreignDebt)}.`
      : foreignDebt % 50 !== 0
        ? `Repay in steps of 50 or pay off exact remaining debt (${Math.round(foreignDebt)}).`
        : `Repay in steps of 50. Remaining debt: ${Math.round(foreignDebt)}.`;

  return `
    <div class="slider-group repay-debt-group" id="repay-debt-slot">
      <div class="slider-header">
        <label for="repay-debt-inc">Repay Foreign Debt</label>
        <div class="repay-stepper">
          <button
            type="button"
            class="btn btn-stepper"
            id="repay-debt-dec"
            aria-label="Decrease debt repayment"
            ${canDecrease ? "" : "disabled"}
          >&minus;</button>
          <span class="repay-debt-value" id="repay-debt-value">${budget.debtRepaid}</span>
          <button
            type="button"
            class="btn btn-stepper"
            id="repay-debt-inc"
            aria-label="Increase debt repayment"
            ${canIncrease ? "" : "disabled"}
          >+</button>
        </div>
      </div>
      <div class="slider-hint">${escapeHtml(hint)}</div>
    </div>
  `;
}

/**
 * Renders the Live Quarterly Budget Ledger showing the full Treasury breakdown
 * and flagging any funding shortfall or mathematical insolvency.
 */
export function renderBudgetLedger(
  budget: QuarterlyBudgetProjection,
  fundability?: TurnFundability,
): string {
  const currentCash = Math.round(budget.currentTreasuryCash);
  const taxRev = formatSignedAmount(budget.projectedTaxRevenue);
  const upkeep = formatSignedAmount(-budget.fixedUpkeep);
  const interest = formatSignedAmount(-budget.debtInterest);
  const policy = formatSignedAmount(budget.policyDelta);
  const qe = formatSignedAmount(budget.quantitativeEasing);
  const loan = formatSignedAmount(budget.internationalBankLoan);
  const repayment = formatSignedAmount(-budget.debtRepaid);

  const projectedRounded = budget.isFunded
    ? Math.round(budget.projectedEndOfTurnTreasury)
    : Math.floor(budget.projectedEndOfTurnTreasury);
  const projectedTone: "pos" | "neg" | "neutral" = !budget.isFunded
    ? "neg"
    : projectedRounded > 0
      ? "pos"
      : "neutral";

  let shortfallAlert = "";
  if (fundability && !fundability.isFundable) {
    shortfallAlert = `<p class="budget-shortfall-alert" role="alert">Treasury insolvency: no valid combination of policy choice, maximum 60% Tax Rate, Quantitative Easing, or eligible International Bank Loan can reach 0 (best possible balance: ${Math.floor(fundability.bestPossibleTreasury)}). The Republic must declare Sovereign Default.</p>`;
  } else if (!budget.isFunded) {
    shortfallAlert = budget.foreignLoanAvailable
      ? `<p class="budget-shortfall-alert" role="alert">Treasury shortfall of ${Math.ceil(budget.shortfall)}. Choose a cheaper policy, raise taxes, take an International Bank Loan, or enable Quantitative Easing to reach at least 0.</p>`
      : `<p class="budget-shortfall-alert" role="alert">Treasury shortfall of ${Math.ceil(budget.shortfall)}. Foreign credit is cut off while debt interest is at least 50% of tax revenue; choose a cheaper policy, raise taxes, or enable Quantitative Easing to reach at least 0.</p>`;
  }

  return `
    <section class="budget-ledger ${budget.isFunded ? "funded" : "deficit"}" id="budget-ledger" aria-label="Quarterly Budget Ledger">
      <div class="budget-ledger-header">
        <span class="section-label">Quarterly Budget Ledger</span>
      </div>
      <dl class="budget-rows">
        ${renderBudgetRow("current-treasury", "Current Treasury Cash", String(currentCash), currentCash < 0 ? "neg" : "neutral")}
        ${renderBudgetRow("tax-revenue", `Projected Tax Revenue (${budget.clampedTaxRate}%)`, taxRev.text, taxRev.tone)}
        ${renderBudgetRow("fixed-upkeep", "Fixed Upkeep", upkeep.text, upkeep.tone)}
        ${renderBudgetRow("debt-interest", "Debt Interest", interest.text, interest.tone)}
        ${renderBudgetRow("policy-delta", "Selected Policy Cost/Windfall", policy.text, policy.tone)}
        ${renderBudgetRow("quantitative-easing", "Quantitative Easing", qe.text, qe.tone)}
        ${renderBudgetRow("international-loan", "International Bank Loan", loan.text, loan.tone)}
        ${budget.debtRepaid > 0 ? renderBudgetRow("debt-repayment", "Foreign Debt Repayment", repayment.text, repayment.tone) : ""}
        ${renderBudgetRow("projected-balance", "Projected End-of-Quarter Balance", String(projectedRounded), projectedTone, true)}
      </dl>
      ${shortfallAlert}
    </section>
  `;
}

function renderBriefingPersonaRow(
  persona: BriefingPersonaViewModel,
  headerHtml = "",
): string {
  const stampHtml = persona.stamp
    ? `<span class="briefing-stamp stamp-${persona.stamp.toLowerCase()}" data-stamp="${persona.stamp}">${persona.stamp}</span>`
    : "";
  return `
    <div class="briefing-persona-row">
      <div class="briefing-portrait-frame${persona.mood === "strained" ? " is-strained" : ""}"><img class="briefing-portrait" src="${escapeHtml(persona.portraitSrc)}" alt="${escapeHtml(persona.portraitAlt)}" width="56" height="56" loading="eager" decoding="async" data-persona="${persona.channel}" data-mood="${persona.mood}" /></div>
      <div class="briefing-persona-meta">
        ${headerHtml}
        <span class="briefing-persona-role">${escapeHtml(persona.roleLabel)}</span>
      </div>
      ${stampHtml}
    </div>
  `;
}

export function renderActiveDesk(
  run: GameRun,
  controls: DecisionDeskControls,
  decreeBeat?: DecreeBeatState | null,
): string {
  const briefings = run.currentBriefings;
  const event = run.currentEvent;
  if (!briefings || !event) {
    return `<div class="status-screen"><p>Unable to load the current dispatch. Click Restart to begin a new term.</p></div>`;
  }

  const selectedChoice = event.choices.find((c) => c.id === controls.selectedChoiceId);
  const { takeForeignLoan: effectiveTakeForeignLoan, debtRepaid: effectiveDebtRepaid } =
    normalizeLoanAndRepayment(controls.takeForeignLoan, controls.debtRepaid);
  const budget = projectQuarterlyBudget(run, {
    choiceDeltas: selectedChoice?.deltas,
    taxRate: controls.taxRate,
    moneyPrinted: controls.moneyPrinted,
    suspendGold: controls.suspendGold,
    takeForeignLoan: effectiveTakeForeignLoan,
    debtRepaid: effectiveDebtRepaid,
  });
  const fundability = evaluateTurnFundability(run);
  const maxPrint = budget.maxMoneyPrint;
  const clampedMoneyPrinted = budget.quantitativeEasing;

  const badgeClass =
    event.kind === "crisis" ? "crisis" : event.kind === "shock" ? "shock" : "";
  const badgeLabel =
    event.kind === "crisis"
      ? `Crisis: ${(event.crisisType ?? "").replaceAll("_", " ")}`
      : event.kind === "shock"
        ? "World Event"
        : "Cabinet Policy Card";

  const choicesHtml = event.choices
    .map((choice) => {
      const checked = choice.id === controls.selectedChoiceId;
      const treasuryText = formatChoiceTreasuryDelta(choice.deltas);
      const treasuryClass = getDeltaClass(choice.deltas.treasuryCash, "treasury");
      const approvalText = formatChoiceApprovalDelta(choice.deltas);
      const approvalClass = getDeltaClass(choice.deltas.approval, "approval");
      const summaryText =
        controls.choiceSummaries[choice.id] ?? formatChoiceSummary(choice.deltas);

      return `
        <label class="choice-option ${checked ? "selected" : ""}">
          <input
            type="radio"
            name="policyChoice"
            value="${escapeHtml(choice.id)}"
            ${checked ? "checked" : ""}
          />
          <div class="choice-content">
            <div class="choice-header">
              <span class="choice-label">${escapeHtml(choice.label)}</span>
              <span class="choice-deltas">
                <span class="choice-treasury ${treasuryClass}">${escapeHtml(treasuryText)}</span>
                <span class="choice-approval ${approvalClass}">${escapeHtml(approvalText)}</span>
              </span>
            </div>
            <span class="choice-summary">${escapeHtml(summaryText)}</span>
          </div>
        </label>
      `;
    })
    .join("");

  const priceControlsActive = run.flags.priceControlsTurnsLeft > 0;
  const priceControlsUnit = run.flags.priceControlsTurnsLeft === 1 ? "quarter" : "quarters";
  const priceControlsHtml = priceControlsActive
    ? `<label class="lever-toggle disabled">
        <input type="checkbox" id="lever-price-controls" checked disabled />
        <span><strong>Anti-Price-Gouging Act (Active — ${run.flags.priceControlsTurnsLeft} ${priceControlsUnit} remaining)</strong> — Official consumer price growth is currently capped at 2%.</span>
      </label>`
    : `<label class="lever-toggle">
        <input type="checkbox" id="lever-price-controls" ${controls.enactPriceControls ? "checked" : ""} />
        <span><strong>Enact Anti-Price-Gouging Act (2 Quarters)</strong> — Cap official consumer price growth at 2% to stabilize living costs.</span>
      </label>`;

  const cal = formatTurnCalendar(run.turn, run.maxTurns);
  const pressPersona = getBriefingPersonaViewModel("press", run);
  const treasuryPersona = getBriefingPersonaViewModel("treasury", run);
  const guildPersona = getBriefingPersonaViewModel("guild", run);
  const briefingsHidden = controls.mobileTab !== "briefings" ? "mobile-hidden" : "";
  const decisionsHidden = controls.mobileTab !== "decisions" ? "mobile-hidden" : "";
  const statusStripHtml = renderStatusStrip(
    decreeBeat ? decreeBeat.resolvedRun : run,
    decreeBeat,
  );
  const decreeStampHtml = decreeBeat
    ? `
      <div class="decree-stamp-overlay" id="decree-beat-overlay" role="status" aria-live="polite">
        <div class="decree-stamp${decreeBeat.isOvertime ? " is-overtime-stamp" : ""}">
          <span class="decree-stamp-label">${escapeHtml(decreeBeat.stampLabel)}</span>
        </div>
        <span class="decree-skip-hint">Click or press Space to continue</span>
      </div>
    `
    : "";

  return `
    ${statusStripHtml}
    <div class="mobile-tabs" role="tablist" aria-label="Cabinet Views">
      <button type="button" role="tab" aria-selected="${controls.mobileTab === "briefings"}" class="tab-btn ${controls.mobileTab === "briefings" ? "active" : ""}" data-tab="briefings">Briefing Desk</button>
      <button type="button" role="tab" aria-selected="${controls.mobileTab === "decisions"}" class="tab-btn ${controls.mobileTab === "decisions" ? "active" : ""}" data-tab="decisions">Decision Desk</button>
    </div>

    <div class="desk-grid">
      <section class="briefing-desk desk-pane ${briefingsHidden}" aria-label="Briefing Desk">
        <article class="chronicle-card">
          <div class="chronicle-banner">
            <span>The Aurelia Chronicle</span>
            <span>${
              (run.flags.pressCensoredTurns ?? 0) > 0
                ? `State-Approved Dispatch · Year ${cal.year}, Q${cal.quarter}`
                : `Year ${cal.year}, Q${cal.quarter} Dispatch`
            }</span>
          </div>
          ${renderBriefingPersonaRow(pressPersona)}
          <h2 class="chronicle-headline">${escapeHtml(briefings.press.headline ?? "Republic Bulletin")}</h2>
          ${
            briefings.press.subhead
              ? `<p class="chronicle-subhead">${escapeHtml(briefings.press.subhead)}</p>`
              : ""
          }
          <div class="chronicle-body">${formatParagraphs(briefings.press.body)}</div>
        </article>

        <article class="memo-card">
          ${renderBriefingPersonaRow(
            treasuryPersona,
            '<div class="memo-header">Ministry of the Treasury — Confidential Memo</div>',
          )}
          <p class="memo-subject">${escapeHtml(briefings.treasury.subject ?? "Fiscal Outlook")}</p>
          <p class="memo-body">${escapeHtml(briefings.treasury.body)}</p>
        </article>

        <article class="guild-card">
          ${renderBriefingPersonaRow(
            guildPersona,
            '<div class="guild-header">Merchant Guild — Telegram Dispatch</div>',
          )}
          <p class="guild-subject">${escapeHtml(briefings.guild.subject ?? "Market Wire")}</p>
          <p class="guild-body">${escapeHtml(briefings.guild.body)}</p>
        </article>

        <button
          type="button"
          class="btn btn-primary mobile-go-decisions-btn"
          id="mobile-go-decisions-btn"
          data-tab="decisions"
        >
          Proceed to Decision Desk &rarr;
        </button>
      </section>

      <section class="decision-desk desk-pane ${decisionsHidden}${decreeBeat ? " is-decree-beat" : ""}" aria-label="Decision Desk">
        ${decreeStampHtml}
        <span class="event-badge ${badgeClass}">${escapeHtml(badgeLabel)}</span>
        <h2 class="event-title">${escapeHtml(event.title)}</h2>
        <p class="event-desc">${escapeHtml(event.description)}</p>

        <div class="choices-list">${choicesHtml}</div>

        <div id="budget-ledger-slot">${renderBudgetLedger(budget, fundability)}</div>

        <div class="levers-section">
          <p class="section-label">Policy Levers</p>
          <div class="slider-group">
            <div class="slider-header">
              <label for="tax-slider">Tax Rate</label>
              <span id="tax-value">${controls.taxRate}%</span>
            </div>
            <div
              class="slide-only-control"
              data-slide-only="tax-slider"
              style="--slider-pct: ${Math.max(0, Math.min(100, ((controls.taxRate - 5) / (60 - 5)) * 100))}%"
            >
              <input
                id="tax-slider"
                class="slide-only-input"
                type="range"
                min="5"
                max="60"
                value="${controls.taxRate}"
                aria-describedby="tax-slider-hint"
              />
            </div>
            <div class="slider-hint" id="tax-slider-hint">Drag handle to adjust</div>
          </div>

          <div class="slider-group">
            <div class="slider-header">
              <label for="print-slider">Quantitative Easing</label>
              <span id="print-value">${clampedMoneyPrinted}</span>
            </div>
            ${
              maxPrint === 0
                ? `<button type="button" class="btn btn-qe-enable" id="enable-qe-btn" ${controls.submitting ? "disabled" : ""}>
                    Enable Quantitative Easing
                  </button>`
                : `<input
                    id="print-slider"
                    type="range"
                    min="0"
                    max="${maxPrint}"
                    step="10"
                    value="${clampedMoneyPrinted}"
                  />
                  <div class="slider-hint">
                    ${
                      controls.suspendGold && run.flags.goldStandardActive
                        ? `Quantitative Easing unlocked. Available liquidity injection: ${maxPrint}.`
                        : `Available liquidity injection: ${maxPrint}.`
                    }
                  </div>`
            }
          </div>

          <div class="lever-toggles">
            <div id="foreign-loan-slot">${renderForeignLoanToggle(budget, effectiveTakeForeignLoan, effectiveDebtRepaid)}</div>
            ${renderRepayDebtControl(run.vars.foreignDebt, budget, effectiveTakeForeignLoan, controls.submitting)}
            ${priceControlsHtml}
          </div>
        </div>

        <div class="desk-action-bar">
          ${
            !fundability.isFundable
              ? `<button class="btn btn-danger" id="declare-default-btn" ${controls.submitting ? "disabled" : ""}>
                  ${controls.submitting ? "Declaring Default..." : "Declare Sovereign Default"}
                </button>`
              : `<button class="btn btn-primary" id="advance-turn-btn" ${controls.submitting || !budget.isFunded ? "disabled" : ""}>
                  ${controls.submitting ? "Dispatching Orders..." : "Enact Policy &amp; Close Quarterly Session"}
                </button>`
          }

          ${controls.error ? `<p class="error-text">${escapeHtml(controls.error)}</p>` : ""}
        </div>
      </section>
    </div>
  `;
}
