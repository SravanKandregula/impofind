import { randomInt } from "node:crypto";

import { CURATED_WORD_PAIRS } from "../data/wordPairs.ts";
import { validateManualWordPair } from "./validation.ts";
import type { PublicRoomState, WordPair } from "../types/game";

export interface StoredRoundWordPair {
  roundNumber: number;
  source: "automatic" | "manual";
  pairId: string | null;
  mainWord: string;
  relatedWord: string;
  category: string;
  setterPlayerId: string | null;
  selectedAt: number;
}

export type WordSelectionAction =
  | { action: "select_automatic" }
  | { action: "volunteer_setter" }
  | { action: "cancel_setter" }
  | { action: "switch_to_automatic" }
  | { action: "submit_manual_words"; mainWord: string; relatedWord: string };

export type WordSelectionEvaluation =
  | {
      ok: true;
      nextRoom: PublicRoomState;
      storedWordPair?: StoredRoundWordPair;
      nextUsedPairIds?: string[];
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export function pickCuratedWordPair(
  usedPairIds: readonly string[] = [],
  language = "en",
  rng: (maxExclusive: number) => number = (n) => randomInt(0, n)
): { pair: WordPair; nextUsedPairIds: string[] } {
  const pool = CURATED_WORD_PAIRS.filter(
    (p) => p.enabled && p.language === language
  );
  if (pool.length === 0) {
    throw new Error("No curated word pairs are enabled.");
  }

  const usedSet = new Set(usedPairIds);
  const unused = pool.filter((p) => !usedSet.has(p.id));
  const candidates = unused.length > 0 ? unused : pool;
  const index = rng(candidates.length);
  const chosen = candidates[index];
  if (!chosen) {
    throw new Error("Unable to select a word pair.");
  }

  const nextUsedPairIds =
    unused.length > 0 ? [...usedPairIds, chosen.id] : [chosen.id];
  return { pair: chosen, nextUsedPairIds };
}

export function evaluateWordSelectionAction(
  room: PublicRoomState,
  actorUid: string,
  payload: WordSelectionAction,
  now: number,
  usedPairIds: readonly string[] = [],
  rng: (maxExclusive: number) => number = (n) => randomInt(0, n)
): WordSelectionEvaluation {
  if (room.phase !== "WORD_SELECTION") {
    return {
      ok: false,
      status: 409,
      error: "Room is not currently in the word selection phase.",
    };
  }

  const actor = room.players?.[actorUid];
  if (!actor || actor.isKicked || !actor.isActiveInGame) {
    return {
      ok: false,
      status: 403,
      error: "Only active participating players can act in word selection.",
    };
  }

  const isHost = room.hostPlayerId === actorUid;

  if (payload.action === "select_automatic") {
    if (!isHost) {
      return {
        ok: false,
        status: 403,
        error: "Only the host can draw an automatic word pair.",
      };
    }
    if (room.settings.wordSelectionMode !== "automatic") {
      return {
        ok: false,
        status: 409,
        error: "Room is in manual word mode. Switch to automatic first.",
      };
    }

    const { pair, nextUsedPairIds } = pickCuratedWordPair(
      usedPairIds,
      "en",
      rng
    );

    return {
      ok: true,
      nextUsedPairIds,
      storedWordPair: {
        roundNumber: room.currentRound,
        source: "automatic",
        pairId: pair.id,
        mainWord: pair.mainWord,
        relatedWord: pair.relatedWord,
        category: pair.category,
        setterPlayerId: null,
        selectedAt: now,
      },
      nextRoom: {
        ...room,
        phase: "WORD_ASSIGNMENT",
        wordSetterId: null,
        wordSetterName: null,
      },
    };
  }

  if (payload.action === "volunteer_setter") {
    if (room.settings.wordSelectionMode !== "manual") {
      return {
        ok: false,
        status: 409,
        error: "Volunteering is only available in manual word selection mode.",
      };
    }
    if (room.wordSetterId !== null) {
      return {
        ok: false,
        status: 409,
        error: `${room.wordSetterName ?? "Another player"} already volunteered as word setter.`,
      };
    }

    return {
      ok: true,
      nextRoom: {
        ...room,
        wordSetterId: actor.playerId,
        wordSetterName: actor.displayName,
      },
    };
  }

  if (payload.action === "cancel_setter") {
    if (!isHost) {
      return {
        ok: false,
        status: 403,
        error: "Only the host can clear the current word setter.",
      };
    }
    if (room.settings.wordSelectionMode !== "manual") {
      return {
        ok: false,
        status: 409,
        error: "Room is not in manual word mode.",
      };
    }
    return {
      ok: true,
      nextRoom: {
        ...room,
        wordSetterId: null,
        wordSetterName: null,
      },
    };
  }

  if (payload.action === "switch_to_automatic") {
    if (!isHost) {
      return {
        ok: false,
        status: 403,
        error: "Only the host can switch word selection mode.",
      };
    }
    if (room.settings.wordSelectionMode === "automatic") {
      return {
        ok: false,
        status: 409,
        error: "Room is already in automatic word mode.",
      };
    }
    return {
      ok: true,
      nextRoom: {
        ...room,
        settings: {
          ...room.settings,
          wordSelectionMode: "automatic",
        },
        wordSetterId: null,
        wordSetterName: null,
      },
    };
  }

  // submit_manual_words
  if (room.settings.wordSelectionMode !== "manual") {
    return {
      ok: false,
      status: 409,
      error: "Manual word submission is only valid in manual mode.",
    };
  }
  if (room.wordSetterId !== actorUid) {
    return {
      ok: false,
      status: 403,
      error: "Only the selected volunteer word setter can submit words.",
    };
  }

  const validated = validateManualWordPair(
    payload.mainWord,
    payload.relatedWord
  );
  if (!validated.ok) {
    return { ok: false, status: 400, error: validated.error };
  }

  return {
    ok: true,
    storedWordPair: {
      roundNumber: room.currentRound,
      source: "manual",
      pairId: null,
      mainWord: validated.value.mainWord,
      relatedWord: validated.value.relatedWord,
      category: "Manual",
      setterPlayerId: actorUid,
      selectedAt: now,
    },
    nextRoom: {
      ...room,
      phase: "WORD_ASSIGNMENT",
    },
  };
}
