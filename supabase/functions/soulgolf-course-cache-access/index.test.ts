import { createHandler } from "./index.ts";

const MEMBER = "71b11ff0-98a1-4150-8635-af480f17a307";
const COURSE = "2XS4FGGP";
const INSTALL = "synthetic-install-001";
const NOW = Date.parse("2026-11-20T15:00:00.000Z");
const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
const hex = (bytes: Uint8Array) =>
  [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
const asBuffer = (bytes: Uint8Array): ArrayBuffer => {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
};
function toDer(raw: Uint8Array): Uint8Array {
  const integer = (v: Uint8Array) => {
    let i = 0;
    while (i < v.length - 1 && v[i] === 0) i++;
    let x = v.slice(i);
    if (x[0] & 0x80) x = Uint8Array.from([0, ...x]);
    return Uint8Array.from([2, x.length, ...x]);
  };
  const r = integer(raw.slice(0, 32)), s = integer(raw.slice(32));
  return Uint8Array.from([0x30, r.length + s.length, ...r, ...s]);
}
function fromDer(der: Uint8Array): Uint8Array {
  let i = 2;
  const read = () => {
    if (der[i++] !== 2) throw Error("bad DER");
    const n = der[i++];
    let x = der.slice(i, i += n);
    if (x[0] === 0) x = x.slice(1);
    const o = new Uint8Array(32);
    o.set(x, 32 - x.length);
    return o;
  };
  const r = read(), s = read(), result = new Uint8Array(64);
  result.set(r);
  result.set(s, 32);
  return result;
}
function fixedBytes(n: number) {
  return Uint8Array.from({ length: n }, (_, i) => (i * 31 + 17) & 255);
}
function assertSafeDiagnostic(
  records: Record<string, unknown>[],
  stage: string,
  category: string,
  forbiddenValues: string[],
) {
  if (records.length !== 1) throw new Error("expected one diagnostic record");
  const record = records[0];
  if (
    Object.keys(record).sort().join(",") !==
      "category,event,executionId,stage" ||
    record.event !== "soulgolf_cache_access_failure" ||
    record.stage !== stage || record.category !== category ||
    record.executionId !== "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
  ) throw new Error("diagnostic fields were not allowlisted");
  const serialized = JSON.stringify(record);
  if (forbiddenValues.some((value) => value && serialized.includes(value))) {
    throw new Error("diagnostic contained a forbidden value");
  }
}

async function setup(
  overrides: {
    providerStatus?: string;
    deviceRevoked?: boolean;
    entitlementStatus?: string;
    entitlementProvider?: "revenuecat" | "soulanova_vip";
    memberId?: string;
    includeEntitlement?: boolean;
    publicId?: string;
    bindingPublicId?: string;
    failAt?: "context-read" | "challenge-insert";
    failStatus?: number;
  } = {},
) {
  const devicePair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  ) as CryptoKeyPair;
  const signerPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  ) as CryptoKeyPair;
  const deviceX963 = new Uint8Array(
    await crypto.subtle.exportKey("raw", devicePair.publicKey),
  );
  const deviceHash = hex(
    new Uint8Array(await crypto.subtle.digest("SHA-256", deviceX963)),
  );
  const signerPkcs8 = new Uint8Array(
    await crypto.subtle.exportKey("pkcs8", signerPair.privateKey),
  );
  const signerSpki = new Uint8Array(
    await crypto.subtle.exportKey("spki", signerPair.publicKey),
  );
  const signerKeyId = hex(
    new Uint8Array(await crypto.subtle.digest("SHA-256", signerSpki)),
  );
  const fetched = NOW - 24 * 60 * 60 * 1000;
  const courseExpiration = fetched + 365 * 24 * 60 * 60 * 1000;
  const provider = {
    provider_key: "stracka_golf_intelligence",
    status: overrides.providerStatus ?? "active",
    revision: 1,
    updated_at: new Date(NOW - 10000).toISOString(),
    updated_by: MEMBER,
  };
  const entitlement = {
    member_id: overrides.memberId ?? MEMBER,
    entitlement_key: "soulanova_all_access",
    plan_key: overrides.entitlementProvider === "soulanova_vip"
      ? "soulanova_vip"
      : "soulanova_monthly",
    provider: overrides.entitlementProvider ?? "revenuecat",
    provider_subscription_id: overrides.entitlementProvider === "soulanova_vip"
      ? "vip:123e4567-e89b-42d3-a456-426614174000"
      : "sub_SYNTHETIC",
    provider_product_id: overrides.entitlementProvider === "soulanova_vip"
      ? "vip_six_months"
      : "price_SYNTHETIC",
    underlying_store: overrides.entitlementProvider === "soulanova_vip"
      ? null
      : "stripe",
    status: overrides.entitlementStatus ?? "active",
    access_until: new Date(NOW + 60 * 86400000).toISOString(),
    updated_at: new Date(NOW - 5000).toISOString(),
  };
  const device = {
    member_id: MEMBER,
    installation_scope: INSTALL,
    public_key_x963_base64: b64(deviceX963),
    public_key_x963_sha256: deviceHash,
    client_certificate_sha256: "c".repeat(64),
    enrollment_expires_at: new Date(NOW + 400 * 86400000).toISOString(),
    certificate_expires_at: new Date(NOW + 400 * 86400000).toISOString(),
    revoked_at: overrides.deviceRevoked
      ? new Date(NOW - 1).toISOString()
      : null,
  };
  const course = {
    member_id: MEMBER,
    installation_scope: INSTALL,
    public_id: overrides.bindingPublicId ?? overrides.publicId ?? COURSE,
    course_fetched_at: new Date(fetched).toISOString(),
    course_expires_at: new Date(courseExpiration).toISOString(),
    source_permission_sha256: "a".repeat(64),
    source_acquisition_sha256: "c".repeat(64),
    binding_revision: 3,
    normalized_sha256: "b".repeat(64),
    provider_update_sequence: 1,
    revoked_at: null,
  };
  const challenges = new Map<
    string,
    { consumed_at: string | null; expires_at: string }
  >();
  let proofSequence = 0;
  let randomSequence = 0;
  const calls: {
    path: string;
    method: string;
    headers: Headers;
    query: URLSearchParams;
    body: string;
  }[] = [];
  const fetchImpl: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input)),
      method = init.method ?? "GET",
      headers = new Headers(init.headers);
    calls.push({
      path: url.pathname,
      method,
      headers,
      query: new URLSearchParams(url.searchParams),
      body: typeof init.body === "string" ? init.body : "",
    });
    if (url.origin !== "https://rhkaerduobytsmezllpe.supabase.co") {
      return new Response(null, { status: 500 });
    }
    if (url.pathname === "/auth/v1/user") {
      return Response.json({
        id: MEMBER,
        is_anonymous: false,
        banned_until: null,
      });
    }
    if (
      overrides.failAt === "context-read" &&
      url.pathname.endsWith("/soulgolf_device_cache_enrollments")
    ) {
      return new Response(null, { status: overrides.failStatus ?? 503 });
    }
    if (url.pathname.endsWith("/soulgolf_device_cache_enrollments")) {
      return Response.json([device]);
    }
    if (url.pathname.endsWith("/soulgolf_device_course_cache_bindings")) {
      return Response.json([course]);
    }
    if (url.pathname.endsWith("/soulgolf_provider_subscription_status")) {
      return Response.json([provider]);
    }
    if (url.pathname.endsWith("/membership_entitlements")) {
      // Mirror the committed entitlement schema: no installation_scope column.
      if (url.searchParams.has("installation_scope")) {
        return Response.json({ code: "42703" }, { status: 400 });
      }
      return Response.json(
        overrides.includeEntitlement === false ? [] : [entitlement],
      );
    }
    if (url.pathname.endsWith("/soulgolf_member_entitlement_revisions")) {
      return Response.json([{ member_id: MEMBER, revision: 7 }]);
    }
    if (
      url.pathname.endsWith("/rpc/next_soulgolf_cache_access_proof_sequence")
    ) {
      proofSequence += 1;
      return Response.json(proofSequence);
    }
    if (
      url.pathname.endsWith("/soulgolf_device_cache_challenges") &&
      method === "POST"
    ) {
      if (overrides.failAt === "challenge-insert") {
        return new Response(null, { status: overrides.failStatus ?? 403 });
      }
      const row = JSON.parse(String(init.body));
      challenges.set(row.nonce_sha256, {
        consumed_at: null,
        expires_at: row.expires_at,
      });
      return new Response(null, { status: 201 });
    }
    if (
      url.pathname.endsWith("/soulgolf_device_cache_challenges") &&
      method === "PATCH"
    ) {
      const key = url.searchParams.get("nonce_sha256")?.slice(3) ?? "";
      const row = challenges.get(key);
      if (!row || row.consumed_at || Date.parse(row.expires_at) <= NOW) {
        return Response.json([]);
      }
      row.consumed_at = JSON.parse(String(init.body)).consumed_at;
      return Response.json([{ nonce_sha256: key }]);
    }
    return new Response(null, { status: 404 });
  };
  const env = {
    SUPABASE_URL: "https://rhkaerduobytsmezllpe.supabase.co",
    SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({
      default: "sb_publishable_synthetic",
    }),
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: "sb_secret_synthetic" }),
    SOULGOLF_CACHE_ACCESS_SIGNER_PKCS8_BASE64: b64(signerPkcs8),
    SOULGOLF_CACHE_ACCESS_SIGNER_KEY_ID: signerKeyId,
    SB_EXECUTION_ID: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  };
  const diagnostics: Record<string, unknown>[] = [];
  const handler = createHandler({
    env,
    fetchImpl,
    now: () => NOW,
    random: (length) => {
      randomSequence += 1;
      return Uint8Array.from(
        { length },
        (_, i) => (i * 31 + 17 + randomSequence * 7) & 255,
      );
    },
    diagnosticLogger: (record) => diagnostics.push(record),
  });
  return {
    handler,
    calls,
    devicePair,
    signerPair,
    challenges,
    provider,
    entitlement,
    signerKeyId,
    diagnostics,
  };
}
async function issueChallenge(
  handler: (request: Request) => Promise<Response>,
  publicId = COURSE,
) {
  const response = await handler(
    new Request("https://function.invalid", {
      method: "POST",
      headers: { authorization: "Bearer synthetic-user-token" },
      body: JSON.stringify({
        action: "challenge",
        publicId,
        installationScope: INSTALL,
      }),
    }),
  );
  return { response, body: await response.json() };
}
async function authorize(
  setupResult: Awaited<ReturnType<typeof setup>>,
  challenge: Json,
  signatureOverride?: string,
) {
  const issuedAt = challenge.issuedAt as number,
    nonce = challenge.nonce as string,
    publicId = challenge.publicId as string;
  const message = new TextEncoder().encode(
    [
      "soulgolf.device-cache-access-proof.v1",
      nonce,
      MEMBER,
      INSTALL,
      publicId,
      String(issuedAt),
    ].join("\n"),
  );
  const raw = new Uint8Array(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      setupResult.devicePair.privateKey,
      asBuffer(message),
    ),
  );
  const signatureDerBase64 = signatureOverride ?? b64(toDer(raw));
  return setupResult.handler(
    new Request("https://function.invalid", {
      method: "POST",
      headers: { authorization: "Bearer synthetic-user-token" },
      body: JSON.stringify({
        action: "authorize",
        publicId,
        installationScope: INSTALL,
        issuedAt,
        nonce,
        signatureDerBase64,
      }),
    }),
  );
}
type Json = Record<string, unknown>;

