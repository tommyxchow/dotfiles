import assert from "node:assert/strict";
import { test } from "node:test";
import { jsonReader } from "./retry-read.mjs";

const url = "https://example.org/colors";
const ok = () => Response.json({ value: 7 });
function sequence(steps, options = {}) {
  let now = Date.UTC(2026, 0, 1);
  const waits = [],
    calls = [];
  const read = jsonReader(
    async (where, init) => {
      calls.push({ where, ...init });
      const next = steps.shift();
      if (next instanceof Error) throw next;
      return typeof next === "number" ? new Response(null, { status: next }) : next;
    },
    {
      budget: 20_000,
      random: () => 0,
      clock: () => now,
      wall: () => now,
      sleep: async (ms) => {
        waits.push(ms);
        now += ms;
      },
      ...options,
    },
  );
  return { read, waits, calls };
}

test("a disconnected read shares one attempt, grows the delay, then starts fresh", async () => {
  const disconnect = new TypeError("fetch failed", { cause: { code: "ECONNRESET" } });
  const { read, waits, calls } = sequence([disconnect, 502, 408, ok(), 503, ok()]);
  assert.deepEqual(await Promise.all([read(url), read(url)]), [{ value: 7 }, { value: 7 }]);
  assert.deepEqual(await read(url), { value: 7 });
  assert.deepEqual(waits, [125, 250, 500, 125]);
  assert.equal(calls.length, 6);
});

for (const code of ["ENOTFOUND", "ENETDOWN"])
  test(`a read resumes after ${code} while bringing the connection back`, async () => {
    const { read, waits } = sequence([new TypeError("fetch failed", { cause: { code } }), ok()]);
    assert.deepEqual(await read(url), { value: 7 });
    assert.deepEqual(waits, [125]);
  });

test("the last failed read has no wait, and jitter and the ceiling bound long runs", async () => {
  const { read, waits } = sequence(Array(9).fill(500), { random: () => 1, attempts: 9, budget: 60_000 });
  await assert.rejects(read(url), /500/);
  assert.deepEqual(waits, [250, 500, 1000, 2000, 4000, 8000, 8000, 8000]);
});

test("server timing is a floor, including HTTP dates and GitHub's later reset", async () => {
  const { read, waits } = sequence([
    new Response(null, { status: 429, headers: { "retry-after": "9" } }),
    new Response(null, { status: 503, headers: { "retry-after": "Thu, 01 Jan 2026 00:00:12 GMT" } }),
    new Response(null, {
      status: 403,
      headers: {
        "x-ratelimit-remaining": "0",
        "x-ratelimit-reset": String(Date.UTC(2026, 0, 1, 0, 0, 15) / 1000),
        "retry-after": "1",
      },
    }),
    ok(),
  ]);
  await read(url);
  assert.deepEqual(waits, [9000, 3000, 3000]);
  const deferred = sequence([new Response(null, { status: 429, headers: { "retry-after": "60" } })]);
  await assert.rejects(deferred.read(url), { retryAt: Date.UTC(2026, 0, 1, 0, 1) });
  await assert.rejects(deferred.read(url), { retryAt: Date.UTC(2026, 0, 1, 0, 1) });
  assert.equal(deferred.calls.length, 1);
  assert.deepEqual(deferred.waits, []);
});

test("sign-in, missing, bad data and local errors stop; cancelling a pause stops the next call", async () => {
  for (const answer of [401, 403, 404, 422, new Response("{"), new Error("denied")]) {
    const { read, calls } = sequence([answer, ok()]);
    await assert.rejects(read(url));
    assert.equal(calls.length, 1);
  }
  const owner = new AbortController();
  const { read, calls } = sequence([502, ok()], { signal: owner.signal, sleep: async () => owner.abort() });
  await assert.rejects(read(url), { name: "AbortError" });
  assert.equal(calls.length, 1);
});

test("only the OSV lookup may have a request body, even if the body is empty", () => {
  const { read, calls } = sequence([ok()]);
  for (const body of [{}, null, false, ""]) assert.throws(() => read(url, body), /Only OSV/);
  assert.equal(calls.length, 0);
});

test("a late body and an expired wait cannot turn into success or start another attempt", async () => {
  let time = 0;
  const slow = sequence(
    [
      {
        ok: true,
        json: async () => {
          time = 1000;
          return {};
        },
      },
    ],
    { clock: () => time, budget: 1000 },
  );
  await assert.rejects(slow.read(url), { name: "TimeoutError" });
  const late = sequence([503, ok()], {
    budget: 1000,
    clock: () => time,
    sleep: async () => {
      time += 2000;
    },
  });
  await assert.rejects(late.read(url), { name: "TimeoutError" });
  assert.equal(late.calls.length, 1);
});
