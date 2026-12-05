import "./styles.css";
import {
  fetchConceptExplanations,
  fetchEventForTurn,
  fetchRegimeBriefing,
} from "./contentRepository.ts";
import {
  createDecreeBeat,
  DECREE_BEAT_DURATION_MS,
  type DecreeBeatState,
} from "./decreeBeat.ts";
import {
  createTurnDeskControls,
  escapeHtml,
  getNextAffordableDebtRepayment,
  normalizeLoanAndRepayment,
  renderActiveDesk,
  renderBudgetLedger,
  renderForeignLoanToggle,
  renderRepayDebtControl,
} from "./decisionDesk.ts";
import {
  classifyRegime,
  determineNextEventKind,
  evaluateTurnFundability,
  ForeignLoanUnavailableError,
  formatTurnCalendar,
  InsufficientTreasuryError,
  projectQuarterlyBudget,
  type QuarterlyBudgetProjection,
  resolveSovereignDefault,
  resolveTurn,
} from "./engine.ts";
import { ensureSignedIn, hasFirebaseConfig } from "./firebase.ts";
import {
  selectNewsreelForTransition,
  type NewsreelStorage,
  type NewsreelTransitionContext,
} from "./newsreel.ts";
import { playNewsreel } from "./newsreelPlayer.ts";
import { bindSlideOnlySlider } from "./slideOnlySlider.ts";
import {
  describePostMortemVerdict,
  formatElectionCountdown,
  renderPostMortemMetrics,
} from "./postMortem.ts";
import { renderPostMortemChartSvg } from "./postMortemChart.ts";
import { createNewRun, loadLatestRun, saveRun } from "./runRepository.ts";
import type {
  ConceptExplanation,
  ConceptTag,
  GameRun,
  PolicyChoice,
} from "./types.ts";

interface AppState {
  uid: string | null;
  run: GameRun | null;
  concepts: ConceptExplanation[];
  loading: boolean;
  submitting: boolean;
  error: string | null;
  mobileTab: "briefings" | "decisions";
  selectedChoiceId: string | null;
  choiceSummaries: Record<string, string>;
  taxRate: number;
  moneyPrinted: number;
  suspendGold: boolean;
  takeForeignLoan: boolean;
  debtRepaid: number;
  enactPriceControls: boolean;
  decreeBeat: DecreeBeatState | null;
}

const state: AppState = {
  uid: null,
  run: null,
  concepts: [],
  loading: true,
  submitting: false,
  error: null,
  mobileTab: "briefings",
  selectedChoiceId: null,
  choiceSummaries: {},
  taxRate: 15,
  moneyPrinted: 0,
  suspendGold: false,
  takeForeignLoan: false,
  debtRepaid: 0,
  enactPriceControls: false,
  decreeBeat: null,
};

function resetDecisionControls(run: GameRun): void {
  Object.assign(state, createTurnDeskControls(run));
}

function getNewsreelStorage(): NewsreelStorage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

async function maybePlayNewsreel(context: NewsreelTransitionContext): Promise<void> {
  const clipId = selectNewsreelForTransition(context, getNewsreelStorage());
  if (!clipId) return;
  await playNewsreel(clipId);
}

function playDecreeBeat(beat: DecreeBeatState): Promise<void> {
  state.decreeBeat = beat;
  render();
  window.scrollTo(0, 0);

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timerId);
      document.removeEventListener("click", handleSkipClick);
      document.removeEventListener("keydown", handleSkipKey);
      state.decreeBeat = null;
      resolve();
    };

    const handleSkipClick = () => finish();
    const handleSkipKey = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.key === " ") {
        e.preventDefault();
        finish();
      }
    };

    const timerId = window.setTimeout(finish, DECREE_BEAT_DURATION_MS);
    document.addEventListener("click", handleSkipClick);
    document.addEventListener("keydown", handleSkipKey);
  });
}