Deno.test("cloud authorization issues a signed, bounded proof using current Development records only", async () => {
  const s = await setup(), challenge = await issueChallenge(s.handler);
  if (challenge.response.status !== 200) throw new Error("challenge rejected");
  const response = await authorize(s, challenge.body);
  if (response.status !== 200) {
    throw new Error(
      `authorization status ${response.status}:${
        (await response.json()).error
      }`,
    );
  }
  const envelope = await response.json();
  if (
    envelope.providerRequests !== 0 ||
    response.headers.get("cache-control") !== "private, no-store, max-age=0"
  ) throw new Error("unsafe response metadata");
  const signed = envelope.signedDecision,
    payloadBytes = Uint8Array.from(
      atob(signed.payloadBase64),
      (c) => c.charCodeAt(0),
    );
  const signature = Uint8Array.from(
    atob(signed.signatureBase64),
    (c) => c.charCodeAt(0),
  );
  if (
    !await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      s.signerPair.publicKey,
      asBuffer(fromDer(signature)),
      asBuffer(payloadBytes),
    )
  ) throw new Error("signature verification failed");
  const decision = JSON.parse(new TextDecoder().decode(payloadBytes));
  if (
    decision.decision !== "allow" || decision.publicId !== COURSE ||
    decision.memberScope !== MEMBER || decision.installationScope !== INSTALL ||
    decision.signerKeyId !== s.signerKeyId || decision.decisionSequence !== 1 ||
    decision.memberEntitlementRevision !== 7 ||
    decision.bindingRevision !== 3 || decision.sourceAcquisitionSHA256 !== "c".repeat(64) ||
    !/^[a-f0-9]{64}$/.test(decision.devicePublicKeyX963SHA256) ||
    decision.clientCertificateSHA256 !== "c".repeat(64) ||
    decision.normalizedSHA256 !== "b".repeat(64) ||
    decision.providerUpdateSequence !== 1 ||
    decision.courseExpiresAt - decision.courseFetchedAt !== 365 * 86400000 ||
    decision.validUntil - decision.checkedAt > 30 * 86400000
  ) throw new Error("proof contract mismatch");
  if (s.calls.some((call) => /golfintelligence|stracka/i.test(call.path))) {
    throw new Error("provider request made");
  }
  if (
    s.calls.find((call) => call.path === "/auth/v1/user")?.headers.get(
      "authorization",
    ) !== "Bearer synthetic-user-token"
  ) throw new Error("auth lookup missing");
  if (
    s.calls.some((call) =>
      call.path.startsWith("/rest/v1/") && call.headers.has("authorization")
    )
  ) throw new Error("server secret incorrectly used as bearer token");
});

