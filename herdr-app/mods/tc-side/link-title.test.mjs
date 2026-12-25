import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { EventEmitter } from "node:events";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import "../../test/fake-host.mjs";

const {
  cleaned,
  githubArgs,
  githubSays,
  isPublic,
  ownNetworks,
  pageSays,
  pageTitle,
  publicOnly,
  remembered,
  titleIn,
  whatIs,
} = await import("./link-title.mjs");

// A site on this computer, asked as if it were each name in the tests.
const heard = [];
let site, port, pages;
before(async () => {
  site = http.createServer((ask, answer) => {
    heard.push({ host: ask.headers.host, url: ask.url, method: ask.method, headers: ask.headers });
    const page = pages[`${ask.headers.host}${ask.url}`] ?? pages[ask.url];
    if (!page) return answer.writeHead(404).end("<title>Not here</title>");
    if (typeof page === "function") return page(answer, ask);
    const { code = 200, type = "text/html; charset=utf-8", body = "", ...headers } = page;
    return answer.writeHead(code, { "content-type": type, ...headers }).end(body);
  });
  await new Promise((done) => site.listen(0, "127.0.0.1", done));
  ({ port } = site.address());
});
after(() => {
  site.closeAllConnections();
  site.close();
});
const here = (options, then) =>
  http.request(
    {
      ...options,
      protocol: "http:",
      hostname: "127.0.0.1",
      port,
      lookup: undefined,
      headers: { ...options.headers, Host: options.hostname },
    },
    then,
  );
const title = async (link, some, more = {}) => {
  pages = some;
  heard.length = 0;
  return (await pageTitle(link, { request: here, ...more })).title;
};
const page = (words) => ({ body: `<!doctype html><html><head><title>${words}</title></head><body>hi</body></html>` });

test("a page's title comes back, and the page is told nothing of whoever asked", async () => {
  assert.equal(await title("https://example.org/a?page=2#part", { "/a?page=2": page("A page") }), "A page");
  const [{ url, method, headers }] = heard;
  assert.deepEqual([method, url], ["GET", "/a?page=2"], "what's after the # stays here");
  assert.deepEqual(headers, {
    "user-agent": "link-title/1.0",
    accept: "text/html",
    "accept-language": "en",
    "accept-encoding": "identity",
    host: "example.org",
    connection: "close",
  });
});

test("it's sent on within the same site, and a cookie it's given is never brought along", async () => {
  const some = {
    "example.org/": { code: 301, location: "https://www.example.org/en", "set-cookie": "who=me" },
    "www.example.org/en": page("Home"),
  };
  assert.equal(await title("https://example.org/", some), "Home");
  assert.equal(heard.length, 2);
  assert.ok(heard.every(({ headers }) => !headers.cookie && !headers.referer));
});

test("it isn't sent on to another site, a private place, or an address that wouldn't have been asked first", async () => {
  const alike = "notexample.org",
    keys = "169.254.169.254"; // Where a rented server finds its own.
  for (const to of [
    "http://example.org/b",
    "https://example.net/b",
    `https://${alike}/b`,
    "https://localhost/b",
    "https://127.0.0.1/b",
    "https://[::1]/b",
    `https://${keys}/latest/meta-data`,
    "https://example.org:8443/b",
    "https://me:word@example.org/b",
    "//evil.net/b",
    "/login?next=b",
    "/b?token=1",
    "file:///etc/passwd",
    "javascript:1",
    "https://",
    "",
  ]) {
    const some = { "/a": { code: 302, location: to }, "/b": page("Never") };
    assert.equal(await title("https://example.org/a", some), null, to);
    assert.equal(heard.length, 1, to);
  }
});

test("two sites that only end alike aren't the same one", async () => {
  const site = "www.com",
    some = { [`${site}/`]: { code: 302, location: "https://example.com/x" }, "example.com/x": page("Other") };
  assert.equal(await title(`https://${site}/`, some), null);
  assert.equal(heard.length, 1);
});

test("a site that's busy or cut off hasn't answered, so it's asked again and an old title stays", async () => {
  const cut = (answer) => {
    answer
      .writeHead(200, { "content-type": "text/html", "content-length": "999" })
      .write("<title>Ha", () => answer.destroy());
  };
  for (const said of [{ code: 429 }, { code: 500 }, { code: 503 }, cut]) {
    pages = { "/a": said };
    assert.deepEqual(await pageTitle("https://example.org/a", { request: here }), { title: null, answered: false });
  }
  pages = { "/a": { code: 410 } };
  assert.equal((await pageTitle("https://example.org/a", { request: here })).answered, true);
});

