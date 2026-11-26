const DEFAULT_FREQUENCIES = [262, 330, 392, 440, 523, 659];
const MIN_FREQ = 20;
const MAX_FREQ = 20000;
const RANGE_MAX_FREQ = 2000;

class WebAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.analyser = null;
    this.voices = new Map();
    this.beepVoices = [];
  }

  ensureContext() {
    if (this.ctx) return this.ctx;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      throw new Error("当前浏览器不支持 Web Audio API");
    }

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(0.85, this.ctx.currentTime);

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.setValueAtTime(-12, this.ctx.currentTime);
    this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);

    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;

    this.masterGain.connect(this.compressor);
    this.compressor.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);

    return this.ctx;
  }

  _createVoiceNode(sound) {
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = sound.waveform;
    osc.frequency.setValueAtTime(sound.frequency, now);

    gain.gain.setValueAtTime(0, now);
    gain.gain.setTargetAtTime(sound.volume, now, 0.015);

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
    gain.gain.setTargetAtTime(0, now, 0.012);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.stop(now + 0.06);
  }

  startVoice(sound) {
    if (!this.ctx) return;
    this.stopVoice(sound.id);
    this.voices.set(sound.id, this._createVoiceNode(sound));
  }

  stopVoice(id) {
    const voice = this.voices.get(id);
    if (!voice || !this.ctx) return;

    this.voices.delete(id);
    this._releaseVoiceNode(voice);
  }

  updateVoice(sound) {
    const voice = this.voices.get(sound.id);
    if (!voice || !this.ctx) return;

    const now = this.ctx.currentTime;
    voice.osc.type = sound.waveform;
    voice.osc.frequency.setTargetAtTime(sound.frequency, now, 0.015);
    voice.gain.gain.setTargetAtTime(sound.volume, now, 0.015);
  }

  async setPlaying(playing, sounds) {
    if (playing) {
      const ctx = this.ensureContext();
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      for (const sound of sounds) {
        if (!this.voices.has(sound.id)) {
          this.startVoice(sound);
        }
      }
      return;
    }

    this.stopAll();
  }

  stopAll() {
    for (const id of [...this.voices.keys()]) {
      this.stopVoice(id);
    }
  }

  async startBeep(sounds, isStillActive) {
    if (!sounds || sounds.length === 0) return;

    const ctx = this.ensureContext();
    if (ctx.state === "suspended") {
      await ctx.resume();
    }

    if (!isStillActive()) return;

    this.stopBeep();
    for (const sound of sounds) {
      this.beepVoices.push(this._createVoiceNode(sound));
    }
  }

  stopBeep() {
    if (this.beepVoices.length === 0) return;

    const voicesToStop = this.beepVoices;
    this.beepVoices = [];
    for (const voice of voicesToStop) {
      this._releaseVoiceNode(voice);
    }
  }

  getTimeDomainData(buffer) {
    if (!this.analyser) return false;
    this.analyser.getByteTimeDomainData(buffer);
    return true;
  }
}

const audioEngine = new WebAudioEngine();
const sounds = [];
let nextSoundNumber = 1;
let isPlaying = false;
let isBeepActive = false;
let beepSessionId = 0;
let animationFrameId = null;

const masterToggleBtn = document.getElementById("master-toggle");
const beepBtn = document.getElementById("beep-btn");
const addSoundBtn = document.getElementById("add-sound");
const clearSoundsBtn = document.getElementById("clear-sounds");
const statusMessage = document.getElementById("status-message");
const soundListEl = document.getElementById("sound-list");
const emptyStateEl = document.getElementById("empty-state");
const cardTemplate = document.getElementById("sound-card-template");
const visualizerCanvas = document.getElementById("visualizer");
const visualizerCtx = visualizerCanvas.getContext("2d");

function clampFrequency(value) {
  if (!Number.isFinite(value)) return 440;
  return Math.min(MAX_FREQ, Math.max(MIN_FREQ, Math.round(value)));
}