Deno.test("provider PublicId is dynamic and remains bound across context, challenge, proof, and signed decision", async () => {
  for (const publicId of [COURSE, "PROVIDER:course-2026", "provider_course-layout-2"]) {
    const s = await setup({ publicId });
    const challenge = await issueChallenge(s.handler, publicId);
    if (challenge.response.status !== 200 || challenge.body.publicId !== publicId) {
      throw new Error(`dynamic identity challenge rejected: ${publicId}`);
    }
    const bindingRead = s.calls.find((call) =>
      call.path === "/rest/v1/soulgolf_device_course_cache_bindings"
    );
    const challengeWrite = s.calls.find((call) =>
      call.path === "/rest/v1/soulgolf_device_cache_challenges" && call.method === "POST"
    );
    if (bindingRead?.query.get("public_id") !== `eq.${publicId}` ||
        JSON.parse(challengeWrite?.body || "{}").public_id !== publicId) {
      throw new Error("provider identity was not carried into its trusted binding and challenge");
    }
    const response = await authorize(s, challenge.body);
    if (response.status !== 200) throw new Error(`dynamic authorization rejected: ${publicId}`);
    const envelope = await response.json();
    const payload = Uint8Array.from(atob(envelope.signedDecision.payloadBase64), (c) => c.charCodeAt(0));
    const signature = Uint8Array.from(atob(envelope.signedDecision.signatureBase64), (c) => c.charCodeAt(0));
    if (!await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, s.signerPair.publicKey,
      asBuffer(fromDer(signature)), asBuffer(payload))) throw new Error("dynamic decision signature invalid");
    const decision = JSON.parse(new TextDecoder().decode(payload));
    if (decision.publicId !== publicId) throw new Error("signed decision used a different provider identity");
    const challengeConsume = s.calls.find((call) =>
      call.path === "/rest/v1/soulgolf_device_cache_challenges" && call.method === "PATCH"
    );
    if (challengeConsume?.query.get("public_id") !== `eq.${publicId}`) {
      throw new Error("challenge consumption was not scoped to the provider identity");
    }
  }
});

