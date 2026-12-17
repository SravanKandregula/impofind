import type { PlayerPublicState, PublicRoomState } from "../types/game";

/**
 * Returns true when the current round's word setter sits out of the round
 * (manual mode where the word setter chooses the imposters).
 */
export function isWordSetterOutForRound(room: PublicRoomState): boolean {
  return (
    room.settings.wordSelectionMode === "manual" &&
    (room.settings.manualImposterMode ?? "random") === "setter_chooses" &&
    Boolean(room.wordSetterId)
  );
}

/**
 * Returns active, non-kicked players participating in clues, voting, and scoring
 * for the current round (excluding an out-of-round word setter).
 */
export function getRoundPlayingPlayers(
  room: PublicRoomState
): PlayerPublicState[] {
  const excludeId = isWordSetterOutForRound(room) ? room.wordSetterId : null;
  return Object.values(room.players ?? {}).filter(
    (p) => !p.isKicked && p.isActiveInGame && p.playerId !== excludeId
  );
}
