import {
  claimAnonymousVault,
  readChantingState,
  writeChantingState,
} from "../../../db";
import {
  type ChantingState,
  type MalaRecord,
  isChantingState,
  isMalaRecord,
} from "../../../lib/chanting-state";
import {
  ApiError,
  anonymousCreationBucket,
  apiErrorResponse,
  enforceRateLimit,
  getRecoveryKey,
  hashSecret,
  jsonResponse,
  readJsonBody,
  requireSameOrigin,
} from "../../../lib/server/security";

const MAX_STATE_BYTES = 8 * 1024;

function cleanState(state: ChantingState): ChantingState {
  return {
    version: 1,
    currentCount: state.currentCount,
    totalMalas: state.totalMalas,
    updatedAt: state.updatedAt,
  };
}

function cleanRecord(record: MalaRecord): MalaRecord {
  return {
    id: record.id,
    sequence: record.sequence,
    completedAt: record.completedAt,
  };
}

export async function GET(request: Request) {
  try {
    enforceRateLimit(request, "chanting:get", 120);
    const key = getRecoveryKey(request);
    if (!key) throw new ApiError(401, "A valid recovery key is required");

    const result = await readChantingState(await hashSecret(key));
    const candidateState = result.state
      ? { version: 1 as const, ...result.state }
      : null;
    const state = isChantingState(candidateState)
      ? cleanState(candidateState)
      : null;
    const records = result.records
      .filter(isMalaRecord)
      .map(cleanRecord);
    return jsonResponse({ state, records });
  } catch (error) {
    return apiErrorResponse(error, "Chanting storage is unavailable");
  }
}

export async function PUT(request: Request) {
  try {
    enforceRateLimit(request, "chanting:put", 240);
    requireSameOrigin(request);
    const key = getRecoveryKey(request);
    if (!key) throw new ApiError(401, "A valid recovery key is required");

    const payload = await readJsonBody(request, MAX_STATE_BYTES);
    if (!payload || typeof payload !== "object" || !("state" in payload)) {
      throw new ApiError(400, "Invalid chanting state");
    }
    const body = payload as { state?: unknown; record?: unknown };
    if (!isChantingState(body.state)) {
      throw new ApiError(400, "Invalid chanting state");
    }
    if (body.record !== undefined && !isMalaRecord(body.record)) {
      throw new ApiError(400, "Invalid chanting record");
    }
    if (
      body.record &&
      (body.record.sequence > body.state.totalMalas ||
        body.record.completedAt > body.state.updatedAt)
    ) {
      throw new ApiError(400, "Chanting record does not match the saved state");
    }

    const keyHash = await hashSecret(key);
    const mayWrite = await claimAnonymousVault(
      keyHash,
      await anonymousCreationBucket(request),
    );
    if (!mayWrite) {
      throw new ApiError(
        429,
        "Too many new anonymous vaults were created from this network. Try again later.",
        { "Retry-After": "3600" },
      );
    }

    const state = cleanState(body.state);
    const record = body.record ? cleanRecord(body.record) : undefined;
    await writeChantingState(keyHash, state, record);
    return jsonResponse({ saved: true });
  } catch (error) {
    return apiErrorResponse(error, "Chanting state could not be saved");
  }
}
