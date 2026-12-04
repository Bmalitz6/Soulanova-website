const DEV_REF = "rhkaerduobytsmezllpe";
const DEVELOPMENT_NUMBER = "+18454976548";
const SID = /^SM[a-fA-F0-9]{32}$/;
const E164 = /^\+[1-9][0-9]{7,14}$/;
const STATUSES = new Set(["accepted", "queued", "sending", "sent", "delivered", "failed", "undelivered", "canceled"]);
const xml = (message) => `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${message.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</Message></Response>`;
const emptyXml = `<?xml version="1.0" encoding="UTF-8"?><Response/>`;
const twiml = (body) => new Response(xml(body), { status: 200, headers: { "content-type": "text/xml; charset=utf-8", "cache-control": "no-store" } });
const emptyTwiml = () => new Response(emptyXml, { status: 200, headers: { "content-type": "text/xml; charset=utf-8", "cache-control": "no-store" } });

async function readForm(request, maxBytes = 16_384) {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return { error: 413 };
  const reader = request.body?.getReader();
  if (!reader) return { error: 400 };
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return { error: 413 };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return { params: new URLSearchParams(new TextDecoder().decode(bytes)) };
}

/** @param {{ env?: ((name:string)=>string) | Record<string,string>, fetchImpl?: typeof fetch, cryptoImpl?: Crypto }} options */
export function createMembershipInvitationTwilioHooks({ env, fetchImpl = fetch, cryptoImpl = globalThis.crypto } = {}) {
  const readEnv = typeof env === "function" ? env : (name) => env?.[name] ?? "";
  async function validSignature(url, params, supplied, token) {
    const entries = [...params.entries()].sort(([ka, va], [kb, vb]) => ka === kb
      ? (va < vb ? -1 : va > vb ? 1 : 0)
      : (ka < kb ? -1 : ka > kb ? 1 : 0));
    const payload = url + entries.map(([key, value]) => `${key}${value}`).join("");
    const key = await cryptoImpl.subtle.importKey("raw", new TextEncoder().encode(token), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
    const bytes = new Uint8Array(await cryptoImpl.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
    const expected = btoa(String.fromCharCode(...bytes));
    if (expected.length !== supplied.length) return false;
    let diff = 0;
    for (let index = 0; index < expected.length; index++) diff |= expected.charCodeAt(index) ^ supplied.charCodeAt(index);
    return diff === 0;
  }
  const outboundEnabled = () => readEnv("TWILIO_SMS_ENABLED") === "true" && readEnv("TWILIO_A2P_CAMPAIGN_APPROVED") === "true";

  return async function handle(request) {
    if (request.method !== "POST") return new Response("", { status: 405 });
    const project = readEnv("SUPABASE_URL");
    const serviceKey = readEnv("SUPABASE_SERVICE_ROLE_KEY");
    const authToken = readEnv("TWILIO_AUTH_TOKEN");
    const callbackBase = readEnv("TWILIO_CALLBACK_BASE_URL");
    const messagingServiceSid = readEnv("TWILIO_MESSAGING_SERVICE_SID");
    if (project !== `https://${DEV_REF}.supabase.co` || !serviceKey || !authToken
      || callbackBase !== `https://${DEV_REF}.supabase.co/functions/v1/membership-invitation-twilio-hooks`
      || (messagingServiceSid && !/^MG[a-fA-F0-9]{32}$/.test(messagingServiceSid))) return new Response("", { status: 503 });

    const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
    if (contentType !== "application/x-www-form-urlencoded") return new Response("", { status: 415 });
    let parsed;
    try { parsed = await readForm(request); } catch { return new Response("", { status: 400 }); }
    if (parsed.error) return new Response("", { status: parsed.error });
    const params = parsed.params;
    let url;
    try { url = new URL(request.url); } catch { return new Response("", { status: 400 }); }
    const path = url.pathname.endsWith("/status") ? "status" : url.pathname.endsWith("/inbound") ? "inbound" : "";
    if (!path) return new Response("", { status: 404 });
    const signature = request.headers.get("x-twilio-signature") || "";
    try {
      if (!await validSignature(`${callbackBase}/${path}`, params, signature, authToken)) return new Response("", { status: 403 });
    } catch { return new Response("", { status: 403 }); }

    const rpc = async (name, body) => {
      const response = await fetchImpl(`${project}/rest/v1/rpc/${name}`, {
        method: "POST",
        headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, "content-type": "application/json" },
        body: JSON.stringify(body),
        redirect: "error",
      });
      return { ok: response.ok, status: response.status, data: response.ok ? await response.json().catch(() => null) : null };
    };

    if (path === "status") {
      const sid = params.get("MessageSid") || "";
      const status = params.get("MessageStatus") || "";
      const errorCode = params.get("ErrorCode") || null;
      if (!SID.test(sid) || !STATUSES.has(status) || (errorCode !== null && !/^\d{1,8}$/.test(errorCode))) return new Response("", { status: 400 });
      try {
        const result = await rpc("record_membership_invitation_sms_status", { p_sid: sid, p_status: status, p_error_code: errorCode });
        return result.ok ? new Response(null, { status: 204 }) : new Response("", { status: 503 });
      } catch { return new Response("", { status: 503 }); }
    }

    const phone = params.get("From") || "";
    const sid = params.get("MessageSid") || "";
    if (!E164.test(phone) || !SID.test(sid)) return new Response("", { status: 400 });
    const to = params.get("To") || "";
    const inboundServiceSid = params.get("MessagingServiceSid") || "";
    if (to !== DEVELOPMENT_NUMBER || (messagingServiceSid && inboundServiceSid !== messagingServiceSid)) return new Response("", { status: 403 });
    const body = (params.get("Body") || "").trim().toUpperCase();

    if (body === "VIP" || body === "FRIENDS") {
      const benefit = body === "VIP" ? "vip_six_months" : "friends_30";
      try {
        const result = await rpc("record_membership_invitation_sms_optin", { p_phone: phone, p_benefit_key: benefit, p_sid: sid });
        if (!result.ok) return new Response("", { status: 503 });
        const outcome = typeof result.data === "string" ? result.data : result.data?.result ?? result.data?.[0]?.result ?? null;
        if (outcome !== "updated" && outcome !== "duplicate") return new Response("", { status: 503 });
        // Keyword consent is persisted even while the campaign is pending. It never grants VIP/Friends access.
        if (outcome === "duplicate" || !outboundEnabled() || params.get("OptOutType") === "STOP") return emptyTwiml();
        const offer = benefit === "vip_six_months" ? "VIP six-month All Access" : "Friends 30% recurring membership";
        return twiml(`Soulanova: Your request for one ${offer} invitation is recorded. An administrator will send the matching invitation if eligible. No recurring messages. Msg & data rates may apply. Reply STOP to opt out or HELP for help.`);
      } catch { return new Response("", { status: 503 }); }
    }

    if (["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"].includes(body) || params.get("OptOutType") === "STOP") {
      try {
        const result = await rpc("record_membership_invitation_sms_optout", { p_phone: phone, p_sid: sid });
        if (!result.ok) return new Response("", { status: 503 });
        const outcome = typeof result.data === "string" ? result.data : result.data?.result ?? result.data?.[0]?.result ?? null;
        if (outcome !== "updated" && outcome !== "duplicate") return new Response("", { status: 503 });
        if (outcome === "duplicate" || !outboundEnabled() || params.get("OptOutType") === "STOP") return emptyTwiml();
        return twiml("Soulanova: You are opted out and will receive no more invitation texts. Email support@soulanova.com for help.");
      } catch { return new Response("", { status: 503 }); }
    }

    if (body === "HELP" || params.get("OptOutType") === "HELP") {
      // Advanced Opt-Out already sent its configured HELP response.
      if (params.get("OptOutType") === "HELP") return emptyTwiml();
      return outboundEnabled()
        ? twiml("Soulanova VIP and Friends invitation texts. For help, email support@soulanova.com. Reply STOP to opt out.")
        : emptyTwiml();
    }
    if (["START", "UNSTOP"].includes(body) || params.get("OptOutType") === "START") {
      // START clears Twilio's transport block only; a separate VIP/FRIENDS keyword records offer-specific consent.
      if (params.get("OptOutType") === "START" || !outboundEnabled()) return emptyTwiml();
      return twiml("Soulanova: To request one invitation, text VIP or FRIENDS. This does not grant membership access.");
    }
    return emptyTwiml();
  };
}