Deno.test("valid-shaped provider identity cannot authorize a different member binding", async () => {
  const s = await setup({ publicId: "PROVIDER:course-2026", bindingPublicId: "OTHER-COURSE" });
  const result = await issueChallenge(s.handler, "PROVIDER:course-2026");
  if (result.response.status !== 403 || result.body.error !== "DEVICE_COURSE_BINDING_UNAVAILABLE") {
    throw new Error("mismatched provider binding did not fail closed");
  }
});

Deno.test("context reads use schema-valid member-only entitlement filter and server key", async () => {
  const s = await setup();
  const challenge = await issueChallenge(s.handler);
  if (challenge.response.status !== 200) {
    throw new Error("schema-valid context read did not succeed");
  }
  const entitlementCall = s.calls.find((call) =>
    call.path === "/rest/v1/membership_entitlements"
  );
  if (
    !entitlementCall || entitlementCall.query.get("member_id") !==
      `eq.${MEMBER}` || entitlementCall.query.has("installation_scope") ||
    entitlementCall.query.get("entitlement_key") !== "eq.soulanova_all_access" ||
    entitlementCall.query.get("provider") !== "in.(revenuecat,soulanova_vip)"
  ) throw new Error("membership query did not match its account-scoped schema");
  if (
    entitlementCall.headers.get("apikey") !== "sb_secret_synthetic" ||
    entitlementCall.headers.has("authorization")
  ) throw new Error("service-role PostgREST key header contract changed");
  const authCall = s.calls.find((call) => call.path === "/auth/v1/user");
  if (
    authCall?.headers.get("apikey") !== "sb_publishable_synthetic" ||
    authCall.headers.get("authorization") !== "Bearer synthetic-user-token"
  ) throw new Error("member Auth lookup header contract changed");
});