test("a page made of many small pieces doesn't hold it past its time", async () => {
  const answer = Object.assign(new EventEmitter(), { statusCode: 200, headers: { "content-type": "text/html" } });
  const request = (_options, then) => {
    const asked = Object.assign(new EventEmitter(), { end: () => then(answer), destroy() {} });
    return asked;
  };
  const from = process.cpuUsage(), // The processor's own time, since a busy computer takes longer over anything.
    said = pageTitle("https://example.org/a", { request, lookup: () => {}, ms: 300 });
  answer.emit("data", Buffer.from("<svg>xxx".repeat(116_000)));
  for (let i = 0; i < 14_000; i++) answer.emit("data", Buffer.from("</title>"));
  answer.emit("end");
  assert.equal((await said).title, null);
  const { user } = process.cpuUsage(from);
  assert.ok(user < 1_500_000, `${user} µs`);
});

test("a title after many that only look like one is still found", async () => {
  const body = `${"<svg><title>x</title></svg>".repeat(500)}<title>Real</title>`;
  const slowly = (answer) => {
    answer.writeHead(200, { "content-type": "text/html" });
    let at = 0;
    const more = () => {
      if (at >= body.length) return answer.end();
      answer.write(body.slice(at, (at += 700)));
      return setImmediate(more);
    };
    more();
  };
  assert.equal(await title("https://example.org/a", { "/a": slowly }), "Real");
});

test("one that sends on for ever is given up", async () => {
  const some = Object.fromEntries(
    Array.from({ length: 20 }, (_, i) => [`/p/${i}`, { code: 302, location: `/p/${i + 1}` }]),
  );
  assert.equal(await title("https://example.org/p/0", some), null);
  assert.equal(heard.length, 5);
});

test("only a page that's there and is words counts", async () => {
  const body = page("No").body;
  for (const some of [
    {},
    { "/a": { code: 500, body } },
    { "/a": { type: "application/pdf", body } },
    { "/a": { type: "text/plain", body } },
    { "/a": { "content-encoding": "gzip", body } },
    { "/a": { body: "<html><body>none</body></html>" } },
    { "/a": page("  ") },
    { "/a": page("Sign in · Example") },
    { "/a": page("Just a moment...") },
    { "/a": page("Example") },
  ])
    assert.equal(await title("https://example.org/a", some), null, JSON.stringify(some));
  assert.equal(await title("https://example.org/a", { "/a": page("Signing keys") }), "Signing keys");
  assert.equal(await title("https://example.org/", { "/": page("Example") }), "Example");
});

test("a huge page is left after its first part, and a slow one after its time", async () => {
  let sent = 0;
  const flood = (answer) => {
    answer.writeHead(200, { "content-type": "text/html" });
    const more = () => {
      while (!answer.destroyed && sent < 50e6) {
        sent += 65536;
        if (!answer.write("<!-- ".padEnd(65536, "x"))) return answer.once("drain", more);
      }
      return answer.end();
    };
    more();
  };
  assert.equal(await title("https://example.org/a", { "/a": flood }), null);
  assert.ok(sent < 20e6, `it sent ${sent}`);
  const drip = (answer) => {
    answer.writeHead(200, { "content-type": "text/html" });
    const every = setInterval(() => (answer.destroyed ? clearInterval(every) : answer.write("<")), 20);
  };
  const from = Date.now();
  assert.equal(await title("https://example.org/a", { "/a": drip }, { ms: 200 }), null);
  assert.ok(Date.now() - from < 2000);
});

test("a page that never ends still gives the title it had", async () => {
  const open = (answer) => answer.writeHead(200, { "content-type": "text/html" }).write("<title>Early</title><body>");
  assert.equal(await title("https://example.org/a", { "/a": open }), "Early");
});

test("letters come out as the page wrote them, whichever way it says so", async () => {
  const latin = (head, type) => ({ type, body: Buffer.from(`${head}<title>Caf\xe9</title>`, "latin1") });
  assert.equal(await title("https://example.org/a", { "/a": latin("", "text/html; charset=iso-8859-1") }), "Café");
  assert.equal(
    await title("https://example.org/a", { "/a": latin('<meta charset="iso-8859-1">', "text/html") }),
    "Café",
  );
  assert.equal(
    await title("https://example.org/a", { "/a": { ...page("Café"), type: "text/html; charset=no-such" } }),
    "Café",
  );
});

