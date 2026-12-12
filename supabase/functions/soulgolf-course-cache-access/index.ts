// Authenticated authorization refresh for an already acquired member course
// cache. Provider identity is selected from signed source evidence; the handler
// never reads, writes, or returns course data.
// Requires the review-only metadata schema, device enrollment, and a dedicated
// P-256 signer secret. Not deployed.
import { createCacheBindingReplacementHandler } from '../_shared/soulgolf-cache-binding-replacement-handler.mjs';
import { isProviderPublicId } from '../_shared/soulgolf-cache-binding-replacement.mjs';
import { rootCertificates } from 'node:tls';

const DEV_URL = "https://rhkaerduobytsmezllpe.supabase.co";
const RETENTION_MS = 365 * 24 * 60 * 60 * 1000;
const MAX_LEASE_MS = 30 * 24 * 60 * 60 * 1000;
const CHALLENGE_MS = 120_000;
const UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const INSTALL = /^[-A-Za-z0-9_]{1,150}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const B64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

type Json = Record<string, unknown>;
type Device = {
  member_id: string;
  installation_scope: string;
  public_key_x963_base64: string;
  public_key_x963_sha256: string;
  client_certificate_sha256: string;
  enrollment_expires_at: string;
  certificate_expires_at: string;
  revoked_at: string | null;
};
type CourseBinding = {
  member_id: string;
  installation_scope: string;
  public_id: string;
  course_fetched_at: string;
  course_expires_at: string;
  source_permission_sha256: string;
  normalized_sha256: string;
  provider_update_sequence: number;
  source_acquisition_sha256: string | null;
  binding_revision: number;
  revoked_at: string | null;
};
type ReplacementContextLookup = {
  memberId: string;
  installationScope: string;
  publicId: string;
};
type ReplacementChallengeLookup = ReplacementContextLookup & { challengeId: string };
type ReplacementIdempotencyLookup = ReplacementContextLookup & { idempotencyKeySHA256: string };
type RegistrationIdempotencyLookup = ReplacementContextLookup & { idempotencyKeySHA256: string };
type RegistrationChallengeLookup = ReplacementContextLookup & { challengeId: string };
type ProviderStatus = {
  provider_key: string;
  status: "unknown" | "active" | "suspended" | "cancelled";
  revision: number;
  updated_at: string;
  updated_by: string | null;
};
type Entitlement = {
  member_id: string;
  entitlement_key: string;
  plan_key: string;
  provider: string;
  provider_subscription_id: string;
  provider_product_id: string;
  underlying_store: string | null;
  status: string;
  access_until: string;
  updated_at: string;
};
type MemberRevision = { member_id: string; revision: number };
type Env = Record<string, string | undefined>;
type DiagnosticStage =
  | "configuration-init"
  | "context-read"
  | "challenge-generation"
  | "challenge-insert"
  | "challenge-consume"
  | "device-proof"
  | "authorization-context-read"
  | "proof-sequence"
  | "decision-signing";
type DiagnosticCategory =
  | "CONFIG_PROJECT_URL_MISMATCH"
  | "CONFIG_PUBLISHABLE_KEY_INVALID"
  | "CONFIG_SECRET_KEY_INVALID"
  | "CONFIG_SIGNER_PRIVATE_KEY_MISSING"
  | "CONFIG_SIGNER_KEY_ID_INVALID"
  | "UPSTREAM_SCHEMA"
  | "UPSTREAM_AUTH_REJECTED"
  | "UPSTREAM_FORBIDDEN"
  | "UPSTREAM_NOT_FOUND"
  | "UPSTREAM_RATE_LIMITED"
  | "UPSTREAM_SERVER_ERROR"
  | "UPSTREAM_UNAVAILABLE"
  | "UPSTREAM_TIMEOUT"
  | "UPSTREAM_OTHER_CLIENT_ERROR"
  | "UPSTREAM_OTHER_FAILURE"
  | "NETWORK_OR_RUNTIME_ERROR"
  | "UNCLASSIFIED_ERROR";
type DiagnosticRecord = {
  event: "soulgolf_cache_access_failure";
  executionId: string;
  stage: DiagnosticStage;
  category: DiagnosticCategory;
};
type HandlerDependencies = {
  env: Env;
  fetchImpl?: typeof fetch;
  now?: () => number;
  random?: (length: number) => Uint8Array;
  diagnosticLogger?: (record: DiagnosticRecord) => void;
};

