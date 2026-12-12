import type {Frame,Point} from './domain.ts';
import {tapPoint} from './domain.ts';
import {fixIssue} from '../golf.ts';
import type {Fix} from '../types.ts';
export function imageFit(width:number,height:number,v:Frame){const scale=Math.min(width/v.width,height/v.height);return{width:v.width*scale,height:v.height*scale,left:(width-v.width*scale)/2,top:(height-v.height*scale)/2,scale};}
export function fittedTap(p:Point,width:number,height:number,v:Frame){if(![p.x,p.y,width,height,v.width,v.height].every(Number.isFinite)||width<=0||height<=0||v.width<=0||v.height<=0)return null;const f=imageFit(width,height,v);const x=p.x-f.left,y=p.y-f.top;if(x<0||y<0||x>f.width||y>f.height)return null;return tapPoint(x,y,f.width,f.height,v);}
export function mapHeight(availableHeight:number){return Math.max(180,Math.min(380,availableHeight*.46));}
export function locationMessage(fix:Fix|null,active:boolean,error:string,now:number){if(error)return 'Location unavailable — check Settings';if(!active)return 'Location unavailable — retry';if(!fix)return 'Getting GPS location';if(now-fix.timestamp>15000)return 'Location outdated — retry';if(fixIssue(fix,now))return 'GPS unreliable — move into open sky';return 'GPS ready';}

// Rounded telemetry only; invalid observations never become reassuring numeric labels.
export function gpsReadout(fix:Fix|null,active:boolean,error:string,now:number){
 const status=locationMessage(fix,active,error,now);
 if(!fix)return status;
 const accuracy=fix.accuracy!==null&&Number.isFinite(fix.accuracy)&&fix.accuracy>=0?`±${Math.round(fix.accuracy)} m`:'accuracy unavailable';
 const age=Number.isFinite(now)&&Number.isFinite(fix.timestamp)&&fix.timestamp<=now+2000?`${Math.max(0,Math.round((now-fix.timestamp)/1000))} s old`:'age unavailable';
 return `${status} · ${accuracy} · ${age}`;
}
