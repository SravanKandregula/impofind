export type GameMode = "local" | "online";

export type WordSelectionMode = "automatic" | "manual";

export type ManualImposterMode = "random" | "setter_chooses";

export type ManualSetterMode = "volunteer" | "random" | "host_selects";

export type ImposterCount = 1 | 2 | 3 | "random";
export type ResolvedImposterCount = 1 | 2 | 3;

export type RoomPhase =
  | "LOBBY"
  | "ROSTER_CONFIRMATION"
  | "WORD_SELECTION"
  | "WORD_ASSIGNMENT"
  | "SPEAKING"
  | "VOTING"
  | "ROUND_RESULTS"
  | "NEXT_ROUND_SETUP"
  | "FINAL_LEADERBOARD"
  | "CLOSED";

export type ConnectionStatus = "connected" | "disconnected" | "kicked";

export type RoundOutcome = "IMPOSTERS_FOUND" | "IMPOSTERS_ESCAPED" | "PARTIAL" | "DRAW";

export type SubmissionType = "spoken" | "typed" | "timeout";

export interface RoomSettings {
  gameMode: GameMode;
  imposterCount: ImposterCount;
  speakingRounds: number;
  speakingCycles?: number;
  wordSelectionMode: WordSelectionMode;
  manualImposterMode?: ManualImposterMode;
  manualSetterMode?: ManualSetterMode;
  votingDurationSeconds: number;
  onlineTurnDurationSeconds: number;
}

export interface PlayerPublicState {
  playerId: string;
  displayName: string;
  isHost: boolean;
  isActiveInGame: boolean;
  isKicked: boolean;
  connectionStatus: ConnectionStatus;
  totalScore: number;
  joinedAt: number;
  disconnectedAt: number | null;
}

export interface TurnEntry {
  turnId: string;
  speakingCycle: number;
  turnIndex: number;
  playerId: string;
  displayName: string;
  submissionType: SubmissionType;
  submittedWord: string | null;
  completedAt: number;
}

export interface ReactionEntry {
  id: string;
  playerId: string;
  displayName: string;
  emoji: string;
  createdAt: number;
}

export interface PrivateAssignment {
  roundNumber: number;
  secretWord: string;
  wordLength: number;
  assignedAt: number;
}

export interface PrivateVote {
  roundNumber: number;
  voterId: string;
  selectedPlayerIds: string[];
  submittedAt: number;
}

export interface PublicBallotSummary {
  voterId: string;
  voterName: string;
  selectedPlayerIds: string[];
  correctSuspectIds: string[];
}

export interface RoundResult {
  roundNumber: number;
  outcome: RoundOutcome;
  drawReason: string | null;
  revealedImposterIds: string[];
  revealedImposterNames: string[];
  mainWord: string;
  imposterWord: string;
  votesReceivedByPlayer: Record<string, number>;
  ballots: PublicBallotSummary[];
  pointsAwardedByPlayer: Record<string, number>;
  scoreboardSnapshot: Record<string, number>;
  resultsDeadline: number;
}

export interface WordPair {
  id: string;
  mainWord: string;
  relatedWord: string;
  category: string;
  difficulty: "easy" | "medium" | "hard";
  language: string;
  enabled: boolean;
}

export interface PublicRoomState {
  roomId: string;
  roomCode: string;
  phase: RoomPhase;
  hostPlayerId: string;
  settings: RoomSettings;
  settingsLocked: boolean;
  rosterConfirmed: boolean;
  currentGameNumber: number;
  currentRound: number;
  currentRoundImposterCount?: ResolvedImposterCount | null;
  currentSpeakingCycle: number;
  speakingOrder: string[];
  currentTurnIndex: number;
  currentPlayerId: string | null;
  turnDeadline: number | null;
  roundStartDeadline?: number | null;
  votingDeadline: number | null;
  resultsDeadline: number | null;
  wordSetterId: string | null;
  wordSetterName: string | null;
  players: Record<string, PlayerPublicState>;
  turns: TurnEntry[];
  recentReactions?: ReactionEntry[];
  votedPlayerIds: Record<string, boolean>;
  latestResult: RoundResult | null;
  roundHistory: RoundResult[];
  createdAt: number;
  closedAt: number | null;
}
