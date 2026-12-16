import {classifyCourseAccess} from './teeTimes/courseAccess';
import type {AccessClassifiedCourse} from './teeTimes/courseAccess';
import { mergeCourseFacts, teeKey } from './courseFacts.ts';
import type { Course, CourseProvider, Feature, Geometry, Hole, SearchInput, SearchResult, Tee } from '../domain/types.ts';
import { validCoordinate } from '../domain/golf.ts';
type Obj = Record<string, unknown>;
const object = (v: unknown): Obj => v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {};
const text = (v: unknown) => typeof v === 'string' ? v : '';
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : undefined;
const array = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const holeNumber = (v: unknown) => num(v) ?? (typeof v === 'string' && /^(?:[1-9]|[12]\d|3[0-6])$/.test(v) ? Number(v) : undefined);
export const openGolfAttribution='© OpenStreetMap contributors (ODbL 1.0) via OpenGolfAPI';
export class ProviderError extends Error {
  status: number;
  retryAt?: number;
  constructor(message: string, status = 0, retryAt?: number) { super(message); this.name = 'ProviderError'; this.status = status; this.retryAt = retryAt; }
}
export function normalizeCourse(raw: unknown): AccessClassifiedCourse {
  const c = object(raw);
  if (!text(c.id) || !(text(c.course_name) || text(c.name))) throw new ProviderError('Course data has an unsupported format.');
  const coordinateNumber = (value: unknown) => typeof value === 'number' ? value : typeof value === 'string' && /^[-+]?\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : NaN;
  const nested = object(c.location);
  const coordinatePairs = [[c.latitude, c.longitude], [c.lat, c.lng ?? c.lon], [nested.latitude, nested.longitude], [nested.lat, nested.lng ?? nested.lon]].map(([lat, lng]) => ({ latitude: coordinateNumber(lat), longitude: coordinateNumber(lng) }));
  const g = object(c.geometry);
  if (g.type === 'Point' && Array.isArray(g.coordinates) && (!c.crs || c.crs === 'EPSG:4326')) coordinatePairs.push({ latitude: coordinateNumber(g.coordinates[1]), longitude: coordinateNumber(g.coordinates[0]) });
  const location = coordinatePairs.find(validCoordinate);
  const addressObject = object(c.address);
  const address = text(c.address) || text(c.street_address) || [text(addressObject.house_number), text(addressObject.road ?? addressObject.street)].filter(Boolean).join(' ');
  const osmType = text(c.osm_type), osmId = coordinateNumber(c.osm_id);
  const osmRef: Course['osmRef'] = ['node', 'way', 'relation'].includes(osmType) && Number.isSafeInteger(osmId) && osmId > 0 ? { type: osmType as 'node' | 'way' | 'relation', id: osmId } : undefined;
  const count = num(c.hole_count) ?? num(c.num_holes) ?? num(c.number_of_holes) ?? num(c.holes);
  const holes: Hole[] = (array(c.holes).length ? array(c.holes) : array(c.scorecard)).flatMap(rawHole => {
    const h = object(rawHole), number = num(h.hole_number) ?? num(h.hole) ?? num(h.number);
    if (!Number.isInteger(number) || number! < 1 || number! > 36) return [];
    const par = num(h.par);
    const stroke = num(h.stroke_index) ?? num(h.handicap_index);
    // Per-hole yardage must be explicitly keyed to the provider tee name, never a tee-set total.
    const teeYardages = Object.fromEntries(Object.entries(object(h.tee_yardages ?? h.yardages)).flatMap(([tee, value]) => { const yards = num(value); return tee.trim() && Number.isInteger(yards) && yards! > 0 && yards! <= 1500 ? [[tee, yards!]] : []; }));
    // No arbitrary green_* fields are promoted to trusted targets. The public schema does not guarantee provenance or accuracy.
    return [{ number: number!, strokeIndex: Number.isInteger(stroke) && stroke! >= 1 && stroke! <= 18 ? stroke : undefined, teeYardages: Object.keys(teeYardages).length ? teeYardages : undefined, par: par && Number.isInteger(par) && par >= 3 && par <= 6 ? par : undefined, features: [] }];
  });
  const tees: Tee[] = array(c.tees).map(v => { const t = object(v); return { name: text(t.tee_name) || text(t.name) || text(t.color) || 'Unnamed tee', yardage: num(t.total_yardage) ?? num(t.yardage), rating: num(t.course_rating) ?? num(t.rating), slope: num(t.slope_rating) ?? num(t.slope) }; });
  return { providerAccess:classifyCourseAccess(c), id: text(c.id), name: text(c.course_name) || text(c.name), city: text(c.city), state: text(c.state), location, locationSource: location ? 'OpenGolfAPI supplied course coordinates' : undefined, address: address || undefined, postalCode: text(c.postal_code) || text(addressObject.postcode) || undefined, website: text(c.website) || undefined, phone: text(c.phone) || undefined, osmRef, holeCount: count && Number.isInteger(count) && count > 0 && count <= 108 ? count : undefined, holes: [...new Map(holes.map(h => [h.number, h])).values()].sort((a, b) => a.number - b.number), tees, source: 'OpenGolfAPI / © OpenStreetMap contributors / ODbL-1.0', demo: false };
}
function geometryValid(g: Obj): g is Obj & Geometry {
  const point = (v: unknown) => Array.isArray(v) && v.length >= 2 && validCoordinate({ longitude: v[0], latitude: v[1] });
  if (g.type === 'Point') return point(g.coordinates);
  if (g.type === 'LineString') return array(g.coordinates).length >= 2 && array(g.coordinates).every(point);
  if (g.type === 'Polygon') return array(g.coordinates).length > 0 && array(g.coordinates).every(r => array(r).length >= 4 && array(r).every(point));
  return false;
}
export function normalizeFeatures(raw: unknown, hole: number, courseId?: string): Feature[] {
  const root = object(raw);
  if (courseId && root.course_id !== undefined && String(root.course_id) !== courseId) return [];
  if (root.crs) { const crs = typeof root.crs === 'string' ? root.crs : text(object(object(root.crs).properties).name); if (!['EPSG:4326', 'OGC:CRS84', 'urn:ogc:def:crs:OGC:1.3:CRS84', 'urn:ogc:def:crs:EPSG::4326'].includes(crs)) return []; }
  return array(root.features).flatMap(v => {
    const f = object(v), p = object(f.properties), g = object(f.geometry);
    if (courseId && p.course_id !== undefined && String(p.course_id) !== courseId) return [];
    const n = holeNumber(p.hole) ?? holeNumber(p.hole_number) ?? holeNumber(p.ref);
    // Require a hole anchor, even on an endpoint filtered by hole; unanchored geometry must not be presented as that hole.
    if (n !== hole || !geometryValid(g)) return [];
    const layer = text(p.layer);
    if (layer && !['osm', 'coarse', 'free'].includes(layer.toLowerCase())) return [];
    return [{ type: 'Feature' as const, geometry: g as Geometry, properties: { sourceId: (typeof f.id === 'string' || (typeof f.id === 'number' && Number.isSafeInteger(f.id))) ? `OpenGolfAPI feature/${f.id}` : undefined, kind: text(p.golf) || text(p.feature_type) || text(p.type) || 'mapped feature', hole, source: 'OpenGolfAPI / OpenStreetMap (coarse)', license: 'ODbL-1.0' } }];
  });
}
export class OpenGolfProvider implements CourseProvider {
  readonly publicDiscovery = true;
  private searchRetryAt = 0;
  private cooldown = 0;
  private fetcher: typeof fetch;
  private base: string;
  private facts = new Map<string,{course:Course;at:number}>();
  constructor(fetcher: typeof fetch = fetch, base = 'https://api.opengolfapi.org') { this.fetcher = fetcher; this.base = base; }
  private async get(path: string, signal?: AbortSignal, timeoutMs=12000): Promise<unknown> {
    if (Date.now() < this.cooldown) throw new ProviderError('OpenGolfAPI rate limit. Wait before trying again.', 429, this.cooldown);
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    if (signal?.aborted) controller.abort();
    signal?.addEventListener('abort', onAbort);
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await this.fetcher(this.base + path, { cache:'no-store', signal: controller.signal, headers: { Accept: 'application/json' } });
      if (response.status === 429) {
        const retry = response.headers.get('retry-after');
        const seconds = retry && /^\d+$/.test(retry) ? Number(retry) : retry ? (Date.parse(retry) - Date.now()) / 1000 : 60;
        this.cooldown = Date.now() + Math.max(1000, Number.isFinite(seconds) ? seconds * 1000 : 60000);
        throw new ProviderError('OpenGolfAPI rate limit. Please wait and retry.', 429, this.cooldown);
      }
      if (response.status >= 500) {let upstream='';try{const body=await response.json();if(typeof body?.error==='string'&&/^error code:\s*522\s*$/.test(body.error))upstream=' / upstream 522';}catch{/* discard untrusted error body */}throw new ProviderError(`OpenGolfAPI is unavailable (HTTP ${response.status}${upstream}). Live discovery could not complete.`,response.status);}
      if (!response.ok) throw new ProviderError(response.status === 404 ? 'Course or geometry is unavailable.' : response.status === 401 || response.status === 403 ? 'This data needs provider access approval. No paid access has been enabled.' : `OpenGolfAPI is unavailable (HTTP ${response.status}). Try again later.`, response.status);
      try{return await response.json();}catch{throw new ProviderError('OpenGolfAPI returned an unreadable response. Try again later.',502);}
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if (signal?.aborted) throw new ProviderError('Search cancelled.');
      if(controller.signal.aborted)throw new ProviderError('OpenGolfAPI search timed out. No results were confirmed. Try again later.',408);
      throw new ProviderError('Cannot reach OpenGolfAPI. No results were confirmed. Check connectivity or try again later.');
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); }
  }
  async search(input: SearchInput & {radiusMiles?:5|10|25|50}, signal?: AbortSignal): Promise<SearchResult> {
    if (input.city?.trim() && !/^[A-Z]{2}$/i.test(input.state?.trim() || '')) throw new ProviderError('Choose a two-letter US state to search by city.');
    if (input.state && !/^[A-Z]{2}$/i.test(input.state.trim())) throw new ProviderError('State must be a two-letter US code.');
    if (!input.name?.trim() && !input.city?.trim() && !input.state?.trim() && !input.near) throw new ProviderError('Enter a course name, city and state, or use nearby.');
    const params = new URLSearchParams({ limit: '100', offset: String(input.offset ?? 0) });
    if (input.name?.trim()) params.set('q', input.name.trim());
    if (input.state?.trim()) params.set('state', input.state.trim().toUpperCase());
    if (input.near) {
      if (!validCoordinate(input.near)) throw new ProviderError('Invalid nearby location.');
      params.set('lat', String(input.near.latitude)); params.set('lng', String(input.near.longitude)); const radius = input.radiusMiles ?? 25;
      if (![5,10,25,50].includes(radius)) throw new ProviderError('Choose a supported search radius.');
      params.set('radius_mi', String(radius));
    }
    // City is not a documented API query. Filter each state/name page honestly, with an explicit Load More affordance.
    if(Date.now()<this.searchRetryAt)throw new ProviderError('OpenGolfAPI live discovery is temporarily unavailable. Known courses remain accessible.',503,this.searchRetryAt);
    let raw:Obj;try{raw=object(await this.get('/api/v1/courses/search?' + params,signal,4000));}catch(error){if(!signal?.aborted&&error instanceof ProviderError&&(error.status>=500||error.status===408||error.status===0))this.searchRetryAt=Date.now()+30000;throw error;}
    if (!Array.isArray(raw.courses)) throw new ProviderError('Search returned an unsupported format.');
    const parsed = raw.courses.map(normalizeCourse).map(c => input.near ? { ...c, discoveryOrigin: input.near } : c);
    const courses = input.city?.trim() ? parsed.filter(c => c.city.toLowerCase().includes(input.city!.trim().toLowerCase())) : parsed;
    const total = num(raw.total) ?? parsed.length, offset = input.offset ?? 0;
    return { courses, total, nextOffset: parsed.length && offset + parsed.length < total ? offset + parsed.length : undefined, note: input.city?.trim() ? 'City filter applies to each page of state results. Load more to search the remaining courses.' : undefined };
  }
  async detail(id: string, signal?: AbortSignal) {
    const raw = object(await this.get('/api/v1/courses/' + encodeURIComponent(id), signal));
    return normalizeCourse(raw.course ? { ...raw, ...object(raw.course) } : raw);
  }
  async scorecard(course: Course, signal?: AbortSignal): Promise<Course> {
    const cached=this.facts.get(course.id);
    if(cached&&Date.now()-cached.at<600000)return mergeCourseFacts(course,cached.course);
    const {holes,tees}=await this.scorecardRows(course.id,signal);
    if(!holes.length&&!tees.length)return {...course,factsNote:'Additional scorecard fields unavailable from provider. Existing facts preserved.'};
    const info=normalizeCourse({id:course.id,course_name:course.name,holes,tees});
    this.facts.delete(course.id);this.facts.set(course.id,{course:info,at:Date.now()});if(this.facts.size>20)this.facts.delete(this.facts.keys().next().value!);
    return mergeCourseFacts(course,info);
  }
  private async scorecardRows(courseId:string,signal?:AbortSignal) {
    const id=encodeURIComponent(courseId);
    const responses=await Promise.allSettled([this.get(`/v1/courses/${id}/holes`,signal),this.get(`/v1/courses/${id}/tees`,signal)]);
    if(signal?.aborted)throw new ProviderError('Scorecard cancelled.');
    let holes:unknown[]=[],tees:unknown[]=[];
    for(let i=0;i<responses.length;i++){const response=responses[i];if(response.status!=='fulfilled')continue;const raw=object(response.value);
      if(raw.course_id!==undefined&&String(raw.course_id)!==courseId)throw new ProviderError('Scorecard course identity mismatch.');
      if(i===0&&Array.isArray(raw.holes)){const numbers=raw.holes.map(v=>holeNumber(object(v).hole_number??object(v).hole??object(v).number));if(new Set(numbers).size!==numbers.length)throw new ProviderError('Ambiguous duplicate scorecard hole records.');if(raw.holes.some(v=>object(v).course_id!==undefined&&String(object(v).course_id)!==courseId))throw new ProviderError('Scorecard course identity mismatch.');holes=raw.holes;}
      if(i===1&&Array.isArray(raw.tees)){if(raw.tees.some(v=>object(v).course_id!==undefined&&String(object(v).course_id)!==courseId))throw new ProviderError('Tee course identity mismatch.');tees=raw.tees;}
    }
    return {holes,tees};
  }
  /** Use the exact selected public record, with contiguous holes and tee totals that reconcile. */
  async completeScorecard(course:Course,signal?:AbortSignal) {
    if(course.demo||!course.source.startsWith('OpenGolfAPI / ')||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(course.id))return null;
    const {holes:rawHoles,tees}=await this.scorecardRows(course.id,signal);
    if(![9,18].includes(rawHoles.length)||!tees.length)return null;
    const {holes}=normalizeCourse({id:course.id,course_name:course.name,holes:rawHoles});
    if(holes.length!==rawHoles.length||holes.some((hole,index)=>hole.number!==index+1||hole.par===undefined))return null;
    const cards=tees.flatMap(value=>{
      const row=object(value),name=text(row.tee_name).trim(),group=text(row.gender).toLowerCase().trim();
      const total=num(row.yardage??row.total_yardage);
      if(!name||!group||!total)return [];
      const keys=new Set([row.tee_key,row.tee_name,row.tee_color].map(value=>teeKey(text(value))).filter(Boolean));
      // Some one-tee cards publish a single unnamed yardage column.
      const columns=Object.keys(holes[0].teeYardages??{});
      if(tees.length===1&&columns.length===1&&holes.every(hole=>Object.keys(hole.teeYardages??{}).length===1)){
        keys.add(teeKey(columns[0]));
      }
      const options=[...keys].flatMap(key=>{
        const yards=holes.map(hole=>{
          const exact=Object.entries(hole.teeYardages??{}).filter(([label])=>teeKey(label)===key);
          return exact.length===1?exact[0][1]:0;
        });
        return yards.every(yard=>yard>0)&&yards.reduce((sum,yard)=>sum+yard,0)===total?[yards]:[];
      });
      const [yards]=options;
      if(!yards||options.some(option=>option.some((yard,index)=>yard!==yards[index])))return [];
      return [{name,group,courseRating:num(row.course_rating)??null,slopeRating:num(row.slope)??null,
        holes:holes.map((hole,index)=>({number:hole.number,par:hole.par!,yards:yards[index],
          handicap:hole.strokeIndex??null}))}];
    });
    const uniqueCards=cards.filter(card=>cards.filter(other=>teeKey(other.name)===teeKey(card.name)&&
      other.group===card.group).length===1);
    return uniqueCards.length ? {provider:'OpenGolfAPI',id:course.id,tees:uniqueCards} : null;
  }
  async holeFeatures(courseId: string, hole: number, signal?: AbortSignal) {
    const params = new URLSearchParams({ course: courseId, hole: String(hole) });
    return normalizeFeatures(await this.get('/api/v1/features?' + params, signal), hole, courseId);
  }
}
