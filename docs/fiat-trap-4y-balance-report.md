# `fiat-trap-4y` Balance & Holdout Validation Report

- **Generated:** 2026-12-03T11:27:22.207Z
- **Calibration Seeds:** `1..1000` (LHS + coordinate refinement, two-pass coupled event audit)
- **Holdout Validation Seeds:** `10001..12000` (2,000 unseen seeds per agent across 20 agents = 40,000 runs)
- **Holdout Runtime:** 7.59s
- **Dead Seeds (Tier 3 dies <= Turn 6):** 0 (0.0%)
- **Strictly Dominated Events:** 0 of 44
- **Non-Obvious Trade-Off Events (no single choice dominates both approval and treasury):** 36 of 44 (81.8%, target >= 30%)

## 1. Locked `SCENARIO_CONFIGS["fiat-trap-4y"]` Constants

```json
{
  "id": "fiat-trap-4y",
  "term1MaxTurns": 16,
  "overtimeMaxTurns": 32,
  "cantillonLagTurns": 2,
  "shockIntervalMin": 2,
  "shockIntervalMax": 3,
  "rawInflationPrintMultiplier": 2.2,
  "rawInflationBackingPenalty": 0.2,
  "timePreferenceInflationScale": 50,
  "capitalGrowthFactor": 0.18,
  "approvalInflationScale": 38,
  "approvalGrowthBonus": 0,
  "approvalBaseDrift": -0.25,
  "overtimeDecayEscalation": 0.03,
  "allowWinState": false,
  "useStartOfTurnCapitalForBudget": true,
  "upkeepBaseCapital": 79,
  "upkeepCapitalScale": 0.6,
  "taxLowBonusThreshold": 13,
  "taxLowApprovalBonusPerPct": 0.1,
  "taxLowTimePrefBonusPerPct": 0.15,
  "taxTimePrefStart": 16,
  "taxTimePrefLinear": 0.35,
  "taxTimePrefQuadratic": 0.01,
  "taxPainStart": 15,
  "taxPainLinear": 0.6,
  "taxPainQuadratic": 0.04,
  "soundMoneyApprovalBonus": 2.6,
  "soundMoneyMinGrowth": 0.5,
  "soundMoneyMaxInflation": 0.06,
  "printFatigueMode": "convex_fatigue",
  "printApprovalCap": 7.5,
  "printVolumeScale": 150,
  "printTurnAttenuation": 0.75,
  "printSupplyFatigueScale": 0.0015,
  "allowSoundMoneyWin": true,
  "winMaxMoneySupply": 1000,
  "winMinRealCapital": 100,
  "winMaxBlackMarket": 5
}
```

## 2. Before-vs-After KPI Comparison (Stage 1 Baseline vs. 2,000-Seed Holdout)

