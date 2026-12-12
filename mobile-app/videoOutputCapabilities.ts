export function supportsAirPlay(platform: string) {
  return platform === 'ios';
}

export function getVideoOutputStatus(isExternalPlaybackActive: boolean) {
  return isExternalPlaybackActive ? 'Playing on TV · controls stay on iPhone' : 'Choose an AirPlay receiver';
}