test("a title is plain words however it's written", () => {
  const of = (words) => titleIn(`<title>${words}</title>`);
  assert.equal(of("\n  Two\n\tlines "), "Two lines");
  assert.equal(of("A &amp; B &#8211; &#x43; &quot;q&quot; &nope;"), 'A & B – C "q" &nope;');
  assert.equal(of("&amp;lt;b&amp;gt;"), "&lt;b&gt;", "once and no more");
  assert.equal(of("&lt;img src=x onerror=1&gt;"), "<img src=x onerror=1>");
  assert.equal(of("safe\u202egpj.exe\u200b\u0007\u2066"), "safegpj.exe");
  assert.equal(of("&#x202e;&#0;&#x110000;&#xd800;ok"), "ok");
  assert.equal(of(`Z${"\u0301".repeat(500)}`), "Ź\u0301\u0301");
  assert.equal([...of("🙂".repeat(5000))].length, 200);
  assert.equal(of("👩‍💻 at work"), "👩‍💻 at work");
  assert.equal(of(""), null);
});

test("what only looks like a title is stepped over", () => {
  const real = "<TITLE lang='en'>Real</TITLE >";
  for (const before of [
    "<!-- <title>No</title> -->",
    "<script>'<title>No</title>'</script>",
    "<svg><title>No</title></svg>",
    "<style>a{}</style><template><title>No</title></template>",
    "<titles>No</titles>",
  ])
    assert.equal(titleIn(`<head>${before}${real}`), "Real", before);
  assert.equal(titleIn("<head></head><body><title>No</title>"), null);
  for (const cut of ["<title>Half", "<title", "<!-- <title>No</title>", "<script><title>No</title>"])
    assert.equal(titleIn(cut), null, cut);
});

test("a page made to be slow to read isn't", () => {
  const from = process.cpuUsage();
  for (const piece of ["<title", "<!--", "<script>", "<svg></svg>", "<", "&#", "<title>&amp;", "<meta charset="])
    titleIn(piece.repeat(Math.ceil(2 ** 20 / piece.length)));
  cleaned("\u0301 ".repeat(300000));
  const { user } = process.cpuUsage(from);
  assert.ok(user < 2_000_000, `${user} µs`);
});

test("only numbers on the internet are public, and none of this computer's own networks", () => {
  const own = ownNetworks({
    a: [
      { address: "2600:1700:1:2::5", family: "IPv6", cidr: "2600:1700:1:2::5/128" },
      { address: "fe80::1%4", family: "IPv6", cidr: "fe80::1/64" },
      { address: "8.20.0.9", family: "IPv4", cidr: "8.20.0.9/24" },
      // As every computer has it. Taken as a whole network, it would hold all of IPv4.
      { address: "::1", family: "IPv6", cidr: "::1/128" },
      { address: "127.0.0.1", family: "IPv4", cidr: "127.0.0.1/8" },
    ],
  });
  for (const address of ["93.184.216.34", "1.1.1.1", "2606:2800:21f:cb07::1"])
    assert.ok(isPublic(address, own), address);
  for (const address of [
    ...[
      "0.0.0.0",
      "10.1.2.3",
      "100.64.0.1",
      "127.0.0.1",
      "127.9.9.9",
      "169.254.169.254",
      "172.16.0.1",
      "172.31.255.255",
    ],
    ...["192.168.1.1", "192.0.2.1", "198.18.0.1", "224.0.0.1", "255.255.255.255", "8.20.0.77"],
    ...[
      "::",
      "::1",
      "::127.0.0.1",
      "::ffff:127.0.0.1",
      "::ffff:8.8.8.8",
      "::ffff:7f00:1",
      "64:ff9b::7f00:1",
      "fc00::1",
    ],
    ...[
      "fd12::1",
      "fe80::1",
      "fe80::1%eth0",
      "fec0::1",
      "ff02::1",
      "2001::1",
      "2001:db8::1",
      "2002:7f00:1::1",
      "3fff::1",
    ],
    ...["2600:1700:1:2::9", "", "nodejs.org"],
  ])
    assert.equal(isPublic(address, own), false, address);
});

test("a name that leads to a private number is never connected to, even when it's one of several", async () => {
  let reached = 0;
  const trap = net.createServer((socket) => {
    reached++;
    socket.destroy();
  });
  await new Promise((done) => trap.listen(0, "127.0.0.1", done));
  const none = new net.BlockList();
  for (const numbers of [["127.0.0.1"], ["93.184.216.34", "127.0.0.1"], ["::1"], ["::ffff:127.0.0.1"], []]) {
    let looks = 0;
    const lookup = publicOnly((_host, _options, done) => {
      looks++;
      done(
        null,
        numbers.map((address) => ({ address, family: net.isIP(address) })),
      );
    }, none);
    // The real request, with only its port changed to the trap's.
    const request = (options, then) => https.request({ ...options, port: trap.address().port }, then);
    assert.deepEqual(await pageTitle("https://example.org/a", { request, lookup }), { title: null, answered: false });
    assert.equal(looks, 1, "a name is looked up once, by the connection");
  }
  assert.equal(reached, 0);
  trap.close();
});

