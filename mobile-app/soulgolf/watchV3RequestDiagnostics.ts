import {NativeModules, Platform} from 'react-native';
import {ownerFieldTestEnabled} from './ownerFieldTest';

/** Owner-field-only, data-free request-path diagnostics. Only the ephemeral discovery attempt ID may correlate requests. Never include member or course IDs,
 * tokens, signed envelopes, course facts, URLs, or exception descriptions. */
export type WatchV3DiagnosticStage =
  | 'round_intent_armed' | 'round_intent_blocked' | 'app_foregrounded' | 'app_backgrounded'
  | 'round_resume_checkpoint' | 'round_score_entry_checked' | 'round_score_binding_checked' | 'round_state_restore_started' | 'round_state_restored' | 'round_state_restore_rejected'
  | 'coordinator_resume_requested'
  | 'v2_round_resume_callback_entered' | 'v2_round_resume_rejected' | 'v2_coordinator_started'
  | 'v2_prepare_started' | 'v2_prepare_rejected' | 'v2_preparation_ready'
  | 'v2_delivery_started' | 'v2_delivery_rejected' | 'v2_native_send_started'
  | 'v2_native_send_returned' | 'v2_watch_challenge_returned' | 'v2_watch_packet_acknowledged'
  | 'v2_watch_packet_rejected' | 'v2_watch_display_confirmed' | 'v2_cache_reopened'
  | 'v2_watch_challenge_sent' | 'v2_packet_transmission_started'
  | 'v2_watch_packet_received' | 'v2_watch_signature_validated' | 'v2_watch_signature_rejected'
  | 'v2_watch_payload_validated' | 'v2_watch_payload_rejected' | 'v2_watch_display_model_published'
  | 'feature_gate_rejected' | 'round_preflight_rejected' | 'native_bridge_missing'
  | 'authorization_preflight_started' | 'cache_snapshot_verified'
  | 'profile_or_challenge_call_started' | 'profile_or_challenge_call_returned'
  | 'challenge_verified' | 'phone_proof_created'
  | 'authorization_call_started' | 'authorization_call_returned'
  | 'authorization_verified' | 'watch_send_call_started' | 'watch_send_call_returned'
  | 'client_flow_failed' | 'native_request_created' | 'native_request_sent' | 'native_tls_rejected'
  | 'native_http_response' | 'native_http_rejected' | 'native_transport_failed'
  | 'native_response_contract_rejected' | 'native_preflight_rejected'
  | 'course_selection_started' | 'course_selection_completed' | 'native_bridge_availability_checked'
  | 'profile_state_check_started' | 'profile_state_check_completed' | 'enrollment_initiation_started'
  | 'native_tls_challenge' | 'native_tls_verified' | 'native_http_dispatch_started'
  | 'course_cache_read_started' | 'course_cache_hit' | 'course_cache_miss' | 'course_cache_read_unavailable'
  | 'course_cache_fallback_authorization_started'
  | 'v2_map_ready_rejected' | 'v2_map_ready_skipped' | 'v2_map_ready_resume'
  | 'course_discovery_started' | 'course_discovery_returned' | 'course_discovery_failed'
  | 'course_overview_camera' | 'course_overview_availability' | 'course_overview_mount' | 'course_overview_imagery'
  | 'course_geometry_started' | 'course_geometry_returned' | 'course_geometry_failed' | 'course_geometry_rendered'
  | 'course_acquisition_started' | 'course_acquisition_returned' | 'course_acquisition_failed';
export type WatchV3DiagnosticRoute = 'profile_renewal' | 'watch_authorization' | 'course_acquisition' | 'watch_v2_delivery' | 'none';
export type WatchV3Diagnostic = Readonly<{stage:WatchV3DiagnosticStage;code:string;route:WatchV3DiagnosticRoute;timestamp:number;httpStatus?:number;operation?:string;errorDomain?:string;errorCode?:number;validationCategory?:string;attemptId?:string}>;
export type WatchV3DiagnosticFailure = Readonly<{operation?:string;errorDomain?:string;errorCode?:number;httpStatus?:number;validationCategory?:string;attemptId?:string}>;

