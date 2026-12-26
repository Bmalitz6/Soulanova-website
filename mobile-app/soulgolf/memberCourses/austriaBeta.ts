import {supabase, supabaseProjectUrl} from '../../supabase';
import {identityName} from '../canonical/src/data/courseIdentity';
import type {DiscoveryCourse, DiscoveryResult, TeeCourseDiscoveryProvider, TeeFilters} from '../canonical/src/domain/teeTimes/types';
import {golfCoreAttribution, validGolfCoreSourceURL} from '../golfCoreCredit';
import {planHoleFlyover} from '../satellite/holeFlyover';
import type {MapPoint} from '../satellite/model';
import type {OwnerExportLayout} from '../satellite/ownerExportLayout';
import type {AppScorecard} from '../satellite/golfCoreScorecard';
import {validNationalCourseTees} from '../satellite/nationalCoursePack';

const endpoint = 'https://rhkaerduobytsmezllpe.supabase.co/functions/v1/soulgolf-austria-beta';
const courseIdPattern = /^at:[a-z0-9][a-z0-9-]{0,99}$/;
const unavailable = 'Austria course search is temporarily unavailable. Try again in a moment.';
type Identity = {id: string; name: string; city: string; region: string; countryCode: 'AT';
  postalCode: string; physicalHoles: 9 | 18; scorecardAvailable: boolean};
type AustriaRequest = {action: 'list'} | {action: 'scorecard'; courseId: string; includeMap: true};
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const isLabel = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= 160;

export function austriaBetaEnabled(): boolean {
  return process.env.EXPO_PUBLIC_SOULGOLF_AUSTRIA_TESTFLIGHT === 'true' &&
    supabaseProjectUrl === 'https://dscbavbnlubfmfhudqwy.supabase.co';
}

export function isAustriaBetaCourse(course?: DiscoveryCourse): course is DiscoveryCourse & {countryCode: 'AT'; key: `at:${string}`} {
  return !!course && course.countryCode === 'AT' && courseIdPattern.test(course.key);
}

function validIdentity(value: unknown): value is Identity {
  return isObject(value) && typeof value.id === 'string' && courseIdPattern.test(value.id) &&
    value.countryCode === 'AT' && isLabel(value.name) && isLabel(value.city) && isLabel(value.region) &&
    typeof value.postalCode === 'string' && /^\d{4}$/.test(value.postalCode) &&
    (value.physicalHoles === 9 || value.physicalHoles === 18) && typeof value.scorecardAvailable === 'boolean';
}

export function decodeAustriaListings(value: unknown, filters: Pick<TeeFilters, 'courseName' | 'location'>): DiscoveryCourse[] {
  if (!isObject(value) || !Array.isArray(value.courses) || value.courses.length > 100 ||
      !value.courses.every(validIdentity)) throw Error(unavailable);
  const includesWords = (label: string, query: string) => {
    const normalized = identityName(label);
    return query.split(/[^\p{L}\p{N}]+/u).every(word => normalized.includes(identityName(word)));
  };
  return value.courses.filter(row => includesWords(`${row.name} ${row.city}`, filters.courseName) &&
    includesWords(`${row.city} ${row.region} ${row.postalCode} Austria Österreich`, filters.location))
    .map(row => ({
      key: row.id, name: row.name, city: row.city, state: row.region, zip: row.postalCode, countryCode: row.countryCode,
      source: 'course-api', discoveryNote: row.scorecardAvailable ? undefined : 'Manual scoring',
      course: {id: row.id, name: row.name, city: row.city, state: row.region,
        postalCode: row.postalCode, countryCode: row.countryCode, holeCount: row.physicalHoles, holes: [], tees: [],
        source: 'SoulGolf Austria beta directory', demo: false},
    }));
}

export function decodeAustriaScorecard(value: unknown, course: DiscoveryCourse): AppScorecard | null {
  if (!isAustriaBetaCourse(course) || !isObject(value) || !validIdentity(value.identity) || !isObject(value.scorecard)) return null;
  const {identity, scorecard} = value;
  if (!identity.scorecardAvailable || identity.id !== course.key || identity.name !== course.name || identity.city !== course.city ||
      identity.region !== course.state || identity.postalCode !== course.zip || scorecard.id !== identity.id ||
      (course.course?.holeCount !== undefined && identity.physicalHoles !== course.course.holeCount) ||
      // Some nine-hole clubs publish the odd indices from their doubled card.
      !validNationalCourseTees(scorecard.tees, identity.physicalHoles, 18)) return null;

  const {provider, sourceURL, attribution} = scorecard;
  if (provider === 'GolfCore' && validGolfCoreSourceURL(sourceURL)) {
    return {id: identity.id, provider, sourceURL, attribution: golfCoreAttribution, documentDate: null, tees: scorecard.tees};
  }
  if (provider !== 'ClubScorecard' || !isLabel(attribution) || typeof sourceURL !== 'string') return null;
  try {
    const url = new URL(sourceURL);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
  } catch { return null; }
  return {id: identity.id, provider, sourceURL, attribution, documentDate: null, tees: scorecard.tees};
}

