"use client";

import { ModalDialog } from "@/components/ModalDialog";

interface RulesDialogProps {
  open: boolean;
  onClose: () => void;
}

export function RulesDialog({ open, onClose }: RulesDialogProps) {
  return (
    <ModalDialog open={open} onClose={onClose} title="How to Play Impofind">
      <div className="space-y-4 text-sm text-slate-300">
        <ol className="space-y-3">
          <li className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="font-semibold text-white">1. Get Your Secret Word</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Everyone receives the same main word, except hidden imposters who
              receive a closely related word. In Manual mode, the host can let
              anyone volunteer, randomize the word setter, or pick a player—and
              optionally have the setter choose the imposters and sit out that
              round. Tap <span className="text-amber-400">Reveal Word</span>{" "}
              anytime while speaking for a private 7-second peek.
            </p>
          </li>
          <li className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="font-semibold text-white">2. Give One Clue</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              In <span className="text-white">Local</span> mode, say one clue aloud
              with no timer. In <span className="text-white">Online</span> mode,
              type one related word or confirm spoken within 45 seconds. Play
              1–5 clue cycles around the circle per round (configurable in
              Settings).
            </p>
          </li>
          <li className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="font-semibold text-white">3. Vote Out the Imposters</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Select 1, 2, or 3 suspects (matching imposter count). Votes stay
              hidden until the timer finishes or everyone locks their ballot.
            </p>
          </li>
          <li className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="font-semibold text-white">4. Scoring &amp; Rounds</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Crew scores <span className="text-emerald-400">+1 pt</span> when the
              imposters are caught; uncaught imposters score{" "}
              <span className="text-rose-400">+1 pt</span>. If an imposter
              disconnects mid-round, everyone gets +1 pt for a Draw.
            </p>
          </li>
        </ol>
      </div>
    </ModalDialog>
  );
}
