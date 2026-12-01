/**
 * Recorded sounds (public/sounds/*.mp3) the project lead chose on the sound board, 2026-11-30. Admin and Client only; the
 * rules about WHEN a sound may play stay in lib/admin/sound.ts. Each clip is loaded on first use of the audio engine and
 * levelled to the same loudness (the files differ a lot). Until one is ready, or if it cannot load, playClip returns null
 * and the caller plays its synthesised voice instead, so a sound is never lost.
 */
export type ClipId = "notify" | "message" | "approval" | "saved" | "error";
const IDS: readonly ClipId[] = ["notify", "message", "approval", "saved", "error"];
/** Loudest point after levelling, before the volume setting (the board played at this level). */
const PEAK = 0.5;

const ready = new Map<ClipId, { buffer: AudioBuffer; gain: number }>();
let loading = false;

export function loadClips(c: AudioContext) {
  if (loading) return;
  loading = true;
  for (const id of IDS) {
    void (async () => {
      const res = await fetch(`/sounds/${id}.mp3`);
      if (!res.ok) return;
      const buffer = await c.decodeAudioData(await res.arrayBuffer());
      let peak = 0;
      for (let ch = 0; ch < buffer.numberOfChannels; ch++) for (const x of buffer.getChannelData(ch)) peak = Math.max(peak, Math.abs(x));
      if (peak > 0.005) ready.set(id, { buffer, gain: PEAK / peak });
    })().catch(() => {});
  }
}

/** Plays a clip into `out` (the volume gain). Its length in seconds, or null when it is not ready. */
export function playClip(c: AudioContext, out: AudioNode, id: ClipId): number | null {
  const clip = ready.get(id);
  if (!clip) return null;
  const gain = c.createGain();
  gain.gain.value = clip.gain;
  gain.connect(out);
  const source = c.createBufferSource();
  source.buffer = clip.buffer;
  source.connect(gain);
  source.start(c.currentTime + 0.02);
  return clip.buffer.duration;
}
