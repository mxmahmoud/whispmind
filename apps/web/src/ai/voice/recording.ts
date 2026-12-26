/** A sound as a recording that a speech service takes from us: WAV, with one channel of whole numbers. */

/** Samples a second: what models that understand speech work with. */
const RATE = 16_000;

/** Turns a sound of any kind the browser can play into such a recording. Rejects when it can't be played. */
export async function asRecording(sound: ArrayBuffer): Promise<Blob> {
  // Decoding takes the data away from whoever has it: it gets a copy. The sound comes out in the rate of the context.
  const decoded = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(sound.slice(0));
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i));
  const size = decoded.length * 2;
  const out = new DataView(new ArrayBuffer(44 + size));
  const word = (at: number, text: string) => [...text].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  word(0, "RIFF");
  out.setUint32(4, 36 + size, true);
  word(8, "WAVEfmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, RATE, true);
  out.setUint32(28, RATE * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  word(36, "data");
  out.setUint32(40, size, true);
  for (let i = 0; i < decoded.length; i++) {
    const level = channels.reduce((sum, c) => sum + c[i]!, 0) / channels.length;
    out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, level)) * 0x7fff, true);
  }
  return new Blob([out.buffer as ArrayBuffer], { type: "audio/wav" });
}
