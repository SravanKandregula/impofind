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
              Most players get the same word, while hidden imposters get a similar
              word. Tap <span className="text-amber-400">Reveal Word</span> anytime
              while speaking for a private 7-second peek. (If Custom Words is on,
              a word writer sets both words and can optionally choose who the
              imposters are while sitting out.)
            </p>
          </li>
          <li className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="font-semibold text-white">2. Give One Clue</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Give one clue without saying the word itself! Say it out loud in{" "}
              <span className="text-white">In-person</span> mode, or type 1 word
              within 45s in <span className="text-white">Online</span> mode. Use
              the emoji buttons to react between turns!
            </p>
          </li>
          <li className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="font-semibold text-white">3. Vote Out the Imposters</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Tap the player(s) you suspect had a different word before time runs
              out. Votes stay hidden until everyone locks in or the timer ends.
            </p>
          </li>
          <li className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="font-semibold text-white">4. Reveal, Points &amp; Awards</div>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Every round ends with a 10-second reveal popup showing the imposter,
              your points (<span className="text-emerald-400">+1 pt</span> if crew
              catches them; <span className="text-rose-400">+1 pt</span> if
              imposter escapes), and a room points bar chart. Fun party awards
              appear on the final leaderboard!
            </p>
          </li>
        </ol>
      </div>
    </ModalDialog>
  );
}