function defaultKey(env: Env, name: string): string | null {
  try {
    const value = JSON.parse(env[name] ?? "{}");
    return typeof value?.default === "string" ? value.default : null;
  } catch {
    return null;
  }
}
function initializationFailure(
  projectUrl: string | undefined,
  publishableKey: string | null,
  secretKey: string | null,
  signerBase64: string | undefined,
  signerKeyId: string | undefined,
): DiagnosticCategory | null {
  if (projectUrl !== DEV_URL) return "CONFIG_PROJECT_URL_MISMATCH";
  if (!publishableKey?.startsWith("sb_publishable_")) {
    return "CONFIG_PUBLISHABLE_KEY_INVALID";
  }
  if (!secretKey?.startsWith("sb_secret_")) {
    return "CONFIG_SECRET_KEY_INVALID";
  }
  if (!signerBase64) return "CONFIG_SIGNER_PRIVATE_KEY_MISSING";
  if (!SHA256.test(signerKeyId ?? "")) {
    return "CONFIG_SIGNER_KEY_ID_INVALID";
  }
  return null;
}
function diagnosticExecutionId(env: Env): string {
  const value = env.SB_EXECUTION_ID;
  return value && UUID.test(value) ? value : "UNAVAILABLE";
}
function emitDiagnostic(
  logger: (record: DiagnosticRecord) => void,
  executionId: string,
  stage: DiagnosticStage,
  category: DiagnosticCategory,
): void {
  try {
    logger({
      event: "soulgolf_cache_access_failure",
      executionId,
      stage,
      category,
    });
  } catch {
    // Diagnostics must never alter fail-closed authorization behavior.
  }
}
function safeErrorCategory(error: unknown): DiagnosticCategory {
  const message = error instanceof Error ? error.message : "";
  if (message === "UPSTREAM_SCHEMA") return "UPSTREAM_SCHEMA";
  const upstream = /^UPSTREAM_(\d{3})$/.exec(message);
  if (upstream) {
    switch (Number(upstream[1])) {
      case 401:
        return "UPSTREAM_AUTH_REJECTED";
      case 403:
        return "UPSTREAM_FORBIDDEN";
      case 404:
        return "UPSTREAM_NOT_FOUND";
      case 429:
        return "UPSTREAM_RATE_LIMITED";
      case 500:
        return "UPSTREAM_SERVER_ERROR";
      case 502:
      case 503:
        return "UPSTREAM_UNAVAILABLE";
      case 504:
        return "UPSTREAM_TIMEOUT";
      default:
        return Number(upstream[1]) >= 400 && Number(upstream[1]) < 500
          ? "UPSTREAM_OTHER_CLIENT_ERROR"
          : "UPSTREAM_OTHER_FAILURE";
    }
  }
  if (error instanceof TypeError) return "NETWORK_OR_RUNTIME_ERROR";
  return "UNCLASSIFIED_ERROR";
}
function b64(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}
function unb64(value: string): Uint8Array {
  if (!B64.test(value)) throw new Error("INVALID_BASE64");
  const decoded = atob(value);
  const bytes = Uint8Array.from(decoded, (char) => char.charCodeAt(0));
  if (b64(bytes) !== value) throw new Error("INVALID_BASE64");
  return bytes;
}
function b64url(bytes: Uint8Array): string {
  return b64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]{43}$/.test(value)) throw new Error("INVALID_CHALLENGE");
  const bytes = unb64(value.replace(/-/g, "+").replace(/_/g, "/") + "=");
  if (bytes.length !== 32) throw new Error("INVALID_CHALLENGE");
  return bytes;
}
function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}
async function digest(bytes: Uint8Array): Promise<string> {
  return hex(
    new Uint8Array(await crypto.subtle.digest("SHA-256", arrayBuffer(bytes))),
  );
}
function json(status: number, body: Json): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "private, no-store, max-age=0",
      pragma: "no-cache",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
    },
  });
}

// Strict DER ECDSA (P-256) to WebCrypto's fixed-width IEEE-P1363 format.
function derToP1363(der: Uint8Array): Uint8Array {
  if (
    der.length < 8 || der.length > 72 || der[0] !== 0x30 ||
    der[1] !== der.length - 2 || der[2] !== 0x02
  ) throw new Error("INVALID_SIGNATURE");
  let offset = 2;
  const readScalar = (): Uint8Array => {
    if (der[offset++] !== 0x02) throw new Error("INVALID_SIGNATURE");
    const length = der[offset++];
    if (!length || offset + length > der.length) {
      throw new Error("INVALID_SIGNATURE");
    }
    const value = der.slice(offset, offset + length);
    offset += length;
    if (
      (value[0] & 0x80) !== 0 ||
      (length > 1 && value[0] === 0 && (value[1] & 0x80) === 0)
    ) throw new Error("INVALID_SIGNATURE");
    const scalar = value[0] === 0 ? value.slice(1) : value;
    if (!scalar.length || scalar.length > 32) {
      throw new Error("INVALID_SIGNATURE");
    }
    const fixed = new Uint8Array(32);
    fixed.set(scalar, 32 - scalar.length);
    return fixed;
  };
  const r = readScalar();
  const s = readScalar();
  if (offset !== der.length) throw new Error("INVALID_SIGNATURE");
  const output = new Uint8Array(64);
  output.set(r);
  output.set(s, 32);
  return output;
}
function p1363ToDer(raw: Uint8Array): Uint8Array {
  if (raw.length !== 64) throw new Error("SIGNING_FAILED");
  const integer = (value: Uint8Array) => {
    let start = 0;
    while (start < value.length - 1 && value[start] === 0) start++;
    let body = value.slice(start);
    if (body[0] & 0x80) body = Uint8Array.from([0, ...body]);
    return Uint8Array.from([0x02, body.length, ...body]);
  };
  const r = integer(raw.slice(0, 32)), s = integer(raw.slice(32));
  return Uint8Array.from([0x30, r.length + s.length, ...r, ...s]);
}

async function boundedBody(
  request: Request,
  maxBytes: number,
): Promise<string> {
  const declared = request.headers.get("content-length");
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > maxBytes)) {
    throw new Error("BODY_TOO_LARGE");
  }
  if (!request.body) return "";
  const reader = request.body.getReader(), chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("BODY_TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(merged);
}

