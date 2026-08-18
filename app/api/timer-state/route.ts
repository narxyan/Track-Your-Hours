import { readTimerState, writeTimerState } from "../../../db";

const MAX_STATE_BYTES = 512_000;

function getRecoveryKey(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return null;
  const key = authorization.slice(7).trim();
  return key.length >= 20 && key.length <= 200 ? key : null;
}

async function hashKey(key: string) {
  const bytes = new TextEncoder().encode(key);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function isValidTimerState(value: unknown) {
  if (!value || typeof value !== "object") return false;
  const candidate = value as {
    version?: unknown;
    activeId?: unknown;
    updatedAt?: unknown;
    activities?: unknown;
  };
  return (
    candidate.version === 1 &&
    typeof candidate.activeId === "string" &&
    typeof candidate.updatedAt === "number" &&
    Number.isFinite(candidate.updatedAt) &&
    Array.isArray(candidate.activities) &&
    candidate.activities.length > 0 &&
    candidate.activities.every((item) => {
      if (!item || typeof item !== "object") return false;
      const activity = item as Record<string, unknown>;
      return (
        typeof activity.id === "string" &&
        activity.id.length <= 200 &&
        typeof activity.name === "string" &&
        activity.name.length > 0 &&
        activity.name.length <= 48 &&
        typeof activity.accumulatedMs === "number" &&
        Number.isFinite(activity.accumulatedMs) &&
        activity.accumulatedMs >= 0 &&
        (activity.startedAt === null ||
          (typeof activity.startedAt === "number" &&
            Number.isFinite(activity.startedAt)))
      );
    })
  );
}

export async function GET(request: Request) {
  const key = getRecoveryKey(request);
  if (!key) return Response.json({ error: "Recovery key required" }, { status: 401 });

  try {
    const row = await readTimerState(await hashKey(key));
    return Response.json({ state: row ? JSON.parse(row.state) : null });
  } catch {
    return Response.json({ error: "Timer storage is unavailable" }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  const key = getRecoveryKey(request);
  if (!key) return Response.json({ error: "Recovery key required" }, { status: 401 });

  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_STATE_BYTES) {
      return Response.json({ error: "Timer state is too large" }, { status: 413 });
    }
    const payload = JSON.parse(raw) as { state?: unknown };
    if (!isValidTimerState(payload.state)) {
      return Response.json({ error: "Invalid timer state" }, { status: 400 });
    }
    const state = payload.state as { updatedAt: number };
    await writeTimerState(await hashKey(key), JSON.stringify(state), state.updatedAt);
    return Response.json({ saved: true });
  } catch {
    return Response.json({ error: "Timer state could not be saved" }, { status: 503 });
  }
}