function createSoundConfig() {
  const index = nextSoundNumber++;
  const frequency = DEFAULT_FREQUENCIES[(index - 1) % DEFAULT_FREQUENCIES.length];
  return {
    id: `sound-${index}`,
    name: `声音 #${index}`,
    waveform: "sine",
    frequency,
    volume: 0.3,
  };
}

function updateControlsUI(customStatus) {
  masterToggleBtn.setAttribute("aria-pressed", String(isPlaying));
  masterToggleBtn.textContent = isPlaying ? "暂停" : "播放";

  const hasSounds = sounds.length > 0;
  clearSoundsBtn.setAttribute("aria-disabled", String(!hasSounds));
  emptyStateEl.hidden = hasSounds;

  if (customStatus) {
    statusMessage.textContent = customStatus;
    return;
  }

  const playStateText = isPlaying ? "正在播放" : "已暂停";
  statusMessage.textContent = `${playStateText} · 当前 ${sounds.length} 个声音`;
}

function createSoundCard(sound) {
  const fragment = cardTemplate.content.cloneNode(true);
  const card = fragment.querySelector(".sound-card");
  card.dataset.soundId = sound.id;

  const titleEl = card.querySelector(".sound-card-title");
  titleEl.textContent = sound.name;

  const removeBtn = card.querySelector(".btn-remove");
  removeBtn.setAttribute("aria-label", `删除 ${sound.name}`);
  removeBtn.addEventListener("click", () => removeSound(sound.id));

  const radioName = `waveform-${sound.id}`;
  card.querySelectorAll(".waveform-option").forEach((optionEl) => {
    const radio = optionEl.querySelector('input[type="radio"]');
    const label = optionEl.querySelector("label");
    const radioId = `${sound.id}-wave-${radio.value}`;

    radio.id = radioId;
    radio.name = radioName;
    radio.checked = radio.value === sound.waveform;
    label.setAttribute("for", radioId);

    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      sound.waveform = radio.value;
      audioEngine.updateVoice(sound);
    });
  });

  const freqLabel = card.querySelector(".freq-label");
  const freqRange = card.querySelector(".freq-range");
  const freqNumber = card.querySelector(".freq-number");
  const freqReadout = card.querySelector(".freq-readout");
  const freqRangeId = `${sound.id}-freq`;

  freqLabel.setAttribute("for", freqRangeId);
  freqRange.id = freqRangeId;
  freqRange.value = String(Math.min(RANGE_MAX_FREQ, sound.frequency));
  freqNumber.value = String(sound.frequency);
  freqNumber.setAttribute("aria-label", `${sound.name} 频率数值 (Hz)`);
  freqReadout.textContent = `${sound.frequency} Hz`;

  const applyFrequency = (rawValue) => {
    const nextFreq = clampFrequency(Number(rawValue));
    sound.frequency = nextFreq;
    freqRange.value = String(Math.min(RANGE_MAX_FREQ, nextFreq));
    freqNumber.value = String(nextFreq);
    freqReadout.textContent = `${nextFreq} Hz`;
    audioEngine.updateVoice(sound);
  };

  freqRange.addEventListener("input", () => applyFrequency(freqRange.value));
  freqNumber.addEventListener("input", () => {
    const parsed = Number(freqNumber.value);
    if (Number.isFinite(parsed) && parsed >= MIN_FREQ && parsed <= MAX_FREQ) {
      sound.frequency = Math.round(parsed);
      freqRange.value = String(Math.min(RANGE_MAX_FREQ, sound.frequency));
      freqReadout.textContent = `${sound.frequency} Hz`;
      audioEngine.updateVoice(sound);
    }
  });
  freqNumber.addEventListener("blur", () => applyFrequency(freqNumber.value));

  const volLabel = card.querySelector(".vol-label");
  const volRange = card.querySelector(".vol-range");
  const volReadout = card.querySelector(".vol-readout");
  const volId = `${sound.id}-vol`;

  volLabel.setAttribute("for", volId);
  volRange.id = volId;
  volRange.value = String(sound.volume);
  volReadout.textContent = `${Math.round(sound.volume * 100)}%`;

  volRange.addEventListener("input", () => {
    const vol = Math.min(1, Math.max(0, Number(volRange.value)));
    sound.volume = vol;
    volReadout.textContent = `${Math.round(vol * 100)}%`;
    audioEngine.updateVoice(sound);
  });

  return card;
}

