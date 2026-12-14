import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import { normalizeUSStateCode } from '../canonical/src/data/courseDirectory';
import { identityName } from '../canonical/src/data/courseIdentity';
import { coursePairName } from '../canonical/src/data/coursePairName';

type Layout = { course: DiscoveryCourse; names: string[] };
export type CourseSearchRow = {
  course: DiscoveryCourse;
  group?: { name: string; layouts: Layout[]; overview?: DiscoveryCourse };
};

const facilityName = (name: string) => name.replace(/\s+(?:golf (?:club|course)|(?:golf )?country club)$/i, '').trim();
const country = (course: DiscoveryCourse) => (course.countryCode ?? course.course?.countryCode ?? course.discoveryCountryCode ?? '').toUpperCase();
const region = (course: DiscoveryCourse) => {
  const state = normalizeUSStateCode(course.state);
  const code = country(course) || (state ? 'US' : '');
  return JSON.stringify([code, code === 'US' && state ? state : identityName(course.state)]);
};
const locality = (course: DiscoveryCourse) => {
  const zip = (course.zip ?? course.course?.postalCode ?? '').trim();
  return /^\d{5}(?:-\d{4})?$/.test(zip) ? zip.slice(0, 5) : identityName(course.city);
};

export function groupCourseSearchResults(courses: readonly DiscoveryCourse[]): CourseSearchRow[] {
  const candidates = new Map<string, { name: string; layouts: Layout[] }>();
  for (const course of courses) {
    const pair = coursePairName(course.name);
    if (!pair || !course.state.trim() || !locality(course)) continue;
    const name = facilityName(pair.facility);
    const key = JSON.stringify([identityName(name), region(course), locality(course)]);
    const candidate = candidates.get(key) ?? { name, layouts: [] };
    candidate.layouts.push({ course, names: pair.names });
    candidates.set(key, candidate);
  }

  const memberships = new Map<string, CourseSearchRow>();
  for (const candidate of candidates.values()) {
    const { name, layouts } = candidate;
    const distinct = [...new Map(layouts.map(layout =>
      [layout.names.map(identityName).join(' '), layout.names.map(identityName)])).values()];
    // Require evidence of related rotations before grouping search results.
    if (distinct.length < 2 || !distinct.some((pair, index) =>
      distinct.slice(index + 1).some(other => pair.some(nine => other.includes(nine))))) continue;
    const representative = layouts[0].course;
    const peers = [...candidates.values()].filter(other => identityName(other.name) === identityName(name) &&
      region(other.layouts[0].course) === region(representative));
    const overviews = courses.filter(course => !coursePairName(course.name) &&
      identityName(facilityName(course.name)) === identityName(name) &&
      region(course) === region(representative) &&
      (locality(course) === locality(representative) || peers.length === 1));
    const overview = overviews.length === 1 ? overviews[0] : undefined;
    const row = { course: overview ?? representative, group: { name, layouts, overview } };
    for (const { course } of layouts) memberships.set(course.key, row);
    if (overview) memberships.set(overview.key, row);
  }
  const shown = new Set<CourseSearchRow>();
  return courses.flatMap(course => {
    const row = memberships.get(course.key);
    if (!row) return [{ course }];
    if (shown.has(row)) return [];
    shown.add(row);
    return [row];
  });
}
