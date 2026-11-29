// AudioWorklet: downsamples the mic to 16 kHz mono 16-bit PCM and posts ~100 ms chunks.
// Raw PCM (encoding=linear16) works the same in every browser, unlike MediaRecorder containers.
class PcmWorklet extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.chunk = new Int16Array(1600);
    this.offset = 0;
    this.pos = 0; // fractional read position carried across render quanta
    this.levelAcc = 0;
    this.levelCount = 0;
  }

  process(inputs) {
    const input = inputs[0] && inputs[0][0];
    if (!input) return true;

    for (let i = 0; i < input.length; i++) {
      this.levelAcc += input[i] * input[i];
      this.levelCount++;
    }

    while (this.pos < input.length) {
      const idx = Math.floor(this.pos);
      const s = Math.max(-1, Math.min(1, input[idx]));
      this.chunk[this.offset++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.offset === this.chunk.length) {
        const level = Math.sqrt(this.levelAcc / Math.max(1, this.levelCount));
        this.port.postMessage({ pcm: this.chunk.buffer, level }, [this.chunk.buffer]);
        this.chunk = new Int16Array(1600);
        this.offset = 0;
        this.levelAcc = 0;
        this.levelCount = 0;
      }
      this.pos += this.ratio;
    }
    this.pos -= input.length;
    return true;
  }
}

registerProcessor("pcm-worklet", PcmWorklet);
