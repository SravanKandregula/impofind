"use client";

import { get, ref } from "firebase/database";
import { useEffect, useRef, useState } from "react";

import { getFirebaseClient } from "@/lib/firebase/client";
import {
  getEffectiveRoundImposterCount,
  getRoundPlayingPlayers,
  isWordSetterOutForRound,
} from "@/lib/roundParticipants";
import type { PrivateVote, PublicRoomState } from "@/types/game";

interface VotingPanelProps {
  roomId: string;
  roomState: PublicRoomState;
  uid: string;
  busy: boolean;
  onSubmitBallot: (selectedPlayerIds: string[]) => Promise<boolean>;
  onCloseVoting: () => Promise<void>;
}

export function VotingPanel({
  roomId,
  roomState,
  uid,
  busy,
  onSubmitBallot,
  onCloseVoting,
}: VotingPanelProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [lockedIds, setLockedIds] = useState<string[] | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const closePingRef = useRef<string>("");

  const roundKey = `${roomState.currentGameNumber}_${roomState.currentRound}`;
  const requiredCount = getEffectiveRoundImposterCount(roomState);
  const eligiblePlayers = getRoundPlayingPlayers(roomState).sort(
    (a, b) => a.joinedAt - b.joinedAt
  );
  const isSetterOut =
    isWordSetterOutForRound(roomState) && uid === roomState.wordSetterId;
  const isParticipating = eligiblePlayers.some((p) => p.playerId === uid);
  const hasVoted = Boolean(roomState.votedPlayerIds?.[uid]);
  const totalVoted = eligiblePlayers.filter(
    (p) => roomState.votedPlayerIds?.[p.playerId] === true
  ).length;
  const allVoted = totalVoted >= eligiblePlayers.length;

  useEffect(() => {
    setSelectedIds([]);
    setLockedIds(null);
  }, [roundKey]);

  useEffect(() => {
    if (!hasVoted || lockedIds !== null) return;
    let active = true;
    const { database } = getFirebaseClient();
    get(ref(database, `rooms/${roomId}/privateVotes/${roundKey}/${uid}`))
      .then((snap) => {
        if (!active) return;
        const val = snap.val() as PrivateVote | null;
        if (val && Array.isArray(val.selectedPlayerIds)) {
          setLockedIds(val.selectedPlayerIds);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [hasVoted, lockedIds, roomId, roundKey, uid]);

  useEffect(() => {
    if (roomState.phase !== "VOTING") return;
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      const currentNow = Date.now();
      setNowMs(currentNow);
      const expired =
        roomState.votingDeadline != null &&
        currentNow >= roomState.votingDeadline;
      if ((allVoted || expired) && isParticipating) {
        const slot = Math.floor(currentNow / 1500);
        const pingKey = `${roundKey}:${slot}`;
        if (closePingRef.current !== pingKey) {
          closePingRef.current = pingKey;
          void onCloseVoting();
        }
      }
    }, 200);
    return () => {
      window.clearInterval(interval);
    };
  }, [
    allVoted,
    isParticipating,
    onCloseVoting,
    roomState.phase,
    roomState.votingDeadline,
    roundKey,
  ]);

  const totalVotingMs = roomState.settings.votingDurationSeconds * 1000 || 20_000;
  const remainingMs = roomState.votingDeadline
    ? Math.max(0, roomState.votingDeadline - nowMs)
    : 0;
  const remainingSeconds = (remainingMs / 1000).toFixed(1);
  const progressPct = Math.max(
    0,
    Math.min(100, (remainingMs / totalVotingMs) * 100)
  );
  const timerUrgent = remainingMs <= 5_000;
  const votingExpired = roomState.votingDeadline != null && remainingMs === 0;

  function toggleSuspect(suspectId: string) {
    if (hasVoted || busy || votingExpired) return;
    setSelectedIds((prev) => {
      if (prev.includes(suspectId)) {
        return prev.filter((id) => id !== suspectId);
      }
      if (prev.length >= requiredCount) {
        return [...prev.slice(1), suspectId];
      }
      return [...prev, suspectId];
    });
  }

  async function handleConfirmBallot() {
    if (selectedIds.length !== requiredCount || hasVoted || busy || votingExpired) {
      return;
    }
    const ok = await onSubmitBallot(selectedIds);
    if (ok) {
      setLockedIds(selectedIds);
    }
  }

  const typedTurns = Array.isArray(roomState.turns)
    ? roomState.turns.filter((t) => t.submissionType === "typed" && t.submittedWord)
    : [];
  const lastTypedTurn =
    typedTurns.length > 0 ? typedTurns[typedTurns.length - 1] : null;

  return (
    <div className="surface-card space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div>
          <h1 className="text-lg font-bold text-white">
            Vote for {requiredCount} Suspected Imposter
            {requiredCount === 1 ? "" : "s"}
          </h1>
          <p className="text-xs text-slate-400">
            Tap {requiredCount} player{requiredCount === 1 ? "" : "s"} you think
            had a different word. Votes stay secret until finished.
          </p>
        </div>
        <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
          {totalVoted} / {eligiblePlayers.length} Voted
        </span>
      </div>

      {lastTypedTurn ? (
        <div className="space-y-2 rounded-xl border border-amber-400/35 bg-amber-950/15 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-amber-200">
              Final Clue · <strong className="text-white">{lastTypedTurn.displayName}</strong> wrote{" "}
              <span className="ml-1 rounded border border-amber-300/45 bg-black/60 px-2 py-0.5 font-mono text-amber-300">
                {lastTypedTurn.submittedWord}
              </span>
            </span>
          </div>
          {typedTurns.length > 1 ? (
            <div className="flex flex-wrap gap-1.5 pt-1 text-xs">
              {typedTurns.map((t) => (
                <span
                  key={t.turnId}
                  className="rounded-md border border-white/10 bg-black/45 px-2 py-0.5 text-slate-300"
                >
                  {t.displayName}:{" "}
                  <strong className="font-mono text-amber-300">
                    {t.submittedWord}
                  </strong>
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold">
          <span className={timerUrgent ? "text-rose-400" : "text-amber-300"}>
            {remainingSeconds}s remaining
          </span>
          <span className="text-slate-400">
            {allVoted || votingExpired ? "Tallying votes..." : "Server timer"}
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className={`h-full rounded-full transition-[width] duration-150 ${
              timerUrgent ? "bg-rose-500" : "bg-amber-400"
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {!isParticipating ? (
        <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-slate-300">
          <div>
            {isSetterOut
              ? "Word Setter (sitting out this round) — waiting for players to vote."
              : "Sitting out this round — waiting for results."}
          </div>
          {isSetterOut ? (
            <div className="text-xs font-semibold text-amber-300">
              🤫 Shuuuuuuuu... don&apos;t reveal the imposter!
            </div>
          ) : null}
        </div>
      ) : hasVoted ? (
        <div className="space-y-2 rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-4">
          <div className="text-sm font-semibold text-emerald-300">
            Ballot Locked!
          </div>
          {lockedIds ? (
            <div className="text-xs text-slate-300">
              You voted for:{" "}
              <span className="font-semibold text-white">
                {lockedIds
                  .map((id) => roomState.players?.[id]?.displayName ?? id)
                  .join(", ")}
              </span>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {eligiblePlayers.map((player) => {
              const isSelf = player.playerId === uid;
              const isSelected = selectedIds.includes(player.playerId);
              return (
                <button
                  key={player.playerId}
                  type="button"
                  disabled={isSelf || busy || votingExpired}
                  onClick={() => toggleSuspect(player.playerId)}
                  className={`wire-btn justify-between px-4 py-2.5 text-left ${
                    isSelected ? "wire-btn-primary" : ""
                  }`}
                >
                  <span className="truncate font-semibold">
                    {player.displayName}
                    {isSelf ? " (You)" : ""}
                  </span>
                  <span className="text-xs">
                    {isSelf ? "—" : isSelected ? "Selected" : "Pick"}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={
              busy || votingExpired || selectedIds.length !== requiredCount
            }
            onClick={() => void handleConfirmBallot()}
            className="wire-btn wire-btn-primary w-full"
          >
            {busy
              ? "Locking Vote..."
              : `Lock Vote (${selectedIds.length}/${requiredCount})`}
          </button>
        </div>
      )}
    </div>
  );
}
