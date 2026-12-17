import { GameSettings } from './types';

class BunnyAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambienceTimer: number | null = null;
  private settings: GameSettings = {
    soundEnabled: true,
    ambienceEnabled: true,
    volume: 0.7,
    mouseSensitivity: 1.0,
    invertY: false,
    controlScheme: 'auto',
  };

  public updateSettings(next: GameSettings): void {
    this.settings = { ...next };
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.settings.soundEnabled ? this.settings.volume : 0,
        this.ctx.currentTime,
        0.04,
      );
    }
  }

  /** Shared output for the burrow gramophone (null until audio is unlocked). */
  public getMusicBus(): { ctx: AudioContext; out: GainNode } | null {
    if (!this.ctx || !this.masterGain) return null;
    return { ctx: this.ctx, out: this.masterGain };
  }

  public isSoundOn(): boolean {
    return this.settings.soundEnabled;
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.settings.soundEnabled ? this.settings.volume : 0;
      this.masterGain.connect(this.ctx.destination);
      this.startAmbienceLoop();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    delay = 0,
  ): void {
    if (!this.ctx || !this.masterGain || !this.settings.soundEnabled) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noiseBuffer: AudioBuffer | null = null;

  private getNoiseBuffer(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (!this.noiseBuffer) {
      const length = Math.floor(this.ctx.sampleRate * 0.25);
      const buf = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.noiseBuffer;
  }

  private playFilteredNoise(
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    gainPeak: number,
    delay = 0,
  ): void {
    if (!this.ctx || !this.masterGain || !this.settings.soundEnabled) return;
    const buf = this.getNoiseBuffer();
    if (!buf) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public playHop(isJump = false): void {
    this.unlock();
    if (isJump) {
      this.playTone(210, 440, 0.14, 'sine', 0.14);
      this.playTone(320, 520, 0.09, 'triangle', 0.07, 0.03);
    } else {
      this.playTone(130, 82, 0.07, 'sine', 0.08);
    }
  }

  public playFootstep(surface: 'grass' | 'wood' | 'water' | 'leaves'): void {
    if (!this.ctx || !this.masterGain || !this.settings.soundEnabled) return;
    const jitter = 0.92 + Math.random() * 0.16;
    if (surface === 'wood') {
      // Hollow wooden bridge / porch / cabin floor thump
      this.playTone(175 * jitter, 98 * jitter, 0.075, 'triangle', 0.11);
      this.playTone(310 * jitter, 180 * jitter, 0.045, 'sine', 0.055, 0.005);
    } else if (surface === 'water') {
      // Bright watery splash step
      this.playFilteredNoise(0.11, 'bandpass', 1650 * jitter, 680 * jitter, 0.09);
      this.playTone(360 * jitter, 195 * jitter, 0.08, 'sine', 0.065);
    } else {
      // Soft meadow grass pat (used consistently across regular & tall grass)
      this.playTone(118 * jitter, 76 * jitter, 0.06, 'sine', 0.065);
      this.playFilteredNoise(0.05, 'lowpass', 950 * jitter, 420 * jitter, 0.032);
    }
  }

  public playLand(surface: 'grass' | 'wood' | 'water' | 'leaves' = 'grass', heavy = false): void {
    if (!this.ctx || !this.masterGain || !this.settings.soundEnabled) return;
    const mult = heavy ? 1.5 : 1.0;
    if (surface === 'wood') {
      this.playTone(150, 74, heavy ? 0.13 : 0.08, 'triangle', 0.12 * mult);
      if (heavy) this.playFilteredNoise(0.12, 'lowpass', 600, 220, 0.07);
    } else if (surface === 'water') {
      this.playFilteredNoise(heavy ? 0.22 : 0.14, 'bandpass', 1750, 520, 0.12 * mult);
      this.playTone(310, 130, 0.12, 'sine', 0.09 * mult);
    } else {
      this.playTone(heavy ? 102 : 115, 52, heavy ? 0.14 : 0.09, 'sine', 0.095 * mult);
      if (heavy) this.playFilteredNoise(0.14, 'lowpass', 720, 260, 0.08);
    }
  }

  public playCostumePop(): void {
    this.unlock();
    // Crisp bubble pop + sparkling chime cascade
    this.playTone(280, 760, 0.07, 'sine', 0.17, 0);
    this.playFilteredNoise(0.055, 'bandpass', 2400, 3600, 0.08, 0.02);
    const notes = [587.33, 739.99, 880, 1174.66, 1479.98];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.01, 0.24, idx % 2 === 0 ? 'triangle' : 'sine', 0.13, 0.05 + idx * 0.055);
    });
  }

  public playCrateSmash(): void {
    this.unlock();
    this.playFilteredNoise(0.13, 'bandpass', 1100, 320, 0.16, 0);
    this.playTone(190, 72, 0.11, 'triangle', 0.15, 0);
    this.playTone(540, 780, 0.1, 'sine', 0.1, 0.06);
    this.playTone(680, 960, 0.1, 'sine', 0.09, 0.11);
  }

  public playBushRustle(): void {
    // Soft gentle grass pat matching regular footsteps (no harsh static)
    this.playFootstep('grass');
  }

  public playMushroomBounce(): void {
    this.unlock();
    this.playTone(180, 620, 0.22, 'sine', 0.18, 0);
    this.playTone(290, 840, 0.2, 'triangle', 0.11, 0.04);
  }

  /** Fishing sounds: cast whoosh, plop, nibble plips, bite splash, reel clicks, snap, fanfares. */
  public playFish(
    kind: 'whoosh' | 'plop' | 'plip' | 'bite' | 'hook' | 'perfect' | 'click' | 'snap' | 'splash' | 'catch' | 'legend' | 'fanfare' | 'ominous' | 'sparkle',
  ): void {
    this.unlock();
    const T = (a: number, b: number, d: number, type: OscillatorType, v: number, delay = 0) => this.playTone(a, b, d, type, v, delay);
    const N = (d: number, f: BiquadFilterType, a: number, b: number, v: number, delay = 0) => this.playFilteredNoise(d, f, a, b, v, delay);
    switch (kind) {
      case 'whoosh': N(0.32, 'bandpass', 600, 2400, 0.09); break;
      case 'plop': T(520, 160, 0.14, 'sine', 0.14); N(0.1, 'lowpass', 1400, 500, 0.05, 0.02); break;
      case 'plip': T(1300, 900, 0.06, 'sine', 0.07); break;
      case 'bite': this.playSplash(); T(660, 990, 0.12, 'triangle', 0.1, 0.05); break;
      case 'hook': T(440, 660, 0.1, 'triangle', 0.1); break;
      case 'perfect': T(880, 1320, 0.12, 'sine', 0.1); T(1320, 1760, 0.14, 'sine', 0.08, 0.08); break;
      case 'click': T(2200, 1800, 0.02, 'square', 0.025); break;
      case 'snap': T(900, 120, 0.3, 'sawtooth', 0.08); break;
      case 'splash': this.playSplash(); break;
      case 'catch': [523, 659, 784, 1046].forEach((f, i) => T(f, f, 0.16, 'triangle', 0.1, i * 0.09)); break;
      case 'legend': [392, 523, 659, 784, 1046, 1318].forEach((f, i) => T(f, f * 1.01, 0.22, 'triangle', 0.11, i * 0.11)); break;
      case 'fanfare': [523, 784, 659, 1046].forEach((f, i) => T(f, f, 0.2, 'sine', 0.1, i * 0.12)); break;
      case 'ominous': [110, 104, 98].forEach((f, i) => T(f, f * 0.98, 0.5, 'sine', 0.16, i * 0.45)); break;
      case 'sparkle': [1568, 2093, 2637].forEach((f, i) => T(f, f, 0.1, 'sine', 0.05, i * 0.07)); break;
    }
  }

  public playSplash(): void {
    this.unlock();
    this.playTone(320, 140, 0.12, 'sine', 0.1, 0);
    this.playFilteredNoise(0.16, 'bandpass', 1800, 620, 0.1, 0.01);
  }

  public playBell(): void {
    this.unlock();
    this.playTone(880, 875, 0.55, 'sine', 0.14, 0);
    this.playTone(1318.5, 1312, 0.45, 'triangle', 0.08, 0.02);
  }

  public playOrderDelivered(): void {
    this.unlock();
    // Crisp wax-stamp thump + playful goods-into-basket pops + golden harvest chime
    this.playTone(170, 82, 0.09, 'triangle', 0.16, 0);
    this.playTone(523.25, 659.25, 0.1, 'sine', 0.12, 0.08);
    this.playTone(659.25, 783.99, 0.1, 'sine', 0.12, 0.17);
    this.playTone(783.99, 1046.5, 0.12, 'triangle', 0.13, 0.26);
    const fanfare = [783.99, 987.77, 1174.66, 1567.98];
    fanfare.forEach((n, idx) => {
      this.playTone(n, n * 1.005, 0.28, 'triangle', 0.12, 0.36 + idx * 0.065);
    });
  }

  public playSqueak(): void {
    this.unlock();
    this.playTone(720, 1080, 0.09, 'triangle', 0.14, 0);
    this.playTone(960, 1280, 0.11, 'sine', 0.12, 0.08);
  }

  public playCarrotCollect(): void {
    this.unlock();
    this.playTone(523.25, 659.25, 0.11, 'triangle', 0.16, 0);
    this.playTone(783.99, 1046.5, 0.16, 'sine', 0.15, 0.06);
  }

  public playGoldenCollect(): void {
    this.unlock();
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.01, 0.22, 'triangle', 0.15, idx * 0.065);
    });
  }

  public playCloverCollect(): void {
    this.unlock();
    this.playTone(587.33, 880, 0.14, 'sine', 0.13, 0);
    this.playTone(880, 1174.66, 0.18, 'triangle', 0.12, 0.07);
  }

  public playBerryCollect(): void {
    this.unlock();
    this.playTone(493.88, 740, 0.1, 'sine', 0.13, 0);
    this.playTone(659.25, 987.77, 0.14, 'triangle', 0.11, 0.05);
  }

  public playMushroomCollect(): void {
    this.unlock();
    this.playTone(392.0, 587.33, 0.14, 'triangle', 0.14, 0);
    this.playTone(587.33, 880, 0.18, 'sine', 0.12, 0.07);
  }

  public playDoorTransition(entering: boolean): void {
    this.unlock();
    if (entering) {
      this.playTone(220, 330, 0.14, 'triangle', 0.12, 0);
      this.playTone(330, 440, 0.16, 'sine', 0.1, 0.08);
    } else {
      this.playTone(392, 293.66, 0.14, 'triangle', 0.12, 0);
      this.playTone(293.66, 220, 0.16, 'sine', 0.1, 0.08);
    }
  }

  public playQuestComplete(): void {
    this.unlock();
    const fanfare = [440, 554.37, 659.25, 880, 1108.73];
    fanfare.forEach((freq, i) => {
      this.playTone(freq, freq * 1.005, 0.28, 'triangle', 0.14, i * 0.075);
    });
  }

  public playDiscovery(): void {
    this.unlock();
    const chord = [392.0, 493.88, 587.33, 783.99];
    chord.forEach((freq, i) => {
      this.playTone(freq, freq, 0.45, 'triangle', 0.11, i * 0.09);
    });
  }

  public playLevelUp(): void {
    this.unlock();
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    fanfare.forEach((freq, i) => {
      this.playTone(freq, freq, 0.35, 'triangle', 0.16, i * 0.085);
    });
  }

  public playInteract(): void {
    this.unlock();
    this.playTone(440, 587.33, 0.1, 'sine', 0.1);
  }

  public playBabyRescue(): void {
    this.unlock();
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.01, 0.24, idx % 2 === 0 ? 'sine' : 'triangle', 0.14, idx * 0.055);
    });
  }

  public playBrigadeStart(): void {
    this.unlock();
    [440, 554.37, 659.25, 880].forEach((n, idx) => {
      this.playTone(n, n, 0.14, 'triangle', 0.12, idx * 0.06);
    });
  }

  public playBrigadeHit(): void {
    this.unlock();
    this.playTone(210, 110, 0.16, 'sawtooth', 0.08, 0);
  }

  public playBrigadeVictory(): void {
    this.unlock();
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((n, idx) => {
      this.playTone(n, n * 1.01, 0.26, 'triangle', 0.15, idx * 0.07);
    });
  }

  public playPickup(kind: 'carrot' | 'clover' | 'berry' | 'mushroom' = 'carrot'): void {
    if (kind === 'clover') this.playCloverCollect();
    else if (kind === 'berry') this.playBerryCollect();
    else if (kind === 'mushroom') this.playMushroomCollect();
    else this.playCarrotCollect();
  }

  public playUnlock(): void {
    this.playCostumePop();
  }

  public playRescueChime(): void {
    this.playBabyRescue();
  }

  public playCrystalChime(): void {
    this.unlock();
    const notes = [659.25, 880.0, 1174.66, 1318.5, 1760.0];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.008, 0.48, 'sine', 0.11, idx * 0.065);
    });
  }

  public playCozyChime(): void {
    this.unlock();
    this.playTone(523.25, 659.25, 0.16, 'triangle', 0.12, 0);
    this.playTone(783.99, 987.77, 0.2, 'sine', 0.11, 0.08);
  }

  private startAmbienceLoop(): void {
    if (this.ambienceTimer !== null) return;
    const scheduleNextChirp = () => {
      const delayMs = 2600 + Math.random() * 4500;
      this.ambienceTimer = window.setTimeout(() => {
        if (
          this.ctx &&
          this.ctx.state === 'running' &&
          this.settings.soundEnabled &&
          this.settings.ambienceEnabled
        ) {
          this.playBirdChirp();
        }
        scheduleNextChirp();
      }, delayMs);
    };
    scheduleNextChirp();
  }

  private playBirdChirp(): void {
    const base = 1850 + Math.random() * 650;
    this.playTone(base, base * 1.24, 0.07, 'sine', 0.025, 0);
    this.playTone(base * 1.15, base * 0.94, 0.08, 'sine', 0.022, 0.1);
    if (Math.random() > 0.45) {
      this.playTone(base * 1.2, base * 1.42, 0.07, 'sine', 0.02, 0.22);
    }
  }

  public dispose(): void {
    if (this.ambienceTimer !== null) {
      clearTimeout(this.ambienceTimer);
      this.ambienceTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export const bunnyAudio = new BunnyAudio();
