import {
  MAX_ACTIVITIES,
  isActivityId,
  isSafeActivityName,
  isSafeNonNegativeInteger,
  isSafeTimestamp,
} from "./data-constraints";

export type Activity = {
  id: string;
  name: string;
  accumulatedMs: number;
  startedAt: number | null;
};

export type TimerState = {
  version: 1;
  activities: Activity[];
  activeId: string;
  updatedAt: number;
};

export const KEY_STORAGE = "track-your-hours:recovery-key";
export const STATE_STORAGE = "track-your-hours:state";

export const initialTimerState: TimerState = {
  version: 1,
  activities: [
    { id: "coding", name: "Coding", accumulatedMs: 0, startedAt: null },
  ],
  activeId: "coding",
  updatedAt: 0,
};

export function formatDuration(activity: Activity, now: number) {
  const runningMs = activity.startedAt
    ? Math.max(0, now - activity.startedAt)
    : 0;
  const totalSeconds = Math.floor(
    Math.max(0, activity.accumulatedMs + runningMs) / 1000,
  );
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function elapsedMs(activity: Activity, now: number) {
  return (
    activity.accumulatedMs +
    (activity.startedAt ? Math.max(0, now - activity.startedAt) : 0)
  );
}

export function isTimerState(value: unknown): value is TimerState {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<TimerState>;
  if (!(
    candidate.version === 1 &&
    isActivityId(candidate.activeId) &&
    isSafeTimestamp(candidate.updatedAt) &&
    Array.isArray(candidate.activities) &&
    candidate.activities.length > 0 &&
    candidate.activities.length <= MAX_ACTIVITIES &&
    candidate.activities.every(
      (activity) =>
        activity &&
        isActivityId(activity.id) &&
        isSafeActivityName(activity.name) &&
        isSafeNonNegativeInteger(activity.accumulatedMs) &&
        (activity.startedAt === null || isSafeTimestamp(activity.startedAt)),
    )
  )) return false;

  const ids = candidate.activities.map((activity) => activity.id);
  return (
    new Set(ids).size === ids.length &&
    ids.includes(candidate.activeId)
  );
}

export function parseTimerState(value: string | null) {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return isTimerState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
