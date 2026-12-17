"use client";

import { useEffect, useRef, useState } from "react";

import { ModalDialog } from "@/components/ModalDialog";
import { RoomSettingsFields } from "@/components/RoomSettingsFields";
import { GAME_LIMITS } from "@/lib/config";
import type { RoomSettings } from "@/types/game";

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
        <RoomSettingsFields
          settings={current}
          disabled={!editable || busy}
          idPrefix="modal"
          onChange={(patch) => setDraft({ ...draft, ...patch })}
        />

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
