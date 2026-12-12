import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import type { MapPoint } from './model';

const blueHillLakesidePines = 'blue-hill-lakeside-pines-pearl-river';

// Club routing was cross-checked against GolfTraxx's hole-specific map and
// OpenStreetMap tee and green surfaces. These approximate centers and bounds
// frame the aerial, and carry no target or distance authority.
const holeAerials: Readonly<Record<number, { label: string; tee: MapPoint; green: MapPoint; bounds: readonly MapPoint[] }>> = {
  1: {
    label: 'Lakeside 1',
    // OpenStreetMap ways 730838113 (tee) and 730838118 (green).
    tee: { latitude: 41.046608, longitude: -73.989187 },
    green: { latitude: 41.045556, longitude: -73.990496 },
    bounds: [
      { latitude: 41.04530, longitude: -73.99078 },
      { latitude: 41.04680, longitude: -73.98894 },
    ],
  },
  10: {
    label: 'Pines 1',
    // OpenStreetMap ways 729646590 (tee) and 729646593 (green).
    tee: { latitude: 41.047266, longitude: -73.989329 },
    green: { latitude: 41.047240, longitude: -73.994227 },
    bounds: [
      { latitude: 41.04695, longitude: -73.99455 },
      { latitude: 41.04753, longitude: -73.98897 },
    ],
  },
};

export function scorecardRoundCourseId(course: DiscoveryCourse): string {
  const normalize = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const name = normalize(course.name);
  const region = normalize(course.state);
  if (normalize(course.city) === 'pearl river' && (region === 'ny' || region === 'new york') &&
      (name === 'lakeside pines at blue hill golf course' || name === 'blue hill golf course lakeside pines')) {
    return blueHillLakesidePines;
  }
  return course.key;
}

export function reviewedRoundAerial(courseId: string | number, hole: number) {
  return courseId === blueHillLakesidePines ? holeAerials[hole] ?? null : null;
}
