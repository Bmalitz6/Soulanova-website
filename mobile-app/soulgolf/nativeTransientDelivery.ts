// No global fetch, storage or provider credentials. Explicitly bound to a rebuilt native client.
import {createTransientOwnerSession} from './transientOwnerSession';
import type {TransientOwnerHost} from './transientOwnerSession';
export interface NativeTransientBridge {
 begin(config:{origin:string;until:number;developmentProjectRef:string}):Promise<{installationPublicKey:string}>;
 request(config:{accessToken:string;body:string;grantId:string}):Promise<{status:number;body:string;headers:Record<string,string>}>;
 clear():Promise<unknown>;
}
export function createNativeTransientDelivery(options:{
 bridge:NativeTransientBridge|null;host:Omit<TransientOwnerHost,'requestOwnerTLS'>;
 developmentProjectRef:string;platform:string;grantId:string;
 getAccessToken:()=>Promise<string|null>;
}){
 const {host,bridge}=options;let active=true,prepared=false,generation=0;
 const allowed=()=>active&&host.development()&&host.ownerAllowed()&&host.installationCurrent()&&host.foregroundFocused()&&host.auth.isCurrent()&&options.platform==='ios'&&options.developmentProjectRef==='rhkaerduobytsmezllpe'&&!!bridge;
 const clearNative=()=>{generation++;prepared=false;void bridge?.clear().catch(()=>{});};
 const session=createTransientOwnerSession({...host,onClear:()=>{clearNative();host.onClear();},requestOwnerTLS:async(url,request)=>{
  const revision=generation;
  if(!allowed()||!prepared||url!==host.approvedOrigin?.replace(/\/$/,'')+'/course-once'||request.signal?.aborted)throw Error('Native delivery unavailable');
  await host.auth.verify();const accessToken=await options.getAccessToken();
  if(!accessToken||!allowed()||revision!==generation||request.signal?.aborted)throw Error('Native member authorization unavailable');
  const abort=()=>clearNative();request.signal?.addEventListener('abort',abort,{once:true});
  try{const result=await bridge!.request({accessToken,body:String(request.body),grantId:options.grantId});
   if(!allowed()||revision!==generation||request.signal?.aborted)throw Error('Native scope changed');
   return new Response(result.body,{status:result.status,headers:result.headers});
  }finally{request.signal?.removeEventListener('abort',abort);}
 }});
 return{
  // Explicit preparation only. Public key must be owner-approved/pinned on backend out-of-band.
  async prepareInstallation(){if(!allowed()||!host.approvedOrigin||!host.approvedUntil)throw Error('Owner Development setup unavailable');await host.auth.verify();const revision=++generation;const result=await bridge!.begin({origin:host.approvedOrigin,until:host.approvedUntil,developmentProjectRef:options.developmentProjectRef});if(!allowed()||revision!==generation){clearNative();throw Error('Enrollment scope changed');}prepared=true;return result;},
  session,
  dispose(){active=false;session.dispose();clearNative();},
 };
}
