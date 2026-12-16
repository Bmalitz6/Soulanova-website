import { coursePairName as golfbertPairSearch } from '../canonical/src/data/coursePairName';
import { distanceMeters, validCoordinate } from '../canonical/src/domain/golf';
import { identityName } from '../canonical/src/data/courseIdentity';
import { normalizeUSStateCode } from '../canonical/src/data/courseDirectory';
import type { DiscoveryCourse } from '../canonical/src/domain/teeTimes/types';
import { courseLayoutName } from '../memberCourses/courseSearchGroups';
import { supabase } from '../../supabase';
import type { LocalCourseCard } from '../fieldRound';
import type { MapPoint } from './model';
import type {MappedHolePreview} from './GolfbertHoleThumbnail';

export { coursePairName as golfbertPairSearch } from '../canonical/src/data/coursePairName';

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
  if (!supabase || signal?.aborted) throw new Error('Golfbert preview is unavailable.');
  const { data, error } = await supabase.functions.invoke<T>('soulgolf-golfbert-preview', {
    body, signal, timeout: 12_000,
  });
  if (error || !data) {
    // The backend can explicitly return a coverage gap with a 502. Keep it
    // separate from gateway failures, which the player can retry.
    const context=error?.context;
    const body=await context?.clone?.().json().catch(()=>null);
    throw new GolfbertPreviewError(context?.status,body?.error);
  }
  return data;
}

class GolfbertPreviewError extends Error {
  constructor(readonly status?: number,readonly code?:string) {
    super('Golfbert preview is unavailable for this account.');
  }
}

export function retryableGolfbertMapError(error:unknown) {
  if(!(error instanceof GolfbertPreviewError))return false;
  if(error.code==='INCOMPLETE_HOLE'||error.code==='HOLE_UNAVAILABLE')return false;
  return error.status===undefined||error.status===408||error.status===429||error.status>=500;
}

export async function readGolfbertPreviewCard(courseId: number, teeName?: string) {
  const card = await readPreview<LocalCourseCard & { holes: readonly { number: number; strokeIndex?: number }[] }>({ courseId, teeName });
  if (teeName && card.teeName !== teeName) throw new Error('The selected tee is unavailable.');
  return card;
}

export type GolfbertSearchCourse = { id: number; label: string; city: string; state: string; zip: string };
const localityKey = (city: string) => identityName(city.replace(/\s+township$/i, ''));

export async function searchGolfbertCourses(name: string, signal?: AbortSignal) {
  const result = await readPreview<{ courses: GolfbertSearchCourse[] }>({ action: 'search', name }, signal);
  return result.courses;
}

