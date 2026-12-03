/** Extract only bounded native migration metadata; never persist messages or payloads. */
export type ProfileRenewalFailureDetails = Readonly<{
  operation?: string;
  errorDomain?: string;
  errorCode?: number;
  httpStatus?: number;
  validationCategory?: string;
}>;

const validationCategories = new Set([
  'response_payload_not_json_object','response_top_level_keys_invalid','response_schema_version_invalid',
  'response_provider_requests_invalid','response_paid_requests_authorized_invalid',
  'response_installation_binding_mismatch','response_public_key_binding_mismatch',
  'response_ca_der_encoding_invalid','response_ca_binding_mismatch',
  'response_client_certificate_encoding_invalid','response_signed_profile_envelope_invalid',
  'response_signed_profile_keys_invalid','response_signed_profile_algorithm_invalid',
  'response_signed_profile_payload_encoding_invalid','response_signed_profile_signature_encoding_invalid',
  'response_client_certificate_hash_mismatch','response_profile_payload_hash_mismatch',
  'response_certificate_expiry_type_invalid','response_enrollment_expiry_type_invalid',
  'response_certificate_expired','response_enrollment_expired','response_certificate_outlives_enrollment',
  'response_enrollment_id_invalid','response_server_leaf_binding_unavailable','response_server_leaf_binding_invalid',
  'profile_payload_not_json','profile_key_set_invalid','profile_schema_invalid','profile_revision_invalid',
  'profile_enrollment_id_mismatch','profile_project_mismatch','profile_member_binding_mismatch',
  'profile_installation_binding_mismatch','profile_public_key_binding_mismatch','profile_certificate_hash_mismatch',
  'profile_ca_binding_mismatch','profile_origin_mismatch','profile_tls_mode_mismatch',
  'profile_server_leaf_pin_mismatch','profile_enrollment_expiry_mismatch','profile_certificate_expiry_mismatch',
  'profile_issued_at_invalid','profile_enrollment_ttl_exceeded','profile_certificate_ttl_exceeded',
  'profile_ca_signature_invalid',
]);

const operationAllowlist = new Set([
  'native_preflight','application_active_check','development_configuration_check','load_enrolled_identity',
  'validate_enrolled_profile','validate_secure_enclave_identity','verify_existing_signed_profile',
  'challenge_request','challenge_request_encoding','challenge_response_validation','renewal_request',
  'renewal_request_encoding','renewal_response_validation','verify_and_store_renewed_profile',
  'tls_host_validation','tls_server_trust','tls_authentication_challenge','redirect_rejected',
  'http_response_type','http_response_url','http_status_rejected','http_cache_policy_rejected',
  'response_body_limit','server_leaf_unavailable','native_profile_migration',
  'transport_owner_deallocated','migration_owner_deallocated',
  'native_owner_field_build_gate','native_profile_renewal_gate','native_development_project_binding',
  'native_member_binding','authenticated_bearer_missing',
  'enrollment_preflight','enrollment_ca_validation','enrollment_existing_profile_check','enrollment_pending_journal_validation',
  'enrollment_response_validation','enrollment_challenge_validation',
  'enrollment_device_proof_signing','enrollment_signed_profile_validation','enrollment_certificate_validation',
  'enrollment_keychain_persistence','enrollment_interrupted','enrollment_challenge_transport',
  'enrollment_commit_transport','enrollment_challenge_http','enrollment_commit_http','enrollment_http_cache_policy',
  'enrollment_tls_host_validation','enrollment_tls_server_trust','enrollment_tls_challenge_rejected',
  'enrollment_native_preparation','enrollment_key_generation','enrollment_csr_creation','enrollment_certificate_binding',
  'enrollment_pending_journal_persistence','enrollment_certificate_import','enrollment_profile_persistence',
  'native_device_enrollment_v3_gate','native_device_enrollment_member_or_session','revoked_device_recovery_failed',
  'device_enrollment_state_check','device_enrollment_state_check_failed','device_enrollment_host_unavailable','device_enrollment_profile_state',
  'pending_revoked_enrollment_recovery',
]);

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
}

export function profileRenewalFailureDetails(error: unknown): ProfileRenewalFailureDetails {
  const top = record(error);
  const userInfo = record(top.userInfo);
  const operation = userInfo.soulGolfOperation ?? top.soulGolfOperation;
  const domain = userInfo.soulGolfErrorDomain ?? top.soulGolfErrorDomain ?? top.domain;
  const rawErrorCode = userInfo.soulGolfErrorCode ?? top.soulGolfErrorCode ?? top.nativeErrorCode ?? top.code;
  const status = userInfo.soulGolfHTTPStatus ?? top.soulGolfHTTPStatus ?? top.httpStatus;
  const details: {
    operation?: string;
    errorDomain?: string;
    errorCode?: number;
    httpStatus?: number;
    validationCategory?: string;
  } = {};
  if (typeof operation === 'string' && operationAllowlist.has(operation)) details.operation = operation;
  if (typeof domain === 'string' && /^[A-Za-z0-9._-]{1,96}$/.test(domain)) details.errorDomain = domain;
  if (typeof rawErrorCode === 'number' && Number.isSafeInteger(rawErrorCode) && Math.abs(rawErrorCode) <= 2_147_483_647) details.errorCode = rawErrorCode;
  if (typeof status === 'number' && Number.isSafeInteger(status) && status >= 100 && status <= 599) details.httpStatus = status;
  const validationCategory = userInfo.soulGolfValidationCategory ?? top.soulGolfValidationCategory;
  if (typeof validationCategory === 'string' && validationCategories.has(validationCategory)) details.validationCategory = validationCategory;
  return Object.freeze(details);
}
