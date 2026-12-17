import { isWordSetterOutForRound } from "./roundParticipants.ts";
import { validateSingleTypedWord } from "./validation.ts";
import type { PublicRoomState, SubmissionType, TurnEntry } from "../types/game";

export type TurnActionPayload =
  | {
      action: "spoken";
      expectedRound?: number;
      expectedCycle?: number;
      expectedTurnIndex?: number;
    }
  | {
      action: "typed";
      word: string;
      expectedRound?: number;
      expectedCycle?: number;
      expectedTurnIndex?: number;
    }
  | {
      action: "timeout";
      expectedRound?: number;
      expectedCycle?: number;
      expectedTurnIndex?: number;
    };

export type TurnEvaluation =
  | { ok: true; nextRoom: PublicRoomState }
  | { ok: false; status: number; error: string };

/**
 * Advances one speaking turn within the current round.
 * Per confirmed owner decision (A1), each round gives every active player
 * 1 speaking turn and then transitions directly to VOTING. Subsequent rounds
 * select a fresh word pair and new imposters after 7s ROUND_RESULTS.
 */
export function advanceSpeakingState(
  room: PublicRoomState,
  submissionType: SubmissionType,
  submittedWord: string | null,
  now: number
): PublicRoomState {
  const existingTurns = Array.isArray(room.turns) ? room.turns : [];
  const activeId = room.currentPlayerId ?? "";
  const activePlayer = room.players?.[activeId];

  const activeCycle = Math.max(1, room.currentSpeakingCycle || 1);
  const completedTurn: TurnEntry = {
    turnId: `g${room.currentGameNumber}_r${room.currentRound}_c${activeCycle}_i${room.currentTurnIndex}`,
    speakingCycle: activeCycle,
    turnIndex: room.currentTurnIndex,
    playerId: activeId,
    displayName: activePlayer?.displayName ?? "Player",
    submissionType,
    submittedWord,
    completedAt: now,
  };

  const nextTurns = [...existingTurns, completedTurn];
  const order = Array.isArray(room.speakingOrder) ? room.speakingOrder : [];
  const nextIndex = room.currentTurnIndex + 1;

  if (nextIndex < order.length) {
    return {
      ...room,
      turns: nextTurns,
      currentTurnIndex: nextIndex,
      currentPlayerId: order[nextIndex] ?? null,
      turnDeadline:
        room.settings.gameMode === "online"
          ? now + room.settings.onlineTurnDurationSeconds * 1000
          : null,
    };
  }

  const totalCycles = Math.max(1, room.settings.speakingCycles ?? 1);
  if (activeCycle < totalCycles) {
    return {
      ...room,
      phase: "SPEAKING",
      turns: nextTurns,
      currentSpeakingCycle: activeCycle + 1,
      currentTurnIndex: 0,
      currentPlayerId: order[0] ?? null,
      turnDeadline:
        room.settings.gameMode === "online"
          ? now + room.settings.onlineTurnDurationSeconds * 1000
          : null,
    };
  }

  return {
    ...room,
    phase: "VOTING",
    turns: nextTurns,
    currentTurnIndex: 0,
    currentPlayerId: null,
    turnDeadline: null,
    votingDeadline: now + room.settings.votingDurationSeconds * 1000,
    votedPlayerIds: {},
  };
}

export function evaluateTurnAction(
  room: PublicRoomState,
  actorUid: string,
  payload: TurnActionPayload,
  now: number
): TurnEvaluation {
  if (room.phase !== "SPEAKING") {
    return {
      ok: false,
      status: 409,
      error: "Speaking phase has ended or has not started.",
    };
  }

  const actor = room.players?.[actorUid];
  if (!actor || actor.isKicked || !actor.isActiveInGame) {
    return {
      ok: false,
      status: 403,
      error: "Only active participating players can interact with turns.",
    };
  }
  if (isWordSetterOutForRound(room) && room.wordSetterId === actorUid) {
    return {
      ok: false,
      status: 403,
      error: "The word setter is sitting out this round.",
    };
  }

  const order = Array.isArray(room.speakingOrder) ? room.speakingOrder : [];
  if (order.length === 0 || !room.currentPlayerId) {
    return {
      ok: false,
      status: 409,
      error: "No active speaker configured.",
    };
  }

  if (
    typeof payload.expectedRound === "number" &&
    payload.expectedRound !== room.currentRound
  ) {
    return {
      ok: false,
      status: 409,
      error: "Stale turn request (round already advanced).",
    };
  }

  if (
    typeof payload.expectedCycle === "number" &&
    payload.expectedCycle !== (room.currentSpeakingCycle || 1)
  ) {
    return {
      ok: false,
      status: 409,
      error: "Stale turn request (word cycle already advanced).",
    };
  }

  if (
    typeof payload.expectedTurnIndex === "number" &&
    payload.expectedTurnIndex !== room.currentTurnIndex
  ) {
    return {
      ok: false,
      status: 409,
      error: "Stale turn request (turn already completed).",
    };
  }

  if (room.settings.gameMode === "local") {
    if (payload.action !== "spoken") {
      return {
        ok: false,
        status: 409,
        error: "Typed clues and timeouts are disabled in Local Mode.",
      };
    }
    if (room.currentPlayerId !== actorUid) {
      return {
        ok: false,
        status: 403,
        error: "Only the active player can advance their turn.",
      };
    }
    return {
      ok: true,
      nextRoom: advanceSpeakingState(room, "spoken", null, now),
    };
  }

  if (payload.action === "timeout") {
    if (room.turnDeadline === null || now < room.turnDeadline) {
      return {
        ok: false,
        status: 409,
        error: "Turn timer has not expired yet on the server.",
      };
    }
    return {
      ok: true,
      nextRoom: advanceSpeakingState(room, "timeout", null, now),
    };
  }

  if (room.currentPlayerId !== actorUid) {
    return {
      ok: false,
      status: 403,
      error: "Only the active player can complete their turn.",
    };
  }

  if (room.turnDeadline !== null && now > room.turnDeadline) {
    return {
      ok: false,
      status: 409,
      error: "Turn deadline expired before your submission reached the server.",
    };
  }

  if (payload.action === "spoken") {
    return {
      ok: true,
      nextRoom: advanceSpeakingState(room, "spoken", null, now),
    };
  }

  const wordRes = validateSingleTypedWord(payload.word);
  if (!wordRes.ok) {
    return { ok: false, status: 400, error: wordRes.error };
  }

  return {
    ok: true,
    nextRoom: advanceSpeakingState(room, "typed", wordRes.value, now),
  };
}

export function evaluateLocalTurnAction(
  room: PublicRoomState,
  actorUid: string,
  payload: Extract<TurnActionPayload, { action: "spoken" }>,
  now: number
): TurnEvaluation {
  if (room.settings.gameMode !== "local") {
    return {
      ok: false,
      status: 409,
      error: "evaluateLocalTurnAction applies only to Local Mode rooms.",
    };
  }
  return evaluateTurnAction(room, actorUid, payload, now);
}