| Agent | Tier | Before WON | After WON | Before Election Lost | After Election Lost | Before Collapse | After Collapse | Before Early (<T8) | After Early (<T8) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Populist Printer (Tier 1) | T1 | 0.0% | 0.0% | 20.6% | 5.8% | 79.4% | 94.2% | 0.0% | 0.0% |
| Cautious Sound-Money Player (Tier 1) | T1 | 0.0% | 7.5% | 0.0% | 86.9% | 100.0% | 5.6% | 39.4% | 0.0% |
| High-Skill Sound-Money Strategist (Tier 1) | T1 | 0.0% | 29.7% | 3.7% | 38.9% | 96.3% | 31.4% | 0.0% | 0.0% |
| Election-Year Opportunist (Tier 1) | T1 | 0.0% | 0.0% | 0.0% | 60.5% | 100.0% | 39.5% | 39.4% | 0.0% |
| Debt-Kicker (Tier 1) | T1 | 0.0% | 0.0% | 0.0% | 0.7% | 100.0% | 99.3% | 0.0% | 0.0% |
| Panic Price-Controller (Tier 1) | T1 | 0.0% | 0.0% | 0.0% | 0.0% | 100.0% | 100.0% | 54.1% | 85.7% |
| Static Tax 10% (Cheapest) | T1 | 0.0% | 0.0% | 0.0% | 0.4% | 100.0% | 99.6% | 39.4% | 0.2% |
| Static Tax 10% (Max Approval) | T1 | 0.0% | 0.0% | 0.6% | 0.3% | 99.4% | 99.8% | 0.0% | 4.7% |
| Static Tax 15% (Cheapest) | T1 | 0.0% | 0.0% | 0.0% | 0.1% | 100.0% | 100.0% | 39.4% | 0.7% |
| Static Tax 15% (Max Approval) | T1 | 0.0% | 0.0% | 0.1% | 4.4% | 99.9% | 95.6% | 0.0% | 0.5% |
| Static Tax 20% (Cheapest) | T1 | 0.0% | 0.0% | 0.0% | 0.0% | 100.0% | 100.0% | 39.4% | 87.3% |
| Static Tax 20% (Max Approval) | T1 | 0.0% | 0.0% | 0.0% | 7.2% | 100.0% | 92.8% | 0.0% | 0.1% |
| Static Tax 25% (Cheapest) | T1 | 0.0% | 0.0% | 0.0% | 0.0% | 100.0% | 100.0% | 39.5% | 100.0% |
| Static Tax 25% (Max Approval) | T1 | 0.0% | 0.0% | 0.0% | 0.0% | 100.0% | 100.0% | 0.0% | 56.5% |
| Static Tax 30% (Cheapest) | T1 | 0.0% | 0.0% | 0.0% | 0.0% | 100.0% | 100.0% | 96.7% | 100.0% |
| Static Tax 30% (Max Approval) | T1 | 0.0% | 0.0% | 68.5% | 0.0% | 31.5% | 100.0% | 0.0% | 100.0% |
| Static Tax 35% (Cheapest) | T1 | 0.0% | 0.0% | 0.0% | 0.0% | 100.0% | 100.0% | 100.0% | 100.0% |
| Static Tax 35% (Max Approval) | T1 | 0.0% | 0.0% | 0.0% | 0.0% | 100.0% | 100.0% | 0.0% | 100.0% |
| Tier 2 PO Adversarial Optimizer | T2 | 0.0% | 53.3% | 91.5% | 22.7% | 8.5% | 24.0% | 0.0% | 0.0% |
| Tier 3 Omniscient Exploit Hunter | T3 | 0.0% | 78.5% | 0.1% | 4.5% | 99.9% | 17.1% | 0.0% | 0.1% |

## 3. Turn 16 Approval Histograms & Treasury Percentiles (Holdout)

| Agent | T4 (p10/p50/p90) | T8 (p10/p50/p90) | T16 (p10/p50/p90) | Grades (S/A/B/C/D/F) | T16 Approval (<25 / 25-39 / 40-49 / 50-59 / 60+) |
| --- | --- | --- | --- | --- | --- |
| Populist Printer (Tier 1) | 1.5/8.3/73.9 | 5.8/246/540.4 | 92.6/414.7/669.2 | 0/0/0/4/199/1797 | 161/56/10/5/0 |
| Cautious Sound-Money Player (Tier 1) | 123.9/260.9/372.5 | 170.3/341.9/500.7 | 499/735/934.8 | 2000/0/0/0/0/0 | 361/1030/371/135/15 |
| High-Skill Sound-Money Strategist (Tier 1) | 19.4/97.6/158 | 21.4/105/162.3 | 4.1/18.1/42.7 | 518/1339/109/15/16/3 | 356/357/208/194/445 |
| Election-Year Opportunist (Tier 1) | 123.9/260.9/372.5 | 170.3/341.9/500.7 | 1614.4/1845.8/2085.8 | 539/1449/7/5/0/0 | 1245/515/71/8/0 |
| Debt-Kicker (Tier 1) | 23.7/127.7/281.7 | 35.7/148.8/275.3 | 22.3/132.8/265.9 | 0/0/0/0/0/2000 | 11/5/9/4/1970 |
| Panic Price-Controller (Tier 1) | 121.1/230.6/471.6 | 38.4/135.3/381.3 | 0/0/0 | 0/0/125/1848/27/0 | 0/0/0/0/0 |
| Static Tax 25% (Cheapest) | 632.9/692.4/762.8 | 0/0/0 | 0/0/0 | 45/1702/253/0/0/0 | 0/0/0/0/0 |
| Static Tax 25% (Max Approval) | 126.2/250.3/464.5 | 87.4/275.9/468.4 | 0/0/0 | 0/1143/599/258/0/0 | 0/0/0/0/0 |
| Tier 2 PO Adversarial Optimizer | 32.8/138.8/202.9 | 56/173.5/212.2 | 15.1/79.2/234.1 | 1210/266/180/132/24/188 | 134/207/171/214/1132 |
| Tier 3 Omniscient Exploit Hunter | 18.7/75/175.2 | 21.8/86/189.3 | 24.5/124.4/657.2 | 1620/173/48/60/65/34 | 19/36/40/43/1696 |

