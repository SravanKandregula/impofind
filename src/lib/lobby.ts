import { GAME_LIMITS } from "./config.ts";
import { sanitizeDisplayName } from "./validation.ts";
import type { PlayerPublicState, PublicRoomState } from "../types/game";

export type JoinEvaluation =
  | {
      ok: true;
      nextRoom: PublicRoomState;
      reconnected: boolean;
      displayName: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export function getActiveNonKickedPlayers(
  room: PublicRoomState
): PlayerPublicState[] {
  return Object.values(room.players ?? {}).filter((p) => !p.isKicked);
}

export function evaluateJoinAttempt(
  room: PublicRoomState,
  uid: string,
  rawDisplayName: string,
  now: number,
  isKickedInServerLog = false
): JoinEvaluation {
  if (room.phase === "CLOSED") {
    return {
      ok: false,
      status: 404,
      error: "This room has been closed by the host.",
    };
  }

  const playersMap = room.players ?? {};
  const existing = playersMap[uid];

  if (isKickedInServerLog || existing?.isKicked) {
    return {
      ok: false,
      status: 403,
      error: "You were removed from this room by the host.",
    };
  }

  // Existing non-kicked member reconnecting with same authenticated identity.
  if (existing) {
    const updatedPlayer: PlayerPublicState = {
      ...existing,
      connectionStatus: "connected",
      disconnectedAt: null,
    };
    return {
      ok: true,
      reconnected: true,
      displayName: existing.displayName,
      nextRoom: {
        ...room,
        players: {
          ...playersMap,
          [uid]: updatedPlayer,
        },
      },
    };
  }

  // New player admission policy: only joinable during LOBBY.
  if (room.phase !== "LOBBY") {
    return {
      ok: false,
      status: 409,
      error:
        "A game is currently in progress. Wait for the host to finish and reset to lobby.",
    };
  }

  const activePlayers = getActiveNonKickedPlayers(room);
  if (activePlayers.length >= GAME_LIMITS.MAX_ACTIVE_PLAYERS) {
    return {
      ok: false,
      status: 409,
      error: `Room is full (maximum ${GAME_LIMITS.MAX_ACTIVE_PLAYERS} players).`,
    };
  }

  const existingNames = activePlayers.map((p) => p.displayName);
  const nameRes = sanitizeDisplayName(rawDisplayName, existingNames);
  if (!nameRes.ok) {
    const isDuplicate = nameRes.error.includes("already taken");
    return {
      ok: false,
      status: isDuplicate ? 409 : 400,
      error: nameRes.error,
    };
  }

  const joinedPlayer: PlayerPublicState = {
    playerId: uid,
    displayName: nameRes.value,
    isHost: false,
    isActiveInGame: !room.rosterConfirmed,
    isKicked: false,
    connectionStatus: "connected",
    totalScore: 0,
    joinedAt: now,
    disconnectedAt: null,
  };

  return {
    ok: true,
    reconnected: false,
    displayName: nameRes.value,
    nextRoom: {
      ...room,
      players: {
        ...playersMap,
        [uid]: joinedPlayer,
      },
    },
  };
}
