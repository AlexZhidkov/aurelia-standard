# The Aurelia Standard

A 1930s political-economic strategy game where players govern the Republic of Aurelia under a chosen Scenario, balancing political survival against sound money and capital preservation.

## Language

**Scenario**:
A self-contained playable configuration of the Republic of Aurelia defining term length, economic dynamics, victory/collapse rules, and its own Briefings and decision events.
_Avoid_: mode, level, campaign

**Quarter**:
One three-month decision cycle in the Republic of Aurelia (displayed as `Year X, QY` / `YX QY`), with term length defined by the active Scenario.
_Avoid_: turn, round, step

**Authoritarian Overtime**:
The conditional second term triggered by a Pyrrhic re-election in which runaway inflation forces dictatorial policy choices until inevitable regime collapse.
_Avoid_: bonus round, sudden death, endless mode

**Briefing**:
The three in-character dispatches presented each Quarter: *The Aurelia Chronicle*, *Treasury Memo*, and *Merchant Guild Dispatch*.
_Avoid_: report, news feed

**Shock**:
A paced external event drawn from the Scenario's shock pool at a Scenario-defined cadence.
_Avoid_: random event

**Crisis**:
A state-driven override triggered when a hidden economic threshold breaks (*Gold Run*, *Empty Shelves*, or *Sovereign Debt Squeeze*).
_Avoid_: emergency event

**Cabinet Policy Card**:
A routine governance dilemma presented on Quarters when no Shock or Crisis fires.
_Avoid_: normal event, quest

**Policy Lever**:
A standing fiscal or monetary instrument (*Tax Rate*, *Quantitative Easing*, *International Bank Loan*, or *Anti-Price-Gouging Act*) used to fund obligations or manage economic pressure each Quarter.
_Avoid_: Emergency Lever, cheat, bailout

**Treasury**:
The Republic's liquid cash reserve used to fund fixed upkeep, debt interest, and policy commitments each Quarter.
_Avoid_: cash, coffers, funds, bank account

**Approval Rating**:
The visible measure of public political support for the administration that governs electoral survival and coup risk, unless masked by state propaganda under Press Censorship.
_Avoid_: popularity, morale, support score

**Nominal GDP**:
The visible headline measure of economic output expressed in current money terms, which rises with inflation and monetary stimulus even while underlying real capital erodes.
_Avoid_: GDP, economic output, real output

**Money Supply**:
The visible total stock of currency in circulation across the Republic, expanded whenever Quantitative Easing is used to finance spending.
_Avoid_: currency stock, liquidity, monetary base

**Regime**:
A discrete qualitative classification of hidden economic conditions used to select matching Briefings.
_Avoid_: mood, tier

**Game Run**:
A single player's active or completed playthrough of a Scenario.
_Avoid_: save file, session

**Decree Beat**:
The brief (~1.2s), silent post-enactment beat after closing a Quarter—displaying the `DECREE ENACTED` (or `EMERGENCY DECREE`) ink stamp and Status Strip delta callouts before the next Quarter loads.
_Avoid_: turn animation, transition screen, cutscene

**Newsreel**:
An edge-to-edge, full-screen silent video clip (up to 8–10s, skippable via Skip button or `Space`/`Esc`) triggered at most once per Quarter and once per Game Run on major regime, crisis, overtime, inauguration, or ending transitions—silently bypassed if the clip file is absent.
_Avoid_: cutscene, intro video, trailer

**Post-Mortem**:
The end-of-run reveal showing hidden economic curves, Society Grade (S–F), and the Austrian Concept Audit.
_Avoid_: game over screen, summary
