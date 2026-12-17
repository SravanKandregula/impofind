import { GAME_LIMITS } from "./config.ts";
import { validateGameSettings } from "./validation.ts";
import {
  pickRandomRoundImposterCount,
  pickRandomWordSetter,
} from "./wordSelection.ts";
import type { PlayerPublicState, PublicRoomState, RoomSettings } from "../types/game";

export type HostActionPayload =
  | { action: "update_settings"; settings: RoomSettings }
  | { action: "toggle_player"; targetPlayerId: string; isActiveInGame: boolean }
  | { action: "kick_player"; targetPlayerId: string }
  | { action: "transfer_host"; targetPlayerId: string }
  | { action: "confirm_roster" }
  | { action: "unlock_roster" }
  | { action: "start_game" }
  | { action: "play_more" }
  | { action: "close_room" };

export type HostActionEvaluation =
  | {
      ok: true;
      nextRoom: PublicRoomState;
      kickedPlayerId?: string;
      closeRoomCode?: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export function getParticipatingPlayers(
  room: PublicRoomState
): PlayerPublicState[] {
  return Object.values(room.players ?? {}).filter(
    (p) => !p.isKicked && p.isActiveInGame
  );
}

export function evaluateHostAction(
  room: PublicRoomState,
  actorUid: string,
  payload: HostActionPayload,
  now: number
): HostActionEvaluation {
  if (room.phase === "CLOSED") {
    return { ok: false, status: 409, error: "Room is already closed." };
  }

  if (room.hostPlayerId !== actorUid) {
    return {
      ok: false,
      status: 403,
      error: "Only the room host can perform this action.",
    };
  }

  if (payload.action === "close_room") {
    return {
      ok: true,
      closeRoomCode: room.roomCode,
      nextRoom: {
        ...room,
        phase: "CLOSED",
        closedAt: now,
        turnDeadline: null,
        votingDeadline: null,
        resultsDeadline: null,
      },
    };
  }

  if (payload.action === "update_settings") {
    if (room.phase !== "LOBBY" || room.settingsLocked) {
      return {
        ok: false,
        status: 409,
        error: "Unlock the roster in lobby before editing settings.",
      };
    }

    const normalized: RoomSettings = {
      ...payload.settings,
      onlineTurnDurationSeconds: GAME_LIMITS.ONLINE_SPEAKING_DURATION_SECONDS,
    };
    const settingsRes = validateGameSettings(normalized);
    if (!settingsRes.ok) {
      return { ok: false, status: 400, error: settingsRes.error };
    }

    return {
      ok: true,
      nextRoom: {
        ...room,
        settings: settingsRes.value,
      },
    };
  }

  if (payload.action === "toggle_player") {
    if (room.phase !== "LOBBY") {
      return {
        ok: false,
        status: 409,
        error: "Unlock the roster before changing participating players.",
      };
    }
    const target = room.players?.[payload.targetPlayerId];
    if (!target || target.isKicked) {
      return { ok: false, status: 404, error: "Player not found in lobby." };
    }

    return {
      ok: true,
      nextRoom: {
        ...room,
        players: {
          ...room.players,
          [target.playerId]: {
            ...target,
            isActiveInGame: Boolean(payload.isActiveInGame),
          },
        },
      },
    };
  }

  if (payload.action === "transfer_host") {
    if (payload.targetPlayerId === actorUid) {
      return {
        ok: false,
        status: 400,
        error: "You are already the host.",
      };
    }
    const currentHost = room.players?.[actorUid];
    const target = room.players?.[payload.targetPlayerId];
    if (!target || target.isKicked || target.connectionStatus !== "connected") {
      return {
        ok: false,
        status: 409,
        error: "Target player must be connected in the room to receive host.",
      };
    }

    return {
      ok: true,
      nextRoom: {
        ...room,
        hostPlayerId: target.playerId,
        players: {
          ...room.players,
          ...(currentHost
            ? { [actorUid]: { ...currentHost, isHost: false } }
            : {}),
          [target.playerId]: {
            ...target,
            isHost: true,
          },
        },
      },
    };
  }

  if (payload.action === "kick_player") {
    if (room.phase !== "LOBBY" && room.phase !== "ROSTER_CONFIRMATION") {
      return {
        ok: false,
        status: 409,
        error: "Players can only be removed before the round starts.",
      };
    }
    if (payload.targetPlayerId === actorUid) {
      return {
        ok: false,
        status: 400,
        error: "The host cannot kick themselves. Use Close Room instead.",
      };
    }
    const target = room.players?.[payload.targetPlayerId];
    if (!target || target.isKicked) {
      return { ok: false, status: 404, error: "Player not found in room." };
    }

    return {
      ok: true,
      kickedPlayerId: target.playerId,
      nextRoom: {
        ...room,
        phase: "LOBBY",
        rosterConfirmed: false,
        players: {
          ...room.players,
          [target.playerId]: {
            ...target,
            isKicked: true,
            isActiveInGame: false,
            connectionStatus: "kicked",
            disconnectedAt: now,
          },
        },
      },
    };
  }

  if (payload.action === "confirm_roster") {
    if (room.phase !== "LOBBY") {
      return {
        ok: false,
        status: 409,
        error: "Roster can only be confirmed from the lobby.",
      };
    }

    const activePlayers = getParticipatingPlayers(room);
    const settingsRes = validateGameSettings(room.settings, activePlayers.length);
    if (!settingsRes.ok) {
      return { ok: false, status: 400, error: settingsRes.error };
    }

    return {
      ok: true,
      nextRoom: {
        ...room,
        phase: "ROSTER_CONFIRMATION",
        rosterConfirmed: true,
      },
    };
  }

  if (payload.action === "unlock_roster") {
    if (room.phase !== "ROSTER_CONFIRMATION") {
      return {
        ok: false,
        status: 409,
        error: "Roster is not currently locked for confirmation.",
      };
    }

    return {
      ok: true,
      nextRoom: {
        ...room,
        phase: "LOBBY",
        rosterConfirmed: false,
      },
    };
  }

  if (payload.action === "play_more") {
    if (room.phase !== "FINAL_LEADERBOARD") {
      return {
        ok: false,
        status: 409,
        error: "Play More is only available from the final leaderboard.",
      };
    }

    return {
      ok: true,
      nextRoom: {
        ...room,
        phase: "LOBBY",
        settingsLocked: false,
        rosterConfirmed: false,
        currentRound: 0,
        currentRoundImposterCount: null,
        currentSpeakingCycle: 0,
        speakingOrder: [],
        currentTurnIndex: 0,
        currentPlayerId: null,
        turnDeadline: null,
        votingDeadline: null,
        resultsDeadline: null,
        wordSetterId: null,
        wordSetterName: null,
        turns: [],
        recentReactions: [],
        votedPlayerIds: {},
        latestResult: null,
        roundHistory: [],
      },
    };
  }

  // start_game
  if (room.phase !== "LOBBY" && room.phase !== "ROSTER_CONFIRMATION") {
    return {
      ok: false,
      status: 409,
      error: "A game has already started.",
    };
  }

  if (room.phase !== "ROSTER_CONFIRMATION" || !room.rosterConfirmed) {
    return {
      ok: false,
      status: 409,
      error: "Confirm the active roster before starting the game.",
    };
  }

  const activePlayers = getParticipatingPlayers(room);
  const settingsRes = validateGameSettings(room.settings, activePlayers.length);
  if (!settingsRes.ok) {
    return { ok: false, status: 400, error: settingsRes.error };
  }

  const autoSetter =
    room.settings.wordSelectionMode === "manual" &&
    (room.settings.manualSetterMode ?? "volunteer") === "random"
      ? pickRandomWordSetter(room.players)
      : null;

  return {
    ok: true,
    nextRoom: {
      ...room,
      phase: "WORD_SELECTION",
      settingsLocked: true,
      rosterConfirmed: true,
      currentGameNumber: room.currentGameNumber + 1,
      currentRound: 1,
      currentRoundImposterCount: pickRandomRoundImposterCount(room),
      currentSpeakingCycle: 0,
      speakingOrder: [],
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
