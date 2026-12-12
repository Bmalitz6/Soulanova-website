// Unmounted preparation only. Reuses Session4's client; no fetch/global network, credentials,
// storage, native watchers or Watch transport are created by this module.
import {TransientCourseClient} from './canonical/src/integration/realCourseDelivery';
import type {TransientLoadPlan,TransientRequestScope,SelectionReview} from './canonical/src/integration/realCourseDelivery';
import type {createGolfAuthBoundary} from './integration';
type Auth=ReturnType<typeof createGolfAuthBoundary>;
export interface TransientOwnerHost {
 auth:Auth;
 development:()=>boolean;
 ownerAllowed:()=>boolean;
 installationCurrent:()=>boolean;
 foregroundFocused:()=>boolean;
 approvedOrigin?:string;
 approvedUntil?:number;
 // Must be supplied/verified by the real native HTTPS+backend-auth implementation.
 // Its presence is not evidence of TLS/installation correctness. Tests supply a mock only.
 requestOwnerTLS?:(url:string,options:RequestInit)=>Promise<Response>;
 onClear:()=>void;
 now?:()=>number;
}
export function createTransientOwnerSession(host:TransientOwnerHost){
 const now=host.now??Date.now;let stopped=false;let unsubscribe=()=>{};
 let origin:string|null=null;
 try{const u=new URL(host.approvedOrigin??'');if(u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname==='/'&&!/^(?:localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(u.hostname))origin=u.origin;}catch{/* Missing configuration remains closed. */}
 const until=host.approvedUntil;
 const context=()=>!stopped&&host.development()&&host.ownerAllowed()&&host.installationCurrent()&&host.foregroundFocused()&&host.auth.isCurrent()&&!!origin&&typeof host.requestOwnerTLS==='function'&&typeof until==='number'&&Number.isFinite(until)&&Number.isFinite(now())&&now()<until;
 const notifyClear=()=>{try{host.onClear();}catch{/* Do not log owner data or retain it after a UI exception. */}};
 const client=new TransientCourseClient(async(path,options)=>{
  if(!context()||path!=='/course-once'||options.method!=='POST'||options.cache!=='no-store')throw Error('Approved native delivery is not configured');
  await host.auth.verify();if(!context())throw Error('Owner scope no longer current');
  const response=await host.requestOwnerTLS!(origin+path,{...options,redirect:'error',credentials:'omit'});
  const deadline=Number(response.headers.get('x-soulgolf-display-until'));
  if(!context()||!Number.isFinite(deadline)||!response.headers.has('x-soulgolf-display-until')||deadline>until!){try{await response.body?.cancel();}catch{}throw Error('Delivery window or owner scope changed');}
  return response;
 },context,now,notifyClear);
 function close(){if(stopped)return;stopped=true;client.dispose();unsubscribe();notifyClear();}
 unsubscribe=host.auth.onInvalidate(close);
 const verify=async()=>{if(!context()){close();throw Error('Separate owner approval and native delivery configuration required');}await host.auth.verify();if(!context()){close();throw Error('Owner scope no longer current');}};
 return{
  async receiveForLocalReview(scope:TransientRequestScope){await verify();return client.receiveForLocalReview(scope);},
  async reviewLocally<T>(review:(payload:unknown)=>T){await verify();return client.reviewLocally(review);},
  async approve(plan:TransientLoadPlan){await verify();return client.approve(plan);},
  async select(selection:SelectionReview){await verify();return client.select(selection);},
  current(){if(!context()){close();return null;}return client.current();},
  availableSelections(){if(!context()){close();return[];}return client.availableSelections();},
  visibility(active:boolean){if(!active)close();},
  leave(){close();},dispose(){close();},
 };
}
