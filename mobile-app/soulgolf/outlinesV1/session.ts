import type {HoleOutlinesV1} from './contract';
import {freezeDeep,normalizeOutlines,reviewValid,type HostReview} from './adapter';
import {fail} from './decode';
import {verifyEnvelope} from './envelope';
export type ClearReason='expiry'|'background'|'logout'|'account-switch'|'revoked'|'end-round'|'host-change'|'clock'|'disposed'|'invalid-input'|'status-expired'|'status-unavailable';
// Context must be supplied by the authenticated native host, never by the response body.
export function createOutlineSession(readVerifiedHost:()=>HostReview|null,now=Date.now){
 let value:HoleOutlinesV1|null=null,binding='',last=now(),disposed=false,timer:ReturnType<typeof setTimeout>|undefined,revision=0;
 const listeners=new Set<()=>void>();let reason:ClearReason|null=null;
 const notify=()=>{for(const f of listeners)f();};
 const clear=(why:ClearReason,emit=true)=>{if(timer)clearTimeout(timer);timer=undefined;value=null;binding='';reason=why;revision++;if(emit)notify();};
 const context=()=>{const time=now();if(!Number.isSafeInteger(time)||time<last){clear('clock',false);return null;}last=time;if(disposed)return null;let h:HostReview|null;try{h=readVerifiedHost();}catch{h=null;}return h&&reviewValid(h,time)?h:null;};
 const read=()=>{const h=context();if(value&&(!h||JSON.stringify(h)!==binding||value.source.displayUntil<=last))clear(value.source.displayUntil<=last?'expiry':'host-change',false);return value;};
 return{
  subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};},read,
  accept(bytes:Uint8Array,envelope?:unknown){const h=context();if(!h){clear('host-change');return false;}const snapshot=freezeDeep(JSON.parse(JSON.stringify(h)) as HostReview),key=JSON.stringify(snapshot),start=revision;let next:HoleOutlinesV1;
   try{if(snapshot.sourceClass==='STRACKA_INTERNAL')verifyEnvelope(envelope,snapshot,last);next=normalizeOutlines(bytes,snapshot,last);}catch{clear('invalid-input');return false;}
   const current=context();if(!current||start!==revision||JSON.stringify(current)!==key||next.source.displayUntil<=last){clear('host-change');return false;}
   if(timer)clearTimeout(timer);value=next;binding=key;reason=null;revision++;timer=setTimeout(()=>clear('expiry'),Math.min(2147483647,Math.max(0,next.source.displayUntil-last)));notify();return true;
  },
  clear:(why:ClearReason='end-round')=>clear(why),diagnostic:()=>{read();return{state:value?'available':'unavailable',reason};},
  dispose(){disposed=true;clear('disposed');listeners.clear();},
 };
}
export type OutlineSession=ReturnType<typeof createOutlineSession>;
export function sourceStrokeFrame(session:OutlineSession,width:number,height:number){
 const dto=session.read();if(!dto)return null;
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<80||width>2000||height<80||height>2000)return fail('VIEWPORT_LIMIT');
 const points=dto.outlines.flatMap(c=>c.points);let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
 for(const p of points){west=Math.min(west,p.longitude);east=Math.max(east,p.longitude);south=Math.min(south,p.latitude);north=Math.max(north,p.latitude);}
 // Diagnostic north-up equirectangular display only; not measured navigation or a verified CRS claim.
 const factor=Math.cos((south+north)/2*Math.PI/180),dx=(east-west)*factor,dy=north-south;
 const scale=Math.min((width-32)/Math.max(dx,1e-12),(height-32)/Math.max(dy,1e-12));
 return{label:dto.sourceClass==='SCHEMA_FIXTURE'?'SYNTHETIC FIXTURE · SOURCE OUTLINES':'STRACKA · CANDIDATE SOURCE OUTLINES',hole:dto.selection.holeNumber,attribution:dto.source.attribution,strokes:dto.outlines.map(chain=>({key:chain.sourceItemIndex+':'+chain.sourceShapeIndex,kind:chain.sourceType,fill:'none' as const,points:chain.points.map(p=>[width/2+(p.longitude-(east+west)/2)*factor*scale,height/2- (p.latitude-(north+south)/2)*scale] as const)}))};
}
