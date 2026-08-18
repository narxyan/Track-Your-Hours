import {
  MAX_MALA_RECORDS_RETURNED,
  MAX_TOTAL_MALAS,
  isSafeTimestamp,
  isUuidV4,
} from "./data-constraints";

export type MalaRecord = {
  id: string;
  sequence: number;
  completedAt: number;
};

export type ChantingState = {
  version: 1;
  currentCount: number;
  totalMalas: number;
  updatedAt: number;
};

export type ChantingCache = {
  state: ChantingState;
  records: MalaRecord[];
};

export const CHANT_STORAGE = "track-your-hours:chanting";

export const initialChantingState: ChantingState = {
  version: 1,
  currentCount: 0,
  totalMalas: 0,
  updatedAt: 0,
};

export function isChantingState(value: unknown): value is ChantingState {
  if (!value || typeof value !== "object") return false;
  const state = value as Partial<ChantingState>;
  return (
    state.version === 1 &&
    Number.isInteger(state.currentCount) &&
    Number(state.currentCount) >= 0 &&
    Number(state.currentCount) < 108 &&
    Number.isInteger(state.totalMalas) &&
    Number(state.totalMalas) >= 0 &&
    Number(state.totalMalas) <= MAX_TOTAL_MALAS &&
    isSafeTimestamp(state.updatedAt)
  );
}

export function isMalaRecord(value: unknown): value is MalaRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<MalaRecord>;
  return (
    isUuidV4(record.id) &&
    Number.isInteger(record.sequence) &&
    Number(record.sequence) > 0 &&
    Number(record.sequence) <= MAX_TOTAL_MALAS &&
    isSafeTimestamp(record.completedAt)
  );
}

export function parseChantingCache(value: string | null): ChantingCache | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<ChantingCache>;
    if (!isChantingState(parsed.state)) return null;
    const records = Array.isArray(parsed.records)
      ? parsed.records
          .filter(isMalaRecord)
          .slice(0, MAX_MALA_RECORDS_RETURNED)
      : [];
    return { state: parsed.state, records };
  } catch {
    return null;
  }
}
