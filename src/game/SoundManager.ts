import bgmBundledUrl from '../assets/soccer_bgm.mp3';

export interface BgmDebugState {
  enabled: boolean;
  ctxState: string;
  decoded: boolean;
  duration: number;
  loop: boolean;
  playing: boolean;
  mode: 'none' | 'webaudio' | 'htmlaudio';
  error: string | null;
}

declare global {
  interface Window {
    __SOCCER_BGM_STATE__?: BgmDebugState;
  }
}

const BGM_VOLUME = 0.62;
/** Skip the ~1.45s leading silence in soccer_bgm.mp3 so music kicks in right away on the first click */
const BGM_INTRO_TRIM_SEC = 1.45;

/**
 * Unified Web Audio SFX synthesizer + rock-solid looping soccer BGM engine.
 *
 * Uses Web Audio API (fetch -> decodeAudioData -> AudioBufferSourceNode with loop=true)
 * sharing the same unlocked AudioContext as game SFX so playback works reliably behind
 * reverse proxies (plain HTTP 200 GET without Range/206 issues) and starts immediately
 * on the first user gesture anywhere on screen. Falls back cleanly to HTMLAudioElement
 * if decodeAudioData is unavailable.
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private enabled = true;

  // Web Audio BGM state
  private bgmArrayBufferPromise: Promise<ArrayBuffer | null> | null = null;
  private bgmBuffer: AudioBuffer | null = null;
  private bgmDecoding = false;
  private bgmSource: AudioBufferSourceNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmPlaying = false;
  private bgmStartCtxTime = 0;
  private bgmPausedOffset = BGM_INTRO_TRIM_SEC;
  private bgmMode: 'none' | 'webaudio' | 'htmlaudio' = 'none';
  private lastError: string | null = null;

  // HTMLAudioElement fallback (used only if Web Audio decoding fails)
  private fallbackAudio: HTMLAudioElement | null = null;
  private gestureListenersAttached = false;

  private readonly onGestureUnlock = (): void => {
    this.unlock();
  };

  constructor() {
    // Eagerly fetch BGM bytes over plain HTTP 200 GET so decoding is instant on first tap/click
    this.bgmArrayBufferPromise = this.fetchBgmBytes();
    this.attachGestureListeners();

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.pauseBgm(false);
      } else if (this.enabled) {
        this.ensureBgmPlaying();
      }
    });

    this.publishDebugState();
  }

  private getBgmCandidateUrls(): string[] {
    const urls: string[] = [];
    try {
      urls.push(new URL('./audio/soccer_bgm.mp3', document.baseURI).href);
    } catch {
      // ignore invalid baseURI
    }
    if (bgmBundledUrl && !urls.includes(bgmBundledUrl)) {
      urls.push(bgmBundledUrl);
    }
    if (!urls.includes('/audio/soccer_bgm.mp3')) {
      urls.push('/audio/soccer_bgm.mp3');
    }
    return urls;
  }

  private async fetchBgmBytes(): Promise<ArrayBuffer | null> {
    for (const url of this.getBgmCandidateUrls()) {
      try {
        const resp = await fetch(url, { cache: 'default' });
        if (!resp.ok) continue;
        const buf = await resp.arrayBuffer();
        if (buf.byteLength > 1024) {
          return buf;
        }
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : String(err);
      }
    }
    return null;
  }

  private attachGestureListeners(): void {
    if (this.gestureListenersAttached) return;
    this.gestureListenersAttached = true;
    window.addEventListener('pointerdown', this.onGestureUnlock, { capture: true, passive: true });
    window.addEventListener('click', this.onGestureUnlock, { capture: true, passive: true });
    window.addEventListener('touchend', this.onGestureUnlock, { capture: true, passive: true });
    window.addEventListener('keydown', this.onGestureUnlock, { capture: true, passive: true });
  }

  private detachGestureListenersIfPlaying(): void {
    if (!this.gestureListenersAttached) return;
    if (this.bgmPlaying && (this.bgmMode === 'htmlaudio' || this.ctx?.state === 'running')) {
      this.gestureListenersAttached = false;
      window.removeEventListener('pointerdown', this.onGestureUnlock, { capture: true });
      window.removeEventListener('click', this.onGestureUnlock, { capture: true });
      window.removeEventListener('touchend', this.onGestureUnlock, { capture: true });
      window.removeEventListener('keydown', this.onGestureUnlock, { capture: true });
    }
  }

  private publishDebugState(): void {
    if (typeof window === 'undefined') return;
    window.__SOCCER_BGM_STATE__ = {
      enabled: this.enabled,
      ctxState: this.ctx ? this.ctx.state : 'uninitialized',
      decoded: this.bgmBuffer !== null,
      duration: this.bgmBuffer ? this.bgmBuffer.duration : this.fallbackAudio?.duration || 0,
      loop: this.bgmSource ? this.bgmSource.loop : Boolean(this.fallbackAudio?.loop),
      playing: this.bgmPlaying,
      mode: this.bgmMode,
      error: this.lastError,
    };
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.pauseBgm(false);
    } else {
      this.attachGestureListeners();
      this.unlock();
    }
    this.publishDebugState();
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public unlock(): void {
    if (!this.enabled) {
      this.publishDebugState();
      return;
    }

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.ctx.onstatechange = () => {
          if (this.ctx?.state === 'running' && this.enabled && !this.bgmPlaying && !document.hidden) {
            this.ensureBgmPlaying();
          }
          this.publishDebugState();
        };
      }
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx
        .resume()
        .then(() => {
          if (this.enabled && !document.hidden) {
            this.ensureBgmPlaying();
          }
          this.publishDebugState();
        })
        .catch(() => {
          // Wait for next user gesture
        });
    }

    this.ensureBgmPlaying();
    this.publishDebugState();
  }

  private ensureBgmPlaying(): void {
    if (!this.enabled || document.hidden) return;

    if (this.ctx) {
      if (this.bgmBuffer) {
        if (!this.bgmPlaying) {
          this.startWebAudioSource();
        }
        return;
      }

      if (!this.bgmDecoding) {
        this.bgmDecoding = true;
        void this.decodeAndStartWebAudioBgm();
      }
      return;
    }

    this.startFallbackHtmlAudio();
  }

  private async decodeAndStartWebAudioBgm(): Promise<void> {
    try {
      if (!this.bgmArrayBufferPromise) {
        this.bgmArrayBufferPromise = this.fetchBgmBytes();
      }
      const raw = await this.bgmArrayBufferPromise;
      if (!raw || !this.ctx) {
        this.bgmDecoding = false;
        this.startFallbackHtmlAudio();
        return;
      }
      // Clone slice so decodeAudioData can safely detach its input buffer
      const copy = raw.slice(0);
      const decoded = await this.ctx.decodeAudioData(copy);
      this.bgmBuffer = decoded;
      this.bgmDecoding = false;

      if (this.enabled && !document.hidden && !this.bgmPlaying) {
        if (this.ctx.state === 'suspended') {
          await this.ctx.resume().catch(() => {});
        }
        if (this.ctx.state === 'running') {
          this.startWebAudioSource();
        }
      }
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.bgmDecoding = false;
      this.startFallbackHtmlAudio();
    }
    this.publishDebugState();
  }

  private startWebAudioSource(): void {
    if (!this.ctx || !this.bgmBuffer || !this.enabled || document.hidden) return;
    if (this.ctx.state !== 'running') return;

    this.stopWebAudioSourceOnly();

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(BGM_VOLUME, this.ctx.currentTime);
    gain.connect(this.ctx.destination);

    const src = this.ctx.createBufferSource();
    src.buffer = this.bgmBuffer;
    src.loop = true;

    const dur = this.bgmBuffer.duration;
    const loopStart = dur > BGM_INTRO_TRIM_SEC + 2 ? BGM_INTRO_TRIM_SEC : 0;
    src.loopStart = loopStart;
    src.loopEnd = dur;

    let offset = this.bgmPausedOffset;
    if (offset < loopStart || offset >= dur - 0.1) {
      offset = loopStart;
    }

    src.connect(gain);
    src.start(0, offset);

    this.bgmGain = gain;
    this.bgmSource = src;
    this.bgmStartCtxTime = this.ctx.currentTime - (offset - loopStart);
    this.bgmPlaying = true;
    this.bgmMode = 'webaudio';

    this.detachGestureListenersIfPlaying();
    this.publishDebugState();
  }

  private stopWebAudioSourceOnly(): void {
    if (this.bgmSource) {
      try {
        this.bgmSource.stop();
        this.bgmSource.disconnect();
      } catch {
        // Source already stopped
      }
      this.bgmSource = null;
    }
    if (this.bgmGain) {
      try {
        this.bgmGain.disconnect();
      } catch {
        // ignore
      }
      this.bgmGain = null;
    }
  }

  private startFallbackHtmlAudio(): void {
    if (!this.enabled || document.hidden) return;
    if (!this.fallbackAudio) {
      const url = this.getBgmCandidateUrls()[0];
      const audio = new Audio(url);
      audio.loop = true;
      audio.preload = 'auto';
      audio.volume = BGM_VOLUME;
      this.fallbackAudio = audio;
    }
    if (this.fallbackAudio.paused) {
      void this.fallbackAudio
        .play()
        .then(() => {
          this.bgmPlaying = true;
          this.bgmMode = 'htmlaudio';
          this.detachGestureListenersIfPlaying();
          this.publishDebugState();
        })
        .catch((err) => {
          this.lastError = err instanceof Error ? err.message : String(err);
          this.publishDebugState();
        });
    }
  }

  private pauseBgm(resetPosition: boolean): void {
    if (this.bgmMode === 'webaudio' && this.ctx && this.bgmBuffer && this.bgmPlaying) {
      const dur = this.bgmBuffer.duration;
      const loopStart = dur > BGM_INTRO_TRIM_SEC + 2 ? BGM_INTRO_TRIM_SEC : 0;
      const loopSpan = Math.max(0.1, dur - loopStart);
      if (resetPosition) {
        this.bgmPausedOffset = loopStart;
      } else {
        const elapsed = Math.max(0, this.ctx.currentTime - this.bgmStartCtxTime);
        this.bgmPausedOffset = loopStart + (elapsed % loopSpan);
      }
    }
    this.stopWebAudioSourceOnly();
    if (this.fallbackAudio && !this.fallbackAudio.paused) {
      this.fallbackAudio.pause();
      if (resetPosition) {
        this.fallbackAudio.currentTime = 0;
      }
    }
    this.bgmPlaying = false;
    this.publishDebugState();
  }

  private getContext(): AudioContext | null {
    if (!this.enabled) return null;
    this.unlock();
    return this.ctx;
  }

  public playClick(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.06);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  /** Referee kickoff whistle with realistic pea-whistle trill */
  public playWhistle(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(2850, now);
    osc.frequency.linearRampToValueAtTime(2950, now + 0.08);
    osc.frequency.linearRampToValueAtTime(2780, now + 0.34);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(34, now);
    lfoGain.gain.setValueAtTime(95, now);
    lfo.connect(lfoGain).connect(osc.frequency);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.03);
    gain.gain.setValueAtTime(0.14, now + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.38);
    lfo.stop(now + 0.38);
  }

  /** Crisp soccer ball kick thump */
  public playKick(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  /** Metallic goalpost clang */
  public playPostClang(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const freqs = [440, 885, 1340];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now);
      gain.gain.setValueAtTime(0.12 / (idx + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.4);
    });
  }

  /** Cheerful goal fanfare + crowd cheer burst */
  public playGoal(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + i * 0.085;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.36);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.38);
    });

    const bufferSize = Math.floor(ctx.sampleRate * 0.65);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.5;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.Q.setValueAtTime(0.9, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.12, now + 0.12);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.64);

    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(now);
  }

  /** Soft fail / tackle / blocked sound */
  public playFail(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const notes = [310, 220];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + i * 0.12;
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.linearRampToValueAtTime(freq * 0.88, start + 0.14);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(900, start);

      gain.gain.setValueAtTime(0.09, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      osc.connect(lp).connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.2);
    });
  }

  /** Grand fanfare for finishing 10 challenges */
  public playFinalFanfare(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const melody = [
      { f: 523.25, t: 0, d: 0.14 },
      { f: 659.25, t: 0.13, d: 0.14 },
      { f: 783.99, t: 0.26, d: 0.14 },
      { f: 1046.5, t: 0.4, d: 0.45 },
      { f: 783.99, t: 0.4, d: 0.45 },
      { f: 659.25, t: 0.4, d: 0.45 },
    ];
    melody.forEach((n) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.f, now + n.t);
      gain.gain.setValueAtTime(0.001, now + n.t);
      gain.gain.linearRampToValueAtTime(0.14, now + n.t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.02);
    });
  }

  /** Snappy anime-style cut-in flash sound ("Shakiin!") */
  public playCutIn(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const tones = [
      { f0: 660, f1: 1320, delay: 0, dur: 0.16, vol: 0.16 },
      { f0: 990, f1: 1980, delay: 0.04, dur: 0.22, vol: 0.12 },
    ];
    for (const t of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(t.f0, now + t.delay);
      osc.frequency.exponentialRampToValueAtTime(t.f1, now + t.delay + t.dur);
      gain.gain.setValueAtTime(0.001, now + t.delay);
      gain.gain.linearRampToValueAtTime(t.vol, now + t.delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + t.delay + t.dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + t.delay);
      osc.stop(now + t.delay + t.dur + 0.02);
    }

    const bufLen = Math.floor(ctx.sampleRate * 0.16);
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      ch[i] = (Math.random() * 2 - 1) * (1 - i / bufLen);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(1400, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.11, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(now);
  }
}
