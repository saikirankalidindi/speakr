// Splits a streaming LLM response into speakable chunks so TTS can start on the
// first sentence while the model is still generating the rest.

const BOUNDARY = /([.!?…]+["')\]]?)(\s+)|(\n+)/g;
const MIN_CHARS = 24; // avoid sending tiny fragments like "Sure." on their own
const MAX_CHARS = 220; // force a break on long run-on sentences

export class SentenceSplitter {
  private buffer = "";

  /** Feed a text delta, get back any complete chunks. */
  push(delta: string): string[] {
    this.buffer += delta;
    const out: string[] = [];

    let lastCut = 0;
    let m: RegExpExecArray | null;
    BOUNDARY.lastIndex = 0;
    while ((m = BOUNDARY.exec(this.buffer))) {
      const end = m.index + (m[1]?.length ?? 0);
      const candidate = this.buffer.slice(lastCut, end).trim();
      if (candidate.length >= MIN_CHARS || m[3]) {
        if (candidate) out.push(candidate);
        lastCut = m.index + m[0].length;
      }
    }
    this.buffer = this.buffer.slice(lastCut);

    if (this.buffer.length > MAX_CHARS) {
      const cut = this.findSoftBreak(this.buffer, MAX_CHARS);
      out.push(this.buffer.slice(0, cut).trim());
      this.buffer = this.buffer.slice(cut);
    }
    return out.filter(Boolean);
  }

  /** Flush whatever is left at the end of the stream. */
  flush(): string[] {
    const rest = this.buffer.trim();
    this.buffer = "";
    return rest ? [rest] : [];
  }

  private findSoftBreak(text: string, max: number): number {
    const window = text.slice(0, max);
    const idx = Math.max(window.lastIndexOf(", "), window.lastIndexOf("; "), window.lastIndexOf(" "));
    return idx > max / 2 ? idx + 1 : max;
  }
}

/** Strip markdown the model may emit anyway, so the TTS doesn't read asterisks aloud. */
export function cleanForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, "")
    .replace(/[*_`#>]+/g, "")
    .replace(/\[(.*?)\]\((.*?)\)/g, "$1")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}
