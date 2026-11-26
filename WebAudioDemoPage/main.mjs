const DEFAULT_FREQUENCY = 440;
const MIN_FREQ = 20;
const MAX_FREQ = 20000;
const SLIDER_STEPS = 1000;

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
let holdWaveform = false;
let heldWaveformData = null;
let heldWaveformStrokeVar = "--live";
let beepSessionId = 0;
let animationFrameId = null;

const masterToggleBtn = document.getElementById("master-toggle");
const beepBtn = document.getElementById("beep-btn");
const addSoundBtn = document.getElementById("add-sound");
const clearSoundsBtn = document.getElementById("clear-sounds");
const toggleSelectAllBtn = document.getElementById("toggle-select-all");
const holdWaveformBtn = document.getElementById("hold-waveform");
const emptyAddSoundBtn = document.getElementById("empty-add-sound");
const statusPill = document.getElementById("status-pill");
const statusMessage = document.getElementById("status-message");
const soundListEl = document.getElementById("sound-list");
const emptyStateEl = document.getElementById("empty-state");
const cardTemplate = document.getElementById("sound-card-template");
const visualizerWrap = document.getElementById("visualizer-wrap");
const visualizerCanvas = document.getElementById("visualizer");
const visualizerCtx = visualizerCanvas.getContext("2d");

function clampFrequency(value) {
  if (!Number.isFinite(value)) return DEFAULT_FREQUENCY;
  return Math.min(MAX_FREQ, Math.max(MIN_FREQ, Math.round(value)));
}

function freqToSliderPos(freq) {
  const clamped = clampFrequency(freq);
  const ratio = Math.log(clamped / MIN_FREQ) / Math.log(MAX_FREQ / MIN_FREQ);
  return Math.round(ratio * SLIDER_STEPS);
}

function sliderPosToFreq(pos) {
  const ratio = Math.min(1, Math.max(0, Number(pos) / SLIDER_STEPS));
  return clampFrequency(MIN_FREQ * Math.pow(MAX_FREQ / MIN_FREQ, ratio));
}

function syncSliderFill(slider) {
  slider.style.setProperty("--attr-min", slider.min || "0");
  slider.style.setProperty("--attr-max", slider.max || "100");
  slider.style.setProperty("--control-value", slider.value);
}

function createSoundConfig() {
  const index = nextSoundNumber++;
  return {
    id: `sound-${index}`,
    number: index,
    name: `信号源 #${index}`,
    selected: true,
    waveform: "sine",
    frequency: DEFAULT_FREQUENCY,
    volume: 0.3,
  };
}

function getSelectedSounds() {
  return sounds.filter((sound) => sound.selected);
}

function syncCardVisualState(card, sound) {
  const active = isPlaying || isBeepActive;
  const muted = sound.volume <= 0;
  card.classList.toggle("is-live", active && sound.selected && !muted);
  card.classList.toggle("is-muted", muted);
  card.classList.toggle("is-unselected", !sound.selected);
}

function syncAllCardVisualStates() {
  for (const sound of sounds) {
    const card = soundListEl.querySelector(`[data-sound-id="${sound.id}"]`);
    if (card) {
      syncCardVisualState(card, sound);
    }
  }
}

function updateControlsUI({ errorMessage, srAnnouncement } = {}) {
  masterToggleBtn.setAttribute("aria-pressed", String(isPlaying));
  holdWaveformBtn.setAttribute("aria-pressed", String(holdWaveform));

  const hasSounds = sounds.length > 0;
  const selectedCount = getSelectedSounds().length;
  const hasSelected = selectedCount > 0;
  const selectAllState = !hasSounds
    ? "false"
    : selectedCount === sounds.length
      ? "true"
      : selectedCount > 0
        ? "mixed"
        : "false";
  const countSummary =
    selectedCount === sounds.length
      ? `${sounds.length} 信号源`
      : `已选 ${selectedCount}/${sounds.length} 信号源`;

  masterToggleBtn.setAttribute("aria-disabled", String(!isPlaying && !hasSelected));
  beepBtn.setAttribute("aria-disabled", String(!hasSelected));
  clearSoundsBtn.setAttribute("aria-disabled", String(!hasSounds));
  toggleSelectAllBtn.setAttribute("aria-pressed", selectAllState);
  toggleSelectAllBtn.setAttribute("aria-disabled", String(!hasSounds));
  emptyStateEl.hidden = hasSounds;

  if (errorMessage) {
    statusPill.dataset.state = "error";
    statusMessage.textContent = errorMessage;
  } else if (isBeepActive) {
    statusPill.dataset.state = "beeping";
    statusMessage.textContent = `试听 · ${selectedCount} 信号源`;
  } else if (isPlaying) {
    statusPill.dataset.state = "playing";
    statusMessage.textContent = srAnnouncement || countSummary;
  } else {
    statusPill.dataset.state = "idle";
    statusMessage.textContent = srAnnouncement || countSummary;
  }

  syncAllCardVisualStates();
}