const stages = new Set<WatchV3DiagnosticStage>([
  'round_intent_armed','round_intent_blocked','app_foregrounded','app_backgrounded','feature_gate_rejected',
  'round_resume_checkpoint','round_score_entry_checked','round_score_binding_checked','round_state_restore_started','round_state_restored','round_state_restore_rejected',
  'coordinator_resume_requested',
  'v2_round_resume_callback_entered','v2_round_resume_rejected','v2_coordinator_started',
  'v2_prepare_started','v2_prepare_rejected','v2_preparation_ready','v2_delivery_started',
  'v2_delivery_rejected','v2_native_send_started','v2_native_send_returned',
  'v2_watch_challenge_returned','v2_watch_packet_acknowledged','v2_watch_packet_rejected','v2_watch_display_confirmed',
  'v2_cache_reopened','v2_watch_challenge_sent','v2_packet_transmission_started',
  'v2_watch_packet_received','v2_watch_signature_validated','v2_watch_signature_rejected',
  'v2_watch_payload_validated','v2_watch_payload_rejected','v2_watch_display_model_published',
  'round_preflight_rejected','native_bridge_missing','authorization_preflight_started','cache_snapshot_verified',
  'profile_or_challenge_call_started','profile_or_challenge_call_returned','challenge_verified','phone_proof_created',
  'authorization_call_started','authorization_call_returned','authorization_verified','watch_send_call_started',
  'watch_send_call_returned','client_flow_failed','native_request_created','native_request_sent','native_tls_rejected',
  'native_http_response','native_http_rejected','native_transport_failed','native_response_contract_rejected','native_preflight_rejected',
  'course_selection_started','course_selection_completed','native_bridge_availability_checked',
  'profile_state_check_started','profile_state_check_completed','enrollment_initiation_started',
  'native_tls_challenge','native_tls_verified','native_http_dispatch_started',
  'course_cache_read_started','course_cache_hit','course_cache_miss','course_cache_read_unavailable',
  'course_cache_fallback_authorization_started','v2_map_ready_rejected','v2_map_ready_skipped','v2_map_ready_resume',
  'course_discovery_started','course_discovery_returned','course_discovery_failed',
  'course_overview_camera','course_overview_availability','course_overview_mount','course_overview_imagery',
  'course_geometry_started','course_geometry_returned','course_geometry_failed','course_geometry_rendered',
  'course_acquisition_started','course_acquisition_returned','course_acquisition_failed',
]);
const routes = new Set<WatchV3DiagnosticRoute>(['profile_renewal','watch_authorization','course_acquisition','watch_v2_delivery','none']);
const discoveryAttemptId=(stage:string,value:unknown)=>(stage.startsWith('course_discovery_')||stage.startsWith('course_geometry_')||stage.startsWith('course_overview_')||stage==='round_resume_checkpoint'||stage==='round_score_entry_checked'||stage==='round_score_binding_checked')&&
 typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value)?value:undefined;
const validationCategories = new Set([
  'profile_payload_not_json','profile_key_set_invalid','profile_schema_invalid','profile_revision_invalid',
  'profile_enrollment_id_mismatch','profile_project_mismatch','profile_member_binding_mismatch',
  'profile_installation_binding_mismatch','profile_public_key_binding_mismatch','profile_certificate_hash_mismatch',
  'profile_ca_binding_mismatch','profile_origin_mismatch','profile_tls_mode_mismatch',
  'profile_server_leaf_pin_mismatch','profile_enrollment_expiry_mismatch','profile_certificate_expiry_mismatch',
  'profile_issued_at_invalid','profile_enrollment_ttl_exceeded','profile_certificate_ttl_exceeded',
  'profile_ca_signature_invalid',
]);

