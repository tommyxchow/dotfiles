import { test } from "node:test";
import assert from "node:assert/strict";
import { cpuMs } from "../test/cpu-ms.mjs";
import { githubOf, mayAsk } from "./link-asks.js";

const all = (links, may) => {
  for (const link of links) assert.equal(mayAsk(link), may, link);
};

test("a page anyone can read may be asked for its title", () => {
  all(
    [
      "https://nodejs.org/api/http.html#httprequesturl-options-callback",
      "https://example.org/docs/handbook/2/narrowing.html",
      "https://developer.mozilla.org/en-US/docs/Web/API/EventTarget/addEventListener",
      "https://example.org/item?id=8863",
      "https://www.npmjs.com/package/@types/node",
      "https://example.org",
      "https://en.example.org/wiki/Caf%C3%A9",
      "https://blog.example.org/2026/12/how-to-delete-a-branch-in-git",
      "https://react.dev/blog/2024/12/05/react-19",
      "https://example.org/design-in-the-browser",
      "https://mobbin.com/screens/4acb3a13-ddf8-4b60-9eae-e6ade2cc4dd3",
      "https://code.claude.com/docs/en/sessions#resume-a-session",
      "https://en.example.org/wiki/Engine_order_telegraph",
      "https://pnpm.io/cli/install",
      "https://example.org/docs/v2/sessions",
      "https://example.org/2026/12/our-new-order-page-is-here",
      "https://mobbin.com/screens/9214ddad-b502-43c5-aa25-70bd056e2c76?utm_source=claude-code&utm_medium=ai-assistant&utm_source_platform=mcp",
      "https://example.org/questions/2003505/how-do-i-delete-a-git-branch-locally",
      "https://developer.mozilla.org/en-US/docs/Web/API/Document/getElementsByClassName",
      "https://developer.mozilla.org/en-US/docs/Web/API/XMLHttpRequest",
      "https://example.org/blog/moving-to-es2015-and-http2",
    ],
    true,
  );
  // One site's own `v` is a video anyone can watch.
  all(
    ["youtube.com", "www.youtube.com", "m.youtube.com"].map((host) => `https://${host}/watch?v=dQw4w9WgXcQ`),
    true,
  );
});

test("an address that isn't on the internet, or isn't plain, is never asked", () => {
  all(
    [
      "http://nodejs.org/",
      "https://localhost/",
      "https://localhost:3000/",
      "https://server/",
      ...["corp", "local", "internal", "home.arpa"].map((inside) => `https://server.${inside}/`),
      ...["10.0.0.1", "127.1", "2130706433", "0x7f.0.0.1"].map((number) => `https://${number}/`),
      "https://[::1]/",
      "https://[::ffff:127.0.0.1]/",
      "https://nodejs.org:8443/",
      "https://me:word@example.org/",
      "https://nodejs.org@evil.example.org/",
      "https://nodejs.org\\@example.net/",
      "https://nodejs.org./",
      "https://example..org/",
      "https://ｎodejs.org/",
      "https://nodejs.org/a b",
      "https://nodejs.org/a\nb",
      "ftp://nodejs.org/",
      "javascript:alert(1)",
      "file:///C:/a.html",
      `https://nodejs.org/${"a/".repeat(200)}`,
      null,
      "",
    ],
    false,
  );
});

