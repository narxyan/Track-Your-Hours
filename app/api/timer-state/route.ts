import {
  claimAnonymousVault,
  readTimerState,
  writeTimerState,
} from "../../../db";
import {
  type TimerState,
  isTimerState,
} from "../../../lib/timer-state";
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

const MAX_STATE_BYTES = 64 * 1024;

function cleanTimerState(state: TimerState): TimerState {
  return {
    version: 1,
    activeId: state.activeId,
    updatedAt: state.updatedAt,
    activities: state.activities.map((activity) => ({
      id: activity.id,
      name: activity.name,
      accumulatedMs: activity.accumulatedMs,
      startedAt: activity.startedAt,
    })),
  };
}

export async function GET(request: Request) {
  try {
    enforceRateLimit(request, "timer:get", 120);
    const key = getRecoveryKey(request);
    if (!key) throw new ApiError(401, "A valid recovery key is required");

    const row = await readTimerState(await hashSecret(key));
    let state: TimerState | null = null;
    if (row) {
      try {
        const candidate: unknown = JSON.parse(row.state);
        if (isTimerState(candidate)) state = cleanTimerState(candidate);
      } catch {
        state = null;
      }
    }
    return jsonResponse({ state });
  } catch (error) {
    return apiErrorResponse(error, "Timer storage is unavailable");
  }
}

export async function PUT(request: Request) {
  try {
    enforceRateLimit(request, "timer:put", 120);
    requireSameOrigin(request);
    const key = getRecoveryKey(request);
    if (!key) throw new ApiError(401, "A valid recovery key is required");

    const payload = await readJsonBody(request, MAX_STATE_BYTES);
    if (!payload || typeof payload !== "object" || !("state" in payload)) {
      throw new ApiError(400, "Invalid timer state");
    }
    const candidate = (payload as { state?: unknown }).state;
    if (!isTimerState(candidate)) {
      throw new ApiError(400, "Invalid timer state");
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

    const state = cleanTimerState(candidate);
    await writeTimerState(keyHash, JSON.stringify(state), state.updatedAt);
    return jsonResponse({ saved: true });
  } catch (error) {
    return apiErrorResponse(error, "Timer state could not be saved");
  }
}
