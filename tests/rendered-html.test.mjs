import assert from "node:assert/strict";
import test from "node:test";

async function render(path = "/", init = {}, origin = "http://localhost") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request(`${origin}${path}`, init),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("renders the home overview", async () => {
  const response = await render("/", { headers: { accept: "text/html" } });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  const html = await response.text();
  assert.match(html, /Track Your Hours/);
  assert.match(html, /Keep showing up/);
  assert.match(html, /Your activities/);
  assert.match(html, /Chanting/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton/i);
});

test("renders the hours workspace", async () => {
  const response = await render("/hours", { headers: { accept: "text/html" } });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /00:00:00/);
  assert.match(html, /Start/);
  assert.match(html, /Reset/);
});

test("renders the chanting workspace", async () => {
  const response = await render("/chanting", { headers: { accept: "text/html" } });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /of 108/);
  assert.match(html, /Chant/);
  assert.match(html, /Completed malas/);
});

test("sets HTTPS transport security", async () => {
  const response = await render(
    "/",
    { headers: { accept: "text/html" } },
    "https://example.com",
  );
  assert.match(response.headers.get("strict-transport-security") ?? "", /max-age=31536000/);
});

test("does not trust a malformed forwarded host in metadata", async () => {
  const response = await render("/", {
    headers: {
      accept: "text/html",
      "x-forwarded-host": "attacker.example/<script>",
      "x-forwarded-proto": "javascript",
    },
  });
  assert.equal(response.status, 200);
  assert.doesNotMatch(await response.text(), /attacker\.example|javascript:/i);
});

test("rejects unsupported API methods before routing", async () => {
  const response = await render("/api/timer-state", { method: "POST" });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET, PUT");
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
});
