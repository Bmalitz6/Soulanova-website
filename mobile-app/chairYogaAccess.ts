export type ChairYogaPreviewConfig = {
  isDevelopment: boolean;
  mobilePreviewEnabled: boolean;
  ownerAudioPreviewEnabled: boolean;
  mediaBaseUrl: string | null | undefined;
  mediaToken: string | null | undefined;
};

export type ChairYogaPreviewAccess = {
  canOpen: boolean;
  canPlayPendingNarration: boolean;
  mediaBaseUrl: string | null;
  mediaToken: string | null;
};

function isPrivateDevelopmentUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:') return null;
    const host = url.hostname.toLowerCase();
    const privateHost = host === 'localhost' || host === '::1' || host.startsWith('127.')
      || host.startsWith('10.') || host.startsWith('192.168.')
      || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
    return privateHost ? url.toString().replace(/\/$/, '') : null;
  } catch {
    return null;
  }
}

export function resolveChairYogaPreviewAccess(config: ChairYogaPreviewConfig): ChairYogaPreviewAccess {
  const mediaBaseUrl = isPrivateDevelopmentUrl(config.mediaBaseUrl);
  const mediaToken = config.mediaToken && config.mediaToken.length >= 32 ? config.mediaToken : null;
  const canOpen = config.isDevelopment && config.mobilePreviewEnabled && Boolean(mediaBaseUrl && mediaToken);
  return {
    canOpen,
    canPlayPendingNarration: canOpen && config.ownerAudioPreviewEnabled,
    mediaBaseUrl: canOpen ? mediaBaseUrl : null,
    mediaToken: canOpen ? mediaToken : null,
  };
}

export const chairYogaPreviewAccess = resolveChairYogaPreviewAccess({
  isDevelopment: typeof __DEV__ !== 'undefined' && __DEV__,
  mobilePreviewEnabled: process.env.EXPO_PUBLIC_SOULANOVA_CHAIR_YOGA_MOBILE_PREVIEW === 'true',
  ownerAudioPreviewEnabled: process.env.EXPO_PUBLIC_SOULANOVA_CHAIR_YOGA_OWNER_AUDIO_PREVIEW === 'true',
  mediaBaseUrl: process.env.EXPO_PUBLIC_SOULANOVA_CHAIR_YOGA_MEDIA_BASE_URL,
  mediaToken: process.env.EXPO_PUBLIC_SOULANOVA_CHAIR_YOGA_MEDIA_TOKEN,
});

export function chairYogaMediaUri(websitePath: string, baseUrl: string): string | null {
  let relative: string | null = null;
  if (websitePath.startsWith('/app/videos/chair-yoga/')) {
    const filename = websitePath.slice('/app/videos/chair-yoga/'.length);
    if (/^[A-Za-z0-9_-]+\.mp4$/.test(filename)) relative = `/videos/${filename}`;
  }
  else if (websitePath.startsWith('/app/images/chair-yoga/')) {
    const filename = websitePath.slice('/app/images/chair-yoga/'.length);
    if (/^[A-Za-z0-9_-]+\.jpe?g$/.test(filename)) relative = `/images/${filename}`;
  }
  else if (websitePath.startsWith('/app/chair-yoga/narration/')) {
    const trackPath = websitePath.slice('/app/chair-yoga/narration/'.length);
    if (/^(production|review-2026-11-12-miriam)\/[A-Za-z0-9_-]+\.mp3$/.test(trackPath)) relative = `/narration/${trackPath}`;
  }
  if (!relative) return null;
  return `${baseUrl.replace(/\/$/, '')}${relative}`;
}

export function chairYogaMediaHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}
