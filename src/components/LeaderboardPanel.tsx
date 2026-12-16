"use client";

import type { PublicRoomState } from "@/types/game";

interface LeaderboardPanelProps {
  roomState: PublicRoomState;
  uid: string;
  isHost: boolean;
  busy: boolean;
  onPlayMore: () => Promise<void>;
}

export function LeaderboardPanel({
  roomState,
  uid,
  isHost,
  busy,
  onPlayMore,
}: LeaderboardPanelProps) {
  const rankedPlayers = Object.values(roomState.players ?? {})
    .filter((p) => !p.isKicked && p.isActiveInGame)
    .sort((a, b) => {
      if (b.totalScore !== a.totalScore) {
        return b.totalScore - a.totalScore;
      }
      return a.joinedAt - b.joinedAt;
    });

  const history = Array.isArray(roomState.roundHistory)
    ? roomState.roundHistory
    : [];

  let currentRank = 1;

  return (
    <div className="space-y-4">
      <div className="surface-card space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <h1 className="text-lg font-bold text-white">Final Leaderboard</h1>
          <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
            Game #{roomState.currentGameNumber} Complete
          </span>
        </div>

        <ol className="divide-y divide-white/10 text-sm">
          {rankedPlayers.map((player, index) => {
            if (index > 0) {
              const prev = rankedPlayers[index - 1];
              if (prev && prev.totalScore !== player.totalScore) {
                currentRank = index + 1;
              }
            }
            const next = rankedPlayers[index + 1];
            const prev = index > 0 ? rankedPlayers[index - 1] : null;
            const tied =
              (prev && prev.totalScore === player.totalScore) ||
              (next && next.totalScore === player.totalScore);

            return (
              <li
                key={player.playerId}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <span className="font-semibold text-white">
                  <span className="mr-2 font-mono text-amber-300">
                    #{currentRank}
                    {tied ? " (TIE)" : ""}
                  </span>
                  {player.displayName}
                  {player.playerId === uid ? " (You)" : ""}
                </span>
                <span className="font-mono font-bold text-white">
                  {player.totalScore} pts
                </span>
              </li>
            );
          })}
        </ol>

        {isHost ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void onPlayMore()}
            className="wire-btn wire-btn-primary w-full"
          >
            {busy ? "Returning to Lobby..." : "Play More (Keep Session Scores)"}
          </button>
        ) : (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-xs text-slate-300">
            Waiting for host to start another game or close the room.
          </div>
        )}
      </div>

      {history.length > 0 ? (
        <div className="surface-card space-y-2 p-5">
          <div className="text-xs font-semibold tracking-wide text-slate-400 uppercase">
            Round Summary
          </div>
          <ul className="divide-y divide-white/10 text-xs">
            {history.map((r) => {
              const impNames = Array.isArray(r.revealedImposterNames)
                ? r.revealedImposterNames
                : [];
              return (
                <li
                  key={r.roundNumber}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <span className="font-semibold text-white">
                    R{r.roundNumber}: {r.mainWord} / {r.imposterWord}
                  </span>
                  <span className="text-slate-400">
                    Imposter: {impNames.join(", ") || "—"}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
