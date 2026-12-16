import { distanceMeters, validCoordinate } from '../domain/golf.ts';
import type { Coordinate, Course, CourseProvider, SearchInput, SearchResult } from '../domain/types.ts';
import { OpenGolfProvider, ProviderError } from './openGolf.ts';
import { reviewedDirectoryPublicIdForCourseRecord } from '../../../completeCourse/reviewedDirectory.ts';

// OpenGolfAPI remains the searchable scorecard directory. OSM adds nearby
// independent identities and mapped facility names; it never supplies a
// licensed scorecard or implies that an individual hole has been mapped.
export const OSM_DIRECTORY_ENDPOINT = 'https://overpass-api.de/api/interpreter';
export const OSM_DIRECTORY_RADIUS_M = 80_468;
const supportedRadii = new Set([5, 10, 25, 50]);
type DirectorySearchInput=SearchInput&{radiusMiles?:5|10|25|50};
const radiusMeters = (input: DirectorySearchInput) => (input.radiusMiles ?? 25) * 1609.344;
const OSM_RESULT_LIMIT = 500;
const OSM_CACHE_MS = 15 * 60_000;
const OSM_COOLDOWN_MS = 60_000;
const US_BOUNDS = { south: 17, north: 72, west: -180, east: -64 };

type OSMElement = {
  type?: unknown; id?: unknown; lat?: unknown; lon?: unknown;
  center?: { lat?: unknown; lon?: unknown }; tags?: Record<string, unknown>;
};
type OSMDirectoryRecord = { elements?: unknown; remark?: unknown };
const text = (x: unknown) => typeof x === 'string' ? x.trim() : '';
const number = (x: unknown) => typeof x === 'number' && Number.isFinite(x) ? x : undefined;
const norm = (x: string) => x.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
// Provider aliases may add generic facility words. Keep layout-bearing words
// such as East, West, Links and Executive so distinct courses never collapse.
const GENERIC_COURSE_WORDS = new Set(['golf', 'country', 'club', 'the', 'course']);
export function normalizedCourseIdentityName(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean).filter(word => !GENERIC_COURSE_WORDS.has(word)).join('');
}
function courseIdentityTokens(value:string):string[]{
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean).filter(word=>!GENERIC_COURSE_WORDS.has(word));
}
function sameCourseName(a:string,b:string):boolean{
  if(normalizedCourseIdentityName(a)===normalizedCourseIdentityName(b))return true;
  const left=courseIdentityTokens(a),right=courseIdentityTokens(b);
  if(!left.length||left.length!==right.length)return false;
  let pluralAliasCount=0;
  for(let i=0;i<left.length;i++){
    if(left[i]===right[i])continue;
    const aSingular=left[i].length>4&&left[i].endsWith('s')?left[i].slice(0,-1):'';
    const bSingular=right[i].length>4&&right[i].endsWith('s')?right[i].slice(0,-1):'';
    if(aSingular===right[i]||bSingular===left[i]){pluralAliasCount++;continue;}
    return false;
  }
  return pluralAliasCount===1;
}
const STATE_CODES = new Set('AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' '));
const STATE_NAMES: Record<string, string> = {
  alabama:'AL', alaska:'AK', arizona:'AZ', arkansas:'AR', california:'CA', colorado:'CO', connecticut:'CT', delaware:'DE', florida:'FL', georgia:'GA', hawaii:'HI', idaho:'ID', illinois:'IL', indiana:'IN', iowa:'IA', kansas:'KS', kentucky:'KY', louisiana:'LA', maine:'ME', maryland:'MD', massachusetts:'MA', michigan:'MI', minnesota:'MN', mississippi:'MS', missouri:'MO', montana:'MT', nebraska:'NE', nevada:'NV', 'newhampshire':'NH', 'newjersey':'NJ', 'newmexico':'NM', 'newyork':'NY', 'northcarolina':'NC', 'northdakota':'ND', ohio:'OH', oklahoma:'OK', oregon:'OR', pennsylvania:'PA', 'rhodeisland':'RI', 'southcarolina':'SC', 'southdakota':'SD', tennessee:'TN', texas:'TX', utah:'UT', vermont:'VT', virginia:'VA', washington:'WA', 'westvirginia':'WV', wisconsin:'WI', wyoming:'WY', 'districtofcolumbia':'DC'
};
function stateCode(value: string): string {
  const s = value.trim();
  if (STATE_CODES.has(s.toUpperCase())) return s.toUpperCase();
  return STATE_NAMES[norm(s)] ?? '';
}
export const normalizeUSStateCode = stateCode;
function isUSSearchPoint(p: Coordinate): boolean {
  return validCoordinate(p) && p.latitude >= US_BOUNDS.south && p.latitude <= US_BOUNDS.north && p.longitude >= US_BOUNDS.west && p.longitude <= US_BOUNDS.east;
}
function searchPointKey(p: Coordinate): string { return `${p.latitude.toFixed(3)},${p.longitude.toFixed(3)}`; }

export function nearbyCourseDirectoryQuery(point: Coordinate, radiusM = 25 * 1609.344): string {
  if (!isUSSearchPoint(point) || !Number.isFinite(radiusM) || radiusM < 1000 || radiusM > OSM_DIRECTORY_RADIUS_M) throw new ProviderError('Nearby OSM course search must use a US location within the supported 50-mile radius.');
  const around = `(around:${Math.round(radiusM)},${point.latitude},${point.longitude})`;
  return `[out:json][timeout:20][maxsize:8388608];(nwr["leisure"="golf_course"]${around};nwr["golf"="course"]${around};);out center tags ${OSM_RESULT_LIMIT};`;
}

export function normalizeOSMCourseCandidate(raw: OSMElement): Course | null {
  const type = text(raw.type), id = number(raw.id), tags = raw.tags ?? {};
  const name = text(tags.name);
  if (!['node', 'way', 'relation'].includes(type) || !Number.isSafeInteger(id) || id! <= 0 || !name) return null;
  if (tags.leisure !== 'golf_course' && tags.golf !== 'course') return null;
  const country = text(tags['addr:country'] ?? tags['is_in:country_code']).toUpperCase();
  if (country && country !== 'US' && country !== 'USA' && country !== 'UNITED STATES') return null;
  const rawState = text(tags['addr:state'] ?? tags['is_in:state']);
  const state = stateCode(rawState) || rawState;
  const latitude = number(raw.lat) ?? number(raw.center?.lat), longitude = number(raw.lon) ?? number(raw.center?.lon);
  const location = latitude !== undefined && longitude !== undefined && validCoordinate({ latitude, longitude }) ? { latitude, longitude } : undefined;
  const city = text(tags['addr:city'] ?? tags['addr:town'] ?? tags['addr:village'] ?? tags['addr:hamlet']);
  const postalCode = text(tags['addr:postcode']) || undefined;
  const address = [text(tags['addr:housenumber']), text(tags['addr:street'])].filter(Boolean).join(' ') || undefined;
  const osmRef = { type: type as 'node' | 'way' | 'relation', id: id! };
  return {
    id: `osm:${type}/${id}`, name, city, state, location,
    locationSource: location ? 'OpenStreetMap mapped feature center; not a surveyed entrance' : undefined,
    address, postalCode, website: text(tags.website) || undefined, phone: text(tags.phone) || undefined,
    osmRef, holeCount: undefined, holes: [], tees: [],
    source: '© OpenStreetMap contributors · ODbL 1.0', demo: false,
    factsNote: 'Course identity from OpenStreetMap. Hole geometry and scorecard coverage have not been assessed for this layout.'
  };
}

export function normalizeOSMCourseDirectory(raw: unknown, input: DirectorySearchInput): { courses: Course[]; truncated: boolean } {
  const root = raw as OSMDirectoryRecord;
  if (!root || !Array.isArray(root.elements) || root.remark) throw new ProviderError('OpenStreetMap course directory returned an incomplete response.');
  const nameQuery = norm(input.name ?? ''), cityQuery = norm(input.city ?? ''), stateQuery = stateCode(input.state ?? '');
  const courses = (root.elements as OSMElement[]).flatMap(element => {
    const course = normalizeOSMCourseCandidate(element);
    if (!course || !course.location || !isUSSearchPoint(course.location)) return [];
    if (nameQuery && !norm(course.name).includes(nameQuery)) return [];
    if (cityQuery && norm(course.city) !== cityQuery) return [];
    if (stateQuery && stateCode(course.state) !== stateQuery) return [];
    if (input.near && distanceMeters(course.location, input.near) > radiusMeters(input)) return [];
    return [course];
  });
  const unique = [...new Map(courses.map(c => [`${c.osmRef!.type}/${c.osmRef!.id}`, c])).values()];
  return { courses: unique, truncated: (root.elements as unknown[]).length >= OSM_RESULT_LIMIT };
}

function reviewedDirectoryPublicId(course: Course): string | undefined {
  return reviewedDirectoryPublicIdForCourseRecord(course) ?? undefined;
}

function sameIndependentCourse(a: Course, b: Course): boolean {
  if (a.providerSelection && b.providerSelection &&
      (a.providerSelection.groupPublicId !== b.providerSelection.groupPublicId || String(a.providerSelection.courseId) !== String(b.providerSelection.courseId))) return false;
  if (a.holeCount && b.holeCount && a.holeCount !== b.holeCount) return false;
  // A reviewed public identity is the strongest cross-provider binding and
  // may join different OSM objects for the same facility. Provider-layout
  // conflicts above still take precedence.
  const reviewedA = reviewedDirectoryPublicId(a), reviewedB = reviewedDirectoryPublicId(b);
  if (reviewedA && reviewedB) return reviewedA === reviewedB;
  if(a.osmRef&&b.osmRef&&a.osmRef.type===b.osmRef.type&&a.osmRef.id===b.osmRef.id)return true;
  // Independent directories often describe one facility with different OSM
  // objects (entrance node vs course boundary) and incomplete locality tags.
  // Fall through to normalized name plus non-conflicting geography instead
  // of treating different source IDs as proof of different golf courses.
  if(!sameCourseName(a.name,b.name))return false;
  const stateA=stateCode(a.state??''),stateB=stateCode(b.state??'');
  if(stateA&&stateB&&stateA!==stateB)return false;
  const zipA=(a.postalCode??'').replace(/\s/g,'').slice(0,5),zipB=(b.postalCode??'').replace(/\s/g,'').slice(0,5);
  if(zipA&&zipB&&zipA!==zipB)return false;
  const sameCity = !!a.city && !!b.city && norm(a.city) === norm(b.city);
  const samePostcode = !!zipA && zipA===zipB;
  if(!a.location||!b.location){
    return samePostcode||(sameCity&&(!stateA||!stateB||stateA===stateB));
  }
  const distance = distanceMeters(a.location, b.location);
  const maximumDistance=samePostcode?2500:sameCity?1000:(!a.city||!b.city)?500:250;
  return distance<=maximumDistance;
}
function mergeCourseRecords(existing:Course,candidate:Course):Course{
  const existingScore=existing.holes.length+existing.tees.length,candidateScore=candidate.holes.length+candidate.tees.length;
  const preferred=candidateScore>existingScore?candidate:existing,other=preferred===existing?candidate:existing;
  const fairwayMapperRecord=[existing,candidate].find(course=>course.osmRef&&/fairwaymapper/i.test(course.source));
  const sources=[...new Set([existing.source,candidate.source].filter(Boolean))];
  return{
    ...other,...preferred,
    city:preferred.city||other.city,
    state:preferred.state||other.state,
    postalCode:preferred.postalCode||other.postalCode,
    address:preferred.address||other.address,
    location:preferred.location??other.location,
    locationSource:preferred.locationSource??other.locationSource,
    osmRef:fairwayMapperRecord?.osmRef??preferred.osmRef??other.osmRef,
    source:sources.join(' · '),
  };
}
function isUSCourse(course: Course): boolean {
  return stateCode(course.state) !== '';
}

export function mergeCourseDirectoryResults(primary: Course[], osm: Course[]): Course[] {
  const base = [...new Map(primary.map(c => [c.id, c])).values()].reduce<Course[]>((rows, candidate) => {
    const duplicateIndex = rows.findIndex(existing => sameIndependentCourse(existing, candidate));
    if (duplicateIndex < 0) rows.push(candidate);
    else {
      const existing = rows[duplicateIndex];
      rows[duplicateIndex] = mergeCourseRecords(existing,candidate);
    }
    return rows;
  }, []);
  const osmRecords = [...new Map(osm.filter(c => c.osmRef).map(c => [`${c.osmRef!.type}/${c.osmRef!.id}`, c])).values()]
    .reduce<Course[]>((rows,candidate)=>{const index=rows.findIndex(existing=>sameIndependentCourse(existing,candidate));if(index<0)rows.push(candidate);else rows[index]=mergeCourseRecords(rows[index],candidate);return rows;},[]);
  const consumed = new Set<string>();
  const merged = base.map(course => {
    if (course.osmRef) {
      const exact = osmRecords.find(c => sameIndependentCourse(course, c));
      if (exact) consumed.add(exact.id);
      return exact?mergeCourseRecords(course,exact):course;
    }
    const matches = osmRecords.filter(c => !consumed.has(c.id) && sameIndependentCourse(course, c));
    if (matches.length !== 1) return course;
    consumed.add(matches[0].id);
    return mergeCourseRecords(course,matches[0]);
  });
  return [...merged, ...osmRecords.filter(c => !consumed.has(c.id))];
}

export type STRACKADirectoryCandidate = Pick<Course, 'id' | 'name' | 'city' | 'state' | 'location' | 'osmRef'>;
export type CourseAssociation = { status: 'matched'; candidate: STRACKADirectoryCandidate; method: 'osm-id' | 'name-locality-coordinate' } | { status: 'ambiguous' | 'unmatched' };
export function matchSTRACKACourse(course: Course, candidates: STRACKADirectoryCandidate[]): CourseAssociation {
  const exact = course.osmRef ? candidates.filter(c => c.osmRef?.type === course.osmRef!.type && c.osmRef?.id === course.osmRef!.id) : [];
  if (exact.length === 1) return { status: 'matched', candidate: exact[0], method: 'osm-id' };
  if (exact.length > 1) return { status: 'ambiguous' };
  if (!course.location || !course.city || !course.state) return { status: 'unmatched' };
  const matches = candidates.filter(c => c.location && c.city && c.state && norm(c.name) === norm(course.name) && norm(c.city) === norm(course.city) && stateCode(c.state) !== '' && stateCode(c.state) === stateCode(course.state) && distanceMeters(c.location, course.location!) <= 500);
  if (matches.length === 1) return { status: 'matched', candidate: matches[0], method: 'name-locality-coordinate' };
  return { status: matches.length ? 'ambiguous' : 'unmatched' };
}

export class CourseDirectoryProvider implements CourseProvider {
  private primary: OpenGolfProvider;
  private fetcher: typeof fetch;
  private cooldownUntil = 0;
  private cache = new Map<string, { at: number; courses: Course[] }>();
  constructor(primary = new OpenGolfProvider(), fetcher: typeof fetch = fetch) { this.primary = primary; this.fetcher = fetcher; }
  private async nearby(input: DirectorySearchInput, signal?: AbortSignal): Promise<{ courses: Course[]; note: string }> {
    if (!input.near) return { courses: [], note: '' };
    const point = input.near;
    if (!isUSSearchPoint(point)) return { courses: [], note: 'Nearby course directory is available for US locations.' };
    // The OSM response is filtered by query fields after retrieval, so those
    // fields must participate in the cache key to prevent a previous broad
    // search from leaking into a later narrowed search (or vice versa).
    const radiusMiles = input.radiusMiles ?? 25;
    if (!supportedRadii.has(radiusMiles)) throw new ProviderError('Nearby search radius must be 5, 10, 25 or 50 miles.');
    const radiusM = radiusMiles * 1609.344;
    const key = [searchPointKey(point), radiusMiles, stateCode(input.state ?? ''), norm(input.city ?? ''), norm(input.name ?? '')].join('|'), cached = this.cache.get(key);
    if (cached && Date.now() - cached.at < OSM_CACHE_MS) return { courses: cached.courses, note: 'OSM nearby results · cached for 15 minutes.' };
    if (Date.now() < this.cooldownUntil) return { courses: [], note: 'OSM nearby search is cooling down; OpenGolfAPI results remain available.' };
    this.cooldownUntil = Date.now() + OSM_COOLDOWN_MS;
    const controller = new AbortController(), abort = () => controller.abort();
    if (signal?.aborted) abort(); signal?.addEventListener('abort', abort);
    const timer = setTimeout(abort, 25_000);
    try {
      const response = await this.fetcher(OSM_DIRECTORY_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'X-Requested-With': 'Soulanova-SoulGolf/0.5.4' }, body: new URLSearchParams({ data: nearbyCourseDirectoryQuery(point, radiusM) }).toString(), signal: controller.signal });
      if (!response.ok) throw new ProviderError(`OpenStreetMap nearby directory unavailable (HTTP ${response.status}).`);
      const length = Number(response.headers.get('content-length'));
      if (length > 2_500_000) throw new ProviderError('OpenStreetMap nearby directory response exceeds the safe size limit.');
      const rawText = await response.text();
      if (new TextEncoder().encode(rawText).length > 2_500_000) throw new ProviderError('OpenStreetMap nearby directory response exceeds the safe size limit.');
      const normalized = normalizeOSMCourseDirectory(JSON.parse(rawText), input);
      this.cache.set(key, { at: Date.now(), courses: normalized.courses });
      if (this.cache.size > 24) this.cache.delete(this.cache.keys().next().value!);
      return { courses: normalized.courses, note: `OpenStreetMap contributors · ODbL 1.0. ${normalized.truncated ? 'Nearby results reached the 500-record page limit; refine by name or city.' : 'Nearby layout identities are retained separately.'}` };
    } catch (error) {
      if (controller.signal.aborted) return { courses: [], note: signal?.aborted ? '' : 'OSM nearby search timed out; OpenGolfAPI results remain available.' };
      return { courses: [], note: error instanceof Error ? `${error.message} OpenGolfAPI results remain available.` : 'OSM nearby search failed; OpenGolfAPI results remain available.' };
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
  }
  async search(input: DirectorySearchInput, signal?: AbortSignal,
    fallback?: () => Promise<readonly Course[]>): Promise<SearchResult> {
    // Nearby discovery needs both verified public sources, but neither depends
    // on the other. Start OSM enrichment alongside OpenGolf; do not make the
    // member wait on a slow enrichment response after the primary results are
    // already usable and have provider-supplied coordinates.
    if (input.near) {
      const osmPromise = fallback ? undefined : this.nearby(input, signal);
      let primary: SearchResult;
      try { primary = await this.primary.search(input, signal); }
      catch (error) {
        if (signal?.aborted) throw error;
        const backup = await fallback?.();
        if (signal?.aborted) throw error;
        if (backup?.length) return {courses:[...backup],total:backup.length,note:'OpenGolfAPI search is unavailable. Showing nearby courses from Golfbert.'};
        const osm = await (osmPromise ?? this.nearby(input, signal));
        if (osm.courses.length) return { courses: osm.courses, total: osm.courses.length, note: `Live provider search unavailable. Showing OpenStreetMap course identities. ${osm.note}` };
        throw error;
      }
      if (signal?.aborted) throw new ProviderError('Nearby course search cancelled.');
      if (primary.total === 0 && !primary.courses.length) {
        const backup = await fallback?.();
        if (signal?.aborted) throw new ProviderError('Nearby course search cancelled.');
        if (backup?.length) return {courses:[...backup],total:backup.length,note:'Showing nearby courses from Golfbert.'};
      }
      let enrichmentTimer: ReturnType<typeof setTimeout> | undefined;
      const osm = await Promise.race([
        osmPromise ?? this.nearby(input,signal),
        new Promise<null>(resolve => { enrichmentTimer = setTimeout(() => resolve(null), 600); }),
      ]);
      if (enrichmentTimer !== undefined) clearTimeout(enrichmentTimer);
      if (osm) {
        const courses = mergeCourseDirectoryResults(primary.courses.filter(isUSCourse), osm.courses);
        const near = courses.filter(c => !c.location || distanceMeters(c.location, input.near!) <= radiusMeters(input));
        return { ...primary, courses: near, total: Math.max(primary.total, near.length), note: [primary.note, osm.note].filter(Boolean).join(' ') };
      }
      const courses = [...new Map(primary.courses.filter(isUSCourse).map(c => [c.id, c])).values()];
      return { ...primary, courses, note: [primary.note, 'OpenStreetMap layout enrichment is continuing; listed distances use OpenGolfAPI coordinates.'].filter(Boolean).join(' ') };
    }
    let primary: SearchResult;
    try { primary = await this.primary.search(input, signal); }
    catch (error) {
      throw error;
    }
    const courses = [...new Map(primary.courses.filter(isUSCourse).map(c => [c.id, c])).values()];
    const note = input.state ? primary.note : [primary.note, 'Showing US-state records from the current name-search page; narrow by state for complete statewide results.'].filter(Boolean).join(' ');
    return { ...primary, courses, note };
  }
  detail(id: string, signal?: AbortSignal): Promise<Course> {
    if (id.startsWith('osm:')) return Promise.reject(new ProviderError('This OpenStreetMap-only layout has no OpenGolfAPI scorecard. Course identity and location are available; par and tee data remain unavailable until a provider match is verified.'));
    return this.primary.detail(id, signal);
  }
  holeFeatures(courseId: string, hole: number, signal?: AbortSignal) { return courseId.startsWith('osm:') ? Promise.resolve([]) : this.primary.holeFeatures(courseId, hole, signal); }
  scorecard(course: Course, signal?: AbortSignal) {
    if (course.id.startsWith('osm:')) return Promise.resolve({ ...course, factsNote: 'No independently verified scorecard association is available for this layout.' });
    return this.primary.scorecard(course, signal);
  }
}
