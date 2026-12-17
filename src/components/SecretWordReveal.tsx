"use client";

import { get, ref } from "firebase/database";
import { useEffect, useState } from "react";

import { GAME_LIMITS } from "@/lib/config";
import { getFirebaseClient } from "@/lib/firebase/client";
import type { PrivateAssignment, RoomPhase } from "@/types/game";

interface SecretWordRevealProps {
  roomId: string;
  roundKey: string;
  uid: string;
  phase: RoomPhase;
  isParticipating: boolean;
}

export function SecretWordReveal({
  roomId,
  roundKey,
  uid,
  phase,
  isParticipating,
}: SecretWordRevealProps) {
  const [revealedWord, setRevealedWord] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const isSpeaking = phase === "SPEAKING";

  useEffect(() => {
    if (!isSpeaking) {
      setRevealedWord(null);
      setSecondsLeft(0);
    }
  }, [isSpeaking, roundKey]);

  useEffect(() => {
    if (revealedWord === null || secondsLeft <= 0) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (secondsLeft <= 1) {
        setRevealedWord(null);
        setSecondsLeft(0);
      } else {
        setSecondsLeft((prev) => prev - 1);
      }
    }, 1000);

    return () => {
      window.clearTimeout(timer);
    };
  }, [revealedWord, secondsLeft]);

  async function handleRevealClick() {
    if (!isSpeaking || !isParticipating || loading) return;
    setLoading(true);
    setErrorMsg("");

    try {
      const { database } = getFirebaseClient();
      const assignmentRef = ref(
        database,
        `rooms/${roomId}/privateAssignments/${roundKey}/${uid}`
      );
      const snapshot = await get(assignmentRef);
      const data = snapshot.val() as PrivateAssignment | null;

      if (!data?.secretWord) {
        setErrorMsg("Your word is not ready yet.");
        return;
      }

      setRevealedWord(data.secretWord);
      setSecondsLeft(GAME_LIMITS.REVEAL_WORD_DURATION_SECONDS);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : "Unable to load secret word."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="surface-card space-y-3 p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold tracking-wide text-slate-300">
          Your Secret Word
        </span>
        <span className="text-xs text-slate-400">Only visible on your screen</span>
      </div>

      {!isParticipating ? (
        <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-slate-400">
          You are sitting out this round.
        </div>
      ) : (
        <>
          <button
            type="button"
            disabled={!isSpeaking || loading}
            onClick={() => void handleRevealClick()}
            className="wire-btn wire-btn-primary w-full"
          >
            {loading
              ? "Loading Word..."
              : revealedWord
                ? `Word Visible (${secondsLeft}s remaining)`
                : `Reveal Word (${GAME_LIMITS.REVEAL_WORD_DURATION_SECONDS} Seconds)`}
          </button>

          {revealedWord ? (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400/50 bg-emerald-950/25 px-4 py-3"
            >
              <span className="font-mono text-2xl font-extrabold tracking-[0.16em] text-white">
                {revealedWord}
              </span>
              <span className="font-mono text-xs font-bold text-emerald-300">
                Hides in {secondsLeft}s
              </span>
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Make sure nobody else can see your screen before tapping.
            </p>
          )}
        </>
      )}

      {errorMsg ? (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/20 px-3 py-2 text-xs text-rose-300">
          {errorMsg}
        </div>
      ) : null}
    </div>
  );
}
