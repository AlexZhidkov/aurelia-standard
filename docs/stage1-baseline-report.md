# Stage 1 Baseline Simulation Report (`fiat-trap-4y` Unmodified Engine)

- **Generated:** 2026-12-03T10:31:05.109Z
- **Fixture:** `/home/alex/Source/aurelia-standard/scripts/fixtures/fiat-trap-4y-events.json` (44 events)
- **Seeds:** `1..1000` (1000 seeds per agent)
- **Total Runtime:** 3.55s
- **Dead Seeds (Tier 3 dies <= Turn 6):** 0

## 1. Outcome Distributions Across Agent Tiers

| Agent | Tier | WON | ELECTION_LOST | Overtime% | Inflation | Capital | Coup | Default | Avg Collapse | Early Death (<T8) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Populist Printer (Tier 1) | T1 | 0.0% | 20.6% | 35.2% | 4.5% | 33.1% | 41.8% | 0.0% | 16.8 | 0.0% |
| Cautious Sound-Money Player (Tier 1) | T1 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 100.0% | 0.0% | 8 | 39.4% |
| High-Skill Sound-Money Strategist (Tier 1) | T1 | 0.0% | 3.7% | 96.3% | 0.0% | 13.7% | 82.6% | 0.0% | 21.1 | 0.0% |
| Election-Year Opportunist (Tier 1) | T1 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 100.0% | 0.0% | 8 | 39.4% |
| Debt-Kicker (Tier 1) | T1 | 0.0% | 0.0% | 100.0% | 0.0% | 97.2% | 2.8% | 0.0% | 21.2 | 0.0% |
| Panic Price-Controller (Tier 1) | T1 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 100.0% | 0.0% | 7.4 | 54.1% |
| Static Tax 10% (Cheapest) | T1 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 100.0% | 0.0% | 8 | 39.4% |
| Static Tax 10% (Max Approval) | T1 | 0.0% | 0.6% | 99.4% | 0.0% | 96.5% | 2.9% | 0.0% | 20.9 | 0.0% |
| Static Tax 15% (Cheapest) | T1 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 100.0% | 0.0% | 8 | 39.4% |
| Static Tax 15% (Max Approval) | T1 | 0.0% | 0.1% | 99.9% | 0.0% | 96.9% | 3.0% | 0.0% | 21.1 | 0.0% |
| Static Tax 20% (Cheapest) | T1 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 100.0% | 0.0% | 8 | 39.4% |
| Static Tax 20% (Max Approval) | T1 | 0.0% | 0.0% | 100.0% | 0.0% | 96.2% | 3.8% | 0.0% | 21.4 | 0.0% |
| Static Tax 25% (Cheapest) | T1 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 100.0% | 0.0% | 8 | 39.5% |
| Static Tax 25% (Max Approval) | T1 | 0.0% | 0.0% | 99.8% | 0.0% | 100.0% | 0.0% | 0.0% | 19 | 0.0% |
| Static Tax 30% (Cheapest) | T1 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 100.0% | 0.0% | 5.9 | 96.7% |
| Static Tax 30% (Max Approval) | T1 | 0.0% | 68.5% | 0.4% | 0.0% | 31.5% | 0.0% | 0.0% | 15.4 | 0.0% |
| Static Tax 35% (Cheapest) | T1 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% | 100.0% | 0.0% | 4.5 | 100.0% |
| Static Tax 35% (Max Approval) | T1 | 0.0% | 0.0% | 0.0% | 0.0% | 2.0% | 98.0% | 0.0% | 11.7 | 0.0% |
| Tier 2 PO Adversarial Optimizer | T2 | 0.0% | 91.5% | 0.5% | 3.9% | 0.0% | 4.6% | 0.0% | 15.2 | 0.0% |
| Tier 3 Omniscient Exploit Hunter | T3 | 0.0% | 0.1% | 99.9% | 7.6% | 13.3% | 79.0% | 0.0% | 22.4 | 0.0% |

## 2. Baseline Diagnosis Highlights

- **25% Tax Snowball:** `static_t25_cheapest` reaches median Treasury **1398.9** at Turn 8 and **0** at Turn 16 (vs. **557.1** and **0** for `static_t15_cheapest`).
- **Sound-Money Mandate Win Rate:** **0.0%** across all agents (confirming `allowWinState = false` on unmodified `fiat-trap-4y`).
- **Strictly Dominated Choices (<5% or >95% pick rate across Tier 1 personas):** 14 of 44 events exhibit dominated choices.

## 3. Treasury Trajectory Percentiles, Society Grades & Turn 16 Approval Histogram

