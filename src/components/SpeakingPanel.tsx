"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";

import { SecretWordReveal } from "@/components/SecretWordReveal";
import { GAME_LIMITS } from "@/lib/config";
import { PARTY_EMOJIS, PARTY_REACTION_LABELS } from "@/lib/reactions";
import { isWordSetterOutForRound } from "@/lib/roundParticipants";
import type { PublicRoomState } from "@/types/game";

interface SpeakingPanelProps {
  roomId: string;
  roomState: PublicRoomState;
  uid: string;
  busy: boolean;
  onTurnAction: (
    body: Record<string, unknown>,
    noticeText: string
  ) => Promise<boolean>;
  onTurnTimeout: (
    expectedRound: number,
    expectedCycle: number,
    expectedTurnIndex: number
  ) => Promise<void>;
  onSendReaction?: (emoji: string) => Promise<void>;
}

export function SpeakingPanel({
  roomId,
  roomState,
  uid,
  busy,
  onTurnAction,
  onTurnTimeout,
  onSendReaction,
}: SpeakingPanelProps) {
  const [typedWord, setTypedWord] = useState("");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const timeoutPingedRef = useRef<string>("");

  const currentCycle = Math.max(1, roomState.currentSpeakingCycle || 1);
  const totalCycles = Math.max(1, roomState.settings.speakingCycles ?? 1);
  const roundKey = `${roomState.currentGameNumber}_${roomState.currentRound}`;
  const turnKey = `${roundKey}_c${currentCycle}_i${roomState.currentTurnIndex}`;
  const isSetterOut =
    isWordSetterOutForRound(roomState) && uid === roomState.wordSetterId;
  const isParticipating =
    Boolean(roomState.players?.[uid]?.isActiveInGame) && !isSetterOut;
  const currentSpeaker = roomState.currentPlayerId
    ? roomState.players?.[roomState.currentPlayerId]
    : null;
  const isMyTurn = roomState.currentPlayerId === uid;
  const isLocal = roomState.settings.gameMode === "local";
  const order = Array.isArray(roomState.speakingOrder)
    ? roomState.speakingOrder
    : [];
  const turns = Array.isArray(roomState.turns) ? roomState.turns : [];

  useEffect(() => {
    setTypedWord("");
  }, [turnKey]);

  useEffect(() => {
    if (isLocal || roomState.phase !== "SPEAKING" || !roomState.turnDeadline) {
      return;
    }

    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      const currentNow = Date.now();
      setNowMs(currentNow);
      if (
        roomState.turnDeadline != null &&
        currentNow >= roomState.turnDeadline &&
        isParticipating
      ) {
        const slot = Math.floor((currentNow - roomState.turnDeadline) / 1500);
        const pingId = `${turnKey}:${slot}`;
        if (timeoutPingedRef.current !== pingId) {
          timeoutPingedRef.current = pingId;
          void onTurnTimeout(
            roomState.currentRound,
            currentCycle,
            roomState.currentTurnIndex
          );
        }
      }
    }, 200);

    return () => {
      window.clearInterval(interval);
    };
  }, [
    currentCycle,
    isLocal,
    isParticipating,
    onTurnTimeout,
    roomState.currentRound,
    roomState.currentTurnIndex,
    roomState.phase,
    roomState.turnDeadline,
    turnKey,
  ]);

  useEffect(() => {
    if (!isLocal || roomState.phase !== "SPEAKING") return;
    if (!roomState.recentReactions || roomState.recentReactions.length === 0) {
      return;
    }
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 2000);
    return () => {
      window.clearInterval(interval);
    };
  }, [isLocal, roomState.phase, roomState.recentReactions]);

  const totalOnlineMs =
    roomState.settings.onlineTurnDurationSeconds * 1000 || 45_000;
  const remainingMs =
    !isLocal && roomState.turnDeadline != null
      ? Math.max(0, roomState.turnDeadline - nowMs)
      : 0;
  const remainingSeconds = (remainingMs / 1000).toFixed(1);
  const progressPercent = Math.max(
    0,
    Math.min(100, (remainingMs / totalOnlineMs) * 100)
  );
  const timerUrgent = !isLocal && remainingMs <= 10_000;

  async function handleTypedSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isMyTurn || isLocal || busy) return;
    const ok = await onTurnAction(
      {
        action: "typed",
        word: typedWord,
        expectedRound: roomState.currentRound,
        expectedCycle: currentCycle,
        expectedTurnIndex: roomState.currentTurnIndex,
      },
      "Clue submitted."
    );
    if (ok) {
      setTypedWord("");
    }
  }

  const roomHasSetterOut =
    isWordSetterOutForRound(roomState) && Boolean(roomState.wordSetterName);

  const recentReactions = Array.isArray(roomState.recentReactions)
    ? roomState.recentReactions.filter((r) => nowMs - r.createdAt <= 25_000)
    : [];
  const latestReaction =
    recentReactions.length > 0
      ? recentReactions[recentReactions.length - 1]
      : null;
  const emojiCounts = new Map<string, number>();
  for (const rx of recentReactions) {
    emojiCounts.set(rx.emoji, (emojiCounts.get(rx.emoji) ?? 0) + 1);
  }
  const latestTurn = turns.length > 0 ? turns[turns.length - 1] : null;
  const isFreshTypedClue =
    Boolean(latestTurn) &&
    latestTurn?.submissionType === "typed" &&
    nowMs - (latestTurn?.completedAt ?? 0) <= 8_000;

  return (
    <div className="space-y-4">
      {isSetterOut ? (
        <div className="surface-card space-y-2 border-amber-500/35 bg-amber-950/20 p-5">
          <div className="text-sm font-semibold text-amber-200">
            Word Setter — Sitting Out This Round
          </div>
          <p className="text-xs text-slate-300">
            You chose the secret words and imposters for this round. Watch the
            clues play out!
          </p>
          <div className="rounded-lg border border-amber-400/35 bg-black/40 px-3 py-2 text-xs font-semibold text-amber-300">
            🤫 Shuuuuuuuu... don&apos;t reveal the imposter!
          </div>
        </div>
      ) : (
        <>
          {roomHasSetterOut ? (
            <div className="rounded-xl border border-amber-500/25 bg-amber-950/15 px-4 py-2.5 text-xs text-amber-200">
              Word Setter (sitting out this round):{" "}
              <span className="font-semibold text-white">
                {roomState.wordSetterName}
              </span>
            </div>
          ) : null}
          <SecretWordReveal
            roomId={roomId}
            roundKey={roundKey}
            uid={uid}
            phase={roomState.phase}
            isParticipating={isParticipating}
          />
        </>
      )}

      <div className="surface-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div>
            <div className="text-xs text-slate-400">
              Round {roomState.currentRound} of {roomState.settings.speakingRounds}
              {totalCycles > 1 ? ` · Cycle ${currentCycle} of ${totalCycles}` : ""}
            </div>
            <h2 className="text-lg font-bold text-white">
              {isMyTurn
                ? "Your Turn!"
                : `${currentSpeaker?.displayName ?? "Player"}'s Turn`}
            </h2>
          </div>
          <span className="rounded-full bg-white/10 px-3 py-1 font-mono text-xs text-slate-200">
            {roomState.currentTurnIndex + 1} / {Math.max(order.length, 1)}
          </span>
        </div>

        {latestTurn && latestTurn.submissionType === "typed" ? (
          <div
            key={latestTurn.turnId}
            role="status"
            className="reaction-pill flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/55 bg-gradient-to-r from-amber-500/20 via-amber-950/35 to-black/60 px-4 py-3 shadow-md"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              {isFreshTypedClue ? (
                <span className="shrink-0 rounded-full border border-amber-300/60 bg-amber-400/20 px-2 py-0.5 text-xs font-bold text-amber-200">
                  New Clue
                </span>
              ) : (
                <span className="shrink-0 text-xs font-medium text-amber-300/90">
                  Last Clue
                </span>
              )}
              <span className="truncate text-sm text-white">
                <strong className="font-bold text-amber-200">
                  {latestTurn.displayName}
                </strong>{" "}
                wrote
              </span>
            </div>
            <span className="rounded-lg border border-amber-300/50 bg-black/70 px-3 py-1 font-mono text-base font-extrabold tracking-wide text-amber-300">
              {latestTurn.submittedWord ?? ""}
            </span>
          </div>
        ) : null}

        {!isLocal && roomState.turnDeadline != null ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className={timerUrgent ? "text-rose-400" : "text-amber-300"}>
                {remainingSeconds}s left
              </span>
              <span className="text-slate-400">
                {remainingMs === 0 ? "Time expired" : "45s timer"}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full transition-[width] duration-150 ${
                  timerUrgent ? "bg-rose-500" : "bg-amber-400"
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        ) : null}

        {isLocal ? (
          isMyTurn ? (
            <div className="space-y-3">
              <p className="text-sm text-slate-300">
                Say <strong>one clue word</strong> aloud without saying the secret
                word itself, then tap below.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void onTurnAction(
                    {
                      action: "spoken",
                      expectedRound: roomState.currentRound,
                      expectedCycle: currentCycle,
                      expectedTurnIndex: roomState.currentTurnIndex,
                    },
                    "Turn completed."
                  )
                }
                className="wire-btn wire-btn-primary w-full"
              >
                {busy ? "Passing Turn..." : "Done Speaking — Next Player"}
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-slate-300">
              Listen to{" "}
              <span className="font-semibold text-white">
                {currentSpeaker?.displayName ?? "active player"}
              </span>
              &apos;s clue out loud. React with emojis below!
            </div>
          )
        ) : isMyTurn ? (
          <form onSubmit={handleTypedSubmit} className="space-y-3">
            <div className="space-y-1.5">
              <input
                aria-label="Enter one clue word"
                type="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="send"
                maxLength={GAME_LIMITS.MAX_CUSTOM_WORD_LENGTH}
                placeholder="Type 1 clue word (no spaces)..."
                value={typedWord}
                onChange={(e) => setTypedWord(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing && e.key === "Enter") {
                    e.preventDefault();
                  }
                }}
                disabled={busy}
                className="w-full px-3.5 py-2.5 text-base"
              />
              <p className="text-xs text-slate-400">
                Enter 1 word that hints at your secret word without giving it away.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="submit"
                disabled={busy || !typedWord.trim()}
                className="wire-btn wire-btn-primary w-full"
              >
                {busy ? "Sending..." : "Submit Word"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void onTurnAction(
                    {
                      action: "spoken",
                      expectedRound: roomState.currentRound,
                      expectedCycle: currentCycle,
                      expectedTurnIndex: roomState.currentTurnIndex,
                    },
                    "Spoken turn completed."
                  )
                }
                className="wire-btn w-full"
              >
                Spoken — Next Player
              </button>
            </div>
          </form>
        ) : (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-slate-300">
            Waiting for{" "}
            <span className="font-semibold text-white">
              {currentSpeaker?.displayName ?? "active player"}
            </span>
            ...
          </div>
        )}

        {onSendReaction ? (
          <div className="space-y-3 border-t border-white/10 pt-3.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-white">Crowd Reactions</span>
                {recentReactions.length > 0 ? (
                  <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-200">
                    {recentReactions.length} live
                  </span>
                ) : null}
              </div>
              <span className="text-slate-400">Tap to react</span>
            </div>

            {latestReaction ? (
              <div className="space-y-2 rounded-xl border border-white/10 bg-black/50 p-2.5">
                <div
                  key={latestReaction.id}
                  className="reaction-pill flex items-center justify-between gap-2 rounded-lg border border-amber-400/35 bg-gradient-to-r from-amber-500/15 via-amber-950/20 to-transparent px-3 py-1.5"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="text-lg leading-none">
                      {latestReaction.emoji}
                    </span>
                    <span className="truncate text-xs text-slate-200">
                      <strong className="font-semibold text-white">
                        {latestReaction.displayName}
                      </strong>{" "}
                      reacted{" "}
                      <span className="font-medium text-amber-200">
                        {PARTY_REACTION_LABELS[
                          latestReaction.emoji as (typeof PARTY_EMOJIS)[number]
                        ] ?? "vibe"}
                      </span>
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-slate-400">
                    {Math.max(
                      0,
                      Math.floor((nowMs - latestReaction.createdAt) / 1000)
                    ) <= 2
                      ? "just now"
                      : `${Math.floor((nowMs - latestReaction.createdAt) / 1000)}s ago`}
                  </span>
                </div>

                {recentReactions.length > 1 ? (
                  <div className="flex flex-wrap items-center gap-1.5 px-0.5">
                    {recentReactions
                      .slice(0, -1)
                      .slice(-5)
                      .reverse()
                      .map((rx) => (
                        <span
                          key={rx.id}
                          className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] text-slate-300"
                        >
                          <span>{rx.emoji}</span>
                          <span className="max-w-20 truncate font-medium text-slate-200">
                            {rx.displayName}
                          </span>
                        </span>
                      ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
              {PARTY_EMOJIS.map((emoji) => {
                const count = emojiCounts.get(emoji) ?? 0;
                const isLatestByMe =
                  latestReaction?.emoji === emoji &&
                  latestReaction?.playerId === uid;
                return (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => void onSendReaction(emoji)}
                    aria-label={`React ${PARTY_REACTION_LABELS[emoji]} (${emoji})`}
                    className={`relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-1.5 transition active:scale-95 ${
                      isLatestByMe
                        ? "border-amber-400/70 bg-amber-500/20 text-amber-100"
                        : count > 0
                          ? "border-white/25 bg-white/[0.07] text-white hover:border-amber-400/50 hover:bg-amber-500/15"
                          : "border-white/12 bg-black/45 text-slate-200 hover:border-amber-400/50 hover:bg-amber-500/15"
                    }`}
                  >
                    {count > 0 ? (
                      <span className="absolute -right-1 -top-1 rounded-full border border-amber-400/60 bg-black px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none text-amber-300">
                        {count}
                      </span>
                    ) : null}
                    <span className="text-lg leading-none">{emoji}</span>
                    <span className="text-[10px] font-medium leading-none text-slate-400">
                      {PARTY_REACTION_LABELS[emoji]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      <div className="surface-card space-y-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-semibold tracking-wide text-slate-400">
            Speaking Order &amp; Clues
          </div>
          {totalCycles > 1 ? (
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-xs text-amber-300">
              Cycle {currentCycle}/{totalCycles}
            </span>
          ) : null}
        </div>
        <ol className="divide-y divide-white/10 text-sm">
          {order.map((speakerId, idx) => {
            const p = roomState.players?.[speakerId];
            const isCurrent =
              idx === roomState.currentTurnIndex &&
              roomState.currentPlayerId === speakerId;
            const turnEntry = turns.find(
              (t) =>
                (t.speakingCycle || 1) === currentCycle && t.turnIndex === idx
            );

            let badgeText = "Waiting";
            let badgeClass = "text-slate-400";
            if (isCurrent) {
              badgeText = "Speaking Now";
              badgeClass = "text-emerald-300 font-semibold";
            } else if (turnEntry) {
              if (turnEntry.submissionType === "typed") {
                badgeText = `"${turnEntry.submittedWord ?? ""}"`;
                badgeClass = "text-amber-300 font-semibold";
              } else if (turnEntry.submissionType === "timeout") {
                badgeText = "Timed Out";
                badgeClass = "text-rose-400";
              } else {
                badgeText = "Spoken";
                badgeClass = "text-slate-200";
              }
            }

            const isLatestTyped =
              Boolean(turnEntry) &&
              turnEntry?.turnId === latestTurn?.turnId &&
              turnEntry?.submissionType === "typed";

            return (
              <li
                key={speakerId}
                className={`flex items-center justify-between gap-2 rounded-lg px-2 py-2 ${
                  isLatestTyped ? "bg-amber-500/10" : ""
                }`}
              >
                <span className="font-medium text-white">
                  {idx + 1}. {p?.displayName ?? speakerId}
                  {speakerId === uid ? " (You)" : ""}
                </span>
                <span
                  className={`text-xs ${badgeClass} ${
                    isLatestTyped ? "rounded-md border border-amber-400/40 bg-black/50 px-2 py-0.5 font-mono text-sm" : ""
                  }`}
                >
                  {badgeText}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      {currentCycle > 1 && turns.some((t) => (t.speakingCycle || 1) < currentCycle) ? (
        <div className="surface-card space-y-3 p-5">
          <div className="text-xs font-semibold tracking-wide text-slate-400">
            Previous Cycle Clues
          </div>
          <div className="space-y-3">
            {Array.from({ length: currentCycle - 1 }, (_, i) => i + 1).map(
              (cycleNum) => {
                const cycleTurns = turns.filter(
                  (t) => (t.speakingCycle || 1) === cycleNum
                );
                if (cycleTurns.length === 0) return null;
                return (
                  <div key={cycleNum} className="space-y-1.5">
                    <div className="text-xs font-medium text-slate-300">
                      Cycle {cycleNum}
                    </div>
                    <ul className="divide-y divide-white/10 text-xs">
                      {cycleTurns.map((entry) => (
                        <li
                          key={entry.turnId}
                          className="flex items-center justify-between gap-2 py-1.5"
                        >
                          <span className="text-slate-200">
                            {entry.displayName}
                          </span>
                          <span
                            className={
                              entry.submissionType === "typed"
                                ? "font-semibold text-amber-300"
                                : entry.submissionType === "timeout"
                                  ? "text-rose-400"
                                  : "text-slate-400"
                            }
                          >
                            {entry.submissionType === "typed"
                              ? `"${entry.submittedWord ?? ""}"`
                              : entry.submissionType === "timeout"
                                ? "Timed Out"
                                : "Spoken"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              }
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
