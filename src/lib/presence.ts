import { GAME_LIMITS } from "./config.ts";
import type { ServerAssignmentRecord } from "./assignments.ts";
import { applyRoundResultToRoom, calculateDrawRoundResult } from "./scoring.ts";
import type { PlayerPublicState, PublicRoomState } from "../types/game";

export interface RawPresenceEntry {
  connected?: boolean;
  lastSeenAt?: number;
}

export interface PresenceSyncEvaluation {
  changed: boolean;
  nextRoom: PublicRoomState;
  triggeredDraw: boolean;
  drawClaimRoundKey: string | null;
  transferredHostTo: string | null;
}

export function evaluatePresenceReconciliation(
  room: PublicRoomState,
  presenceMap: Record<string, RawPresenceEntry>,
  assignments: ServerAssignmentRecord | null,
  now: number,
  gracePeriodMs: number = GAME_LIMITS.DISCONNECT_GRACE_PERIOD_MS
): PresenceSyncEvaluation {
  if (room.phase === "CLOSED") {
    return {
      changed: false,
      nextRoom: room,
      triggeredDraw: false,
      drawClaimRoundKey: null,
      transferredHostTo: null,
    };
  }

  let changed = false;
  const updatedPlayers: Record<string, PlayerPublicState> = {
    ...(room.players ?? {}),
  };

  for (const [uid, player] of Object.entries(updatedPlayers)) {
    if (player.isKicked) continue;

    const pres = presenceMap[uid];
    if (!pres || typeof pres.connected !== "boolean") continue;

    if (pres.connected) {
      if (
        player.connectionStatus !== "connected" ||
        player.disconnectedAt !== null
      ) {
        updatedPlayers[uid] = {
          ...player,
          connectionStatus: "connected",
          disconnectedAt: null,
        };
        changed = true;
      }
      continue;
    }

    // Player RTDB presence is connected === false
    const seenAt =
      typeof pres.lastSeenAt === "number" ? pres.lastSeenAt : now;
    if (now - seenAt >= gracePeriodMs) {
      if (player.connectionStatus !== "disconnected") {
        updatedPlayers[uid] = {
          ...player,
          connectionStatus: "disconnected",
          disconnectedAt: seenAt,
        };
        changed = true;
      }
    }
  }

  let nextHostId = room.hostPlayerId;
  let transferredHostTo: string | null = null;
  const currentHost = updatedPlayers[nextHostId];

  if (!currentHost || currentHost.connectionStatus !== "connected") {
    const candidates = Object.values(updatedPlayers)
      .filter(
        (p) =>
          !p.isKicked &&
          p.connectionStatus === "connected" &&
          p.playerId !== nextHostId
      )
      .sort((a, b) => {
        if (a.isActiveInGame !== b.isActiveInGame) {
          return a.isActiveInGame ? -1 : 1;
        }
        return a.joinedAt - b.joinedAt;
      });

    const replacement = candidates[0];
    if (replacement) {
      if (currentHost) {
        updatedPlayers[nextHostId] = {
          ...currentHost,
          isHost: false,
        };
      }
      updatedPlayers[replacement.playerId] = {
        ...replacement,
        isHost: true,
      };
      nextHostId = replacement.playerId;
      transferredHostTo = replacement.playerId;
      changed = true;
    }
  }

  let nextRoom: PublicRoomState = changed
    ? {
        ...room,
        hostPlayerId: nextHostId,
        players: updatedPlayers,
      }
    : room;

  // Check imposter disconnect draw ONLY during active assigned gameplay phases.
  const isActiveRoundPhase =
    nextRoom.phase === "SPEAKING" || nextRoom.phase === "VOTING";

  if (isActiveRoundPhase && assignments) {
    const disconnectedImposter = assignments.imposterIds
      .map((id) => updatedPlayers[id])
      .find(
        (p) =>
          p &&
          !p.isKicked &&
          p.isActiveInGame &&
          p.connectionStatus === "disconnected"
      );

    if (disconnectedImposter) {
      const drawResult = calculateDrawRoundResult(
        nextRoom,
        assignments,
        "An imposter disconnected during the active round.",
        now
      );
      nextRoom = applyRoundResultToRoom(nextRoom, drawResult);
      return {
        changed: true,
        nextRoom,
        triggeredDraw: true,
        drawClaimRoundKey: assignments.roundKey,
        transferredHostTo,
      };
    }
  }

  return {
    changed,
    nextRoom,
    triggeredDraw: false,
    drawClaimRoundKey: null,
    transferredHostTo,
  };
}
