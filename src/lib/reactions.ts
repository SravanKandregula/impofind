import type { PublicRoomState, ReactionEntry } from "../types/game";

export const PARTY_EMOJIS = [
  "😂",
  "🤨",
  "🔥",
  "👀",
  "💀",
  "🤫",
  "👏",
  "🤯",
] as const;

export const PARTY_REACTION_LABELS: Record<
  (typeof PARTY_EMOJIS)[number],
  string
> = {
  "😂": "Haha",
  "🤨": "Sus",
  "🔥": "Fire",
  "👀": "Eyes",
  "💀": "Dead",
  "🤫": "Shh",
  "👏": "Clap",
  "🤯": "Whoa",
};

export const REACTION_COOLDOWN_MS = 600;
export const MAX_RECENT_REACTIONS = 10;

export type ReactionEvaluation =
  | { ok: true; nextRoom: PublicRoomState; entry: ReactionEntry }
  | { ok: false; status: number; error: string };

export function evaluateEmojiReaction(
  room: PublicRoomState,
  actorUid: string,
  rawEmoji: string,
  now: number,
  reactionId = `rx_${now}_${actorUid.slice(0, 6)}`
): ReactionEvaluation {
  if (room.phase === "CLOSED") {
    return { ok: false, status: 409, error: "Room is closed." };
  }

  const actor = room.players?.[actorUid];
  if (!actor || actor.isKicked) {
    return {
      ok: false,
      status: 403,
      error: "Only active room members can react.",
    };
  }

  const emoji = rawEmoji.trim();
  if (!(PARTY_EMOJIS as readonly string[]).includes(emoji)) {
    return {
      ok: false,
      status: 400,
      error: "Unsupported reaction emoji.",
    };
  }

  const existing = Array.isArray(room.recentReactions)
    ? room.recentReactions
    : [];

  for (let i = existing.length - 1; i >= 0; i -= 1) {
    const prev = existing[i];
    if (prev && prev.playerId === actorUid) {
      if (now - prev.createdAt < REACTION_COOLDOWN_MS) {
        return {
          ok: false,
          status: 429,
          error: "Easy there! Wait a moment before reacting again.",
        };
      }
      break;
    }
  }

  const entry: ReactionEntry = {
    id: reactionId,
    playerId: actorUid,
    displayName: actor.displayName,
    emoji,
    createdAt: now,
  };

  return {
    ok: true,
    entry,
    nextRoom: {
      ...room,
      recentReactions: [...existing, entry].slice(-MAX_RECENT_REACTIONS),
    },
  };
}
