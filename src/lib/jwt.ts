import { jwtVerify, errors as JoseErrors } from "jose";

const JWT_COMPACT =
  /^[A-Za-z0-9_-]+={0,2}\.[A-Za-z0-9_-]+={0,2}\.[A-Za-z0-9_-]+={0,2}$/;

export function extractJwt(rawBody: string): string | null {
  let text = rawBody.trim();
  if (text === "") {
    return null;
  }

  if (text.startsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed !== "string") {
        return null;
      }
      text = parsed.trim();
    } catch {
      return null;
    }
  }

  if (!JWT_COMPACT.test(text)) {
    return null;
  }

  return text;
}

function decodeProtectedHeader(token: string): { alg?: unknown } | null {
  const headerPart = token.split(".")[0];
  if (!headerPart) {
    return null;
  }

  try {
    const json = Buffer.from(headerPart, "base64url").toString("utf8");
    const header: unknown = JSON.parse(json);
    if (header === null || typeof header !== "object" || Array.isArray(header)) {
      return null;
    }
    return header as { alg?: unknown };
  } catch {
    return null;
  }
}

export async function verifyDialpadJwt(
  token: string,
  secret: string,
): Promise<Record<string, unknown> | null> {
  const header = decodeProtectedHeader(token);
  if (!header || header.alg !== "HS256") {
    return null;
  }

  try {
    const { payload, protectedHeader } = await jwtVerify(
      token,
      new TextEncoder().encode(secret),
      { algorithms: ["HS256"] },
    );

    if (protectedHeader.alg !== "HS256") {
      return null;
    }

    if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
      return null;
    }

    return payload as Record<string, unknown>;
  } catch (error) {
    if (
      error instanceof JoseErrors.JOSEError ||
      error instanceof Error
    ) {
      return null;
    }
    return null;
  }
}
