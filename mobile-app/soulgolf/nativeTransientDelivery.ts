// No global fetch, storage or provider credentials. Explicitly bound to a rebuilt native client.
import {createTransientOwnerSession} from './transientOwnerSession';
import type {TransientOwnerHost} from './transientOwnerSession';
export type DeliveryReadiness={eligible:boolean;ready:boolean;code:string;publicId?:string;grantId?:string;expiresAt?:number};
export interface NativeTransientBridge {
 begin(config:{origin:string;until:number;developmentProjectRef:string;scopeClass?:'SYNTHETIC'|'SCHEMA_FIXTURE'|'STRACKA_INTERNAL';memberId?:string}):Promise<{installationPublicKey:string}>;
 request(config:{accessToken:string;body:string;grantId:string}):Promise<{status:number;body:string;headers:Record<string,string>}>;
 enroll?(config:{accessToken:string;pairingCode:string}):Promise<{status:number;body:string;headers:Record<string,string>}>;
 device?(config:{action:'status'|'connect'|'enroll'|'revoke';accessToken:string;pairingCode?:string}):Promise<{status:number;body:string;headers:Record<string,string>}>;
 clear():Promise<unknown>;
}
export function createNativeTransientDelivery(options:{
 bridge:NativeTransientBridge|null;host:Omit<TransientOwnerHost,'requestOwnerTLS'>;
 developmentProjectRef:string;platform:string;grantId:string;memberId?:string;scopeClass?:'SYNTHETIC'|'SCHEMA_FIXTURE'|'STRACKA_INTERNAL';
 getAccessToken:()=>Promise<string|null>;
}){
 const {host,bridge}=options;let deliveryError:Error|null=null;let active=true,prepared=false,generation=0,boundGrant=options.grantId;
 const allowed=()=>active&&host.development()&&host.ownerAllowed()&&host.installationCurrent()&&host.foregroundFocused()&&host.auth.isCurrent()&&options.platform==='ios'&&options.developmentProjectRef==='rhkaerduobytsmezllpe'&&!!bridge;
 const clearNative=()=>{generation++;prepared=false;void bridge?.clear().catch(()=>{});};
 const session=createTransientOwnerSession({...host,onClear:()=>{clearNative();host.onClear();},requestOwnerTLS:async(url,request)=>{
  const revision=generation;
  if(!allowed()||!prepared||url!==host.approvedOrigin?.replace(/\/$/,'')+'/course-once'||request.signal?.aborted)throw Error('Native delivery unavailable');
  await host.auth.verify();const accessToken=await options.getAccessToken();
  if(!accessToken||!allowed()||revision!==generation||request.signal?.aborted)throw Error('Native member authorization unavailable');
  const abort=()=>clearNative();request.signal?.addEventListener('abort',abort,{once:true});
  try{const result=await bridge!.request({accessToken,body:String(request.body),grantId:boundGrant});
   if(!allowed()||revision!==generation||request.signal?.aborted)throw Error('Native scope changed');
   if(result.status!==200){const error=grantError(result);if(error){deliveryError=error;throw error;}}
   return new Response(result.body,{status:result.status,headers:result.headers});
  }finally{request.signal?.removeEventListener('abort',abort);}
 }});
 async function device(action:'status'|'connect'|'enroll'|'revoke',pairingCode?:string){
  if(!allowed()||!prepared||!bridge?.device)throw Object.assign(Error('Updated native enrollment required'),{code:'GOLF_UPDATE_REQUIRED'});
  await host.auth.verify();const revision=generation,accessToken=await options.getAccessToken();if(!accessToken||!allowed()||revision!==generation)throw Object.assign(Error('Sign in required'),{code:'GOLF_SIGNED_OUT'});
  const r=await bridge.device({action,accessToken,...(pairingCode?{pairingCode}:{})});if(!allowed()||revision!==generation)throw Object.assign(Error('Device scope changed'),{code:'GOLF_SCOPE_CHANGED'});if(r.status!==200)throw grantError(r)??Object.assign(Error('Device operation rejected'),{code:'GOLF_DEVICE_HTTP',httpStatus:r.status});if(r.body.length>2048)throw Object.assign(Error('Device response unavailable'),{code:'GOLF_DEVICE_RESPONSE'});
  const v=JSON.parse(r.body);if(v.identityVerified!==true||v.sourceClass!==options.scopeClass||!['connected','revoked'].includes(v.state)||!Number.isFinite(v.enrollmentExpiresAt)||v.enrollmentExpiresAt<=(host.now?.()??Date.now())&&action!=='revoke')throw Error('Invalid enrollment response');
  if(options.scopeClass==='STRACKA_INTERNAL'&&['status','connect'].includes(action)){
   const d=v.delivery;if(!d||typeof d.eligible!=='boolean'||typeof d.ready!=='boolean'||typeof d.code!=='string'||!/^GOLF_[A-Z_]{1,60}$/.test(d.code)||d.ready&&!d.eligible)throw Object.assign(Error('Delivery readiness not confirmed'),{code:'GOLF_GRANT_NOT_READY'});
   if(d.ready){if(!/^[A-Za-z0-9_-]{1,150}$/.test(d.publicId??'')||!/^[A-Za-z0-9_-]{1,150}$/.test(d.grantId??'')||!Number.isFinite(d.expiresAt)||d.expiresAt<=(host.now?.()??Date.now())||d.expiresAt>host.approvedUntil!)throw Object.assign(Error('Delivery grant expired'),{code:'GOLF_GRANT_EXPIRED'});boundGrant=d.grantId;}
   if(action==='connect'&&!d.ready)throw Object.assign(Error('Delivery grant not ready'),{code:d.code});
  }
  if(action==='connect'){if(!/^[A-Za-z0-9_-]{1,150}$/.test(v.publicId??'')||!/^[A-Za-z0-9_-]{1,150}$/.test(v.grantId??'')||!Number.isFinite(v.expiresAt)||v.expiresAt<=(host.now?.()??Date.now())||v.expiresAt>host.approvedUntil!)throw Error('Invalid delivery scope');boundGrant=v.grantId;}
  return v as {state:'connected'|'revoked';enrollmentExpiresAt:number;publicId:string;grantId:string;expiresAt:number;sourceClass:'SCHEMA_FIXTURE'|'STRACKA_INTERNAL';delivery?:DeliveryReadiness};
 }
 return{
  deviceStatus:()=>device('status'),
  registerDevice:(code:string)=>device('enroll',code),
  reconnect:()=>device('connect'),
  revokeDevice:()=>device('revoke'),
  // Explicit preparation only. Public key must be owner-approved/pinned on backend out-of-band.
  async prepareInstallation(){if(!allowed()||!host.approvedOrigin||!host.approvedUntil)throw Error('Owner Development setup unavailable');await host.auth.verify();const revision=++generation;const result=await bridge!.begin({origin:host.approvedOrigin,until:host.approvedUntil,developmentProjectRef:options.developmentProjectRef,scopeClass:options.scopeClass,memberId:options.memberId});if(!allowed()||revision!==generation){clearNative();throw Error('Enrollment scope changed');}prepared=true;return result;},
  async enrollSynthetic(pairingCode:string){
   if(!allowed()||!prepared||!bridge?.enroll||!/^[A-Za-z0-9_-]{32,100}$/.test(pairingCode))throw Error('Synthetic pairing unavailable');
   await host.auth.verify();const revision=generation,token=await options.getAccessToken();if(!token||!allowed()||revision!==generation)throw Error('Current owner required');
   const response=await bridge.enroll({accessToken:token,pairingCode});if(!allowed()||revision!==generation||response.status!==200||response.body.length>2048){clearNative();throw Error('Pairing unavailable');}
   let value;try{value=JSON.parse(response.body);}catch{clearNative();throw Error('Pairing unavailable');}
   if(value.source!=='SYNTHETIC'||value.publicId!=='DEMO-course-group'||value.grantId!==options.grantId||!Number.isFinite(value.expiresAt)||value.expiresAt<=(host.now?.()??Date.now())||value.expiresAt>host.approvedUntil!){clearNative();throw Error('Synthetic scope unavailable');}
   return{source:'SYNTHETIC' as const,expiresAt:value.expiresAt};
  },
  async enrollApprovedScope(pairingCode:string){
   if(!allowed()||!prepared||!bridge?.enroll||!['SCHEMA_FIXTURE','STRACKA_INTERNAL'].includes(options.scopeClass??'')||!/^[A-Za-z0-9_-]{32,100}$/.test(pairingCode))throw Error('Explicit owner scope unavailable');
   await host.auth.verify();const revision=generation,token=await options.getAccessToken();if(!token||!allowed()||revision!==generation)throw Error('Current owner required');
   const response=await bridge.enroll({accessToken:token,pairingCode});
   if(!allowed()||revision!==generation||response.status!==200||response.body.length>2048){clearNative();throw Error('Enrollment failed; no retry');}
   let value;try{value=JSON.parse(response.body);}catch{clearNative();throw Error('Invalid scope');}
   if(value.sourceClass!==options.scopeClass||value.identityVerified!==true||!/^[A-Za-z0-9_-]{1,150}$/.test(value.publicId??'')||!/^[A-Za-z0-9_-]{1,150}$/.test(value.grantId??'')||!Number.isFinite(value.expiresAt)||value.expiresAt<=(host.now?.()??Date.now())||value.expiresAt>host.approvedUntil!){clearNative();throw Error('Scope unavailable');}
   boundGrant=value.grantId;return{publicId:value.publicId as string,grantId:boundGrant,expiresAt:value.expiresAt as number,sourceClass:options.scopeClass!};
  },
  session:{...session,async receiveForLocalReview(scope:Parameters<typeof session.receiveForLocalReview>[0]){deliveryError=null;try{return await session.receiveForLocalReview(scope);}catch(e){throw deliveryError??e;}}},
  dispose(){active=false;session.dispose();clearNative();},
 };
}

function grantError(response:{status:number;body:string}){if(response.status<400||response.body.length>2048)return null;try{const v=JSON.parse(response.body);if(['GOLF_GRANT_EXPIRED','GOLF_GRANT_CONSUMED','GOLF_GRANT_PREFLIGHT','GOLF_GRANT_UNAVAILABLE'].includes(v.code))return Object.assign(Error('Receive grant unavailable'),{code:v.code,httpStatus:response.status});}catch{/* No body or error text is exposed. */}return null;}
