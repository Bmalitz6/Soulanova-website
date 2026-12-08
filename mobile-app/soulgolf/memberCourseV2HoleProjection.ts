import {utf8Bytes} from './outlinesV1/nativeClient';

type ProjectablePoint = Readonly<Record<string, unknown>>;
type ProjectableChain = Readonly<{
  key: string;
  kind: string;
  points: readonly Readonly<{latitude: number; longitude: number}>[];
}>;
type MapperThumbnail = Readonly<{
  courseId: string; scope: 'hole-one'|'course-overview'|'active-hole'; holeNumber?: number|null; sourceSHA256: string;
  fetchedAt: number; expiresAt: number; attribution: string;
  features: readonly Readonly<{type:string;properties:Readonly<Record<string,unknown>>;geometry:Readonly<{type:string;coordinates:unknown}>}>[];
}>;

/** Compact, attributed FairwayMapper geometry for the course-list thumbnail.
 * This is a separate public OSM layer; it is never used as STRACKA scorecard
 * data, a GPS target, or a substitute for the signed licensed hole source. */
function fairwayMapperWatchThumbnail(value: MapperThumbnail|undefined, courseId: string, holeNumber:number, now=Date.now()): Record<string,unknown>|undefined {
  if(!value||value.courseId!==courseId||!['hole-one','course-overview','active-hole'].includes(value.scope)||
    (value.scope==='active-hole'&&value.holeNumber!==holeNumber)||
    !/^[a-f0-9]{64}$/.test(value.sourceSHA256)||!Number.isFinite(value.fetchedAt)||value.fetchedAt>now||
    !Number.isFinite(value.expiresAt)||value.expiresAt<=now||!value.attribution.includes('OpenStreetMap contributors')||
    !value.attribution.includes('ODbL'))return undefined;
  const shapes:{kind:string;closed:boolean;points:{latitude:number;longitude:number}[]}[]=[];
  let total=0;
  const candidates=value.features.filter(feature=>feature.type==='Feature'&&feature.properties.source==='FairwayMapper / OpenStreetMap'&&feature.properties.license==='ODbL-1.0'&&
    (value.scope!=='hole-one'||feature.properties.hole===1)&&(value.scope!=='active-hole'||feature.properties.hole===holeNumber)).slice().sort((a,b)=>{
      const rank=(feature:typeof a)=>({hole:0,fairway:1,green:2,bunker:3,water_hazard:4,water:5,tee:6}[String(feature.properties.kind)]??20);
      return rank(a)-rank(b);
    });
  for(const feature of candidates){
    const kind=String(feature.properties.kind??'unknown');
    const add=(raw:unknown,closed:boolean)=>{
      if(!Array.isArray(raw)||raw.length<(closed?4:2)||raw.length>4096)return;
      const points=raw.map(pair=>Array.isArray(pair)&&pair.length>=2?{longitude:Number(Number(pair[0]).toFixed(6)),latitude:Number(Number(pair[1]).toFixed(6))}:null);
      if(points.some(point=>!point||!Number.isFinite(point.latitude)||Math.abs(point.latitude)>90||!Number.isFinite(point.longitude)||Math.abs(point.longitude)>180))return;
      if(shapes.length>=40||total>=320)return;
      const cap=Math.min(20,320-total);if(cap<(closed?4:2))return;
      const sourcePoints=points as {latitude:number;longitude:number}[];
      const count=Math.min(cap,sourcePoints.length),simplified=Array.from({length:count},(_,index)=>sourcePoints[Math.round(index*(sourcePoints.length-1)/(count-1))]);
      total+=simplified.length;if(total>320)return;
      shapes.push({kind,closed,points:simplified});
    };
    if(feature.geometry.type==='LineString')add(feature.geometry.coordinates,false);
    else if(feature.geometry.type==='Polygon'&&Array.isArray(feature.geometry.coordinates))for(const ring of feature.geometry.coordinates)add(ring,true);
  }
  if(!shapes.length||total>320)return undefined;
  return{courseId,sourceSHA256:value.sourceSHA256,sourceURL:'https://api.fairwaymapper.com/api/interpreter',
    attribution:value.attribution,scope:value.scope,...(value.scope==='active-hole'?{holeNumber}:{}),fetchedAt:value.fetchedAt,expiresAt:value.expiresAt,shapes};
}

export type MemberCourseV2HoleSource = Readonly<{
  publicId?: string;
  courseId?: string | number | null;
  teeId?: string | number | null;
  courseName: string;
  holeId: number | null;
  holeNumber: number;
  displayUntil?: number;
  teeChoices?: readonly Readonly<{id: string | number; name: string}>[];
  par: number | null;
  allocation: number | null;
  cardDistance: number | null;
  tee: ProjectablePoint | null;
  approach: ProjectablePoint | null;
  green: ProjectablePoint | null;
  chains: readonly ProjectableChain[];
}>;

