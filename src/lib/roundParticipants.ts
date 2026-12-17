import type {
  PlayerPublicState,
  PublicRoomState,
  ResolvedImposterCount,
} from "../types/game";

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

/**
 * Returns all valid concrete imposter counts (1..3) for a given active player count.
 */
export function getAllowedImposterCountsForPlayers(
  activePlayerCount: number,
  setterSitsOut: boolean
): ResolvedImposterCount[] {
  const playingCount = setterSitsOut ? activePlayerCount - 1 : activePlayerCount;
  const maxAllowed = Math.min(3, Math.max(1, playingCount - 2));
  const counts: ResolvedImposterCount[] = [];
  for (const c of [1, 2, 3] as const) {
    if (c <= maxAllowed && c < playingCount) {
      counts.push(c);
    }
  }
  return counts.length > 0 ? counts : [1];
}

/**
 * Resolves the active round's concrete imposter count (1, 2, or 3), falling back
 * cleanly when settings.imposterCount is "random".
 */
export function getEffectiveRoundImposterCount(
  room: PublicRoomState
): ResolvedImposterCount {
  const setting = room.settings.imposterCount;
  if (setting === 1 || setting === 2 || setting === 3) {
    return setting;
  }
  const cur = room.currentRoundImposterCount;
  if (cur === 1 || cur === 2 || cur === 3) {
    return cur;
  }
  return 1;
}
