/** Returns a narration seek target only when audible media has drifted outside the sync tolerance. */
export function narrationSyncSeekTarget(
  videoTime: number,
  audioTime: number,
  audioDuration: number,
  toleranceSeconds = 0.35,
  silentTailSeconds = 0.12,
): number | null {
  if (![videoTime, audioTime, audioDuration].every(Number.isFinite) || videoTime < 0 || audioTime < 0) return null;
  if (audioDuration > 0 && audioTime >= audioDuration - silentTailSeconds) return null;
  if (Math.abs(audioTime - videoTime) <= toleranceSeconds) return null;
  return Math.min(videoTime, audioDuration > 0 ? audioDuration : videoTime);
}
