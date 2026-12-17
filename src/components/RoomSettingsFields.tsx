"use client";

import { GAME_LIMITS } from "@/lib/config";
import type {
  GameMode,
  ImposterCount,
  ManualImposterMode,
  ManualSetterMode,
  RoomSettings,
  WordSelectionMode,
} from "@/types/game";

interface RoomSettingsFieldsProps {
  settings: RoomSettings;
  disabled: boolean;
  idPrefix: string;
  onChange: (patch: Partial<RoomSettings>) => void;
}

interface ToggleOption<T extends string | number> {
  value: T;
  label: string;
}

interface CheckboxOption<T extends string> {
  value: T;
  label: string;
  description: string;
}

const PLAY_MODE_OPTIONS: ToggleOption<GameMode>[] = [
  { value: "local", label: "In-person" },
  { value: "online", label: "Online" },
];

const WORD_MODE_OPTIONS: ToggleOption<WordSelectionMode>[] = [
  { value: "automatic", label: "Auto" },
  { value: "manual", label: "Custom" },
];

const IMPOSTER_COUNT_OPTIONS: ToggleOption<ImposterCount>[] = [
  { value: 1, label: "1" },
  { value: 2, label: "2" },
  { value: 3, label: "3" },
  { value: "random", label: "Random" },
];

const SETTER_MODE_OPTIONS: CheckboxOption<ManualSetterMode>[] = [
  {
    value: "volunteer",
    label: "Players Volunteer",
    description: "Popup lets anyone volunteer to write the word.",
  },
  {
    value: "random",
    label: "Random Player",
    description: "Automatically picks a word writer each round.",
  },
  {
    value: "host_selects",
    label: "Host Chooses",
    description: "Host assigns who writes the word for the round.",
  },
];

const MANUAL_IMPOSTER_MODE_OPTIONS: CheckboxOption<ManualImposterMode>[] = [
  {
    value: "random",
    label: "Random",
    description: "Imposters chosen automatically (word writer still plays).",
  },
  {
    value: "setter_chooses",
    label: "Word Writer Picks",
    description: "Word writer selects imposters and sits out this round.",
  },
];

function ToggleGroup<T extends string | number>({
  label,
  helperText,
  options,
  value,
  disabled,
  columnsClass,
  onSelect,
}: {
  label: string;
  helperText?: string;
  options: ToggleOption<T>[];
  value: T;
  disabled: boolean;
  columnsClass: string;
  onSelect: (nextValue: T) => void;
}) {
  return (
    <fieldset disabled={disabled} className="space-y-1.5 border-0 p-0">
      <legend className="block text-xs font-medium text-slate-300">
        {label}
      </legend>
      <div className={`grid gap-2 ${columnsClass}`}>
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={String(opt.value)}
              type="button"
              aria-pressed={active}
              disabled={disabled}
              onClick={() => onSelect(opt.value)}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-sm font-semibold transition ${
                active
                  ? "border-amber-400/75 bg-amber-400/20 text-amber-100 shadow-sm"
                  : "border-white/15 bg-black/45 text-slate-400 hover:border-white/30 hover:text-white"
              } disabled:cursor-not-allowed disabled:opacity-60`}
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${
                  active ? "bg-emerald-400" : "bg-white/20"
                }`}
              />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
      {helperText ? (
        <p className="text-xs text-slate-400">{helperText}</p>
      ) : null}
    </fieldset>
  );
}

