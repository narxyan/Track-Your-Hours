import assert from "node:assert/strict";
import test from "node:test";

const baseUrl = process.env.TRACKER_TEST_URL;
if (!baseUrl) {
  throw new Error("Set TRACKER_TEST_URL to a running local app, for example http://localhost:3000");
}

function timerPayload(updatedAt = Date.now()) {
  return {
    state: {
      version: 1,
      activeId: "coding",
      updatedAt,
      activities: [
        { id: "coding", name: "Coding", accumulatedMs: 0, startedAt: null },
      ],
    },
  };
}

function api(path, init = {}) {
  return fetch(`${baseUrl}${path}`, init);
}

test("requires a valid unguessable recovery key", async () => {
  const missing = await api("/api/timer-state");
  assert.equal(missing.status, 401);
  assert.match(missing.headers.get("cache-control") ?? "", /no-store/);

  const malformed = await api("/api/timer-state", {
    headers: { authorization: "Bearer this-is-not-a-valid-key" },
  });
  assert.equal(malformed.status, 401);
});

test("rejects cross-site writes", async () => {
  const response = await api("/api/timer-state", {
    method: "PUT",
    headers: {
      authorization: `Bearer ${crypto.randomUUID()}`,
      "content-type": "application/json",
      origin: "https://attacker.example",
      "sec-fetch-site": "cross-site",
    },
    body: "{}",
  });
  assert.equal(response.status, 403);
});

test("enforces JSON content type and body size before storage", async () => {
  const key = crypto.randomUUID();
  const wrongType = await api("/api/chanting-state", {
    method: "PUT",
    headers: { authorization: `Bearer ${key}` },
    body: "{}",
  });
  assert.equal(wrongType.status, 415);

  const oversized = await api("/api/chanting-state", {
    method: "PUT",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    body: `{"padding":"${"x".repeat(8 * 1024)}"}`,
  });
  assert.equal(oversized.status, 413);
});

test("rejects structurally invalid timer and chanting state", async () => {
  const key = crypto.randomUUID();
  const duplicatedTimer = timerPayload();
  duplicatedTimer.state.activities.push({
    id: "coding",
    name: "Duplicate",
    accumulatedMs: 0,
    startedAt: null,
  });
  const timerResponse = await api("/api/timer-state", {
    method: "PUT",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(duplicatedTimer),
  });
  assert.equal(timerResponse.status, 400);

  const chantingResponse = await api("/api/chanting-state", {
    method: "PUT",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      state: { version: 1, currentCount: 108, totalMalas: 0, updatedAt: Date.now() },
    }),
  });
  assert.equal(chantingResponse.status, 400);
});

test("persists valid timer and chanting state with unique mala records", async () => {
  const key = crypto.randomUUID();
  const headers = {
    authorization: `Bearer ${key}`,
    "content-type": "application/json",
  };
  const timerWrite = await api("/api/timer-state", {
    method: "PUT",
    headers,
    body: JSON.stringify(timerPayload()),
  });
  assert.equal(timerWrite.status, 200, await timerWrite.text());
  const timerRead = await api("/api/timer-state", {
    headers: { authorization: `Bearer ${key}` },
  });
  assert.equal(timerRead.status, 200);
  const savedTimer = (await timerRead.json()).state;
  assert.equal(savedTimer.activeId, "coding");
  assert.deepEqual(Object.keys(savedTimer).sort(), [
    "activeId",
    "activities",
    "updatedAt",
    "version",
  ]);

  const completedAt = Date.now();
  const chantingState = {
    version: 1,
    currentCount: 0,
    totalMalas: 1,
    updatedAt: completedAt,
  };
  const firstRecord = {
    id: crypto.randomUUID(),
    sequence: 1,
    completedAt,
  };
  const firstWrite = await api("/api/chanting-state", {
    method: "PUT",
    headers,
    body: JSON.stringify({ state: chantingState, record: firstRecord }),
  });
  assert.equal(firstWrite.status, 200, await firstWrite.text());

  const duplicateWrite = await api("/api/chanting-state", {
    method: "PUT",
    headers,
    body: JSON.stringify({
      state: { ...chantingState, updatedAt: completedAt + 1 },
      record: { ...firstRecord, id: crypto.randomUUID() },
    }),
  });
  assert.equal(duplicateWrite.status, 200, await duplicateWrite.text());

  const chantingRead = await api("/api/chanting-state", {
    headers: { authorization: `Bearer ${key}` },
  });
  assert.equal(chantingRead.status, 200);
  const chanting = await chantingRead.json();
  assert.equal(chanting.state.totalMalas, 1);
  assert.equal(chanting.records.filter((record) => record.sequence === 1).length, 1);
});

test("caps new anonymous vault creation per network", async () => {
  const network = `security-quota-${crypto.randomUUID()}`;
  for (let index = 0; index < 12; index += 1) {
    const response = await api("/api/timer-state", {
      method: "PUT",
      headers: {
        authorization: `Bearer ${crypto.randomUUID()}`,
        "cf-connecting-ip": network,
        "content-type": "application/json",
      },
      body: JSON.stringify(timerPayload(Date.now())),
    });
    assert.equal(response.status, 200, `vault ${index + 1}: ${await response.text()}`);
  }

  const blocked = await api("/api/timer-state", {
    method: "PUT",
    headers: {
      authorization: `Bearer ${crypto.randomUUID()}`,
      "cf-connecting-ip": network,
      "content-type": "application/json",
    },
    body: JSON.stringify(timerPayload()),
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("retry-after"), "3600");
});

test("rate limits repeated API traffic", async () => {
  const network = `security-rate-${crypto.randomUUID()}`;
  const headers = {
    authorization: `Bearer ${crypto.randomUUID()}`,
    "cf-connecting-ip": network,
  };
  for (let index = 0; index < 120; index += 1) {
    const response = await api("/api/timer-state", { headers });
    assert.equal(response.status, 200);
  }
  const blocked = await api("/api/timer-state", { headers });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) >= 1);
});
