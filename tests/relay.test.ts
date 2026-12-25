import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { SignJWT } from "jose";
import { GET as getHealth } from "../src/app/health/route";
import { POST as postDialpad } from "../src/app/webhook/dialpad/route";
import { DEFAULT_GROK_WEBHOOK_URL } from "../src/lib/config";

const DIALPAD_SECRET = "dialpad-test-secret-value-32bytes!!";
const GROK_TOKEN = "grok-test-bearer-token";
const UPSTREAM_URL = "https://example.test/grok-webhook";

type FetchCall = {
  url: string;
  init: RequestInit;
};

const originalFetch = globalThis.fetch;
const originalEnv = {
  DIALPAD_WEBHOOK_SECRET: process.env.DIALPAD_WEBHOOK_SECRET,
  GROK_WEBHOOK_BEARER_TOKEN: process.env.GROK_WEBHOOK_BEARER_TOKEN,
  GROK_WEBHOOK_URL: process.env.GROK_WEBHOOK_URL,
};

let fetchCalls: FetchCall[] = [];
let logLines: string[] = [];
const originalInfo = console.info;

function restoreEnv(): void {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

function configureSecrets(): void {
  process.env.DIALPAD_WEBHOOK_SECRET = DIALPAD_SECRET;
  process.env.GROK_WEBHOOK_BEARER_TOKEN = GROK_TOKEN;
  process.env.GROK_WEBHOOK_URL = UPSTREAM_URL;
}

async function signHs256(
  payload: Record<string, unknown>,
  secret = DIALPAD_SECRET,
): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .sign(new TextEncoder().encode(secret));
}

function b64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function webhookRequest(
  body: string,
  contentType = "application/jwt",
): Request {
  return new Request("http://relay.test/webhook/dialpad", {
    method: "POST",
    headers: { "content-type": contentType },
    body,
  });
}

async function readJson(response: Response): Promise<unknown> {
  return response.json();
}

beforeEach(() => {
  fetchCalls = [];
  logLines = [];
  console.info = (...args: unknown[]) => {
    logLines.push(args.map(String).join(" "));
  };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    fetchCalls.push({ url: String(input), init: init ?? {} });
    return new Response("upstream-ok", { status: 200 });
  }) as typeof fetch;
  configureSecrets();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  console.info = originalInfo;
  restoreEnv();
});

