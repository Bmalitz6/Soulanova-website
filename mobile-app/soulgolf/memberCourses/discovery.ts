import {ZippopotamusProvider} from '../canonical/src/data/zip';
import type {TeeCourseDiscoveryProvider,TeeFilters,DiscoveryResult} from '../canonical/src/domain/teeTimes/types';
import type {GPSHost} from '../outlinesV1/nativeClient';
export interface NativeDiscoveryBridge{gpsCourseDiscover(config:{memberId:string;accessToken:string;query:unknown}):Promise<{schemaVersion:string;credits:number;identitySource:string;courses:readonly {publicId:string;name:string;city?:string;state?:string;countryCode?:string;postalCode?:string}[]}>;}
// Uses provider-issued publicId, not a guessed OpenGolfAPI/name association. No work until member taps search.
export function createNativeMemberDiscovery(bridge:NativeDiscoveryBridge,host:GPSHost,zip:Pick<ZippopotamusProvider,'lookup'>=new ZippopotamusProvider()):TeeCourseDiscoveryProvider{
 const search=async(filters:TeeFilters,signal?:AbortSignal,origin?:{latitude:number;longitude:number}):Promise<DiscoveryResult>=>{
  const check=()=>{if(signal?.aborted||host.currentMember()!==host.memberId||!host.foreground())throw Error('Course search cancelled or member session changed.');};check();await host.verifyMember();check();const token=await host.accessToken();if(!token)throw Error('Sign in to search courses.');
  if(!origin&&/^\d{5}$/.test(filters.location.trim()))origin=(await zip.lookup(filters.location.trim(),signal)).location;check();
  const keywords=[filters.courseName,origin?'':filters.location].filter(Boolean).join(' ').trim();if(!origin&&keywords.length<2)throw Error('Enter a city, ZIP or course name.');
  const r=await bridge.gpsCourseDiscover({memberId:host.memberId,accessToken:token,query:{...(keywords?{keywords}:{}),...(origin?{gpsCoordinate:origin}:{})}});await host.verifyMember();check();
  if(r.schemaVersion!=='soulgolf.course-discovery.v1'||r.credits!==0||r.identitySource!=='STRACKA-free-discovery'||!Array.isArray(r.courses)||r.courses.length>10)throw Error('Verified no-cost course search is unavailable.');
  return{courses:r.courses.filter(c=>/^[A-Za-z0-9_-]{1,150}$/.test(c.publicId)&&typeof c.name==='string'&&c.name.trim().length>0&&c.name.length<=160).map(c=>({key:'stracka:'+c.publicId,name:c.name,city:c.city??'',state:c.state??'',countryCode:c.countryCode,zip:c.postalCode,source:'course-api',course:{id:c.publicId,name:c.name,city:c.city??'',state:c.state??'',countryCode:c.countryCode,postalCode:c.postalCode,source:'STRACKA-free-discovery',demo:false,holes:[],tees:[]}})),note:'Course identities supplied by STRACKA no-cost discovery. This response has no verified course coordinates: distances and radius filtering are unavailable. Map coverage is verified separately when selected.'};
 };
 return{id:'STRACKA-free-discovery',directory:()=>({courses:[],note:'Search by location, city or ZIP.'}),search:(f,s)=>search(f,s),searchNearby:(f,o,s)=>search(f,s,o)};
}
