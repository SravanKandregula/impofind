import { randomInt } from "node:crypto";

import { GAME_LIMITS } from "./config.ts";
import {
  getAllowedImposterCountsForPlayers,
  getRoundPlayingPlayers,
  isWordSetterOutForRound,
} from "./roundParticipants.ts";
import type { PrivateAssignment, PublicRoomState } from "../types/game";
import type { StoredRoundWordPair } from "./wordSelection.ts";

export interface ServerAssignmentRecord {
  roundNumber: number;
  roundKey: string;
  imposterIds: string[];
  imposterWord: string;
  mainWord: string;
  rolesByPlayerId: Record<string, "crew" | "imposter">;
  assignedAt: number;
}

export interface AssignmentBundle {
  nextRoom: PublicRoomState;
  privateAssignmentsByPlayer: Record<string, PrivateAssignment>;
  serverAssignmentRecord: ServerAssignmentRecord;
}

export type AssignmentEvaluation =
  | ({ ok: true } & AssignmentBundle)
  | { ok: false; status: number; error: string };

export function shuffleItems<T>(
  items: readonly T[],
  rng: (maxExclusive: number) => number = (n) => randomInt(0, n)
): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = rng(i + 1);
    const tmp = copy[i];
    copy[i] = copy[j]!;
    copy[j] = tmp!;
  }
  return copy;
}

export function buildRoundSpeakingOrder(
  activePlayerIds: readonly string[],
  roundNumber: number,
  previousSpeakingOrder: readonly string[],
  rng: (maxExclusive: number) => number = (n) => randomInt(0, n)
): string[] {
  if (roundNumber <= 1 || previousSpeakingOrder.length === 0) {
    return shuffleItems(activePlayerIds, rng);
  }

  const activeSet = new Set(activePlayerIds);
  const filteredPrev = previousSpeakingOrder.filter((id) => activeSet.has(id));
  const missing = activePlayerIds.filter((id) => !filteredPrev.includes(id));
  const merged = [...filteredPrev, ...missing];

  if (merged.length <= 1) {
    return merged;
  }

  // Rotate starting player by 1 position each subsequent round.
  return [...merged.slice(1), merged[0]!];
}

export function getRoundKey(gameNumber: number, roundNumber: number): string {
  return `${gameNumber}_${roundNumber}`;
}

export function evaluateWordAssignment(
  room: PublicRoomState,
  actorUid: string,
  wordPair: StoredRoundWordPair | null,
  now: number,
  rng: (maxExclusive: number) => number = (n) => randomInt(0, n)
): AssignmentEvaluation {
  if (room.phase !== "WORD_ASSIGNMENT") {
    return {
      ok: false,
      status: 409,
      error: "Room is not waiting for word assignment.",
    };
  }

  if (room.roundStartDeadline != null) {
    const actor = room.players?.[actorUid];
    if (!actor || actor.isKicked) {
      return {
        ok: false,
        status: 403,
        error: "Only room members can start the round.",
      };
    }
    if (now < room.roundStartDeadline) {
      return {
        ok: false,
        status: 409,
        error: "Round starting countdown is still active.",
      };
    }
  } else if (room.hostPlayerId !== actorUid) {
    return {
      ok: false,
      status: 403,
      error: "Only the host can distribute assignments and start speaking.",
    };
  }

  if (!wordPair || wordPair.roundNumber !== room.currentRound) {
    return {
      ok: false,
      status: 409,
      error: "Round word pair is not ready yet.",
    };
  }

  const activePlayers = getRoundPlayingPlayers(room);
  const setterOut = isWordSetterOutForRound(room);
  const minPlayingRequired = setterOut
    ? Math.max(3, GAME_LIMITS.MIN_ACTIVE_PLAYERS - 1)
    : GAME_LIMITS.MIN_ACTIVE_PLAYERS;
  if (activePlayers.length < minPlayingRequired) {
    return {
      ok: false,
      status: 409,
      error: `At least ${minPlayingRequired} playing players are required.`,
    };
  }

  let resolvedImposterCount: 1 | 2 | 3;
  if (room.settings.imposterCount === "random") {
    if (
      room.currentRoundImposterCount === 1 ||
      room.currentRoundImposterCount === 2 ||
      room.currentRoundImposterCount === 3
    ) {
      resolvedImposterCount = room.currentRoundImposterCount;
    } else {
      const totalActive = setterOut
        ? activePlayers.length + 1
        : activePlayers.length;
      const allowed = getAllowedImposterCountsForPlayers(totalActive, setterOut);
      resolvedImposterCount = allowed[rng(allowed.length)] ?? 1;
    }
  } else {
    resolvedImposterCount = room.settings.imposterCount;
  }

  if (resolvedImposterCount >= activePlayers.length) {
    return {
      ok: false,
      status: 409,
      error: "Imposter count must be less than playing player count.",
    };
  }

  const activeIds = activePlayers.map((p) => p.playerId);
  const activeIdSet = new Set(activeIds);
  let imposterIds: string[];
  if (
    setterOut &&
    Array.isArray(wordPair.chosenImposterIds) &&
    wordPair.chosenImposterIds.length === resolvedImposterCount &&
    wordPair.chosenImposterIds.every((id) => activeIdSet.has(id))
  ) {
    imposterIds = [...wordPair.chosenImposterIds];
  } else {
    const shuffledForImposters = shuffleItems(activeIds, rng);
    imposterIds = shuffledForImposters.slice(0, resolvedImposterCount);
  }
  const imposterSet = new Set(imposterIds);

  const privateAssignmentsByPlayer: Record<string, PrivateAssignment> = {};
  const rolesByPlayerId: Record<string, "crew" | "imposter"> = {};

  for (const uid of activeIds) {
    const isImp = imposterSet.has(uid);
    const word = isImp ? wordPair.relatedWord : wordPair.mainWord;
    rolesByPlayerId[uid] = isImp ? "imposter" : "crew";
    privateAssignmentsByPlayer[uid] = {
      roundNumber: room.currentRound,
      secretWord: word,
      wordLength: word.length,
      assignedAt: now,
    };
  }

  const speakingOrder = buildRoundSpeakingOrder(
    activeIds,
    room.currentRound,
    room.speakingOrder ?? [],
    rng
  );
  const firstSpeaker = speakingOrder[0] ?? null;
  const turnDeadline =
    room.settings.gameMode === "online"
      ? now + room.settings.onlineTurnDurationSeconds * 1000
      : null;

  const roundKey = getRoundKey(room.currentGameNumber, room.currentRound);

  return {
    ok: true,
    privateAssignmentsByPlayer,
    serverAssignmentRecord: {
      roundNumber: room.currentRound,
      roundKey,
      imposterIds,
      mainWord: wordPair.mainWord,
      imposterWord: wordPair.relatedWord,
      rolesByPlayerId,
      assignedAt: now,
    },
    nextRoom: {
      ...room,
      phase: "SPEAKING",
      currentRoundImposterCount: resolvedImposterCount,
      currentSpeakingCycle: 1,
      speakingOrder,
      currentTurnIndex: 0,
      currentPlayerId: firstSpeaker,
      turnDeadline,
      roundStartDeadline: null,
      votingDeadline: null,
      resultsDeadline: null,
      turns: [],
      votedPlayerIds: {},
      latestResult: null,
    },
  };
}
