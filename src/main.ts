import "./styles.css";
import {
  fetchConceptExplanations,
  fetchEventForTurn,
  fetchRegimeBriefing,
} from "./contentRepository.ts";
import {
  areEmergencyLeversUnlocked,
  classifyRegime,
  determineNextEventKind,
  formatChoiceSummary,
  formatTurnCalendar,
  getLastVisibleInflation,
  getMaxMoneyPrint,
  resolveTurn,
} from "./engine.ts";
import { ensureSignedIn, hasFirebaseConfig } from "./firebase.ts";
import { renderPostMortemChartSvg } from "./postMortemChart.ts";
import { createNewRun, loadLatestRun, saveRun } from "./runRepository.ts";
import type {
  ConceptExplanation,
  ConceptTag,
  GameRun,
  GameStatus,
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
  enactPriceControls: boolean;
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
  enactPriceControls: false,
};

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatParagraphs(text: string): string {
  return text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p)}</p>`)
    .join("");
}

function describeEndReason(status: GameStatus): { title: string; detail: string } {
  switch (status) {
    case "WON":
      return {
        title: "Full Term Completed",
        detail: "You governed the Republic of Aurelia through all 32 quarters (8 years).",
      };
    case "ECONOMIC_COLLAPSE_INFLATION":
      return {
        title: "Hyperinflation Collapse",
        detail: "Street prices spiraled beyond 50% quarterly inflation, destroying the currency.",
      };
    case "ECONOMIC_COLLAPSE_CAPITAL":
      return {
        title: "Capital Destruction",
        detail: "Productive factories, farms, and tools eroded below sustainable levels.",
      };
    case "POLITICAL_COUP":
      return {
        title: "Cabinet Overthrown",
        detail: "Public approval collapsed below 15%, triggering riots and a military coup.",
      };
    case "ELECTION_LOST":
      return {
        title: "Election Defeat",
        detail: "Voters rejected your administration at the ballot box with approval below 50%.",
      };
    case "REGIME_COLLAPSE":
      return {
        title: "Regime Collapse",
        detail: "Emergency rule collapsed under runaway inflation and institutional breakdown.",
      };
    default:
      return { title: "Term Ended", detail: "" };
  }
}

function resetDecisionControls(run: GameRun): void {
  const choices = run.currentEvent?.choices ?? [];
  state.selectedChoiceId = choices[0]?.id ?? null;
  state.choiceSummaries = Object.fromEntries(
    choices.map((choice) => [choice.id, formatChoiceSummary(choice.deltas)]),
  );
  const lastHistory = run.history[run.history.length - 1];
  state.taxRate = lastHistory ? lastHistory.taxRate : 15;
  state.moneyPrinted = 0;
  state.suspendGold = false;
  state.takeForeignLoan = false;
  state.enactPriceControls = false;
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

async function handleAdvanceTurn(): Promise<void> {
  if (!state.run || !state.uid || state.submitting) return;
  const event = state.run.currentEvent;
  if (!event) return;

  const chosen: PolicyChoice | undefined = event.choices.find(
    (c) => c.id === state.selectedChoiceId,
  );
  if (!chosen) {
    state.error = "Select a policy response before advancing the turn.";
    render();
    return;
  }

  state.submitting = true;
  state.error = null;
  render();

  try {
    const resolved = resolveTurn(state.run, {
      choiceId: chosen.id,
      choiceTitle: chosen.label,
      choiceDeltas: chosen.deltas,
      choiceConceptTag: chosen.conceptTag,
      taxRate: state.taxRate,
      moneyPrinted: state.moneyPrinted,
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
      state.run = finishedRun;
      await loadPostMortemConcepts(finishedRun);
      state.submitting = false;
      render();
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

    if (!nextBriefings) {
      const regime = classifyRegime(resolved);
      const fetched = await fetchRegimeBriefing(
        resolved.scenarioId,
        regime,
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
    state.run = nextRun;
    resetDecisionControls(nextRun);
  } catch (err) {
    console.error("Failed to advance turn:", err);
    state.error = "Unable to advance the turn right now. Please try again.";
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

  try {
    const fresh = await createNewRun(state.uid);
    state.run = fresh;
    resetDecisionControls(fresh);
  } catch (err) {
    console.error("Failed to start a new term:", err);
    state.error = "Unable to start a new term right now. Please try again.";
  } finally {
    state.loading = false;
    render();
  }
}

function renderPostMortem(run: GameRun): string {
  const outcome = describeEndReason(run.status);
  const finalEntry = run.history[run.history.length - 1];
  const chartSvg = renderPostMortemChartSvg(run.history);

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
      const turnText =
        turns.length > 0 ? `Observed on Turns: ${turns.join(", ")}` : "Core Principle";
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

  return `
    <section class="postmortem">
      <div class="outcome-banner">
        <div>
          <span class="event-badge crisis">The Austrian Post-Mortem</span>
          <h2 class="event-title">${escapeHtml(outcome.title)}</h2>
          <p class="event-desc">${escapeHtml(outcome.detail)}</p>
          <p class="memo-body">
            Final Real Capital: <strong>${finalEntry.realCapital.toFixed(1)}</strong> ·
            Money Supply: <strong>${Math.round(finalEntry.moneySupply)}</strong> ·
            Foreign Debt: <strong>${Math.round(finalEntry.foreignDebt)}</strong> ·
            Score: <strong>${run.finalScore ?? 0}</strong>
          </p>
        </div>
        <div class="grade-stamp" aria-label="Society Grade">${escapeHtml(run.finalGrade ?? "F")}</div>
      </div>

      <div class="chart-wrap">
        <p class="section-label">Economic Trajectory Across ${run.history.length - 1} Played Turns</p>
        ${chartSvg}
        <div class="chart-legend">
          <span><span class="legend-dot" style="background:#8a6a24"></span>Money Supply</span>
          <span><span class="legend-dot" style="background:#244a32"></span>Real Capital</span>
          <span><span class="legend-dot" style="background:#7c231c"></span>Visible Inflation</span>
        </div>
      </div>

      <div>
        <p class="section-label">Turn-by-Turn Austrian Concept Audit</p>
        <div class="audit-grid">${auditCards}</div>
      </div>
    </section>
  `;
}

function renderActiveDesk(run: GameRun): string {
  const briefings = run.currentBriefings;
  const event = run.currentEvent;
  if (!briefings || !event) {
    return `<div class="status-screen"><p>Unable to load the current dispatch. Click Restart to begin a new term.</p></div>`;
  }

  const lastInflation = getLastVisibleInflation(run);
  const emergencyUnlocked = areEmergencyLeversUnlocked(run.vars, lastInflation);
  const previewFlags = {
    ...run.flags,
    goldStandardActive: run.flags.goldStandardActive && !state.suspendGold,
  };
  const maxPrint = getMaxMoneyPrint(run.vars, previewFlags);
  if (state.moneyPrinted > maxPrint) {
    state.moneyPrinted = maxPrint;
  }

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
      const checked = choice.id === state.selectedChoiceId;
      return `
        <label class="choice-option ${checked ? "selected" : ""}">
          <input
            type="radio"
            name="policyChoice"
            value="${escapeHtml(choice.id)}"
            ${checked ? "checked" : ""}
          />
          <div>
            <span class="choice-label">${escapeHtml(choice.label)}</span>
            <span class="choice-summary">${escapeHtml(state.choiceSummaries[choice.id] ?? formatChoiceSummary(choice.deltas))}</span>
          </div>
        </label>
      `;
    })
    .join("");

  const emergencyHtml = emergencyUnlocked
    ? `
      <div class="emergency-box">
        <p class="emergency-title">Emergency Stabilization Measures</p>
        ${
          run.flags.goldStandardActive
            ? `<label class="emergency-toggle">
                <input type="checkbox" id="lever-suspend-gold" ${state.suspendGold ? "checked" : ""} />
                <span><strong>Suspend Gold Convertibility</strong> — Decouple the currency from bullion reserves to remove the ceiling on Quantitative Easing.</span>
              </label>`
            : ""
        }
        <label class="emergency-toggle">
          <input type="checkbox" id="lever-foreign-loan" ${state.takeForeignLoan ? "checked" : ""} />
          <span><strong>International Bank Loan (+300 Cash)</strong> — Immediate treasury relief; adds 300 foreign debt at 4% quarterly interest.</span>
        </label>
        ${
          run.flags.priceControlsTurnsLeft === 0
            ? `<label class="emergency-toggle">
                <input type="checkbox" id="lever-price-controls" ${state.enactPriceControls ? "checked" : ""} />
                <span><strong>Enact Anti-Price-Gouging Act (2 Turns)</strong> — Cap official consumer price growth at 2% to stabilize living costs.</span>
              </label>`
            : `<p class="slider-hint">Anti-Price-Gouging Act active for ${run.flags.priceControlsTurnsLeft} more turn(s).</p>`
        }
      </div>
    `
    : "";

  const briefingsHidden = state.mobileTab !== "briefings" ? "mobile-hidden" : "";
  const decisionsHidden = state.mobileTab !== "decisions" ? "mobile-hidden" : "";

  return `
    <div class="mobile-tabs">
      <button class="tab-btn ${state.mobileTab === "briefings" ? "active" : ""}" data-tab="briefings">Briefing Desk</button>
      <button class="tab-btn ${state.mobileTab === "decisions" ? "active" : ""}" data-tab="decisions">Decision Desk</button>
    </div>

    <div class="desk-grid">
      <section class="briefing-desk desk-pane ${briefingsHidden}" aria-label="Briefing Desk">
        <article class="chronicle-card">
          <div class="chronicle-banner">
            <span>The Aurelia Chronicle</span>
            <span>Turn ${run.turn} Dispatch</span>
          </div>
          <h2 class="chronicle-headline">${escapeHtml(briefings.press.headline ?? "Republic Bulletin")}</h2>
          ${
            briefings.press.subhead
              ? `<p class="chronicle-subhead">${escapeHtml(briefings.press.subhead)}</p>`
              : ""
          }
          <div class="chronicle-body">${formatParagraphs(briefings.press.body)}</div>
        </article>

        <article class="memo-card">
          <div class="memo-header">Ministry of the Treasury — Confidential Memo</div>
          <p class="memo-subject">${escapeHtml(briefings.treasury.subject ?? "Fiscal Outlook")}</p>
          <p class="memo-body">${escapeHtml(briefings.treasury.body)}</p>
        </article>

        <article class="guild-card">
          <div class="guild-header">Merchant Guild — Telegram Dispatch</div>
          <p class="guild-subject">${escapeHtml(briefings.guild.subject ?? "Market Wire")}</p>
          <p class="guild-body">${escapeHtml(briefings.guild.body)}</p>
        </article>
      </section>

      <section class="decision-desk desk-pane ${decisionsHidden}" aria-label="Decision Desk">
        <span class="event-badge ${badgeClass}">${escapeHtml(badgeLabel)}</span>
        <h2 class="event-title">${escapeHtml(event.title)}</h2>
        <p class="event-desc">${escapeHtml(event.description)}</p>

        <div class="choices-list">${choicesHtml}</div>

        <div class="levers-section">
          <p class="section-label">Fiscal &amp; Monetary Levers</p>
          <div class="slider-group">
            <div class="slider-header">
              <label for="tax-slider">Tax Rate</label>
              <span id="tax-value">${state.taxRate}%</span>
            </div>
            <input id="tax-slider" type="range" min="5" max="60" value="${state.taxRate}" />
          </div>

          <div class="slider-group">
            <div class="slider-header">
              <label for="print-slider">Quantitative Easing</label>
              <span id="print-value">${state.moneyPrinted}</span>
            </div>
            ${
              maxPrint === 0
                ? `<button type="button" class="btn btn-qe-enable" id="enable-qe-btn" ${state.submitting ? "disabled" : ""}>
                    Enable Quantitative Easing
                  </button>`
                : `<input
                    id="print-slider"
                    type="range"
                    min="0"
                    max="${maxPrint}"
                    step="10"
                    value="${state.moneyPrinted}"
                  />
                  <div class="slider-hint">
                    ${
                      state.suspendGold && run.flags.goldStandardActive
                        ? `Gold Convertibility suspended for this turn. Available liquidity injection: ${maxPrint}.`
                        : `Available liquidity injection: ${maxPrint}.`
                    }
                  </div>`
            }
          </div>
        </div>

        ${emergencyHtml}

        <button class="btn btn-primary" id="advance-turn-btn" ${state.submitting ? "disabled" : ""}>
          ${state.submitting ? "Dispatching Orders..." : "Enact Policy &amp; Advance Turn"}
        </button>

        ${state.error ? `<p class="error-text">${escapeHtml(state.error)}</p>` : ""}
      </section>
    </div>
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

  const cal = formatTurnCalendar(state.run.turn, state.run.maxTurns);
  const electionSoon = cal.quartersToElection <= 2 && state.run.status === "ACTIVE";

  root.innerHTML = `
    <div class="shell">
      <header class="masthead">
        <div class="masthead-brand">
          <span class="masthead-kicker">Republic of Aurelia · Cabinet Desk</span>
          <h1 class="masthead-title">The Aurelia Standard</h1>
        </div>
        <div class="masthead-meta">
          <span class="meta-pill">Year ${cal.year}, Q${cal.quarter} — Turn ${state.run.turn}/${state.run.maxTurns}</span>
          <span class="meta-pill ${electionSoon ? "election-soon" : ""}">
            ${
              cal.quartersToElection === 0
                ? `Election #${cal.electionNumber} This Turn`
                : `${cal.quartersToElection} Turns to Election #${cal.electionNumber}`
            }
          </span>
          <button class="btn" id="restart-btn" ${state.submitting ? "disabled" : ""}>Restart</button>
        </div>
      </header>
      <main>
        ${
          state.run.status === "ACTIVE"
            ? renderActiveDesk(state.run)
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
  taxSlider?.addEventListener("input", () => {
    state.taxRate = Number(taxSlider.value);
    const label = document.getElementById("tax-value");
    if (label) label.textContent = `${state.taxRate}%`;
  });

  const printSlider = document.getElementById("print-slider") as HTMLInputElement | null;
  printSlider?.addEventListener("input", () => {
    state.moneyPrinted = Number(printSlider.value);
    const label = document.getElementById("print-value");
    if (label) label.textContent = String(state.moneyPrinted);
  });

  document.getElementById("enable-qe-btn")?.addEventListener("click", () => {
    state.suspendGold = true;
    render();
  });

  document.getElementById("lever-suspend-gold")?.addEventListener("change", (e) => {
    state.suspendGold = (e.target as HTMLInputElement).checked;
    render();
  });

  document.getElementById("lever-foreign-loan")?.addEventListener("change", (e) => {
    state.takeForeignLoan = (e.target as HTMLInputElement).checked;
  });

  document.getElementById("lever-price-controls")?.addEventListener("change", (e) => {
    state.enactPriceControls = (e.target as HTMLInputElement).checked;
  });

  document.getElementById("advance-turn-btn")?.addEventListener("click", () => {
    void handleAdvanceTurn();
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

    let run = await loadLatestRun(user.uid);
    if (!run) {
      run = await createNewRun(user.uid);
    }

    state.run = run;
    if (run.status !== "ACTIVE") {
      await loadPostMortemConcepts(run);
    } else {
      resetDecisionControls(run);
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
