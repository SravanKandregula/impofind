"use client";

import { useEffect, useRef, useState } from "react";

import { ModalDialog } from "@/components/ModalDialog";
import {
  getRoundPlayingPlayers,
  isWordSetterOutForRound,
} from "@/lib/roundParticipants";
import type { PublicRoomState } from "@/types/game";

interface ResultsPanelProps {
  roomState: PublicRoomState;
  uid?: string;
  onAdvanceFromResults: () => Promise<void>;
}

const OUTCOME_BADGES: Record<string, { label: string; style: string }> = {
  IMPOSTERS_FOUND: {
    label: "Imposters Caught!",
    style: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  },
  IMPOSTERS_ESCAPED: {
    label: "Imposters Escaped!",
    style: "bg-rose-500/15 text-rose-300 border-rose-500/40",
  },
  PARTIAL: {
    label: "Split Result",
    style: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  },
  DRAW: {
    label: "Round Draw (+1 All)",
    style: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  },
};

export function ResultsPanel({
  roomState,
  uid = "",
  onAdvanceFromResults,
}: ResultsPanelProps) {
  const result = roomState.latestResult;
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [dismissedRoundKey, setDismissedRoundKey] = useState("");
  const advancePingRef = useRef<string>("");

  const roundKey = `${roomState.currentGameNumber}_${roomState.currentRound}`;

  useEffect(() => {
    if (roomState.phase !== "ROUND_RESULTS" || !roomState.resultsDeadline) {
      return;
    }

    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      const currentNow = Date.now();
      setNowMs(currentNow);
      if (
        roomState.resultsDeadline !== null &&
        currentNow >= roomState.resultsDeadline
      ) {
        const slot = Math.floor(currentNow / 1500);
        const pingKey = `${roundKey}:${slot}`;
        if (advancePingRef.current !== pingKey) {
          advancePingRef.current = pingKey;
          void onAdvanceFromResults();
        }
      }
    }, 200);

    return () => {
      window.clearInterval(interval);
    };
  }, [
    onAdvanceFromResults,
    roomState.phase,
    roomState.resultsDeadline,
    roundKey,
  ]);

  if (!result) {
    return (
      <div className="surface-card p-6 text-sm text-slate-300">
        Loading round results...
      </div>
    );
  }

  const revealedImposterNames = Array.isArray(result.revealedImposterNames)
    ? result.revealedImposterNames
    : [];
  const revealedImposterSet = new Set(
    Array.isArray(result.revealedImposterIds) ? result.revealedImposterIds : []
  );
  const ballots = Array.isArray(result.ballots) ? result.ballots : [];
  const pointsMap = result.pointsAwardedByPlayer ?? {};

  const remainingMs = roomState.resultsDeadline
    ? Math.max(0, roomState.resultsDeadline - nowMs)
    : 0;
  const remainingSec = (remainingMs / 1000).toFixed(1);
  const isFinalRound = roomState.currentRound >= roomState.settings.speakingRounds;
  const badge = OUTCOME_BADGES[result.outcome] ?? {
    label: result.outcome.replace(/_/g, " "),
    style: "bg-white/10 text-white border-white/20",
  };

  const setterOut = isWordSetterOutForRound(roomState);
  const activePlayers = getRoundPlayingPlayers(roomState).sort(
    (a, b) => a.joinedAt - b.joinedAt
  );
  const roomScorePlayers = Object.values(roomState.players ?? {})
    .filter((p) => !p.isKicked)
    .sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return a.joinedAt - b.joinedAt;
    });
  const maxTotalScore = Math.max(
    1,
    ...roomScorePlayers.map((p) => p.totalScore)
  );
  const yourRoundPoints = uid ? (pointsMap[uid] ?? 0) : 0;
  const youSatOutSetter = setterOut && uid === roomState.wordSetterId;
  const youPlayedRound = Boolean(uid && activePlayers.some((p) => p.playerId === uid));
  const yourTotalScore = uid ? (roomState.players?.[uid]?.totalScore ?? 0) : 0;
  const revealPopupOpen =
    roomState.phase === "ROUND_RESULTS" && dismissedRoundKey !== roundKey;

  return (
    <div className="space-y-4">
      <ModalDialog
        open={revealPopupOpen}
        onClose={() => setDismissedRoundKey(roundKey)}
        title={`Round ${result.roundNumber} Reveal`}
        dialogClassName="imposter-reveal-dialog"
        headerClassName="border-white/25"
      >
        <div className="space-y-4">
          {/* 1. Red-Accented Imposter Name Reveal */}
          <div className="rounded-xl border border-white/25 bg-gradient-to-b from-rose-950/60 via-rose-950/25 to-black/80 p-5 text-center">
            <div className="inline-flex items-center rounded-full border border-rose-400/50 bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-200">
              {badge.label}
            </div>
            <div className="mt-3 text-xs font-medium tracking-wide text-rose-300">
              {revealedImposterNames.length === 1
                ? "The Imposter Was"
                : "The Imposters Were"}
            </div>
            <div className="mt-1 text-3xl font-extrabold tracking-tight text-white">
              {revealedImposterNames.join(", ") || "Unknown"}
            </div>
            <div className="mt-3.5 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-white/20 bg-black/60 px-3 py-2">
                <span className="block text-slate-400">Crew Word</span>
                <span className="mt-0.5 block font-mono font-bold text-white">
                  {result.mainWord}
                </span>
              </div>
              <div className="rounded-lg border border-rose-400/40 bg-rose-950/40 px-3 py-2">
                <span className="block text-rose-300">Imposter Word</span>
                <span className="mt-0.5 block font-mono font-bold text-rose-200">
                  {result.imposterWord}
                </span>
              </div>
            </div>
            {result.drawReason ? (
              <p className="mt-3 text-xs text-amber-200">
                {result.drawReason} Everyone receives +1 point.
              </p>
            ) : null}
          </div>

          {/* 2. Points You Gained This Round */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/25 bg-white/[0.03] px-4 py-3">
            <div>
              <div className="text-xs font-semibold text-slate-300">
                Points You Gained This Round
              </div>
              <div className="mt-0.5 text-xs text-slate-400">
                {youSatOutSetter
                  ? "Word Setter (sat out this round)"
                  : youPlayedRound
                    ? `Room Total: ${yourTotalScore} pt${yourTotalScore === 1 ? "" : "s"}`
                    : "Sitting out this round"}
              </div>
            </div>
            <div
              className={`rounded-xl border px-3.5 py-2 font-mono text-lg font-extrabold ${
                yourRoundPoints > 0
                  ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-300"
                  : "border-white/25 bg-white/5 text-slate-200"
              }`}
            >
              +{yourRoundPoints} pt
            </div>
          </div>

          {/* 3. Bar Graph of Total Room Points */}
          <div className="space-y-3 rounded-xl border border-white/25 bg-white/[0.03] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-white">
                Total Room Points
              </span>
              <div className="flex items-center gap-2.5 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                  You
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-rose-400" />
                  Imposter
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  Crew
                </span>
              </div>
            </div>

            <div className="overflow-x-auto pb-1">
              <div className="flex min-w-max items-end justify-around gap-3 border-b border-white/35 px-2 pt-3 pb-1">
                {roomScorePlayers.map((p) => {
                  const pct =
                    p.totalScore === 0
                      ? 4
                      : Math.max(12, Math.round((p.totalScore / maxTotalScore) * 100));
                  const isYou = uid !== "" && p.playerId === uid;
                  const isImp = revealedImposterSet.has(p.playerId);
                  const barTone = isYou
                    ? "bg-gradient-to-t from-amber-600 to-amber-300 border border-amber-200/80"
                    : isImp
                      ? "bg-gradient-to-t from-rose-700 to-rose-400 border border-rose-300/70"
                      : "bg-gradient-to-t from-emerald-700 to-emerald-400 border border-emerald-300/60";

                  return (
                    <div
                      key={p.playerId}
                      className="flex w-14 flex-col items-center gap-1.5"
                    >
                      <span className="font-mono text-xs font-bold text-white">
                        {p.totalScore}
                      </span>
                      <div className="flex h-28 w-7 items-end rounded-t-md bg-white/[0.05] p-0.5">
                        <div
                          className={`w-full rounded-t transition-all duration-500 ${barTone}`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span
                        className={`max-w-16 truncate text-center text-xs ${
                          isYou
                            ? "font-bold text-amber-300"
                            : isImp
                              ? "font-semibold text-rose-300"
                              : "text-slate-300"
                        }`}
                        title={p.displayName}
                      >
                        {p.displayName}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-white/20 pt-3 text-xs">
            <span className="text-slate-300">
              {isFinalRound
                ? "Opening Final Leaderboard"
                : `Starting Round ${roomState.currentRound + 1}`}
            </span>
            <span className="font-mono font-bold text-amber-300">
              {remainingMs === 0 ? "Advancing..." : `${remainingSec}s`}
            </span>
          </div>
        </div>
      </ModalDialog>

      <div className="surface-card space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <h1 className="text-lg font-bold text-white">
            Round {result.roundNumber} Results
          </h1>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDismissedRoundKey("")}
              className="rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
            >
              Show Reveal Popup
            </button>
            <span
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${badge.style}`}
            >
              {badge.label}
            </span>
          </div>
        </div>

        {result.drawReason ? (
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 px-4 py-2.5 text-xs text-amber-200">
            {result.drawReason} Everyone gets +1 point.
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
            <div className="text-xs text-slate-400">Crew Word</div>
            <div className="mt-1 font-mono text-lg font-bold tracking-wider text-white uppercase">
              {result.mainWord}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
            <div className="text-xs text-slate-400">Imposter Word</div>
            <div className="mt-1 font-mono text-lg font-bold tracking-wider text-rose-300 uppercase">
              {result.imposterWord}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-rose-500/30 bg-rose-950/15 px-4 py-3 text-sm">
          <span className="text-slate-300">Imposter(s): </span>
          <span className="font-bold text-rose-300">
            {revealedImposterNames.join(", ") || "—"}
          </span>
          {setterOut && roomState.wordSetterName ? (
            <span className="block pt-1 text-xs text-slate-400">
              Word Setter (sat out): {roomState.wordSetterName}
            </span>
          ) : null}
        </div>

        <div className="flex items-center justify-between border-t border-white/10 pt-3 text-xs font-semibold">
          <span className="text-slate-300">
            {isFinalRound
              ? "Opening Final Leaderboard"
              : `Starting Round ${roomState.currentRound + 1}`}
          </span>
          <span className="font-mono text-amber-300">
            {remainingMs === 0 ? "Advancing..." : `${remainingSec}s`}
          </span>
        </div>
      </div>

      {ballots.length > 0 ? (
        <div className="surface-card space-y-2 p-5">
          <div className="text-xs font-semibold tracking-wide text-slate-400 uppercase">
            Votes Cast
          </div>
          <ul className="divide-y divide-white/10 text-sm">
            {ballots.map((b) => {
              const selectedIds = Array.isArray(b.selectedPlayerIds)
                ? b.selectedPlayerIds
                : [];
              const correctIds = Array.isArray(b.correctSuspectIds)
                ? b.correctSuspectIds
                : [];
              const targetNames = selectedIds
                .map((id) => roomState.players?.[id]?.displayName ?? id)
                .join(", ");

              return (
                <li
                  key={b.voterId}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <div>
                    <span className="font-semibold text-white">
                      {b.voterName}
                    </span>
                    <span className="text-slate-400"> → </span>
                    <span className="text-slate-200">{targetNames || "—"}</span>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      correctIds.length > 0 ? "text-emerald-300" : "text-rose-400"
                    }`}
                  >
                    {correctIds.length}/{selectedIds.length} Hit
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <div className="surface-card space-y-2 p-5">
        <div className="text-xs font-semibold tracking-wide text-slate-400 uppercase">
          Round Points
        </div>
        <ul className="divide-y divide-white/10 text-sm">
          {activePlayers.map((p) => {
            const earned = pointsMap[p.playerId] ?? 0;
            const isImp = revealedImposterSet.has(p.playerId);
            return (
              <li
                key={p.playerId}
                className="flex items-center justify-between gap-2 py-1.5"
              >
                <span className="font-medium text-white">
                  {p.displayName}{" "}
                  <span
                    className={`text-xs ${
                      isImp ? "text-rose-400" : "text-slate-400"
                    }`}
                  >
                    ({isImp ? "Imposter" : "Crew"})
                  </span>
                </span>
                <span className="text-xs">
                  <span
                    className={
                      earned > 0
                        ? "font-bold text-emerald-300"
                        : "text-slate-400"
                    }
                  >
                    +{earned} pt
                  </span>{" "}
                  <span className="text-slate-500">·</span>{" "}
                  <span className="font-mono font-bold text-slate-200">
                    {p.totalScore} total
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
