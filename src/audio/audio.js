// Small Web Audio layer: decoded SFX buffers, 3D-positioned one-shots, and crossfading music.
// Kept independent of Babylon's audio engine so it behaves the same on desktop and in the Quest browser.

const SFX_BASE = `${import.meta.env.BASE_URL}assets/audio/`;
const MUSIC_BASE = `${import.meta.env.BASE_URL}assets/music/`;

/** Logical sound name -> list of files (a random one plays each time, so repeats don't sound robotic). */
const SFX = {
  shot: ["laserSmall_000", "laserSmall_001", "laserSmall_002"],
  rapidShot: ["laserRetro_000", "laserRetro_001"],
  enemyShot: ["laserLarge_000"],
  hit: ["impactMetal_light_000", "impactMetal_light_001", "impactMetal_light_002"],
  explosion: ["explosionCrunch_000", "explosionCrunch_001", "explosionCrunch_002"],
  bigExplosion: ["lowFrequency_explosion_000"],
  playerHurt: ["impactMetal_heavy_000", "impactMetal_heavy_001"],
  shieldBlock: ["forceField_001"],
  shieldUp: ["forceField_000"],
  spawn: ["doorOpen_000"],
  orbPop: ["impactMetal_002"],
  overheat: ["error_004"],
  pickup: ["confirmation_001"],
  waveStart: ["maximize_006"],
  waveClear: ["confirmation_002"],
  uiClick: ["click_002"],
  uiHover: ["glass_001"],
  uiToggle: ["switch_002"],
  bossAlarm: ["computerNoise_000"],
  step: ["footstep_concrete_000", "footstep_concrete_001", "footstep_concrete_002", "footstep_concrete_003"],
  gate: ["forceField_000"],
  windup: ["computerNoise_000"],
  lock: ["switch_002"],
  beam: ["laserLarge_000"],
  dodge: ["glass_001"],
  parry: ["impactMetal_heavy_001"],
  focus: ["maximize_006"],
  cards: ["select_002"],
  upgrade: ["confirmation_002"],
};

const MUSIC = ["menu", "combat", "boss"];

