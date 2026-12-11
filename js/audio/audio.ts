type WindowWithWebkitAudio = Window & {
  webkitAudioContext: typeof AudioContext;
};

const audioCtx: AudioContext = new (
  window.AudioContext || (window as unknown as WindowWithWebkitAudio).webkitAudioContext
)();

/**
 * A sound position in listener space (metres): x is right, y is up, z is
 * backwards, so a sound straight ahead sits at z < 0. The HRTF panner turns
 * this into a full 360° binaural cue.
 */
export interface AudioPosition {
  x: number;
  y: number;
  z: number;
}

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

function setPannerPosition(panner: PannerNode, position: AudioPosition): void {
  const p = panner as PannerNode & {
    setPosition?: (x: number, y: number, z: number) => void;
  };
  if (p.positionX) {
    p.positionX.value = position.x;
    p.positionY.value = position.y;
    p.positionZ.value = position.z;
  } else {
    p.setPosition?.(position.x, position.y, position.z);
  }
}

/**
 * Node that sound sources should connect to. A position routes the sound
 * through an HRTF panner (full 360°, including front/back); without one the
 * sound is mixed evenly into both channels.
 */
function outputNode(position?: AudioPosition, maxDistance: number = 60): AudioNode {
  if (!position) return audioCtx.destination;

  if (typeof audioCtx.createPanner === 'function') {
    const panner = audioCtx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'linear';
    panner.refDistance = 1;
    panner.maxDistance = maxDistance;
    panner.rolloffFactor = 1;
    setPannerPosition(panner, position);
    panner.connect(audioCtx.destination);
    return panner;
  }

  // Stereo-only fallback: project onto the left/right axis.
  if (typeof audioCtx.createStereoPanner !== 'function') return audioCtx.destination;
  const horizontal = Math.hypot(position.x, position.z);
  const panner = audioCtx.createStereoPanner();
  panner.pan.value = horizontal < 1e-4 ? 0 : clamp(position.x / horizontal, -1, 1);
  panner.connect(audioCtx.destination);
  return panner;
}

export function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'square',
  volume: number = 0.15,
  decay: boolean = true,
  position?: AudioPosition,
): void {
  if (audioCtx.state === 'suspended') void audioCtx.resume();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.value = volume;
  osc.connect(gain);
  gain.connect(outputNode(position));
  const now = audioCtx.currentTime;
  if (decay) {
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  }
  osc.start(now);
  osc.stop(now + duration);
}

export function playNoise(
  duration: number,
  volume: number = 0.15,
  filterFreq: number = 1000,
  position?: AudioPosition,
  /** Panner distance range; callers that scale volume themselves can widen it. */
  maxDistance: number = 60,
  filterType: BiquadFilterType = 'lowpass',
): void {
  if (audioCtx.state === 'suspended') void audioCtx.resume();
  const bufferSize = audioCtx.sampleRate * duration;
  const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
  const source = audioCtx.createBufferSource();
  source.buffer = buffer;
  const filter = audioCtx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.value = filterFreq;
  const gain = audioCtx.createGain();
  gain.gain.value = volume;
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(outputNode(position, maxDistance));
  source.start();
  source.stop(audioCtx.currentTime + duration);
}

export interface GunshotOptions {
  /** Length of the noise tail in seconds. */
  tail: number;
  /** Overall loudness. */
  volume: number;
  /** Starting cutoff of the body noise (Hz); sweeps down over the tail. */
  bodyFreq: number;
  /** Start / end frequency of the low "thump" (Hz). */
  thumpStart: number;
  thumpEnd: number;
  /** Amount of the sharp high-frequency crack (0..1). */
  crack: number;
  /** Add a delayed echo (for loud, long-range weapons). */
  echo?: boolean;
  /** Listener-space position for 360° spatialization. */
  position?: AudioPosition;
}

let noiseBuffer: AudioBuffer | null = null;
function getNoiseBuffer(): AudioBuffer {
  if (!noiseBuffer) {
    noiseBuffer = audioCtx.createBuffer(1, audioCtx.sampleRate * 2, audioCtx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

/** Synthesized gunshot: crack + noise body with sweeping filter + pitch-dropping thump. */
export function playGunshot(o: GunshotOptions): void {
  if (audioCtx.state === 'suspended') void audioCtx.resume();
  const now = audioCtx.currentTime;
  const out = audioCtx.createGain();
  out.gain.value = o.volume;
  const destination = outputNode(o.position);

  if (o.echo) {
    const delay = audioCtx.createDelay(1);
    delay.delayTime.value = 0.13;
    const fb = audioCtx.createGain();
    fb.gain.value = 0.35;
    const lp = audioCtx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1800;
    out.connect(delay);
    delay.connect(lp);
    lp.connect(fb);
    fb.connect(delay);
    lp.connect(destination);
  }
  out.connect(destination);

  const noise = (offset: number, dur: number): AudioBufferSourceNode => {
    const src = audioCtx.createBufferSource();
    src.buffer = getNoiseBuffer();
    src.start(now, offset, dur + 0.05);
    src.stop(now + dur + 0.05);
    return src;
  };

  // Body: noise with fast attack, exponential decay, and a downward filter sweep.
  const body = noise(Math.random() * 0.9, o.tail);
  const bodyFilter = audioCtx.createBiquadFilter();
  bodyFilter.type = 'lowpass';
  bodyFilter.frequency.setValueAtTime(o.bodyFreq, now);
  bodyFilter.frequency.exponentialRampToValueAtTime(250, now + o.tail);
  const bodyGain = audioCtx.createGain();
  bodyGain.gain.setValueAtTime(1, now);
  bodyGain.gain.exponentialRampToValueAtTime(0.001, now + o.tail);
  body.connect(bodyFilter);
  bodyFilter.connect(bodyGain);
  bodyGain.connect(out);

  // Crack: very short bright noise burst.
  const crackDur = 0.025;
  const crack = noise(Math.random() * 0.9, crackDur);
  const crackFilter = audioCtx.createBiquadFilter();
  crackFilter.type = 'highpass';
  crackFilter.frequency.value = 2500;
  const crackGain = audioCtx.createGain();
  crackGain.gain.setValueAtTime(o.crack, now);
  crackGain.gain.exponentialRampToValueAtTime(0.001, now + crackDur);
  crack.connect(crackFilter);
  crackFilter.connect(crackGain);
  crackGain.connect(out);

  // Thump: sine with rapid pitch drop for punch.
  const thumpDur = Math.min(o.tail, 0.18);
  const osc = audioCtx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(o.thumpStart, now);
  osc.frequency.exponentialRampToValueAtTime(o.thumpEnd, now + thumpDur);
  const thumpGain = audioCtx.createGain();
  thumpGain.gain.setValueAtTime(0.9, now);
  thumpGain.gain.exponentialRampToValueAtTime(0.001, now + thumpDur);
  osc.connect(thumpGain);
  thumpGain.connect(out);
  osc.start(now);
  osc.stop(now + thumpDur);
}