export function createHandler(
  {
    env,
    fetchImpl = fetch,
    now = Date.now,
    random = (length) => crypto.getRandomValues(new Uint8Array(length)),
    diagnosticLogger = (record) => console.error(JSON.stringify(record)),
  }: HandlerDependencies,
) {
  const projectUrl = env.SUPABASE_URL;
  const publishableKey = defaultKey(env, "SUPABASE_PUBLISHABLE_KEYS");
  const secretKey = defaultKey(env, "SUPABASE_SECRET_KEYS");
  const signerBase64 = env.SOULGOLF_CACHE_ACCESS_SIGNER_PKCS8_BASE64;
  const signerKeyId = env.SOULGOLF_CACHE_ACCESS_SIGNER_KEY_ID;
  const configFailure = initializationFailure(
    projectUrl,
    publishableKey,
    secretKey,
    signerBase64,
    signerKeyId,
  );
  if (configFailure) {
    emitDiagnostic(
      diagnosticLogger,
      diagnosticExecutionId(env),
      "configuration-init",
      configFailure,
    );
    return async () => json(503, { error: "CACHE_ACCESS_UNAVAILABLE" });
  }

  async function db(
    path: string,
    init: RequestInit = {},
    publicAuth = false,
  ): Promise<unknown> {
    const headers = new Headers(init.headers);
    headers.set("apikey", publicAuth ? publishableKey! : secretKey!);
    headers.set("accept", "application/json");
    headers.set("cache-control", "no-store");
    if (init.body) headers.set("content-type", "application/json");
    const response = await fetchImpl(new URL(path, DEV_URL), {
      ...init,
      headers,
      cache: "no-store",
      redirect: "error",
    });
    const text = await response.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch { /* response body remains private */ }
    if (!response.ok) throw new Error(`UPSTREAM_${response.status}`);
    return body;
  }
  async function rows<T>(path: string): Promise<T[]> {
    const result = await db(path);
    if (!Array.isArray(result)) throw new Error("UPSTREAM_SCHEMA");
    return result as T[];
  }
  async function verifyUser(token: string): Promise<Json> {
    const result = await db("/auth/v1/user", {
      headers: { authorization: `Bearer ${token}` },
    }, true);
    if (!result || typeof result !== "object" || Array.isArray(result)) {
      throw new Error("AUTH_REJECTED");
    }
    return result as Json;
  }

  async function replacementContext(memberId: string, installation: string, publicId: string) {
    const base = await context(memberId, installation, publicId);
    const timestamp = now();
    const memberActive = !!base?.latestEntitlement &&
      ['active','canceled'].includes(base.latestEntitlement.status) && base.memberAccessUntil > timestamp;
    if (!base || base.provider.status !== 'active' || !memberActive) return null;
    const params = new URLSearchParams({ member_id: `eq.${memberId}`, installation_scope: `eq.${installation}` });
    const deviceRows = await rows<Device & Record<string, unknown>>(
      `/rest/v1/soulgolf_device_cache_enrollments?${new URLSearchParams({
        ...Object.fromEntries(params), select: [
          'member_id','installation_scope','public_key_x963_base64','public_key_x963_sha256',
          'client_certificate_sha256','enrollment_expires_at','certificate_expires_at','revoked_at',
          'source_ca_certificate_der_base64','source_ca_certificate_sha256','source_ca_profile_payload_base64',
          'source_ca_profile_signature_base64','source_ca_profile_sha256','source_ca_evidence_ref',
          'source_ca_approved_at','source_ca_approved_by',
        ].join(','),
      })}`,
    );
    const bindingRows = await rows<CourseBinding>(
      `/rest/v1/soulgolf_device_course_cache_bindings?${new URLSearchParams({
        member_id:`eq.${memberId}`, installation_scope:`eq.${installation}`, public_id:`eq.${publicId}`,
        select:'member_id,installation_scope,public_id,course_fetched_at,course_expires_at,source_permission_sha256,source_acquisition_sha256,normalized_sha256,provider_update_sequence,binding_revision,revoked_at',
      })}`,
    );
    if (deviceRows.length !== 1 || bindingRows.length !== 1 ||
        !Number.isSafeInteger(bindingRows[0].binding_revision) || bindingRows[0].binding_revision! < 1) return null;
    return {
      memberId, enrollment:deviceRows[0], sourcePin:deviceRows[0], binding:bindingRows[0],
      entitlement:{ memberId, active:true, revision:base.memberEntitlementRevision, accessUntil:base.memberAccessUntil,
        providerRevision:base.provider.revision },
    };
  }
  async function registrationContext(memberId: string, installation: string, publicId: string) {
    const base = await context(memberId, installation, publicId, true), timestamp = now();
    const memberActive = !!base?.latestEntitlement &&
      ['active','canceled'].includes(base.latestEntitlement.status) && base.memberAccessUntil > timestamp;
    if (!base || base.provider.status !== 'active' || !memberActive) return null;
    const deviceRows = await rows<Device & Record<string, unknown>>(
      `/rest/v1/soulgolf_device_cache_enrollments?${new URLSearchParams({
        member_id:`eq.${memberId}`,installation_scope:`eq.${installation}`,
        select:['member_id','installation_scope','public_key_x963_base64','public_key_x963_sha256','client_certificate_sha256',
          'enrollment_expires_at','certificate_expires_at','revoked_at','source_ca_certificate_der_base64',
          'source_ca_certificate_sha256','source_ca_profile_payload_base64','source_ca_profile_signature_base64',
          'source_ca_profile_sha256','source_ca_evidence_ref','source_ca_approved_at','source_ca_approved_by'].join(','),
      })}`,
    );
    if (deviceRows.length !== 1 || base.device.member_id !== memberId || base.device.installation_scope !== installation) return null;
    return { memberId, enrollment:deviceRows[0], sourcePin:deviceRows[0], binding:base.course,
      entitlement:{ memberId, active:true, providerActive:true, revision:base.memberEntitlementRevision,
        accessUntil:base.memberAccessUntil, providerRevision:base.provider.revision } };
  }
  async function context(memberId: string, installation: string, publicId: string, allowNoBinding = false) {
    const common = {
      member_id: `eq.${memberId}`,
      installation_scope: `eq.${installation}`,
    };
    const deviceQuery = new URLSearchParams({
      ...common,
      select:
        "member_id,installation_scope,public_key_x963_base64,public_key_x963_sha256,client_certificate_sha256,enrollment_expires_at,certificate_expires_at,revoked_at",
    });
    const courseQuery = new URLSearchParams({
      ...common,
      public_id: `eq.${publicId}`,
      select:
        "member_id,installation_scope,public_id,course_fetched_at,course_expires_at,source_permission_sha256,source_acquisition_sha256,normalized_sha256,provider_update_sequence,binding_revision,revoked_at",
    });
    const providerQuery = new URLSearchParams({
      provider_key: "eq.stracka_golf_intelligence",
      select: "provider_key,status,revision,updated_at,updated_by",
    });
    const entitlementQuery = new URLSearchParams({
      // Membership entitlements are account-scoped, not installation-scoped.
      // Keep the verified Auth member filter; installation_scope belongs only
      // to the device enrollment and course-binding tables.
      member_id: `eq.${memberId}`,
      entitlement_key: "eq.soulanova_all_access",
      provider: "in.(revenuecat,soulanova_vip)",
      select:
        "member_id,entitlement_key,plan_key,provider,provider_subscription_id,provider_product_id,underlying_store,status,access_until,updated_at",
      order: "updated_at.desc",
      limit: "20",
    });
    const memberRevisionQuery = new URLSearchParams({
      member_id: `eq.${memberId}`,
      select: "member_id,revision",
    });
    const [devices, courses, providers, entitlements, memberRevisions] =
      await Promise.all([
        rows<Device>(
          `/rest/v1/soulgolf_device_cache_enrollments?${deviceQuery}`,
        ),
        rows<CourseBinding>(
          `/rest/v1/soulgolf_device_course_cache_bindings?${courseQuery}`,
        ),
        rows<ProviderStatus>(
          `/rest/v1/soulgolf_provider_subscription_status?${providerQuery}`,
        ),
        rows<Entitlement>(
          `/rest/v1/membership_entitlements?${entitlementQuery}`,
        ),
        rows<MemberRevision>(
          `/rest/v1/soulgolf_member_entitlement_revisions?${memberRevisionQuery}`,
        ),
      ]);
    if (
      devices.length !== 1 || (allowNoBinding ? courses.length > 1 : courses.length !== 1) || providers.length !== 1 ||
      memberRevisions.length !== 1
    ) return null;
    const device = devices[0], course = courses[0] ?? null, provider = providers[0];
    if (
      device.member_id !== memberId ||
      device.installation_scope !== installation ||
      provider.provider_key !== "stracka_golf_intelligence" ||
      !["unknown", "active", "suspended", "cancelled"].includes(
        provider.status,
      ) ||
      !Number.isSafeInteger(provider.revision) || provider.revision < 0 ||
      !Number.isFinite(Date.parse(provider.updated_at)) ||
      (provider.status === "unknown"
        ? provider.revision !== 0 || provider.updated_by !== null
        : provider.revision < 1 || !UUID.test(provider.updated_by ?? "")) ||
      !SHA256.test(device.public_key_x963_sha256) ||
      !SHA256.test(device.client_certificate_sha256) ||
      (course != null && (course.member_id !== memberId || course.installation_scope !== installation || course.public_id !== publicId ||
        !SHA256.test(course.source_permission_sha256) ||
        (course.source_acquisition_sha256 != null && !SHA256.test(course.source_acquisition_sha256)) ||
        !Number.isSafeInteger(course.binding_revision) || course.binding_revision < 1 ||
        !SHA256.test(course.normalized_sha256) || !Number.isSafeInteger(course.provider_update_sequence) || course.provider_update_sequence < 0))
    ) return null;
    const fetchedAt = course ? Date.parse(course.course_fetched_at) : NaN,
      expiresAt = course ? Date.parse(course.course_expires_at) : NaN;
    if (course && (!Number.isSafeInteger(fetchedAt) || !Number.isSafeInteger(expiresAt) || expiresAt !== fetchedAt + RETENTION_MS)) return null;
    const publicKeyBytes = unb64(device.public_key_x963_base64);
    const actualKeyHash = await digest(publicKeyBytes);
    if (
      publicKeyBytes.length !== 65 || publicKeyBytes[0] !== 0x04 ||
      actualKeyHash !== device.public_key_x963_sha256
    ) return null;
    let devicePublicKey: CryptoKey;
    try {
      devicePublicKey = await crypto.subtle.importKey(
        "raw",
        arrayBuffer(publicKeyBytes),
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["verify"],
      );
    } catch {
      return null;
    }
    const latestEntitlement = entitlements[0] ?? null;
    const revision = memberRevisions[0];
    if (
      revision.member_id !== memberId ||
      !Number.isSafeInteger(revision.revision) || revision.revision < 1
    ) return null;
    const memberAccessUntil = latestEntitlement
      ? Date.parse(latestEntitlement.access_until)
      : NaN;
    if (
      latestEntitlement &&
      (latestEntitlement.member_id !== memberId ||
        latestEntitlement.entitlement_key !== "soulanova_all_access" ||
        !["revenuecat", "soulanova_vip"].includes(latestEntitlement.provider) ||
        (latestEntitlement.provider === "soulanova_vip" &&
          (latestEntitlement.plan_key !== "soulanova_vip" || latestEntitlement.provider_product_id !== "vip_six_months" ||
            latestEntitlement.underlying_store !== null || !/^vip:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(latestEntitlement.provider_subscription_id || ""))) ||
        (latestEntitlement.provider === "revenuecat" &&
          !["soulanova_monthly", "soulanova_annual"].includes(latestEntitlement.plan_key)) ||
        !Number.isSafeInteger(memberAccessUntil))
    ) return null;
    return {
      device,
      course,
      provider,
      devicePublicKey,
      latestEntitlement,
      memberEntitlementRevision: revision.revision,
      memberAccessUntil,
    };
  }

  async function signEnvelope(payload: Json): Promise<Json> {
    const privateBytes = unb64(signerBase64!);
    try {
      const key = await crypto.subtle.importKey(
        "pkcs8",
        arrayBuffer(privateBytes),
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["sign"],
      );
      const bytes = new TextEncoder().encode(JSON.stringify(payload));
      const signature = new Uint8Array(
        await crypto.subtle.sign(
          { name: "ECDSA", hash: "SHA-256" },
          key,
          arrayBuffer(bytes),
        ),
      );
      return { algorithm:'ECDSA-SHA256', payloadBase64:b64(bytes), signatureBase64:b64(p1363ToDer(signature)) };
    } finally {
      privateBytes.fill(0);
    }
  }

  async function signDecision(payload: Json): Promise<Json> {
    return { schemaVersion:'soulgolf.course-cache-access-response.v2', signedDecision:await signEnvelope(payload), providerRequests:0 };
  }

  const replacementHandler = createCacheBindingReplacementHandler({
    enabled: env.SOULGOLF_CACHE_BINDING_REPLACEMENT_ENABLED === 'true' && projectUrl === DEV_URL,
    registrationEnabled: env.SOULGOLF_CACHE_BINDING_REGISTRATION_ENABLED === 'true' && projectUrl === DEV_URL,
    trustedSystemRoots: rootCertificates,
    verifyBearerToken: verifyUser,
    loadTrustedContext: ({ memberId, installationScope, publicId }: ReplacementContextLookup) =>
      isProviderPublicId(publicId) ? replacementContext(memberId, installationScope, publicId) : Promise.resolve(null),
    loadRegistrationContext: ({ memberId, installationScope, publicId }: ReplacementContextLookup) =>
      isProviderPublicId(publicId) ? registrationContext(memberId, installationScope, publicId) : Promise.resolve(null),
    signChallenge: signEnvelope,
    insertChallenge: async (row: Record<string, unknown>) => {
      try {
        await db('/rest/v1/soulgolf_device_cache_binding_update_challenges', {
          method:'POST', headers:{ prefer:'return=minimal' }, body:JSON.stringify(row),
        });
      } catch (error) {
        if (error instanceof Error && error.message === 'UPSTREAM_409') {
          const conflict = new Error('CACHE_BINDING_UPDATE_IDEMPOTENCY_EXISTS');
          Object.assign(conflict, { code:'CACHE_BINDING_UPDATE_IDEMPOTENCY_EXISTS' });
          throw conflict;
        }
        throw error;
      }
    },
    loadChallengeByIdempotency: async ({ memberId, installationScope, publicId, idempotencyKeySHA256 }: ReplacementIdempotencyLookup) => {
      const query = new URLSearchParams({
        member_id:`eq.${memberId}`, installation_scope:`eq.${installationScope}`, public_id:`eq.${publicId}`,
        idempotency_key_sha256:`eq.${idempotencyKeySHA256}`, select:'*', limit:'1',
      });
      const result = await rows<Record<string, unknown>>(`/rest/v1/soulgolf_device_cache_binding_update_challenges?${query}`);
      return result.length === 1 ? result[0] : null;
    },
    loadChallenge: async ({ challengeId, memberId, installationScope, publicId }: ReplacementChallengeLookup) => {
      const query = new URLSearchParams({
        challenge_id:`eq.${challengeId}`, member_id:`eq.${memberId}`, installation_scope:`eq.${installationScope}`,
        public_id:`eq.${publicId}`, select:'*', limit:'1',
      });
      const result = await rows<Record<string, unknown>>(`/rest/v1/soulgolf_device_cache_binding_update_challenges?${query}`);
      return result.length === 1 ? result[0] : null;
    },
    consumeChallenge: async (metadata: Record<string, unknown>) => {
      const result = await db('/rest/v1/rpc/consume_soulgolf_device_cache_binding_update', {
        method:'POST', body:JSON.stringify({
          p_challenge_id:metadata.challengeId,
          p_member_id:metadata.memberId,
          p_installation_scope:metadata.installationScope,
          p_public_id:metadata.publicId,
          p_nonce_sha256:metadata.challengeNonceSHA256,
          p_device_proof_sha256:metadata.deviceProofSHA256,
          p_source_permission_sha256:metadata.sourcePermissionSHA256,
          p_source_acquisition_sha256:metadata.sourceAcquisitionSHA256,
          p_source_access_sha256:metadata.sourceAccessSHA256,
          p_normalized_sha256:metadata.normalizedSHA256,
          p_course_fetched_at:new Date(metadata.fetchedAt as number).toISOString(),
          p_course_expires_at:new Date(metadata.expiresAt as number).toISOString(),
          p_provider_update_sequence:metadata.providerUpdateSequence,
          p_entitlement_revision:metadata.entitlementRevision,
          p_provider_revision:metadata.providerRevision,
        }),
      });
      if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('UPSTREAM_SCHEMA');
      return result as Record<string, unknown>;
    },
    insertRegistrationChallenge: async (row: Record<string, unknown>) => {
      try {
        await db('/rest/v1/soulgolf_device_course_cache_registration_challenges', {
          method:'POST',headers:{prefer:'return=minimal'},body:JSON.stringify(row),
        });
      } catch(error) {
        if (error instanceof Error && error.message === 'UPSTREAM_409') {
          const conflict = new Error('CACHE_BINDING_REGISTER_IDEMPOTENCY_EXISTS');
          Object.assign(conflict,{code:'CACHE_BINDING_REGISTER_IDEMPOTENCY_EXISTS'});
          throw conflict;
        }
        throw error;
      }
    },
    loadRegistrationChallengeByIdempotency: async ({memberId,installationScope,publicId,idempotencyKeySHA256}:RegistrationIdempotencyLookup) => {
      const query=new URLSearchParams({member_id:`eq.${memberId}`,installation_scope:`eq.${installationScope}`,public_id:`eq.${publicId}`,
        idempotency_key_sha256:`eq.${idempotencyKeySHA256}`,select:'*',limit:'1'});
      const result=await rows<Record<string,unknown>>(`/rest/v1/soulgolf_device_course_cache_registration_challenges?${query}`);
      return result.length===1?result[0]:null;
    },
    loadRegistrationChallenge: async ({challengeId,memberId,installationScope,publicId}:RegistrationChallengeLookup) => {
      const query=new URLSearchParams({challenge_id:`eq.${challengeId}`,member_id:`eq.${memberId}`,
        installation_scope:`eq.${installationScope}`,public_id:`eq.${publicId}`,select:'*',limit:'1'});
      const result=await rows<Record<string,unknown>>(`/rest/v1/soulgolf_device_course_cache_registration_challenges?${query}`);
      return result.length===1?result[0]:null;
    },
    consumeRegistrationChallenge: async (metadata:Record<string,unknown>) => {
      const result=await db('/rest/v1/rpc/register_soulgolf_device_course_cache_binding',{
        method:'POST',body:JSON.stringify({p_challenge_id:metadata.challengeId,p_member_id:metadata.memberId,
          p_installation_scope:metadata.installationScope,p_public_id:metadata.publicId,p_nonce_sha256:metadata.challengeNonceSHA256,
          p_device_proof_sha256:metadata.deviceProofSHA256,p_source_permission_sha256:metadata.sourcePermissionSHA256,
          p_source_acquisition_sha256:metadata.sourceAcquisitionSHA256,p_normalized_sha256:metadata.normalizedSHA256,
          p_course_fetched_at:new Date(metadata.fetchedAt as number).toISOString(),p_course_expires_at:new Date(metadata.expiresAt as number).toISOString(),
          p_provider_update_sequence:metadata.providerUpdateSequence,p_entitlement_revision:metadata.entitlementRevision,
          p_provider_revision:metadata.providerRevision}),
      });
      if (!result || typeof result!=='object' || Array.isArray(result)) throw new Error('UPSTREAM_SCHEMA');
      return result as Record<string,unknown>;
    },
    now,
    random: (length: number) => Buffer.from(crypto.getRandomValues(new Uint8Array(length))),
  });

  return async (request: Request): Promise<Response> => {
    if (request.method !== "POST") {
      return json(405, { error: "METHOD_NOT_ALLOWED" });
    }
    if (request.headers.has("origin")) {
      return json(403, { error: "NATIVE_CLIENT_REQUIRED" });
    }
    const replacementRequest = request.clone();
    const auth = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/.exec(
      request.headers.get("authorization") ?? "",
    );
    if (!auth) return json(401, { error: "AUTH_REQUIRED" });
    let user: Json;
    try {
      user = await verifyUser(auth[1]);
    } catch {
      return json(401, { error: "AUTH_INVALID" });
    }
    const memberId = user.id;
    if (
      typeof memberId !== "string" || !UUID.test(memberId) ||
      user.is_anonymous === true ||
      (typeof user.banned_until === "string" &&
        Date.parse(user.banned_until) > now())
    ) return json(401, { error: "AUTH_INVALID" });
    let body: Json;
    try {
      const text = await boundedBody(request, 65536);
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("INVALID_JSON");
      }
      body = parsed;
    } catch (error) {
      return json(
        error instanceof Error && error.message === "BODY_TOO_LARGE"
          ? 413
          : 400,
        {
          error: error instanceof Error && error.message === "BODY_TOO_LARGE"
            ? "REQUEST_TOO_LARGE"
            : "INVALID_JSON",
        },
      );
    }
    if (typeof body.action === 'string' &&
      ['binding-update-challenge','binding-update-commit','binding-register-challenge','binding-register-commit'].includes(body.action)) {
      return replacementHandler(replacementRequest);
    }
    if (new TextEncoder().encode(JSON.stringify(body)).length > 4096) {
      return json(413, { error:'REQUEST_TOO_LARGE' });
    }
    if (
      !isProviderPublicId(body.publicId) ||
      typeof body.installationScope !== "string" ||
      !INSTALL.test(body.installationScope)
    ) return json(400, { error: "INVALID_DEVICE_COURSE" });

    let failureStage: DiagnosticStage = "context-read";
    try {
      const publicId = body.publicId as string;
      const initial = await context(memberId, body.installationScope, publicId);
      if (!initial || !initial.course) {
        return json(403, { error: "DEVICE_COURSE_BINDING_UNAVAILABLE" });
      }
      const currentTime = now();
      if (
        body.action === "challenge" &&
        Object.keys(body).sort().join(",") ===
          "action,installationScope,publicId"
      ) {
        failureStage = "challenge-generation";
        const nonce = b64url(random(32));
        const nonceHash = await digest(new TextEncoder().encode(nonce));
        const issuedAt = currentTime, expiresAt = issuedAt + CHALLENGE_MS;
        failureStage = "challenge-insert";
        await db("/rest/v1/soulgolf_device_cache_challenges", {
          method: "POST",
          headers: { prefer: "return=minimal" },
          body: JSON.stringify({
            nonce_sha256: nonceHash,
            member_id: memberId,
            installation_scope: body.installationScope,
            public_id: publicId,
            issued_at: new Date(issuedAt).toISOString(),
            expires_at: new Date(expiresAt).toISOString(),
            consumed_at: null,
          }),
        });
        return json(200, {
          schemaVersion: "soulgolf.device-cache-challenge.v1",
          nonce,
          issuedAt,
          expiresAt,
          publicId,
          installationScope: body.installationScope,
        });
      }
      if (
        body.action !== "authorize" ||
        Object.keys(body).sort().join(",") !==
          "action,installationScope,issuedAt,nonce,publicId,signatureDerBase64" ||
        typeof body.nonce !== "string" ||
        typeof body.signatureDerBase64 !== "string" ||
        !Number.isSafeInteger(body.issuedAt) ||
        Math.abs(currentTime - Number(body.issuedAt)) > CHALLENGE_MS
      ) return json(400, { error: "INVALID_DEVICE_PROOF" });
      failureStage = "challenge-consume";
      const nonce = fromB64url(body.nonce),
        nonceHash = await digest(new TextEncoder().encode(body.nonce));
      // Consume atomically before proof verification. A bad or raced proof burns
      // the one-use challenge; clients must request a fresh challenge.
      const challengeQuery = new URLSearchParams({
        nonce_sha256: `eq.${nonceHash}`,
        member_id: `eq.${memberId}`,
        installation_scope: `eq.${body.installationScope}`,
        public_id: `eq.${publicId}`,
        consumed_at: "is.null",
        expires_at: `gt.${new Date(currentTime).toISOString()}`,
        select: "nonce_sha256",
      });
      const consumed = await db(
        `/rest/v1/soulgolf_device_cache_challenges?${challengeQuery}`,
        {
          method: "PATCH",
          headers: { prefer: "return=representation" },
          body: JSON.stringify({
            consumed_at: new Date(currentTime).toISOString(),
          }),
        },
      );
      if (
        !Array.isArray(consumed) || consumed.length !== 1 || nonce.length !== 32
      ) return json(403, { error: "CHALLENGE_EXPIRED_OR_USED" });
      const message = new TextEncoder().encode(
        [
          "soulgolf.device-cache-access-proof.v1",
          body.nonce,
          memberId,
          body.installationScope,
          publicId,
          String(body.issuedAt),
        ].join("\n"),
      );
      let validDeviceProof = false;
      failureStage = "device-proof";
      try {
        validDeviceProof = await crypto.subtle.verify(
          { name: "ECDSA", hash: "SHA-256" },
          initial.devicePublicKey,
          arrayBuffer(derToP1363(unb64(body.signatureDerBase64))),
          arrayBuffer(message),
        );
      } catch {
        validDeviceProof = false;
      }
      if (!validDeviceProof) {
        return json(403, { error: "DEVICE_PROOF_REJECTED" });
      }

      // Re-read all authority after proof consumption to avoid signing from a
      // stale pre-challenge snapshot. Current provider state is always DB-backed;
      // the expired Session 5 LAN account-state file is never consulted.
      failureStage = "authorization-context-read";
      const beforeSequence = await context(memberId, body.installationScope, publicId);
      if (
        !beforeSequence ||
        beforeSequence.device.public_key_x963_sha256 !==
          initial.device.public_key_x963_sha256 ||
        beforeSequence.course.source_permission_sha256 !==
          initial.course.source_permission_sha256
      ) return json(403, { error: "DEVICE_COURSE_BINDING_UNAVAILABLE" });
      failureStage = "proof-sequence";
      const sequenceResult = await db(
        "/rest/v1/rpc/next_soulgolf_cache_access_proof_sequence",
        { method: "POST", body: "{}" },
      );
      const decisionSequence = Number(sequenceResult);
      if (!Number.isSafeInteger(decisionSequence) || decisionSequence < 1) {
        return json(503, { error: "PROOF_SEQUENCE_UNAVAILABLE" });
      }
      // Read once more after allocating the global anti-rollback sequence. If
      // any entitlement/provider/device/course revision changed during this
      // exchange, sign only the latest snapshot below.
      failureStage = "authorization-context-read";
      const current = await context(memberId, body.installationScope, publicId);
      if (
        !current ||
        !current.course ||
        current.device.public_key_x963_sha256 !==
          initial.device.public_key_x963_sha256 ||
        current.course.source_permission_sha256 !==
          initial.course.source_permission_sha256
      ) return json(403, { error: "DEVICE_COURSE_BINDING_UNAVAILABLE" });
      const timestamp = now(), providerRevision = current.provider.revision;
      const memberActive = !!current.latestEntitlement &&
        ["active", "canceled"].includes(current.latestEntitlement.status) &&
        current.memberAccessUntil > timestamp;
      const deviceActive = !current.device.revoked_at &&
        Date.parse(current.device.enrollment_expires_at) > timestamp &&
        Date.parse(current.device.certificate_expires_at) > timestamp;
      const courseActive = !current.course.revoked_at &&
        timestamp < Date.parse(current.course.course_expires_at);
      const providerActive = current.provider.status === "active";
      const accountActive = true; // Supabase Auth has just verified this non-banned account.
      const memberRevision = current.memberEntitlementRevision;
      let decision: Json;
      if (!providerActive || !memberActive || !deviceActive || !courseActive) {
        const reason = !providerActive
          ? `provider-${current.provider.status}`
          : !memberActive
          ? "member-entitlement-inactive"
          : !deviceActive
          ? "device-revoked-or-expired"
          : "course-retention-expired-or-revoked";
        decision = {
          schemaVersion: "soulgolf.course-cache-access.v2",
          decision: "purge",
          purge: true,
          reason,
          signerKeyId,
          decisionSequence,
          publicId,
          memberScope: memberId,
          installationScope: body.installationScope,
          devicePublicKeyX963SHA256: current.device.public_key_x963_sha256,
          clientCertificateSHA256: current.device.client_certificate_sha256,
          sourcePermissionSHA256: current.course.source_permission_sha256,
          sourceAcquisitionSHA256: current.course.source_acquisition_sha256 ?? null,
          bindingRevision: current.course.binding_revision,
          normalizedSHA256: current.course.normalized_sha256,
          providerUpdateSequence: current.course.provider_update_sequence,
          checkedAt: timestamp,
          courseFetchedAt: Date.parse(current.course.course_fetched_at),
          courseExpiresAt: Date.parse(current.course.course_expires_at),
          providerStatusActive: providerActive,
          providerStatusRevision: providerRevision,
          memberActive,
          accountActive,
          deviceActive,
          memberEntitlementRevision: memberRevision,
          providerRequests: 0,
          serverCoursePayloadPersistence: false,
        };
      } else {
        const validUntil = Math.min(
          timestamp + MAX_LEASE_MS,
          current.memberAccessUntil,
          Date.parse(current.course.course_expires_at),
          Date.parse(current.device.enrollment_expires_at),
          Date.parse(current.device.certificate_expires_at),
        );
        if (validUntil <= timestamp) {
          return json(403, { error: "AUTHORIZATION_EXPIRED" });
        }
        decision = {
          schemaVersion: "soulgolf.course-cache-access.v2",
          decision: "allow",
          purge: false,
          signerKeyId,
          decisionSequence,
          publicId,
          memberScope: memberId,
          installationScope: body.installationScope,
          devicePublicKeyX963SHA256: current.device.public_key_x963_sha256,
          clientCertificateSHA256: current.device.client_certificate_sha256,
          sourcePermissionSHA256: current.course.source_permission_sha256,
          sourceAcquisitionSHA256: current.course.source_acquisition_sha256 ?? null,
          bindingRevision: current.course.binding_revision,
          normalizedSHA256: current.course.normalized_sha256,
          providerUpdateSequence: current.course.provider_update_sequence,
          checkedAt: timestamp,
          courseFetchedAt: Date.parse(current.course.course_fetched_at),
          courseExpiresAt: Date.parse(current.course.course_expires_at),
          providerStatusActive: true,
          providerStatusRevision: providerRevision,
          memberActive: true,
          accountActive: true,
          deviceActive: true,
          memberEntitlementRevision: memberRevision,
          validUntil,
          renewal: "on-authenticated-foreground-or-online-refresh",
          providerRequests: 0,
          serverCoursePayloadPersistence: false,
        };
      }
      failureStage = "decision-signing";
      return json(200, await signDecision(decision));
    } catch (error) {
      emitDiagnostic(
        diagnosticLogger,
        diagnosticExecutionId(env),
        failureStage,
        safeErrorCategory(error),
      );
      return json(503, {
        error: "CACHE_ACCESS_UNAVAILABLE",
        signedDecision: false,
        providerRequests: 0,
      });
    }
  };
}

if (import.meta.main) {
  const env: Env = Object.fromEntries(
    [
      "SUPABASE_URL",
      "SUPABASE_PUBLISHABLE_KEYS",
      "SUPABASE_SECRET_KEYS",
      "SOULGOLF_CACHE_ACCESS_SIGNER_PKCS8_BASE64",
      "SOULGOLF_CACHE_ACCESS_SIGNER_KEY_ID",
      "SOULGOLF_CACHE_BINDING_REPLACEMENT_ENABLED",
      "SOULGOLF_CACHE_BINDING_REGISTRATION_ENABLED",
      "SB_EXECUTION_ID",
    ]
      .map((key) => [key, Deno.env.get(key)]),
  );
  const handler = createHandler({ env });
  Deno.serve(handler);
}