test("an address that does something, signs in or carries a secret is never asked", () => {
  all(
    [
      "https://example.org/unsubscribe",
      "https://example.org/email/unsubscribe-me/12",
      "https://example.org/newsletter/optOut",
      "https://example.org/users/confirm-email",
      "https://example.org/account/delete",
      "https://example.org/logout",
      "https://example.org/en/sign-in",
      "https://example.org/oauth/authorize",
      "https://example.org/%75nsubscribe",
      "https://example.org/%2575nsubscribe",
      "https://example.org/delete.php?id=4",
      "https://example.org/index.php?p=logout",
      "https://example.org/page?token=abc",
      "https://example.org/page?utm_source=mail",
      "https://example.org/page?id=1%26token%3Dabc",
      "https://example.org/page?id=aB3dE5fG7h",
      "https://example.org/a;jsessionid=12",
      "https://example.org/s/9f8e7d6c5b4a3f2e1d0c",
      "https://example.org/s/aB3dE5fG7hJ9",
      "https://example.org/s/xY9-kLm2P-q7RsT-u8Vw",
      "https://example.org/d/123e4567-e89b-12d3-a456-426614174000/edit",
      "https://example.org/reset/eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.abc",
      "https://example.org/u/someone@example.com",
      "https://login.example.org/",
      "https://sso.example.org/app",
      "https://click.mail.example.org/x",
      "https://api.example.org/v1/things",
      "https://hooks.example.org/services/T0/B0/x",
      "https://9f8e7d6c5b4a3f2e1d0c.example.org/",
      "https://mobbin.com/screens/4acb3a13-ddf8-4b60-9eae-e6ade2cc4dd3?key=1",
      "https://mobbin.com.example.org/screens/4acb3a13-ddf8-4b60-9eae-e6ade2cc4dd3",
      "https://example.org/docs/unsubscribe",
      "https://example.org/docs/share?id=4",
      "https://example.org/share/docs/4",
      "https://example.org/blog/confirm-comment/48213",
      // One that acts, with more words around it.
      "https://example.org/confirm-your-email-address/48213",
      "https://example.org/please-verify-your-email-address/48213",
      "https://example.org/remove-me-from-list?id=48213",
      "https://example.org/we-will-cancel-my-subscription-now?id=48213",
      "https://example.org/delete-my-account-now",
      "https://example.org/approve-this-pull-request/12",
      "https://example.org/respond/yes/123",
      "https://example.org/abmelden?id=48213",
      // The one it's for comes first.
      "https://example.org/docs/4821/approve",
      "https://example.org/docs/4821/sessions",
      "https://example.org/articles/4821/like",
      "https://example.org/articles/4821/vote/yes",
      "https://example.org/blog/my-post/delete",
      "https://example.org/blog/subscribe/confirm/tommy",
      "https://example.org/docs/invite/tommy",
      "https://example.org/docs/share/quarterly-plan",
      "https://example.org/wiki/spaces/ENG/pages/123456/restore",
      "https://example.org/orders/4821/please-confirm-my-email",
      "https://example.org/users/4821/we-will-cancel-it",
      "https://example.org/survey/4821/rate/5",
      "https://example.org/tasks/4821/complete",
      "https://example.org/orders/4821/mark-as-paid",
      "https://example.org/event/4821/no",
      // A shared file, an invitation or a code, however it's spelled.
      "https://example.org/f/0grxyx4mojrfqmg/file.pdf",
      "https://example.org/f/HkLmNoPqRsTuVwXyZaBcDe",
      "https://example.org/f/84930284930284930284",
      "https://example.org/page?id=k3j9x2m7q1z8",
      "https://example.org/doc?v=aB3dE5fG7hJ9kL2x",
      "https://youtube.com.example.org/watch?v=aB3dE5fG7hJ",
      // A short link counts whoever comes by.
      ...["t.co", "bit.ly", "www.bit.ly", "lnkd.in", "aka.ms", "t.me", "chat.whatsapp.com"].map(
        (short) => `https://${short}/slides`,
      ),
    ],
    false,
  );
});

test("a GitHub link is known by its shape, and nothing else gets into what's asked", () => {
  const kind = (link) => {
    const { repo, kind, id } = githubOf(link) ?? {};
    return [repo, kind, id];
  };
  const at = "https://github.com/me/app";
  assert.deepEqual(kind(`${at}/pull/12/files#diff-1`), ["me/app", "pull", "12"]);
  assert.deepEqual(kind(`${at}/issues/5#issuecomment-1`), ["me/app", "issue", "5"]);
  assert.deepEqual(kind(`${at}/commit/AAAAAAA1111`), ["me/app", "commit", "AAAAAAA1111"]);
  assert.deepEqual(kind(`${at}/actions/runs/71/job/5`), ["me/app", "run", "71"]);
  assert.deepEqual(kind(`${at}/releases/tag/pkg%2Fv1.2`), ["me/app", "release", "pkg/v1.2"]);
  assert.deepEqual(kind(`${at}/blob/main/src/nav.js#L10-L12`), ["me/app", "file", "src/nav.js"]);
  assert.equal(githubOf(`${at}/blob/main/src/nav.js#L10-L12`).line, 10);
  assert.deepEqual(kind(`${at}.git`), ["me/app", "repo", ""]);
  assert.deepEqual(githubOf("https://git.example.org/me/app/pull/12").host, "git.example.org");
  for (const other of [
    "https://github.com/settings/tokens",
    "https://github.com/me",
    `${at}/wiki`,
    "https://github.com/me/..",
    "https://github.com/me/../pull/1",
    "https://github.com/me/...git/pull/1",
    `${at}/releases/tag/..`,
    "https://github.com:8443/me/app",
    "http://github.com/me/app",
    "https://nodejs.org/en/blog",
    null,
  ])
    assert.equal(githubOf(other), null, String(other));
});

test("an address made to be slow to judge is judged at once", () => {
  const link = `https://mobbin.com/screens/4acb3a13-ddf8-4b60-9eae-e6ade2cc4dd3?utm_a=${"xutm_utm_utm_a=".repeat(14)}x!`,
    from = cpuMs();
  assert.equal(mayAsk(link), false);
  assert.ok(cpuMs() - from < 100, "a pattern that tries every way to split it");
});

test("nor is one that lifts a watch, bans or lets in, whoever it's for", () => {
  all(
    [
      "https://example.org/unwatch/42",
      "https://example.org/users/42/ban",
      "https://example.org/otp/123456",
      "https://example.org/users/42/kick",
      "https://example.org/posts/7/unpublish",
      "https://example.org/members/9/promote",
      "https://example.org/accounts/9/suspend",
      "https://example.org/cache/purge",
    ],
    false,
  );
  all(
    [
      "https://example.org/blog/why-we-ban-one-letter-names",
      "https://example.org/wiki/Urban_planning",
      "https://example.org/docs/otp",
      "https://example.org/docs/purge",
      "https://example.org/wiki/Travel_ban",
    ],
    true,
  );
});