Deno.test("active six-month VIP entitlement grants the authenticated SoulGolf cache path", async () => {
  const s = await setup({ entitlementProvider: "soulanova_vip" });
  const challenge = await issueChallenge(s.handler);
  if (challenge.response.status !== 200) {
    throw new Error(`VIP challenge rejected: ${challenge.response.status}`);
  }
  const response = await authorize(s, challenge.body);
  if (response.status !== 200) {
    throw new Error(`VIP authorization rejected: ${response.status}`);
  }
  const envelope = await response.json();
  const payload = Uint8Array.from(
    atob(envelope.signedDecision.payloadBase64),
    (c) => c.charCodeAt(0),
  );
  const signature = Uint8Array.from(
    atob(envelope.signedDecision.signatureBase64),
    (c) => c.charCodeAt(0),
  );
  if (!await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    s.signerPair.publicKey,
    asBuffer(fromDer(signature)),
    asBuffer(payload),
  )) throw new Error("VIP decision signature was invalid");
  const decision = JSON.parse(new TextDecoder().decode(payload));
  if (decision.decision !== "allow" || decision.memberScope !== MEMBER) {
    throw new Error("valid VIP did not produce a member-bound allow");
  }
  const entitlementCall = s.calls.find((call) =>
    call.path === "/rest/v1/membership_entitlements"
  );
  if (
    !entitlementCall || entitlementCall.query.get("member_id") !== `eq.${MEMBER}` ||
    entitlementCall.query.has("installation_scope")
  ) throw new Error("VIP lookup was not schema-valid and member-scoped");
});

Deno.test("challenge is one-use; replay is rejected before another proof can be signed", async () => {
  const s = await setup(),
    challenge = await issueChallenge(s.handler),
    first = await authorize(s, challenge.body),
    replay = await authorize(s, challenge.body);
  if (
    first.status !== 200 || replay.status !== 403 ||
    (await replay.json()).error !== "CHALLENGE_EXPIRED_OR_USED"
  ) throw new Error("replay control failed");
});

Deno.test("invalid device signature consumes the challenge and fails closed", async () => {
  const s = await setup(),
    challenge = await issueChallenge(s.handler),
    invalid = await authorize(s, challenge.body, b64(fixedBytes(70)));
  if (
    invalid.status !== 403 ||
    (await invalid.json()).error !== "DEVICE_PROOF_REJECTED"
  ) throw new Error("invalid proof accepted");
  const replay = await authorize(s, challenge.body);
  if (replay.status !== 403) {
    throw new Error("failed proof challenge was reusable");
  }
});

