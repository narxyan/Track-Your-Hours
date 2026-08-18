"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { KEY_STORAGE } from "../../lib/timer-state";
import {
  CHANT_STORAGE,
  initialChantingState,
  isChantingState,
  isMalaRecord,
  parseChantingCache,
  type ChantingState,
  type MalaRecord,
} from "../../lib/chanting-state";

type SyncState = "local" | "saving" | "saved" | "offline";

function saveCache(state: ChantingState, records: MalaRecord[]) {
  localStorage.setItem(CHANT_STORAGE, JSON.stringify({ state, records }));
}

export default function ChantingPage() {
  const [state, setState] = useState<ChantingState>(initialChantingState);
  const [records, setRecords] = useState<MalaRecord[]>([]);
  const [ready, setReady] = useState(false);
  const [syncState, setSyncState] = useState<SyncState>("local");
  const [resetOpen, setResetOpen] = useState(false);
  const [completion, setCompletion] = useState<number | null>(null);
  const keyRef = useRef("");
  const stateRef = useRef(state);
  const recordsRef = useRef(records);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    recordsRef.current = records;
  }, [records]);

  const persistRemote = useCallback(
    async (next: ChantingState, record?: MalaRecord, key?: string) => {
      const activeKey = key ?? keyRef.current;
      if (!activeKey) return;
      setSyncState("saving");
      try {
        const response = await fetch("/api/chanting-state", {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${activeKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ state: next, record }),
        });
        if (!response.ok) throw new Error();
        setSyncState("saved");
      } catch {
        setSyncState("offline");
      }
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      let key = localStorage.getItem(KEY_STORAGE);
      if (!key) {
        key = crypto.randomUUID();
        localStorage.setItem(KEY_STORAGE, key);
      }
      keyRef.current = key;
      const local = parseChantingCache(localStorage.getItem(CHANT_STORAGE)) ?? {
        state: { ...initialChantingState, updatedAt: Date.now() },
        records: [],
      };
      setState(local.state);
      setRecords(local.records);
      setReady(true);

      try {
        const response = await fetch("/api/chanting-state", {
          headers: { Authorization: `Bearer ${key}` },
        });
        if (!response.ok) throw new Error();
        const payload = (await response.json()) as {
          state?: unknown;
          records?: unknown;
        };
        const remoteState = isChantingState(payload.state) ? payload.state : null;
        const remoteRecords = Array.isArray(payload.records)
          ? payload.records.filter(isMalaRecord)
          : [];
        const chosenState =
          remoteState && remoteState.updatedAt > local.state.updatedAt
            ? remoteState
            : local.state;
        const mergedRecords = Array.from(
          new Map(
            [...local.records, ...remoteRecords].map((record) => [record.id, record]),
          ).values(),
        ).sort((a, b) => b.completedAt - a.completedAt);
        if (cancelled) return;
        setState(chosenState);
        setRecords(mergedRecords);
        saveCache(chosenState, mergedRecords);

        const remoteIds = new Set(remoteRecords.map((record) => record.id));
        const unsynced = local.records.filter((record) => !remoteIds.has(record.id));
        if (!remoteState || local.state.updatedAt > remoteState.updatedAt) {
          await persistRemote(chosenState, undefined, key);
        }
        for (const record of unsynced) {
          await persistRemote(chosenState, record, key);
        }
        if (unsynced.length === 0 && remoteState) setSyncState("saved");
      } catch {
        if (!cancelled) setSyncState("offline");
      }
    };
    void boot();
    return () => {
      cancelled = true;
    };
  }, [persistRemote]);

  const commit = useCallback(
    (change: (current: ChantingState) => {
      state: ChantingState;
      record?: MalaRecord;
    }) => {
      const result = change(stateRef.current);
      const next = { ...result.state, updatedAt: Date.now() };
      const nextRecords = result.record
        ? [result.record, ...recordsRef.current]
        : recordsRef.current;
      stateRef.current = next;
      recordsRef.current = nextRecords;
      setState(next);
      setRecords(nextRecords);
      saveCache(next, nextRecords);
      void persistRemote(next, result.record);
    },
    [persistRemote],
  );

  const addChant = useCallback(() => {
    commit((current) => {
      if (current.currentCount === 107) {
        const sequence = current.totalMalas + 1;
        const record = {
          id: crypto.randomUUID(),
          sequence,
          completedAt: Date.now(),
        };
        setCompletion(sequence);
        window.setTimeout(() => setCompletion(null), 2400);
        return {
          state: { ...current, currentCount: 0, totalMalas: sequence },
          record,
        };
      }
      return {
        state: { ...current, currentCount: current.currentCount + 1 },
      };
    });
  }, [commit]);

  const undoChant = () => {
    if (state.currentCount === 0) return;
    commit((current) => ({
      state: { ...current, currentCount: Math.max(0, current.currentCount - 1) },
    }));
  };

  const resetRound = () => {
    commit((current) => ({ state: { ...current, currentCount: 0 } }));
    setResetOpen(false);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || resetOpen) return;
      const target = event.target as HTMLElement | null;
      if (target?.tagName === "INPUT" || target?.tagName === "BUTTON") return;
      event.preventDefault();
      addChant();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [addChant, resetOpen]);

  useEffect(() => {
    const onOnline = async () => {
      await persistRemote(stateRef.current);
      for (const record of recordsRef.current) {
        await persistRemote(stateRef.current, record);
      }
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [persistRemote]);

  const progress = (state.currentCount / 108) * 100;
  const totalChants = state.totalMalas * 108 + state.currentCount;

  return (
    <main className={ready ? "chant-page is-ready" : "chant-page"}>
      <section className="chant-stage">
        <p className="chant-kicker">One breath. One name. One bead.</p>
        <div className="mala-total">
          <strong>{state.totalMalas.toLocaleString()}</strong>
          <span>{state.totalMalas === 1 ? "mala" : "malas"}</span>
        </div>

        <div className="chant-counter" aria-live="polite">
          <span className="chant-number">{state.currentCount}</span>
          <span className="chant-denominator">of 108</span>
          <div className="chant-progress" aria-hidden="true">
            <span style={{ width: `${progress}%` }} />
          </div>
        </div>

        <button className="chant-button" onClick={addChant}>
          <span>Chant</span>
          <strong>+1</strong>
        </button>
        <div className="chant-secondary">
          <button onClick={undoChant} disabled={state.currentCount === 0}>Undo one</button>
          <span />
          <button onClick={() => setResetOpen(true)} disabled={state.currentCount === 0}>
            Reset round
          </button>
        </div>
        <p className="chant-lifetime">{totalChants.toLocaleString()} lifetime chants</p>
        <div className={`chant-sync chant-sync-${syncState}`}>
          <span />
          {syncState === "saving"
            ? "Saving"
            : syncState === "saved"
              ? "Saved"
              : syncState === "offline"
                ? "Saved on this device"
                : "Device copy"}
        </div>
      </section>

      <section className="mala-history">
        <div className="section-heading">
          <div>
            <p className="home-kicker">Practice record</p>
            <h2>Completed malas</h2>
          </div>
          <span className="history-count">{records.length} records</span>
        </div>
        {records.length === 0 ? (
          <div className="empty-history">
            Your first completed mala will appear here. The record is kept quietly,
            without breaking the practice.
          </div>
        ) : (
          <ol className="history-list">
            {records.map((record) => (
              <li key={record.id}>
                <span className="history-sequence">Mala {record.sequence}</span>
                <time dateTime={new Date(record.completedAt).toISOString()}>
                  {new Intl.DateTimeFormat(undefined, {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  }).format(record.completedAt)}
                </time>
                <span>108 chants</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {completion !== null && (
        <div className="completion-toast" role="status">
          <span>108</span>
          Mala {completion} complete
        </div>
      )}

      {resetOpen && (
        <div className="dialog-backdrop" onMouseDown={() => setResetOpen(false)}>
          <section
            className="dialog"
            onMouseDown={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="chant-reset-title"
          >
            <p className="dialog-eyebrow">Reset this round</p>
            <h2 id="chant-reset-title">Return the bead count to zero?</h2>
            <p className="dialog-copy">
              Your {state.totalMalas.toLocaleString()} completed malas and their records
              will stay exactly as they are.
            </p>
            <div className="dialog-actions">
              <button className="dialog-secondary" onClick={() => setResetOpen(false)}>
                Keep counting
              </button>
              <button className="dialog-primary" onClick={resetRound}>
                Reset to zero
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
