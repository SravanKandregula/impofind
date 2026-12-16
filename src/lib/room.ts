import { randomInt } from "node:crypto";

import { GAME_LIMITS } from "./config.ts";
import type { PublicRoomState, RoomSettings } from "../types/game";

/**
 * Unambiguous uppercase alphanumeric characters (excludes 0/O and 1/I).
 */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateRoomCode(
  length: number = GAME_LIMITS.ROOM_CODE_LENGTH
): string {
  let code = "";
  for (let i = 0; i < length; i += 1) {
    const idx = randomInt(0, ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET.charAt(idx);
  }
  return code;
}

export interface BuildInitialRoomInput {
  roomId: string;
  roomCode: string;
  hostPlayerId: string;
  hostDisplayName: string;
  settings: RoomSettings;
  now: number;
}

export function buildInitialRoomState(
  input: BuildInitialRoomInput
): PublicRoomState {
  return {
    roomId: input.roomId,
    roomCode: input.roomCode,
    phase: "LOBBY",
    hostPlayerId: input.hostPlayerId,
    settings: { ...input.settings },
    settingsLocked: false,
    rosterConfirmed: false,
    currentGameNumber: 0,
    currentRound: 0,
    currentSpeakingCycle: 0,
    speakingOrder: [],
    currentTurnIndex: 0,
    currentPlayerId: null,
    turnDeadline: null,
    votingDeadline: null,
    resultsDeadline: null,
    wordSetterId: null,
    wordSetterName: null,
    players: {
      [input.hostPlayerId]: {
        playerId: input.hostPlayerId,
        displayName: input.hostDisplayName,
        isHost: true,
        isActiveInGame: true,
        isKicked: false,
        connectionStatus: "connected",
        totalScore: 0,
        joinedAt: input.now,
        disconnectedAt: null,
      },
    },
    turns: [],
    votedPlayerIds: {},
    latestResult: null,
    roundHistory: [],
    createdAt: input.now,
    closedAt: null,
  };
}
