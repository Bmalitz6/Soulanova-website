import {NativeModules,Platform,AppState} from 'react-native';
import type {NativeTransientBridge} from './nativeTransientDelivery';
import {createNativeTransientDelivery} from './nativeTransientDelivery';
import {createCheckpointGolfAuth} from './hostCheckpoint';
import type {CheckpointAuthClient} from './hostCheckpoint';
import {canOpenGolfOwnerPreview} from './ownerPreview';
import type {GolfOwnerContext} from './ownerPreview';
// No automatic initialization or request. Old installed clients and release builds fail closed.
export function availableTransientBridge():NativeTransientBridge|null{
 const bridge=NativeModules.SoulGolfTransientModule;
 return __DEV__&&Platform.OS==='ios'&&typeof bridge?.begin==='function'&&typeof bridge?.enroll==='function'&&typeof bridge?.request==='function'&&typeof bridge?.clear==='function'?bridge:null;
}

type OwnerAuthClient=CheckpointAuthClient&{auth:{getSession():Promise<{data:{session:{access_token:string;user:{id:string;is_anonymous?:boolean}}|null};error?:unknown}>}};
// Actual host lifecycle/auth binding; deliberately not invoked by the current synthetic screen.
// No new profile/client is created, and no provider request occurs during binding.
export function bindDevelopmentOwnerDelivery(options:{
 scopeClass?:'SCHEMA_FIXTURE'|'STRACKA_INTERNAL';enabled?:boolean;separatelyApprovedSetup?:boolean;client:OwnerAuthClient;
 context:()=>GolfOwnerContext;focused:()=>boolean;installationCurrent:()=>boolean;
 approvedOrigin:string;approvedUntil:number;grantId:string;onClear:()=>void;
}){
 const start=options.context(),bridge=availableTransientBridge();
 if(options.enabled!==true||options.separatelyApprovedSetup!==true||!bridge||!canOpenGolfOwnerPreview(start)||!start.memberId||start.developmentProjectRef!=='rhkaerduobytsmezllpe')throw Error('Separate Development delivery setup required');
 const current=()=>{const c=options.context();return c.revision===start.revision&&c.memberId===start.memberId&&canOpenGolfOwnerPreview(c);};
 const link=createCheckpointGolfAuth(options.client,start.memberId,()=>current()?start.memberId:null);
 let active=true;
 const delivery=createNativeTransientDelivery({bridge,platform:Platform.OS,developmentProjectRef:start.developmentProjectRef,grantId:options.grantId,scopeClass:options.scopeClass,memberId:start.memberId,
  getAccessToken:async()=>{const response=await options.client.auth.getSession();const s=response.data.session;return !response.error&&active&&current()&&s?.user.id===start.memberId&&!s.user.is_anonymous?s.access_token:null;},
  host:{auth:link.boundary,development:()=>__DEV__&&current(),ownerAllowed:current,installationCurrent:options.installationCurrent,foregroundFocused:()=>active&&options.focused()&&AppState.currentState==='active',approvedOrigin:options.approvedOrigin,approvedUntil:options.approvedUntil,onClear:options.onClear},
 });
 const listener=AppState.addEventListener('change',state=>{if(state!=='active')delivery.session.visibility(false);});
 return{...delivery,sourceChanged(){delivery.session.leave();},focusChanged(){if(!options.focused())delivery.session.leave();},dispose(){if(!active)return;active=false;listener.remove();delivery.dispose();link.dispose();}};
}
