// Runs on the Web Audio render thread. Convert to mono 24 kHz with a
// time-weighted average before packaging independent 20 ms frames.
class VoiceCapture extends AudioWorkletProcessor {
  frame = new Float32Array(480);
  index = 0;
  phase = 0;
  sum = 0;

  process(inputs) {
    const mono = inputs[0]?.[0];
    if (!mono) return true;
    for (const sample of mono) {
      let remaining = 24000;
      while (remaining > 0) {
        const weight = Math.min(remaining, sampleRate - this.phase);
        this.phase += weight;
        this.sum += sample * weight;
        remaining -= weight;
        if (this.phase !== sampleRate) continue;
        this.frame[this.index++] = this.sum / sampleRate;
        this.sum = 0;
        this.phase = 0;
        if (this.index === this.frame.length) {
          this.port.postMessage({ pcm: this.frame, time: currentTime }, [this.frame.buffer]);
          this.frame = new Float32Array(480);
          this.index = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor('voice-capture', VoiceCapture);
