import { getRoundKey } from "./assignments.ts";
import {
  getEffectiveRoundImposterCount,
  getRoundPlayingPlayers,
} from "./roundParticipants.ts";
import { validateBallot } from "./validation.ts";
import type { PrivateVote, PublicRoomState } from "../types/game";

export type VoteEvaluation =
  | {
      ok: true;
      nextRoom: PublicRoomState;
      privateVote: PrivateVote;
      roundKey: string;
      allEligibleVoted: boolean;
      votedCount: number;
      eligibleCount: number;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export function getEligibleVotingPlayerIds(room: PublicRoomState): string[] {
  return getRoundPlayingPlayers(room).map((p) => p.playerId);
}

export function evaluateVoteSubmission(
  room: PublicRoomState,
  voterUid: string,
  selectedPlayerIds: readonly string[],
  now: number
): VoteEvaluation {
  if (room.phase !== "VOTING") {
    return {
      ok: false,
      status: 409,
      error: "Voting is not currently open.",
    };
  }

  if (room.votingDeadline != null && now > room.votingDeadline) {
    return {
      ok: false,
      status: 409,
      error: "Voting deadline has already expired.",
    };
  }

  const eligibleIds = getEligibleVotingPlayerIds(room);
  if (!eligibleIds.includes(voterUid)) {
    return {
      ok: false,
      status: 403,
      error: "Only active participating players can vote.",
    };
  }

  const votedMap = room.votedPlayerIds ?? {};
  if (votedMap[voterUid] === true) {
    return {
      ok: false,
      status: 409,
      error: "Your vote is already submitted and cannot be changed.",
    };
  }

  const ballotRes = validateBallot(
    voterUid,
    selectedPlayerIds,
    getEffectiveRoundImposterCount(room),
    eligibleIds
  );
  if (!ballotRes.ok) {
    return { ok: false, status: 400, error: ballotRes.error };
  }

  const nextVotedMap: Record<string, boolean> = {
    ...votedMap,
    [voterUid]: true,
  };
  const votedCount = eligibleIds.filter((id) => nextVotedMap[id] === true).length;
  const allEligibleVoted = votedCount >= eligibleIds.length;

  const privateVote: PrivateVote = {
    roundNumber: room.currentRound,
    voterId: voterUid,
    selectedPlayerIds: ballotRes.value,
    submittedAt: now,
  };

  return {
    ok: true,
    roundKey: getRoundKey(room.currentGameNumber, room.currentRound),
    privateVote,
    allEligibleVoted,
    votedCount,
    eligibleCount: eligibleIds.length,
    nextRoom: {
      ...room,
      votedPlayerIds: nextVotedMap,
    },
  };
}