async function loadPostMortemConcepts(run: GameRun): Promise<void> {
  const tags = new Set<ConceptTag>();
  for (const entry of run.history) {
    for (const tag of entry.conceptTags) {
      tags.add(tag);
    }
  }
  tags.add("SOUND_MONEY");
  state.concepts = await fetchConceptExplanations(Array.from(tags));
}

function formatShortfallError(shortfall: number): string {
  return `Treasury shortfall of ${Math.ceil(shortfall)}. Fund the quarter to at least 0 before advancing.`;
}

function getCurrentBudgetProjection(): QuarterlyBudgetProjection | null {
  if (!state.run || state.run.status !== "ACTIVE" || !state.run.currentEvent) {
    return null;
  }
  const selectedChoice = state.run.currentEvent.choices.find(
    (c) => c.id === state.selectedChoiceId,
  );
  const { takeForeignLoan: effectiveTakeForeignLoan, debtRepaid: effectiveDebtRepaid } =
    normalizeLoanAndRepayment(state.takeForeignLoan, state.debtRepaid);
  return projectQuarterlyBudget(state.run, {
    choiceDeltas: selectedChoice?.deltas,
    taxRate: state.taxRate,
    moneyPrinted: state.moneyPrinted,
    suspendGold: state.suspendGold,
    takeForeignLoan: effectiveTakeForeignLoan,
    debtRepaid: effectiveDebtRepaid,
  });
}

function bindForeignLoanEvent(): void {
  document.getElementById("lever-foreign-loan")?.addEventListener("change", (e) => {
    const checked = (e.target as HTMLInputElement).checked;
    const normalized = normalizeLoanAndRepayment(checked, state.debtRepaid);
    state.takeForeignLoan = normalized.takeForeignLoan;
    state.debtRepaid = normalized.debtRepaid;
    syncLiveBudgetDom();
  });
}

function stepDebtRepayment(delta: -1 | 1): void {
  if (!state.run || state.takeForeignLoan) return;
  const budget = getCurrentBudgetProjection();
  if (!budget) return;
  const candidate = getNextAffordableDebtRepayment(state.run.vars.foreignDebt, budget, delta);
  if (candidate === null) return;
  state.debtRepaid = candidate;
  if (candidate > 0) {
    state.takeForeignLoan = false;
  }
  syncLiveBudgetDom();
}

function bindRepayDebtEvents(): void {
  document.getElementById("repay-debt-dec")?.addEventListener("click", () => {
    stepDebtRepayment(-1);
  });
  document.getElementById("repay-debt-inc")?.addEventListener("click", () => {
    stepDebtRepayment(1);
  });
}

function syncLiveBudgetDom(): void {
  if (!state.run) return;
  let budget = getCurrentBudgetProjection();
  if (!budget) return;

  if (!budget.foreignLoanAvailable && state.takeForeignLoan) {
    state.takeForeignLoan = false;
    budget = getCurrentBudgetProjection() ?? budget;
  }

  const fundability = evaluateTurnFundability(state.run);

  const slot = document.getElementById("budget-ledger-slot");
  if (slot) {
    slot.innerHTML = renderBudgetLedger(budget, fundability);
  }

  const loanSlot = document.getElementById("foreign-loan-slot");
  if (loanSlot) {
    loanSlot.innerHTML = renderForeignLoanToggle(
      budget,
      state.takeForeignLoan,
      state.debtRepaid,
    );
    bindForeignLoanEvent();
  }

  const repaySlot = document.getElementById("repay-debt-slot");
  if (repaySlot) {
    repaySlot.outerHTML = renderRepayDebtControl(
      state.run.vars.foreignDebt,
      budget,
      state.takeForeignLoan,
      state.submitting,
    );
    bindRepayDebtEvents();
  }

  const advanceBtn = document.getElementById("advance-turn-btn") as HTMLButtonElement | null;
  if (advanceBtn) {
    advanceBtn.disabled = state.submitting || !budget.isFunded;
  }
}

