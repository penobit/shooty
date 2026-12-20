import type { OpusDecoderHandle, OpusEncoderHandle } from 'libopus-wasm';
import captureUrl from './voice-capture.js?url&no-inline';

const SAMPLE_RATE = 24_000;
const FRAME_SIZE = 480; // 20 ms
export const MAX_VOICE_PACKET = 256;
export function hasVoiceActivity(pcm: Float32Array): boolean {
  let energy = 0;
  for (const sample of pcm) energy += sample * sample;
  return pcm.length > 0 && Math.sqrt(energy / pcm.length) > 0.015;
}
const PLAYOUT_LEAD = 0.045;
const MAX_PLAYOUT_LEAD = 0.14;

interface Capture {
  stream: MediaStream;
  encoder?: OpusEncoderHandle;
  source?: MediaStreamAudioSourceNode;
  worklet?: AudioWorkletNode;
}

interface Speaker {
  decoder?: OpusDecoderHandle;
  next: number;
  scheduled: Set<AudioBufferSourceNode>;
}

export class VoiceAudio {
  onActivity: ((id: string | null) => void) | null = null;
  private context?: AudioContext;
  private captureModule?: Promise<void>;
  private mic?: Capture;
  private readonly speakers = new Map<string, Speaker>();

  async unlock(): Promise<boolean> {
    try {
      const context = (this.context ??= new AudioContext({ latencyHint: 'interactive' }));
      if (context.state !== 'running') await context.resume();
      // Warm the decoder after user interaction, not on the solo-game path.
      void import('libopus-wasm').then(({ loadLibopus }) => loadLibopus()).catch(() => undefined);
      return context.state === 'running';
    } catch {
      return false;
    }
  }

  async capture(
    stream: MediaStream,
    active: () => boolean,
    send: (packet: Uint8Array<ArrayBuffer>) => void,
    ended: () => void,
  ): Promise<boolean> {
    const mic: Capture = { stream };
    this.mic = mic;
    try {
      const context = this.context;
      if (!context?.audioWorklet) throw new Error('AudioWorklet unavailable');
      this.captureModule ??= context.audioWorklet.addModule(captureUrl).catch((error: unknown) => {
        this.captureModule = undefined;
        throw error;
      });
      await this.captureModule;
      const { createEncoder, Application, Signal } = await import('libopus-wasm');
      if (!active()) return false;
      const encoder = await createEncoder({
        sampleRate: SAMPLE_RATE,
        channels: 1,
        frameSize: FRAME_SIZE,
        bitrate: 24_000,
        application: Application.Voip,
        signal: Signal.Voice,
        complexity: 5,
        vbr: true,
        vbrConstraint: true,
        dtx: true,
      });
      if (!active()) {
        encoder.free();
        return false;
      }
      mic.encoder = encoder;
      const track = stream.getAudioTracks()[0];
      if (!track || track.readyState === 'ended') throw new Error('No live microphone track');
      track.addEventListener(
        'ended',
        () => {
          if (active()) ended();
        },
        { once: true },
      );
      mic.source = context.createMediaStreamSource(stream);
      mic.worklet = new AudioWorkletNode(context, 'voice-capture', {
        channelCount: 1,
        channelCountMode: 'explicit',
        outputChannelCount: [1],
      });
      mic.worklet.onprocessorerror = () => {
        if (active()) ended();
      };
      mic.worklet.port.onmessage = ({
        data,
      }: MessageEvent<{ pcm: Float32Array; time: number }>) => {
        if (!active() || context.currentTime - data.time > 0.12) return;
        if (hasVoiceActivity(data.pcm)) this.onActivity?.(null);
        try {
          const packet = encoder.encodeFloat(data.pcm, { maxPacketBytes: MAX_VOICE_PACKET });
          if (packet.byteLength) send(new Uint8Array(packet));
        } catch {
          ended();
        }
      };
      // The worklet leaves its output silent: never play the local microphone.
      mic.source.connect(mic.worklet).connect(context.destination);
      return true;
    } catch (error) {
      if (this.mic === mic) this.stopCapture();
      throw error;
    }
  }

  stopCapture(): void {
    const mic = this.mic;
    this.mic = undefined;
    if (!mic) return;
    mic.source?.disconnect();
    if (mic.worklet) {
      mic.worklet.port.onmessage = null;
      mic.worklet.port.close();
      mic.worklet.disconnect();
    }
    for (const track of mic.stream.getTracks()) track.stop();
    mic.encoder?.free();
  }

  play(id: string, packet: Uint8Array): void {
    const context = this.context;
    if (context?.state !== 'running') return;
    const speaker = this.speakers.get(id);
    if (speaker?.decoder) this.schedule(context, speaker, packet, id);
    else if (!speaker) {
      const pending: Speaker = { next: 0, scheduled: new Set() };
      this.speakers.set(id, pending);
      const received = context.currentTime;
      void import('libopus-wasm')
        .then(({ createDecoder }) =>
          createDecoder({ sampleRate: SAMPLE_RATE, channels: 1, maxFrameSize: FRAME_SIZE }),
        )
        .then((decoder) => {
          if (this.speakers.get(id) !== pending) {
            decoder.free();
            return;
          }
          pending.decoder = decoder;
          if (context.state === 'running' && context.currentTime - received < 0.06) {
            this.schedule(context, pending, packet, id);
          }
        })
        .catch(() => {
          if (this.speakers.get(id) === pending) this.removeSpeaker(id);
        });
    }
  }

  private schedule(context: AudioContext, speaker: Speaker, packet: Uint8Array, id: string): void {
    const now = context.currentTime;
    try {
      if (speaker.next < now - 0.2) speaker.decoder?.reset();
      const pcm = speaker.decoder?.decodeFloat(packet);
      if (pcm?.length !== FRAME_SIZE || speaker.next > now + MAX_PLAYOUT_LEAD) return;
      if (hasVoiceActivity(pcm)) this.onActivity?.(id);
      const buffer = context.createBuffer(1, FRAME_SIZE, SAMPLE_RATE);
      buffer.getChannelData(0).set(pcm);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      const start = speaker.next <= now ? now + PLAYOUT_LEAD : speaker.next;
      source.start(start);
      speaker.next = start + buffer.duration;
      speaker.scheduled.add(source);
      source.onended = () => {
        source.disconnect();
        speaker.scheduled.delete(source);
      };
    } catch {
      // Bad packets are isolated to the speaker; subsequent packets still play.
    }
  }

  removeSpeaker(id: string): void {
    const speaker = this.speakers.get(id);
    if (!speaker) return;
    this.speakers.delete(id);
    speaker.decoder?.free();
    for (const source of speaker.scheduled) {
      source.stop();
      source.disconnect();
    }
  }

  keepSpeakers(ids: ReadonlySet<string>): void {
    for (const id of this.speakers.keys()) if (!ids.has(id)) this.removeSpeaker(id);
  }

  clearSpeakers(): void {
    for (const id of this.speakers.keys()) this.removeSpeaker(id);
  }

  dispose(): void {
    this.stopCapture();
    this.clearSpeakers();
    void this.context?.close().catch(() => undefined);
    this.context = undefined;
  }
}
