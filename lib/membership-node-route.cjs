'use strict';

const HEADER_ALLOWLIST = new Set([
  'authorization', 'content-type', 'origin', 'stripe-signature', 'x-revenuecat-webhook-signature'
]);

async function requestFromNode(req, { rawBody = false } = {}) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers || {})) {
    const normalized = key.toLowerCase();
    if (HEADER_ALLOWLIST.has(normalized) && typeof value === 'string') headers.set(normalized, value);
  }
  let bytes;
  if (req.body !== undefined) {
    if (Buffer.isBuffer(req.body)) bytes = req.body;
    else if (typeof req.body === 'string') bytes = Buffer.from(req.body);
    else if (!rawBody) bytes = Buffer.from(JSON.stringify(req.body));
    else throw new Error('raw_webhook_body_required');
    if (bytes.length > 64 * 1024) throw new Error('request_body_too_large');
  } else {
    const parts = [];
    let size = 0;
    for await (const partValue of req) {
      const part = Buffer.isBuffer(partValue) ? partValue : Buffer.from(partValue);
      size += part.length;
      if (size > 64 * 1024) throw new Error('request_body_too_large');
      parts.push(part);
    }
    bytes = Buffer.concat(parts);
  }
  const method = String(req.method || 'GET').toUpperCase();
  return new Request('https://membership.invalid/api/membership', {
    method,
    headers,
    ...(['GET', 'HEAD'].includes(method) || !bytes?.length ? {} : { body: bytes })
  });
}

async function sendResponse(res, response) {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.end(await response.text());
}

function failure(res, status = 503, code = 'MEMBERSHIP_UNAVAILABLE') {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'private, no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.end(JSON.stringify({ version: 1, error: { code, message: 'Membership service is temporarily unavailable.' } }));
}

module.exports = { requestFromNode, sendResponse, failure };
