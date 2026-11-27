import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_FREQUENCY,
  MAX_FREQUENCY,
  MIN_FREQUENCY,
  WebAudioSynth,
} from "./synth.mjs";

class FakeAudioParam {
  constructor() {
    this.value = 0;
    this.events = [];
  }

  setValueAtTime(value, time) {
    this.value = value;
    this.events.push(["setValueAtTime", value, time]);
  }

  setTargetAtTime(value, time, constant) {
    this.value = value;
    this.events.push(["setTargetAtTime", value, time, constant]);
  }

  cancelScheduledValues(time) {
    this.events.push(["cancelScheduledValues", time]);
  }
}

class FakeNode {
  constructor() {
    this.connections = [];
    this.disconnected = false;
  }

  connect(node) {
    this.connections.push(node);
    return node;
  }

  disconnect() {
    this.disconnected = true;
    this.connections = [];
  }
}

class FakeGain extends FakeNode {
  constructor() {
    super();
    this.gain = new FakeAudioParam();
  }
}

class FakeOscillator extends FakeNode {
  constructor() {
    super();
    this.frequency = new FakeAudioParam();
    this.type = "sine";
    this.startTimes = [];
    this.stopTimes = [];
    this.onended = null;
  }

  start(time) {
    this.startTimes.push(time);
  }

  stop(time) {
    this.stopTimes.push(time);
  }
}

class FakeCompressor extends FakeNode {
  constructor() {
    super();
    this.threshold = new FakeAudioParam();
    this.ratio = new FakeAudioParam();
  }
}

class FakeAnalyser extends FakeNode {
  constructor() {
    super();
    this.fftSize = 0;
  }

  getByteTimeDomainData(buffer) {
    buffer.fill(128);
    buffer[0] = 255;
  }
}

class FakeAudioContext {
  static instances = [];

  constructor({ manualResume = false } = {}) {
    this.currentTime = 10;
    this.state = "suspended";
    this.destination = new FakeNode();
    this.oscillators = [];
    this.gains = [];
    this.closeCalls = 0;
    this.manualResume = manualResume;
    this._resumeResolvers = [];
    FakeAudioContext.instances.push(this);
  }

  createGain() {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }

  createDynamicsCompressor() {
    this.compressor = new FakeCompressor();
    return this.compressor;
  }

  createAnalyser() {
    this.analyser = new FakeAnalyser();
    return this.analyser;
  }

  createOscillator() {
    const oscillator = new FakeOscillator();
    this.oscillators.push(oscillator);
    return oscillator;
  }

  resume() {
    if (!this.manualResume) {
      this.state = "running";
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this._resumeResolvers.push(resolve);
    });
  }

  finishResume() {
    this.state = "running";
    for (const resolve of this._resumeResolvers.splice(0)) resolve();
  }

  close() {
    this.closeCalls += 1;
    this.state = "closed";
    return Promise.resolve();
  }
}

function sound(id = "sound-1", overrides = {}) {
  return {
    id,
    waveform: "sine",
    frequency: DEFAULT_FREQUENCY,
    volume: 0.3,
    ...overrides,
  };
}

test("exports the frequency limits used by the demo", () => {
  assert.equal(DEFAULT_FREQUENCY, 440);
  assert.equal(MIN_FREQUENCY, 20);
  assert.equal(MAX_FREQUENCY, 20000);
});

test("creates audio lazily, starts voices, updates parameters and stops cleanly", async () => {
  const synth = new WebAudioSynth({ AudioContext: FakeAudioContext });
  const instanceCount = FakeAudioContext.instances.length;
  assert.equal(synth.ctx, null);

  assert.equal(await synth.setPlaying(true, [sound()]), true);
  const ctx = FakeAudioContext.instances.at(-1);
  assert.equal(FakeAudioContext.instances.length, instanceCount + 1);
  assert.equal(ctx.state, "running");
  assert.equal(synth.activeVoiceCount, 1);
  assert.equal(synth.analyser.fftSize, 1024);
  assert.deepEqual(synth.masterGain.connections, [synth.compressor]);
  assert.deepEqual(synth.compressor.connections, [synth.analyser]);
  assert.deepEqual(synth.analyser.connections, [ctx.destination]);

  const oscillator = ctx.oscillators[0];
  assert.equal(oscillator.type, "sine");
  assert.equal(oscillator.frequency.value, 440);
  assert.deepEqual(oscillator.startTimes, [10]);

  assert.equal(synth.updateVoice(sound("sound-1", {
    waveform: "square",
    frequency: 880,
    volume: 0.5,
  })), true);
  assert.equal(oscillator.type, "square");
  assert.equal(oscillator.frequency.value, 880);
  assert.equal(synth.voices.get("sound-1").gain.gain.value, 0.5);

  synth.setMasterVolume(0.4);
  assert.equal(synth.masterGain.gain.value, 0.4);

  assert.equal(await synth.setPlaying(false), true);
  assert.equal(synth.activeVoiceCount, 0);
  assert.deepEqual(oscillator.stopTimes, [10.06]);
  oscillator.onended();
  assert.equal(oscillator.disconnected, true);
  assert.equal(oscillator.onended, null);
});

