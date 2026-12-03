export type ScenarioId = "mvp-first-cut-8y" | "fiat-trap-4y";

export type GamePhase = "TERM_1" | "AUTHORITARIAN_OVERTIME";

export type GameStatus =
  | "ACTIVE"
  | "WON"
  | "ECONOMIC_COLLAPSE_INFLATION"
  | "ECONOMIC_COLLAPSE_CAPITAL"
  | "POLITICAL_COUP"
  | "ELECTION_LOST"
  | "REGIME_COLLAPSE"
  | "SOVEREIGN_DEFAULT";

export interface ScenarioConfig {
  id: ScenarioId;
  term1MaxTurns: number;
  overtimeMaxTurns: number | null;
  cantillonLagTurns: number;
  shockIntervalMin: number;
  shockIntervalMax: number;
  rawInflationPrintMultiplier: number;
  rawInflationBackingPenalty: number;
  timePreferenceInflationScale: number;
  capitalGrowthFactor: number;
  approvalInflationScale: number;
  approvalGrowthBonus: number;
  approvalBaseDrift: number;
  overtimeDecayEscalation: number;
  allowWinState: boolean;
  // Budget & Upkeep
  useStartOfTurnCapitalForBudget: boolean;
  upkeepBaseCapital: number;
  upkeepCapitalScale: number;
  // Convex Tax Curve
  taxLowBonusThreshold: number;
  taxLowApprovalBonusPerPct: number;
  taxLowTimePrefBonusPerPct: number;
  taxTimePrefStart: number;
  taxTimePrefLinear: number;
  taxTimePrefQuadratic: number;
  taxPainStart: number;
  taxPainLinear: number;
  taxPainQuadratic: number;
  // Sound-Money Dividend
  soundMoneyApprovalBonus: number;
  soundMoneyMinGrowth: number;
  soundMoneyMaxInflation: number;
  // Printing Fatigue
  printFatigueMode: "legacy" | "convex_fatigue";
  printApprovalCap: number;
  printVolumeScale: number;
  printTurnAttenuation: number;
  printSupplyFatigueScale: number;
  // Turn 16 Win Gate
  allowSoundMoneyWin: boolean;
  winMaxMoneySupply: number;
  winMinRealCapital: number;
  winMaxBlackMarket: number;
}

export type SocietyGrade = "S" | "A" | "B" | "C" | "D" | "F";

export type ConceptTag =
  | "SOUND_MONEY"
  | "FIAT_TRANSITION"
  | "CANTILLON_EFFECT"
  | "TIME_PREFERENCE"
  | "DEBT_SLAVERY"
  | "PRICE_CONTROLS";

export type EventKind = "routine" | "shock" | "crisis";

export type CrisisType = "GOLD_RUN" | "EMPTY_SHELVES" | "DEBT_SQUEEZE";

export type RegimeKey =
  | "inauguration"
  | "gold_calm"
  | "tight_budget"
  | "fiat_boom"
  | "rising_inflation"
  | "price_controls"
  | "pre_election"
  | "severe_crisis";

export type BriefingChannel = "press" | "treasury" | "guild";

export interface EconomicVars {
  goldReserves: number;
  moneySupply: number;
  realCapital: number;
  timePreference: number;
  foreignDebt: number;
  approval: number;
  treasuryCash: number;
  priceIndex: number;
  nominalGdp: number;
}

export interface GameFlags {
  goldStandardActive: boolean;
  goldStandardEverSuspended: boolean;
  printTurnsCount: number;
  priceControlsTurnsLeft: number;
  blackMarketSeverity: number;
  capitalGrowthPenaltyTurns: number;
  pressCensoredTurns?: number;
}

export interface CantillonEntry {
  dueTurn: number;
  moneyAdded: number;
}

export interface ShockTracker {
  nextShockTurn: number;
  usedShockIds: string[];
}

export interface TurnHistoryEntry {
  turn: number;
  decisionTitle: string;
  taxRate: number;
  moneyPrinted: number;
  loanTaken: number;
  debtRepaid: number;
  taxRevenue: number;
  inflationRate: number;
  realCapital: number;
  nominalGdp: number;
  moneySupply: number;
  approval: number;
  treasuryCash: number;
  foreignDebt: number;
  goldStandardActive: boolean;
  conceptTags: ConceptTag[];
}

export interface PolicyDeltas {
  treasuryCash?: number;
  approval?: number;
  realCapital?: number;
  goldReserves?: number;
  timePreference?: number;
  blackMarketSeverity?: number;
  capitalGrowthPenaltyTurns?: number;
  suspendGold?: boolean;
  pressCensoredTurns?: number;
}

export interface PolicyChoice {
  id: string;
  label: string;
  summary: string;
  deltas: PolicyDeltas;
  conceptTag?: ConceptTag;
}

export interface ChannelBriefing {
  headline?: string;
  subhead?: string;
  subject?: string;
  body: string;
}

export interface BriefingBundle {
  press: ChannelBriefing;
  treasury: ChannelBriefing;
  guild: ChannelBriefing;
}

export interface GameEvent {
  id: string;
  kind: EventKind;
  phase?: GamePhase;
  crisisType?: CrisisType;
  title: string;
  description: string;
  choices: PolicyChoice[];
  briefings?: BriefingBundle;
}

export interface RegimeBriefingDoc {
  id: string;
  channel: BriefingChannel;
  regime: RegimeKey;
  channelRegime: string;
  headline?: string;
  subhead?: string;
  subject?: string;
  body: string;
}

export interface ConceptExplanation {
  id: ConceptTag;
  title: string;
  principle: string;
  summary: string;
}

export interface EmergencyActions {
  suspendGold?: boolean;
  takeForeignLoan?: boolean;
  enactPriceControls?: boolean;
}

export interface TurnDecisionInput {
  choiceId: string;
  choiceTitle: string;
  choiceDeltas: PolicyDeltas;
  choiceConceptTag?: ConceptTag;
  taxRate: number;
  moneyPrinted: number;
  debtRepaid?: number;
  emergencyActions: EmergencyActions;
}

export interface GameRun {
  id: string;
  scenarioId: ScenarioId;
  phase: GamePhase;
  turn: number;
  maxTurns: number;
  status: GameStatus;
  endReason: GameStatus | null;
  finalScore: number | null;
  finalGrade: SocietyGrade | null;
  vars: EconomicVars;
  flags: GameFlags;
  cantillonQueue: CantillonEntry[];
  shocks: ShockTracker;
  usedRoutineIds: string[];
  usedBriefingIds: string[];
  history: TurnHistoryEntry[];
  currentEvent: GameEvent | null;
  currentBriefings: BriefingBundle | null;
  createdAt: number;
  updatedAt: number;
}