function createSoundCard(sound) {
  const fragment = cardTemplate.content.cloneNode(true);
  const card = fragment.querySelector(".sound-card");
  card.dataset.soundId = sound.id;

  const selectCheckbox = card.querySelector(".sound-select");
  selectCheckbox.id = `${sound.id}-select`;
  selectCheckbox.checked = sound.selected;
  selectCheckbox.setAttribute("aria-label", `选择 ${sound.name}`);
  selectCheckbox.addEventListener("change", () => {
    sound.selected = selectCheckbox.checked;
    if (isPlaying) {
      if (sound.selected) {
        audioEngine.startVoice(sound);
      } else {
        audioEngine.stopVoice(sound.id);
      }
    }
    updateControlsUI();
  });

  const badgeEl = card.querySelector(".channel-badge");
  badgeEl.textContent = `#${sound.number}`;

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
  const freqRangeId = `${sound.id}-freq`;

  freqLabel.setAttribute("for", freqRangeId);
  freqRange.id = freqRangeId;
  freqRange.value = String(freqToSliderPos(sound.frequency));
  freqRange.setAttribute("aria-valuetext", `${sound.frequency} Hz`);
  syncSliderFill(freqRange);

  freqNumber.value = String(sound.frequency);
  freqNumber.setAttribute("aria-label", `${sound.name} 频率数值 (Hz)`);

  const updateFreqUI = (freq) => {
    sound.frequency = freq;
    freqRange.value = String(freqToSliderPos(freq));
    freqRange.setAttribute("aria-valuetext", `${freq} Hz`);
    syncSliderFill(freqRange);
    freqNumber.value = String(freq);
    audioEngine.updateVoice(sound);
  };

  freqRange.addEventListener("input", () => {
    updateFreqUI(sliderPosToFreq(freqRange.value));
  });

  freqNumber.addEventListener("input", () => {
    const parsed = Number(freqNumber.value);
    if (Number.isFinite(parsed) && parsed >= MIN_FREQ && parsed <= MAX_FREQ) {
      const rounded = Math.round(parsed);
      sound.frequency = rounded;
      freqRange.value = String(freqToSliderPos(rounded));
      freqRange.setAttribute("aria-valuetext", `${rounded} Hz`);
      syncSliderFill(freqRange);
      audioEngine.updateVoice(sound);
    }
  });

  freqNumber.addEventListener("blur", () => {
    updateFreqUI(clampFrequency(Number(freqNumber.value)));
  });

  const volLabel = card.querySelector(".vol-label");
  const volRange = card.querySelector(".vol-range");
  const volReadout = card.querySelector(".vol-readout");
  const volId = `${sound.id}-vol`;

  volLabel.setAttribute("for", volId);
  volRange.id = volId;
  volRange.value = String(sound.volume);
  const initialPercent = Math.round(sound.volume * 100);
  volRange.setAttribute("aria-valuetext", `${initialPercent}%`);
  syncSliderFill(volRange);
  volReadout.textContent = `${initialPercent}%`;

  volRange.addEventListener("input", () => {
    const vol = Math.min(1, Math.max(0, Number(volRange.value)));
    const percent = Math.round(vol * 100);
    sound.volume = vol;
    volReadout.textContent = `${percent}%`;
    volRange.setAttribute("aria-valuetext", `${percent}%`);
    syncSliderFill(volRange);
    syncCardVisualState(card, sound);
    audioEngine.updateVoice(sound);
  });

  syncCardVisualState(card, sound);
  return card;
}