function addSound() {
  const sound = createSoundConfig();
  sounds.push(sound);
  const card = createSoundCard(sound);
  soundListEl.append(card);

  if (isPlaying) {
    audioEngine.startVoice(sound);
  }

  updateControlsUI();
}

function removeSound(id) {
  const index = sounds.findIndex((item) => item.id === id);
  if (index === -1) return;

  const removed = sounds[index];
  sounds.splice(index, 1);
  audioEngine.stopVoice(id);

  const card = soundListEl.querySelector(`[data-sound-id="${id}"]`);
  const nextFocusTarget =
    card?.nextElementSibling?.querySelector(".btn-remove") ||
    card?.previousElementSibling?.querySelector(".btn-remove") ||
    addSoundBtn;

  card?.remove();

  if (sounds.length === 0 && isPlaying) {
    isPlaying = false;
    stopVisualizer();
  }

  updateControlsUI(`已删除 ${removed.name} · 剩余 ${sounds.length} 个声音`);
  nextFocusTarget?.focus();
}

function clearAllSounds() {
  if (sounds.length === 0) return;

  stopBeepHold();
  audioEngine.stopAll();
  sounds.length = 0;
  soundListEl.replaceChildren();
  isPlaying = false;
  stopVisualizer();

  updateControlsUI("已删除所有声音");
  addSoundBtn.focus();
}

async function togglePlayback() {
  if (!isPlaying && sounds.length === 0) {
    updateControlsUI("当前没有声音，请先添加声音");
    return;
  }

  const nextPlaying = !isPlaying;
  try {
    await audioEngine.setPlaying(nextPlaying, sounds);
    isPlaying = nextPlaying;
    updateControlsUI();

    if (isPlaying) {
      startVisualizer();
    } else {
      stopVisualizer();
    }
  } catch (error) {
    isPlaying = false;
    stopVisualizer();
    updateControlsUI(`音频启动失败：${error.message}`);
  }
}

async function startBeepHold() {
  if (isBeepActive) return;

  if (sounds.length === 0) {
    updateControlsUI("当前没有声音，请先添加声音");
    return;
  }

  const soundSnapshots = sounds.map((sound) => ({ ...sound }));
  isBeepActive = true;
  const sessionId = ++beepSessionId;
  beepBtn.classList.add("is-beeping");
  updateControlsUI(`按住 Beep 播放中（${soundSnapshots.length} 个声音）`);
  startVisualizer();

  try {
    await audioEngine.startBeep(soundSnapshots, () => sessionId === beepSessionId && isBeepActive);
  } catch (error) {
    stopBeepHold();
    updateControlsUI(`Beep 播放失败：${error.message}`);
  }
}

function stopBeepHold() {
  if (!isBeepActive) return;

  isBeepActive = false;
  beepSessionId += 1;
  beepBtn.classList.remove("is-beeping");
  audioEngine.stopBeep();

  if (!isPlaying) {
    stopVisualizer();
  }
  updateControlsUI();
}

function drawIdleLine() {
  if (!visualizerCtx) return;
  const { width, height } = visualizerCanvas;
  visualizerCtx.clearRect(0, 0, width, height);
  visualizerCtx.strokeStyle = getComputedStyle(document.documentElement)
    .getPropertyValue("--border")
    .trim() || "#94a3b8";
  visualizerCtx.lineWidth = 1.5;
  visualizerCtx.beginPath();
  visualizerCtx.moveTo(0, height / 2);
  visualizerCtx.lineTo(width, height / 2);
  visualizerCtx.stroke();
}

