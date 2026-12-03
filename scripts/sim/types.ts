import type {
  MandateReadinessIndicators,
  QuarterlyBudgetProjection,
  TurnFundability,
} from "../../src/engine.ts";
import type {
  CrisisType,
  EventKind,
  GameEvent,
  GamePhase,
  GameRun,
  GameStatus,
  RegimeKey,
  SocietyGrade,
} from "../../src/types.ts";

export interface UIChoiceObservation {
  id: string;
  label: string;
  treasuryDelta: number;
  approvalDelta: number;
  summaryTags: string;
  suspendGold: boolean;
  pressCensoredTurns: number;
}

export interface UIObservation {
  turn: number;
  maxTurns: number;
  phase: GamePhase;
  treasuryCash: number;
  foreignDebt: number;
  moneySupply: number;
  nominalGdp: number;
  goldStandardActive: boolean;
  priceControlsActive: boolean;
  pressCensored: boolean;
  approval: number;
  lastTaxRate: number;
  lastVisibleInflation: number;
  regime: RegimeKey;
  mandateReadiness: MandateReadinessIndicators;
  event: {
    id: string;
    kind: EventKind;
    crisisType?: CrisisType;
    title: string;
    choices: UIChoiceObservation[];
  };
  fundability: Pick<TurnFundability, "isFundable" | "bestPossibleTreasury" | "bestChoiceId">;
  projectBudget: (input: {
    choiceId: string;
    taxRate: number;
    moneyPrinted: number;
    suspendGold?: boolean;
    takeForeignLoan?: boolean;
    debtRepaid?: number;
  }) => QuarterlyBudgetProjection;
}

export interface AgentAction {
  choiceId: string;
  taxRate: number;
  moneyPrinted: number;
  suspendGold?: boolean;
  takeForeignLoan?: boolean;
  debtRepaid?: number;
  enactPriceControls?: boolean;
}

export interface EventCatalogIndex {
  all: readonly GameEvent[];
  byId: ReadonlyMap<string, GameEvent>;
  routine: readonly GameEvent[];
  shock: readonly GameEvent[];
  crisisByType: ReadonlyMap<CrisisType, readonly GameEvent[]>;
}

export interface AgentContext {
  obs: UIObservation;
  seed: number;
  catalog?: EventCatalogIndex;
  run?: GameRun;
}

export interface AgentPolicy {
  id: string;
  label: string;
  tier: 1 | 2 | 3;
  decide(ctx: AgentContext): AgentAction;
}

export interface TurnChoicePick {
  eventId: string;
  choiceId: string;
}

export interface SimulationRunResult {
  seed: number;
  policyId: string;
  status: GameStatus;
  endReason: GameStatus | null;
  finalTurn: number;
  enteredOvertime: boolean;
  finalScore: number | null;
  finalGrade: SocietyGrade | null;
  turn16Approval: number | null;
  turn16ForeignDebt: number | null;
  turn16GoldStandardActive: boolean | null;
  turn16MoneySupply: number | null;
  turn16RealCapital: number | null;
  treasuryByTurn: Record<number, number>;
  choicePicks: TurnChoicePick[];
  passedSoundMoneyCriteria: boolean;
  loanTurnsCount: number;
  printedEver: boolean;
  suspendedGoldEver: boolean;
}