Deno.test("current provider cancellation and device revocation return signed purge decisions", async () => {
  for (
    const overrides of [{ providerStatus: "cancelled" }, {
      deviceRevoked: true,
    }, { entitlementStatus: "revoked" }]
  ) {
    const s = await setup(overrides),
      challenge = await issueChallenge(s.handler),
      response = await authorize(s, challenge.body);
    if (response.status !== 200) {
      throw new Error("revocation proof not returned");
    }
    const envelope = await response.json(), signed = envelope.signedDecision;
    const bytes = Uint8Array.from(
      atob(signed.payloadBase64),
      (c) => c.charCodeAt(0),
    );
    const sig = Uint8Array.from(
      atob(signed.signatureBase64),
      (c) => c.charCodeAt(0),
    );
    if (
      !await crypto.subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        s.signerPair.publicKey,
        asBuffer(fromDer(sig)),
        asBuffer(bytes),
      )
    ) throw new Error("purge signature invalid");
    const decision = JSON.parse(new TextDecoder().decode(bytes));
    if (decision.decision !== "purge" || decision.purge !== true ||
      decision.bindingRevision !== 3 || decision.sourceAcquisitionSHA256 !== "c".repeat(64)) {
      throw new Error("revocation not represented as purge");
    }
  }
});

Deno.test("authorization re-reads the current Development provider row after the challenge", async () => {
  const s = await setup();
  const challenge = await issueChallenge(s.handler);
  s.provider.status = "cancelled";
  s.provider.revision = 2;
  s.provider.updated_at = new Date(NOW).toISOString();
  const response = await authorize(s, challenge.body);
  if (response.status !== 200) {
    throw new Error("current state did not produce a signed decision");
  }
  const envelope = await response.json();
  const bytes = Uint8Array.from(
    atob(envelope.signedDecision.payloadBase64),
    (c) => c.charCodeAt(0),
  );
  const payload = JSON.parse(new TextDecoder().decode(bytes));
  if (
    payload.decision !== "purge" || payload.providerStatusRevision !== 2 ||
    payload.providerStatusActive !== false
  ) {
    throw new Error("stale pre-challenge provider state was used");
  }
  if (
    s.calls.filter((call) =>
      call.path.endsWith("soulgolf_provider_subscription_status")
    ).length < 2
  ) {
    throw new Error("provider status was not re-read");
  }
});

Deno.test("decision sequence is monotonic and signature pins support overlap rotation", async () => {
  const s = await setup();
  const oldPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  ) as CryptoKeyPair;
  const oldSpki = new Uint8Array(
    await crypto.subtle.exportKey("spki", oldPair.publicKey),
  );
  const oldKeyId = hex(
    new Uint8Array(await crypto.subtle.digest("SHA-256", oldSpki)),
  );
  const pins = new Map([[oldKeyId, oldPair.publicKey], [
    s.signerKeyId,
    s.signerPair.publicKey,
  ]]);
  const verify = async (
    envelope: Record<string, any>,
    previousSequence: number,
  ) => {
    const signed = envelope.signedDecision;
    const bytes = Uint8Array.from(
      atob(signed.payloadBase64),
      (c) => c.charCodeAt(0),
    );
    if (b64(bytes) !== signed.payloadBase64) return null;
    const decision = JSON.parse(new TextDecoder().decode(bytes));
    const pin = pins.get(decision.signerKeyId);
    if (
      !pin || !Number.isSafeInteger(decision.decisionSequence) ||
      decision.decisionSequence <= previousSequence
    ) return null;
    const der = Uint8Array.from(
      atob(signed.signatureBase64),
      (c) => c.charCodeAt(0),
    );
    if (
      !await crypto.subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        pin,
        asBuffer(fromDer(der)),
        asBuffer(bytes),
      )
    ) return null;
    return decision;
  };
  const firstChallenge = await issueChallenge(s.handler);
  const first = await authorize(s, firstChallenge.body);
  const firstEnvelope = await first.json();
  const accepted = await verify(firstEnvelope, 0);
  if (!accepted || accepted.decisionSequence !== 1) {
    throw new Error("first pinned decision rejected");
  }

  const secondChallenge = await issueChallenge(s.handler);
  const second = await authorize(s, secondChallenge.body);
  const secondEnvelope = await second.json();
  const next = await verify(secondEnvelope, accepted.decisionSequence);
  if (!next || next.decisionSequence !== 2) {
    throw new Error("next monotonic decision rejected");
  }
  if (await verify(firstEnvelope, next.decisionSequence)) {
    throw new Error("old signed decision rollback accepted");
  }
  pins.delete(s.signerKeyId);
  if (await verify(secondEnvelope, 0)) {
    throw new Error("untrusted signer pin accepted");
  }
});

