const DEV_REF = "rhkaerduobytsmezllpe";
const CONSENT_VERSION = "sms-opt-in-page-v1";
const PUBLIC_INVITATION_BASE_URL = "https://soulanova-sms-compliance.vercel.app/membership-invitation/";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const E164 = /^\+[1-9][0-9]{7,14}$/;
const cors = (origin: string | null, allowed: string) => ({
  "access-control-allow-origin": origin === allowed ? allowed : "null",
  "access-control-allow-headers": "authorization, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS", "vary": "Origin",
});
const response = (status: number, body: unknown, headers: HeadersInit = {}) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
});
const validName = (value: unknown) => typeof value === "string" && value.trim().length > 0 && value.trim().length <= 80
  && /^[\p{L}\p{M}][\p{L}\p{M}'’ .,-]*$/u.test(value.trim());
const sha256 = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))))
  .map(v => v.toString(16).padStart(2, "0")).join("");
const fixedLog = (executionId: string, stage: string, category: string, status?: number) =>
  console.log(JSON.stringify({ service: "membership-invitation-admin", executionId, stage, category, ...(status ? { httpStatus: status } : {}) }));

Deno.serve(async req => {
  const executionId = crypto.randomUUID();
  const origin = req.headers.get("origin");
  const allowedOrigin = Deno.env.get("SOULANOVA_CHECKOUT_ORIGIN") || "";
  const headers = cors(origin, allowedOrigin);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  let correctProject = false;
  try { correctProject = new URL(supabaseUrl).origin === `https://${DEV_REF}.supabase.co`; } catch { /* invalid config */ }
  if (!correctProject || !serviceKey || !anonKey || !allowedOrigin || origin !== allowedOrigin) {
    fixedLog(executionId, "runtime_config", "CONFIG_INVALID", 503);
    return response(503, { error: { code: "INVITATION_UNAVAILABLE" } }, headers);
  }
  if (req.method !== "POST") return response(405, { error: { code: "METHOD_NOT_ALLOWED" } }, headers);
  const authorization = req.headers.get("authorization") || "";
  const bearer = /^Bearer ([A-Za-z0-9._~-]{20,})$/.exec(authorization)?.[1];
  if (!bearer) return response(401, { error: { code: "AUTH_REQUIRED" } }, headers);
  const baseHeaders = { apikey: anonKey, authorization: `Bearer ${bearer}` };
  let user: Record<string, unknown>;
  try {
    const authRes = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: baseHeaders, redirect: "error" });
    if (!authRes.ok) throw new Error();
    user = await authRes.json();
  } catch { return response(401, { error: { code: "INVALID_SESSION" } }, headers); }
  const actorId = typeof user.id === "string" && UUID.test(user.id) ? user.id : null;
  if (!actorId || !user.email_confirmed_at && !user.confirmed_at) return response(403, { error: { code: "EMAIL_CONFIRMATION_REQUIRED" } }, headers);
  fixedLog(executionId, "administrator_authorization", "CHECK_STARTED");
  let admins: unknown;
  try {
    const adminRes = await fetch(`${supabaseUrl}/rest/v1/membership_admin_roles?member_id=eq.${actorId}&role_key=eq.platform_admin&revoked_at=is.null&select=member_id&limit=2`, {
      headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` }, redirect: "error",
    });
    if (!adminRes.ok) throw new Error();
    admins = await adminRes.json();
  } catch { fixedLog(executionId, "administrator_authorization", "ROLE_LOOKUP_FAILED", 503); return response(503, { error: { code: "ADMIN_CHECK_UNAVAILABLE" } }, headers); }
  if (!Array.isArray(admins) || admins.length !== 1 || admins[0]?.member_id !== actorId) {
    fixedLog(executionId, "administrator_authorization", "ADMIN_DENIED", 403);
    return response(403, { error: { code: "ADMIN_REQUIRED" } }, headers);
  }
  let body: Record<string, unknown>;
  try {
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (bytes.length > 8192) return response(413, { error: { code: "INVALID_REQUEST" } }, headers);
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch { return response(400, { error: { code: "INVALID_REQUEST" } }, headers); }
  const keys = Object.keys(body).sort().join(",");
  if (keys !== "benefit,channel,email,firstName,lastName,phone,requestId,smsConsent"
    || !UUID.test(String(body.requestId || "")) || !["vip_six_months", "friends_30"].includes(String(body.benefit))
    || !validName(body.firstName) || !validName(body.lastName)
    || !["email", "sms", "both"].includes(String(body.channel))) {
    return response(400, { error: { code: "INVALID_REQUEST" } }, headers);
  }
  const channel = String(body.channel);
  const email = typeof body.email === "string" && body.email.trim() ? body.email.trim().toLowerCase() : null;
  const phone = typeof body.phone === "string" && body.phone.trim() ? body.phone.trim() : null;
  if ((channel === "email" || channel === "both") && (!email || email.length > 254 || !EMAIL.test(email))
    || (channel === "sms" || channel === "both") && (!phone || !E164.test(phone) || body.smsConsent !== true)
    || (email && (email.length > 254 || !EMAIL.test(email))) || (phone && !E164.test(phone))) {
    return response(400, { error: { code: "INVALID_REQUEST" } }, headers);
  }
  // The pending carrier campaign is a hard stop before invitation persistence and provider calls.
  const smsRequested = channel === "sms" || channel === "both";
  if (smsRequested && (Deno.env.get("TWILIO_SMS_ENABLED") !== "true" || Deno.env.get("TWILIO_A2P_CAMPAIGN_APPROVED") !== "true")) {
    fixedLog(executionId, "sms_gate", "CAMPAIGN_APPROVAL_PENDING", 409);
    return response(409, { error: { code: "SMS_CAMPAIGN_NOT_APPROVED" } }, headers);
  }
  const accountSid = Deno.env.get("TWILIO_ACCOUNT_SID") || "";
  const authToken = Deno.env.get("TWILIO_AUTH_TOKEN") || "";
  const messageServiceSid = Deno.env.get("TWILIO_MESSAGING_SERVICE_SID") || "";
  const fromNumber = Deno.env.get("TWILIO_FROM_NUMBER") || "";
  const callbackBase = Deno.env.get("TWILIO_CALLBACK_BASE_URL") || "";
  if (smsRequested && (!/^AC[a-fA-F0-9]{32}$/.test(accountSid) || !authToken || (!!messageServiceSid === !!fromNumber)
    || messageServiceSid && !/^MG[a-fA-F0-9]{32}$/.test(messageServiceSid) || fromNumber && !E164.test(fromNumber)
    || callbackBase !== `https://${DEV_REF}.supabase.co/functions/v1/membership-invitation-twilio-hooks`)) {
    fixedLog(executionId, "runtime_config", "TWILIO_CONFIG_INVALID", 503);
    return response(503, { error: { code: "SMS_UNAVAILABLE" } }, headers);
  }
  const token = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  const tokenHash = await sha256(token);
  let row: Record<string, unknown>;
  try {
    const created = await fetch(`${supabaseUrl}/rest/v1/rpc/create_membership_access_invitation_v2`, {
      method: "POST", headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, "content-type": "application/json" },
      body: JSON.stringify({ p_actor: actorId, p_request_id: body.requestId, p_first_name: String(body.firstName).trim(), p_last_name: String(body.lastName).trim(),
        p_email: email, p_phone: phone, p_benefit_key: body.benefit, p_channel: channel, p_sms_consent: body.smsConsent === true,
        p_consent_version: smsRequested ? CONSENT_VERSION : null, p_claim_token_sha256: tokenHash }),
      redirect: "error",
    });
    if (!created.ok) throw new Error();
    row = await created.json();
  } catch { fixedLog(executionId, "invitation_create_rpc", "RPC_REJECTED", 503); return response(503, { error: { code: "INVITATION_CREATE_UNAVAILABLE" } }, headers); }
  if (row.delivery_action === "unauthorized") return response(403, { error: { code: "ADMIN_REQUIRED" } }, headers);
  if (row.delivery_action === "invalid") return response(400, { error: { code: "INVALID_REQUEST" } }, headers);
  if (row.delivery_action === "opted_out") return response(409, { error: { code: "SMS_RECIPIENT_OPTED_OUT" } }, headers);
  if (row.delivery_action === "no_consent") return response(409, { error: { code: "SMS_CONSENT_REQUIRED" } }, headers);
  if (row.delivery_action === "conflict") return response(409, { error: { code: "INVITATION_ALREADY_PENDING" } }, headers);
  if (row.delivery_action === "request_conflict") return response(409, { error: { code: "INVITATION_REQUEST_CONFLICT" } }, headers);
  if (row.delivery_action === "sent") return response(200, { version: 2, benefit: row.benefit_key, channel, emailStatus: row.email_state, smsStatus: row.sms_state, alreadySent: true }, headers);
  if (row.delivery_action !== "send" || !UUID.test(String(row.invitation_id || ""))) return response(409, { error: { code: "INVITATION_IN_PROGRESS" } }, headers);
  // Recipients must land on the public claim flow, never the SSO-protected administrator preview.
  const claimUrl = new URL(PUBLIC_INVITATION_BASE_URL);
  claimUrl.searchParams.set("invitationToken", token);
  const claimLink = claimUrl.toString();
  let emailSent = channel === "sms";
  let twilioSid: string | null = null;
  let providerFailed = false;
  if (email) {
    try {
      const redirect = new URL(claimLink);
      const authUrl = new URL("/auth/v1/otp", supabaseUrl);
      authUrl.searchParams.set("redirect_to", redirect.toString());
      const emailRes = await fetch(authUrl, { method: "POST", headers: { apikey: anonKey, "content-type": "application/json" },
        body: JSON.stringify({ email, create_user: true, data: { first_name: String(body.firstName).trim(), last_name: String(body.lastName).trim(), soulanova_membership_offer: body.benefit } }), redirect: "error" });
      emailSent = emailRes.ok;
      fixedLog(executionId, "email_dispatch", emailSent ? "AUTH_OTP_ACCEPTED" : "AUTH_OTP_REJECTED", emailRes.status);
    } catch { emailSent = false; fixedLog(executionId, "email_dispatch", "AUTH_OTP_NETWORK_ERROR", 503); }
  }
  if (smsRequested) {
    try {
      const form = new URLSearchParams({ To: phone!, Body: `Hi ${String(body.firstName).trim()}, you're invited to Soulanova ${body.benefit === "friends_30" ? "Friends with a 30% recurring membership offer" : "VIP with six months of complimentary All Access"}. Accept: ${claimLink} One invitation only; no recurring messages. Msg & data rates may apply. Reply STOP to opt out or HELP for help.`,
        StatusCallback: `${callbackBase}/status` });
      if (messageServiceSid) form.set("MessagingServiceSid", messageServiceSid); else form.set("From", fromNumber);
      const auth = btoa(`${accountSid}:${authToken}`);
      const smsRes = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, { method: "POST", headers: { authorization: `Basic ${auth}`, "content-type": "application/x-www-form-urlencoded" }, body: form, redirect: "error" });
      const smsBody = smsRes.ok ? await smsRes.json() : null;
      if (smsRes.ok && typeof smsBody?.sid === "string" && /^SM[a-fA-F0-9]{32}$/.test(smsBody.sid)) twilioSid = smsBody.sid;
      else providerFailed = true;
      fixedLog(executionId, "sms_dispatch", twilioSid ? "TWILIO_ACCEPTED" : "TWILIO_REJECTED", smsRes.status);
    } catch { providerFailed = true; fixedLog(executionId, "sms_dispatch", "TWILIO_NETWORK_ERROR", 503); }
  }
  let recorded: unknown;
  try {
    const result = await fetch(`${supabaseUrl}/rest/v1/rpc/finish_membership_access_invitation_delivery_v2`, { method: "POST",
      headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, "content-type": "application/json" },
      body: JSON.stringify({ p_actor: actorId, p_invitation_id: row.invitation_id, p_email_succeeded: emailSent, p_twilio_message_sid: twilioSid }), redirect: "error" });
    if (!result.ok) throw new Error();
    recorded = await result.json();
  } catch { fixedLog(executionId, "delivery_state", "DELIVERY_STATE_RPC_REJECTED", 503); return response(503, { error: { code: "INVITATION_DELIVERY_STATUS_UNAVAILABLE" } }, headers); }
  const state = typeof recorded === "string" ? recorded
    : recorded && typeof recorded === "object" && "result" in recorded ? recorded.result : null;
  if (state !== "sent" && state !== "partial_or_failed") return response(503, { error: { code: "INVITATION_DELIVERY_STATUS_UNAVAILABLE" } }, headers);
  fixedLog(executionId, "delivery_state", state === "sent" ? "DELIVERY_RECORDED_SENT" : "DELIVERY_RECORDED_PARTIAL", state === "sent" ? 200 : 207);
  return response(state === "sent" ? 200 : 207, { version: 2, benefit: body.benefit, channel, emailStatus: emailSent ? "accepted" : email ? "failed" : "not_requested",
    smsStatus: !smsRequested ? "not_requested" : twilioSid ? "queued" : "failed", ...(providerFailed ? { partialDelivery: true } : {}), trackingAvailable: !!twilioSid }, headers);
});
