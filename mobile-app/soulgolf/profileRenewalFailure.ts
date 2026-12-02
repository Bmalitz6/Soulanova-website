/** Extract only bounded native migration metadata; never persist messages or payloads. */
export type ProfileRenewalFailureDetails = Readonly<{
  operation?: string;
  errorDomain?: string;
  errorCode?: number;
  httpStatus?: number;
}>;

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
  } = {};
  if (typeof operation === 'string' && operationAllowlist.has(operation)) details.operation = operation;
  if (typeof domain === 'string' && /^[A-Za-z0-9._-]{1,96}$/.test(domain)) details.errorDomain = domain;
  if (typeof rawErrorCode === 'number' && Number.isSafeInteger(rawErrorCode) && Math.abs(rawErrorCode) <= 2_147_483_647) details.errorCode = rawErrorCode;
  if (typeof status === 'number' && Number.isSafeInteger(status) && status >= 100 && status <= 599) details.httpStatus = status;
  return Object.freeze(details);
}
