/** Maps native snapshot rejections to a small fixed vocabulary. Never persist
 * native error descriptions, values, identities, signed material, or payloads. */
const nativeSnapshotCodes:Readonly<Record<string,string>>=Object.freeze({
  GOLF_WATCH_V3_SNAPSHOT_OWNER_FIELD_GATE:'snapshot_owner_field_gate',
  GOLF_WATCH_V3_SNAPSHOT_MEMBER_CONTEXT:'snapshot_member_context',
  GOLF_WATCH_V3_SNAPSHOT_DEVELOPMENT_CONFIGURATION:'snapshot_development_configuration',
  GOLF_WATCH_V3_SNAPSHOT_DEVICE_PROFILE:'snapshot_device_profile',
  GOLF_WATCH_V3_SNAPSHOT_TRUST_ANCHOR:'snapshot_trust_anchor',
  GOLF_WATCH_V3_SNAPSHOT_PAIRING_BINDING:'snapshot_pairing_binding',
  GOLF_WATCH_V3_PAIRING_SESSION_UNAVAILABLE:'snapshot_pairing_session_unavailable',
  GOLF_WATCH_V3_PAIRING_SESSION_INACTIVE:'snapshot_pairing_session_inactive',
  GOLF_WATCH_V3_PAIRING_WATCH_UNPAIRED:'snapshot_pairing_watch_unpaired',
  GOLF_WATCH_V3_PAIRING_WATCH_APP_MISSING:'snapshot_pairing_watch_app_missing',
  GOLF_WATCH_V3_PAIRING_WATCH_UNREACHABLE:'snapshot_pairing_watch_unreachable',
  GOLF_WATCH_V3_PAIRING_PROOF_MISSING:'snapshot_pairing_proof_missing',
  GOLF_WATCH_V3_PAIRING_PROOF_CLOCK_INVALID:'snapshot_pairing_proof_clock_invalid',
  GOLF_WATCH_V3_PAIRING_PROOF_STALE:'snapshot_pairing_proof_stale',
  GOLF_WATCH_V3_SNAPSHOT_SIGNER_PIN:'snapshot_signer_pin',
  GOLF_WATCH_V3_SNAPSHOT_ENCRYPTED_CACHE_OR_ACCESS:'snapshot_encrypted_cache_or_signed_access',
  GOLF_WATCH_V3_SNAPSHOT_CACHE_ACCESS_REJECTED:'snapshot_cache_access_rejected',
  GOLF_WATCH_V3_SNAPSHOT_CACHE_ACCESS_SUSPENDED:'snapshot_cache_access_suspended',
  GOLF_WATCH_V3_SNAPSHOT_CACHE_EXPIRED:'snapshot_cache_expired',
  GOLF_WATCH_V3_SNAPSHOT_TRUSTED_CLOCK:'snapshot_trusted_clock',
  GOLF_WATCH_V3_SNAPSHOT_CACHE_STORAGE:'snapshot_cache_storage',
  GOLF_WATCH_V3_SNAPSHOT_CACHE_BINDING:'snapshot_cache_binding',
  GOLF_WATCH_V3_SNAPSHOT_PHONE_CERTIFICATE:'snapshot_phone_certificate',
  GOLF_WATCH_V3_SNAPSHOT_SOURCE_FACTS:'snapshot_source_permission_or_course_facts',
  GOLF_WATCH_V3_SNAPSHOT_SOURCE_EVIDENCE:'snapshot_source_evidence',
  GOLF_WATCH_V3_SNAPSHOT_SOURCE_UNIT_EVIDENCE:'snapshot_source_unit_evidence',
  GOLF_WATCH_V3_SNAPSHOT_COURSE_FACTS:'snapshot_course_facts',
  GOLF_WATCH_V3_SNAPSHOT_HOLE_IDENTITY:'snapshot_hole_identity',
  GOLF_WATCH_V3_SNAPSHOT_COURSE_SELECTION:'snapshot_course_or_tee_selection',
  GOLF_WATCH_V3_SNAPSHOT_SCHEMA:'snapshot_schema',
  GOLF_WATCH_V3_SNAPSHOT_SIGNATURE:'snapshot_signature',
  GOLF_WATCH_V3_SNAPSHOT_EXPIRY:'snapshot_expiry',
  GOLF_WATCH_V3_SNAPSHOT_ENCODING:'snapshot_encoding',
  GOLF_WATCH_V3_SNAPSHOT_UNCLASSIFIED:'snapshot_unclassified',
  GOLF_WATCH_V3_CLOSED:'snapshot_bridge_preflight',
});

export function nativeSnapshotFailureDiagnostic(error:unknown):string {
  if(!error||typeof error!=='object')return 'native_cache_snapshot_failed';
  const code=(error as {code?:unknown}).code;
  return typeof code==='string'?nativeSnapshotCodes[code]??'native_cache_snapshot_failed':'native_cache_snapshot_failed';
}
