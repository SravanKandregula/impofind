import { GAME_LIMITS } from "./config.ts";
import type { ImposterCount, RoomSettings } from "../types/game";

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

const ROOM_CODE_ALPHABET_RE = /^[A-Z0-9]{6}$/;
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/g;
const WHITESPACE_RE = /\s/;
const ONE_WORD_RE = /^[\p{L}\p{N}][\p{L}\p{N}\p{M}'-]*$/u;

export function sanitizeDisplayName(
  raw: string,
  existingNames: readonly string[] = []
): ValidationResult<string> {
  const cleaned = raw.replace(CONTROL_CHARS_RE, "").trim().replace(/\s+/g, " ");
  if (cleaned.length < GAME_LIMITS.MIN_DISPLAY_NAME_LENGTH) {
    return { ok: false, error: "Display name cannot be empty." };
  }
  if (cleaned.length > GAME_LIMITS.MAX_DISPLAY_NAME_LENGTH) {
    return {
      ok: false,
      error: `Display name must be ${GAME_LIMITS.MAX_DISPLAY_NAME_LENGTH} characters or fewer.`,
    };
  }
  const lowered = cleaned.toLowerCase();
  const duplicate = existingNames.some((n) => n.trim().toLowerCase() === lowered);
  if (duplicate) {
    return {
      ok: false,
      error: `The name "${cleaned}" is already taken in this room. Choose another name.`,
    };
  }
  return { ok: true, value: cleaned };
}

export function normalizeRoomCode(raw: string): ValidationResult<string> {
  const cleaned = raw.trim().toUpperCase();
  if (!ROOM_CODE_ALPHABET_RE.test(cleaned)) {
    return {
      ok: false,
      error: `Room code must be ${GAME_LIMITS.ROOM_CODE_LENGTH} letters or numbers.`,
    };
  }
  return { ok: true, value: cleaned };
}

export function normalizeRawRoomSettings(
  raw: Record<string, unknown> | undefined
): RoomSettings {
  const s = raw ?? {};
  return {
    gameMode: s.gameMode === "online" ? "online" : "local",
    imposterCount:
      s.imposterCount === 1 ||
      s.imposterCount === 2 ||
      s.imposterCount === 3 ||
      s.imposterCount === "random"
        ? s.imposterCount
        : 1,
    speakingRounds: Number(s.speakingRounds),
    speakingCycles: s.speakingCycles !== undefined ? Number(s.speakingCycles) : 1,
    wordSelectionMode: s.wordSelectionMode === "manual" ? "manual" : "automatic",
    manualImposterMode:
      s.manualImposterMode === "setter_chooses" ? "setter_chooses" : "random",
    manualSetterMode:
      s.manualSetterMode === "random" || s.manualSetterMode === "host_selects"
        ? s.manualSetterMode
        : "volunteer",
    votingDurationSeconds: Number(s.votingDurationSeconds),
    onlineTurnDurationSeconds: GAME_LIMITS.ONLINE_SPEAKING_DURATION_SECONDS,
  };
}

export function validateGameSettings(
  settings: RoomSettings,
  activePlayerCount?: number
): ValidationResult<RoomSettings> {
  if (settings.gameMode !== "local" && settings.gameMode !== "online") {
    return { ok: false, error: "Game mode must be local or online." };
  }
  if (!GAME_LIMITS.ALLOWED_IMPOSTER_COUNTS.includes(settings.imposterCount)) {
    return { ok: false, error: "Imposter count must be 1, 2, 3, or random." };
  }
  if (
    !Number.isInteger(settings.speakingRounds) ||
    settings.speakingRounds < GAME_LIMITS.MIN_SPEAKING_ROUNDS ||
    settings.speakingRounds > GAME_LIMITS.MAX_SPEAKING_ROUNDS
  ) {
    return {
      ok: false,
      error: `Speaking rounds must be between ${GAME_LIMITS.MIN_SPEAKING_ROUNDS} and ${GAME_LIMITS.MAX_SPEAKING_ROUNDS}.`,
    };
  }

  const speakingCycles = settings.speakingCycles ?? 1;
  if (
    !Number.isInteger(speakingCycles) ||
    speakingCycles < GAME_LIMITS.MIN_SPEAKING_CYCLES ||
    speakingCycles > GAME_LIMITS.MAX_SPEAKING_CYCLES
  ) {
    return {
      ok: false,
      error: `Word cycles per round must be between ${GAME_LIMITS.MIN_SPEAKING_CYCLES} and ${GAME_LIMITS.MAX_SPEAKING_CYCLES}.`,
    };
  }
  if (
    settings.wordSelectionMode !== "automatic" &&
    settings.wordSelectionMode !== "manual"
  ) {
    return { ok: false, error: "Word selection must be automatic or manual." };
  }
  const manualImposterMode = settings.manualImposterMode ?? "random";
  if (
    manualImposterMode !== "random" &&
    manualImposterMode !== "setter_chooses"
  ) {
    return {
      ok: false,
      error: "Manual imposter assignment must be random or setter_chooses.",
    };
  }
  const manualSetterMode = settings.manualSetterMode ?? "volunteer";
  if (
    manualSetterMode !== "volunteer" &&
    manualSetterMode !== "random" &&
    manualSetterMode !== "host_selects"
  ) {
    return {
      ok: false,
      error: "Manual word setter mode must be volunteer, random, or host_selects.",
    };
  }
  if (
    !Number.isInteger(settings.votingDurationSeconds) ||
    settings.votingDurationSeconds < GAME_LIMITS.MIN_VOTING_DURATION_SECONDS ||
    settings.votingDurationSeconds > GAME_LIMITS.MAX_VOTING_DURATION_SECONDS
  ) {
    return {
      ok: false,
      error: `Voting duration must be between ${GAME_LIMITS.MIN_VOTING_DURATION_SECONDS} and ${GAME_LIMITS.MAX_VOTING_DURATION_SECONDS} seconds.`,
    };
  }
  if (settings.onlineTurnDurationSeconds !== GAME_LIMITS.ONLINE_SPEAKING_DURATION_SECONDS) {
    return {
      ok: false,
      error: `Online turn duration is fixed at ${GAME_LIMITS.ONLINE_SPEAKING_DURATION_SECONDS} seconds.`,
    };
  }

  if (typeof activePlayerCount === "number") {
    if (activePlayerCount < GAME_LIMITS.MIN_ACTIVE_PLAYERS) {
      return {
        ok: false,
        error: `At least ${GAME_LIMITS.MIN_ACTIVE_PLAYERS} active players are required to start.`,
      };
    }
    const setterSitsOut =
      settings.wordSelectionMode === "manual" &&
      manualImposterMode === "setter_chooses";
    const playingCount = setterSitsOut
      ? activePlayerCount - 1
      : activePlayerCount;
    if (settings.imposterCount !== "random") {
      if (setterSitsOut && settings.imposterCount > playingCount - 2) {
        return {
          ok: false,
          error: `With the word setter sitting out, at least ${settings.imposterCount + 3} active players are required for ${settings.imposterCount} imposter(s).`,
        };
      }
      if (settings.imposterCount >= playingCount) {
        return {
          ok: false,
          error: "Number of imposters must be less than the number of playing players.",
        };
      }
    }
  }

  return {
    ok: true,
    value: {
      ...settings,
      speakingCycles,
      manualImposterMode,
      manualSetterMode,
    },
  };
}

export function validateSingleTypedWord(raw: string): ValidationResult<string> {
  const trimmedRaw = raw.trim();
  if (!trimmedRaw) {
    return { ok: false, error: "Word cannot be empty." };
  }
  if (WHITESPACE_RE.test(trimmedRaw)) {
    return { ok: false, error: "Enter exactly one word without spaces." };
  }
  const cleaned = trimmedRaw.replace(CONTROL_CHARS_RE, "");
  if (!cleaned) {
    return { ok: false, error: "Word cannot be empty." };
  }
  if (cleaned.length > GAME_LIMITS.MAX_CUSTOM_WORD_LENGTH) {
    return {
      ok: false,
      error: `Word must be ${GAME_LIMITS.MAX_CUSTOM_WORD_LENGTH} characters or fewer.`,
    };
  }
  if (!ONE_WORD_RE.test(cleaned)) {
    return {
      ok: false,
      error: "Word must contain letters or numbers (one word only).",
    };
  }
  return { ok: true, value: cleaned };
}

export function validateManualWordPair(
  rawMainWord: string,
  rawRelatedWord: string
): ValidationResult<{ mainWord: string; relatedWord: string }> {
  const mainWord = rawMainWord.replace(CONTROL_CHARS_RE, "").trim().replace(/\s+/g, " ");
  const relatedWord = rawRelatedWord.replace(CONTROL_CHARS_RE, "").trim().replace(/\s+/g, " ");

  if (!mainWord || !relatedWord) {
    return { ok: false, error: "Both main word and related imposter word are required." };
  }
  if (
    mainWord.length > GAME_LIMITS.MAX_CUSTOM_WORD_LENGTH ||
    relatedWord.length > GAME_LIMITS.MAX_CUSTOM_WORD_LENGTH
  ) {
    return {
      ok: false,
      error: `Each word must be ${GAME_LIMITS.MAX_CUSTOM_WORD_LENGTH} characters or fewer.`,
    };
  }
  if (mainWord.toLowerCase() === relatedWord.toLowerCase()) {
    return {
      ok: false,
      error: "Main word and related imposter word must be different.",
    };
  }
  return { ok: true, value: { mainWord, relatedWord } };
}

export function validateBallot(
  voterId: string,
  selectedIds: readonly string[],
  imposterCount: number,
  eligibleSuspectIds: readonly string[]
): ValidationResult<string[]> {
  if (selectedIds.length !== imposterCount) {
    return {
      ok: false,
      error: `Select exactly ${imposterCount} suspect${imposterCount === 1 ? "" : "s"}.`,
    };
  }

  const eligibleSet = new Set(eligibleSuspectIds);
  const seen = new Set<string>();

  for (const suspectId of selectedIds) {
    if (suspectId === voterId) {
      return { ok: false, error: "You cannot vote for yourself." };
    }
    if (seen.has(suspectId)) {
      return { ok: false, error: "You cannot select the same suspect twice." };
    }
    if (!eligibleSet.has(suspectId)) {
      return { ok: false, error: "Selected player is not eligible in this round." };
    }
    seen.add(suspectId);
  }

  return { ok: true, value: [...selectedIds] };
}
