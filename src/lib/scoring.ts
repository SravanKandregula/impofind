import { GAME_LIMITS } from "./config.ts";
import type { ServerAssignmentRecord } from "./assignments.ts";
import {
  getEffectiveRoundImposterCount,
  getRoundPlayingPlayers,
} from "./roundParticipants.ts";
import {
  pickRandomRoundImposterCount,
  pickRandomWordSetter,
} from "./wordSelection.ts";
import type {
  PlayerPublicState,
  PrivateVote,
  PublicBallotSummary,
  PublicRoomState,
  RoundOutcome,
  RoundResult,
} from "../types/game";

/**
 * Selects up to `maxSuspects` players with the highest positive vote counts.
 * If a tie at the cutoff boundary would expand accused count beyond `maxSuspects`,
 * that tied tier is left un-accused to avoid arbitrarily picking among tied suspects.
 */
export function selectPluralityAccusedIds(
  votesByPlayer: Record<string, number>,
  maxSuspects: number
): string[] {
  const entries = Object.entries(votesByPlayer)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);

  if (entries.length === 0 || maxSuspects <= 0) {
    return [];
  }

  const accused: string[] = [];
  let idx = 0;

  while (idx < entries.length && accused.length < maxSuspects) {
    const tierVotes = entries[idx]![1];
    const tierIds: string[] = [];
    while (idx < entries.length && entries[idx]![1] === tierVotes) {
      tierIds.push(entries[idx]![0]);
      idx += 1;
    }
    if (accused.length + tierIds.length <= maxSuspects) {
      accused.push(...tierIds);
    } else {
      break;
    }
  }

  return accused;
}

export function getActiveGamePlayers(
  room: PublicRoomState
): PlayerPublicState[] {
  return getRoundPlayingPlayers(room);
}

export function allEligibleVotesSubmitted(room: PublicRoomState): boolean {
  const eligible = getActiveGamePlayers(room);
  if (eligible.length === 0) return false;
  const votedMap = room.votedPlayerIds ?? {};
  return eligible.every((p) => votedMap[p.playerId] === true);
}

export function calculateVotingRoundResult(
  room: PublicRoomState,
  assignments: ServerAssignmentRecord,
  privateVotesMap: Record<string, PrivateVote>,
  now: number
): RoundResult {
  const activePlayers = getActiveGamePlayers(room).sort(
    (a, b) => a.joinedAt - b.joinedAt
  );
  const activeSet = new Set(activePlayers.map((p) => p.playerId));
  const imposterSet = new Set(assignments.imposterIds);
  const requiredPicks =
    assignments.imposterIds.length > 0
      ? assignments.imposterIds.length
      : getEffectiveRoundImposterCount(room);

  const votesReceivedByPlayer: Record<string, number> = {};
  for (const p of activePlayers) {
    votesReceivedByPlayer[p.playerId] = 0;
  }

  const ballots: PublicBallotSummary[] = [];

  for (const player of activePlayers) {
    const vote = privateVotesMap[player.playerId];
    if (
      !vote ||
      !Array.isArray(vote.selectedPlayerIds) ||
      vote.selectedPlayerIds.length !== requiredPicks
    ) {
      continue;
    }

    const validDistinct: string[] = [];
    const seen = new Set<string>();
    for (const suspectId of vote.selectedPlayerIds) {
      if (
        suspectId !== player.playerId &&
        activeSet.has(suspectId) &&
        !seen.has(suspectId)
      ) {
        seen.add(suspectId);
        validDistinct.push(suspectId);
      }
    }

    if (validDistinct.length !== requiredPicks) {
      continue;
    }

    for (const suspectId of validDistinct) {
      votesReceivedByPlayer[suspectId] =
        (votesReceivedByPlayer[suspectId] ?? 0) + 1;
    }

    ballots.push({
      voterId: player.playerId,
      voterName: player.displayName,
      selectedPlayerIds: validDistinct,
      correctSuspectIds: validDistinct.filter((id) => imposterSet.has(id)),
    });
  }

  const accusedIds = selectPluralityAccusedIds(
    votesReceivedByPlayer,
    requiredPicks
  );
  const accusedSet = new Set(accusedIds);
  const caughtImposterIds = assignments.imposterIds.filter((id) =>
    accusedSet.has(id)
  );
  const totalImposters = assignments.imposterIds.length;

  let outcome: RoundOutcome;
  if (caughtImposterIds.length === totalImposters) {
    outcome = "IMPOSTERS_FOUND";
  } else if (caughtImposterIds.length === 0) {
    outcome = "IMPOSTERS_ESCAPED";
  } else {
    outcome = "PARTIAL";
  }

  // Confirmed scoring decision (A3 + A4):
  // - Max +1 point per player per round.
  // - Non-imposters get +1 if all/majority of imposters are caught.
  // - Each uncaught imposter gets +1; caught imposters get 0.
  const crewWinsRound = caughtImposterIds.length > totalImposters / 2;
  const pointsAwardedByPlayer: Record<string, number> = {};
  const scoreboardSnapshot: Record<string, number> = {};

  for (const p of activePlayers) {
    const isImp = imposterSet.has(p.playerId);
    let earned = 0;
    if (isImp) {
      earned = accusedSet.has(p.playerId) ? 0 : 1;
    } else {
      earned = crewWinsRound ? 1 : 0;
    }
    pointsAwardedByPlayer[p.playerId] = earned;
    scoreboardSnapshot[p.playerId] = p.totalScore + earned;
  }

  return {
    roundNumber: room.currentRound,
    outcome,
    drawReason: null,
    revealedImposterIds: [...assignments.imposterIds],
    revealedImposterNames: assignments.imposterIds.map(
      (id) => room.players?.[id]?.displayName ?? id
    ),
    mainWord: assignments.mainWord,
    imposterWord: assignments.imposterWord,
    votesReceivedByPlayer,
    ballots,
    pointsAwardedByPlayer,
    scoreboardSnapshot,
    resultsDeadline:
      now + GAME_LIMITS.RESULTS_DISPLAY_DURATION_SECONDS * 1000,
  };
}

