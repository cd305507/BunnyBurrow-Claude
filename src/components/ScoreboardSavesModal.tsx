import {
  Check,
  Cloud,
  Crown,
  Edit3,
  FolderOpen,
  LogIn,
  LogOut,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { User } from '../game/account';
import { useState } from 'react';
import {
  CloudSaveSlotMeta,
  FUR_PALETTES,
  FurColorId,
  HudSnapshot,
  LeaderboardEntry,
} from '../game/types';

interface ScoreboardSavesModalProps {
  user: User | null;
  authLoading: boolean;
  initialTab?: 'leaderboard' | 'saves';
  activeSlotId: string;
  cloudSlots: CloudSaveSlotMeta[];
  slotsLoading: boolean;
  leaderboard: LeaderboardEntry[];
  hud: HudSnapshot;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSwitchSlot: (slotId: string) => Promise<void>;
  onCreateSlot: (slotName: string) => Promise<void>;
  onRenameSlot: (slotId: string, newName: string) => Promise<void>;
  onDeleteSlot: (slotId: string) => Promise<void>;
  onClose: () => void;
}

export function ScoreboardSavesModal({
  user,
  authLoading,
  initialTab = 'leaderboard',
  activeSlotId,
  cloudSlots,
  slotsLoading,
  leaderboard,
  hud,
  onSignIn,
  onSignOut,
  onSwitchSlot,
  onCreateSlot,
  onRenameSlot,
  onDeleteSlot,
  onClose,
}: ScoreboardSavesModalProps) {
  const [tab, setTab] = useState<'leaderboard' | 'saves'>(initialTab);
  const [newSlotName, setNewSlotName] = useState('');
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const handleSignInClick = async () => {
    setAuthError(null);
    setBusyAction(true);
    try {
      await onSignIn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Sign-in popup was closed before completing.');
      } else if (msg.includes('popup-blocked')) {
        setAuthError('Your browser blocked the Google sign-in popup. Please allow popups for this site.');
      } else {
        setAuthError(msg.includes('not available') ? 'Sign-in works on the public game at bunnyburrowgame.web.app. Here, your progress saves in this browser.' : (() => {
              const code = (msg.match(/auth\/[a-z-]+/) ?? [''])[0];
              if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found')
                return 'Google sign-in is not switched on for this game yet (' + code + ').';
              if (code === 'auth/unauthorized-domain')
                return 'This web address is not on the allowed list for Google sign-in (' + code + ').';
              return 'Could not complete Google sign-in right now. Please try again.' + (code ? ' (' + code + ')' : '');
            })());
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSlotName.trim();
    if (!trimmed || busyAction) return;
    setBusyAction(true);
    try {
      await onCreateSlot(trimmed);
      setNewSlotName('');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveRename = async (slotId: string) => {
    const trimmed = editingName.trim();
    if (!trimmed || busyAction) {
      setEditingSlotId(null);
      return;
    }
    setBusyAction(true);
    try {
      await onRenameSlot(slotId, trimmed);
      setEditingSlotId(null);
    } finally {
      setBusyAction(false);
    }
  };

  const getFurSwatch = (furId: string) => {
    const palette = FUR_PALETTES[furId as FurColorId];
    return palette ? palette.swatch : FUR_PALETTES.cream.swatch;
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#183828]/40 p-3 sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border-2 border-[#f6c453] bg-[#fcfef9] text-[#1d3526] shadow-2xl">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#efe4c8] bg-[#fffdf5] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 text-[#d97706]" />
            <div>
              <h2 className="font-display text-xl font-bold text-[#1d3526]">
                Valley Scoreboard &amp; Google Saves
              </h2>
              <p className="text-xs font-medium text-[#526d5c]">
                Sign in with Google to sync saved worlds across devices and see live players
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-[#5b7d68] transition-colors hover:bg-[#fef3d6] hover:text-[#1d3526]"
            aria-label="Close scoreboard and saves"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Google Account Bar */}
        <div className="border-b border-[#e5efe9] bg-[#f4fbf7] px-5 py-3">
          {user ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName ?? 'Player'}
                    className="h-10 w-10 rounded-full border-2 border-[#8cd4a1] object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#2da0e8] font-display text-base font-extrabold text-white">
                    {(user.displayName ?? 'B').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-extrabold text-[#1d3526]">
                      {user.displayName ?? 'Bunny Explorer'}
                    </span>
                    <span className="rounded-full bg-[#dff7e7] px-2 py-0.5 text-[10px] font-extrabold text-[#187d3e]">
                      Cloud Synced
                    </span>
                  </div>
                  <p className="truncate text-xs font-medium text-[#4e6f5b]">
                    {user.email} · Active Save: <strong className="text-[#1d3526]">{hud.slotName}</strong>
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={busyAction}
                onClick={() => void onSignOut()}
                className="flex items-center gap-1.5 rounded-xl border border-[#d7e6dd] bg-white px-3 py-1.5 text-xs font-extrabold text-[#476855] transition-colors hover:bg-[#fff1f2] hover:text-[#be123c]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Cloud className="h-5 w-5 text-[#2da0e8]" />
                <div>
                  <p className="text-xs font-extrabold text-[#1d3526]">
                    Save with your Google account
                  </p>
                  <p className="text-[11px] font-medium text-[#4e6f5b]">
                    Keep multiple Bunnyburrow adventures and appear on the live valley scoreboard
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={authLoading || busyAction}
                onClick={() => void handleSignInClick()}
                className="flex items-center gap-2 rounded-2xl bg-[#2da0e8] px-4 py-2 text-xs font-extrabold text-white shadow-md transition-colors hover:bg-[#1e8fd6] disabled:opacity-60"
              >
                <LogIn className="h-4 w-4" />
                <span>{busyAction ? 'Connecting…' : 'Sign In with Google'}</span>
              </button>
            </div>
          )}

          {authError && (
            <p className="mt-2 rounded-xl border border-[#fca5a5] bg-[#fff1f2] px-3 py-1.5 text-xs font-bold text-[#b91c1c]">
              {authError}
            </p>
          )}
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center justify-between gap-2 border-b border-[#e5efe9] px-5 py-2.5">
          <div className="flex items-center gap-1.5 rounded-xl bg-[#ecf8f0] p-1">
            <button
              type="button"
              onClick={() => setTab('leaderboard')}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-extrabold transition-colors ${
                tab === 'leaderboard'
                  ? 'bg-[#f59e0b] text-white shadow-sm'
                  : 'text-[#446952] hover:text-[#1d3526]'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Live Scoreboard</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('saves')}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-extrabold transition-colors ${
                tab === 'saves'
                  ? 'bg-[#2fb85d] text-white shadow-sm'
                  : 'text-[#446952] hover:text-[#1d3526]'
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Saved Adventures ({user ? cloudSlots.length : 1})</span>
            </button>
          </div>

          <div className="hidden items-center gap-2 font-mono text-xs font-extrabold text-[#d97706] sm:flex">
            <span>Your Score: {hud.score} pts</span>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {!user ? (
            <div className="rounded-3xl border-2 border-dashed border-[#b6dfc5] bg-[#f8fdf9] p-6 text-center">
              <Sparkles className="mx-auto h-8 w-8 text-[#28a85a]" />
              <h3 className="mt-2 font-display text-lg font-bold text-[#1d3526]">
                Sign In to Unlock Cloud Saves &amp; Live Players
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#4e6f5b]">
                Your current progress ({hud.score} pts · Level {hud.levelInfo.level} ·{' '}
                {hud.carrots} Carrots · {hud.clovers} Clovers) will automatically carry over
                into your first cloud save slot as soon as you sign in with Google!
              </p>
              <button
                type="button"
                disabled={authLoading || busyAction}
                onClick={() => void handleSignInClick()}
                className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-[#2da0e8] px-5 py-2.5 text-xs font-extrabold text-white shadow-md transition-colors hover:bg-[#1e8fd6]"
              >
                <LogIn className="h-4 w-4" />
                <span>Sign In with Google</span>
              </button>
            </div>
          ) : tab === 'leaderboard' ? (
            <div className="space-y-2.5">
              {leaderboard.length === 0 ? (
                <div className="rounded-2xl border-2 border-[#e3efe7] bg-white p-6 text-center text-xs font-medium text-[#526d5c]">
                  Syncing live valley explorers… Collect carrots, clovers, and complete quests to
                  climb the live board!
                </div>
              ) : (
                leaderboard.map((entry, index) => {
                  const isSelf = entry.uid === user.uid;
                  const rank = index + 1;
                  return (
                    <div
                      key={entry.uid}
                      className={`flex items-center justify-between gap-3 rounded-2xl border-2 px-3.5 py-2.5 transition-colors ${
                        isSelf
                          ? 'border-[#f59e0b] bg-[#fffbeb]'
                          : 'border-[#e3efe7] bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-display text-xs font-extrabold tabular-nums ${
                            rank === 1
                              ? 'bg-[#ffd23f] text-[#593b00]'
                              : rank === 2
                                ? 'bg-[#e2e8f0] text-[#334155]'
                                : rank === 3
                                  ? 'bg-[#f6b888] text-[#5c2805]'
                                  : 'bg-[#eff7f2] text-[#476855]'
                          }`}
                        >
                          {rank === 1 ? <Crown className="h-4 w-4" /> : `#${rank}`}
                        </div>

                        <div className="relative shrink-0">
                          {entry.photoURL ? (
                            <img
                              src={entry.photoURL}
                              alt={entry.displayName}
                              className="h-9 w-9 rounded-full border border-[#d6e8dc] object-cover"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#2fb85d] text-xs font-extrabold text-white">
                              {entry.displayName.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <span
                            title="Bunny Fur"
                            className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white shadow-sm"
                            style={{ backgroundColor: getFurSwatch(entry.furColor) }}
                          />
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-xs font-extrabold text-[#1d3526] sm:text-sm">
                              {entry.displayName}
                            </span>
                            <span className="truncate font-mono text-[10px] font-bold text-[#526d5c]">
                              {entry.accountHandle}
                            </span>
                            {isSelf && (
                              <span className="rounded-md bg-[#fde68a] px-1.5 py-0.5 text-[9px] font-extrabold text-[#92400e]">
                                You
                              </span>
                            )}
                            {entry.isOnline && (
                              <span className="rounded-md bg-[#dcfce7] px-1.5 py-0.5 text-[9px] font-extrabold text-[#166534]">
                                Active
                              </span>
                            )}
                          </div>
                          <p className="truncate text-[11px] font-medium text-[#4e6f5b]">
                            Lv.{entry.level} {entry.levelTitle} · {entry.totalClovers} Clovers ·{' '}
                            {entry.questsCompleted} Goals ·{' '}
                            <span className="text-[#6c8b77]">{entry.activeSlotName}</span>
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <p className="font-mono text-sm font-extrabold text-[#d97706] tabular-nums sm:text-base">
                          {entry.score.toLocaleString()}
                        </p>
                        <p className="text-[10px] font-bold text-[#6c8b77]">pts</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Create New Adventure Slot */}
              <form
                onSubmit={(e) => void handleCreate(e)}
                className="flex flex-wrap items-center gap-2 rounded-2xl border-2 border-[#c8ead5] bg-[#f4fbf6] p-3"
              >
                <input
                  type="text"
                  maxLength={32}
                  value={newSlotName}
                  onChange={(e) => setNewSlotName(e.target.value)}
                  placeholder="New adventure name (e.g. Black Bunny Cozy Run)…"
                  className="min-w-0 w-full flex-1 rounded-xl border border-[#b6dfc5] bg-white px-3 py-2 text-xs font-bold text-[#1d3526] placeholder:text-[#7a9986] focus:border-[#2fb85d] focus:outline-none sm:w-auto sm:min-w-[200px]"
                />
                <button
                  type="submit"
                  disabled={!newSlotName.trim() || busyAction}
                  className="flex items-center gap-1.5 rounded-xl bg-[#2fb85d] px-4 py-2 text-xs font-extrabold text-white shadow-sm transition-colors hover:bg-[#259c4e] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>Start New Adventure</span>
                </button>
              </form>

              {slotsLoading ? (
                <div className="rounded-2xl border-2 border-[#e3efe7] bg-white p-6 text-center text-xs font-medium text-[#526d5c]">
                  Loading your Google saved adventures…
                </div>
              ) : (
                <div className="space-y-2.5">
                  {cloudSlots.map((slot) => {
                    const isCurrent = slot.slotId === activeSlotId;
                    const isEditing = editingSlotId === slot.slotId;
                    return (
                      <div
                        key={slot.slotId}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 p-3.5 transition-colors ${
                          isCurrent
                            ? 'border-[#2fb85d] bg-[#edfff2]'
                            : 'border-[#e3efe7] bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span
                            className="h-8 w-8 shrink-0 rounded-full border-2 border-black/15 shadow-inner"
                            style={{ backgroundColor: getFurSwatch(slot.furColor) }}
                          />
                          <div className="min-w-0 flex-1">
                            {isEditing ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  maxLength={32}
                                  value={editingName}
                                  onChange={(e) => setEditingName(e.target.value)}
                                  className="w-44 rounded-lg border border-[#8cd4a1] bg-white px-2 py-1 text-xs font-bold text-[#1d3526] focus:outline-none"
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  onClick={() => void handleSaveRename(slot.slotId)}
                                  className="rounded-lg bg-[#2fb85d] p-1 text-white hover:bg-[#259c4e]"
                                  aria-label="Save name"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="truncate text-sm font-extrabold text-[#1d3526]">
                                  {slot.slotName}
                                </span>
                                {isCurrent && (
                                  <span className="rounded-full bg-[#2fb85d] px-2 py-0.5 text-[10px] font-extrabold text-white">
                                    Playing Now
                                  </span>
                                )}
                              </div>
                            )}
                            <p className="mt-0.5 text-[11px] font-medium text-[#4e6f5b]">
                              Lv.{slot.level} · {slot.score} pts · {slot.regionName} ·{' '}
                              {slot.carrots} Carrots · {slot.clovers} Clovers ·{' '}
                              {slot.completedQuestsCount} Goals
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSlotId(slot.slotId);
                              setEditingName(slot.slotName);
                            }}
                            className="rounded-xl border border-[#dbeae0] bg-white p-2 text-[#526d5c] transition-colors hover:bg-[#f4fbf7] hover:text-[#1d3526]"
                            title="Rename save"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>

                          {cloudSlots.length > 1 && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => void onDeleteSlot(slot.slotId)}
                              className="rounded-xl border border-[#f7d4d8] bg-white p-2 text-[#d94862] transition-colors hover:bg-[#fff0f3]"
                              title="Delete save slot"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}

                          {!isCurrent && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={async () => {
                                setBusyAction(true);
                                try {
                                  await onSwitchSlot(slot.slotId);
                                  onClose();
                                } finally {
                                  setBusyAction(false);
                                }
                              }}
                              className="rounded-xl bg-[#7c4dff] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition-colors hover:bg-[#6a38f2]"
                            >
                              Jump In
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-[#efe4c8] bg-[#fffdf5] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl bg-[#2da0e8] px-5 py-2 text-xs font-extrabold text-white shadow-md transition-colors hover:bg-[#1e8fd6]"
          >
            Back to Bunnyburrow (L)
          </button>
        </div>
      </div>
    </div>
  );
}
