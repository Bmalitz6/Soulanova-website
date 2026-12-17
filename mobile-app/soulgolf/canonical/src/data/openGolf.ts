import {classifyCourseAccess} from './teeTimes/courseAccess';
import type {AccessClassifiedCourse} from './teeTimes/courseAccess';
import { mergeCourseFacts, teeKey } from './courseFacts.ts';
import type { Course, CourseProvider, Feature, Geometry, Hole, SearchInput, SearchResult, Tee } from '../domain/types.ts';
import { validCoordinate } from '../domain/golf.ts';
import { identityName } from './courseIdentity.ts';
import { locateUSCity } from './place.ts';
type Obj = Record<string, unknown>;
const object = (v: unknown): Obj => v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {};
const text = (v: unknown) => typeof v === 'string' ? v : '';
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : undefined;
const array = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const holeNumber = (v: unknown) => num(v) ?? (typeof v === 'string' && /^(?:[1-9]|[12]\d|3[0-6])$/.test(v) ? Number(v) : undefined);
export const publicCourseId=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const openGolfAttribution='© OpenStreetMap contributors (ODbL 1.0) via OpenGolfAPI';
export const isPuttingCourse=(name:string)=>/\bputting course\b/i.test(name);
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
    const declaredCourseIds = [f.course_id, p.course_id].filter(value => value !== undefined);
    if (courseId && declaredCourseIds.some(value => value !== courseId)) return [];
    const anchors = [f.hole_number, p.hole, p.hole_number, p.ref].filter(value => value != null);
    if (!anchors.length || anchors.some(value => holeNumber(value) !== hole) || !geometryValid(g)) return [];
    const layer = text(p.layer);
    if (layer && !['osm', 'coarse', 'free'].includes(layer.toLowerCase())) return [];
    // The public endpoint returns OSM records with identity and licensing at the top level.
    const flat = f.feature_type !== undefined;
    if (flat && (!courseId || f.course_id !== courseId || f.source !== 'osm' ||
      !['odbl', 'odbl-1.0'].includes(text(f.license).toLowerCase()))) return [];
    const kind = flat ? text(f.feature_type) : text(p.golf) || text(p.feature_type) || text(p.type);
    return [{type:'Feature' as const, geometry:g as Geometry, properties:{
      sourceId: (typeof f.id === 'string' || (typeof f.id === 'number' && Number.isSafeInteger(f.id))) ? `OpenGolfAPI feature/${f.id}` : undefined,
      kind: kind === 'hole_line' ? 'hole' : kind || 'mapped feature', hole,
      source:'OpenGolfAPI / OpenStreetMap (coarse)', license:'ODbL-1.0',
    }}];
  });
}
export class OpenGolfProvider implements CourseProvider {
  readonly publicDiscovery = true;
  private searchRetryAt = 0;
  private cooldown = 0;
  private fetcher: typeof fetch;
  private base: string;
  private searches = new Map<string, {result: SearchResult; expiresAt: number}>();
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
        const retry = response.headers.get('retry-after') ?? response.headers.get('x-ratelimit-reset');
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
    if (input.state && !/^[A-Z]{2}$/i.test(input.state.trim())) throw new ProviderError('State must be a two-letter US code.');
    if (!input.name?.trim() && !input.city?.trim() && !input.state?.trim() && !input.near) throw new ProviderError('Enter a course name, city and state, or use nearby.');
    if (signal?.aborted) throw new ProviderError('Search cancelled.');
    const params = new URLSearchParams({ limit: '100', offset: String(input.offset ?? 0) });
    const name = input.name?.trim();
    if (name) params.set('q', name);
    const state=input.state?.trim().toUpperCase()||undefined;
    const place=input.city?.trim()&&!input.near?await locateUSCity(input.city,state,this.fetcher,signal):undefined;
    const region=place?.state??state;
    const center=input.near??place?.location;
    if(region)params.set('state',region);
    if (center) {
      if (!validCoordinate(center)) throw new ProviderError('Invalid nearby location.');
      params.set('lat', String(center.latitude)); params.set('lng', String(center.longitude)); const radius = input.radiusMiles ?? 25;
      if (![5,10,25,50].includes(radius)) throw new ProviderError('Choose a supported search radius.');
      params.set('radius_mi', String(radius));
    }
    const searchKey = JSON.stringify([name, input.city?.trim(), params.toString()]);
    const cached = this.searches.get(searchKey);
    if (cached && Date.now() < cached.expiresAt) return cached.result;
    if (Date.now() < this.cooldown) throw new ProviderError('OpenGolfAPI is at its request limit. Try again after the provider resets.',429,this.cooldown);
    if (Date.now() < this.searchRetryAt) throw new ProviderError('OpenGolfAPI live discovery is temporarily unavailable.',503,this.searchRetryAt);
    const normalizedName = name?.normalize('NFKD').replace(/\p{M}/gu, '');
    const abbreviatedName = normalizedName?.replace(/\s+(?:golf(?:\s+(?:and|&))?\s+country club|golf(?: club| course)?|country club)$/i, '');
    const alias = abbreviatedName && abbreviatedName.split(/\s+/).length > 1 ? abbreviatedName : normalizedName;
    let raw:Obj;
    let usedAlias:string|undefined;
    try {
      raw=object(await this.get('/api/v1/courses/search?' + params,signal,4000));
      if (alias && alias!==name && Array.isArray(raw.courses) && raw.courses.length===0 &&
        (num(raw.total)??0)===0 && !signal?.aborted) {
        // The directory can match a short club name even when its full name
        // contains an extra facility word or excludes a diacritic.
        params.set('q', alias);
        raw=object(await this.get('/api/v1/courses/search?' + params,signal,4000));
        usedAlias=alias;
      }
    } catch(error) {
      if (!signal?.aborted && error instanceof ProviderError &&
          (error.status >= 500 || error.status === 408 || error.status === 0)) this.searchRetryAt = Date.now() + 30000;
      throw error;
    }
    if (!Array.isArray(raw.courses)) throw new ProviderError('Search returned an unsupported format.');
    const parsed = raw.courses.map(normalizeCourse).map(c => input.near ? { ...c, discoveryOrigin: input.near } : c);
    const city = input.city?.trim();
    const requiredName = usedAlias ? identityName(usedAlias) : '';
    const courses = parsed.filter(c =>
      (!city || identityName(c.city)===identityName(city)) &&
      (!(city || requiredName) || !region || c.state.toUpperCase()===region) &&
      (!requiredName || identityName(c.name).includes(requiredName)));
    const total = num(raw.total) ?? parsed.length, offset = input.offset ?? 0;
    const result = { courses, total, nextOffset: parsed.length && offset + parsed.length < total ? offset + parsed.length : undefined, note: input.city?.trim() ? 'Showing courses listed in the selected city. Load more to check the next page.' : undefined };
    if (courses.length) {
      this.searches.delete(searchKey);
      this.searches.set(searchKey, {result, expiresAt: Date.now()+300_000});
      if (this.searches.size > 30) this.searches.delete(this.searches.keys().next().value!);
    }
    return result;
  }
  async detail(id: string, signal?: AbortSignal) {
    const raw = object(await this.get('/api/v1/courses/' + encodeURIComponent(id), signal));
    return normalizeCourse(raw.course ? { ...raw, ...object(raw.course) } : raw);
  }
  async detailForSavedCourse(saved:Pick<Course,'name'|'city'|'state'>&{key:string;zip?:string},signal?:AbortSignal) {
    const id=saved.key.startsWith('course:')?saved.key.slice(7):'';
    if(!publicCourseId.test(id)||!saved.city.trim()||!saved.state.trim())return null;
    const result=await this.detail(id,signal);
    return result.id===id&&identityName(result.name)===identityName(saved.name)&&
      identityName(result.city)===identityName(saved.city)&&identityName(result.state)===identityName(saved.state)&&
      (!saved.zip||!result.postalCode||saved.zip.slice(0,5)===result.postalCode.slice(0,5))?result:null;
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
  /** Use the exact public record and retain published pars when hole yardage is absent. */
  async playableScorecard(course:Course,signal?:AbortSignal,onHoles?:(holes:readonly Hole[])=>void) {
    if(course.demo||!course.source.startsWith('OpenGolfAPI / ')||
      !publicCourseId.test(course.id))return null;
    const {holes:rawHoles,tees}=await this.scorecardRows(course.id,signal);
    const putting=isPuttingCourse(course.name);
    const declared=!putting&&(course.holeCount===9||course.holeCount===18)?course.holeCount:undefined;
    let cardRows=rawHoles;
    // Extra rows can be placeholders. Keep the declared card only when the
    // extra rows have no tee yardages or stroke indexes, and the tees reconcile.
    if(declared!==undefined&&rawHoles.length>declared){
      const numbered=rawHoles.map(row=>{
        const hole=object(row);
        return {row,hole,number:holeNumber(hole.hole_number??hole.hole??hole.number)??0};
      });
      if(numbered.some(({number,hole})=>!Number.isInteger(number)||number<1||(number>declared&&(
        Object.keys(object(hole.tee_yardages)).length>0||Object.keys(object(hole.yardages)).length>0||
        hole.stroke_index!=null||hole.handicap_index!=null))))return null;
      cardRows=numbered.filter(({number})=>number<=declared).map(({row})=>row);
      if(cardRows.length!==declared)return null;
    }
    const trimmed=cardRows!==rawHoles;
    if(![9,18].includes(cardRows.length))return null;
    const normalized=normalizeCourse({id:course.id,course_name:course.name,holes:cardRows}).holes;
    if(normalized.length!==cardRows.length||normalized.some((hole,index)=>hole.number!==index+1))return null;
    if(putting){
      onHoles?.(normalized.map(({number})=>({number,features:[]})));
      return null;
    }
    // Some layouts retain the odd or even allocation of an 18-hole pairing.
    const ranks=normalized.map(hole=>hole.strokeIndex);
    const pairedNineRanks=normalized.length===9&&new Set(ranks).size===9&&
      ranks.every(rank=>rank!==undefined&&rank%2===(ranks[0]??0)%2);
    const holes=pairedNineRanks?normalized.map(hole=>({...hole,strokeIndex:Math.ceil(hole.strokeIndex!/2)})):normalized;
    const validPars=holes.every(hole=>hole.par!==undefined);
    const totalPar=holes.reduce((sum,hole)=>sum+(hole.par??0),0);
    if(!tees.length||!validPars){
      if(!trimmed)onHoles?.(holes);
      return null;
    }
    const hasHoleYardage=holes.some(hole=>Object.keys(hole.teeYardages??{}).length>0);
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
      if(yards?options.some(option=>option.some((yard,index)=>yard!==yards[index])):
        hasHoleYardage||num(row.par)!==totalPar)return [];
      return [{name,group,totalYards:total,courseRating:num(row.course_rating)??null,slopeRating:num(row.slope)??null,
        holes:holes.map((hole,index)=>({number:hole.number,par:hole.par!,yards:yards?.[index],
          handicap:hole.strokeIndex??null}))}];
    });
    const uniqueCards=cards.filter(card=>cards.filter(other=>teeKey(other.name)===teeKey(card.name)&&
      other.group===card.group).length===1);
    if(trimmed){
      const corroborated=new Set(uniqueCards.filter(card=>card.holes.every(hole=>hole.yards!==undefined))
        .map(card=>card.holes.map(hole=>hole.yards).join(',')));
      if(corroborated.size<2)return null;
    }
    const teePars=tees.map(row=>num(object(row).par)).filter((par):par is number=>par!==undefined);
    // A card with no matching tee columns and conflicting total par can be
    // another nine from the same facility. Withhold those per-hole facts.
    if(uniqueCards.length||!teePars.length||teePars.includes(totalPar))onHoles?.(holes);
    else if(holes.length===declared)onHoles?.(holes.map(({number})=>({number,features:[]})));
    if(!uniqueCards.length)return null;
    // Independently published hole columns can corroborate map order even when
    // a provider's tee total conflicts. Only the reconciled cards above score rounds.
    const mapTees=Object.keys(holes[0].teeYardages??{}).slice(0,24).map(key=>({holes:holes.map(hole=>({
      number:hole.number,par:hole.par!,yards:hole.teeYardages?.[key],
    }))}));
    return {provider:'OpenGolfAPI',id:course.id,tees:uniqueCards,location:course.location,mapTees:mapTees.length?mapTees:undefined};
  }
  async holeFeatures(courseId: string, hole: number, signal?: AbortSignal) {
    const params = new URLSearchParams({ course: courseId, hole: String(hole) });
    return normalizeFeatures(await this.get('/api/v1/features?' + params, signal, 6500), hole, courseId);
  }
}
