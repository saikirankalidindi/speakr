// Plays TTS clips back-to-back in the order they were queued, even if a later
// clip finishes downloading first. stop() cancels everything instantly (barge-in).

export class AudioPlayer {
  readonly ctx: AudioContext;
  readonly analyser: AnalyserNode;
  private queue: Promise<AudioBuffer | null>[] = [];
  private current: AudioBufferSourceNode | null = null;
  private generation = 0;
  private running = false;
  private levelBuf: Uint8Array<ArrayBuffer>;

  onStart?: () => void;
  onIdle?: () => void;

  constructor() {
    this.ctx = new AudioContext();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.connect(this.ctx.destination);
    this.levelBuf = new Uint8Array(this.analyser.fftSize);
  }

  get speaking() {
    return this.running;
  }

  /** Queue an MP3 clip (as a pending fetch). */
  enqueue(audio: Promise<ArrayBuffer>) {
    const gen = this.generation;
    const decoded = audio
      .then((buf) => (gen === this.generation ? this.ctx.decodeAudioData(buf) : null))
      .catch((err) => {
        console.warn("TTS clip failed", err);
        return null;
      });
    this.queue.push(decoded);
    if (!this.running) void this.drain(gen);
  }

  private async drain(gen: number) {
    this.running = true;
    let started = false;
    while (this.queue.length && gen === this.generation) {
      const buffer = await this.queue.shift()!;
      if (!buffer || gen !== this.generation) continue;
      if (!started) {
        started = true;
        this.onStart?.();
      }
      await this.play(buffer);
    }
    if (gen === this.generation) {
      this.running = false;
      this.onIdle?.();
    }
  }

  private play(buffer: AudioBuffer) {
    return new Promise<void>((resolve) => {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(this.analyser);
      src.onended = () => {
        if (this.current === src) this.current = null;
        resolve();
      };
      this.current = src;
      src.start();
    });
  }

  /** Cancel current and queued audio. */
  stop() {
    this.generation++;
    this.queue = [];
    try {
      this.current?.stop();
    } catch {
      // already stopped
    }
    this.current = null;
    if (this.running) {
      this.running = false;
      this.onIdle?.();
    }
  }

  /** 0..1 output loudness for the visualizer. */
  level(): number {
    this.analyser.getByteTimeDomainData(this.levelBuf);
    let sum = 0;
    for (const v of this.levelBuf) {
      const x = (v - 128) / 128;
      sum += x * x;
    }
    return Math.sqrt(sum / this.levelBuf.length);
  }

  async resume() {
    if (this.ctx.state === "suspended") await this.ctx.resume();
  }

  async close() {
    this.stop();
    await this.ctx.close().catch(() => {});
  }
}
