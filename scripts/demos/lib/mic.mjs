// The microphone of the scene with the voice: put into the phone's page before the app is there, it gives the app a stream
// that the scene plays recordings into. From that stream on all is the app's own: how loud it is, the recorder, the pause that
// ends a turn, what it sends. It also tells the scene when the page begins to play a sound, and changes nothing about it.
export function microphone() {
  let context, out;
  const start = AudioBufferSourceNode.prototype.start;
  const stream = () => {
    context ??= new AudioContext();
    out ??= context.createMediaStreamDestination();
    return out.stream;
  };
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => stream();
  /** Plays a recording (base64) into the microphone, `slow` times slower than it was made. */
  window.filmHear = async (recording, slow) => {
    stream();
    await context.resume();
    const source = context.createBufferSource();
    source.buffer = await context.decodeAudioData(Uint8Array.from(atob(recording), (c) => c.charCodeAt(0)).buffer);
    source.playbackRate.value = 1 / slow;
    source.connect(out);
    start.call(source);
  };
  AudioBufferSourceNode.prototype.start = function (...when) {
    window.filmPlays?.(this.buffer.duration);
    return start.apply(this, when);
  };
}