export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.buffers = new Map();
    this.music = new Map();
    this.currentMusic = null;
    this.musicVolume = 0.45;
    this.sfxVolume = 0.85;
    this.muted = false;
    this.listener = { position: { x: 0, y: 1.7, z: 0 }, forward: { x: 0, y: 0, z: 1 } };
  }

  /** Must be called from a user gesture (click / trigger) so browsers allow sound. */
  unlock() {
    if (!this.ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      // Everything runs through one low-pass filter: wide open normally, closed down in slow motion.
      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = "lowpass";
      this.filter.frequency.value = 20000;
      this.master.connect(this.filter).connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.sfxVolume;
      this.sfxBus.connect(this.master);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.musicVolume;
      this.musicBus.connect(this.master);
      this.setMuted(this.muted);
      this.loadAll();
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
  }

  async loadAll() {
    const files = new Set(Object.values(SFX).flat());
    await Promise.all([...files].map((name) => this.loadBuffer(name, `${SFX_BASE}${name}.mp3`)));

    const ext = new Audio().canPlayType('audio/ogg; codecs="vorbis"') ? "ogg" : "mp3";
    for (const name of MUSIC) {
      // Music streams through <audio> elements so a 4-minute track doesn't sit decoded in memory.
      const element = new Audio(`${MUSIC_BASE}${name}.${ext}`);
      element.loop = true;
      element.preload = "auto";
      element.crossOrigin = "anonymous";
      const source = this.ctx.createMediaElementSource(element);
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(this.musicBus);
      this.music.set(name, { element, gain });
    }
    if (this.pendingMusic) this.playMusic(this.pendingMusic);
  }

  async loadBuffer(name, url) {
    try {
      const response = await fetch(url);
      const data = await response.arrayBuffer();
      this.buffers.set(name, await this.ctx.decodeAudioData(data));
    } catch (error) {
      console.warn(`Could not load sound ${url}`, error);
    }
  }

  /** Takes Babylon (left-handed) vectors; Web Audio is right-handed, so z is flipped. */
  setListener(babylonPosition, babylonForward) {
    const position = toAudioSpace(babylonPosition);
    const forward = toAudioSpace(babylonForward);
    this.listener.position = position;
    this.listener.forward = forward;
    if (!this.ctx) return;
    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setTargetAtTime(position.x, t, 0.02);
      l.positionY.setTargetAtTime(position.y, t, 0.02);
      l.positionZ.setTargetAtTime(position.z, t, 0.02);
      l.forwardX.setTargetAtTime(forward.x, t, 0.02);
      l.forwardY.setTargetAtTime(forward.y, t, 0.02);
      l.forwardZ.setTargetAtTime(forward.z, t, 0.02);
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      l.setPosition(position.x, position.y, position.z);
      l.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
    }
  }

  /**
   * Plays a one-shot. Pass `at` (a world position) for a 3D sound, otherwise it plays "in the head".
   * `at` is a Babylon position; it is converted to Web Audio space here.
   */
  play(name, { at: babylonAt = null, volume = 1, rate = 1, jitter = 0.06 } = {}) {
    const at = babylonAt ? toAudioSpace(babylonAt) : null;
    if (!this.ctx || this.muted) return;
    const variants = SFX[name];
    if (!variants) return;
    const buffer = this.buffers.get(variants[Math.floor(Math.random() * variants.length)]);
    if (!buffer) return;

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter);
    const gain = this.ctx.createGain();
    gain.gain.value = volume;

    if (at) {
      const panner = this.ctx.createPanner();
      panner.panningModel = "HRTF";
      panner.distanceModel = "inverse";
      panner.refDistance = 2;
      panner.rolloffFactor = 1.1;
      if (panner.positionX) {
        panner.positionX.value = at.x;
        panner.positionY.value = at.y;
        panner.positionZ.value = at.z;
      } else {
        panner.setPosition(at.x, at.y, at.z);
      }
      source.connect(gain).connect(panner).connect(this.sfxBus);
    } else {
      source.connect(gain).connect(this.sfxBus);
    }
    source.start();
  }

  playMusic(name, fadeSeconds = 1.6) {
    this.pendingMusic = name;
    if (!this.ctx || !this.music.size || this.currentMusic === name) return;
    const t = this.ctx.currentTime;
    for (const [key, track] of this.music) {
      track.gain.gain.cancelScheduledValues(t);
      track.gain.gain.setValueAtTime(track.gain.gain.value, t);
      if (key === name) {
        if (track.element.paused) {
          track.element.currentTime = 0;
          track.element.play().catch(() => {});
        }
        track.gain.gain.linearRampToValueAtTime(1, t + fadeSeconds);
      } else {
        track.gain.gain.linearRampToValueAtTime(0, t + fadeSeconds);
        const element = track.element;
        setTimeout(() => {
          if (this.currentMusic !== key) element.pause();
        }, fadeSeconds * 1000 + 100);
      }
    }
    this.currentMusic = name;
  }

  setMusicVolume(value) {
    this.musicVolume = value;
    if (this.musicBus) this.musicBus.gain.value = value;
  }

  setSfxVolume(value) {
    this.sfxVolume = value;
    if (this.sfxBus) this.sfxBus.gain.value = value;
  }

  /** Focus: muffles the mix and drags the music down, like the rest of the world. */
  setSlowMotion(on) {
    if (!this.ctx) return;
    this.filter.frequency.setTargetAtTime(on ? 900 : 20000, this.ctx.currentTime, on ? 0.08 : 0.2);
    for (const { element } of this.music.values()) element.playbackRate = on ? 0.7 : 1;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 1;
  }
}

/** Converts a Babylon (left-handed) position to Web Audio's right-handed space. */
export function toAudioSpace(v) {
  return { x: v.x, y: v.y, z: -v.z };
}
