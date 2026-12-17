"use client";

import { type FormEvent, useState } from "react";

import { ModalDialog } from "@/components/ModalDialog";
import { computePartyAwards } from "@/lib/awards";
import type { PublicRoomState } from "@/types/game";

const AWARD_TONES = {
  rose: "border-rose-400/35 bg-rose-950/20 text-rose-200",
  emerald: "border-emerald-400/35 bg-emerald-950/20 text-emerald-200",
  amber: "border-amber-400/35 bg-amber-950/20 text-amber-200",
  sky: "border-sky-400/35 bg-sky-950/20 text-sky-200",
} as const;

export interface FeedbackSubmissionResult {
  ok: boolean;
  emailed?: boolean;
  error?: string;
}

interface LeaderboardPanelProps {
  roomState: PublicRoomState;
  uid: string;
  isHost: boolean;
  busy: boolean;
  onPlayMore: () => Promise<void>;
  onSubmitFeedback?: (payload: {
    rating: number;
    review: string;
    faults: string;
    modifications: string;
  }) => Promise<FeedbackSubmissionResult>;
}

export function LeaderboardPanel({
  roomState,
  uid,
  isHost,
  busy,
  onPlayMore,
  onSubmitFeedback,
}: LeaderboardPanelProps) {
  const [rating, setRating] = useState(5);
  const [review, setReview] = useState("");
  const [faults, setFaults] = useState("");
  const [modifications, setModifications] = useState("");
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackError, setFeedbackError] = useState("");
  const [submittedState, setSubmittedState] = useState<{
    gameNumber: number;
    emailed: boolean;
  } | null>(null);
  const [feedbackModalDismissedGame, setFeedbackModalDismissedGame] =
    useState<number>(0);
  const [feedbackModalForcedOpen, setFeedbackModalForcedOpen] = useState(false);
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
  const awards = computePartyAwards(roomState);
  const isFeedbackSubmittedForGame =
    submittedState?.gameNumber === roomState.currentGameNumber;
  const feedbackOpen =
    Boolean(onSubmitFeedback) &&
    (feedbackModalForcedOpen ||
      (feedbackModalDismissedGame !== roomState.currentGameNumber &&
        !isFeedbackSubmittedForGame));

  function closeFeedbackModal() {
    setFeedbackModalDismissedGame(roomState.currentGameNumber);
    setFeedbackModalForcedOpen(false);
  }

  async function handleFeedbackSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onSubmitFeedback || submittingFeedback) return;
    setFeedbackError("");

    if (!review.trim() && !faults.trim() && !modifications.trim()) {
      setFeedbackError(
        "Please enter a review, any fault/bug you noticed, or a modification idea."
      );
      return;
    }

    setSubmittingFeedback(true);
    try {
      const res = await onSubmitFeedback({
        rating,
        review,
        faults,
        modifications,
      });
      if (!res.ok) {
        setFeedbackError(res.error ?? "Could not submit feedback.");
        return;
      }
      setSubmittedState({
        gameNumber: roomState.currentGameNumber,
        emailed: Boolean(res.emailed),
      });
      setFeedbackModalForcedOpen(false);
      setFeedbackModalDismissedGame(roomState.currentGameNumber);
    } finally {
      setSubmittingFeedback(false);
    }
  }

  const playerName = roomState.players?.[uid]?.displayName ?? "Player";
  const mailtoSubject = encodeURIComponent(
    `[Impofind Feedback] Room #${roomState.roomCode} (${rating}/5)`
  );
  const mailtoBody = encodeURIComponent(
    [
      `Room: #${roomState.roomCode} (Game #${roomState.currentGameNumber})`,
      `Player: ${playerName}`,
      `Rating: ${rating}/5`,
      ``,
      `Review:`,
      review || "(none)",
      ``,
      `Faults / Bugs:`,
      faults || "(none)",
      ``,
      `Suggested Modifications:`,
      modifications || "(none)",
    ].join("\n")
  );
  const mailtoHref = `mailto:zssfalconofist@gmail.com?subject=${mailtoSubject}&body=${mailtoBody}`;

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

      {awards.length > 0 ? (
        <div className="surface-card space-y-3 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-white">Party Awards</h2>
            <span className="text-xs text-slate-400">Match Highlights</span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {awards.map((award) => (
              <div
                key={award.id}
                className={`rounded-xl border p-3.5 ${AWARD_TONES[award.tone]}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-white">
                    {award.emoji} {award.title}
                  </span>
                  <span className="rounded-full bg-black/40 px-2 py-0.5 font-mono text-xs text-slate-200">
                    {award.statLabel}
                  </span>
                </div>
                <div className="mt-1.5 text-sm font-semibold">
                  {award.winners.join(", ")}
                </div>
                <div className="mt-0.5 text-xs text-slate-300/80">
                  {award.subtitle}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {history.length > 0 ? (
        <div className="surface-card space-y-2 p-5">
          <div className="text-xs font-semibold tracking-wide text-slate-400">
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

      {onSubmitFeedback ? (
        <div className="surface-card space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white">
                Game Review, Faults &amp; Suggestions
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Share how the match felt, any bugs found, or new ideas.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setFeedbackModalForcedOpen(true)}
              className="wire-btn text-xs"
            >
              {isFeedbackSubmittedForGame ? "Send Another Note" : "Write Review"}
            </button>
          </div>
          {isFeedbackSubmittedForGame ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/20 px-3.5 py-2.5 text-xs text-emerald-200">
              <span>
                {submittedState.emailed
                  ? "Thanks! Your feedback was saved and emailed to the creator."
                  : "Thanks! Your feedback is saved."}
              </span>
              {!submittedState.emailed ? (
                <a
                  href={mailtoHref}
                  className="font-semibold text-amber-300 underline hover:text-amber-200"
                >
                  Also send via Email App
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <ModalDialog
        open={feedbackOpen}
        onClose={closeFeedbackModal}
        title="How Was the Game?"
      >
        <form onSubmit={handleFeedbackSubmit} className="space-y-4">
          <p className="text-xs text-slate-300">
            Share a quick review, any faults you spotted, or modifications you
            want added.
          </p>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-300">
              Rating ({rating}/5)
            </span>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  className={`min-h-11 rounded-xl border text-sm font-bold transition ${
                    rating >= star
                      ? "border-amber-400/70 bg-amber-500/20 text-amber-300"
                      : "border-white/15 bg-white/[0.03] text-slate-400"
                  }`}
                >
                  {star} ★
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="feedback-review"
              className="block text-xs font-medium text-slate-300"
            >
              Review (what worked well?)
            </label>
            <textarea
              id="feedback-review"
              rows={2}
              maxLength={1200}
              placeholder="e.g. Fun rounds, reactions were hilarious..."
              value={review}
              onChange={(e) => setReview(e.target.value)}
              disabled={submittingFeedback}
              className="w-full px-3 py-2 text-base"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="feedback-faults"
              className="block text-xs font-medium text-slate-300"
            >
              Faults or Bugs (anything broken?)
            </label>
            <textarea
              id="feedback-faults"
              rows={2}
              maxLength={1200}
              placeholder="e.g. Screen cutoff, timer issue, or leave blank if none..."
              value={faults}
              onChange={(e) => setFaults(e.target.value)}
              disabled={submittingFeedback}
              className="w-full px-3 py-2 text-base"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="feedback-mods"
              className="block text-xs font-medium text-slate-300"
            >
              Modifications / New Ideas
            </label>
            <textarea
              id="feedback-mods"
              rows={2}
              maxLength={1200}
              placeholder="e.g. Add more word packs or custom timer..."
              value={modifications}
              onChange={(e) => setModifications(e.target.value)}
              disabled={submittingFeedback}
              className="w-full px-3 py-2 text-base"
            />
          </div>

          {feedbackError ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/50 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
            >
              {feedbackError}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="submit"
              disabled={submittingFeedback}
              className="wire-btn wire-btn-primary w-full"
            >
              {submittingFeedback ? "Sending..." : "Send Review & Report"}
            </button>
            <button
              type="button"
              disabled={submittingFeedback}
              onClick={closeFeedbackModal}
              className="wire-btn w-full"
            >
              Skip
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
