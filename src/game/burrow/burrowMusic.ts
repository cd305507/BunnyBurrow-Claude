// Gramophone tunes for the burrow — tiny procedural music box, no audio files.
import { bunnyAudio } from '../audio';

export const TUNES = [
  { id: 'waltz', name: 'Clover Waltz' },
  { id: 'lullaby', name: 'Lantern Lullaby' },
  { id: 'jig', name: 'Turnip Jig' },
] as const;

// note: [semitones from A4 or null for rest, beats]
type Note = [number | null, number];
const SCORES: Record<string, { bpm: number; melody: Note[]; bass: Note[] }> = {
  waltz: {
    bpm: 132,
    melody: [[3, 1], [7, 1], [10, 1], [12, 2], [10, 1], [8, 1], [7, 1], [5, 1], [3, 3], [5, 1], [7, 1], [8, 1], [10, 2], [8, 1], [7, 1], [5, 1], [2, 1], [3, 3]],
    bass: [[-21, 1], [-14, 1], [-14, 1], [-16, 1], [-9, 1], [-9, 1], [-21, 1], [-14, 1], [-14, 1], [-19, 1], [-14, 1], [-14, 1], [-16, 1], [-9, 1], [-9, 1], [-14, 1], [-10, 1], [-10, 1], [-21, 3]],
  },
  lullaby: {
    bpm: 78,
    melody: [[7, 1], [4, 1], [7, 2], [9, 1], [7, 1], [4, 2], [2, 1], [4, 1], [5, 1], [4, 1], [0, 3], [null, 1], [7, 1], [9, 1], [12, 2], [11, 1], [9, 1], [7, 2], [5, 1], [4, 1], [2, 1], [4, 1], [0, 3], [null, 1]],
    bass: [[-24, 4], [-19, 4], [-22, 4], [-24, 4], [-24, 4], [-17, 4], [-19, 4], [-24, 4]],
  },
  jig: {
    bpm: 168,
    melody: [[7, 1], [5, 0.5], [4, 0.5], [2, 1], [4, 1], [7, 1], [9, 1], [12, 1], [9, 1], [7, 1], [4, 1], [5, 1], [7, 1], [9, 1], [7, 0.5], [5, 0.5], [4, 1], [2, 1], [0, 2], [null, 1]],
    bass: [[-24, 2], [-17, 2], [-24, 2], [-20, 2], [-22, 2], [-15, 2], [-17, 2], [-24, 3]],
  },
};

let timer: ReturnType<typeof setInterval> | null = null;
let bus: GainNode | null = null;
let current: string | null = null;

function play(ctx: AudioContext, out: GainNode, freq: number, t: number, dur: number, type: OscillatorType, vol: number) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g);
  g.connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

export function stopTune() {
  if (timer) clearInterval(timer);
  timer = null;
  current = null;
  if (bus) {
    const b = bus;
    try { b.gain.setTargetAtTime(0, b.context.currentTime, 0.15); } catch { /* ignore */ }
    setTimeout(() => b.disconnect(), 800);
    bus = null;
  }
}

export function currentTune() {
  return current;
}

/** Starts a looping tune; returns false if audio isn't available yet. */
export function playTune(id: string): boolean {
  stopTune();
  bunnyAudio.unlock();
  const mb = bunnyAudio.getMusicBus();
  const score = SCORES[id];
  if (!mb || !score) return false;
  const { ctx, out } = mb;
  bus = ctx.createGain();
  bus.gain.value = 0.55;
  // soft "gramophone" tone: gentle lowpass
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2600;
  bus.connect(lp);
  lp.connect(out);
  current = id;
  const beat = 60 / score.bpm;
  const len = (notes: Note[]) => notes.reduce((a, n) => a + n[1], 0);
  const loopBeats = Math.max(len(score.melody), len(score.bass));
  let loopStart = ctx.currentTime + 0.1;
  const schedule = (start: number) => {
    for (const [voice, notes, type, vol] of [
      ['m', score.melody, 'triangle', 0.09],
      ['b', score.bass, 'sine', 0.07],
    ] as const) {
      let t = start;
      for (const [semi, beats] of notes) {
        if (semi !== null) play(ctx, bus!, 440 * Math.pow(2, semi / 12), t, beats * beat * (voice === 'm' ? 0.95 : 1.1), type, vol);
        t += beats * beat;
      }
    }
  };
  schedule(loopStart);
  timer = setInterval(() => {
    if (!bus) return;
    if (ctx.currentTime > loopStart + loopBeats * beat - 0.6) {
      loopStart += loopBeats * beat;
      schedule(loopStart);
    }
  }, 200);
  return true;
}
