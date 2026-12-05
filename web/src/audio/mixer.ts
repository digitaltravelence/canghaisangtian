import { actionSounds, type ActionSound, type Assets, type AudioClip } from '../resources/assets.js';
import type { FarmSettings } from '../model/types.js';
import type { Scene } from '../render/world.js';

export type Sound = ActionSound;
type Channel = 'music' | 'effects' | 'master';
type Buses = Record<Channel, GainNode>;
interface Loop {
  clip: 'pasture' | 'farm-music' | 'drone-flight';
  offset: number;
  pending?: symbol;
  playing?: { voice: AudioBufferSourceNode; envelope: GainNode; origin: number };
  fading?: AudioBufferSourceNode;
}

export class Mixer {
  private engine?: AudioContext;
  private buses?: Buses;
  private waking?: Promise<void>;
  private readonly score: Loop = {clip: 'pasture', offset: 0};
  private readonly farmScore: Loop = {clip: 'farm-music', offset: 0};
  private farmMusicAvailable: boolean;
  private useFarmTheme = true;
  private readonly flight: Loop = {clip: 'drone-flight', offset: 0};
  private flying = false;
  private generation = 0;
  private readonly buffers = new Map<AudioClip, Promise<AudioBuffer>>();
  private readonly voices = new Set<AudioBufferSourceNode>();
  private readonly lastStart = new Map<Sound, number>();

  constructor(private assets: Assets, public preferences: FarmSettings, private onChange: () => void) {
    this.farmMusicAvailable = assets.hasFarmMusic;
    for (const name of [this.farmMusicAvailable ? 'farm-music' : 'pasture', 'drone-flight', ...actionSounds] as const) {
      void assets.audioBytes(name).catch(() => {});
    }
    document.addEventListener('visibilitychange', () => {
      if (!this.engine) return;
      if (document.hidden) {
        this.stopActions();
        this.syncLoops();
        void this.engine.suspend().catch(() => {});
      } else {
        this.resume();
        this.syncLoops();
      }
    });
  }

  useSettings(settings: FarmSettings) {
    this.stopActions();
    this.stopLoop(this.score, true);
    this.stopLoop(this.farmScore, true);
    this.stopLoop(this.flight, true);
    this.score.offset = this.farmScore.offset = this.flight.offset = 0;
    this.flying = false;
    this.preferences = settings;
    this.applyGains();
    this.syncLoops();
  }

  private buffer(name: AudioClip): Promise<AudioBuffer> {
    let task = this.buffers.get(name);
    if (!task) {
      const ctx = this.engine!;
      task = this.assets.audioBytes(name).then(bytes => ctx.decodeAudioData(bytes.slice(0)));
      this.buffers.set(name, task);
      void task.catch(() => this.buffers.delete(name));
    }
    return task;
  }

  private resume() {
    const wake = this.engine!.resume().catch(() => {});
    this.waking = wake;
    void wake.then(() => { if (this.waking === wake) this.waking = undefined; });
  }

  startOnEntry() {
    if (document.hidden) {
      document.addEventListener('visibilitychange', () => this.unlock(), {once: true});
    } else {
      this.unlock();
    }
  }

  unlock() {
    if (document.hidden) return;
    if (!this.engine) {
      try {
        const ctx = new AudioContext();
        const master = ctx.createGain(), music = ctx.createGain(), effects = ctx.createGain();
        music.connect(master);
        effects.connect(master);
        // Gently catch overlapping tool impacts without lifting the quiet flight bed.
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -6;
        limiter.knee.value = 8;
        limiter.ratio.value = 6;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.15;
        master.connect(limiter);
        limiter.connect(ctx.destination);
        this.engine = ctx;
        this.buses = {master, music, effects};
        this.applyGains(true);
      } catch { return; }
    }
    // Every real gesture is another chance to resume after an OS/browser interruption.
    if (this.engine.state !== 'running') this.resume();
    this.syncLoops();
  }

  set(channel: Channel, volume: number, enabled: boolean) {
    const wasAudible = this.audible('effects');
    this.preferences[channel] = Math.max(0, Math.min(100, volume));
    this.preferences[`${channel}On`] = enabled;
    if (wasAudible && !this.audible('effects')) this.stopActions();
    this.applyGains();
    this.syncLoops();
    this.onChange();
  }

  private audible(channel: 'music' | 'effects'): boolean {
    const p = this.preferences;
    return p.masterOn && p.master > 0 && p[`${channel}On`] && p[channel] > 0;
  }

