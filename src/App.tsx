import type { BurrowSave } from './game/burrow/burrowData';
import type { User } from './game/account';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { BackpackModal } from './components/BackpackModal';
import { BottomBar } from './components/BottomBar';
import { BunnyBrigadeModal } from './components/BunnyBrigadeModal';
import { BurrowModal } from './components/burrow/BurrowModal';
import { FurnitureShopModal } from './components/FurnitureShopModal';
import { FishingModal } from './components/fishing/FishingModal';
import { FishingClock } from './components/fishing/FishingClock';
import { fishingDebug, type FishingChange, type FishingSave } from './game/fishing/fishingData';

if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('fishdebug')) fishingDebug.enabled = true;
import { CostumeUnlockToast } from './components/CostumeUnlockToast';
import { CustomizeModal } from './components/CustomizeModal';
import { GardenModal } from './components/GardenModal';
import { JournalModal } from './components/JournalModal';
import { MerchantCartModal } from './components/MerchantCartModal';
import { MiniMap } from './components/MiniMap';
import { NpcChatCard } from './components/NpcChatCard';
import { OrderBoardModal } from './components/OrderBoardModal';
import { PauseModal } from './components/PauseModal';
import { ScoreboardSavesModal } from './components/ScoreboardSavesModal';
import { ToastFeed } from './components/ToastFeed';
import type { HudLayout } from './components/TopHud';
import { TopHud } from './components/TopHud';
import { TouchControls } from './components/TouchControls';
import { VillageProjectsModal } from './components/VillageProjectsModal';
import { WorldMapModal } from './components/WorldMapModal';
import { auth, onAuthStateChanged, signInWithGoogle, signOutGoogle } from './game/account';
import {
  deleteCloudSaveSlot,
  ensureUserProfile,
  listCloudSaveSlots,
  saveSlotToCloud,
  setActiveCloudSlotId,
  subscribeLeaderboard,
  syncLeaderboardEntry,
} from './game/cloudSync';
import { resolveTouchControlsEnabled, useDeviceInfo } from './game/device';
import { BunnyburrowEngine, mountBunnyburrowEngine } from './game/engine';
import { isFullSunflowerGarden } from './game/garden';
import { createDefaultSave, loadSaveData, saveGameData } from './game/storage';
import {
  ActiveNpcChat,
  BrigadeUpgrades,
  BunnyAppearance,
  CloudSaveSlotMeta,
  CostumeUnlockEvent,
  CountrysideOrder,
  GameSettings,
  GardenSeedId,
  HudSnapshot,
  HudToast,
  LeaderboardEntry,
  SaveData,
  VillageProjectId,
  WorldEventKind,
  getLevelInfo,
} from './game/types';
import { WORLD_LAYOUT, getRegionAt } from './game/worldData';
import { MerchantTradeOffer } from './game/worldEvents';