async function handleAdvanceTurn(): Promise<void> {
  if (!state.run || !state.uid || state.submitting) return;
  const event = state.run.currentEvent;
  if (!event) return;

  const chosen: PolicyChoice | undefined = event.choices.find(
    (c) => c.id === state.selectedChoiceId,
  );
  if (!chosen) {
    state.error = "Select a policy response before closing the quarterly session.";
    render();
    return;
  }

  const budget = projectQuarterlyBudget(state.run, {
    choiceDeltas: chosen.deltas,
    taxRate: state.taxRate,
    moneyPrinted: state.moneyPrinted,
    suspendGold: state.suspendGold,
    takeForeignLoan: state.takeForeignLoan,
    debtRepaid: state.debtRepaid,
  });
  if (state.takeForeignLoan && !budget.foreignLoanAvailable) {
    state.takeForeignLoan = false;
    state.error =
      "International Bank Loan is unavailable while quarterly debt interest is at least 50% of projected tax revenue.";
    render();
    return;
  }
  if (!budget.isFunded) {
    state.error = formatShortfallError(budget.shortfall);
    render();
    return;
  }

  state.submitting = true;
  state.error = null;
  render();

  let advanced = false;
  const previousRun = state.run;
  try {
    const resolved = resolveTurn(previousRun, {
      choiceId: chosen.id,
      choiceTitle: chosen.label,
      choiceDeltas: chosen.deltas,
      choiceConceptTag: chosen.conceptTag,
      taxRate: state.taxRate,
      moneyPrinted: state.moneyPrinted,
      debtRepaid: state.debtRepaid,
      emergencyActions: {
        suspendGold: state.suspendGold,
        takeForeignLoan: state.takeForeignLoan,
        enactPriceControls: state.enactPriceControls,
      },
    });

    if (resolved.status !== "ACTIVE") {
      const finishedRun: GameRun = {
        ...resolved,
        currentEvent: null,
        currentBriefings: null,
      };
      await saveRun(state.uid, finishedRun);
      await loadPostMortemConcepts(finishedRun);
      await playDecreeBeat(createDecreeBeat(previousRun, resolved));
      state.decreeBeat = null;
      await maybePlayNewsreel({
        type: "quarter_close",
        previousRun,
        resolvedRun: resolved,
      });
      state.run = finishedRun;
      state.submitting = false;
      render();
      window.scrollTo(0, 0);
      return;
    }

    const selection = determineNextEventKind(resolved);
    const usedIds =
      selection.kind === "shock"
        ? resolved.shocks.usedShockIds
        : selection.kind === "routine"
          ? resolved.usedRoutineIds
          : [];

    const nextEvent = await fetchEventForTurn(
      resolved.scenarioId,
      selection.kind,
      usedIds,
      selection.crisisType,
      resolved.phase,
    );

    let nextBriefings = nextEvent.briefings;
    let addedBriefingIds: string[] = [];

    const nextRegime = classifyRegime(resolved);
    if (!nextBriefings) {
      const fetched = await fetchRegimeBriefing(
        resolved.scenarioId,
        nextRegime,
        resolved.usedBriefingIds,
      );
      nextBriefings = fetched.bundle;
      addedBriefingIds = fetched.briefingIds;
    }

    const nextRun: GameRun = {
      ...resolved,
      shocks: {
        nextShockTurn: selection.nextShockTurn,
        usedShockIds:
          selection.kind === "shock"
            ? [...resolved.shocks.usedShockIds, nextEvent.id]
            : resolved.shocks.usedShockIds,
      },
      usedRoutineIds:
        selection.kind === "routine"
          ? [...resolved.usedRoutineIds, nextEvent.id]
          : resolved.usedRoutineIds,
      usedBriefingIds: [...resolved.usedBriefingIds, ...addedBriefingIds].slice(-180),
      currentEvent: nextEvent,
      currentBriefings: nextBriefings,
      updatedAt: Date.now(),
    };

    await saveRun(state.uid, nextRun);
    await playDecreeBeat(createDecreeBeat(previousRun, resolved));
    state.decreeBeat = null;
    await maybePlayNewsreel({
      type: "quarter_close",
      previousRun,
      resolvedRun: resolved,
      nextEventKind: selection.kind,
      nextCrisisType: selection.crisisType,
      nextRegime,
    });
    state.run = nextRun;
    resetDecisionControls(nextRun);
    advanced = true;
  } catch (err) {
    console.error("Failed to advance turn:", err);
    if (err instanceof ForeignLoanUnavailableError) {
      state.takeForeignLoan = false;
      state.error = err.message;
    } else if (err instanceof InsufficientTreasuryError) {
      state.error = formatShortfallError(err.shortfall);
    } else {
      state.error = "Unable to close the quarterly session right now. Please try again.";
    }
  } finally {
    state.decreeBeat = null;
    state.submitting = false;
    render();
    if (advanced) {
      window.scrollTo(0, 0);
    }
  }
}