export function matchingGolfbertCourses(course: DiscoveryCourse, candidates: GolfbertSearchCourse[]) {
  const name = (text: string, omitCourseTerms = false) => text.toLowerCase().replace(/['’]/g, '')
    .replace(/\s+c\.?\s*c\.?$/i, ' country club')
    .replace(/\s+country club estates$/i, ' country club')
    .match(/[a-z0-9]+/g)?.filter(word => word !== 'the' &&
      (!omitCourseTerms || !['at', 'golf', 'course', 'country', 'club'].includes(word))).sort().join(' ') ?? '';
  const state = normalizeUSStateCode(course.state);
  const cities = new Set([course.city, course.booking?.city, ...(course.booking?.searchLocalities ?? [])]
    .flatMap(value => value ? [localityKey(value)] : []).filter(Boolean));
  const zip = (course.zip ?? course.course?.postalCode ?? course.booking?.zip)?.match(/^\d{5}/)?.[0];
  const fullName = name(course.name);
  const shortName = name(course.name, true);
  if (!state || (!cities.size && !zip) || !fullName) return [];
  const matchesAddress = (row: GolfbertSearchCourse) => {
    if (state !== normalizeUSStateCode(row.state)) return false;
    const city = localityKey(row.city);
    const postalCode = row.zip.slice(0, 5);
    const booking = course.booking;
    const aliasMatch = booking && [
      { city: booking.city, zip: booking.zip },
      ...(booking.addressAliases ?? []),
    ].some(address => localityKey(address.city) === city && address.zip === postalCode);
    if (aliasMatch) return true;
    if (zip && postalCode && zip !== postalCode) return false;
    return cities.has(city) || Boolean(zip && zip === postalCode);
  };
  const pair = golfbertPairSearch(course.name);
  const regionalCandidates = candidates.filter(row => {
    if (!matchesAddress(row)) return false;
    if (!pair) return true;
    const orderedNames = golfbertPairSearch(row.label.replace(/[()]/g, ' '))?.names;
    return orderedNames?.every((nine,index) => identityName(nine) === identityName(pair.names[index])) ?? false;
  });
  const exactMatches = regionalCandidates.filter(row => fullName === name(row.label));
  if (exactMatches.length || !shortName.includes(' ')) return exactMatches;
  const shortNameMatches = regionalCandidates.filter(row => shortName === name(row.label, true));
  return shortNameMatches.length === 1 ? shortNameMatches : [];
}

export function golfbertFacilitySearchName(name: string) {
  return name.replace(/\s+(?:municipal\s+)?(?:golf (?:club|course)|(?:golf )?country club)$/i, '').trim();
}

export function golfbertFacilityLayouts(course: DiscoveryCourse, candidates: GolfbertSearchCourse[]) {
  const facility = golfbertFacilitySearchName(course.name);
  return candidates.filter(candidate => {
    const layout = golfbertNamedLayout(candidate.label);
    if (!layout) return false;
    if (matchGolfbertCourse(course, [{ ...candidate, label: layout.facility }])) return true;
    const providerFacility = golfbertFacilitySearchName(layout.facility);
    return !!facility && identityName(providerFacility) === identityName(facility) &&
      !!matchGolfbertCourse({ ...course, name: facility }, [{ ...candidate, label: providerFacility }]);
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

export function isConsistentGolfbertTee(card: LocalCourseCard) {
  // Golfbert can populate every par with 3 on a regulation layout.
  // Preserve genuine par-three cards and isolated unusual yardages.
  return !(card.holes.every(hole => hole.par === 3) &&
    card.holes.filter(hole => (hole.yards??0) >= 400).length >= 2);
}

export async function readGolfbertTeeCards(courseId: number, signal?: AbortSignal) {
  const result = await readPreview<{ courseId: string; cards: LocalCourseCard[] }>({ action: 'tees', courseId }, signal);
  if (result.courseId !== `golfbert-preview-${courseId}`) throw new Error('Course identity changed.');
  return result.cards.filter(card => card.courseId === result.courseId && isConsistentGolfbertTee(card));
}

export function golfbertNamedLayout(courseName: string) {
  const normalizeLayout = (name:string) => name.trim().replace(/\s+(?:golf\s+)?course$/i, '');
  const result = courseLayoutName(courseName);
  if (result?.names.length === 1) return {name: normalizeLayout(result.names[0]), facility: result.facility};
  const quoted = /^(.+?\b(?:golf club|golf course|country club))\s+['"‘“]\s*([^'"’”]+?)\s*['"’”]$/i.exec(courseName);
  if (quoted) return {name: normalizeLayout(quoted[2]), facility: quoted[1].trim()};
  const parenthesized = /^(.+?)\s*\(([^()]+)\)$/.exec(courseName);
  return parenthesized?.[2].trim()
    ? {name: normalizeLayout(parenthesized[2]), facility: parenthesized[1].trim()} : undefined;
}

export function golfbertPairComponents(course: DiscoveryCourse, candidates: GolfbertSearchCourse[], pair: NonNullable<ReturnType<typeof golfbertPairSearch>>) {
  const layouts = golfbertFacilityLayouts({ ...course, name: pair.facility }, candidates);
  return pair.names.flatMap(name => {
    const matching = layouts.filter(layout => identityName(golfbertNamedLayout(layout.label)?.name ?? '') === identityName(name));
    return matching.length === 1 ? matching : [];
  });
}

export async function readGolfbertMappedHoles(courseId: number, signal?: AbortSignal) {
  const result = await readPreview<{ courseId: string; holes: number[]; supportsMapBatch?: boolean }>({ action: 'mapped-holes', courseId }, signal);
  if (result.courseId !== 'golfbert-preview-' + courseId || !Array.isArray(result.holes)) {
    throw new Error('Course identity changed.');
  }
  const holes = [...new Set(result.holes.filter(hole => Number.isInteger(hole) && hole >= 1 && hole <= 18))].sort((a, b) => a - b);
  return {holes, supportsMapBatch: result.supportsMapBatch === true};
}

export type PairMap = { id: number; label: string; teeOffset: number; holeOrder?:readonly number[];previews?:Readonly<Record<number,MappedHolePreview>> };

export function pairMapForHole(maps: readonly PairMap[], roundHole: number) {
  const nine = maps.find(map => roundHole > map.teeOffset && roundHole <= map.teeOffset + 9);
  const index=nine&&roundHole-nine.teeOffset;
  return nine&&index!==undefined?{...nine,hole:nine.holeOrder?.[index-1]??index}:undefined;
}

const fills = { Green: '#64C85077', Fairway: '#A2D67B55', Sand: '#F5D389A0', Water: '#3687AE85' };
type GolfbertHoleMap = {
  courseId: string;
  hole: number;
  teeName?: string;
  tee: MapPoint;
  green: MapPoint;
  surfaces: { kind: keyof typeof fills; points: MapPoint[] }[];
};

function normalizeHoleMap(map: GolfbertHoleMap, courseId: string, hole: number, teeName: string | undefined, label: string) {
  if (map.courseId !== courseId || map.hole !== hole || map.teeName !== teeName) {
    throw new Error('The selected hole is unavailable.');
  }
  return {
    label: `${label} · Hole ${hole}`,
    tee: map.tee,
    teeName: map.teeName,
    green: map.green,
    slope: undefined,
    strokeIndex: undefined,
    polygons: map.surfaces.flatMap(({ kind, points }, index) =>
      Object.hasOwn(fills, kind) ? [{ key: kind + index, points, fill: fills[kind] }] : []),
  };
}

export async function readGolfbertPreviewBatch(courseId: number, holes: readonly number[], label: string, signal: AbortSignal) {
  const result = await readPreview<{courseId: string; previews: {number: number; map: GolfbertHoleMap | null}[]}>({
    action: 'mapped-hole-previews', courseId, holes,
  }, signal);
  const identity = 'golfbert-preview-' + courseId;
  if (result.courseId !== identity || !Array.isArray(result.previews) || result.previews.length === 0 || result.previews.length > holes.length ||
      result.previews.some((preview, index) => preview.number !== holes[index])) {
    if (result.courseId !== identity) throw new Error('Course identity changed.');
    throw new GolfbertPreviewError(501);
  }
  return Object.fromEntries(result.previews.map(({number, map}) =>
    [number, map && normalizeHoleMap(map, identity, number, undefined, label)]));
}

/** Orientation and framing only. An unverified reference never becomes a tee distance. */
export function golfbertFramingStart(map: Pick<Awaited<ReturnType<typeof readGolfbertPreviewHole>>, 'tee'|'green'|'polygons'>, publishedYards: number, useProviderTee = true) {
  if (!validCoordinate(map.green)) return undefined;
  const referenceDistance = validCoordinate(map.tee) ? distanceMeters(map.tee,map.green) : 0;
  // A map-only record can carry the provider’s first vector. Favor it only if
  // it covers a plausible length and agrees with the fairway when one exists.
  const plausibleReference = useProviderTee && (publishedYards > 0
    ? plausibleMapReference(map.tee,map.green,publishedYards)
    : referenceDistance >= 65 && referenceDistance <= 650);
  let start: MapPoint | undefined;
  let extent = 0;
  for (const polygon of map.polygons) {
    if (!polygon.key.startsWith('Fairway')) continue;
    for (const point of polygon.points) {
      if (!validCoordinate(point)) continue;
      const distance = distanceMeters(point,map.green);
      if (distance > extent && distance <= 750) {
        extent = distance;
        start = point;
      }
    }
  }
  if (!start || extent < 15) return plausibleReference ? map.tee : undefined;
  if (plausibleReference) {
    const separation = distanceMeters(map.tee,start);
    // On the same side of the green, a farther reference can include the
    // actual tee end beyond the nearest mapped fairway patch.
    const sameSide = separation ** 2 < referenceDistance ** 2 + extent ** 2;
    if (sameSide && referenceDistance >= extent*.75) return map.tee;
  }
  return start;
}

// GolfCourseAPI appends the rating group to the physical tee label.
export function golfbertTeeLabel(teeName:string) {
  return teeName.replace(/ · (?:male|female)$/i,'').trim();
}

export async function readGolfbertHoleWithMapFallback(courseId:string|number,hole:number,teeName:string|undefined,courseName:string,signal:AbortSignal) {
  if(teeName){
    try{return await readGolfbertPreviewHole(courseId,hole,teeName,courseName,signal);}
    catch(error){
      if(signal.aborted || error instanceof GolfbertPreviewError && [401,403,429].includes(error.status??0))throw error;
    }
  }
  return readGolfbertPreviewHole(courseId,hole,undefined,courseName,signal);
}

export function canFallbackToSingleGolfbertPreview(error:unknown) {
  return error instanceof GolfbertPreviewError && [400,404,405,501].includes(error.status??0);
}

export async function readGolfbertPreviewHole(courseId: string | number, hole: number, teeName: string | undefined, courseName: string, signal?: AbortSignal) {
  const course = golfbertPreviewCourse(courseId);
  if (!course) throw new Error('Golfbert course is unavailable.');
  const map = await readPreview<GolfbertHoleMap>({
    courseId: course.id, teeName, hole, action: teeName === undefined ? 'hole-map' : undefined,
  }, signal);
  return normalizeHoleMap(map, 'golfbert-preview-' + course.id, hole, teeName, course.label ?? courseName);
}


export function plausibleMapReference(tee: MapPoint, green: MapPoint, publishedYards: number) {
  if (!validCoordinate(tee) || !validCoordinate(green) || !Number.isFinite(publishedYards) || publishedYards <= 0) return false;
  const yards = distanceMeters(tee, green) / .9144;
  // Card yardage follows the playing route, so straight-line distance can be shorter.
  return yards >= publishedYards * .65 && yards <= publishedYards + Math.max(25, publishedYards * .1);
}