function addSound() {
  const sound = createSoundConfig();
  sounds.push(sound);
  const card = createSoundCard(sound);
  soundListEl.append(card);

  if (isPlaying && sound.selected) {
    audioEngine.startVoice(sound);
  }

  updateControlsUI();
  return card;
}

function removeSound(id) {
  const index = sounds.findIndex((item) => item.id === id);
  if (index === -1) return;

  sounds.splice(index, 1);
  audioEngine.stopVoice(id);

  const card = soundListEl.querySelector(`[data-sound-id="${id}"]`);
  const nextFocusTarget =
    card?.nextElementSibling?.querySelector(".btn-remove") ||
    card?.previousElementSibling?.querySelector(".btn-remove") ||
    emptyAddSoundBtn;

  card?.remove();

  if (sounds.length === 0 && isPlaying) {
    isPlaying = false;
    stopVisualizer();
  }

  updateControlsUI();
  nextFocusTarget?.focus();
}

function clearAllSounds() {
  if (clearSoundsBtn.getAttribute("aria-disabled") === "true" || sounds.length === 0) return;

  stopBeepHold();
  audioEngine.stopAll();
  sounds.length = 0;
  soundListEl.replaceChildren();
  isPlaying = false;
  stopVisualizer();

  updateControlsUI();
  emptyAddSoundBtn.focus();
}

function toggleSelectAll() {
  if (toggleSelectAllBtn.getAttribute("aria-disabled") === "true" || sounds.length === 0) {
    return;
  }

  const nextSelected = getSelectedSounds().length < sounds.length;

  for (const sound of sounds) {
    if (sound.selected === nextSelected) continue;
    sound.selected = nextSelected;

    const checkbox = soundListEl.querySelector(`[data-sound-id="${sound.id}"] .sound-select`);
    if (checkbox) {
      checkbox.checked = nextSelected;
    }

    if (isPlaying) {
      if (nextSelected) {
        audioEngine.startVoice(sound);
      } else {
        audioEngine.stopVoice(sound.id);
      }
    }
  }

  updateControlsUI();
}

function toggleHoldWaveform() {
  holdWaveform = !holdWaveform;
  if (!holdWaveform) {
    heldWaveformData = null;
    if (!isPlaying && !isBeepActive) {
      drawIdleOrHeldWaveform();
    }
  }
  syncVisualizerHeldState();
  updateControlsUI();
}

async function togglePlayback() {
  const selectedSounds = getSelectedSounds();
  if (masterToggleBtn.getAttribute("aria-disabled") === "true" || (!isPlaying && selectedSounds.length === 0)) {
    return;
  }

  const nextPlaying = !isPlaying;
  try {
    await audioEngine.setPlaying(nextPlaying, selectedSounds);
    isPlaying = nextPlaying;
    updateControlsUI();

    if (isPlaying) {
      startVisualizer();
    } else if (!isBeepActive) {
      stopVisualizer();
    }
  } catch (error) {
    isPlaying = false;
    stopVisualizer();
    updateControlsUI({ errorMessage: error.message });
  }
}