async function handleDeclareDefault(): Promise<void> {
  if (!state.run || !state.uid || state.submitting) return;
  state.submitting = true;
  state.error = null;
  render();

  const previousRun = state.run;
  try {
    const ended = resolveSovereignDefault(previousRun);
    const finishedRun: GameRun = {
      ...ended,
      currentEvent: null,
      currentBriefings: null,
    };
    await saveRun(state.uid, finishedRun);
    await loadPostMortemConcepts(finishedRun);
    await maybePlayNewsreel({
      type: "quarter_close",
      previousRun,
      resolvedRun: finishedRun,
    });
    state.run = finishedRun;
  } catch (err) {
    console.error("Failed to declare Sovereign Default:", err);
    state.error = "Unable to record Sovereign Default right now. Please try again.";
  } finally {
    state.submitting = false;
    render();
  }
}

async function handleRestart(): Promise<void> {
  if (!state.uid || state.submitting) return;
  state.loading = true;
  state.error = null;
  state.concepts = [];
  render();

  let startedRun: GameRun | null = null;
  try {
    const fresh = await createNewRun(state.uid);
    state.run = fresh;
    resetDecisionControls(fresh);
    startedRun = fresh;
  } catch (err) {
    console.error("Failed to start a new term:", err);
    state.error = "Unable to start a new term right now. Please try again.";
  } finally {
    state.loading = false;
    render();
  }

  if (startedRun) {
    await maybePlayNewsreel({ type: "start", run: startedRun });
  }
}

