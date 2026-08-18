"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Activity = {
  id: string;
  name: string;
  accumulatedMs: number;
  startedAt: number | null;
};

type TimerState = {
  version: 1;
  activities: Activity[];
  activeId: string;
  updatedAt: number;
};

type SyncState = "local" | "saving" | "saved" | "offline";

const KEY_STORAGE = "track-your-hours:recovery-key";
const STATE_STORAGE = "track-your-hours:state";

const initialState: TimerState = {
  version: 1,
  activities: [
    { id: "coding", name: "Coding", accumulatedMs: 0, startedAt: null },
  ],
  activeId: "coding",
  updatedAt: 0,
};

function formatDuration(activity: Activity, now: number) {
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

function isTimerState(value: unknown): value is TimerState {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<TimerState>;
  return (
    candidate.version === 1 &&
    typeof candidate.activeId === "string" &&
    typeof candidate.updatedAt === "number" &&
    Array.isArray(candidate.activities) &&
    candidate.activities.length > 0 &&
    candidate.activities.every(
      (activity) =>
        activity &&
        typeof activity.id === "string" &&
        typeof activity.name === "string" &&
        typeof activity.accumulatedMs === "number" &&
        (activity.startedAt === null || typeof activity.startedAt === "number"),
    )
  );
}

function parseState(value: string | null) {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return isTimerState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function ArrowRight() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path d="M5 12h14M14 7l5 5-5 5" />
    </svg>
  );
}

function KeyIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <circle cx="8" cy="12" r="3.5" />
      <path d="M11.5 12H21M17 12v3M20 12v2" />
    </svg>
  );
}

function AdjacentActivity({
  activity,
  now,
  side,
  onSelect,
}: {
  activity: Activity;
  now: number;
  side: "previous" | "next";
  onSelect: () => void;
}) {
  return (
    <button
      className={`adjacent adjacent-${side}`}
      onClick={onSelect}
      aria-label={`${side === "previous" ? "Previous" : "Next"} activity: ${activity.name}`}
    >
      <span className="adjacent-kicker">
        <span className={activity.startedAt ? "mini-dot is-running" : "mini-dot"} />
        {side}
      </span>
      <span className="adjacent-row">
        <span className="adjacent-name">{activity.name}</span>
        <span className="adjacent-time">{formatDuration(activity, now)}</span>
      </span>
    </button>
  );
}