Deno.test("origin, missing auth, wrong course, and missing entitlement do not grant access", async () => {
  const s = await setup();
  const origin = await s.handler(
    new Request("https://function.invalid", {
      method: "POST",
      headers: {
        origin: "https://attacker.invalid",
        authorization: "Bearer synthetic-user-token",
      },
      body: "{}",
    }),
  );
  const unauth = await s.handler(
    new Request("https://function.invalid", { method: "POST", body: "{}" }),
  );
  const wrongCourse = await s.handler(
    new Request("https://function.invalid", {
      method: "POST",
      headers: { authorization: "Bearer synthetic-user-token" },
      body: JSON.stringify({
        action: "challenge",
        publicId: "invalid id",
        installationScope: INSTALL,
      }),
    }),
  );
  if (
    origin.status !== 403 || unauth.status !== 401 || wrongCourse.status !== 400
  ) throw new Error("request gate failed");
  const missing = await setup({ includeEntitlement: false }),
    challenge = await issueChallenge(missing.handler);
  if (challenge.response.status !== 200) {
    throw new Error("bound device could not request revocation proof");
  }
  const response = await authorize(missing, challenge.body);
  if (
    response.status !== 200 || (await response.json()).signedDecision == null
  ) {
    throw new Error(
      "missing entitlement should receive signed purge when member revision is present",
    );
  }
});

Deno.test("source is pinned to Development and absent signing configuration fails closed", async () => {
  const unavailable = createHandler({
    env: { SUPABASE_URL: "https://production.invalid" },
    fetchImpl: fetch,
    now: () => NOW,
    diagnosticLogger: () => {},
  });
  const response = await unavailable(
    new Request("https://function.invalid", {
      method: "POST",
      headers: { authorization: "Bearer x" },
      body: "{}",
    }),
  );
  if (
    response.status !== 503 ||
    (await response.json()).error !== "CACHE_ACCESS_UNAVAILABLE"
  ) throw new Error("environment gate failed");
});

Deno.test("initialization diagnostics identify config failure without values", async () => {
  const privateMarker = "synthetic-private-marker-never-log";
  const baseEnv = {
    SUPABASE_URL: "https://rhkaerduobytsmezllpe.supabase.co",
    SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({
      default: "sb_publishable_synthetic",
    }),
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: "sb_secret_synthetic" }),
    SOULGOLF_CACHE_ACCESS_SIGNER_PKCS8_BASE64: privateMarker,
    SOULGOLF_CACHE_ACCESS_SIGNER_KEY_ID: "a".repeat(64),
    SB_EXECUTION_ID: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  };
  const cases = [
    {
      changes: { SUPABASE_URL: "https://production.invalid" },
      category: "CONFIG_PROJECT_URL_MISMATCH",
    },
    {
      changes: { SUPABASE_PUBLISHABLE_KEYS: "{}" },
      category: "CONFIG_PUBLISHABLE_KEY_INVALID",
    },
    {
      changes: { SUPABASE_SECRET_KEYS: "{}" },
      category: "CONFIG_SECRET_KEY_INVALID",
    },
    {
      changes: { SOULGOLF_CACHE_ACCESS_SIGNER_PKCS8_BASE64: undefined },
      category: "CONFIG_SIGNER_PRIVATE_KEY_MISSING",
    },
    {
      changes: { SOULGOLF_CACHE_ACCESS_SIGNER_KEY_ID: "not-a-fingerprint" },
      category: "CONFIG_SIGNER_KEY_ID_INVALID",
    },
  ] as const;
  let fetchCalls = 0;
  for (const item of cases) {
    const records: Record<string, unknown>[] = [];
    const unavailable = createHandler({
      env: { ...baseEnv, ...item.changes },
      fetchImpl: async () => {
        fetchCalls += 1;
        return new Response(null, { status: 500 });
      },
      diagnosticLogger: (record) => records.push(record),
    });
    const response = await unavailable(
      new Request("https://function.invalid", {
        method: "POST",
        headers: { authorization: "Bearer synthetic-user-token" },
        body: JSON.stringify({
          action: "challenge",
          publicId: COURSE,
          installationScope: INSTALL,
        }),
      }),
    );
    if (
      response.status !== 503 ||
      (await response.json()).error !== "CACHE_ACCESS_UNAVAILABLE"
    ) throw new Error("configuration failure did not fail closed");
    assertSafeDiagnostic(records, "configuration-init", item.category, [
      privateMarker,
      "sb_publishable_synthetic",
      "sb_secret_synthetic",
      MEMBER,
      INSTALL,
      "synthetic-user-token",
    ]);
  }
  if (fetchCalls !== 0) throw new Error("configuration failure made a request");
});