export function recordWatchV3Diagnostic(memberId:string,stage:WatchV3DiagnosticStage,code:string,route:WatchV3DiagnosticRoute='none',httpStatus?:number,failure?:WatchV3DiagnosticFailure):void {
  if (!ownerFieldTestEnabled || Platform.OS!=='ios' || !memberId || !stages.has(stage) || !routes.has(route)) return;
  const native=NativeModules.SoulGolfTransientModule as {deviceCacheWatchV3DiagnosticRecord?:(v:{memberId:string;stage:string;code:string;route:string;timestamp:number;httpStatus?:number;operation?:string;errorDomain?:string;errorCode?:number;validationCategory?:string;attemptId?:string})=>Promise<unknown>}|undefined;
  if (!native?.deviceCacheWatchV3DiagnosticRecord) return;
  const safeCode=/^[a-z0-9_-]{1,64}$/.test(code)?code:'unspecified';
  const operation=failure?.operation&&/^[a-z0-9_]{1,64}$/.test(failure.operation)?failure.operation:undefined;
  const errorDomain=failure?.errorDomain&&/^[A-Za-z0-9._-]{1,96}$/.test(failure.errorDomain)?failure.errorDomain:undefined;
  const errorCode=failure&&Number.isSafeInteger(failure.errorCode)&&Math.abs(failure.errorCode!)<=2_147_483_647?failure.errorCode:undefined;
  const validationCategory=failure?.validationCategory&&validationCategories.has(failure.validationCategory)?failure.validationCategory:undefined;
  const attemptId=discoveryAttemptId(stage,failure?.attemptId);
  const status=failure?.httpStatus??httpStatus;
  void native.deviceCacheWatchV3DiagnosticRecord({memberId,stage,code:safeCode,route,timestamp:Date.now(),...(Number.isInteger(status)&&status!>=100&&status!<=599?{httpStatus:status}:{}),...(attemptId?{attemptId}:{}),...(operation?{operation}:{}),...(errorDomain?{errorDomain}:{}),...(errorCode!==undefined?{errorCode}:{}),...(validationCategory?{validationCategory}:{})}).catch(()=>{});
}

export async function readWatchV3Diagnostics(memberId:string):Promise<WatchV3Diagnostic[]>{
  if(!ownerFieldTestEnabled||Platform.OS!=='ios'||!memberId)return [];
  const native=NativeModules.SoulGolfTransientModule as {deviceCacheWatchV3DiagnosticRead?:(v:{memberId:string})=>Promise<unknown>}|undefined;
  if(!native?.deviceCacheWatchV3DiagnosticRead)return [];
  try{
    const value=await native.deviceCacheWatchV3DiagnosticRead({memberId});
    if(!value||typeof value!=='object'||!Array.isArray((value as Record<string,unknown>).events))return [];
    return ((value as {events:unknown[]}).events).flatMap(item=>{
      if(!item||typeof item!=='object')return[];const x=item as Record<string,unknown>;
      if(typeof x.stage!=='string'||!stages.has(x.stage as WatchV3DiagnosticStage)||typeof x.code!=='string'||!routes.has(x.route as WatchV3DiagnosticRoute)||!Number.isSafeInteger(x.timestamp))return[];
      const attemptId=discoveryAttemptId(x.stage,x.attemptId);
      const operation=typeof x.operation==='string'&&/^[a-z0-9_]{1,64}$/.test(x.operation)?x.operation:undefined;
      const errorDomain=typeof x.errorDomain==='string'&&/^[A-Za-z0-9._-]{1,96}$/.test(x.errorDomain)?x.errorDomain:undefined;
      const errorCode=Number.isSafeInteger(x.errorCode)&&Math.abs(x.errorCode as number)<=2_147_483_647?x.errorCode as number:undefined;
      const validationCategory=typeof x.validationCategory==='string'&&validationCategories.has(x.validationCategory)?x.validationCategory:undefined;
      return [Object.freeze({stage:x.stage as WatchV3DiagnosticStage,code:x.code,route:x.route as WatchV3DiagnosticRoute,timestamp:x.timestamp as number,...(Number.isInteger(x.httpStatus)?{httpStatus:x.httpStatus as number}:{}),...(attemptId?{attemptId}:{}),...(operation?{operation}:{}),...(errorDomain?{errorDomain}:{}),...(errorCode!==undefined?{errorCode}:{}),...(validationCategory?{validationCategory}:{})})];
    });
  }catch{return [];}
}
