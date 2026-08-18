export const MAX_ACTIVITIES = 200;
export const MAX_ACTIVITY_NAME_LENGTH = 48;
export const MAX_MALA_RECORDS_RETURNED = 10_000;
export const MAX_TOTAL_MALAS = 10_000_000;
export const MAX_FUTURE_CLOCK_SKEW_MS = 10 * 60 * 1000;

const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function containsControlCharacter(value: string) {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 31 || code === 127) return true;
  }
  return false;
}

export function isUuidV4(value: unknown): value is string {
  return typeof value === "string" && UUID_V4_PATTERN.test(value);
}

export function isRecoveryKey(value: unknown): value is string {
  return isUuidV4(value);
}

export function isActivityId(value: unknown): value is string {
  return value === "coding" || isUuidV4(value);
}

export function isSafeNonNegativeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) >= 0;
}

export function isSafeTimestamp(
  value: unknown,
  now = Date.now(),
): value is number {
  return (
    isSafeNonNegativeInteger(value) &&
    Number(value) <= now + MAX_FUTURE_CLOCK_SKEW_MS
  );
}

export function isSafeActivityName(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= MAX_ACTIVITY_NAME_LENGTH &&
    value.trim() === value &&
    !containsControlCharacter(value)
  );
}
