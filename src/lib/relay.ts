import {
  getDialpadWebhookSecret,
  getGrokBearerToken,
  getGrokWebhookUrl,
  RELAY_SECRETS_ERROR,
  relaySecretsConfigured,
} from "./config";
import { extractJwt, verifyDialpadJwt } from "./jwt";
import { logOperational } from "./log";

export const MAX_BODY_BYTES = 256 * 1024;
export const UPSTREAM_TIMEOUT_MS = 4000;

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: JSON_HEADERS,
  });
}

async function readRawBody(request: Request): Promise<string | null> {
  const contentLength = request.headers.get("content-length");
  if (contentLength) {
    const length = Number(contentLength);
    if (Number.isFinite(length) && length > MAX_BODY_BYTES) {
      return null;
    }
  }

  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > MAX_BODY_BYTES) {
    return null;
  }

  return new TextDecoder("utf-8").decode(buffer);
}

async function forwardToGrok(payload: Record<string, unknown>): Promise<boolean> {
  const response = await fetch(getGrokWebhookUrl(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getGrokBearerToken()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    redirect: "error",
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });

  // Drain the body so the connection can close. Never inspect or log it.
  await response.arrayBuffer().catch(() => undefined);
  return response.ok;
}

export async function handleDialpadWebhook(request: Request): Promise<Response> {
  const route = "/webhook/dialpad";

  if (!relaySecretsConfigured()) {
    logOperational(route, 503);
    return jsonResponse({ ok: false, error: RELAY_SECRETS_ERROR }, 503);
  }

  let rawBody: string | null;
  try {
    rawBody = await readRawBody(request);
  } catch {
    logOperational(route, 401);
    return jsonResponse({ ok: false }, 401);
  }

  if (rawBody === null) {
    logOperational(route, 401);
    return jsonResponse({ ok: false }, 401);
  }

  const token = extractJwt(rawBody);
  if (!token) {
    logOperational(route, 401);
    return jsonResponse({ ok: false }, 401);
  }

  const payload = await verifyDialpadJwt(token, getDialpadWebhookSecret());
  if (!payload) {
    logOperational(route, 401);
    return jsonResponse({ ok: false }, 401);
  }

  try {
    const forwarded = await forwardToGrok(payload);
    const status = forwarded ? 200 : 502;
    logOperational(route, status);
    return jsonResponse(forwarded ? { ok: true } : { ok: false }, status);
  } catch {
    logOperational(route, 502);
    return jsonResponse({ ok: false }, 502);
  }
}