function renderPostMortem(run: GameRun): string {
  const outcome = describePostMortemVerdict(run);
  const chartSvg = renderPostMortemChartSvg(run.history, {
    isOvertime: run.phase === "AUTHORITARIAN_OVERTIME",
  });

  const turnsByTag = new Map<ConceptTag, number[]>();
  for (const entry of run.history) {
    for (const tag of entry.conceptTags) {
      const list = turnsByTag.get(tag) ?? [];
      list.push(entry.turn);
      turnsByTag.set(tag, list);
    }
  }

  const auditCards = state.concepts
    .map((concept) => {
      const turns = turnsByTag.get(concept.id) ?? [];
      const formattedQuarters = turns.map((t) => {
        const c = formatTurnCalendar(t, run.maxTurns);
        return `Y${c.year} Q${c.quarter}`;
      });
      const turnText =
        formattedQuarters.length > 0 ? `Observed in: ${formattedQuarters.join(", ")}` : "Core Principle";
      return `
        <article class="audit-card">
          <h4>${escapeHtml(concept.title)}</h4>
          <div class="audit-turns">${escapeHtml(turnText)}</div>
          <p><strong>${escapeHtml(concept.principle)}</strong></p>
          <p>${escapeHtml(concept.summary)}</p>
        </article>
      `;
    })
    .join("");

  const badgeClass =
    outcome.tone === "honorable"
      ? "honorable"
      : outcome.tone === "victory"
        ? "victory"
        : "crisis";

  return `
    <section class="postmortem">
      <div class="outcome-banner verdict-${outcome.tone}">
        <div class="outcome-header">
          <div class="outcome-copy">
            <span class="event-badge ${badgeClass}">${escapeHtml(outcome.badge)}</span>
            <h2 class="event-title">${escapeHtml(outcome.title)}</h2>
            <p class="event-desc">${escapeHtml(outcome.detail)}</p>
          </div>
          <div class="grade-stamp verdict-${outcome.tone}" aria-label="Society Grade">${escapeHtml(run.finalGrade ?? "F")}</div>
        </div>
        ${renderPostMortemMetrics(run)}
      </div>

      <div class="chart-wrap">
        <p class="section-label">Economic Trajectory Across ${run.history.length - 1} ${run.history.length - 1 === 1 ? "Quarter" : "Quarters"}</p>
        ${chartSvg}
        <div class="chart-legend">
          <span><span class="legend-dot" style="background:#1e4e8c"></span>Nominal GDP</span>
          <span><span class="legend-dot" style="background:#1b5e42"></span>Real Capital</span>
          <span><span class="legend-dot" style="background:#94600c"></span>Money Supply</span>
          <span><span class="legend-dot" style="background:#9e2a2b"></span>Visible Inflation</span>
        </div>
      </div>

      <div>
        <p class="section-label">Quarterly Austrian Concept Audit</p>
        <div class="audit-grid">${auditCards}</div>
      </div>
    </section>
  `;
}

function render(): void {
  const root = document.getElementById("app");
  if (!root) return;

  if (state.loading) {
    root.innerHTML = `
      <div class="status-screen">
        <h1 class="masthead-title">The Aurelia Standard</h1>
        <p>Opening the Cabinet dispatch...</p>
      </div>
    `;
    return;
  }

  if (!state.run) {
    root.innerHTML = `
      <div class="status-screen">
        <h1 class="masthead-title">The Aurelia Standard</h1>
        <p class="error-text">${escapeHtml(state.error ?? "Unable to open the Cabinet desk. Please try again.")}</p>
        <button class="btn" id="retry-init-btn">Retry</button>
      </div>
    `;
    document.getElementById("retry-init-btn")?.addEventListener("click", () => void init());
    return;
  }

  if (state.run.status === "ACTIVE") {
    const budget = getCurrentBudgetProjection();
    if (budget && state.moneyPrinted > budget.maxMoneyPrint) {
      state.moneyPrinted = budget.maxMoneyPrint;
    }
    if (budget && !budget.foreignLoanAvailable && state.takeForeignLoan) {
      state.takeForeignLoan = false;
    }
    if (state.run.vars.foreignDebt <= 0 && state.debtRepaid > 0) {
      state.debtRepaid = 0;
    }
    if (state.takeForeignLoan && state.debtRepaid > 0) {
      state.debtRepaid = 0;
    }
  }

  const cal = formatTurnCalendar(state.run.turn, state.run.maxTurns);
  const isOvertime = state.run.phase === "AUTHORITARIAN_OVERTIME";
  const highlightStatusPill =
    (cal.quartersToElection <= 2 || isOvertime) && state.run.status === "ACTIVE";
  const mastheadKicker = isOvertime
    ? "Republic of Aurelia · Emergency Cabinet"
    : "Republic of Aurelia · Cabinet Desk";

  root.innerHTML = `
    <div class="shell">
      <header class="masthead ${isOvertime ? "is-overtime" : ""}">
        <div class="masthead-top">
          <div class="masthead-brand">
            <h1 class="masthead-title">The Aurelia Standard</h1>
            <span class="masthead-subtitle">${mastheadKicker}</span>
          </div>
          <button class="btn btn-ghost masthead-restart" id="restart-btn" ${state.submitting ? "disabled" : ""}>Restart</button>
        </div>
        <div class="masthead-meta">
          <span class="meta-item">Year ${cal.year}, Q${cal.quarter}</span>
          <span class="meta-item ${highlightStatusPill ? "election-soon" : ""}">
            ${escapeHtml(
              formatElectionCountdown(state.run.turn, state.run.maxTurns, state.run.phase),
            )}
          </span>
        </div>
      </header>
      <main>
        ${
          state.run.status === "ACTIVE"
            ? renderActiveDesk(state.run, state, state.decreeBeat)
            : renderPostMortem(state.run)
        }
      </main>
    </div>
  `;

  bindEvents();
}

