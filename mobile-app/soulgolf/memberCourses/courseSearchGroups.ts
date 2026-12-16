import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import { normalizeUSStateCode } from '../canonical/src/data/courseDirectory';
import { identityName } from '../canonical/src/data/courseIdentity';
import { coursePairName } from '../canonical/src/data/coursePairName';

type Layout = { course: DiscoveryCourse; names: string[] };
export type CourseSearchRow = {
  course: DiscoveryCourse;
  group?: { name: string; layouts: Layout[]; overview?: DiscoveryCourse };
};

const facilityName = (name: string) => name.replace(/\s+(?:golf (?:club|courses?)|(?:golf )?country club)$/i, '').trim();
const facilityKey = (name: string) => identityName(facilityName(name));
const state = (course: DiscoveryCourse) => normalizeUSStateCode(course.state) || identityName(course.state);
const country = (course: DiscoveryCourse) => (course.countryCode ?? course.course?.countryCode ??
  course.discoveryCountryCode ?? (normalizeUSStateCode(course.state) ? 'US' : '')).toUpperCase();
const city = (course: DiscoveryCourse) =>
  identityName(course.city.replace(/\s+(?:township|borough|village|city)$/i, ''));
const postal = (course: DiscoveryCourse) => {
  const code = (course.zip ?? course.course?.postalCode ?? '').trim();
  return /^\d{5}(?:-\d{4})?$/.test(code) ? code.slice(0, 5) : identityName(code);
};
const sameRegion = (a: DiscoveryCourse, b: DiscoveryCourse) =>
  (!country(a) || !country(b) || country(a) === country(b)) && (!state(a) || !state(b) || state(a) === state(b));
const sameLocality = (a: DiscoveryCourse, b: DiscoveryCourse) => {
  if (!sameRegion(a, b)) return false;
  if (a.booking?.key && a.booking.key === b.booking?.key) return true;
  const firstZip = postal(a), secondZip = postal(b);
  if (firstZip && secondZip) return firstZip === secondZip;
  return !!city(a) && city(a) === city(b) && (!!state(a) || !!state(b));
};

export function courseLayoutName(name: string): {facility: string; names: string[]} | undefined {
  const pair = coursePairName(name);
  const prefix = /^(.+?)\s+(?:golf\s+)?course\s+at\s+(.+)$/i.exec(name);
  if (prefix) return pair ?? {facility:prefix[2].trim(),names:[prefix[1].trim()]};
  const namedAt = /^(.+?)\s+at\s+(.+)$/i.exec(name);
  if (namedAt && facilityName(namedAt[2]) !== namedAt[2].trim() &&
      facilityName(namedAt[1]) === namedAt[1].trim() && !/^(?:the\s+)?(?:club|links|course)$/i.test(namedAt[1])) {
    return {facility:namedAt[2].trim(),names:[namedAt[1].trim()]};
  }
  const suffix = /^(.+?)\s*(?:\(([^()]+)\)|\s[–—-]\s(.+))$/.exec(name);
  if (suffix && (facilityName(suffix[1]) !== suffix[1].trim() || /\s+course$/i.test(suffix[3]??''))) {
    return {facility:suffix[1].trim(),names:[(suffix[2]??suffix[3]).replace(/\s+course$/i,'').trim()]};
  }
  if (pair) return pair;
  // Some directories append a named layout after an ordinary club name.
  const trailing = /^(.+?\b(?:golf course|club))\s+(?!golf\s+course$)([\p{L}\p{N}][\p{L}\p{N}’' -]*)\s+course$/iu.exec(name);
  if (trailing) return {facility:trailing[1].trim(),names:[trailing[2].trim()]};
}

export function groupCourseSearchResults(courses: readonly DiscoveryCourse[]): CourseSearchRow[] {
  const candidates = new Map<string, { facility: string; layouts: Layout[] }[]>();
  const parsed = courses.map(course => ({course, layout:courseLayoutName(course.name)}));
  const evidence = (course: DiscoveryCourse) => (course.booking ? 4 : 0) + (postal(course) ? 2 : 0) + (state(course) ? 1 : 0);
  const positions = new Map(courses.map((course,index) => [course,index]));
  for (const {course,layout} of [...parsed].sort((a,b) => evidence(b.course)-evidence(a.course))) {
    if (!layout || !layout.names.every(Boolean) || !facilityKey(layout.facility) ||
        (!state(course) && !postal(course) && !course.booking)) continue;
    const key = facilityKey(layout.facility);
    const clusters = candidates.get(key) ?? [];
    // Require a locality match with every row so a weak record cannot bridge
    // two separate facilities with the same name.
    const matches = clusters.filter(cluster => cluster.layouts.every(item => sameLocality(item.course,course)));
    if (matches.length === 1) matches[0].layouts.push({course,names:layout.names});
    else clusters.push({facility:layout.facility,layouts:[{course,names:layout.names}]});
    candidates.set(key,clusters);
  }

  const memberships = new Map<string, CourseSearchRow>();
  for (const [key,clusters] of candidates) {
    for (const {facility,layouts} of clusters) {
      layouts.sort((a,b) => (positions.get(a.course)??0)-(positions.get(b.course)??0));
      const distinct = [...new Map(layouts.map(layout =>
        [layout.names.map(identityName).join(' '),layout.names.map(identityName)])).values()];
      const representative = layouts[0].course;
      const rotations = distinct.filter(names => names.length === 2);
      const sharedNines = rotations.some((pair,index) =>
        rotations.slice(index + 1).some(other => pair.some(nine => other.includes(nine))));
      const namedLayouts = distinct.some(names => names.length === 1);
      const nearbyClusters = clusters.filter(cluster => sameRegion(cluster.layouts[0].course,representative));
      const overviews = parsed.filter(({course,layout}) => !layout && facilityKey(course.name) === key &&
        sameRegion(course,representative) && (layouts.every(item => sameLocality(item.course,course)) ||
          (sharedNines && nearbyClusters.length===1 && !!state(course) && state(course)===state(representative))));
      const overview = overviews.length === 1 && !memberships.has(overviews[0].course.key) ? overviews[0].course : undefined;
      if (!sharedNines && !(namedLayouts && (distinct.length > 1 || overview))) continue;
      const name = overview?.name ?? (namedLayouts ? facility : facilityName(facility));
      // A standalone course must be selected before opening a hole list.
      // The facility directory record may contain holes from several layouts.
      const row = {course:overview??representative,group:{name,layouts,
        overview:namedLayouts&&distinct.length>1&&!sharedNines?undefined:overview}};
      for (const {course} of layouts) memberships.set(course.key,row);
      if (overview) memberships.set(overview.key,row);
    }
  }
  const shown = new Set<CourseSearchRow>();
  return courses.flatMap(course => {
    const row = memberships.get(course.key);
    if (!row) return [{course}];
    if (shown.has(row)) return [];
    shown.add(row);
    return [row];
  });
}
