import assert from "node:assert/strict";
import { test } from "node:test";
import { pullsIn, pullsToday } from "./pulls-today.mjs";

const began = new Date(2026, 11, 22, 5).getTime(),
  at = (hour) => new Date(2026, 11, 22, hour).toISOString(),
  shop = { name: "shop" },
  pull = (n, extra) => ({
    number: n,
    title: `Pull ${n}`,
    url: `https://git.example.com/acme/shop/pull/${n}`,
    state: "OPEN",
    isDraft: false,
    createdAt: at(-90),
    updatedAt: at(9),
    mergedAt: null,
    headRefName: `me/${n}`,
    reviewDecision: null,
    repository: shop,
    ...extra,
  }),
  review = (n, state, hour, login = "sam") => ({
    occurredAt: at(hour),
    pullRequestReview: { state },
    pullRequest: { ...pull(n), author: { login, name: login === "sam" ? "Sam" : null } },
  }),
  said = (pulls, reviews = []) => ({
    viewer: {
      login: "me",
      pullRequests: { nodes: pulls },
      contributionsCollection: { pullRequestReviewContributions: { nodes: reviews } },
    },
  });

test("yours that moved today are there with how they stand, and an old one nobody touched isn't", () => {
  const found = pullsIn(
    said([
      pull(1, { reviewDecision: "APPROVED" }),
      pull(2, { isDraft: true }),
      pull(3, { state: "MERGED", mergedAt: at(10) }),
      pull(4, { updatedAt: at(-30) }),
      null,
    ]),
    began,
  );
  assert.deepEqual(
    found.map(({ number, stands, state, merged }) => [number, stands, state, merged]),
    [
      [1, "approved", "open", undefined],
      [2, "draft", "open", undefined],
      [3, "open", "merged", Date.parse(at(10))],
    ],
  );
});

test("a review is told once with its last word, which a later comment leaves alone, and never one of your own", () => {
  for (const some of [
    [review(5, "CHANGES_REQUESTED", 8), review(5, "APPROVED", 9), review(5, "COMMENTED", 10)],
    [review(5, "COMMENTED", 10), review(5, "APPROVED", 9), review(5, "CHANGES_REQUESTED", 8)],
  ]) {
    const [one, ...more] = pullsIn(
      said([], [...some, review(6, "COMMENTED", 9, "me"), review(7, "APPROVED", 2)]),
      began,
    );
    assert.equal(more.length, 0);
    assert.deepEqual([one.number, one.by, one.reviewed.state], [5, "Sam", "APPROVED"]);
  }
});

test("a server that gives no answer keeps what it said last, only of the same day, and the others are still read", async () => {
  const had = { day: "2026-12-22", hosts: { "git.example.com": [{ number: 9 }] } },
    ask = async (host) =>
      host === "github.com" ? { stdout: JSON.stringify({ data: said([pull(1)]) }) } : { stdout: "" },
    given = { began, now: 5, servers: ["github.com", "git.example.com"], ask };
  const kept = await pullsToday({ ...given, day: "2026-12-22", had });
  assert.deepEqual(
    [kept.hosts["github.com"].length, kept.hosts["git.example.com"], kept.failed],
    [1, [{ number: 9 }], ["git.example.com"]],
  );
  assert.deepEqual((await pullsToday({ ...given, day: "2026-12-23", had })).hosts["git.example.com"], []);
  assert.deepEqual(await pullsToday({ ...given, day: "2026-12-22", servers: [] }), {
    day: "2026-12-22",
    at: 5,
    hosts: {},
  });
});