export default function Home() {
  const [timerState, setTimerState] = useState<TimerState>(initialState);
  const [now, setNow] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [syncState, setSyncState] = useState<SyncState>("local");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [resetStep, setResetStep] = useState<0 | 1 | 2>(0);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [restoreKey, setRestoreKey] = useState("");
  const [vaultMessage, setVaultMessage] = useState("");
  const keyRef = useRef("");

  const persistRemote = useCallback(async (next: TimerState, key?: string) => {
    const activeKey = key ?? keyRef.current;
    if (!activeKey) return;
    setSyncState("saving");
    try {
      const response = await fetch("/api/timer-state", {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${activeKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ state: next }),
      });
      if (!response.ok) throw new Error("Sync failed");
      setSyncState("saved");
    } catch {
      setSyncState("offline");
    }
  }, []);

  const commit = useCallback(
    (change: (current: TimerState) => TimerState) => {
      setTimerState((current) => {
        const next = { ...change(current), updatedAt: Date.now() };
        localStorage.setItem(STATE_STORAGE, JSON.stringify(next));
        void persistRemote(next);
        return next;
      });
    },
    [persistRemote],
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
      setRecoveryKey(key);

      const cached = parseState(localStorage.getItem(STATE_STORAGE));
      const local = cached ?? { ...initialState, updatedAt: Date.now() };
      setTimerState(local);
      setNow(Date.now());
      setHydrated(true);

      try {
        const response = await fetch("/api/timer-state", {
          headers: { Authorization: `Bearer ${key}` },
        });
        if (!response.ok) throw new Error("Sync unavailable");
        const payload = (await response.json()) as { state?: unknown };
        const remote = isTimerState(payload.state) ? payload.state : null;
        const chosen = remote && remote.updatedAt > local.updatedAt ? remote : local;
        if (cancelled) return;
        setTimerState(chosen);
        localStorage.setItem(STATE_STORAGE, JSON.stringify(chosen));
        if (!remote || local.updatedAt > remote.updatedAt) {
          await persistRemote(chosen, key);
        } else {
          setSyncState("saved");
        }
      } catch {
        if (!cancelled) setSyncState("offline");
      }
    };
    void boot();
    return () => {
      cancelled = true;
    };
  }, [persistRemote]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleOnline = () => void persistRemote(timerState);
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [persistRemote, timerState]);

  const activeIndex = Math.max(
    0,
    timerState.activities.findIndex((activity) => activity.id === timerState.activeId),
  );
  const activity = timerState.activities[activeIndex] ?? timerState.activities[0];
  const previous = timerState.activities[activeIndex - 1];
  const next = timerState.activities[activeIndex + 1];
  const nextLabel = next ? `Next: ${next.name}` : "Create another activity";
  const runningCount = timerState.activities.filter((item) => item.startedAt).length;
  const formattedTime = useMemo(
    () => formatDuration(activity, now),
    [activity, now],
  );
  const timerViewportSize = 15.6 * Math.min(1, 8 / formattedTime.length);

  const selectActivity = useCallback(
    (id: string) => commit((current) => ({ ...current, activeId: id })),
    [commit],
  );

  const toggleTimer = useCallback(() => {
    commit((current) => ({
      ...current,
      activities: current.activities.map((item) => {
        if (item.id !== current.activeId) return item;
        if (item.startedAt) {
          return {
            ...item,
            accumulatedMs:
              item.accumulatedMs + Math.max(0, Date.now() - item.startedAt),
            startedAt: null,
          };
        }
        return { ...item, startedAt: Date.now() };
      }),
    }));
  }, [commit]);

  const openNext = useCallback(() => {
    if (next) selectActivity(next.id);
    else {
      setNewName("");
      setCreateOpen(true);
    }
  }, [next, selectActivity]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        createOpen ||
        resetStep ||
        vaultOpen ||
        editingName
      ) {
        return;
      }
      if (event.code === "Space") {
        event.preventDefault();
        toggleTimer();
      } else if (event.key === "ArrowRight") {
        openNext();
      } else if (event.key === "ArrowLeft" && previous) {
        selectActivity(previous.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [createOpen, editingName, openNext, previous, resetStep, selectActivity, toggleTimer, vaultOpen]);

  const createActivity = (event: React.FormEvent) => {
    event.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const id = crypto.randomUUID();
    commit((current) => ({
      ...current,
      activeId: id,
      activities: [
        ...current.activities,
        { id, name: name.slice(0, 48), accumulatedMs: 0, startedAt: null },
      ],
    }));
    setCreateOpen(false);
  };

  const saveName = () => {
    const name = draftName.trim();
    if (name) {
      commit((current) => ({
        ...current,
        activities: current.activities.map((item) =>
          item.id === current.activeId ? { ...item, name: name.slice(0, 48) } : item,
        ),
      }));
    }
    setEditingName(false);
  };

  const resetActivity = () => {
    commit((current) => ({
      ...current,
      activities: current.activities.map((item) =>
        item.id === current.activeId
          ? { ...item, accumulatedMs: 0, startedAt: null }
          : item,
      ),
    }));
    setResetStep(0);
  };

  const copyRecoveryKey = async () => {
    await navigator.clipboard.writeText(recoveryKey);
    setVaultMessage("Recovery key copied.");
  };

  const downloadBackup = () => {
    const blob = new Blob(
      [JSON.stringify({ recoveryKey, state: timerState }, null, 2)],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `track-your-hours-backup-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setVaultMessage("Backup downloaded.");
  };

  const useRecoveryKey = async (event: React.FormEvent) => {
    event.preventDefault();
    const candidate = restoreKey.trim();
    if (candidate.length < 20) {
      setVaultMessage("That recovery key is not valid.");
      return;
    }
    setVaultMessage("Looking for your timers…");
    try {
      const response = await fetch("/api/timer-state", {
        headers: { Authorization: `Bearer ${candidate}` },
      });
      if (!response.ok) throw new Error();
      const payload = (await response.json()) as { state?: unknown };
      if (!isTimerState(payload.state)) {
        setVaultMessage("No timers were found for that key.");
        return;
      }
      keyRef.current = candidate;
      setRecoveryKey(candidate);
      setTimerState(payload.state);
      localStorage.setItem(KEY_STORAGE, candidate);
      localStorage.setItem(STATE_STORAGE, JSON.stringify(payload.state));
      setRestoreKey("");
      setSyncState("saved");
      setVaultMessage("Your timers have been restored.");
    } catch {
      setVaultMessage("Could not restore right now. Check your connection.");
    }
  };

  return (
    <main className={hydrated ? "app is-ready" : "app"}>
      <header className="brand" aria-label="Track Your Hours">
        <span>Track Your Hours</span>
        <span className="brand-mark">∞</span>
      </header>

      {previous && (
        <AdjacentActivity
          activity={previous}
          now={now}
          side="previous"
          onSelect={() => selectActivity(previous.id)}
        />
      )}
      {next && (
        <AdjacentActivity
          activity={next}
          now={now}
          side="next"
          onSelect={() => selectActivity(next.id)}
        />
      )}

      <section className="timer-stage" aria-label={`${activity.name} timer`}>
        <div className="activity-heading">
          {editingName ? (
            <input
              className="name-input"
              value={draftName}
              onChange={(event) => setDraftName(event.target.value)}
              onBlur={saveName}
              onKeyDown={(event) => {
                if (event.key === "Enter") saveName();
                if (event.key === "Escape") setEditingName(false);
              }}
              autoFocus
              aria-label="Activity name"
              maxLength={48}
            />
          ) : (
            <button
              className="activity-name"
              onClick={() => {
                setDraftName(activity.name);
                setEditingName(true);
              }}
              title="Rename activity"
            >
              {activity.name}
            </button>
          )}
          <div className={activity.startedAt ? "status is-running" : "status"}>
            <span />
            {activity.startedAt ? "Running" : "Paused"}
          </div>
        </div>

        <div
          className="timer"
          style={{ "--timer-size": `${timerViewportSize}vw` } as React.CSSProperties}
          aria-label={`${formattedTime} elapsed`}
          aria-live="off"
        >
          {formattedTime}
        </div>

        <div className="controls">
          <button className="primary-control" onClick={toggleTimer}>
            {activity.startedAt ? "Pause" : activity.accumulatedMs ? "Resume" : "Start"}
          </button>
          <span className="control-divider" />
          <button className="reset-control" onClick={() => setResetStep(1)}>
            Reset
          </button>
        </div>
        {runningCount > 1 && (
          <p className="running-note">{runningCount} activities are running</p>
        )}
      </section>

      <button
        className="vault-button"
        onClick={() => {
          setVaultMessage("");
          setVaultOpen(true);
        }}
        aria-label="Recovery and backup"
        title="Recovery and backup"
      >
        <KeyIcon />
      </button>

      <div className={`sync-status sync-${syncState}`}>
        <span />
        {syncState === "saving"
          ? "Saving"
          : syncState === "saved"
            ? "Saved"
            : syncState === "offline"
              ? "Saved on this device"
              : "Device copy"}
      </div>

      <div className="next-wrap">
        <span className="next-tooltip" role="tooltip">{nextLabel}</span>
        <button className="next-button" onClick={openNext} aria-label={nextLabel}>
          <ArrowRight />
        </button>
      </div>

      {createOpen && (
        <div className="dialog-backdrop" onMouseDown={() => setCreateOpen(false)}>
          <form
            className="dialog"
            onSubmit={createActivity}
            onMouseDown={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-title"
          >
            <p className="dialog-eyebrow">New activity</p>
            <h2 id="create-title">What are you tracking?</h2>
            <input
              className="dialog-input"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="Reading, writing, training…"
              maxLength={48}
              autoFocus
              aria-label="New activity name"
            />
            <div className="dialog-actions">
              <button type="button" className="dialog-secondary" onClick={() => setCreateOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="dialog-primary" disabled={!newName.trim()}>
                Create activity
              </button>
            </div>
          </form>
        </div>
      )}

      {resetStep > 0 && (
        <div className="dialog-backdrop" onMouseDown={() => setResetStep(0)}>
          <section
            className="dialog"
            onMouseDown={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-title"
          >
            <p className="dialog-eyebrow">Warning {resetStep} of 2</p>
            <h2 id="reset-title">
              {resetStep === 1 ? `Reset ${activity.name}?` : "Reset permanently?"}
            </h2>
            <p className="dialog-copy">
              {resetStep === 1
                ? `This will erase ${formattedTime} of tracked time and stop this timer.`
                : "There is no undo. Your other activities will not be changed."}
            </p>
            <div className="dialog-actions">
              <button type="button" className="dialog-secondary" onClick={() => setResetStep(0)}>
                Keep my time
              </button>
              <button
                type="button"
                className={resetStep === 2 ? "dialog-danger" : "dialog-primary"}
                onClick={() => (resetStep === 1 ? setResetStep(2) : resetActivity())}
              >
                {resetStep === 1 ? "Continue" : "Yes, reset to zero"}
              </button>
            </div>
          </section>
        </div>
      )}

      {vaultOpen && (
        <div className="dialog-backdrop" onMouseDown={() => setVaultOpen(false)}>
          <section
            className="dialog vault-dialog"
            onMouseDown={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="vault-title"
          >
            <p className="dialog-eyebrow">No account needed</p>
            <h2 id="vault-title">Keep your timers yours.</h2>
            <p className="dialog-copy">
              Your private key restores your timers if browser data is cleared or you move to another device.
            </p>
            <div className="recovery-key">
              <span>Recovery key</span>
              <code>{recoveryKey}</code>
            </div>
            <div className="backup-actions">
              <button type="button" onClick={copyRecoveryKey}>Copy key</button>
              <button type="button" onClick={downloadBackup}>Download backup</button>
            </div>
            <form className="restore-form" onSubmit={useRecoveryKey}>
              <label htmlFor="restore-key">Already have a recovery key?</label>
              <div>
                <input
                  id="restore-key"
                  value={restoreKey}
                  onChange={(event) => setRestoreKey(event.target.value)}
                  placeholder="Paste it here"
                  autoComplete="off"
                />
                <button type="submit">Restore</button>
              </div>
            </form>
            {vaultMessage && <p className="vault-message" role="status">{vaultMessage}</p>}
            <button className="dialog-close" type="button" onClick={() => setVaultOpen(false)}>
              Done
            </button>
          </section>
        </div>
      )}
    </main>
  );
}
