import assert from "node:assert/strict";
import test from "node:test";

async function render(path = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request(`http://localhost${path}`, { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("renders the home overview", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Track Your Hours/);
  assert.match(html, /Keep showing up/);
  assert.match(html, /Your activities/);
  assert.match(html, /Chanting/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton/i);
});

test("renders the hours workspace", async () => {
  const response = await render("/hours");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /00:00:00/);
  assert.match(html, /Start/);
  assert.match(html, /Reset/);
});

test("renders the chanting workspace", async () => {
  const response = await render("/chanting");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /of 108/);
  assert.match(html, /Chant/);
  assert.match(html, /Completed malas/);
});
