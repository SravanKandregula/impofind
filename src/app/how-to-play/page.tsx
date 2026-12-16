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
              <div className="font-semibold text-white">1. Get Your Secret Word</div>
              <p className="mt-1 text-xs text-slate-400">
                Crewmates share the same main word; imposters get a closely
                related word. Tap Reveal Word for a 7-second peek anytime while
                speaking.
              </p>
            </li>
            <li className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="font-semibold text-white">2. Give One Clue</div>
              <p className="mt-1 text-xs text-slate-400">
                Speak aloud in Local mode (no timer) or type one word / confirm
                spoken within 45 seconds in Online mode.
              </p>
            </li>
            <li className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="font-semibold text-white">3. Vote &amp; Score</div>
              <p className="mt-1 text-xs text-slate-400">
                Pick suspected imposters before the voting timer closes. Caught
                imposters give crew +1 pt; escaped imposters earn +1 pt.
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
