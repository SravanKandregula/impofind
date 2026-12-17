"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";

import { ModalDialog } from "@/components/ModalDialog";
import { triggerCountdownAlert } from "@/lib/alerts";
import { GAME_LIMITS } from "@/lib/config";
import { getEffectiveRoundImposterCount } from "@/lib/roundParticipants";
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
  onAutoStartRound?: () => Promise<void>;
}

export function WordSelectionPanel({
  roomState,
  uid,
  isHost,
  busy,
  onWordAction,
  onAssignWords,
  onAutoStartRound,
}: WordSelectionPanelProps) {
  const [mainWord, setMainWord] = useState("");
  const [relatedWord, setRelatedWord] = useState("");
  const [selectedSetterId, setSelectedSetterId] = useState("");
  const [selectedImposterIds, setSelectedImposterIds] = useState<string[]>([]);
  const [dismissedVolunteerKey, setDismissedVolunteerKey] = useState("");
  const [dismissedCountdownKey, setDismissedCountdownKey] = useState("");
  const [countdownNowMs, setCountdownNowMs] = useState<number>(() => Date.now());
  const autoStartPingRef = useRef<string>("");
  const lastAlertStepRef = useRef<string>("");

  const selectionKey = `${roomState.currentGameNumber}_${roomState.currentRound}`;
  const roundKey = `${selectionKey}_${roomState.wordSetterId ?? ""}`;
  useEffect(() => {
    setSelectedSetterId("");
    setSelectedImposterIds([]);
  }, [roundKey]);

  const roundStartDeadline = roomState.roundStartDeadline ?? null;
  const isActiveMember =
    Boolean(roomState.players?.[uid]) && !roomState.players?.[uid]?.isKicked;

  useEffect(() => {
    if (roomState.phase !== "WORD_ASSIGNMENT" || roundStartDeadline == null) {
      return;
    }

    setCountdownNowMs(Date.now());
    const interval = window.setInterval(() => {
      const currentNow = Date.now();
      setCountdownNowMs(currentNow);

      const remMs = Math.max(0, roundStartDeadline - currentNow);
      if (remMs > 0) {
        const step = Math.min(
          GAME_LIMITS.ROUND_START_COUNTDOWN_SECONDS,
          Math.max(1, Math.ceil(remMs / 1000))
        );
        const alertKey = `${selectionKey}:${step}`;
        if (lastAlertStepRef.current !== alertKey) {
          lastAlertStepRef.current = alertKey;
          triggerCountdownAlert(step);
        }
      } else if (isActiveMember) {
        const slot = Math.floor(currentNow / 1200);
        const pingKey = `${selectionKey}:${slot}`;
        if (autoStartPingRef.current !== pingKey) {
          autoStartPingRef.current = pingKey;
          void (onAutoStartRound ? onAutoStartRound() : onAssignWords());
        }
      }
    }, 100);

    // Trigger immediate alert on initial step 3 when entering countdown
    const initialRemMs = Math.max(0, roundStartDeadline - Date.now());
    if (initialRemMs > 0) {
      const initialStep = Math.min(
        GAME_LIMITS.ROUND_START_COUNTDOWN_SECONDS,
        Math.max(1, Math.ceil(initialRemMs / 1000))
      );
      const alertKey = `${selectionKey}:${initialStep}`;
      if (lastAlertStepRef.current !== alertKey) {
        lastAlertStepRef.current = alertKey;
        triggerCountdownAlert(initialStep);
      }
    }

    return () => {
      window.clearInterval(interval);
    };
  }, [
    isActiveMember,
    onAssignWords,
    onAutoStartRound,
    roomState.phase,
    roundStartDeadline,
    selectionKey,
  ]);

  const isManual = roomState.settings.wordSelectionMode === "manual";
  const manualSetterMode = roomState.settings.manualSetterMode ?? "volunteer";
  const manualImposterMode = roomState.settings.manualImposterMode ?? "random";
  const setterChoosesImposters =
    isManual && manualImposterMode === "setter_chooses";
  const isSetter = Boolean(roomState.wordSetterId) && roomState.wordSetterId === uid;

  if (roomState.phase === "WORD_ASSIGNMENT") {
    const hasAutoCountdown = roundStartDeadline != null;
    const remCountdownMs = hasAutoCountdown
      ? Math.max(0, roundStartDeadline - countdownNowMs)
      : 0;
    const countdownStep = hasAutoCountdown
      ? Math.min(
          GAME_LIMITS.ROUND_START_COUNTDOWN_SECONDS,
          Math.max(1, Math.ceil(remCountdownMs / 1000))
        )
      : 0;
    const countdownPopupOpen =
      hasAutoCountdown && dismissedCountdownKey !== selectionKey;

    return (
      <div className="surface-card space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-bold text-white">
            Words Ready · Round {roomState.currentRound} of{" "}
            {roomState.settings.speakingRounds}
          </h1>
          <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
            {hasAutoCountdown
              ? remCountdownMs === 0
                ? "Starting..."
                : `Starting in ${countdownStep}s`
              : "Locked In"}
          </span>
        </div>
        {isSetter && setterChoosesImposters ? (
          <div className="rounded-xl border border-amber-400/40 bg-amber-950/25 px-4 py-3 text-sm font-semibold text-amber-200">
            🤫 Shuuuuuuuu... don&apos;t reveal the imposter!
          </div>
        ) : null}
        {setterChoosesImposters && roomState.wordSetterName ? (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-xs text-slate-300">
            Word Setter (out this round):{" "}
            <span className="font-semibold text-amber-300">
              {roomState.wordSetterName}
            </span>
          </div>
        ) : null}
        <p className="text-sm text-slate-400">
          {hasAutoCountdown
            ? remCountdownMs === 0
              ? "Dealing secret words and launching round..."
              : `Auto-starting round in ${countdownStep}...`
            : isHost
              ? setterChoosesImposters
                ? "Send secret words to playing players (word setter sits out this round) and start speaking."
                : "Assign secret words randomly and begin the speaking round."
              : "Waiting for the host to deal secret words..."}
        </p>
        {!hasAutoCountdown && isHost ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void onAssignWords()}
            className="wire-btn wire-btn-primary w-full"
          >
            {busy ? "Starting Round..." : "Deal Secret Words & Start Round"}
          </button>
        ) : null}

        <ModalDialog
          open={countdownPopupOpen}
          onClose={() => setDismissedCountdownKey(selectionKey)}
          title={`Round ${roomState.currentRound} Starting!`}
          dialogClassName="countdown-warn-dialog"
          headerClassName="border-white/25"
        >
          <div className="space-y-4 py-2 text-center">
            <div className="text-xs font-semibold text-amber-300">
              ⚠️ Words Locked — Get Ready!
            </div>
            <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full border-2 border-white bg-amber-500/15 font-mono text-5xl font-extrabold text-amber-300">
              {remCountdownMs === 0 ? "GO" : countdownStep}
            </div>
            <p className="text-xs text-slate-300">
              {isSetter && setterChoosesImposters
                ? "🤫 Shuuuuuuuu... don't reveal the imposter!"
                : "Game starts automatically — no host tap needed."}
            </p>
          </div>
        </ModalDialog>
      </div>
    );
  }

  const hasSetter = Boolean(roomState.wordSetterId);
  const hostName =
    roomState.players?.[roomState.hostPlayerId]?.displayName ?? "the host";
  const activePlayer = roomState.players?.[uid];
  const activePlayers = Object.values(roomState.players ?? {})
    .filter((p) => !p.isKicked && p.isActiveInGame)
    .sort((a, b) => a.joinedAt - b.joinedAt);
  const imposterCandidates = activePlayers.filter((p) => p.playerId !== uid);
  const neededImposters = getEffectiveRoundImposterCount(roomState);
  const canVolunteer =
    Boolean(activePlayer) &&
    !activePlayer?.isKicked &&
    Boolean(activePlayer?.isActiveInGame);
  const showVolunteerPopup =
    roomState.phase === "WORD_SELECTION" &&
    isManual &&
    manualSetterMode === "volunteer" &&
    !hasSetter &&
    canVolunteer &&
    dismissedVolunteerKey !== selectionKey;

  function toggleChosenImposter(playerId: string) {
    if (busy) return;
    setSelectedImposterIds((prev) => {
      if (prev.includes(playerId)) {
        return prev.filter((id) => id !== playerId);
      }
      if (prev.length >= neededImposters) {
        return [...prev.slice(1), playerId];
      }
      return [...prev, playerId];
    });
  }

  async function handleManualSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (setterChoosesImposters && selectedImposterIds.length !== neededImposters) {
      return;
    }
    const ok = await onWordAction(
      {
        action: "submit_manual_words",
        mainWord,
        relatedWord,
        ...(setterChoosesImposters ? { imposterIds: selectedImposterIds } : {}),
      },
      "Words submitted."
    );
    if (ok) {
      setMainWord("");
      setRelatedWord("");
      setSelectedImposterIds([]);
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
            manualSetterMode === "host_selects" ? (
              <div className="space-y-3">
                <p className="text-sm text-slate-400">
                  {isHost
                    ? setterChoosesImposters
                      ? "Choose this round's word setter (they pick the words & imposters, and sit out this round)."
                      : "Choose which active player will set this round's secret words."
                    : `Waiting for ${hostName} to select this round's word setter...`}
                </p>
                {isHost ? (
                  <>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {activePlayers.map((player) => {
                        const selected = selectedSetterId === player.playerId;
                        return (
                          <button
                            key={player.playerId}
                            type="button"
                            disabled={busy}
                            onClick={() => setSelectedSetterId(player.playerId)}
                            className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                              selected
                                ? "border-amber-400 bg-amber-500/15 font-semibold text-amber-200"
                                : "border-white/10 bg-white/[0.03] text-slate-200 hover:border-white/25"
                            }`}
                          >
                            <span>
                              {player.displayName}
                              {player.playerId === uid ? " (You)" : ""}
                            </span>
                            {selected ? (
                              <span className="text-xs text-amber-300">Selected</span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      disabled={busy || !selectedSetterId}
                      onClick={() =>
                        void onWordAction(
                          {
                            action: "select_setter",
                            targetPlayerId: selectedSetterId,
                          },
                          "Word setter assigned."
                        )
                      }
                      className="wire-btn wire-btn-primary w-full"
                    >
                      {busy ? "Assigning..." : "Assign Word Setter"}
                    </button>
                  </>
                ) : null}
              </div>
            ) : manualSetterMode === "random" ? (
              <div className="space-y-3">
                <p className="text-sm text-slate-400">
                  {isHost
                    ? "Pick a random active player as this round's word setter."
                    : "Assigning a random word setter for this round..."}
                </p>
                {isHost ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onWordAction(
                        { action: "assign_random_setter" },
                        "Random word setter assigned."
                      )
                    }
                    className="wire-btn wire-btn-primary w-full"
                  >
                    {busy ? "Picking..." : "Pick Random Word Setter"}
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-slate-400">
                  {setterChoosesImposters
                    ? "Volunteer to choose the secret words & imposters for this round (you sit out this round)."
                    : "Volunteer to choose the secret words for this round (you still play normally!)."}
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
            )
          ) : isSetter ? (
            <form onSubmit={handleManualSubmit} className="space-y-4">
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 px-3.5 py-2 text-xs text-emerald-300">
                {setterChoosesImposters
                  ? `You are the word setter (sitting out this round). Enter both words and select ${neededImposters} imposter${neededImposters === 1 ? "" : "s"}.`
                  : "You are the word setter. Your entries clear right after you submit."}
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="manual-main-word"
                  className="block text-xs font-medium text-slate-300"
                >
                  Crew Word <span className="text-slate-400">(most players get this)</span>
                </label>
                <input
                  id="manual-main-word"
                  type="text"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  maxLength={GAME_LIMITS.MAX_CUSTOM_WORD_LENGTH}
                  placeholder="e.g. OCEAN"
                  value={mainWord}
                  onChange={(e) => setMainWord(e.target.value)}
                  disabled={busy}
                  className="w-full px-3.5 py-2.5 text-base"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="manual-related-word"
                  className="block text-xs font-medium text-slate-300"
                >
                  Imposter Word <span className="text-slate-400">(similar word for imposter)</span>
                </label>
                <input
                  id="manual-related-word"
                  type="text"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="done"
                  maxLength={GAME_LIMITS.MAX_CUSTOM_WORD_LENGTH}
                  placeholder="e.g. BEACH"
                  value={relatedWord}
                  onChange={(e) => setRelatedWord(e.target.value)}
                  disabled={busy}
                  className="w-full px-3.5 py-2.5 text-base"
                  required
                />
              </div>

              {setterChoosesImposters ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-amber-400/45 bg-amber-950/25 px-3.5 py-2.5 text-sm font-semibold text-amber-200">
                    🤫 Shuuuuuuuu... don&apos;t reveal the imposter!
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-medium text-slate-300">
                      <span>
                        Select {neededImposters} Imposter
                        {neededImposters === 1 ? "" : "s"}
                      </span>
                      <span className="font-mono text-amber-300">
                        {selectedImposterIds.length} / {neededImposters}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {imposterCandidates.map((player) => {
                        const picked = selectedImposterIds.includes(player.playerId);
                        return (
                          <button
                            key={player.playerId}
                            type="button"
                            disabled={busy}
                            onClick={() => toggleChosenImposter(player.playerId)}
                            className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                              picked
                                ? "border-rose-400 bg-rose-950/35 font-semibold text-rose-200"
                                : "border-white/10 bg-white/[0.03] text-slate-200 hover:border-white/25"
                            }`}
                          >
                            <span>{player.displayName}</span>
                            {picked ? (
                              <span className="text-xs text-rose-300">Imposter</span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : null}

              <button
                type="submit"
                disabled={
                  busy ||
                  (setterChoosesImposters &&
                    selectedImposterIds.length !== neededImposters)
                }
                className="wire-btn wire-btn-primary w-full"
              >
                {busy
                  ? "Submitting..."
                  : setterChoosesImposters
                    ? "Submit Words & Imposters"
                    : "Submit Word Pair"}
              </button>
            </form>
          ) : (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-slate-200">
              <span className="font-semibold text-amber-300">
                {roomState.wordSetterName}
              </span>{" "}
              {setterChoosesImposters
                ? "is entering secret words & choosing imposters (and sits out this round)..."
                : "is entering this round's secret words..."}
            </div>
          )}

          {isHost ? (
            <div className="grid grid-cols-1 gap-2 border-t border-white/10 pt-3 sm:grid-cols-2">
              {hasSetter ? (
                manualSetterMode === "random" ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onWordAction(
                        { action: "assign_random_setter" },
                        "Re-rolled random word setter."
                      )
                    }
                    className="wire-btn w-full"
                  >
                    Re-roll Random Setter
                  </button>
                ) : (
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
                    {manualSetterMode === "host_selects"
                      ? "Change Setter"
                      : "Reset Setter"}
                  </button>
                )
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

          <ModalDialog
            open={showVolunteerPopup}
            onClose={() => setDismissedVolunteerKey(selectionKey)}
            title={`Round ${roomState.currentRound} · Volunteer as Word Setter`}
          >
            <div className="space-y-4">
              <p className="text-sm text-slate-300">
                {setterChoosesImposters
                  ? "Be the Word Setter for this round! You will choose both secret words and pick the imposter(s), and sit out of speaking and voting this round."
                  : "Be the Word Setter for this round! You will enter both secret words and still play normally."}
              </p>
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    void onWordAction(
                      { action: "volunteer_setter" },
                      "You are this round's word setter."
                    );
                  }}
                  className="wire-btn wire-btn-primary w-full"
                >
                  {busy ? "Claiming..." : "Volunteer as Word Setter"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setDismissedVolunteerKey(selectionKey)}
                  className="wire-btn w-full"
                >
                  Let Someone Else Set
                </button>
              </div>
            </div>
          </ModalDialog>
        </div>
      )}
    </div>
  );
}
