export const DEFAULT_FREQUENCY = 440;
export const MIN_FREQUENCY = 20;
export const MAX_FREQUENCY = 20000;
export const WAVEFORMS = Object.freeze(["sine", "square", "triangle", "sawtooth"]);

function assertRange(name, value, min, max) {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${name} must be between ${min} and ${max}.`);
  }
}

function validateSound(sound) {
  if (!sound || (typeof sound.id !== "string" && typeof sound.id !== "number")) {
    throw new TypeError("Each sound needs a string or number id.");
  }
  if (!WAVEFORMS.includes(sound.waveform)) {
    throw new RangeError(`Unsupported waveform: ${sound.waveform}`);
  }
  assertRange("frequency", sound.frequency, MIN_FREQUENCY, MAX_FREQUENCY);
  assertRange("volume", sound.volume, 0, 1);
  return sound;
}

function snapshotSounds(sounds) {
  if (!Array.isArray(sounds)) {
    throw new TypeError("sounds must be an array.");
  }
  return sounds.map((sound) => ({ ...validateSound(sound) }));
}

/**
 * Dependency-free, multi-voice Web Audio synthesizer.
 *
 * The AudioContext is created lazily after a user-initiated playback call.
 * No DOM APIs are used, so this module can be moved to another project as-is.
 */
export class WebAudioSynth {
  constructor({
    context = null,
    AudioContext: AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext,
    masterVolume = 0.85,
    fftSize = 1024,
    attackTime = 0.015,
    releaseTime = 0.012,
    stopDelay = 0.06,
  } = {}) {
    assertRange("masterVolume", masterVolume, 0, 1);
    assertRange("attackTime", attackTime, 0.001, 1);
    assertRange("releaseTime", releaseTime, 0.001, 1);
    assertRange("stopDelay", stopDelay, 0, 1);

    this.ctx = context;
    this.masterGain = null;
    this.compressor = null;
    this.analyser = null;
    this.voices = new Map();
    this.beepVoices = [];

    this.masterVolume = masterVolume;
    this.fftSize = fftSize;
    this.attackTime = attackTime;
    this.releaseTime = releaseTime;
    this.stopDelay = stopDelay;

    this._AudioContextClass = AudioContextClass;
    this._ownsContext = context === null;
    this._disposed = false;
    this._playbackRequestId = 0;
    this._beepRequestId = 0;

    if (this.ctx) {
      this._setupGraph();
    }
  }

  get activeVoiceCount() {
    return this.voices.size;
  }

  get activeBeepCount() {
    return this.beepVoices.length;
  }

  get isDisposed() {
    return this._disposed;
  }

  ensureContext() {
    if (this._disposed) {
      throw new Error("This synthesizer has been disposed.");
    }

    if (!this.ctx) {
      if (typeof this._AudioContextClass !== "function") {
        throw new Error("Web Audio API is not supported in this environment.");
      }
      this.ctx = new this._AudioContextClass();
    }

    if (!this.masterGain) {
      this._setupGraph();
    }
    return this.ctx;
  }

  _setupGraph() {
    const now = this.ctx.currentTime;
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(this.masterVolume, now);

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.setValueAtTime(-12, now);
    this.compressor.ratio.setValueAtTime(6, now);

    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = this.fftSize;

    this.masterGain.connect(this.compressor);
    this.compressor.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);
  }

  async _resumeContext() {
    if (this.ctx.state === "closed") {
      throw new Error("The AudioContext is closed.");
    }
    if (this.ctx.state === "suspended") {
      await this.ctx.resume();
    }
  }

  _createVoiceNode(sound) {
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = sound.waveform;
    osc.frequency.setValueAtTime(sound.frequency, now);

    gain.gain.setValueAtTime(0, now);
    gain.gain.setTargetAtTime(sound.volume, now, this.attackTime);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);

    return { osc, gain };
  }

  _releaseVoiceNode(voice) {
    if (!voice || !this.ctx) return;

    const now = this.ctx.currentTime;
    const { osc, gain } = voice;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, this.releaseTime);
    osc.onended = () => {
      osc.onended = null;
      osc.disconnect();
      gain.disconnect();
    };
    osc.stop(now + this.stopDelay);
  }

  startVoice(sound) {
    if (!this.ctx || this._disposed) return false;

    validateSound(sound);
    this.stopVoice(sound.id);
    this.voices.set(sound.id, this._createVoiceNode(sound));
    return true;
  }

  stopVoice(id) {
    const voice = this.voices.get(id);
    if (!voice) return false;

    this.voices.delete(id);
    this._releaseVoiceNode(voice);
    return true;
  }

  updateVoice(sound) {
    const voice = this.voices.get(sound?.id);
    if (!voice || !this.ctx) return false;

    validateSound(sound);
    const now = this.ctx.currentTime;
    voice.osc.type = sound.waveform;
    voice.osc.frequency.setTargetAtTime(sound.frequency, now, this.attackTime);
    voice.gain.gain.setTargetAtTime(sound.volume, now, this.attackTime);
    return true;
  }

  async setPlaying(playing, sounds = []) {
    if (!playing) {
      this.stopAll();
      return true;
    }

    const soundSnapshots = snapshotSounds(sounds);
    const requestId = ++this._playbackRequestId;
    this.ensureContext();
    await this._resumeContext();

    if (requestId !== this._playbackRequestId || this._disposed) {
      return false;
    }

    for (const sound of soundSnapshots) {
      if (!this.voices.has(sound.id)) {
        this.startVoice(sound);
      }
    }
    return true;
  }

  stopAll() {
    this._playbackRequestId += 1;
    for (const id of [...this.voices.keys()]) {
      this.stopVoice(id);
    }
  }

  async startBeep(sounds) {
    const soundSnapshots = snapshotSounds(sounds);
    if (soundSnapshots.length === 0) return false;

    const requestId = ++this._beepRequestId;
    this.ensureContext();
    await this._resumeContext();

    // stopBeep() invalidates an in-flight start, preventing late audio after release.
    if (requestId !== this._beepRequestId || this._disposed) {
      return false;
    }

    this._stopBeepNodes();
    for (const sound of soundSnapshots) {
      this.beepVoices.push(this._createVoiceNode(sound));
    }
    return true;
  }

  _stopBeepNodes() {
    const voicesToStop = this.beepVoices;
    this.beepVoices = [];
    for (const voice of voicesToStop) {
      this._releaseVoiceNode(voice);
    }
  }

  stopBeep() {
    this._beepRequestId += 1;
    this._stopBeepNodes();
  }

  setMasterVolume(volume) {
    assertRange("masterVolume", volume, 0, 1);
    this.masterVolume = volume;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(volume, this.ctx.currentTime, this.attackTime);
    }
  }

  getTimeDomainData(buffer) {
    if (!this.analyser) return false;
    this.analyser.getByteTimeDomainData(buffer);
    return true;
  }

  async dispose({ closeContext = this._ownsContext } = {}) {
    if (this._disposed) return;
    this._disposed = true;
    this._playbackRequestId += 1;
    this._beepRequestId += 1;

    const ctx = this.ctx;
    const allVoices = [...this.voices.values(), ...this.beepVoices];
    this.voices.clear();
    this.beepVoices = [];

    for (const { osc, gain } of allVoices) {
      osc.onended = null;
      try {
        osc.stop();
      } catch {
        // The oscillator may already have ended.
      }
      osc.disconnect();
      gain.disconnect();
    }

    this.masterGain?.disconnect();
    this.compressor?.disconnect();
    this.analyser?.disconnect();
    this.masterGain = null;
    this.compressor = null;
    this.analyser = null;
    this.ctx = null;

    if (closeContext && ctx && ctx.state !== "closed") {
      await ctx.close();
    }
  }
}

export default WebAudioSynth;
