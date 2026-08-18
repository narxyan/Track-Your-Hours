import { isRecoveryKey } from "../data-constraints";

const encoder = new TextEncoder();
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const MAX_RATE_BUCKETS = 5_000;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly headers?: HeadersInit,
  ) {
    super(message);
  }
}

export function jsonResponse(data: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", "no-store, max-age=0");
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(JSON.stringify(data), { ...init, headers });
}

export function apiErrorResponse(error: unknown, fallbackMessage: string) {
  if (error instanceof ApiError) {
    return jsonResponse(
      { error: error.message },
      { status: error.status, headers: error.headers },
    );
  }
  return jsonResponse({ error: fallbackMessage }, { status: 503 });
}

export function getRecoveryKey(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return null;
  const key = authorization.slice(7).trim();
  return isRecoveryKey(key) ? key : null;
}

export async function hashSecret(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function clientIdentifier(request: Request) {
  const connectingIp = request.headers.get("cf-connecting-ip");
  if (connectingIp && connectingIp.length <= 64) return connectingIp;

  const forwardedIp = request.headers.get("x-forwarded-for")?.split(",", 1)[0]?.trim();
  if (forwardedIp && forwardedIp.length <= 64) return forwardedIp;
  return "local-client";
}

function pruneRateBuckets(now: number) {
  if (rateBuckets.size < MAX_RATE_BUCKETS) return;
  for (const [key, bucket] of rateBuckets) {
    if (bucket.resetAt <= now || rateBuckets.size >= MAX_RATE_BUCKETS) {
      rateBuckets.delete(key);
    }
    if (rateBuckets.size < MAX_RATE_BUCKETS) break;
  }
}

export function enforceRateLimit(
  request: Request,
  scope: string,
  limit: number,
  windowMs = 60_000,
) {
  const now = Date.now();
  pruneRateBuckets(now);
  const key = `${scope}:${clientIdentifier(request)}`;
  const existing = rateBuckets.get(key);
  const bucket =
    existing && existing.resetAt > now
      ? existing
      : { count: 0, resetAt: now + windowMs };

  if (bucket.count >= limit) {
    const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    throw new ApiError(429, "Too many requests. Please try again shortly.", {
      "Retry-After": String(retryAfter),
    });
  }

  bucket.count += 1;
  rateBuckets.set(key, bucket);
}

export function requireSameOrigin(request: Request) {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") {
    throw new ApiError(403, "Cross-site requests are not allowed");
  }

  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    throw new ApiError(403, "Cross-site requests are not allowed");
  }
}

export async function readJsonBody(request: Request, maxBytes: number) {
  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim();
  if (contentType !== "application/json") {
    throw new ApiError(415, "Content-Type must be application/json");
  }

  const declaredLength = request.headers.get("content-length");
  if (declaredLength) {
    const parsedLength = Number(declaredLength);
    if (!Number.isSafeInteger(parsedLength) || parsedLength < 0) {
      throw new ApiError(400, "Invalid Content-Length header");
    }
    if (parsedLength > maxBytes) {
      throw new ApiError(413, "Request body is too large");
    }
  }

  if (!request.body) throw new ApiError(400, "A JSON body is required");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new ApiError(413, "Request body is too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch {
    throw new ApiError(400, "Request body must be valid JSON");
  }
}

export async function anonymousCreationBucket(request: Request) {
  const hour = Math.floor(Date.now() / 3_600_000);
  return hashSecret(`anonymous-vault:${hour}:${clientIdentifier(request)}`);
}