| Agent | T4 (p10/p50/p90) | T8 (p10/p50/p90) | T16 (p10/p50/p90) | Grades (S/A/B/C/D/F) | T16 Approval (<25 / 25-39 / 40-49 / 50-59 / 60+) |
| --- | --- | --- | --- | --- | --- |
| Populist Printer (Tier 1) | 1.2/7/99.2 | 1.6/8/105.8 | 2.4/78.9/473.1 | 0/0/0/24/140/836 | 123/87/82/77/275 |
| Cautious Sound-Money Player (Tier 1) | 296.3/341.4/419.6 | 572.1/647.5/733.3 | 0/0/0 | 992/8/0/0/0/0 | 0/0/0/0/0 |
| High-Skill Sound-Money Strategist (Tier 1) | 158.7/182.2/203.6 | 164.4/186/220.4 | 46/71.2/125.3 | 1/100/242/369/241/47 | 0/2/35/79/884 |
| Election-Year Opportunist (Tier 1) | 296.3/341.4/419.6 | 572.1/647.5/733.3 | 0/0/0 | 992/8/0/0/0/0 | 0/0/0/0/0 |
| Debt-Kicker (Tier 1) | 48/169.8/282.2 | 34.3/157.7/277.4 | 31.7/153.4/276.7 | 0/0/0/0/3/997 | 0/0/0/0/1000 |
| Panic Price-Controller (Tier 1) | 240.8/371.2/544.3 | 370.9/531.2/704.6 | 0/0/0 | 0/0/12/951/37/0 | 0/0/0/0/0 |
| Static Tax 25% (Cheapest) | 667.3/716.1/786.8 | 1300.9/1398.9/1505.6 | 0/0/0 | 810/190/0/0/0/0 | 0/0/0/0/0 |
| Static Tax 25% (Max Approval) | 274.3/392.4/534.3 | 509.9/654.7/832.5 | 494.9/909.1/1183.4 | 0/0/0/0/116/884 | 0/0/0/0/1000 |
| Tier 2 PO Adversarial Optimizer | 204.1/221.7/239.3 | 204.4/222.6/242.9 | 1398.5/1550.3/1725.1 | 0/0/9/110/812/69 | 166/414/376/5/0 |
| Tier 3 Omniscient Exploit Hunter | 196.1/220.5/245.8 | 201.2/227.1/255.2 | 204.4/232.6/266.6 | 4/55/176/239/243/283 | 0/0/1/68/931 |

## 4. Dominated Card Choices (Tier 1 Personas)

| Event ID | Kind | Seen | Dominated Choices |
| --- | --- | --- | --- |
| ft4_t1_crisis_shelves_01 | crisis | 1478 | `repeal_price_ceilings` (0.0%, LOW_<5%), `fine_hoarding_grocers` (100.0%, HIGH_>95%) |
| ft4_t1_crisis_shelves_02 | crisis | 1401 | `legalize_market_clearing` (0.0%, LOW_<5%), `municipal_ration_books` (100.0%, HIGH_>95%) |
| ft4_t1_routine_01 | routine | 3021 | `privatize_routes` (0.0%, LOW_<5%) |
| ft4_t1_routine_02 | routine | 2922 | `private_syndicate` (0.0%, LOW_<5%) |
| ft4_t1_routine_04 | routine | 2851 | `keep_open_ports` (0.0%, LOW_<5%), `enact_shipyard_tariffs` (100.0%, HIGH_>95%) |
| ft4_t1_shock_02 | shock | 3118 | `lift_grain_tariffs` (0.0%, LOW_<5%) |
| ft4_t2_routine_02 | routine | 1004 | `confiscate_private_gold` (0.8%, LOW_<5%), `respect_private_bullion` (99.2%, HIGH_>95%) |
| ft4_t2_routine_03 | routine | 1098 | `deploy_price_police` (99.5%, HIGH_>95%), `tolerate_street_prices` (0.5%, LOW_<5%) |
| ft4_t2_routine_04 | routine | 1058 | `suspend_parliament_decree` (100.0%, HIGH_>95%), `negotiate_with_parliament` (0.0%, LOW_<5%) |
| ft4_t2_routine_05 | routine | 1067 | `seal_capital_borders` (100.0%, HIGH_>95%), `keep_exchanges_open` (0.0%, LOW_<5%) |
| ft4_t2_routine_06 | routine | 1023 | `requisition_farm_grain` (99.6%, HIGH_>95%), `pay_gold_for_wheat` (0.4%, LOW_<5%) |
| ft4_t2_routine_07 | routine | 1041 | `stage_speculator_trials` (99.8%, HIGH_>95%), `dismiss_show_trials` (0.2%, LOW_<5%) |
| ft4_t2_routine_08 | routine | 1082 | `decree_labor_conscription` (99.6%, HIGH_>95%), `allow_factory_closures` (0.4%, LOW_<5%) |
| ft4_t2_routine_10 | routine | 1063 | `seize_bank_deposits` (0.4%, LOW_<5%), `abandon_forced_levy` (99.6%, HIGH_>95%) |