async function startBeepHold() {
  const selectedSounds = getSelectedSounds();
  if (isBeepActive || beepBtn.getAttribute("aria-disabled") === "true" || selectedSounds.length === 0) {
    return;
  }

  const soundSnapshots = selectedSounds.map((sound) => ({ ...sound }));
  isBeepActive = true;
  const sessionId = ++beepSessionId;
  beepBtn.classList.add("is-beeping");
  updateControlsUI();
  startVisualizer();

  try {
    await audioEngine.startBeep(soundSnapshots, () => sessionId === beepSessionId && isBeepActive);
  } catch (error) {
    stopBeepHold();
    updateControlsUI({ errorMessage: error.message });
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

function resizeCanvasForDpr() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = visualizerCanvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  const targetWidth = Math.round(rect.width * dpr);
  const targetHeight = Math.round(rect.height * dpr);
  if (visualizerCanvas.width !== targetWidth || visualizerCanvas.height !== targetHeight) {
    visualizerCanvas.width = targetWidth;
    visualizerCanvas.height = targetHeight;
  }
}

function syncVisualizerHeldState() {
  const isHeld = !isPlaying && !isBeepActive && holdWaveform && heldWaveformData !== null;
  visualizerWrap.dataset.waveformHeld = String(isHeld);
}

function drawIdleLine() {
  if (!visualizerCtx) return;
  resizeCanvasForDpr();
  const { width, height } = visualizerCanvas;
  visualizerCtx.clearRect(0, 0, width, height);
  visualizerCtx.strokeStyle = getComputedStyle(document.documentElement)
    .getPropertyValue("--border")
    .trim() || "#94a3b8";
  visualizerCtx.lineWidth = Math.max(1.5, width / 560);
  visualizerCtx.beginPath();
  visualizerCtx.moveTo(0, height / 2);
  visualizerCtx.lineTo(width, height / 2);
  visualizerCtx.stroke();
}

function drawWaveformSamples(samples, strokeVar) {
  if (!visualizerCtx) return;
  resizeCanvasForDpr();
  const { width, height } = visualizerCanvas;
  visualizerCtx.clearRect(0, 0, width, height);

  const styles = getComputedStyle(document.documentElement);
  const strokeColor = styles.getPropertyValue(strokeVar).trim() || "#2563eb";

  visualizerCtx.strokeStyle = strokeColor;
  visualizerCtx.lineWidth = Math.max(2, (window.devicePixelRatio || 1) * 1.6);
  visualizerCtx.lineJoin = "round";
  visualizerCtx.lineCap = "round";
  visualizerCtx.beginPath();

  const sliceWidth = width / samples.length;
  let x = 0;
  for (let i = 0; i < samples.length; i++) {
    const normalized = samples[i] / 128.0;
    const y = (normalized * height) / 2;
    if (i === 0) {
      visualizerCtx.moveTo(x, y);
    } else {
      visualizerCtx.lineTo(x, y);
    }
    x += sliceWidth;
  }
  visualizerCtx.stroke();
}

function drawIdleOrHeldWaveform() {
  if (holdWaveform && heldWaveformData) {
    drawWaveformSamples(heldWaveformData, heldWaveformStrokeVar);
  } else {
    drawIdleLine();
  }
  syncVisualizerHeldState();
}

function startVisualizer() {
  if (!visualizerCtx || animationFrameId !== null) return;
  heldWaveformData = null;
  syncVisualizerHeldState();
  const buffer = new Uint8Array(audioEngine.analyser?.fftSize || 1024);

  const render = () => {
    if (!isPlaying && !isBeepActive) {
      animationFrameId = null;
      if (!holdWaveform) {
        heldWaveformData = null;
      }
      drawIdleOrHeldWaveform();
      return;
    }

    resizeCanvasForDpr();
    const hasData = audioEngine.getTimeDomainData(buffer);

    if (!hasData) {
      drawIdleLine();
      animationFrameId = requestAnimationFrame(render);
      return;
    }

    const strokeVar = isPlaying ? "--live" : "--accent";
    if (!heldWaveformData || heldWaveformData.length !== buffer.length) {
      heldWaveformData = new Uint8Array(buffer.length);
    }
    heldWaveformData.set(buffer);
    heldWaveformStrokeVar = strokeVar;

    drawWaveformSamples(buffer, strokeVar);
    syncVisualizerHeldState();

    animationFrameId = requestAnimationFrame(render);
  };

  animationFrameId = requestAnimationFrame(render);
}

function stopVisualizer() {
  if (animationFrameId !== null) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }
  if (!holdWaveform) {
    heldWaveformData = null;
  }
  drawIdleOrHeldWaveform();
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
  if (beepBtn.getAttribute("aria-disabled") === "true") return;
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
emptyAddSoundBtn.addEventListener("click", () => {
  const card = addSound();
  card.querySelector(".freq-range")?.focus();
});
clearSoundsBtn.addEventListener("click", clearAllSounds);
toggleSelectAllBtn.addEventListener("click", toggleSelectAll);
holdWaveformBtn.addEventListener("click", toggleHoldWaveform);

if ("ResizeObserver" in window) {
  new ResizeObserver(() => {
    if (!isPlaying && !isBeepActive) {
      drawIdleOrHeldWaveform();
    }
  }).observe(visualizerCanvas);
}

window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  if (!isPlaying && !isBeepActive) {
    drawIdleOrHeldWaveform();
  }
});

setupToolbarFallback();
addSound();
drawIdleOrHeldWaveform();
