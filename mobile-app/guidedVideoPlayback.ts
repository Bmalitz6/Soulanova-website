export type GuidedVideoStatus = 'idle' | 'loading' | 'readyToPlay' | 'error';

export function getGuidedVideoPlaybackAction(status: GuidedVideoStatus, paused: boolean) {
  if (paused || status !== 'readyToPlay') return 'pause' as const;
  return 'play' as const;
}
