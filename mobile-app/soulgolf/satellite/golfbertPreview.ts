import { identityName } from '../canonical/src/data/courseIdentity';
import { normalizeUSStateCode } from '../canonical/src/data/courseDirectory';
import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import { supabase } from '../../supabase';
import type { LocalCourseCard } from '../fieldRound';
import type { MapPoint } from './model';

export const golfbertPreviewCourses = [
  { id: 13491, label: 'Blue Hill · Pines/Woodland', tees: ['White'] },
  { id: 13422, label: 'Stony Ford', tees: ['White'] },
  { id: 14267, label: "Scott's Corners", tees: ['Black', 'Blue'] },
] as const;

export function golfbertPreviewCourse(courseId: string | number) {
  const match = typeof courseId === 'string' ? /^golfbert-preview-([1-9][0-9]{0,9})$/.exec(courseId) : null;
  if (!match || Number(match[1]) > 2147483647) return;
  const id = Number(match[1]);
  return { id, label: golfbertPreviewCourses.find(course => course.id === id)?.label };
}

async function readPreview<T>(body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  if (!supabase) throw new Error('Golfbert preview is unavailable.');
  const { data, error } = await supabase.functions.invoke<T>('soulgolf-golfbert-preview', {
    body, signal,
  });
  if (error || !data) throw new Error('Golfbert preview is unavailable for this account.');
  return data;
}

export async function readGolfbertPreviewCard(courseId: number, teeName?: string) {
  const card = await readPreview<LocalCourseCard & { holes: readonly { number: number; strokeIndex?: number }[] }>({ courseId, teeName });
  if (teeName && card.teeName !== teeName) throw new Error('The selected tee is unavailable.');
  return card;
}

export type GolfbertSearchCourse = { id: number; label: string; city: string; state: string; zip: string };

export async function searchGolfbertCourses(name: string, signal?: AbortSignal) {
  const result = await readPreview<{ courses: GolfbertSearchCourse[] }>({ action: 'search', name }, signal);
  return result.courses;
}

