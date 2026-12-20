export type GuidedVideoStatus = 'idle' | 'loading' | 'readyToPlay' | 'error';

export function getGuidedVideoPlaybackAction(status: GuidedVideoStatus, paused: boolean) {
  if (paused || status !== 'readyToPlay') return 'pause' as const;
  return 'play' as const;
}

export type VideoClockSample = { position: number; lastMovementAt: number; stalled: boolean };

export function sampleVideoClock(previous: VideoClockSample, position: number, now: number, playbackRequested: boolean): VideoClockSample {
  if (!playbackRequested || Math.abs(position - previous.position) >= 0.1) {
    return { position, lastMovementAt: now, stalled: false };
  }
  return { ...previous, stalled: now - previous.lastMovementAt >= 8000 };
}