export type MemberCourseV2Selection = Readonly<{
  publicId: string;
  courseId: string;
  teeId: string;
  holeNumber: number;
}>;

/** Keep preparation fail-closed while allowing the restored course map to publish. */
export function memberCourseV2HoleFailure(
  view: MemberCourseV2HoleSource | null,
  selection: MemberCourseV2Selection,
  now: number,
): string | null {
  if (!view) return 'hole_view_not_ready';
  if (view.publicId !== selection.publicId) return 'hole_public_id_mismatch';
  if (String(view.courseId) !== selection.courseId) return 'hole_course_id_mismatch';
  if (String(view.teeId) !== selection.teeId) return 'hole_tee_id_mismatch';
  if (view.holeNumber !== selection.holeNumber) return 'hole_number_mismatch';
  if (!Number.isSafeInteger(view.holeId) || view.holeId === null) return 'hole_id_invalid';
  if (!Number.isFinite(view.displayUntil) || view.displayUntil! <= now) return 'course_data_expired';
  if (!view.teeChoices?.some(choice => String(choice.id) === selection.teeId && !!choice.name)) {
    return 'selected_tee_card_missing';
  }
  return null;
}

/** Poll only local map state; never performs authorization, acquisition, or transport. */
export async function waitForMemberCourseV2Hole(
  read: () => MemberCourseV2HoleSource | null,
  selection: MemberCourseV2Selection,
  isCurrent: () => boolean,
  now: () => number = Date.now,
  pause: (ms: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms)),
): Promise<{view: MemberCourseV2HoleSource; teeName: string; expiresAt: number} | {reason: string}> {
  let reason = 'hole_view_not_ready';
  for (let attempt = 0; attempt < 9; attempt += 1) {
    if (!isCurrent()) return {reason: 'round_or_member_changed'};
    let view: MemberCourseV2HoleSource | null = null;
    try { view = read(); } catch { /* A changing map is treated as not ready. */ }
    reason = memberCourseV2HoleFailure(view, selection, now()) ?? '';
    if (view && !reason) {
      const teeName = view.teeChoices?.find(choice => String(choice.id) === selection.teeId)?.name;
      if (teeName) return {view, teeName, expiresAt: view.displayUntil!};
      reason = 'selected_tee_card_missing';
    }
    if (attempt < 8) await pause(125);
  }
  return {reason: reason || 'hole_view_not_ready'};
}

const watchChainKinds = new Set([
  'HoleBoundry', 'GreenTrace', 'FairwayTrace', 'BunkerTrace',
  'WaterTrace', 'TeeboxTrace', 'CartpathTrace', 'WaterPath',
]);

/** Build the exact hole projection accepted by SoulGolfTransientModule's V2
 * sender. Keep the wire keys aligned with the native references allowlist. */
export function buildMemberCourseV2HoleProjection(
  view: MemberCourseV2HoleSource,
  teeName: string,
  thumbnail?: MapperThumbnail,
): Record<string, unknown> {
  const references: Record<string, ProjectablePoint> = {};
  // Native validates these role names against the signed source record.
  // Keep the wire contract explicit instead of leaking the shorter in-memory
  // CompleteCourseSession field names.
  if (view.tee) references['tee-reference'] = view.tee;
  if (view.approach) references['approach-reference'] = view.approach;
  if (view.green) references['green-reference'] = view.green;

  const result:Record<string,unknown> = {
    courseName: view.courseName,
    teeName,
    holeId: view.holeId,
    holeNumber: view.holeNumber,
    par: view.par,
    handicap: view.allocation,
    publishedDistance: view.cardDistance,
    publishedUnit: 'provider-unconfirmed',
    references,
    chains: view.chains.filter(chain => watchChainKinds.has(chain.kind)).map(chain => ({
      key: chain.key,
      kind: chain.kind,
      points: chain.points.map(point => ({latitude: point.latitude, longitude: point.longitude})),
    })),
  };
  const fairwayMapper=fairwayMapperWatchThumbnail(thumbnail,view.publicId??'',view.holeNumber);
  if(fairwayMapper)result.fairwayMapperThumbnail=fairwayMapper;
  // Leave headroom for Foundation's JSON encoding. Both native endpoints
  // still enforce the exact 48,000-byte limit.
  const fits=()=>utf8Bytes(JSON.stringify(result)).length<=44_000;
  if(!fits()){
    // Keep the verified map of the selected hole ahead of optional provider
    // outlines. Native validation requires the outlines to be omitted as a unit.
    if(thumbnail?.scope!=='active-hole')delete result.fairwayMapperThumbnail;
    if(!fits()){
      result.chains=[];
      result.chainDetail='omitted-size';
      if(fairwayMapper)result.fairwayMapperThumbnail=fairwayMapper;
      if(!fits())delete result.fairwayMapperThumbnail;
    }
  }
  return result;
}