export function matchingGolfbertCourses(course: DiscoveryCourse, candidates: GolfbertSearchCourse[]) {
  const name = (text: string, omitCourseTerms = false) => text.toLowerCase().replace(/['’]/g, '')
    .match(/[a-z0-9]+/g)?.filter(word => word !== 'the' &&
      (!omitCourseTerms || !['at', 'golf', 'course', 'country', 'club'].includes(word))).sort().join(' ') ?? '';
  const state = normalizeUSStateCode(course.state);
  const cities = new Set([course.city, course.booking?.city, ...(course.booking?.searchLocalities ?? [])]
    .flatMap(value => value ? [identityName(value)] : []).filter(Boolean));
  const zip = (course.zip ?? course.course?.postalCode ?? course.booking?.zip)?.match(/^\d{5}/)?.[0];
  const fullName = name(course.name);
  const shortName = name(course.name, true);
  if (!state || (!cities.size && !zip) || !fullName) return [];
  const matchesAddress = (row: GolfbertSearchCourse) => {
    if (state !== normalizeUSStateCode(row.state)) return false;
    const city = identityName(row.city);
    const postalCode = row.zip.slice(0, 5);
    const booking = course.booking;
    const aliasMatch = booking && [
      { city: booking.city, zip: booking.zip },
      ...(booking.addressAliases ?? []),
    ].some(address => identityName(address.city) === city && address.zip === postalCode);
    if (aliasMatch) return true;
    if (zip && postalCode && zip !== postalCode) return false;
    return cities.has(city) || Boolean(zip && zip === postalCode);
  };
  const regionalCandidates = candidates.filter(matchesAddress);
  const exactMatches = regionalCandidates.filter(row => fullName === name(row.label));
  if (exactMatches.length || !shortName.includes(' ')) return exactMatches;
  const shortNameMatches = regionalCandidates.filter(row => shortName === name(row.label, true));
  return shortNameMatches.length === 1 ? shortNameMatches : [];
}

export function golfbertFacilityLayouts(course: DiscoveryCourse, candidates: GolfbertSearchCourse[]) {
  return candidates.filter(candidate => {
    const label = /^(.+?)\s*\(([^()]+)\)$/.exec(candidate.label);
    if (!label || !label[2].trim()) return false;
    return matchGolfbertCourse(course, [{ ...candidate, label: label[1] }]) !== undefined;
  });
}

export function matchGolfbertCourse(course: DiscoveryCourse, candidates: GolfbertSearchCourse[]) {
  const matches = matchingGolfbertCourses(course, candidates);
  return matches.length === 1 ? matches[0] : undefined;
}

export function preferGolfbertRecordWithTeeCards<T extends {
  course: GolfbertSearchCourse;
  cards: LocalCourseCard[] | null;
}>(records: T[]): T[] {
  const first = records[0]?.course;
  if (records.length < 2 || !first) return records;
  const postalCode = first.zip.slice(0, 5);
  const sameIdentity = /^\d{5}$/.test(postalCode) && records.every(({ course, cards }) =>
    cards !== null &&
    identityName(course.label) === identityName(first.label) &&
    identityName(course.city) === identityName(first.city) &&
    normalizeUSStateCode(course.state) === normalizeUSStateCode(first.state) &&
    course.zip.slice(0, 5) === postalCode);
  if (!sameIdentity) return records;

  const withCards = records.filter(({ cards }) => cards?.length);
  return withCards.length === 1 ? withCards : records;
}

export async function readGolfbertTeeCards(courseId: number, signal?: AbortSignal) {
  const result = await readPreview<{ courseId: string; cards: LocalCourseCard[] }>({ action: 'tees', courseId }, signal);
  if (result.courseId !== `golfbert-preview-${courseId}`) throw new Error('Course identity changed.');
  return result.cards.filter(card => card.courseId === result.courseId);
}

export function golfbertPairSearch(courseName: string) {
  const match = /^(.+?\bgolf (?:club|course|country club))\s+(.+?)(?:\s+course)?$/i.exec(courseName);
  if (!match) return undefined;
  const names = match[2].match(/[a-z0-9]+/gi);
  if (names?.length !== 2 || identityName(names[0]) === identityName(names[1])) return undefined;
  return { facility: match[1], names };
}

export function golfbertPairComponents(course: DiscoveryCourse, candidates: GolfbertSearchCourse[], pair: NonNullable<ReturnType<typeof golfbertPairSearch>>) {
  const layouts = golfbertFacilityLayouts({ ...course, name: pair.facility }, candidates);
  return pair.names.flatMap(name => {
    const matching = layouts.filter(layout => identityName(/\(([^()]+)\)$/.exec(layout.label)?.[1] ?? '') === identityName(name));
    return matching.length === 1 ? matching : [];
  });
}

export async function readGolfbertMappedHoles(courseId: number, signal?: AbortSignal) {
  const result = await readPreview<{ courseId: string; holes: number[] }>({ action: 'mapped-holes', courseId }, signal);
  if (result.courseId !== 'golfbert-preview-' + courseId || !Array.isArray(result.holes)) {
    throw new Error('Course identity changed.');
  }
  return [...new Set(result.holes.filter(hole => Number.isInteger(hole) && hole >= 1 && hole <= 18))].sort((a, b) => a - b);
}

const fills = { Green: '#64C85077', Fairway: '#A2D67B55', Sand: '#F5D389A0' };
export async function readGolfbertPreviewHole(courseId: string | number, hole: number, teeName: string | undefined, courseName: string, signal?: AbortSignal) {
  const course = golfbertPreviewCourse(courseId);
  if (!course) throw new Error('Golfbert course is unavailable.');
  const { courseId: deliveredCourse, hole: deliveredHole, tee, green, surfaces, teeName: deliveredTee } = await readPreview<{
    courseId: string;
    hole: number;
    teeName?: string;
    tee: MapPoint;
    green: MapPoint;
    surfaces: { kind: keyof typeof fills | 'Water'; points: MapPoint[] }[];
  }>({ courseId: course.id, teeName, hole, action: teeName === undefined ? 'hole-map' : undefined }, signal);
  if (deliveredCourse !== 'golfbert-preview-' + course.id || deliveredHole !== hole || deliveredTee !== teeName) {
    throw new Error('The selected hole is unavailable.');
  }
  return {
    label: `${course.label ?? courseName} · Hole ${hole}`,
    tee,
    green,
    slope: undefined,
    strokeIndex: undefined,
    polygons: surfaces.flatMap(({ kind, points }, index) =>
      kind === 'Water' ? [] : [{ key: kind + index, points, fill: fills[kind] }]),
  };
}
