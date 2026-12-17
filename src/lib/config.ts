import type {
  ImposterCount,
  ManualImposterMode,
  ManualSetterMode,
  RoomSettings,
} from "../types/game";

export const GAME_TITLE = "Impofind";
export const GAME_TAGLINE = "Real-Time Social Deduction Word Game";

export const GAME_LIMITS = {
  MIN_ACTIVE_PLAYERS: 4,
  MAX_ACTIVE_PLAYERS: 20,
  ALLOWED_IMPOSTER_COUNTS: [1, 2, 3, "random"] as readonly ImposterCount[],
  MIN_SPEAKING_ROUNDS: 1,
  MAX_SPEAKING_ROUNDS: 10,
  MIN_SPEAKING_CYCLES: 1,
  MAX_SPEAKING_CYCLES: 5,
  ONLINE_SPEAKING_DURATION_SECONDS: 45,
  DEFAULT_VOTING_DURATION_SECONDS: 20,
  MIN_VOTING_DURATION_SECONDS: 10,
  MAX_VOTING_DURATION_SECONDS: 120,
  REVEAL_WORD_DURATION_SECONDS: 7,
  ROUND_START_COUNTDOWN_SECONDS: 3,
  RESULTS_DISPLAY_DURATION_SECONDS: 10,
  DISCONNECT_GRACE_PERIOD_MS: 8_000,
  HEARTBEAT_INTERVAL_MS: 4_000,
  MAX_DISPLAY_NAME_LENGTH: 24,
  MIN_DISPLAY_NAME_LENGTH: 1,
  MAX_CUSTOM_WORD_LENGTH: 40,
  ROOM_CODE_LENGTH: 6,
} as const;

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  gameMode: "local",
  imposterCount: 1,
  speakingRounds: 2,
  speakingCycles: 1,
  wordSelectionMode: "automatic",
  manualImposterMode: "random",
  manualSetterMode: "volunteer",
  votingDurationSeconds: GAME_LIMITS.DEFAULT_VOTING_DURATION_SECONDS,
  onlineTurnDurationSeconds: GAME_LIMITS.ONLINE_SPEAKING_DURATION_SECONDS,
};

export const ALLOWED_MANUAL_IMPOSTER_MODES: readonly ManualImposterMode[] = [
  "random",
  "setter_chooses",
];

export const ALLOWED_MANUAL_SETTER_MODES: readonly ManualSetterMode[] = [
  "volunteer",
  "random",
  "host_selects",
];
