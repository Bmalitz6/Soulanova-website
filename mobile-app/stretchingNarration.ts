import manifest from './stretchingNarrationManifest.json';

export const STRETCH_NARRATION_SOURCES: Record<string, number> = {
  'overhead-reset': require('./assets/stretching/narration/miriam/overhead-reset.mp3'),
  'overhead-shoulder': require('./assets/stretching/narration/miriam/overhead-shoulder.mp3'),
  'overhead-reach': require('./assets/stretching/narration/miriam/overhead-reach.mp3'),
  'forward-fold': require('./assets/stretching/narration/miriam/forward-fold.mp3'),
  'hamstring-a': require('./assets/stretching/narration/miriam/hamstring-a.mp3'),
  'hip-flexor-a': require('./assets/stretching/narration/miriam/hip-flexor-a.mp3'),
  'hip-flexor-b': require('./assets/stretching/narration/miriam/hip-flexor-b.mp3'),
  'figure-four-a': require('./assets/stretching/narration/miriam/figure-four-a.mp3'),
  'figure-four-b': require('./assets/stretching/narration/miriam/figure-four-b.mp3'),
  'adductor': require('./assets/stretching/narration/miriam/adductor.mp3'),
  'shoulder-a': require('./assets/stretching/narration/miriam/shoulder-a.mp3'),
  'shoulder-b': require('./assets/stretching/narration/miriam/shoulder-b.mp3'),
  'calf-a': require('./assets/stretching/narration/miriam/calf-a.mp3'),
  'calf-b': require('./assets/stretching/narration/miriam/calf-b.mp3'),
  'standing-reset-4113': require('./assets/stretching/narration/miriam/standing-reset-4113.mp3'),
  'standing-reset-4114': require('./assets/stretching/narration/miriam/standing-reset-4114.mp3'),
  'side-bend': require('./assets/stretching/narration/miriam/side-bend.mp3'),
  'hip-abduction': require('./assets/stretching/narration/miriam/hip-abduction.mp3'),
  'knee-chest': require('./assets/stretching/narration/miriam/knee-chest.mp3'),
  'wide-stance-a': require('./assets/stretching/narration/miriam/wide-stance-a.mp3'),
  'wide-stance-b': require('./assets/stretching/narration/miriam/wide-stance-b.mp3'),
  'standing-reset-4123': require('./assets/stretching/narration/miriam/standing-reset-4123.mp3'),
};

export type StretchNarrationManifest = typeof manifest;
export const STRETCH_NARRATION_MANIFEST = manifest as StretchNarrationManifest;

export function getApprovedStretchNarrationSource(movementId: string): number | null {
  const item = STRETCH_NARRATION_MANIFEST.assets.find(asset => asset.movementId === movementId);
  if (!item || item.approvalStatus !== 'owner-approved' || !/^[a-f0-9]{64}$/.test(item.sha256)) return null;
  return STRETCH_NARRATION_SOURCES[movementId] ?? null;
}