Deno.test("challenge context-read diagnostics report only safe category and execution ID", async () => {
  const s = await setup({ failAt: "context-read", failStatus: 503 });
  const challenge = await issueChallenge(s.handler);
  if (
    challenge.response.status !== 503 ||
    challenge.body.error !== "CACHE_ACCESS_UNAVAILABLE"
  ) throw new Error("context-read error response changed");
  assertSafeDiagnostic(s.diagnostics, "context-read", "UPSTREAM_UNAVAILABLE", [
    MEMBER,
    INSTALL,
    "synthetic-user-token",
    "sb_secret_synthetic",
  ]);
});

Deno.test("challenge-insert diagnostics identify rejected write without request data", async () => {
  const s = await setup({ failAt: "challenge-insert", failStatus: 403 });
  const challenge = await issueChallenge(s.handler);
  if (
    challenge.response.status !== 503 ||
    challenge.body.error !== "CACHE_ACCESS_UNAVAILABLE"
  ) throw new Error("challenge insert failure did not fail closed");
  assertSafeDiagnostic(s.diagnostics, "challenge-insert", "UPSTREAM_FORBIDDEN", [
    MEMBER,
    INSTALL,
    "synthetic-user-token",
    "sb_secret_synthetic",
  ]);
});

Deno.test("review migration stays metadata-only and forces service-role-only RLS", async () => {
  const sql = await Deno.readTextFile(
    "supabase/review/20261120_soulgolf_cloud_device_cache_access.sql",
  );
  for (
    const table of [
      "soulgolf_device_cache_enrollments",
      "soulgolf_device_course_cache_bindings",
      "soulgolf_device_cache_challenges",
    ]
  ) {
    if (!sql.includes(`create table public.${table}`)) {
      throw new Error(`missing table ${table}`);
    }
  }
  if (
    !sql.includes(
      "course_expires_at = course_fetched_at + interval '365 days'",
    ) ||
    !sql.includes("enable row level security") ||
    !sql.includes("force row level security") ||
    !sql.includes("to service_role") ||
    !sql.includes("from public, anon, authenticated") ||
    !sql.includes(
      "create table public.soulgolf_member_entitlement_revisions",
    ) ||
    !sql.includes(
      "create sequence public.soulgolf_cache_access_proof_sequence",
    ) ||
    !sql.includes(
      "after insert or update or delete on public.membership_entitlements",
    ) ||
    !sql.includes("public_key_x963_sha256") ||
    !sql.includes("client_certificate_sha256")
  ) throw new Error("migration RLS or retention contract missing");
  if (
    /grant\s+[^;]*\bto\s+(public|anon|authenticated)\b/i.test(sql) ||
    /insert\s+into\s+public\.(soulgolf_device_cache_enrollments|soulgolf_device_course_cache_bindings)/i
      .test(sql) ||
    /\b(stracka_payload|gps_geometry|course_imagery)\b/i.test(sql)
  ) throw new Error("unsafe grant, real binding, or licensed payload found");
  if (
    (sql.match(/\$\$/g) ?? []).length !== 8 ||
    !sql.trim().startsWith("-- REVIEW ONLY")
  ) {
    throw new Error("review guard or PostgreSQL DO delimiter check failed");
  }
});