function austriaCoordinate(value: unknown): value is MapPoint {
  return isObject(value) && typeof value.latitude === 'number' && typeof value.longitude === 'number' &&
    value.latitude >= 46.3 && value.latitude <= 49.1 && value.longitude >= 9.4 && value.longitude <= 17.3;
}

export function decodeAustriaCourse(value: unknown, course: DiscoveryCourse, now = Date.now()): {
  card: AppScorecard | null; layout: OwnerExportLayout | null;
} {
  const card = decodeAustriaScorecard(value, course);
  if (!card || !isObject(value) || !isObject(value.map)) return {card, layout: null};
  const {schema, id, provider, sourceURL, revision, expiresAt, holes} = value.map;
  if (schema !== 'soulgolf-austria-map-v1' || id !== card.id || provider !== 'GolfCore' ||
      !validGolfCoreSourceURL(sourceURL) || typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision) ||
      typeof expiresAt !== 'number' || !Number.isSafeInteger(expiresAt) || expiresAt <= now ||
      expiresAt > now + 24 * 86_400_000 || !Array.isArray(holes) || !holes.length || holes.length > card.tees[0].holes.length) {
    return {card, layout: null};
  }

  const paths = new Map<number, readonly MapPoint[]>();
  const numbered = new Set<number>();
  const published = new Map(card.tees[0].holes.map(hole => [hole.number, hole]));
  for (const row of holes) {
    if (!isObject(row) || typeof row.number !== 'number' || !published.has(row.number) || numbered.has(row.number)) {
      return {card, layout: null};
    }
    numbered.add(row.number);
    if (!Array.isArray(row.path) || row.path.length > 48 || !row.path.every(austriaCoordinate)) continue;
    const route = planHoleFlyover(row.path);
    const yards = published.get(row.number)!.yards;
    if (route && route.length / .9144 >= yards * .55 && route.length / .9144 <= yards * 1.35 + 25) {
      paths.set(row.number, route.points);
    }
  }
  const layout: OwnerExportLayout | null = paths.size ? {
    kind: 'golfcore', sourceURL, sourceHash: revision, attribution: 'Map data by ' + golfCoreAttribution,
    expiresAt, directoryKey: course.key, holeNumbers: [...paths.keys()].sort((a, b) => a - b), paths,
  } : null;
  return {card, layout};
}

async function austriaRequest(query: AustriaRequest, memberId: string, signal?: AbortSignal): Promise<unknown> {
  const client = supabase;
  if (!austriaBetaEnabled() || !client) throw Error(unavailable);
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, 9000);
  signal?.addEventListener('abort', abort, {once: true});
  try {
    if (signal?.aborted) throw Error(unavailable);
    const before = await client.auth.getSession();
    const session = before.data.session;
    if (controller.signal.aborted || before.error || session?.user.id !== memberId || session.user.is_anonymous ||
        !session.access_token) throw Error(unavailable);
    const response = await fetch(endpoint, {method: 'POST', redirect: 'error', signal: controller.signal,
      headers: {Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json'}, body: JSON.stringify(query)});
    if (!response.ok) throw Error(unavailable);
    const raw = await response.text();
    const after = await client.auth.getSession();
    if (controller.signal.aborted || raw.length > 128_000 || after.error || after.data.session?.user.id !== memberId ||
        after.data.session.user.is_anonymous) throw Error(unavailable);
    return JSON.parse(raw);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export async function readAustriaCourse(course: DiscoveryCourse, memberId: string, signal: AbortSignal) {
  const data = await austriaRequest({action: 'scorecard', courseId: course.key, includeMap: true}, memberId, signal);
  return decodeAustriaCourse(data, course);
}

export function withAustriaDiscovery(base: TeeCourseDiscoveryProvider, memberId: string): TeeCourseDiscoveryProvider {
  if (!austriaBetaEnabled()) return base;
  return {
    id: base.id,
    directory: base.directory.bind(base),
    searchNearby: base.searchNearby?.bind(base),
    listNearby: base.listNearby?.bind(base),
    clearRetained: base.clearRetained?.bind(base),
    fallback: (filters, origin, failure) => !origin && filters.countryCode === 'AT'
      ? {courses: [], availability: 'fallback', note: '', failure: unavailable}
      : base.fallback?.(filters, origin, failure) ?? {courses: [], availability: 'fallback', note: '', failure},
    async search(filters, signal, offset): Promise<DiscoveryResult> {
      if (filters.countryCode !== 'AT') return base.search(filters, signal, offset);
      try {
        const data = await austriaRequest({action: 'list'}, memberId, signal);
        const courses = decodeAustriaListings(data, filters);
        return {courses, availability: 'live', note: 'Austria beta · Burgenland'};
      } catch {
        return {courses: [], availability: 'fallback', note: '', failure: unavailable};
      }
    },
  };
}
