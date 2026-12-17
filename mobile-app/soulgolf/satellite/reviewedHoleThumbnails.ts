import type { ImageSourcePropType } from 'react-native';
import type {HoleTrackPoint} from './HoleShotTrack';
import forestRoutes from './reviewedForestTracks.json';

export type ScorecardIdentity = { provider: string; id: string };
export type ReviewedHoleThumbnails = {
  attribution: string;
  description: string;
  sourceUrl: string;
  images: Readonly<Partial<Record<number, ImageSourcePropType>>>;
  tracks?: Readonly<Partial<Record<number, readonly HoleTrackPoint[]>>>;
  watchAsset?: 'forest-course';
};

// Optional imagery keyed to the exact identity returned by the verified
// scorecard service. This catalog does not control discovery or scoring.
const catalog: readonly (ScorecardIdentity & ReviewedHoleThumbnails)[] = [
  {
    provider: 'GolfCourseAPI',
    id: 'vvg9vsa7',
    attribution: 'Aerial imagery · NJ Office of Information Technology, Office of GIS',
    description: 'Soulanova cropped, rotated and annotated the state’s 2020 aerial photos for each Forest Course hole. The marked routes are for visual reference.',
    sourceUrl: 'https://www.nj.gov/njgin/edata/imagery/',
    // The registered 768 × 1,000 crops preserve the original route’s normalized pixel positions.
    tracks: forestRoutes as unknown as ReviewedHoleThumbnails['tracks'],
    watchAsset: 'forest-course',
    images: {
      1: require('../../assets/golfMaterials/forest-course/hole_01.jpg'),
      2: require('../../assets/golfMaterials/forest-course/hole_02.jpg'),
      3: require('../../assets/golfMaterials/forest-course/hole_03.jpg'),
      4: require('../../assets/golfMaterials/forest-course/hole_04.jpg'),
      5: require('../../assets/golfMaterials/forest-course/hole_05.jpg'),
      6: require('../../assets/golfMaterials/forest-course/hole_06.jpg'),
      7: require('../../assets/golfMaterials/forest-course/hole_07.jpg'),
      8: require('../../assets/golfMaterials/forest-course/hole_08.jpg'),
      9: require('../../assets/golfMaterials/forest-course/hole_09.jpg'),
      10: require('../../assets/golfMaterials/forest-course/hole_10.jpg'),
      11: require('../../assets/golfMaterials/forest-course/hole_11.jpg'),
      12: require('../../assets/golfMaterials/forest-course/hole_12.jpg'),
      13: require('../../assets/golfMaterials/forest-course/hole_13.jpg'),
      14: require('../../assets/golfMaterials/forest-course/hole_14.jpg'),
      15: require('../../assets/golfMaterials/forest-course/hole_15.jpg'),
      16: require('../../assets/golfMaterials/forest-course/hole_16.jpg'),
      17: require('../../assets/golfMaterials/forest-course/hole_17.jpg'),
      18: require('../../assets/golfMaterials/forest-course/hole_18.jpg'),
    },
  },
];

export function findReviewedHoleThumbnails(scorecard?: ScorecardIdentity) {
  return catalog.find(entry => entry.provider === scorecard?.provider && entry.id === scorecard.id);
}

export function reviewedHoleThumbnailIdentity(thumbnails?: ReviewedHoleThumbnails) {
  const entry = catalog.find(candidate => candidate === thumbnails);
  return entry ? {provider:entry.provider, id:entry.id} : undefined;
}
