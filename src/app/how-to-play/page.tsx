import Link from "next/link";

import { WireframeShell } from "@/components/WireframeShell";

export default function HowToPlayPage() {
  return (
    <WireframeShell centerStatus="How to Play">
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 py-8">
        <div className="surface-card space-y-5 p-6">
          <h1 className="text-2xl font-bold text-white">How to Play Impofind</h1>
          <ol className="space-y-3 text-sm text-slate-300">
            <li className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="font-semibold text-white">1. Join &amp; Get Your Word</div>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Play with 4+ friends using a 6-letter room code. Most players share
                the same secret word while hidden imposters get a similar word. Tap
                Reveal Word anytime while speaking for a private 7-second peek.
              </p>
            </li>
            <li className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="font-semibold text-white">2. Give One Clue &amp; React</div>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Say one clue aloud in In-person mode or type 1 word within 45s in
                Online mode (for 1–5 cycles per round). Everyone can tap emoji
                reactions between turns!
              </p>
            </li>
            <li className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="font-semibold text-white">3. Vote, Reveal &amp; Awards</div>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Vote for who seems suspicious. Caught imposters give Crew +1 pt;
                escaped imposters earn +1 pt. Each round ends with a 10s reveal
                popup and points bar graph, plus party awards on the final
                leaderboard!
              </p>
            </li>
          </ol>
          <Link href="/" className="wire-btn wire-btn-primary w-full sm:w-auto">
            Back to Home
          </Link>
        </div>
      </main>
    </WireframeShell>
  );
}
