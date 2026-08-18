"use client";

import { useEffect, useMemo, useState } from "react";
import {
  KEY_STORAGE,
  STATE_STORAGE,
  elapsedMs,
  formatDuration,
  initialTimerState,
  isTimerState,
  parseTimerState,
  type TimerState,
} from "../lib/timer-state";
import {
  CHANT_STORAGE,
  initialChantingState,
  isChantingState,
  parseChantingCache,
  type ChantingState,
} from "../lib/chanting-state";

function compactHours(milliseconds: number) {
  const hours = milliseconds / 3_600_000;
  if (hours === 0) return "0 h";
  if (hours < 10) return `${hours.toFixed(1)} h`;
  return `${Math.floor(hours).toLocaleString()} h`;
}

export default function HomePage() {
  const [timerState, setTimerState] = useState<TimerState>(initialTimerState);
  const [chantingState, setChantingState] =
    useState<ChantingState>(initialChantingState);
  const [now, setNow] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      let key = localStorage.getItem(KEY_STORAGE);
      if (!key) {
        key = crypto.randomUUID();
        localStorage.setItem(KEY_STORAGE, key);
      }

      const localTimers =
        parseTimerState(localStorage.getItem(STATE_STORAGE)) ?? initialTimerState;
      const localChanting =
        parseChantingCache(localStorage.getItem(CHANT_STORAGE))?.state ??
        initialChantingState;
      setTimerState(localTimers);
      setChantingState(localChanting);
      setNow(Date.now());
      setReady(true);

      const [timersResult, chantingResult] = await Promise.allSettled([
        fetch("/api/timer-state", {
          headers: { Authorization: `Bearer ${key}` },
        }).then(async (response) =>
          response.ok
            ? ((await response.json()) as { state?: unknown })
            : null,
        ),
        fetch("/api/chanting-state", {
          headers: { Authorization: `Bearer ${key}` },
        }).then(async (response) =>
          response.ok
            ? ((await response.json()) as {
                state?: unknown;
                records?: unknown;
              })
            : null,
        ),
      ]);
      if (cancelled) return;
      if (timersResult.status === "fulfilled") {
        const remote = timersResult.value?.state;
        if (isTimerState(remote) && remote.updatedAt > localTimers.updatedAt) {
          setTimerState(remote);
          localStorage.setItem(STATE_STORAGE, JSON.stringify(remote));
        }
      }
      if (chantingResult.status === "fulfilled") {
        const remote = chantingResult.value?.state;
        if (isChantingState(remote) && remote.updatedAt > localChanting.updatedAt) {
          setChantingState(remote);
          const cached = parseChantingCache(localStorage.getItem(CHANT_STORAGE));
          localStorage.setItem(
            CHANT_STORAGE,
            JSON.stringify({
              state: remote,
              records: chantingResult.value?.records ?? cached?.records ?? [],
            }),
          );
        }
      }
    };
    void load();
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  const runningCount = timerState.activities.filter((item) => item.startedAt).length;
  const totalTracked = useMemo(
    () => timerState.activities.reduce((total, item) => total + elapsedMs(item, now), 0),
    [now, timerState.activities],
  );

  return (
    <main className={ready ? "home-page is-ready" : "home-page"}>
      <section className="home-hero">
        <p className="home-kicker">A note for today</p>
        <h1>Keep showing up.<br />The hours remember.</h1>
        <p className="home-intro">
          Quiet progress is still progress. Here is everything you are tending to.
        </p>
      </section>

      <section className="home-summary" aria-label="Your progress summary">
        <div>
          <span>Total tracked</span>
          <strong>{compactHours(totalTracked)}</strong>
        </div>
        <div>
          <span>Running now</span>
          <strong>{runningCount}</strong>
        </div>
        <div>
          <span>Malas complete</span>
          <strong>{chantingState.totalMalas.toLocaleString()}</strong>
        </div>
      </section>

      <section className="activity-ledger">
        <div className="section-heading">
          <div>
            <p className="home-kicker">Hours</p>
            <h2>Your activities</h2>
          </div>
          <a href="/hours">Open timer <span>→</span></a>
        </div>

        <div className="ledger-list">
          {timerState.activities.map((activity, index) => (
            <a
              className="ledger-row"
              href={`/hours#${encodeURIComponent(activity.id)}`}
              key={activity.id}
            >
              <span className="ledger-index">{String(index + 1).padStart(2, "0")}</span>
              <span className="ledger-name">
                <span className={activity.startedAt ? "mini-dot is-running" : "mini-dot"} />
                {activity.name}
              </span>
              <time>{formatDuration(activity, now)}</time>
              <span className="ledger-arrow">→</span>
            </a>
          ))}
        </div>
      </section>

      <section className="chant-home-card">
        <div>
          <p className="home-kicker">Chanting</p>
          <h2>{chantingState.currentCount}<span> / 108</span></h2>
          <p>{chantingState.totalMalas.toLocaleString()} malas completed in total.</p>
        </div>
        <a href="/chanting" aria-label="Open chanting counter">Continue <span>→</span></a>
      </section>
    </main>
  );
}
