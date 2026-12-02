# 0005: Fiscal Budget Gate, Unified Policy Levers, and Macro Indicators

## Status
accepted

## Context
Previously, Turns could resolve into negative Treasury balances without a hard funding constraint, crisis interventions were hidden behind conditional Emergency Lever unlocks, and the active UI surfaced no headline macro indicator to contrast nominal growth against underlying real capital erosion.

## Decision
1. **Hard Fiscal Budget Gate**: Enforce a hard funding gate in both the UI (via a live quarterly budget ledger) and the simulation engine across all Scenarios so a Turn cannot advance when projected end-of-Turn Treasury is below zero; players must fund obligations by choosing cheaper policies, raising taxes, borrowing, or enabling Quantitative Easing.
2. **Unified Policy Levers**: Retire conditional Emergency Lever unlocks and present *Tax Rate*, *Quantitative Easing*, *International Bank Loan*, and *Anti-Price-Gouging Act* as standing Policy Levers from Turn 1 across all Scenarios. Enabling Quantitative Easing when liquidity headroom is zero still requires an explicit player action (suspending convertibility under the hood), while Gold Standard and bullion-backing readouts are removed from the active UI.
3. **Foreign Creditor Credit Limit & Sovereign Default**: Disable new International Bank Loans once quarterly debt interest reaches at least 50% of projected tax revenue. When no valid combination of policy choice, Tax Rate, Quantitative Easing, and eligible Loan can yield a non-negative projected Treasury, end the Game Run in a new `SOVEREIGN_DEFAULT` status across the engine, Firestore security rules, Decision Desk, and Post-Mortem verdicts.
4. **Visible Macro Indicators vs. Hidden Real Capital**: Display Treasury, Approval Rating (replaced by a state-propaganda readout during active Press Censorship in Authoritarian Overtime), Money Supply, and Nominal GDP in an always-visible Status Strip. Drive Nominal GDP from real capital scaled by a compounding visible-inflation price index plus recent monetary stimulus while keeping Treasury accounting in calibrated real units, and keep underlying Real Capital hidden until the Post-Mortem reveals Nominal GDP alongside Real Capital.

## Consequences
Players face concrete fiscal trade-offs from Turn 1 rather than silently running negative balances, and the Post-Mortem delivers a clear pedagogical contrast between booming headline Nominal GDP and eroding Real Capital. Keeping Treasury accounting in calibrated real units prevents nominal re-scaling churn across fixed policy costs. Downstream work must update Firestore security rules (via the `firestore-rules-author` specialist) and Post-Mortem verdicts to support `SOVEREIGN_DEFAULT`.
