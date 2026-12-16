"use client";

import { type FormEvent, useState } from "react";

import { GAME_LIMITS } from "@/lib/config";
import type { PublicRoomState } from "@/types/game";

interface WordSelectionPanelProps {
  roomState: PublicRoomState;
  uid: string;
  isHost: boolean;
  busy: boolean;
  onWordAction: (
    body: Record<string, unknown>,
    noticeText: string
  ) => Promise<boolean>;
  onAssignWords: () => Promise<void>;
}

export function WordSelectionPanel({
  roomState,
  uid,
  isHost,
  busy,
  onWordAction,
  onAssignWords,
}: WordSelectionPanelProps) {
  const [mainWord, setMainWord] = useState("");
  const [relatedWord, setRelatedWord] = useState("");

  if (roomState.phase === "WORD_ASSIGNMENT") {
    return (
      <div className="surface-card space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-bold text-white">
            Words Ready · Round {roomState.currentRound} of{" "}
            {roomState.settings.speakingRounds}
          </h1>
          <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
            Locked In
          </span>
        </div>
        <p className="text-sm text-slate-400">
          {isHost
            ? "Assign secret words randomly and begin the speaking round."
            : "Waiting for the host to deal secret words..."}
        </p>
        {isHost ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void onAssignWords()}
            className="wire-btn wire-btn-primary w-full"
          >
            {busy ? "Starting Round..." : "Deal Secret Words & Start Round"}
          </button>
        ) : null}
      </div>
    );
  }

  const isManual = roomState.settings.wordSelectionMode === "manual";
  const hasSetter = roomState.wordSetterId !== null;
  const isSetter = roomState.wordSetterId === uid;
  const activePlayer = roomState.players?.[uid];
  const canVolunteer =
    Boolean(activePlayer) &&
    !activePlayer?.isKicked &&
    Boolean(activePlayer?.isActiveInGame);

  async function handleManualSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ok = await onWordAction(
      {
        action: "submit_manual_words",
        mainWord,
        relatedWord,
      },
      "Words submitted."
    );
    if (ok) {
      setMainWord("");
      setRelatedWord("");
    }
  }

  return (
    <div className="surface-card space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <h1 className="text-lg font-bold text-white">
          Word Selection · Round {roomState.currentRound} of{" "}
          {roomState.settings.speakingRounds}
        </h1>
        <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300">
          {isManual ? "Manual Mode" : "Automatic Mode"}
        </span>
      </div>

      {!isManual ? (
        <div className="space-y-4">
          <p className="text-sm text-slate-400">
            Draw a fresh word pair from the bank. Words stay secret until each
            player taps Reveal.
          </p>
          {isHost ? (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void onWordAction(
                  { action: "select_automatic" },
                  "Word pair selected."
                )
              }
              className="wire-btn wire-btn-primary w-full"
            >
              {busy ? "Picking Words..." : "Pick Word Pair"}
            </button>
          ) : (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-slate-300">
              Waiting for host to pick a word pair...
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {!hasSetter ? (
            <div className="space-y-3">
              <p className="text-sm text-slate-400">
                Volunteer to choose the secret words for this round (you still play
                normally!).
              </p>
              {canVolunteer ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void onWordAction(
                      { action: "volunteer_setter" },
                      "You volunteered as word setter."
                    )
                  }
                  className="wire-btn wire-btn-primary w-full"
                >
                  {busy ? "Claiming..." : "Volunteer as Word Setter"}
                </button>
              ) : (
                <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-slate-300">
                  Waiting for an active player to volunteer...
                </div>
              )}
            </div>
          ) : isSetter ? (
            <form onSubmit={handleManualSubmit} className="space-y-4">
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 px-3.5 py-2 text-xs text-emerald-300">
                You are the word setter. Your entries clear right after you submit.
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="manual-main-word"
                  className="block text-xs font-medium text-slate-300"
                >
                  Crew Word
                </label>
                <input
                  id="manual-main-word"
                  type="text"
                  autoComplete="off"
                  maxLength={GAME_LIMITS.MAX_CUSTOM_WORD_LENGTH}
                  placeholder="e.g. OCEAN"
                  value={mainWord}
                  onChange={(e) => setMainWord(e.target.value)}
                  disabled={busy}
                  className="w-full px-3.5 py-2.5 text-sm"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="manual-related-word"
                  className="block text-xs font-medium text-slate-300"
                >
                  Imposter Word (Related)
                </label>
                <input
                  id="manual-related-word"
                  type="text"
                  autoComplete="off"
                  maxLength={GAME_LIMITS.MAX_CUSTOM_WORD_LENGTH}
                  placeholder="e.g. BEACH"
                  value={relatedWord}
                  onChange={(e) => setRelatedWord(e.target.value)}
                  disabled={busy}
                  className="w-full px-3.5 py-2.5 text-sm"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="wire-btn wire-btn-primary w-full"
              >
                {busy ? "Submitting..." : "Submit Word Pair"}
              </button>
            </form>
          ) : (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-slate-200">
              <span className="font-semibold text-amber-300">
                {roomState.wordSetterName}
              </span>{" "}
              is entering this round&apos;s secret words...
            </div>
          )}

          {isHost ? (
            <div className="grid grid-cols-1 gap-2 border-t border-white/10 pt-3 sm:grid-cols-2">
              {hasSetter ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void onWordAction(
                      { action: "cancel_setter" },
                      "Word setter cleared."
                    )
                  }
                  className="wire-btn w-full"
                >
                  Reset Setter
                </button>
              ) : null}
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void onWordAction(
                    { action: "switch_to_automatic" },
                    "Switched to automatic words."
                  )
                }
                className="wire-btn w-full"
              >
                Use Automatic Words
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
