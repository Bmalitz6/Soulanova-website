// Device RAM only. Host supplies authenticated backend request and owner/account lifecycle.
import {normalizeTransientCourse,reviewTransientGroup} from './transientCourse.ts';import type {TransientCourseApproval} from './transientCourse.ts';
import {normalizeCourseGroupSelection} from './strackaCourseGroup.ts';import type {DocumentedCourseGroup,SelectionReview} from './strackaCourseGroup.ts';import type {Provenance} from './courseLibrary.ts';
export type TransientCourseRecord=ReturnType<typeof normalizeTransientCourse>;
export type TransientRequestScope={executionApproved:true;publicId:string;requestId:string};
export type TransientLoadPlan=TransientCourseApproval&TransientRequestScope&{license:string;attribution:string;coordinateSystem:'EPSG:4326';distanceUnit:'yd'|'m'};
function freezeSource(value:unknown){const stack=[value];let count=0;while(stack.length){const v=stack.pop();if(v!==null&&typeof v==='object'){if(++count>500000)throw Error('Source bound exceeded');Object.freeze(v);for(const child of Object.values(v))stack.push(child);}}return value;}
export class TransientCourseClient{
 private group:DocumentedCourseGroup|null=null;private provenance:Provenance|null=null;private fixture=false;private controller:AbortController|null=null;private attempted=false;private record:TransientCourseRecord|null=null;private raw:unknown=null;private window:{publicId:string;fetchedAt:number;expiresAt:number}|null=null;private timer:ReturnType<typeof setTimeout>|null=null;
 private request:(path:string,options:RequestInit)=>Promise<Response>;private isCurrent:()=>boolean;private now:()=>number;private onClear:()=>void;
 constructor(request:(path:string,options:RequestInit)=>Promise<Response>,isCurrent:()=>boolean,now:()=>number=Date.now,onClear:()=>void=()=>{}){this.request=request;this.isCurrent=isCurrent;this.now=now;this.onClear=onClear;}
 async receiveForLocalReview(scope:TransientRequestScope){
  if(scope?.executionApproved!==true||!this.isCurrent()||this.attempted||!Number.isFinite(this.now())||!/^[A-Za-z0-9_-]{1,150}$/.test(scope.publicId)||!/^[A-Za-z0-9_-]{1,150}$/.test(scope.requestId))throw Error('Separate owner execution approval/current scope required; no request made');
  this.attempted=true;this.clear();const controller=new AbortController();this.controller=controller;const timeout=setTimeout(()=>controller.abort(),35000);
  try{
   const response=await this.request('/course-once',{method:'POST',cache:'no-store',signal:controller.signal,headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({publicId:scope.publicId,requestId:scope.requestId})});
   if(controller.signal.aborted||!response.ok||!this.isCurrent()||!/(?:^|[,\s])no-store(?:[,\s]|$)/i.test(response.headers.get('cache-control')??'')||response.headers.get('x-soulgolf-device-persistence')!=='disabled')throw Error('Unapproved response');
   const fetchedAt=Number(response.headers.get('x-soulgolf-fetched-at')),expiresAt=Number(response.headers.get('x-soulgolf-display-until')),now=this.now();
   if(!response.headers.has('x-soulgolf-fetched-at')||!response.headers.has('x-soulgolf-display-until')||![fetchedAt,expiresAt,now].every(Number.isFinite)||fetchedAt<0||fetchedAt>now||expiresAt<=now||expiresAt<=fetchedAt)throw Error('Invalid source window');
   const text=await response.text();if(controller.signal.aborted||text.length>8*1024*1024||!this.isCurrent()||this.now()>=expiresAt)throw Error('Response unavailable');
   this.raw=freezeSource(JSON.parse(text));this.window={publicId:scope.publicId,fetchedAt,expiresAt};this.timer=setTimeout(()=>this.clear(),Math.min(2147483647,expiresAt-this.now()));
   return{status:'review-required' as const,expiresAt,billingConfirmed:false};
  }catch{this.clear();throw Error('Course delivery failed; no automatic retry. Reconcile the reserved allowance.');}finally{clearTimeout(timeout);if(this.controller===controller)this.controller=null;}
 }
 private active(){if(!this.isCurrent()||!Number.isFinite(this.now())){this.clear();return false;}if(!this.window)return false;if(this.window.expiresAt<=this.now()){this.clear();return false;}return true;}
 // Only an approved owner-local ON-DEVICE review UI may call this. No agent, logs, screenshots or storage.
 reviewLocally<T>(review:(payload:unknown)=>T):T{if(!this.active()||this.raw===null)throw Error('Original device review window unavailable');try{return review(this.raw);}catch{throw Error('Local review unavailable; payload withheld');}}
 approve(plan:TransientLoadPlan){
  if(!this.active()||!this.window||this.raw===null||plan.publicId!==this.window.publicId||plan.executionApproved!==true||plan.coordinateSystem!=='EPSG:4326'||!['yd','m'].includes(plan.distanceUnit)||!plan.license?.trim()||!plan.attribution?.trim())throw Error('Explicit permitted field/unit/CRS approval required');
  const {publicId,fetchedAt,expiresAt}=this.window;
  try{const provenance:Provenance={provider:'GolfIntelligence',recordId:publicId,version:'transient-device-1',attribution:plan.attribution,license:plan.license,fetchedAt,expiresAt,audience:'private-testing',coordinateSystem:plan.coordinateSystem,distanceUnit:plan.distanceUnit};const reviewed=reviewTransientGroup(this.raw,plan,provenance,this.now());const record=normalizeCourseGroupSelection(reviewed.group,plan.selectionReview,provenance,this.now(),reviewed.fixture);this.group=freezeSource(reviewed.group) as DocumentedCourseGroup;this.provenance=provenance;this.fixture=reviewed.fixture;this.installRecord(record);this.raw=null;return{status:'available' as const,expiresAt:this.record!.provenance.expiresAt,billingConfirmed:false};}
  catch{throw Error('Field/geometry validation unavailable. Correct the owner-local plan within the original session; no download retry.');}
 }
 async load(plan:TransientLoadPlan){await this.receiveForLocalReview(plan);return this.approve(plan);}
 private installRecord(record:TransientCourseRecord){if(!this.window)throw Error('Source window unavailable');const expiresAt=Math.min(this.window.expiresAt,record.provenance.expiresAt);this.window={...this.window,expiresAt};if(this.provenance)this.provenance={...this.provenance,expiresAt};this.record=freezeSource({...record,provenance:{...record.provenance,expiresAt}}) as TransientCourseRecord;if(this.timer!==null)clearTimeout(this.timer);this.timer=setTimeout(()=>this.clear(),Math.max(0,Math.min(2147483647,expiresAt-this.now())));}
 availableSelections(){if(!this.active()||!this.group)return[];return this.group.courses.map(c=>({courseId:c.courseId,name:c.name,tees:c.tees.map(t=>({teeId:t.teeId,name:t.teeName,holeCount:t.holes.length}))}));}
 select(selection:SelectionReview){if(!this.active()||!this.group||!this.provenance)throw Error('Reviewed active group required');try{const record=normalizeCourseGroupSelection(this.group,selection,this.provenance,this.now(),this.fixture);this.installRecord(record);return this.record!;}catch{this.record=null;this.onClear();throw Error('Selected course/tee unavailable; no download or inferred geometry.');}}
 current(){return this.active()?this.record:null;}
 clear(){this.controller?.abort();this.controller=null;if(this.timer!==null){clearTimeout(this.timer);this.timer=null;}const hadData=this.record!==null||this.raw!==null;this.record=null;this.raw=null;this.group=null;this.provenance=null;this.window=null;if(hadData)this.onClear();}
 dispose(){this.clear();}
}