  private applyGains(immediate = false) {
    if (!this.buses || !this.engine) return;
    for (const channel of ['music', 'effects', 'master'] as const) {
      const gain = this.buses[channel].gain;
      const value = this.preferences[`${channel}On`] ? this.preferences[channel] / 100 : 0;
      if (immediate) gain.value = value;
      else gain.setTargetAtTime(value, this.engine.currentTime, 0.01);
    }
  }

  setMusicScene(scene: Scene) {
    const useFarmTheme = scene === 'farm' || scene === 'harbor';
    if (useFarmTheme === this.useFarmTheme) return;
    this.useFarmTheme = useFarmTheme;
    this.syncLoops();
  }

  setFlight(active: boolean) {
    if (active === this.flying) return;
    this.flying = active;
    this.syncLoops();
  }

  private syncLoops() {
    if (!this.buses || !this.engine) return;
    const music = !document.hidden && this.audible('music');
    const farmMusic = this.useFarmTheme && this.farmMusicAvailable;
    this.syncLoop(this.score, this.buses.music, music && !farmMusic);
    this.syncLoop(this.farmScore, this.buses.music, music && farmMusic);
    this.syncLoop(this.flight, this.buses.effects, !document.hidden && this.flying && this.audible('effects'));
  }

  private syncLoop(loop: Loop, bus: GainNode, wanted: boolean) {
    if (!wanted) {
      this.stopLoop(loop, document.hidden);
      return;
    }
    if (loop.pending || loop.playing) return;
    const request = Symbol();
    loop.pending = request;
    const ctx = this.engine!;
    void this.buffer(loop.clip).then(buffer => {
      if (loop.pending !== request) return;
      const voice = ctx.createBufferSource(), envelope = ctx.createGain();
      const now = ctx.currentTime;
      // A quick return to the field can arrive during the previous rotor fade.
      loop.fading?.disconnect();
      loop.fading = undefined;
      voice.buffer = buffer;
      voice.loop = true;
      envelope.gain.setValueAtTime(0, now);
      envelope.gain.linearRampToValueAtTime(1, now + 0.08);
      voice.connect(envelope);
      envelope.connect(bus);
      voice.onended = () => {
        voice.disconnect();
        envelope.disconnect();
        if (loop.fading === voice) loop.fading = undefined;
      };
      voice.start(now, loop.offset);
      loop.playing = {voice, envelope, origin: now - loop.offset};
    }).catch(() => {
      if (loop === this.farmScore && loop.pending === request) {
        this.farmMusicAvailable = false;
        this.syncLoops();
      }
    }).finally(() => {
      if (loop.pending === request) loop.pending = undefined;
    });
  }

  private stopLoop(loop: Loop, immediate: boolean) {
    loop.pending = undefined;
    if (immediate && loop.fading) {
      loop.fading.disconnect();
      loop.fading = undefined;
    }
    const playing = loop.playing;
    if (!playing) return;
    const now = this.engine!.currentTime;
    const {voice, envelope, origin} = playing;
    loop.offset = (now - origin) % voice.buffer!.duration;
    loop.playing = undefined;
    if (immediate) {
      voice.disconnect();
      voice.stop();
    } else {
      const level = envelope.gain.value;
      envelope.gain.cancelScheduledValues(now);
      envelope.gain.setValueAtTime(level, now);
      envelope.gain.linearRampToValueAtTime(0, now + 0.04);
      loop.fading = voice;
      voice.stop(now + 0.04);
    }
  }

  private stopActions() {
    this.generation++;
    for (const voice of this.voices) { voice.disconnect(); voice.stop(); }
    this.voices.clear();
    this.lastStart.clear();
  }

  play(name: Sound, delaySeconds = 0) {
    const ctx = this.engine;
    if (!ctx || document.hidden || !this.audible('effects')) return;
    const requested = performance.now(), generation = this.generation;
    void Promise.all([this.buffer(name), this.waking]).then(([buffer]) => {
      if (generation !== this.generation || ctx.state !== 'running' || document.hidden ||
          !this.audible('effects') || performance.now() - requested > 800 || this.voices.size >= 12) return;
      // A swipe across several plots in one frame should sound like one handful of seeds.
      const when = ctx.currentTime + Math.max(0, delaySeconds - (performance.now() - requested) / 1000);
      if (when - (this.lastStart.get(name) ?? -Infinity) < 0.055) return;
      const voice = ctx.createBufferSource();
      voice.buffer = buffer;
      voice.connect(this.buses!.effects);
      this.voices.add(voice);
      this.lastStart.set(name, when);
      voice.onended = () => { voice.disconnect(); this.voices.delete(voice); };
      voice.start(when);
    }).catch(() => {});
  }
}
