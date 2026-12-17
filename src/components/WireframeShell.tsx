"use client";

import Link from "next/link";
import { type ReactNode, useState } from "react";

import { RulesDialog } from "@/components/RulesDialog";
import { VortexBackground } from "@/components/VortexBackground";

interface WireframeShellProps {
  centerStatus?: string;
  rightStatus?: string;
  onOpenSettings?: () => void;
  children: ReactNode;
}

export function WireframeShell({
  centerStatus,
  rightStatus,
  onOpenSettings,
  children,
}: WireframeShellProps) {
  const [rulesOpen, setRulesOpen] = useState(false);

  return (
    <div className="relative flex min-h-dvh w-full flex-col bg-black text-slate-50">
      <VortexBackground />

      <header className="relative z-10 w-full border-b border-white/10 bg-black/80 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-6 sm:py-3">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-white no-underline"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-6 w-6 shrink-0"
              fill="none"
              stroke="#fbbf24"
              strokeWidth="1.75"
            >
              <circle cx="12" cy="12" r="9.5" strokeOpacity="0.45" />
              <circle cx="12" cy="12" r="5" strokeOpacity="0.85" />
              <circle cx="12" cy="12" r="1.8" fill="#fbbf24" stroke="none" />
            </svg>
            <span className="text-lg font-extrabold tracking-wider text-white">
              IMPOFIND
            </span>
          </Link>

          {centerStatus ? (
            <div className="hidden items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1 text-xs font-medium text-slate-200 sm:flex">
              <span className="font-mono font-bold tracking-wider text-amber-300">
                {centerStatus}
              </span>
              {rightStatus ? (
                <>
                  <span className="text-white/25">·</span>
                  <span className="text-emerald-400">{rightStatus}</span>
                </>
              ) : null}
            </div>
          ) : null}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              aria-label="How to Play Rules"
              title="Rules"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-white/35 hover:bg-white/10"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-4 w-4 text-amber-400"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
              <span>Rules</span>
            </button>

            {onOpenSettings ? (
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Game Settings"
                title="Settings"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-white/35 hover:bg-white/10"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-4 w-4 text-amber-400"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
                <span>Settings</span>
              </button>
            ) : null}
          </div>
        </div>
        {centerStatus ? (
          <div className="flex items-center justify-center gap-2 border-t border-white/10 bg-white/[0.02] px-3 py-1.5 text-xs font-medium text-slate-200 sm:hidden">
            <span className="font-mono font-bold tracking-wider text-amber-300">
              {centerStatus}
            </span>
            {rightStatus ? (
              <>
                <span className="text-white/25">·</span>
                <span className="text-emerald-400">{rightStatus}</span>
              </>
            ) : null}
          </div>
        ) : null}
      </header>

      <div className="relative z-10 flex flex-1 flex-col">{children}</div>

      <RulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