test("keeps sustained voices independent from momentary beep voices", async () => {
  const context = new FakeAudioContext();
  const synth = new WebAudioSynth({ context });
  await synth.setPlaying(true, [sound("sustained")]);

  assert.equal(await synth.startBeep([sound("preview-1"), sound("preview-2")]), true);
  assert.equal(synth.activeVoiceCount, 1);
  assert.equal(synth.activeBeepCount, 2);

  synth.stopBeep();
  assert.equal(synth.activeVoiceCount, 1);
  assert.equal(synth.activeBeepCount, 0);

  synth.stopAll();
  assert.equal(synth.activeVoiceCount, 0);
});

test("does not start a delayed beep after it has been released", async () => {
  const context = new FakeAudioContext({ manualResume: true });
  const synth = new WebAudioSynth({ context });

  const pendingStart = synth.startBeep([sound()]);
  synth.stopBeep();
  context.finishResume();

  assert.equal(await pendingStart, false);
  assert.equal(synth.activeBeepCount, 0);
  assert.equal(context.oscillators.length, 0);
});

test("does not start delayed playback after stopAll", async () => {
  const context = new FakeAudioContext({ manualResume: true });
  const synth = new WebAudioSynth({ context });

  const pendingStart = synth.setPlaying(true, [sound()]);
  synth.stopAll();
  context.finishResume();

  assert.equal(await pendingStart, false);
  assert.equal(synth.activeVoiceCount, 0);
  assert.equal(context.oscillators.length, 0);
});

test("exposes analyser data only after the audio graph exists", async () => {
  const synth = new WebAudioSynth({ AudioContext: FakeAudioContext });
  const buffer = new Uint8Array(synth.fftSize);
  assert.equal(synth.getTimeDomainData(buffer), false);

  await synth.setPlaying(true, [sound()]);
  assert.equal(synth.getTimeDomainData(buffer), true);
  assert.equal(buffer[0], 255);
  assert.equal(buffer[1], 128);
});

test("validates sounds before creating audio", async () => {
  const synth = new WebAudioSynth({ AudioContext: FakeAudioContext });
  const instanceCount = FakeAudioContext.instances.length;

  await assert.rejects(
    synth.setPlaying(true, [sound("bad", { frequency: 0 })]),
    /frequency/,
  );
  assert.equal(FakeAudioContext.instances.length, instanceCount);
  assert.equal(synth.startVoice(sound()), false);
});

test("disposes owned and injected contexts with the correct ownership", async () => {
  const externalContext = new FakeAudioContext();
  const externalSynth = new WebAudioSynth({ context: externalContext });
  await externalSynth.setPlaying(true, [sound()]);
  await externalSynth.dispose();

  assert.equal(externalContext.closeCalls, 0);
  assert.equal(externalContext.oscillators[0].disconnected, true);
  assert.equal(externalSynth.masterGain, null);
  assert.equal(externalSynth.isDisposed, true);
  assert.throws(() => externalSynth.ensureContext(), /disposed/);

  const ownedSynth = new WebAudioSynth({ AudioContext: FakeAudioContext });
  await ownedSynth.setPlaying(true, [sound()]);
  const ownedContext = ownedSynth.ctx;
  await ownedSynth.dispose();
  assert.equal(ownedContext.closeCalls, 1);
  await ownedSynth.dispose();
  assert.equal(ownedContext.closeCalls, 1);
});
