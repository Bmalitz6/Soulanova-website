import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import type { SatelliteCamera } from './model';

const blueHillLakesidePines = 'blue-hill-lakeside-pines-pearl-river';

// Routing: https://www.bluehillgolfcourse.com/scorecard and /course-tour.
// Ariad's named Lakeside 1 and Pines 1 starts align with the OSM tee areas
// below. The camera centers frame imagery only and are not distance targets.
const holeAerials: Readonly<Record<number, { label: string; camera: SatelliteCamera }>> = {
  1: {
    label: 'Lakeside 1',
    // https://www.openstreetmap.org/way/730838113
    camera: { center: { latitude: 41.046608, longitude: -73.989187 }, zoom: 16, heading: 0, pitch: 0, altitude: 1000 },
  },
  10: {
    label: 'Pines 1',
    // https://www.openstreetmap.org/way/729646590
    camera: { center: { latitude: 41.047266, longitude: -73.989329 }, zoom: 15, heading: 0, pitch: 0, altitude: 1000 },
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