function startVisualizer() {
  if (!visualizerCtx || animationFrameId !== null) return;
  const buffer = new Uint8Array(audioEngine.analyser?.fftSize || 1024);

  const render = () => {
    if (!isPlaying && !isBeepActive) {
      animationFrameId = null;
      drawIdleLine();
      return;
    }

    const hasData = audioEngine.getTimeDomainData(buffer);
    const { width, height } = visualizerCanvas;
    visualizerCtx.clearRect(0, 0, width, height);

    if (!hasData) {
      drawIdleLine();
      animationFrameId = requestAnimationFrame(render);
      return;
    }

    const accentColor = getComputedStyle(document.documentElement)
      .getPropertyValue("--accent")
      .trim() || "#2563eb";
    visualizerCtx.strokeStyle = accentColor;
    visualizerCtx.lineWidth = 2;
    visualizerCtx.beginPath();

    const sliceWidth = width / buffer.length;
    let x = 0;
    for (let i = 0; i < buffer.length; i++) {
      const normalized = buffer[i] / 128.0;
      const y = (normalized * height) / 2;
      if (i === 0) {
        visualizerCtx.moveTo(x, y);
      } else {
        visualizerCtx.lineTo(x, y);
      }
      x += sliceWidth;
    }
    visualizerCtx.stroke();

    animationFrameId = requestAnimationFrame(render);
  };

  animationFrameId = requestAnimationFrame(render);
}

function stopVisualizer() {
  if (animationFrameId !== null) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }
  drawIdleLine();
}

function setupToolbarFallback() {
  const toolbar = document.querySelector('[role="toolbar"]');
  if (!toolbar || "focusGroup" in HTMLElement.prototype) return;

  const items = Array.from(toolbar.querySelectorAll('button[type="button"]'));
  if (items.length === 0) return;

  items.forEach((btn, index) => {
    btn.tabIndex = index === 0 ? 0 : -1;
  });

  toolbar.addEventListener("focusin", ({ target }) => {
    if (items.includes(target)) {
      items.forEach((btn) => {
        btn.tabIndex = btn === target ? 0 : -1;
      });
    }
  });

  toolbar.addEventListener("keydown", (event) => {
    const currentIndex = items.indexOf(document.activeElement);
    if (currentIndex === -1) return;

    const isRtl = getComputedStyle(toolbar).direction === "rtl";
    let nextIndex = null;

    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + (isRtl ? -1 : 1) + items.length) % items.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex + (isRtl ? 1 : -1) + items.length) % items.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = items.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      items[nextIndex].focus();
    }
  });
}

masterToggleBtn.addEventListener("click", togglePlayback);

beepBtn.addEventListener("pointerdown", (event) => {
  if (event.pointerType === "mouse" && event.button !== 0) return;
  try {
    beepBtn.setPointerCapture?.(event.pointerId);
  } catch {
    // Ignore pointer capture errors on synthetic events
  }
  startBeepHold();
});
beepBtn.addEventListener("pointerup", stopBeepHold);
beepBtn.addEventListener("pointercancel", stopBeepHold);
beepBtn.addEventListener("keydown", (event) => {
  if ((event.key === " " || event.key === "Enter") && !event.repeat) {
    event.preventDefault();
    startBeepHold();
  }
});
beepBtn.addEventListener("keyup", (event) => {
  if (event.key === " " || event.key === "Enter") {
    event.preventDefault();
    stopBeepHold();
  }
});
beepBtn.addEventListener("blur", stopBeepHold);
window.addEventListener("pointerup", stopBeepHold);
window.addEventListener("pointercancel", stopBeepHold);
window.addEventListener("blur", stopBeepHold);

addSoundBtn.addEventListener("click", addSound);
clearSoundsBtn.addEventListener("click", clearAllSounds);

setupToolbarFallback();
addSound();
drawIdleLine();