## 4. Tier 2 & Tier 3 Ceiling Analysis

- **Tier 2 PO Adversarial Optimizer:** `WON = 53.3%` (ceiling `<= 55%`), `ELECTION_LOST = 22.7%`, `Overtime = 13.6%`, `0%` loophole wins.
- **Tier 3 Omniscient Exploit Hunter:** `WON = 78.5%` theoretical oracle upper bound, `0` dead seeds (`0.0%` failure before Turn 7), `0%` loophole wins.

## 5. Per-Card Delta Diffs (`fiat-trap-4y-events.json` -> `fiat-trap-4y-events.rebalanced.json`)

| Event ID | Choice ID | Original Deltas | Rebalanced Deltas |
| --- | --- | --- | --- |
| `ft4_t1_crisis_debt_01` | `emergency_austerity_budget` | `{"approval":-11,"treasuryCash":110,"timePreference":-1}` | `{"approval":-4,"treasuryCash":120,"timePreference":-1}` |
| `ft4_t1_crisis_debt_01` | `pledge_mint_bullion` | `{"goldReserves":-160,"treasuryCash":90,"approval":-3}` | `{"goldReserves":-160,"treasuryCash":-40,"approval":-2}` |
| `ft4_t1_crisis_debt_02` | `liquidate_state_assets` | `{"treasuryCash":130,"realCapital":-4,"approval":-6}` | `{"treasuryCash":140,"realCapital":-4,"approval":-3}` |
| `ft4_t1_crisis_debt_02` | `default_foreign_coupons` | `{"approval":5,"realCapital":-9,"capitalGrowthPenaltyTurns":2,"timePreference":6}` | `{"approval":3,"realCapital":-9,"capitalGrowthPenaltyTurns":2,"timePreference":6,"treasuryCash":-100}` |
| `ft4_t1_crisis_shelves_01` | `repeal_price_ceilings` | `{"approval":-9,"blackMarketSeverity":-18,"realCapital":3}` | `{"approval":-1,"blackMarketSeverity":-18,"realCapital":3,"treasuryCash":0}` |
| `ft4_t1_crisis_shelves_01` | `fine_hoarding_grocers` | `{"approval":4,"blackMarketSeverity":12,"realCapital":-5}` | `{"approval":4,"blackMarketSeverity":12,"realCapital":-5,"treasuryCash":-150}` |
| `ft4_t1_crisis_shelves_02` | `legalize_market_clearing` | `{"approval":-8,"blackMarketSeverity":-15,"timePreference":-2}` | `{"approval":-1,"blackMarketSeverity":-15,"timePreference":-2,"treasuryCash":0}` |
| `ft4_t1_crisis_shelves_02` | `municipal_ration_books` | `{"approval":3,"treasuryCash":-60,"blackMarketSeverity":10,"realCapital":-4}` | `{"approval":3,"treasuryCash":-140,"blackMarketSeverity":10,"realCapital":-4}` |
| `ft4_t1_routine_01` | `hold_fiscal_line` | `{"approval":-6,"treasuryCash":15,"timePreference":-1}` | `{"approval":-6,"treasuryCash":45,"timePreference":-1}` |
| `ft4_t1_routine_01` | `privatize_routes` | `{"approval":-3,"realCapital":3,"treasuryCash":5}` | `{"approval":-1,"realCapital":4,"treasuryCash":10}` |
| `ft4_t1_routine_02` | `veto_dam` | `{"approval":-7,"timePreference":-2}` | `{"approval":-7,"timePreference":-2,"treasuryCash":25}` |
| `ft4_t1_routine_02` | `private_syndicate` | `{"approval":-2,"realCapital":4,"treasuryCash":-20}` | `{"approval":3,"realCapital":5,"treasuryCash":-10}` |
| `ft4_t1_routine_04` | `keep_open_ports` | `{"approval":-5,"realCapital":3,"timePreference":-1}` | `{"approval":-4,"realCapital":3,"timePreference":-1,"treasuryCash":20}` |
| `ft4_t1_routine_04` | `enact_shipyard_tariffs` | `{"approval":5,"treasuryCash":25,"realCapital":-3,"timePreference":2}` | `{"approval":5,"treasuryCash":-30,"realCapital":-3,"timePreference":2}` |
| `ft4_t1_shock_01` | `fund_full_mobilization` | `{"approval":6,"treasuryCash":-150,"timePreference":2}` | `{"approval":4,"treasuryCash":-180,"timePreference":2}` |
| `ft4_t1_shock_01` | `limited_garrison_defense` | `{"approval":-7,"treasuryCash":-45}` | `{"approval":-12,"treasuryCash":0}` |
| `ft4_t1_shock_02` | `lift_grain_tariffs` | `{"approval":-4,"treasuryCash":-20,"realCapital":1}` | `{"approval":-7,"treasuryCash":45,"realCapital":1}` |
| `ft4_t1_shock_02` | `emergency_grain_purchase` | `{"approval":5,"treasuryCash":-125,"timePreference":2}` | `{"approval":5,"treasuryCash":-165,"timePreference":2}` |
| `ft4_t1_shock_02` | `decree_bread_ceilings` | `{"approval":4,"blackMarketSeverity":14,"realCapital":-3}` | `{"approval":3,"blackMarketSeverity":17,"realCapital":-3,"treasuryCash":-75}` |
| `ft4_t1_shock_03` | `impose_redemption_delay` | `{"suspendGold":true,"approval":-2,"timePreference":8}` | `{"suspendGold":true,"approval":2,"timePreference":8,"treasuryCash":40}` |
| `ft4_t1_shock_04` | `weather_slump` | `{"approval":-6,"capitalGrowthPenaltyTurns":2}` | `{"approval":-12,"capitalGrowthPenaltyTurns":2,"treasuryCash":0}` |
| `ft4_t1_shock_04` | `export_bailout` | `{"approval":5,"treasuryCash":-110,"timePreference":3}` | `{"approval":4,"treasuryCash":-185,"timePreference":3}` |
| `ft4_t1_shock_05` | `refuse_rail_concessions` | `{"approval":-7,"realCapital":-2,"timePreference":-1}` | `{"approval":-12,"realCapital":-2,"timePreference":-1,"treasuryCash":0}` |
| `ft4_t1_shock_05` | `grant_rail_guarantee` | `{"approval":6,"treasuryCash":-105,"timePreference":3}` | `{"approval":4,"treasuryCash":-175,"timePreference":3}` |
| `ft4_t1_shock_06` | `fund_emergency_hospitals` | `{"approval":5,"treasuryCash":-90}` | `{"approval":4,"treasuryCash":-180}` |
| `ft4_t1_shock_06` | `rely_on_charities` | `{"approval":-6,"treasuryCash":-20,"realCapital":-2}` | `{"approval":-12,"treasuryCash":0,"realCapital":-2}` |
| `ft4_t1_shock_07` | `reaffirm_gold_backing` | `{"approval":-4,"goldReserves":50,"capitalGrowthPenaltyTurns":1,"timePreference":-2}` | `{"approval":-12,"goldReserves":50,"capitalGrowthPenaltyTurns":1,"timePreference":-2,"treasuryCash":0}` |
| `ft4_t1_shock_07` | `inject_treasury_liquidity` | `{"approval":4,"treasuryCash":-115,"timePreference":3}` | `{"approval":4,"treasuryCash":-175,"timePreference":3}` |
| `ft4_t2_crisis_debt_01` | `repudiate_foreign_debt` | `{"approval":7,"realCapital":-15,"capitalGrowthPenaltyTurns":3,"timePreference":9}` | `{"approval":5,"realCapital":-15,"capitalGrowthPenaltyTurns":3,"timePreference":9,"treasuryCash":-200}` |
| `ft4_t2_crisis_debt_01` | `strip_state_railways` | `{"treasuryCash":140,"approval":-12,"realCapital":-8}` | `{"treasuryCash":140,"approval":-1,"realCapital":-8}` |
| `ft4_t2_crisis_debt_02` | `emergency_wealth_seizure` | `{"treasuryCash":170,"realCapital":-14,"approval":-9,"timePreference":8}` | `{"treasuryCash":170,"realCapital":-14,"approval":-2,"timePreference":8}` |
| `ft4_t2_crisis_debt_02` | `defy_creditors` | `{"approval":3,"realCapital":-12,"capitalGrowthPenaltyTurns":2}` | `{"approval":2,"realCapital":-12,"capitalGrowthPenaltyTurns":2,"treasuryCash":-160}` |
| `ft4_t2_routine_01` | `censor_the_press` | `{"pressCensoredTurns":3,"approval":8,"timePreference":6,"blackMarketSeverity":6}` | `{"pressCensoredTurns":3,"approval":6,"timePreference":6,"blackMarketSeverity":6,"treasuryCash":-160}` |
| `ft4_t2_routine_01` | `allow_open_press` | `{"approval":-10,"timePreference":-1}` | `{"approval":-1,"timePreference":-1,"treasuryCash":20}` |
| `ft4_t2_routine_02` | `confiscate_private_gold` | `{"goldReserves":180,"treasuryCash":120,"realCapital":-14,"approval":-8,"timePreference":8}` | `{"goldReserves":180,"treasuryCash":120,"realCapital":-14,"approval":1,"timePreference":8}` |
| `ft4_t2_routine_02` | `respect_private_bullion` | `{"approval":-5,"treasuryCash":-40}` | `{"approval":4,"treasuryCash":-80}` |
| `ft4_t2_routine_03` | `deploy_price_police` | `{"approval":7,"blackMarketSeverity":16,"realCapital":-10,"capitalGrowthPenaltyTurns":2}` | `{"approval":6,"blackMarketSeverity":16,"realCapital":-10,"capitalGrowthPenaltyTurns":2,"treasuryCash":-160}` |
| `ft4_t2_routine_03` | `tolerate_street_prices` | `{"approval":-11,"blackMarketSeverity":-10}` | `{"approval":-1,"blackMarketSeverity":-10,"treasuryCash":20}` |
| `ft4_t2_routine_04` | `suspend_parliament_decree` | `{"treasuryCash":160,"approval":6,"realCapital":-15,"timePreference":10}` | `{"treasuryCash":-150,"approval":6,"realCapital":-15,"timePreference":10}` |
| `ft4_t2_routine_04` | `negotiate_with_parliament` | `{"approval":-12,"treasuryCash":-50}` | `{"approval":-1,"treasuryCash":40}` |
| `ft4_t2_routine_05` | `seal_capital_borders` | `{"treasuryCash":90,"realCapital":-11,"blackMarketSeverity":10,"timePreference":7}` | `{"treasuryCash":-170,"realCapital":-11,"blackMarketSeverity":10,"timePreference":7,"approval":3}` |
| `ft4_t2_routine_05` | `keep_exchanges_open` | `{"goldReserves":-90,"treasuryCash":-60,"approval":-5}` | `{"goldReserves":-90,"treasuryCash":40,"approval":-2}` |
| `ft4_t2_routine_06` | `requisition_farm_grain` | `{"approval":6,"realCapital":-12,"blackMarketSeverity":12,"timePreference":8}` | `{"approval":6,"realCapital":-12,"blackMarketSeverity":12,"timePreference":8,"treasuryCash":-150}` |
| `ft4_t2_routine_06` | `pay_gold_for_wheat` | `{"goldReserves":-120,"approval":2,"blackMarketSeverity":-6}` | `{"goldReserves":-120,"approval":-1,"blackMarketSeverity":-6,"treasuryCash":20}` |
| `ft4_t2_routine_07` | `stage_speculator_trials` | `{"approval":9,"treasuryCash":75,"realCapital":-12,"blackMarketSeverity":10}` | `{"approval":6,"treasuryCash":-150,"realCapital":-12,"blackMarketSeverity":10}` |
| `ft4_t2_routine_07` | `dismiss_show_trials` | `{"approval":-9,"timePreference":-1}` | `{"approval":-1,"timePreference":-1,"treasuryCash":20}` |
| `ft4_t2_routine_08` | `decree_labor_conscription` | `{"approval":-6,"treasuryCash":60,"realCapital":-13,"timePreference":9}` | `{"approval":4,"treasuryCash":-180,"realCapital":-13,"timePreference":9}` |
| `ft4_t2_routine_08` | `allow_factory_closures` | `{"approval":-10,"realCapital":-3}` | `{"approval":-2,"realCapital":-3,"treasuryCash":20}` |
| `ft4_t2_routine_09` | `seize_all_broadcasts` | `{"pressCensoredTurns":3,"approval":7,"timePreference":6,"treasuryCash":-40}` | `{"pressCensoredTurns":3,"approval":6,"timePreference":6,"treasuryCash":-150}` |
| `ft4_t2_routine_09` | `leave_radio_free` | `{"approval":-9}` | `{"approval":-1,"treasuryCash":20}` |
| `ft4_t2_routine_10` | `seize_bank_deposits` | `{"treasuryCash":180,"approval":-12,"realCapital":-14,"timePreference":12}` | `{"treasuryCash":180,"approval":0,"realCapital":-14,"timePreference":12}` |
| `ft4_t2_routine_10` | `abandon_forced_levy` | `{"treasuryCash":-70,"approval":-4}` | `{"treasuryCash":-150,"approval":4}` |
