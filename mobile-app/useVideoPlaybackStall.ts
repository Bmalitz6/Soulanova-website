import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { VideoPlayer } from 'expo-video';
import { sampleVideoClock, type VideoClockSample } from './guidedVideoPlayback';

/** Check the native playback clock even when the receiver stops sending time updates. */
export function useVideoPlaybackStall(player: VideoPlayer, playbackRequested: boolean, restartRequest = 0) {
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    let sample: VideoClockSample = { position: player.currentTime, lastMovementAt: Date.now(), stalled: false };
    const timer = setInterval(() => {
      sample = sampleVideoClock(sample, player.currentTime, Date.now(), playbackRequested && AppState.currentState === 'active');
      setStalled(sample.stalled);
    }, 1000);
    return () => clearInterval(timer);
  }, [player, playbackRequested, restartRequest]);
  return playbackRequested && stalled;
}
