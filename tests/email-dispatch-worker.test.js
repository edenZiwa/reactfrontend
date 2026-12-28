import test from "node:test";
import assert from "node:assert/strict";
import worker from "../workers/email-dispatch/src/index.js";

test("scheduled dispatcher calls the backend with the internal bearer token", async (t) => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url: String(url), options };
    return new Response("", { status: 200 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  await worker.scheduled({}, {
    API_BASE_URL: "https://api.gardenofmercy.org/api",
    INTERNAL_JOB_TOKEN: "test-secret",
  });

  assert.equal(request.url, "https://api.gardenofmercy.org/api/auth/internal/email/dispatch");
  assert.equal(request.options.method, "POST");
  assert.equal(request.options.headers.Authorization, "Bearer test-secret");
  assert.equal(request.options.headers.Accept, "application/json");
});

test("scheduled dispatcher rejects missing credentials without making a request", async (t) => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; return new Response("", { status: 200 }); };
  t.after(() => { globalThis.fetch = originalFetch; });

  await assert.rejects(
    worker.scheduled({}, { API_BASE_URL: "https://api.gardenofmercy.org/api" }),
    /missing INTERNAL_JOB_TOKEN/,
  );
  assert.equal(called, false);
});

test("scheduled dispatcher rejects non-HTTPS API endpoints", async () => {
  await assert.rejects(
    worker.scheduled({}, {
      API_BASE_URL: "http://api.gardenofmercy.org/api",
      INTERNAL_JOB_TOKEN: "test-secret",
    }),
    /must use HTTPS/,
  );
});

test("scheduled dispatcher surfaces non-success backend responses without exposing response bodies", async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("sensitive recipient details", { status: 503 });
  t.after(() => { globalThis.fetch = originalFetch; });

  await assert.rejects(
    worker.scheduled({}, {
      API_BASE_URL: "https://api.gardenofmercy.org/api",
      INTERNAL_JOB_TOKEN: "test-secret",
    }),
    (error) => error.message === "Email dispatch API returned HTTP 503." &&
      !error.message.includes("sensitive"),
  );
});