function CheckboxOptionList<T extends string>({
  legend,
  options,
  value,
  disabled,
  onSelect,
}: {
  legend: string;
  options: CheckboxOption<T>[];
  value: T;
  disabled: boolean;
  onSelect: (nextValue: T) => void;
}) {
  return (
    <fieldset disabled={disabled} className="space-y-2 border-0 p-0">
      <legend className="block text-xs font-semibold text-amber-200">
        {legend}
      </legend>
      <div className="space-y-2">
        {options.map((opt) => {
          const checked = value === opt.value;
          return (
            <label
              key={opt.value}
              className={`flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition ${
                checked
                  ? "border-amber-400/65 bg-amber-400/15 text-white"
                  : "border-white/10 bg-black/40 text-slate-300 hover:border-white/25"
              } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={() => onSelect(opt.value)}
                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-amber-400"
              />
              <span className="min-w-0 flex-1 leading-snug">
                <span className="block text-sm font-semibold">{opt.label}</span>
                <span className="block text-xs text-slate-400">
                  {opt.description}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * Shared game settings controls used in both the Room Settings dialog and
 * the Create Room form.
 */
export function RoomSettingsFields({
  settings,
  disabled,
  idPrefix,
  onChange,
}: RoomSettingsFieldsProps) {
  const speakingCycles = settings.speakingCycles ?? 1;
  const setterMode = settings.manualSetterMode ?? "volunteer";
  const imposterMode = settings.manualImposterMode ?? "random";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <ToggleGroup
          label="Play Mode"
          helperText={
            settings.gameMode === "local"
              ? "In-person: speak aloud, no turn timer."
              : "Online: type clues, 45s per turn."
          }
          options={PLAY_MODE_OPTIONS}
          value={settings.gameMode}
          disabled={disabled}
          columnsClass="grid-cols-2"
          onSelect={(gameMode) => onChange({ gameMode })}
        />

        <ToggleGroup
          label="Word Selection"
          helperText={
            settings.wordSelectionMode === "automatic"
              ? "Auto: built-in curated word pairs."
              : "Custom: a player enters secret words."
          }
          options={WORD_MODE_OPTIONS}
          value={settings.wordSelectionMode}
          disabled={disabled}
          columnsClass="grid-cols-2"
          onSelect={(wordSelectionMode) => onChange({ wordSelectionMode })}
        />
      </div>

      <ToggleGroup
        label="Imposters"
        helperText={
          settings.imposterCount === "random"
            ? "Random automatically picks a valid imposter count each round."
            : undefined
        }
        options={IMPOSTER_COUNT_OPTIONS}
        value={settings.imposterCount}
        disabled={disabled}
        columnsClass="grid-cols-2 sm:grid-cols-4"
        onSelect={(imposterCount) => onChange({ imposterCount })}
      />

      {settings.wordSelectionMode === "manual" ? (
        <div className="grid grid-cols-1 gap-4 rounded-xl border border-amber-500/25 bg-amber-950/15 p-3.5 sm:grid-cols-2">
          <CheckboxOptionList
            legend="Who Writes Words?"
            options={SETTER_MODE_OPTIONS}
            value={setterMode}
            disabled={disabled}
            onSelect={(manualSetterMode) => onChange({ manualSetterMode })}
          />
          <CheckboxOptionList
            legend="Who Picks Imposters?"
            options={MANUAL_IMPOSTER_MODE_OPTIONS}
            value={imposterMode}
            disabled={disabled}
            onSelect={(manualImposterMode) => onChange({ manualImposterMode })}
          />
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="space-y-1.5">
          <label
            htmlFor={`${idPrefix}-rounds`}
            className="block text-xs font-medium text-slate-300"
          >
            Rounds (1–{GAME_LIMITS.MAX_SPEAKING_ROUNDS})
          </label>
          <input
            id={`${idPrefix}-rounds`}
            type="number"
            disabled={disabled}
            min={GAME_LIMITS.MIN_SPEAKING_ROUNDS}
            max={GAME_LIMITS.MAX_SPEAKING_ROUNDS}
            value={settings.speakingRounds}
            onChange={(e) =>
              onChange({ speakingRounds: Number(e.target.value) })
            }
            className="w-full px-3 py-2 text-base"
            required
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor={`${idPrefix}-cycles`}
            className="block text-xs font-medium text-slate-300"
          >
            Clue Cycles / Round (1–{GAME_LIMITS.MAX_SPEAKING_CYCLES})
          </label>
          <input
            id={`${idPrefix}-cycles`}
            type="number"
            aria-describedby={`${idPrefix}-cycles-help`}
            disabled={disabled}
            min={GAME_LIMITS.MIN_SPEAKING_CYCLES}
            max={GAME_LIMITS.MAX_SPEAKING_CYCLES}
            value={speakingCycles}
            onChange={(e) =>
              onChange({ speakingCycles: Number(e.target.value) })
            }
            className="w-full px-3 py-2 text-base"
            required
          />
          <p id={`${idPrefix}-cycles-help`} className="text-xs text-slate-400">
            Turns per player before voting.
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor={`${idPrefix}-vote-sec`}
            className="block text-xs font-medium text-slate-300"
          >
            Voting Timer (sec)
          </label>
          <input
            id={`${idPrefix}-vote-sec`}
            type="number"
            disabled={disabled}
            min={GAME_LIMITS.MIN_VOTING_DURATION_SECONDS}
            max={GAME_LIMITS.MAX_VOTING_DURATION_SECONDS}
            value={settings.votingDurationSeconds}
            onChange={(e) =>
              onChange({ votingDurationSeconds: Number(e.target.value) })
            }
            className="w-full px-3 py-2 text-base"
            required
          />
        </div>
      </div>
    </div>
  );
}
