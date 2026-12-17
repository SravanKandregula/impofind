"use client";

import { useEffect, useRef, useState } from "react";

import { ModalDialog } from "@/components/ModalDialog";
import { GAME_LIMITS } from "@/lib/config";
import type {
  GameMode,
  ImposterCount,
  ManualImposterMode,
  ManualSetterMode,
  RoomSettings,
  WordSelectionMode,
} from "@/types/game";

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  settings: RoomSettings;
  editable: boolean;
  busy?: boolean;
  onSave: (nextSettings: RoomSettings) => void | Promise<void>;
  onCloseRoom?: () => Promise<void>;
}

export function SettingsDialog({
  open,
  onClose,
  settings,
  editable,
  busy = false,
  onSave,
  onCloseRoom,
}: SettingsDialogProps) {
  const [draft, setDraft] = useState<RoomSettings>(settings);
  const [confirmClose, setConfirmClose] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDraft(settings);
      setConfirmClose(false);
    }
    wasOpenRef.current = open;
  }, [open, settings]);

  const current: RoomSettings = {
    ...(editable ? draft : settings),
    speakingCycles: (editable ? draft : settings).speakingCycles ?? 1,
    manualImposterMode: (editable ? draft : settings).manualImposterMode ?? "random",
    manualSetterMode: (editable ? draft : settings).manualSetterMode ?? "volunteer",
  };

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        setDraft(settings);
        setConfirmClose(false);
        onClose();
      }}
      title="Game Settings"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="modal-mode" className="block text-xs font-medium text-slate-300">
              Play Mode
            </label>
            <select
              id="modal-mode"
              disabled={!editable || busy}
              value={current.gameMode}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  gameMode: e.target.value as GameMode,
                })
              }
              className="w-full px-3 py-2 text-sm"
            >
              <option value="local">In-person (speak aloud, no timer)</option>
              <option value="online">Online (type clues, 45s timer)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="modal-imposters" className="block text-xs font-medium text-slate-300">
              Imposters
            </label>
            <select
              id="modal-imposters"
              disabled={!editable || busy}
              value={current.imposterCount}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  imposterCount: Number(e.target.value) as ImposterCount,
                })
              }
              className="w-full px-3 py-2 text-sm"
            >
              <option value={1}>1 Imposter</option>
              <option value={2}>2 Imposters</option>
              <option value={3}>3 Imposters</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="modal-rounds" className="block text-xs font-medium text-slate-300">
              Rounds (1–{GAME_LIMITS.MAX_SPEAKING_ROUNDS})
            </label>
            <input
              id="modal-rounds"
              type="number"
              disabled={!editable || busy}
              min={GAME_LIMITS.MIN_SPEAKING_ROUNDS}
              max={GAME_LIMITS.MAX_SPEAKING_ROUNDS}
              value={current.speakingRounds}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  speakingRounds: Number(e.target.value),
                })
              }
              className="w-full px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="modal-cycles" className="block text-xs font-medium text-slate-300">
              Clue Cycles / Round (1–{GAME_LIMITS.MAX_SPEAKING_CYCLES})
            </label>
            <input
              id="modal-cycles"
              type="number"
              aria-describedby="modal-cycles-help"
              disabled={!editable || busy}
              min={GAME_LIMITS.MIN_SPEAKING_CYCLES}
              max={GAME_LIMITS.MAX_SPEAKING_CYCLES}
              value={current.speakingCycles ?? 1}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  speakingCycles: Number(e.target.value),
                })
              }
              className="w-full px-3 py-2 text-sm"
            />
            <p id="modal-cycles-help" className="text-xs text-slate-400">
              How many times everyone speaks before voting.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="modal-vote-sec" className="block text-xs font-medium text-slate-300">
              Voting Timer (sec)
            </label>
            <input
              id="modal-vote-sec"
              type="number"
              disabled={!editable || busy}
              min={GAME_LIMITS.MIN_VOTING_DURATION_SECONDS}
              max={GAME_LIMITS.MAX_VOTING_DURATION_SECONDS}
              value={current.votingDurationSeconds}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  votingDurationSeconds: Number(e.target.value),
                })
              }
              className="w-full px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="modal-word-mode" className="block text-xs font-medium text-slate-300">
              Word Selection
            </label>
            <select
              id="modal-word-mode"
              disabled={!editable || busy}
              value={current.wordSelectionMode}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  wordSelectionMode: e.target.value as WordSelectionMode,
                })
              }
              className="w-full px-3 py-2 text-sm"
            >
              <option value="automatic">Built-in Words (Auto)</option>
              <option value="manual">Custom Words (Player writes)</option>
            </select>
          </div>
        </div>

        {current.wordSelectionMode === "manual" ? (
          <div className="grid grid-cols-1 gap-3.5 rounded-xl border border-amber-500/25 bg-amber-950/15 p-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="modal-setter-mode" className="block text-xs font-medium text-amber-200">
                Who Writes Words?
              </label>
              <select
                id="modal-setter-mode"
                disabled={!editable || busy}
                value={current.manualSetterMode ?? "volunteer"}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    manualSetterMode: e.target.value as ManualSetterMode,
                  })
                }
                className="w-full px-3 py-2 text-sm"
              >
                <option value="volunteer">Players Volunteer (Popup)</option>
                <option value="random">Random Player Each Round</option>
                <option value="host_selects">Host Chooses Player</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="modal-imposter-mode" className="block text-xs font-medium text-amber-200">
                Who Picks Imposters?
              </label>
              <select
                id="modal-imposter-mode"
                aria-describedby="modal-imposter-help"
                disabled={!editable || busy}
                value={current.manualImposterMode ?? "random"}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    manualImposterMode: e.target.value as ManualImposterMode,
                  })
                }
                className="w-full px-3 py-2 text-sm"
              >
                <option value="random">Random (Writer Plays)</option>
                <option value="setter_chooses">Word Writer Picks (Sits Out)</option>
              </select>
              <p id="modal-imposter-help" className="text-xs text-slate-400">
                If writer picks imposters, they watch this round without playing.
              </p>
            </div>
          </div>
        ) : null}

        {!editable ? (
          <p className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-400">
            Only the host can edit settings while in Lobby.
          </p>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              void Promise.resolve(
                onSave({
                  ...draft,
                  speakingCycles: draft.speakingCycles ?? 1,
                  manualImposterMode: draft.manualImposterMode ?? "random",
                  manualSetterMode: draft.manualSetterMode ?? "volunteer",
                  onlineTurnDurationSeconds:
                    GAME_LIMITS.ONLINE_SPEAKING_DURATION_SECONDS,
                })
              ).then(() => onClose());
            }}
            className="wire-btn wire-btn-primary w-full"
          >
            {busy ? "Saving..." : "Apply Settings"}
          </button>
        )}

        {onCloseRoom ? (
          <div className="border-t border-white/10 pt-3">
            {!confirmClose ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmClose(true)}
                className="wire-btn wire-btn-danger w-full"
              >
                Close Room for Everyone
              </button>
            ) : (
              <div className="space-y-2 rounded-xl border border-rose-500/40 bg-rose-950/20 p-3">
                <p className="text-xs text-rose-300">
                  Close this room now? The room code will be permanently deactivated.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void onCloseRoom().then(() => {
                        setConfirmClose(false);
                        onClose();
                      });
                    }}
                    className="wire-btn wire-btn-danger"
                  >
                    Confirm Close
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmClose(false)}
                    className="wire-btn"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </ModalDialog>
  );
}
