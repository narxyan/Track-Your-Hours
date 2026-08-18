import { readChantingState, writeChantingState } from "../../../db";

function recoveryKey(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return null;
  const key = authorization.slice(7).trim();
  return key.length >= 20 && key.length <= 200 ? key : null;
}

async function hashKey(key: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(key),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function validState(value: unknown) {
  if (!value || typeof value !== "object") return false;
  const state = value as Record<string, unknown>;
  return (
    state.version === 1 &&
    Number.isInteger(state.currentCount) &&
    Number(state.currentCount) >= 0 &&
    Number(state.currentCount) < 108 &&
    Number.isInteger(state.totalMalas) &&
    Number(state.totalMalas) >= 0 &&
    typeof state.updatedAt === "number" &&
    Number.isFinite(state.updatedAt)
  );
}

function validRecord(value: unknown) {
  if (value === undefined) return true;
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    record.id.length <= 200 &&
    Number.isInteger(record.sequence) &&
    Number(record.sequence) > 0 &&
    typeof record.completedAt === "number" &&
    Number.isFinite(record.completedAt)
  );
}

export async function GET(request: Request) {
  const key = recoveryKey(request);
  if (!key) return Response.json({ error: "Recovery key required" }, { status: 401 });
  try {
    const result = await readChantingState(await hashKey(key));
    return Response.json({
      state: result.state
        ? { version: 1, ...result.state }
        : null,
      records: result.records,
    });
  } catch {
    return Response.json({ error: "Chanting storage is unavailable" }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  const key = recoveryKey(request);
  if (!key) return Response.json({ error: "Recovery key required" }, { status: 401 });
  try {
    const payload = (await request.json()) as { state?: unknown; record?: unknown };
    if (!validState(payload.state) || !validRecord(payload.record)) {
      return Response.json({ error: "Invalid chanting state" }, { status: 400 });
    }
    const state = payload.state as {
      currentCount: number;
      totalMalas: number;
      updatedAt: number;
    };
    const record = payload.record as
      | { id: string; sequence: number; completedAt: number }
      | undefined;
    await writeChantingState(await hashKey(key), state, record);
    return Response.json({ saved: true });
  } catch {
    return Response.json({ error: "Chanting state could not be saved" }, { status: 503 });
  }
}