export function calculateDrawRoundResult(
  room: PublicRoomState,
  assignments: ServerAssignmentRecord | null,
  drawReason: string,
  now: number
): RoundResult {
  const activePlayers = getActiveGamePlayers(room).sort(
    (a, b) => a.joinedAt - b.joinedAt
  );
  const pointsAwardedByPlayer: Record<string, number> = {};
  const scoreboardSnapshot: Record<string, number> = {};
  const votesReceivedByPlayer: Record<string, number> = {};

  for (const p of activePlayers) {
    pointsAwardedByPlayer[p.playerId] = 1;
    scoreboardSnapshot[p.playerId] = p.totalScore + 1;
    votesReceivedByPlayer[p.playerId] = 0;
  }

  const imposterIds = assignments?.imposterIds ?? [];
  return {
    roundNumber: room.currentRound,
    outcome: "DRAW",
    drawReason,
    revealedImposterIds: [...imposterIds],
    revealedImposterNames: imposterIds.map(
      (id) => room.players?.[id]?.displayName ?? id
    ),
    mainWord: assignments?.mainWord ?? "—",
    imposterWord: assignments?.imposterWord ?? "—",
    votesReceivedByPlayer,
    ballots: [],
    pointsAwardedByPlayer,
    scoreboardSnapshot,
    resultsDeadline:
      now + GAME_LIMITS.RESULTS_DISPLAY_DURATION_SECONDS * 1000,
  };
}

export function applyRoundResultToRoom(
  room: PublicRoomState,
  result: RoundResult
): PublicRoomState {
  const updatedPlayers: Record<string, PlayerPublicState> = {
    ...(room.players ?? {}),
  };

  for (const [uid, earned] of Object.entries(result.pointsAwardedByPlayer)) {
    const existing = updatedPlayers[uid];
    if (existing) {
      updatedPlayers[uid] = {
        ...existing,
        totalScore: existing.totalScore + earned,
      };
    }
  }

  const existingHistory = Array.isArray(room.roundHistory)
    ? room.roundHistory
    : [];

  return {
    ...room,
    phase: "ROUND_RESULTS",
    players: updatedPlayers,
    currentPlayerId: null,
    turnDeadline: null,
    votingDeadline: null,
    resultsDeadline: result.resultsDeadline,
    latestResult: result,
    roundHistory: [...existingHistory, result],
  };
}

export function evaluateAdvanceFromResults(
  room: PublicRoomState,
  actorUid: string,
  now: number
):
  | { ok: true; nextRoom: PublicRoomState }
  | { ok: false; status: number; error: string } {
  if (room.phase !== "ROUND_RESULTS") {
    return {
      ok: false,
      status: 409,
      error: "Room is not currently displaying round results.",
    };
  }

  const actor = room.players?.[actorUid];
  if (!actor || actor.isKicked) {
    return {
      ok: false,
      status: 403,
      error: "Only room members can advance after results.",
    };
  }

  if (room.resultsDeadline != null && now < room.resultsDeadline) {
    return {
      ok: false,
      status: 409,
      error: "Results display window is still active.",
    };
  }

  if (room.currentRound < room.settings.speakingRounds) {
    const autoSetter =
      room.settings.wordSelectionMode === "manual" &&
      (room.settings.manualSetterMode ?? "volunteer") === "random"
        ? pickRandomWordSetter(room.players, room.wordSetterId)
        : null;
    return {
      ok: true,
      nextRoom: {
        ...room,
        phase: "WORD_SELECTION",
        currentRound: room.currentRound + 1,
        currentRoundImposterCount: pickRandomRoundImposterCount(room),
        currentSpeakingCycle: 0,
        currentTurnIndex: 0,
        currentPlayerId: null,
        turnDeadline: null,
        roundStartDeadline: null,
        votingDeadline: null,
        resultsDeadline: null,
        wordSetterId: autoSetter?.playerId ?? null,
        wordSetterName: autoSetter?.displayName ?? null,
        turns: [],
        recentReactions: [],
        votedPlayerIds: {},
        latestResult: null,
      },
    };
  }

  return {
    ok: true,
    nextRoom: {
      ...room,
      phase: "FINAL_LEADERBOARD",
      currentTurnIndex: 0,
      currentPlayerId: null,
      turnDeadline: null,
      votingDeadline: null,
      resultsDeadline: null,
    },
  };
}