type ActiveModal =
  | 'none'
  | 'map'
  | 'customize'
  | 'pause'
  | 'backpack'
  | 'board'
  | 'journal'
  | 'brigade'
  | 'orders'
  | 'projects'
  | 'merchant'
  | 'garden'
  | 'seed_shop'
  | 'burrow'
  | 'furniture_shop'
  | 'fishing';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BunnyburrowEngine | null>(null);

  const initialSaveRef = useRef(loadSaveData());
  const [appearance, setAppearance] = useState<BunnyAppearance>(
    initialSaveRef.current.appearance,
  );
  const [settings, setSettings] = useState<GameSettings>(initialSaveRef.current.settings);
  const [activeModal, setActiveModal] = useState<ActiveModal>('none');
  const [selectedGardenPatchId, setSelectedGardenPatchId] = useState<number | null>(null);
  const [fishingTarget, setFishingTarget] = useState<string>(() => (fishingDebug.enabled && new URLSearchParams(window.location.search).get('openfishing')) || 'pond');
  const [contextLost, setContextLost] = useState(false);
  const [doorFading, setDoorFading] = useState(false);
  const [activeToast, setActiveToast] = useState<HudToast | null>(null);
  // Alerts live in one lane just below the HUD: beside the left cards on wide screens,
  // or as a full-width strip under the whole HUD on phones — never on top of anything.
  const [hudLayout, setHudLayout] = useState<HudLayout | null>(null);
  const handleHudLayout = useCallback((l: HudLayout) => {
    setHudLayout((prev) =>
      prev &&
      Math.abs(prev.leftRight - l.leftRight) < 1 &&
      Math.abs(prev.leftBottom - l.leftBottom) < 1 &&
      Math.abs(prev.rightBottom - l.rightBottom) < 1 &&
      Math.abs(prev.rightLeft - l.rightLeft) < 1
        ? prev
        : l,
    );
  }, []);
  const alertLaneStyle = useMemo<React.CSSProperties>(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const gap = 10;
    if (!hudLayout) return { top: 120, left: 12, right: 12 };
    const besideWidth = vw - hudLayout.leftRight - gap - 16;
    if (vw >= 640 && besideWidth >= 300) {
      return { top: hudLayout.rightBottom + gap, left: hudLayout.leftRight + gap, right: 16 };
    }
    return { top: Math.max(hudLayout.leftBottom, hudLayout.rightBottom) + gap, left: 12, right: 12 };
  }, [hudLayout]);
  const [activeCostumeUnlock, setActiveCostumeUnlock] = useState<CostumeUnlockEvent | null>(null);
  const [activeNpcChat, setActiveNpcChat] = useState<ActiveNpcChat | null>(null);

  // Firebase Auth, Multi-Save Slots, & Live Scoreboard
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [cloudSlots, setCloudSlots] = useState<CloudSaveSlotMeta[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  const userRef = useRef<User | null>(null);
  const profileReadyRef = useRef<boolean>(false);
  const cloudSyncTimerRef = useRef<number | null>(null);
  const lastRegionNameRef = useRef<string>(
    getRegionAt(initialSaveRef.current.playerPos.x, initialSaveRef.current.playerPos.z).name,
  );

  const deviceInfo = useDeviceInfo();
  const isTouchMode = resolveTouchControlsEnabled(settings.controlScheme, deviceInfo);

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    slotId: initialSaveRef.current.slotId,
    slotName: initialSaveRef.current.slotName,
    playerPos: initialSaveRef.current.playerPos,
    playerYaw: initialSaveRef.current.playerYaw,
    cameraYaw: initialSaveRef.current.cameraYaw,
    region: getRegionAt(initialSaveRef.current.playerPos.x, initialSaveRef.current.playerPos.z).id,
    regionName: getRegionAt(initialSaveRef.current.playerPos.x, initialSaveRef.current.playerPos.z).name,
    currentInteriorId: null,
    currentInteriorName: null,
    score: initialSaveRef.current.score,
    levelInfo: getLevelInfo(
      initialSaveRef.current.xp,
      initialSaveRef.current.rescuedBabies.length,
    ),
    totalXp: initialSaveRef.current.xp,
    carrots: initialSaveRef.current.carrots,
    goldenCarrots: initialSaveRef.current.goldenCarrots,
    clovers: initialSaveRef.current.clovers,
    berries: initialSaveRef.current.berries,
    mushrooms: initialSaveRef.current.mushrooms,
    ordersCompleted: initialSaveRef.current.ordersCompleted,
    trialsCompleted: initialSaveRef.current.trialsCompleted,
    collectedIds: initialSaveRef.current.collectedIds,
    collectedCount: initialSaveRef.current.collectedIds.length,
    totalCollectibles: WORLD_LAYOUT.collectibles.length,
    discoveredLandmarks: initialSaveRef.current.discoveredLandmarks,
    completedQuests: initialSaveRef.current.completedQuests,
    befriendedNpcs: initialSaveRef.current.befriendedNpcs,
    npcPositions: [],
    rescuedBabies: initialSaveRef.current.rescuedBabies,
    babyMapStates: [],
    unlockedCostumes: initialSaveRef.current.unlockedCostumes,
    builtProjects: initialSaveRef.current.builtProjects,
    brigadeUpgrades: initialSaveRef.current.brigadeUpgrades,
    garden: initialSaveRef.current.garden,
    sunflowerBrigadeBonus: isFullSunflowerGarden(initialSaveRef.current.garden, Date.now()),
    hideAndSeekWins: initialSaveRef.current.hideAndSeekWins,
    eventsCompleted: initialSaveRef.current.eventsCompleted,
    brigadeBestScore: initialSaveRef.current.brigadeBestScore,
    brigadeStartingSquad:
      2 +
      initialSaveRef.current.rescuedBabies.length +
      initialSaveRef.current.brigadeUpgrades.recruits * 2 +
      (isFullSunflowerGarden(initialSaveRef.current.garden, Date.now()) ? 1 : 0),
    exploredCells: initialSaveRef.current.exploredCells,
    trailPoints: initialSaveRef.current.trailPoints,
    activeOrder: initialSaveRef.current.activeOrder,
    bestTrialTimes: initialSaveRef.current.bestTrialTimes,
    activeTrial: null,
    activeHideAndSeek: null,
    activeWorldEvent: null,
    nextEventInSec: 90,
    trackedGoal: null,
    nearbyInteractable: null,
    isSprinting: false,
    isAirborne: false,
    isPointerLocked: false,
    lastSavedAt: initialSaveRef.current.lastSavedAt,
  }));

  const pushSaveToCloudNow = useCallback(
    async (u: User, save: SaveData, regionName: string) => {
      try {
        if (!profileReadyRef.current) {
          await ensureUserProfile(u);
          profileReadyRef.current = true;
        }
        await saveSlotToCloud(u.uid, save, regionName);
        await syncLeaderboardEntry(u, save, true);
        setCloudSlots((prev) => {
          const exists = prev.some((s) => s.slotId === save.slotId);
          const updatedMeta: CloudSaveSlotMeta = {
            slotId: save.slotId,
            slotName: save.slotName,
            score: save.score,
            level: save.level,
            xp: save.xp,
            regionName,
            carrots: save.carrots,
            clovers: save.clovers,
            completedQuestsCount: save.completedQuests.length,
            furColor: save.appearance.furColor,
            updatedAtMs: Date.now(),
            saveData: save,
          };
          if (!exists) return [updatedMeta, ...prev];
          return prev
            .map((s) => (s.slotId === save.slotId ? updatedMeta : s))
            .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        });
      } catch {
        // Handled cleanly via local storage fallback and error logging
      }
    },
    [],
  );

  // Mount Three.js Engine
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = mountBunnyburrowEngine(mount, initialSaveRef.current, {
      onHudUpdate: (snapshot) => {
        lastRegionNameRef.current = snapshot.regionName;
        setHud(snapshot);
      },
      onToast: (toast) => {
        const isMilestone =
          toast.kind === 'level' ||
          toast.kind === 'discovery' ||
          toast.kind === 'quest' ||
          toast.kind === 'trial' ||
          toast.kind === 'rescue';
        setActiveToast((prev) => {
          const prevMilestone =
            prev &&
            (prev.kind === 'level' ||
              prev.kind === 'discovery' ||
              prev.kind === 'quest' ||
              prev.kind === 'trial' ||
              prev.kind === 'rescue');
          if (prevMilestone && !isMilestone) {
            return prev;
          }
          return toast;
        });
      },
      onShortcut: (action) => {
        if (action === 'seed_shop') {
          setSelectedGardenPatchId(null);
        }
        setActiveModal((current) => (current === action ? 'none' : action));
      },
      onOpenFishing: (target) => {
        setFishingTarget(target);
        setActiveModal('fishing');
      },
      onOpenGardenPatch: (patchId) => {
        setSelectedGardenPatchId(patchId);
        setActiveModal('garden');
      },
      onContextLost: (lost) => {
        setContextLost(lost);
      },
      onDoorTransition: (fadingOut) => {
        setDoorFading(fadingOut);
      },
      onNpcChat: (chat) => {
        setActiveNpcChat(chat);
      },
      onCostumeUnlock: (event) => {
        setActiveToast(null);
        setActiveCostumeUnlock(event);
      },
      onSaveChange: (save, regionName, immediate) => {
        lastRegionNameRef.current = regionName;
        const currentUser = userRef.current;
        if (!currentUser || !profileReadyRef.current) return;

        if (immediate) {
          if (cloudSyncTimerRef.current !== null) {
            window.clearTimeout(cloudSyncTimerRef.current);
            cloudSyncTimerRef.current = null;
          }
          void pushSaveToCloudNow(currentUser, save, regionName);
          return;
        }

        if (cloudSyncTimerRef.current === null) {
          cloudSyncTimerRef.current = window.setTimeout(() => {
            cloudSyncTimerRef.current = null;
            const u = userRef.current;
            const latest = engineRef.current?.getSaveData();
            if (u && profileReadyRef.current && latest) {
              void pushSaveToCloudNow(u, latest, lastRegionNameRef.current);
            }
          }, 15000);
        }
      },
    });
    engineRef.current = engine;
    if (fishingDebug.enabled && new URLSearchParams(window.location.search).get('openfishing')) window.setTimeout(() => setActiveModal('fishing'), 600);

    return () => {
      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
        cloudSyncTimerRef.current = null;
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, [pushSaveToCloudNow]);

  // Firebase Auth & Live Scoreboard Subscription
  useEffect(() => {
    let unsubLeaderboard: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (nextUser) => {
      userRef.current = nextUser;
      profileReadyRef.current = false;
      setUser(nextUser);
      setAuthLoading(false);

      if (unsubLeaderboard) {
        unsubLeaderboard();
        unsubLeaderboard = null;
      }

      if (!nextUser) {
        setCloudSlots([]);
        setLeaderboard([]);
        return;
      }

      unsubLeaderboard = subscribeLeaderboard(
        (entries) => setLeaderboard(entries),
        () => {},
      );

      setSlotsLoading(true);
      try {
        const preferredSlotId = await ensureUserProfile(nextUser);
        profileReadyRef.current = true;
        const slots = await listCloudSaveSlots(nextUser.uid);
        const localNow = engineRef.current?.getSaveData() ?? initialSaveRef.current;
        const localRegion = getRegionAt(localNow.playerPos.x, localNow.playerPos.z).name;

        if (slots.length === 0) {
          await saveSlotToCloud(nextUser.uid, localNow, localRegion);
          await syncLeaderboardEntry(nextUser, localNow, true);
          const refreshed = await listCloudSaveSlots(nextUser.uid);
          setCloudSlots(refreshed);
        } else {
          const preferred =
            slots.find((s) => s.slotId === preferredSlotId) ?? slots[0];
          const shouldKeepLocal =
            localNow.slotId === preferred.slotId &&
            localNow.score > preferred.score &&
            localNow.lastSavedAt > preferred.updatedAtMs;

          if (shouldKeepLocal) {
            await saveSlotToCloud(nextUser.uid, localNow, localRegion);
            await syncLeaderboardEntry(nextUser, localNow, true);
            const refreshed = await listCloudSaveSlots(nextUser.uid);
            setCloudSlots(refreshed);
          } else {
            setCloudSlots(slots);
            engineRef.current?.loadSave(preferred.saveData);
            saveGameData(preferred.saveData);
            setAppearance(preferred.saveData.appearance);
            setSettings(preferred.saveData.settings);
            await syncLeaderboardEntry(nextUser, preferred.saveData, true);
          }
        }
      } catch {
        // Gracefully fall back to local storage if network is temporarily unavailable
      } finally {
        setSlotsLoading(false);
      }
    });

    return () => {
      unsubAuth();
      if (unsubLeaderboard) unsubLeaderboard();
    };
  }, []);

  // Pause movement physics when a modal is open
  useEffect(() => {
    engineRef.current?.setPaused(activeModal !== 'none');
    if (activeModal !== 'none') {
      setActiveNpcChat(null);
    }
  }, [activeModal]);

  // Auto-expire single HUD toast cleanly
  useEffect(() => {
    if (!activeToast) return;
    const isMilestone =
      activeToast.kind === 'level' ||
      activeToast.kind === 'discovery' ||
      activeToast.kind === 'quest' ||
      activeToast.kind === 'trial' ||
      activeToast.kind === 'rescue';
    const ttl = activeToast.kind === 'rescue' ? 3200 : isMilestone ? 2600 : 1400;
    const timer = window.setTimeout(() => {
      setActiveToast(null);
    }, ttl);
    return () => clearTimeout(timer);
  }, [activeToast]);

  // Auto-expire costume unlock celebration banner cleanly
  useEffect(() => {
    if (!activeCostumeUnlock) return;
    const timer = window.setTimeout(() => {
      setActiveCostumeUnlock(null);
    }, 7000);
    return () => clearTimeout(timer);
  }, [activeCostumeUnlock]);

  const handleChangeAppearance = (next: BunnyAppearance) => {
    setAppearance(next);
    engineRef.current?.setAppearance(next);
  };

  const handleWearUnlockedCostume = (next: BunnyAppearance) => {
    handleChangeAppearance(next);
    setActiveCostumeUnlock(null);
  };

  const handleChangeSettings = (next: GameSettings) => {
    setSettings(next);
    engineRef.current?.setSettings(next);
  };

  const handleSaveNow = () => {
    engineRef.current?.saveNow();
    const u = userRef.current;
    const current = engineRef.current?.getSaveData();
    if (u && current) {
      void pushSaveToCloudNow(u, current, lastRegionNameRef.current);
    }
  };

  const handleResetProgress = () => {
    if (!engineRef.current) return;
    const fresh = engineRef.current.resetProgress();
    setAppearance(fresh.appearance);
    setSettings(fresh.settings);
    setActiveToast(null);
    setActiveCostumeUnlock(null);
    const u = userRef.current;
    if (u) {
      void pushSaveToCloudNow(u, fresh, 'Cloverfield Village');
    }
  };

  const handleRegrowHarvest = () => {
    const count = engineRef.current?.regrowCountryside() ?? 0;
    if (count > 0) {
      setActiveToast({
        id: `regrow_${Date.now()}`,
        kind: 'clover',
        title: 'Countryside Harvest Regrown!',
        subtitle: `${count} fresh carrots, berries, mushrooms & clovers sprouted!`,
        createdAt: Date.now(),
      });
    } else {
      setActiveToast({
        id: `regrow_full_${Date.now()}`,
        kind: 'info',
        title: 'Fields Are Already Full!',
        subtitle: 'Explore the 5 regions to gather glowing treasures.',
        createdAt: Date.now(),
      });
    }
  };

  const handleSignIn = async () => {
    await signInWithGoogle();
  };

  const handleSignOut = async () => {
    const u = userRef.current;
    const latest = engineRef.current?.getSaveData();
    if (u && latest) {
      try {
        await saveSlotToCloud(u.uid, latest, lastRegionNameRef.current);
        await syncLeaderboardEntry(u, latest, false);
      } catch {
        // Ignore network errors during sign-out
      }
    }
    await signOutGoogle();
  };

  const handleSwitchSlot = async (slotId: string) => {
    const u = userRef.current;
    if (!u) return;
    const current = engineRef.current?.getSaveData();
    if (current) {
      await saveSlotToCloud(u.uid, current, lastRegionNameRef.current);
    }
    const target = cloudSlots.find((s) => s.slotId === slotId);
    if (!target) return;

    await setActiveCloudSlotId(u.uid, slotId);
    engineRef.current?.loadSave(target.saveData);
    saveGameData(target.saveData);
    setAppearance(target.saveData.appearance);
    setSettings(target.saveData.settings);
    await syncLeaderboardEntry(u, target.saveData, true);
    const refreshed = await listCloudSaveSlots(u.uid);
    setCloudSlots(refreshed);
  };

  const handleCreateSlot = async (slotName: string) => {
    const u = userRef.current;
    if (!u) return;
    const current = engineRef.current?.getSaveData();
    if (current) {
      await saveSlotToCloud(u.uid, current, lastRegionNameRef.current);
    }
    const newSlotId = `slot_${Date.now().toString(36)}`;
    const freshSave = createDefaultSave(newSlotId, slotName.trim().slice(0, 40));
    await setActiveCloudSlotId(u.uid, newSlotId);
    await saveSlotToCloud(u.uid, freshSave, 'Cloverfield Village');
    engineRef.current?.loadSave(freshSave);
    saveGameData(freshSave);
    setAppearance(freshSave.appearance);
    setSettings(freshSave.settings);
    await syncLeaderboardEntry(u, freshSave, true);
    const refreshed = await listCloudSaveSlots(u.uid);
    setCloudSlots(refreshed);
  };

  const handleRenameSlot = async (slotId: string, newName: string) => {
    const u = userRef.current;
    if (!u) return;
    const clean = newName.trim().slice(0, 40);
    if (!clean) return;
    const current = engineRef.current?.getSaveData();
    if (current && current.slotId === slotId) {
      const updated = { ...current, slotName: clean };
      engineRef.current?.loadSave(updated);
      saveGameData(updated);
      await saveSlotToCloud(u.uid, updated, lastRegionNameRef.current);
      await syncLeaderboardEntry(u, updated, true);
    } else {
      const target = cloudSlots.find((s) => s.slotId === slotId);
      if (target) {
        const updated = { ...target.saveData, slotName: clean };
        await saveSlotToCloud(u.uid, updated, target.regionName);
      }
    }
    const refreshed = await listCloudSaveSlots(u.uid);
    setCloudSlots(refreshed);
  };

  const handleDeleteSlot = async (slotId: string) => {
    const u = userRef.current;
    if (!u || cloudSlots.length <= 1) return;
    await deleteCloudSaveSlot(u.uid, slotId);
    const remaining = await listCloudSaveSlots(u.uid);
    setCloudSlots(remaining);
    if (hud.slotId === slotId && remaining.length > 0) {
      const fallback = remaining[0];
      await setActiveCloudSlotId(u.uid, fallback.slotId);
      engineRef.current?.loadSave(fallback.saveData);
      saveGameData(fallback.saveData);
      setAppearance(fallback.saveData.appearance);
      setSettings(fallback.saveData.settings);
      await syncLeaderboardEntry(u, fallback.saveData, true);
    }
  };

  const handleTouchMove = useCallback((x: number, y: number, sprint: boolean) => {
    engineRef.current?.setVirtualMove(x, y, sprint);
  }, []);

  const handleTouchJump = useCallback(() => {
    engineRef.current?.triggerJump();
  }, []);

  const handleTouchSqueak = useCallback(() => {
    engineRef.current?.triggerSqueak();
  }, []);

  const handleTouchInteract = useCallback(() => {
    engineRef.current?.triggerInteract();
  }, []);

  const returnToBurrowRef = useRef(false);
  const getSaveForBurrow = useCallback(() => engineRef.current!.getSaveData(), []);
  const commitBurrow = useCallback(
    (next: BurrowSave, cost?: { carrots?: number; golden?: number; xp?: number }) => engineRef.current?.commitBurrow(next, cost) ?? false,
    [],
  );

  const commitFishing = useCallback(
    (next: FishingSave, change?: FishingChange) => engineRef.current?.commitFishing(next, change) ?? false,
    [],
  );

  const handleFinishBrigadeRun = useCallback(
    (scoreEarned: number, xpEarned: number, bonusCarrots: number, bossesBeaten = 0) => {
      engineRef.current?.recordBrigadeResult(scoreEarned, xpEarned, bonusCarrots, bossesBeaten);
    },
    [],
  );

  const handleBuyBrigadeUpgrade = useCallback((key: keyof BrigadeUpgrades) => {
    return engineRef.current?.buyBrigadeUpgrade(key) ?? false;
  }, []);

  const handleBuildProject = useCallback((projectId: VillageProjectId) => {
    return engineRef.current?.buildVillageProject(projectId) ?? false;
  }, []);

  const handleStartHideAndSeek = useCallback(() => {
    return engineRef.current?.startHideAndSeek() ?? false;
  }, []);

  const handleCancelHideAndSeek = useCallback(() => {
    engineRef.current?.cancelHideAndSeek();
  }, []);

  const handleTriggerWorldEvent = useCallback((kind?: WorldEventKind) => {
    engineRef.current?.triggerWorldEvent(kind);
  }, []);

  const handleExecuteMerchantTrade = useCallback((offer: MerchantTradeOffer) => {
    return engineRef.current?.executeMerchantTrade(offer) ?? false;
  }, []);

  const handleDeliverOrder = useCallback((order: CountrysideOrder) => {
    return engineRef.current?.deliverOrder(order) ?? false;
  }, []);

  const handleDeliverAllReady = useCallback(() => {
    return engineRef.current?.deliverAllReadyOrders() ?? { count: 0, xp: 0, score: 0 };
  }, []);

  const handleTrackOrder = useCallback((order: CountrysideOrder) => {
    engineRef.current?.selectActiveOrder(order);
  }, []);

  const handlePlantGardenSeed = useCallback((patchId: number, seedId: GardenSeedId) => {
    return engineRef.current?.plantGardenSeed(patchId, seedId) ?? false;
  }, []);

  const handleBuyGardenSeed = useCallback((seedId: GardenSeedId, qty = 1) => {
    return engineRef.current?.buyGardenSeed(seedId, qty) ?? false;
  }, []);

  const handleUnlockGardenPatches = useCallback(() => {
    return engineRef.current?.unlockGardenPatches() ?? false;
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#a7dcf2]">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={canvasMountRef} className="h-full w-full" />

      {/* Smooth warm fade overlay when stepping through cottage/burrow doors */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-35 bg-[#fff8e6] transition-opacity duration-300 ${
          doorFading ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Fallback message if WebGL context is temporarily lost */}
      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#e9f7ee] p-6 text-center text-[#1d3526]">
          <div className="max-w-sm rounded-3xl border-2 border-[#8cd4a1] bg-white p-6 shadow-xl">
            <h1 className="font-display text-xl font-bold">Restoring Countryside View</h1>
            <p className="mt-2 text-xs text-[#4b6855]">
              Your graphics context was paused by the browser. Bunnyburrow will resume
              automatically in a moment.
            </p>
          </div>
        </div>
      )}

      {/* Semantic HUD Overlay */}
      <TopHud
        hud={hud}
        isTouchMode={isTouchMode}
        user={user}
        onOpenBackpack={() => setActiveModal((m) => (m === 'backpack' ? 'none' : 'backpack'))}
        onOpenJournal={() => setActiveModal((m) => (m === 'journal' ? 'none' : 'journal'))}
        onOpenMap={() => setActiveModal((m) => (m === 'map' ? 'none' : 'map'))}
        onOpenProjects={() => setActiveModal((m) => (m === 'projects' ? 'none' : 'projects'))}
        onOpenCustomize={() =>
          setActiveModal((m) => (m === 'customize' ? 'none' : 'customize'))
        }
        onOpenPause={() => setActiveModal((m) => (m === 'pause' ? 'none' : 'pause'))}
        onTrackGoal={(goalId) => engineRef.current?.setTrackedGoal(goalId)}
        onLayout={handleHudLayout}
      />

      {/* Desktop radar & keyboard bar OR Mobile touch thumbstick & buttons */}
      {isTouchMode ? (
        activeModal === 'none' && (
          <TouchControls
            hud={hud}
            onMove={handleTouchMove}
            onJump={handleTouchJump}
            onInteract={handleTouchInteract}
          />
        )
      ) : (
        <>
          {!hud.currentInteriorId && (
            <MiniMap hud={hud} onOpenFullMap={() => setActiveModal('map')} />
          )}
          <BottomBar
            hud={hud}
            onSqueak={handleTouchSqueak}
            onInteract={handleTouchInteract}
          />
        </>
      )}

      {!activeCostumeUnlock && activeModal === 'none' && (
        <ToastFeed toast={activeToast} laneStyle={alertLaneStyle} />
      )}

      {activeModal === 'none' && activeCostumeUnlock && (
        <CostumeUnlockToast
          event={activeCostumeUnlock}
          appearance={appearance}
          onWearNow={handleWearUnlockedCostume}
          onDismiss={() => setActiveCostumeUnlock(null)}
          laneStyle={alertLaneStyle}
        />
      )}

      {activeModal === 'none' && activeNpcChat && (
        <NpcChatCard
          chat={activeNpcChat}
          isTouchMode={isTouchMode}
          canPlayHideAndSeek={hud.rescuedBabies.length >= 3 && !hud.activeHideAndSeek}
          onPlayHideAndSeek={() => {
            setActiveNpcChat(null);
            handleStartHideAndSeek();
          }}
          onWaveBack={() => {
            if (activeNpcChat.isBaby) {
              engineRef.current?.triggerSqueak();
              setActiveNpcChat(null);
            } else {
              engineRef.current?.talkToNpc(activeNpcChat.npcId);
            }
          }}
          onClose={() => setActiveNpcChat(null)}
        />
      )}

      {/* Modals */}
      {activeModal === 'backpack' && (
        <BackpackModal
          hud={hud}
          onTrackGoal={(goalId) => engineRef.current?.setTrackedGoal(goalId)}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'board' && (
        <ScoreboardSavesModal
          user={user}
          authLoading={authLoading}
          activeSlotId={hud.slotId}
          cloudSlots={cloudSlots}
          slotsLoading={slotsLoading}
          leaderboard={leaderboard}
          hud={hud}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onSwitchSlot={handleSwitchSlot}
          onCreateSlot={handleCreateSlot}
          onRenameSlot={handleRenameSlot}
          onDeleteSlot={handleDeleteSlot}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'map' && (
        <WorldMapModal
          hud={hud}
          onSelectGoal={(goalId) => engineRef.current?.setTrackedGoal(goalId)}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'customize' && (
        <CustomizeModal
          appearance={appearance}
          rescuedCount={hud.rescuedBabies.length}
          unlockedCostumes={hud.unlockedCostumes}
          onChange={handleChangeAppearance}
          onClose={() => {
            // the burrow's wardrobe mirror sends you back home afterwards
            setActiveModal(returnToBurrowRef.current ? 'burrow' : 'none');
            returnToBurrowRef.current = false;
          }}
        />
      )}

      {activeModal === 'none' && <FishingClock />}

      {activeModal === 'fishing' && (
        <FishingModal key={fishingTarget} target={fishingTarget} getSave={getSaveForBurrow} commitFishing={commitFishing} onClose={() => setActiveModal('none')} />
      )}

      {activeModal === 'furniture_shop' && (
        <FurnitureShopModal getSave={getSaveForBurrow} commitBurrow={commitBurrow} onClose={() => setActiveModal('none')} />
      )}

      {activeModal === 'burrow' && (
        <BurrowModal
          getSave={getSaveForBurrow}
          commitBurrow={commitBurrow}
          appearance={appearance}
          onCustomize={() => {
            returnToBurrowRef.current = true;
            setActiveModal('customize');
          }}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'journal' && (
        <JournalModal
          rescuedBabies={hud.rescuedBabies}
          completedQuests={hud.completedQuests}
          brigadeStartingSquad={hud.brigadeStartingSquad}
          garden={hud.garden}
          sunflowerBrigadeBonus={hud.sunflowerBrigadeBonus}
          onOpenBrigade={() => setActiveModal('brigade')}
          onOpenSeedShop={() => {
            setSelectedGardenPatchId(null);
            setActiveModal('seed_shop');
          }}
          onClose={() => setActiveModal('none')}
        />
      )}

      {(activeModal === 'garden' || activeModal === 'seed_shop') && (
        <GardenModal
          mode={activeModal === 'garden' ? 'plant' : 'shop'}
          patchId={activeModal === 'garden' ? selectedGardenPatchId : null}
          carrots={hud.carrots}
          garden={hud.garden}
          onPlantSeed={handlePlantGardenSeed}
          onBuySeed={handleBuyGardenSeed}
          onUnlockPatches={handleUnlockGardenPatches}
          onOpenTackle={() => { setFishingTarget('shop'); setActiveModal('fishing'); }}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'brigade' && (
        <BunnyBrigadeModal
          rescuedBabies={hud.rescuedBabies}
          playerAppearance={appearance}
          bestScore={hud.brigadeBestScore}
          bagCarrots={hud.carrots}
          bagGoldenCarrots={hud.goldenCarrots}
          upgrades={hud.brigadeUpgrades}
          sunflowerBonus={hud.sunflowerBrigadeBonus}
          onBuyUpgrade={handleBuyBrigadeUpgrade}
          onFinishRun={handleFinishBrigadeRun}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'orders' && (
        <OrderBoardModal
          hud={hud}
          onDeliverOrder={handleDeliverOrder}
          onDeliverAllReady={handleDeliverAllReady}
          onTrackOrder={handleTrackOrder}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'projects' && (
        <VillageProjectsModal
          hud={hud}
          onBuildProject={handleBuildProject}
          onStartHideAndSeek={handleStartHideAndSeek}
          onCancelHideAndSeek={handleCancelHideAndSeek}
          onTriggerWorldEvent={handleTriggerWorldEvent}
          onTrackWorldPoint={(goalId) => engineRef.current?.setTrackedGoal(goalId)}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'merchant' && (
        <MerchantCartModal
          hud={hud}
          onExecuteTrade={handleExecuteMerchantTrade}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'pause' && (
        <PauseModal
          user={user}
          slotName={hud.slotName}
          score={hud.score}
          rescuedCount={hud.rescuedBabies.length}
          brigadeStartingSquad={hud.brigadeStartingSquad}
          settings={settings}
          deviceLabel={deviceInfo.label}
          lastSavedAt={hud.lastSavedAt}
          onUpdateSettings={handleChangeSettings}
          onOpenBackpack={() => setActiveModal('backpack')}
          onOpenJournal={() => setActiveModal('journal')}
          onOpenBrigade={() => setActiveModal('brigade')}
          onOpenBoard={() => setActiveModal('board')}
          onRegrowHarvest={handleRegrowHarvest}
          onSaveNow={handleSaveNow}
          onResetProgress={handleResetProgress}
          onClose={() => setActiveModal('none')}
        />
      )}
    </main>
  );
}