function bindEvents(): void {
  document.getElementById("restart-btn")?.addEventListener("click", () => {
    void handleRestart();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.tab;
      if (tab === "briefings" || tab === "decisions") {
        state.mobileTab = tab;
        render();
        if (btn.id === "mobile-go-decisions-btn") {
          window.scrollTo(0, 0);
        }
      }
    });
  });

  document.querySelectorAll<HTMLInputElement>('input[name="policyChoice"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      state.selectedChoiceId = radio.value;
      render();
    });
  });

  const taxSlider = document.getElementById("tax-slider") as HTMLInputElement | null;
  const taxWrapper = document.querySelector<HTMLElement>('[data-slide-only="tax-slider"]');
  if (taxWrapper && taxSlider) {
    bindSlideOnlySlider(taxWrapper, taxSlider);
  }
  taxSlider?.addEventListener("input", () => {
    state.taxRate = Number(taxSlider.value);
    const label = document.getElementById("tax-value");
    if (label) label.textContent = `${state.taxRate}%`;
    syncLiveBudgetDom();
  });

  const printSlider = document.getElementById("print-slider") as HTMLInputElement | null;
  printSlider?.addEventListener("input", () => {
    state.moneyPrinted = Number(printSlider.value);
    const label = document.getElementById("print-value");
    if (label) label.textContent = String(state.moneyPrinted);
    syncLiveBudgetDom();
  });

  document.getElementById("enable-qe-btn")?.addEventListener("click", () => {
    state.suspendGold = true;
    render();
  });

  bindForeignLoanEvent();
  bindRepayDebtEvents();

  document.getElementById("lever-price-controls")?.addEventListener("change", (e) => {
    state.enactPriceControls = (e.target as HTMLInputElement).checked;
  });

  document.getElementById("advance-turn-btn")?.addEventListener("click", () => {
    void handleAdvanceTurn();
  });

  document.getElementById("declare-default-btn")?.addEventListener("click", () => {
    void handleDeclareDefault();
  });
}

async function init(): Promise<void> {
  state.loading = true;
  state.error = null;
  render();

  try {
    if (!hasFirebaseConfig()) {
      console.error(
        "Missing Firebase config. Copy .env.example to .env.local and fill in your Firebase Web App credentials.",
      );
      state.error = "The Cabinet desk is currently unavailable. Please try again later.";
      return;
    }

    const user = await ensureSignedIn();
    state.uid = user.uid;

    let createdFreshRun = false;
    let run = await loadLatestRun(user.uid);
    if (!run) {
      run = await createNewRun(user.uid);
      createdFreshRun = true;
    }

    state.run = run;
    if (run.status !== "ACTIVE") {
      await loadPostMortemConcepts(run);
    } else {
      resetDecisionControls(run);
    }
    state.loading = false;
    render();

    if (createdFreshRun) {
      await maybePlayNewsreel({ type: "start", run });
    }
  } catch (err) {
    console.error("Failed to load the Cabinet desk:", err);
    state.error = "Unable to open the Cabinet desk right now. Please try again.";
  } finally {
    state.loading = false;
    render();
  }
}

void init();
