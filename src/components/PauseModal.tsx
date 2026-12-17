import {
  Backpack,
  Heart,
  LogIn,
  Monitor,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { User } from '../game/account';
import { useState } from 'react';
import { ControlScheme, GameSettings } from '../game/types';

interface PauseModalProps {
  user: User | null;
  slotName: string;
  score: number;
  rescuedCount: number;
  brigadeStartingSquad: number;
  settings: GameSettings;
  deviceLabel: string;
  lastSavedAt: number;
  onUpdateSettings: (next: GameSettings) => void;
  onOpenBackpack: () => void;
  onOpenJournal: () => void;
  onOpenBrigade: () => void;
  onOpenBoard: () => void;
  onRegrowHarvest: () => void;
  onSaveNow: () => void;
  onResetProgress: () => void;
  onClose: () => void;
}

export function PauseModal({
  user,
  slotName,
  score,
  rescuedCount,
  brigadeStartingSquad,
  settings,
  deviceLabel,
  lastSavedAt,
  onUpdateSettings,
  onOpenBackpack,
  onOpenJournal,
  onOpenBrigade,
  onOpenBoard,
  onRegrowHarvest,
  onSaveNow,
  onResetProgress,
  onClose,
}: PauseModalProps) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const handleSave = () => {
    onSaveNow();
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1800);
  };

  const savedLabel = new Date(lastSavedAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const controlOptions: Array<{ id: ControlScheme; label: string }> = [
    { id: 'auto', label: 'Auto' },
    { id: 'touch', label: 'Phone / Touch' },
    { id: 'keyboard', label: 'Computer' },
  ];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#183828]/35 p-4">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border-2 border-[#7ecdf2] bg-[#fcfef9] p-6 text-[#1d3526] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#dcf0e3] pb-4">
          <div>
            <h2 className="font-display text-xl font-bold tracking-tight text-[#1d3526]">
              Bunnyburrow Menu
            </h2>
            <p className="text-xs font-medium text-[#476855]">
              Saves automatically · Last saved {savedLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-[#5b7d68] transition-colors hover:bg-[#e8f5ff] hover:text-[#1d3526]"
            aria-label="Resume game"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Google Cloud Saves & Live Scoreboard Hub (Cleanly housed inside Menu instead of cluttering HUD) */}
        <button
          type="button"
          onClick={onOpenBoard}
          className="mt-4 flex w-full items-center justify-between gap-3 rounded-2xl border-2 border-[#f6c453] bg-[#fffdf2] px-4 py-3 text-left shadow-sm transition-colors hover:bg-[#fef4d1]"
        >
          <div className="flex min-w-0 items-center gap-3">
            {user ? (
              user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName ?? 'Player'}
                  className="h-9 w-9 shrink-0 rounded-full border-2 border-[#8cd4a1] object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2da0e8] text-xs font-extrabold text-white">
                  {(user.displayName ?? 'B').charAt(0).toUpperCase()}
                </span>
              )
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#e8f4ff] text-[#2da0e8]">
                <LogIn className="h-4 w-4" />
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-xs font-extrabold text-[#1d3526]">
                {user
                  ? `${user.displayName ?? 'Bunny Explorer'} · ${slotName}`
                  : 'Google Sign-In · Cloud Saves & Scoreboard'}
              </p>
              <p className="truncate text-[11px] font-medium text-[#526d5c]">
                {user
                  ? `${score.toLocaleString()} pts · Switch saves or view live players`
                  : 'Save multiple worlds to your account & view live players'}
              </p>
            </div>
          </div>
          <Trophy className="h-5 w-5 shrink-0 text-[#d97706]" />
        </button>

        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onOpenBackpack}
            className="flex items-center justify-center gap-1.5 rounded-2xl border-2 border-[#f6ba6f] bg-[#fff9f0] px-3 py-2.5 text-xs font-extrabold text-[#1d3526] transition-colors hover:bg-[#fff0db]"
          >
            <Backpack className="h-4 w-4 text-[#e87917]" />
            <span>Your Backpack</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onRegrowHarvest();
              onClose();
            }}
            className="flex items-center justify-center gap-1.5 rounded-2xl border-2 border-[#94dbac] bg-[#edfff2] px-3 py-2.5 text-xs font-extrabold text-[#166534] transition-colors hover:bg-[#dcfbe5]"
          >
            <Sparkles className="h-4 w-4 text-[#28a85a]" />
            <span>Regrow Harvest</span>
          </button>

          <button
            type="button"
            onClick={onOpenJournal}
            className="flex items-center justify-center gap-1.5 rounded-2xl border-2 border-[#f5a7c0] bg-[#fff5f8] px-3 py-2.5 text-xs font-extrabold text-[#a81c4e] transition-colors hover:bg-[#ffe8f0]"
          >
            <Heart className="h-4 w-4 fill-[#ec4880] text-[#ec4880]" />
            <span>Lost Bunnies ({rescuedCount}/24)</span>
          </button>

          <button
            type="button"
            onClick={onOpenBrigade}
            className="flex items-center justify-center gap-1.5 rounded-2xl border-2 border-[#c6b2ff] bg-[#f5f2ff] px-3 py-2.5 text-xs font-extrabold text-[#5b2be0] transition-colors hover:bg-[#ebe4ff]"
          >
            <Users className="h-4 w-4 text-[#7c4dff]" />
            <span>Brigade ({brigadeStartingSquad})</span>
          </button>
        </div>

        <div className="mt-4 space-y-3.5">
          {/* Controls Mode */}
          <div className="rounded-2xl border-2 border-[#dceee3] bg-white px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {deviceLabel.includes('Phone') ? (
                  <Smartphone className="h-4 w-4 text-[#2da0e8]" />
                ) : (
                  <Monitor className="h-4 w-4 text-[#2da0e8]" />
                )}
                <span className="text-xs font-extrabold">Controls Mode</span>
              </div>
              <span className="text-[11px] font-semibold text-[#476855]">
                Detected: {deviceLabel.split(' ')[0]}
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-1.5 rounded-xl bg-[#ecf8f0] p-1">
              {controlOptions.map((opt) => {
                const active = settings.controlScheme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, controlScheme: opt.id })}
                    className={`rounded-lg py-1.5 text-xs font-extrabold transition-colors ${
                      active
                        ? 'bg-[#2da0e8] text-white shadow-sm'
                        : 'text-[#446952] hover:bg-white/80'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Audio Toggles */}
          <div className="flex items-center justify-between rounded-2xl border-2 border-[#dceee3] bg-white px-4 py-3">
            <div className="flex items-center gap-2.5">
              {settings.soundEnabled ? (
                <Volume2 className="h-4 w-4 text-[#28a85a]" />
              ) : (
                <VolumeX className="h-4 w-4 text-[#6c8b77]" />
              )}
              <span className="text-xs font-extrabold">Game Audio</span>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ ...settings, soundEnabled: !settings.soundEnabled })
              }
              className={`rounded-xl px-3.5 py-1 text-xs font-extrabold transition-colors ${
                settings.soundEnabled
                  ? 'bg-[#2fb85d] text-white'
                  : 'bg-[#e9f2ec] text-[#557562]'
              }`}
            >
              {settings.soundEnabled ? 'On' : 'Muted'}
            </button>
          </div>

          <div className="flex items-center justify-between rounded-2xl border-2 border-[#dceee3] bg-white px-4 py-3">
            <span className="text-xs font-extrabold">Countryside Birdsong</span>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ ...settings, ambienceEnabled: !settings.ambienceEnabled })
              }
              className={`rounded-xl px-3.5 py-1 text-xs font-extrabold transition-colors ${
                settings.ambienceEnabled
                  ? 'bg-[#2fb85d] text-white'
                  : 'bg-[#e9f2ec] text-[#557562]'
              }`}
            >
              {settings.ambienceEnabled ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex items-center justify-between rounded-2xl border-2 border-[#dceee3] bg-white px-4 py-3">
            <span className="text-xs font-extrabold">Soft Glow</span>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ ...settings, glowEnabled: settings.glowEnabled === false })
              }
              className={`rounded-xl px-3.5 py-1 text-xs font-extrabold transition-colors ${
                settings.glowEnabled !== false
                  ? 'bg-[#2fb85d] text-white'
                  : 'bg-[#e9f2ec] text-[#557562]'
              }`}
            >
              {settings.glowEnabled !== false ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-2xl border-2 border-[#dceee3] bg-white px-4 py-3">
            <span className="text-xs font-extrabold">Grass Detail</span>
            <div className="flex gap-1">
              {(['light', 'balanced', 'best'] as const).map((q) => {
                const cur = settings.grassQuality ?? ((window.matchMedia?.('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 600) ? 'light' : 'balanced');
                return (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, grassQuality: q })}
                    className={`rounded-xl px-2.5 py-1 text-xs font-extrabold capitalize transition-colors ${cur === q ? 'bg-[#2fb85d] text-white' : 'bg-[#e9f2ec] text-[#557562]'}`}
                  >
                    {q}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-2xl border-2 border-[#dceee3] bg-white px-4 py-3">
            <span className="text-xs font-extrabold">Swaying Grass</span>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ ...settings, swayingGrassEnabled: settings.swayingGrassEnabled === false })
              }
              className={`rounded-xl px-3.5 py-1 text-xs font-extrabold transition-colors ${
                settings.swayingGrassEnabled !== false
                  ? 'bg-[#2fb85d] text-white'
                  : 'bg-[#e9f2ec] text-[#557562]'
              }`}
            >
              {settings.swayingGrassEnabled !== false ? 'On' : 'Off'}
            </button>
          </div>

          {/* Volume Slider */}
          <div className="rounded-2xl border-2 border-[#dceee3] bg-white px-4 py-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-extrabold">Volume</span>
              <span className="font-mono font-extrabold text-[#1b7fb8] tabular-nums">
                {Math.round(settings.volume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.volume}
              onChange={(e) =>
                onUpdateSettings({ ...settings, volume: Number(e.target.value) })
              }
              className="mt-2 w-full accent-[#2da0e8]"
            />
          </div>

          {/* Camera Sensitivity */}
          <div className="rounded-2xl border-2 border-[#dceee3] bg-white px-4 py-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-extrabold">Camera Look Sensitivity</span>
              <span className="font-mono font-extrabold text-[#1b7fb8] tabular-nums">
                {settings.mouseSensitivity.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={2.0}
              step={0.1}
              value={settings.mouseSensitivity}
              onChange={(e) =>
                onUpdateSettings({ ...settings, mouseSensitivity: Number(e.target.value) })
              }
              className="mt-2 w-full accent-[#2da0e8]"
            />
          </div>
        </div>

        {/* Actions */}
        <div className="mt-5 flex flex-col gap-2.5 border-t border-[#dcf0e3] pt-4">
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={handleSave}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl border-2 border-[#a4dfba] bg-white px-4 py-2.5 text-xs font-extrabold text-[#1d3526] transition-colors hover:bg-[#edfff2]"
            >
              <Save className="h-4 w-4 text-[#28a85a]" />
              <span>{justSaved ? 'Saved!' : 'Save Progress'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-2xl bg-[#2da0e8] px-4 py-2.5 text-xs font-extrabold text-white shadow-md transition-colors hover:bg-[#1e8fd6]"
            >
              Resume Game
            </button>
          </div>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold text-[#d94862] transition-colors hover:bg-[#fff0f3]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Current Adventure</span>
            </button>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-2xl border-2 border-[#fca5a5] bg-[#fff1f2] px-3 py-2">
              <span className="text-xs font-bold text-[#b91c1c]">
                Erase XP, carrots &amp; discoveries in this slot?
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onResetProgress();
                    setConfirmReset(false);
                    onClose();
                  }}
                  className="rounded-lg bg-[#e11d48] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#be123c]"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-[#1d3526] hover:bg-[#f3f4f6]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