test("a title is remembered on this computer, and no answer isn't", async () => {
  const folder = mkdtempSync(join(tmpdir(), "link-title-")),
    file = join(folder, "state/titles.json");
  let asked = 0,
    says = { title: null, answered: false };
  const at = (now) => remembered("https://example.org/a#x", async () => (asked++, says), { file, now });
  try {
    assert.equal(await at(0), null);
    says = { title: "A page", answered: true };
    assert.equal(await at(1), "A page");
    assert.equal(await at(2), "A page");
    assert.equal(asked, 2);
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), [
      { link: "https://example.org/a", title: "A page", at: 1 },
    ]);
    says = { title: null, answered: false };
    assert.equal(await at(40 * 86_400_000), "A page", "offline, what it was still stands");
    assert.equal(await remembered("https://example.org/unsubscribe", () => assert.fail("asked"), { file }), null);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("a list of titles that can't be saved leaves nothing half written beside it", async () => {
  const folder = mkdtempSync(join(tmpdir(), "link-title-")),
    file = join(folder, "titles.json");
  mkdirSync(join(file, "taken"), { recursive: true }); // Nothing can take a full folder's place.
  try {
    const says = async () => ({ title: "A page", answered: true });
    assert.equal(await remembered("https://example.org/a", says, { file, now: 1 }), "A page");
    assert.deepEqual(readdirSync(folder), ["titles.json"]);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("GitHub is asked through gh, only to read, and only one you're signed in to", async () => {
  const asked = [],
    how = {
      signedIn: () => ["github.com", "git.example.org"],
      github: async (what) => (asked.push(githubArgs(what).slice(0, 6).join(" ")), { title: "It" }),
      page: async () => assert.fail("the page was asked"),
    };
  await whatIs("https://github.com/me/app/pull/12", how);
  await whatIs("https://git.example.org/me/app/releases/tag/a%2Fb", how);
  await whatIs("https://github.com/me/app", how);
  assert.deepEqual(asked, [
    "api --method GET --hostname github.com repos/me/app/pulls/12",
    "api --method GET --hostname git.example.org repos/me/app/releases/tags/a%2Fb",
    "api --method GET --hostname github.com repos/me/app",
  ]);
  assert.deepEqual(await whatIs("https://github.com/me/app/blob/main/a.js", how), {});
  const page = async (link) => `page of ${link}`;
  assert.deepEqual(await whatIs("https://code.example.org/me/app/issues/5", { ...how, page }), {
    title: "page of https://code.example.org/me/app/issues/5",
  });
});

test("with no sign-in to GitHub, its page's own title says the same", () => {
  const of = (kind, title) => pageSays({ kind, repo: "me/app" }, title);
  assert.deepEqual(of("pull", "Use a · b by me · Pull Request #12 · me/app · GitHub"), {
    kind: "pull",
    title: "Use a · b",
  });
  assert.deepEqual(of("issue", "It breaks · Issue #5 · me/app · GitHub"), { kind: "issue", title: "It breaks" });
  assert.deepEqual(of("commit", "fix: a gap · me/app@abcdef1 · GitHub"), { kind: "commit", title: "fix: a gap" });
  assert.deepEqual(of("release", "Release One · me/app · GitHub"), { kind: "release", title: "One" });
  assert.deepEqual(of("repo", "GitHub - me/app: An app: small"), {
    kind: "repo",
    title: "me/app",
    about: "An app: small",
  });
  assert.deepEqual(of("issue", "Something else"), { title: "Something else" });
});

test("what GitHub says comes back as a title and where it stands", () => {
  const at = "2026-12-05T20:00:00Z",
    when = Date.parse(at);
  const says = (kind, said) => {
    const { title, stands, at } = githubSays(kind, said);
    return [title, stands, at];
  };
  assert.deepEqual(says("pull", { title: "One", state: "closed", merged: true, at }), ["One", "merged", when]);
  assert.deepEqual(says("pull", { title: "One", state: "open", draft: true }), ["One", "a draft", null]);
  assert.deepEqual(says("issue", { title: "Two", state: "closed", at }), ["Two", "closed", when]);
  assert.deepEqual(says("commit", { title: "fix: a\n\nmore", at }), ["fix: a", "made", when]);
  assert.deepEqual(says("run", { title: "Three", state: "failure", at }), ["Three", "failed", when]);
  assert.deepEqual(says("run", { title: "Three", state: "queued", at }), ["Three", null, null]);
  assert.equal(githubSays("repo", { title: "me/app", about: "A thing" }).about, "A thing");
  assert.equal(githubSays("repo", { message: "Not Found" }), null);
});