describe("POST /webhook/dialpad", () => {
  it("verifies a valid HS256 JWT and forwards the decoded payload with Bearer auth", async () => {
    const payload = { call_id: 42, state: "hangup" };
    const token = await signHs256(payload);

    const response = await postDialpad(webhookRequest(`  ${token}  \n`));
    assert.equal(response.status, 200);
    assert.deepEqual(await readJson(response), { ok: true });

    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0]?.url, UPSTREAM_URL);
    assert.equal(fetchCalls[0]?.init.method, "POST");
    const headers = new Headers(fetchCalls[0]?.init.headers);
    assert.equal(headers.get("authorization"), `Bearer ${GROK_TOKEN}`);
    assert.equal(headers.get("content-type"), "application/json");
    assert.deepEqual(JSON.parse(String(fetchCalls[0]?.init.body)), payload);
    assert.ok(fetchCalls[0]?.init.signal);
  });

  it("accepts a JSON-quoted JWT and text/plain bodies", async () => {
    const payload = { event: "sms", direction: "inbound" };
    const token = await signHs256(payload);

    const quoted = await postDialpad(
      webhookRequest(JSON.stringify(token), "application/json"),
    );
    assert.equal(quoted.status, 200);

    const plain = await postDialpad(webhookRequest(token, "text/plain"));
    assert.equal(plain.status, 200);
    assert.equal(fetchCalls.length, 2);
  });

  it("uses the default Grok webhook URL when GROK_WEBHOOK_URL is unset", async () => {
    delete process.env.GROK_WEBHOOK_URL;
    const token = await signHs256({ call_id: 7 });
    const response = await postDialpad(webhookRequest(token));
    assert.equal(response.status, 200);
    assert.equal(fetchCalls[0]?.url, DEFAULT_GROK_WEBHOOK_URL);
  });

  it("rejects an invalid signature with 401 and does not forward", async () => {
    const token = await signHs256({ call_id: 1 }, "wrong-secret-value-32-bytes!!");
    const response = await postDialpad(webhookRequest(token));
    assert.equal(response.status, 401);
    assert.deepEqual(await readJson(response), { ok: false });
    assert.equal(fetchCalls.length, 0);
  });

  it("rejects a tampered JWT with 401", async () => {
    const token = await signHs256({ call_id: 1, state: "ringing" });
    const [header, payload, signature] = token.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({ call_id: 1, state: "hangup" }),
    ).toString("base64url");
    const tampered = `${header}.${tamperedPayload}.${signature}`;
    assert.notEqual(tamperedPayload, payload);

    const response = await postDialpad(webhookRequest(tampered));
    assert.equal(response.status, 401);
    assert.equal(fetchCalls.length, 0);
  });

  it("rejects alg none and non-HS256 algorithms with 401", async () => {
    const noneToken = `${b64url({ alg: "none", typ: "JWT" })}.${b64url({ call_id: 9 })}.`;
    const noneResponse = await postDialpad(webhookRequest(noneToken));
    assert.equal(noneResponse.status, 401);

    const hs512 = await new SignJWT({ call_id: 9 })
      .setProtectedHeader({ alg: "HS512", typ: "JWT" })
      .sign(new TextEncoder().encode(DIALPAD_SECRET));
    const hs512Response = await postDialpad(webhookRequest(hs512));
    assert.equal(hs512Response.status, 401);
    assert.equal(fetchCalls.length, 0);
  });

  it("rejects malformed tokens with 401", async () => {
    const response = await postDialpad(webhookRequest("not-a-jwt"));
    assert.equal(response.status, 401);
    assert.equal(fetchCalls.length, 0);
  });

  it("returns 503 when relay secrets are missing", async () => {
    delete process.env.DIALPAD_WEBHOOK_SECRET;
    delete process.env.GROK_WEBHOOK_BEARER_TOKEN;
    const token = await signHs256({ call_id: 3 });

    const response = await postDialpad(webhookRequest(token));
    assert.equal(response.status, 503);
    assert.deepEqual(await readJson(response), {
      ok: false,
      error: "Relay secrets not configured",
    });
    assert.equal(fetchCalls.length, 0);
  });

  it("returns 503 when only one required secret is missing", async () => {
    delete process.env.GROK_WEBHOOK_BEARER_TOKEN;
    const token = await signHs256({ call_id: 3 });
    const response = await postDialpad(webhookRequest(token));
    assert.equal(response.status, 503);
    assert.equal(fetchCalls.length, 0);
  });

  it("returns 502 when the upstream webhook is not 2xx", async () => {
    globalThis.fetch = (async () =>
      new Response("nope", { status: 500 })) as typeof fetch;
    const token = await signHs256({ call_id: 11 });
    const response = await postDialpad(webhookRequest(token));
    assert.equal(response.status, 502);
    assert.deepEqual(await readJson(response), { ok: false });
  });

  it("returns 502 when the upstream request times out", async () => {
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      assert.ok(init?.signal);
      throw Object.assign(new Error("aborted"), { name: "TimeoutError" });
    }) as typeof fetch;

    const token = await signHs256({ call_id: 12 });
    const response = await postDialpad(webhookRequest(token));
    assert.equal(response.status, 502);
    assert.deepEqual(await readJson(response), { ok: false });
  });

  it("never writes payload contents to operational logs", async () => {
    const payload = {
      from_number: "+15555550100",
      text: "patient appointment reminder",
      contact_name: "Example Patient",
    };
    const token = await signHs256(payload);
    await postDialpad(webhookRequest(token));

    const joined = logLines.join("\n");
    assert.match(joined, /\/webhook\/dialpad/);
    assert.doesNotMatch(joined, /\+15555550100/);
    assert.doesNotMatch(joined, /patient appointment reminder/);
    assert.doesNotMatch(joined, /Example Patient/);
    assert.doesNotMatch(joined, new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  });
});

describe("GET /health", () => {
  it("reports configured secrets without exposing their values", async () => {
    const response = await getHealth();
    assert.equal(response.status, 200);
    const body = await readJson(response);
    assert.deepEqual(body, {
      ok: true,
      configured: { dialpadSecret: true, grokBearerToken: true },
    });
    assert.doesNotMatch(JSON.stringify(body), new RegExp(DIALPAD_SECRET));
    assert.doesNotMatch(JSON.stringify(body), new RegExp(GROK_TOKEN));
  });

  it("reports missing secrets as false", async () => {
    delete process.env.DIALPAD_WEBHOOK_SECRET;
    delete process.env.GROK_WEBHOOK_BEARER_TOKEN;
    const response = await getHealth();
    assert.equal(response.status, 200);
    assert.deepEqual(await readJson(response), {
      ok: true,
      configured: { dialpadSecret: false, grokBearerToken: false },
    });
  });
});
