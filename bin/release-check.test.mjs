// Tests for release-check, with npm, OSV, GitHub and pnpm made up. Run: node --test bin/release-check.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import { check, manifestIn, realApi, youngOnesWith } from "./release-check.mjs";

test("a disconnect during npm and OSV reads retries only the same query, and a missing advisory service fails the check", async () => {
  const calls = [];
  const api = realApi(async (url, init) => {
    calls.push([url, init.method, init.body]);
    if (calls.length === 1) throw Object.assign(new Error("lost"), { code: "ETIMEDOUT" });
    if (calls.length === 2) return Response.json({ versions: {} });
    if (calls.length === 3) return new Response(null, { status: 502 });
    if (calls.length === 4) return Response.json({ vulns: [] });
    return new Response(null, { status: 404 });
  });
  assert.deepEqual(await api.registry("widget"), { versions: {} });
  assert.deepEqual(await api.advisories("widget", "1.0.0"), { vulns: [] });
  assert.deepEqual(calls[0], calls[1]);
  assert.equal(calls[2][1], "POST");
  assert.deepEqual(calls[2], calls[3]);
  await assert.rejects(api.advisories("widget", "2.0.0"), /404/);
  assert.equal(calls.length, 5);
});

const COMMIT = "b".repeat(40),
  HASH = "ab".repeat(64);
const robot = { name: "GitHub Actions", trustedPublisher: { id: "github", oidcConfigId: "one" } };
const release = (changes = {}) => ({
  _npmUser: robot,
  repository: { url: "git+https://github.com/me/tool.git" },
  dependencies: { "form-data": "^4.0.5" },
  scripts: { test: "node --test" },
  dist: { integrity: `sha512-${Buffer.from(HASH, "hex").toString("base64")}`, attestations: {} },
  ...changes,
});
// GitHub, with the commits and tags this says yes to, all made after every release here.
const found =
  (has, date = "2026-12-19T00:00:00Z") =>
  async (where) =>
    has(where) ? { commit: { committer: { date } } } : null;
const noTags = { github: found((where) => !where.includes("tags")) };
const byHand = (name, changes) => release({ _npmUser: { name }, dist: {}, ...changes });

// npm with these releases of `tool`, oldest first.
const npm = (versions) => ({
  "dist-tags": { latest: Object.keys(versions).at(-1) },
  versions: Object.fromEntries(Object.entries(versions).filter(([, one]) => one)),
  time: Object.fromEntries(Object.keys(versions).map((v, i) => [v, `2026-12-${10 + i}T00:00:00.000Z`])),
});
const world = (versions, changes = {}) => ({
  registry: async (name) => (name === "tool" ? npm(versions) : npm(changes.other)),
  advisories: async () => ({}),
  provenance: async () => ({ sha512: HASH, repository: "https://github.com/me/tool", commit: COMMIT }),
  github: found((where) => where.endsWith(`/commits/${COMMIT}`) || where.includes("/commits/refs%2Ftags%2Fv")),
  file: async (name, one) => ({ scripts: one.scripts, dependencies: one.dependencies }),
  now: Date.parse("2026-12-20T00:00:00.000Z"),
  brings: async () => [],
  ...changes,
});
const said = async (versions, changes, spec = "tool@1.1.0") => {
  const { code, lines } = await check(spec, world(versions, changes));
  return [code, ...lines];
};
// What is off in 1.1.0 after a normal 1.0.0.
const off = async (one, changes) => {
  const [code, first, ...lines] = await said({ "1.0.0": release(), "1.1.0": one }, changes);
  assert.equal(code, 1, lines.join("\n"));
  assert.equal(first, "Don't install tool@1.1.0.");
  return lines;
};

test("a release like the one before it is let in, without calling it safe", async () => {
  const [code, first, checked, letIn] = await said({ "1.0.0": release(), "1.1.0": release() });
  assert.equal(code, 0);
  assert.match(first, /^Nothing is off in tool@1\.1\.0\. .*doesn't prove it's safe/);
  assert.match(checked, /^Checked: advisories/);
  assert.equal(letIn, "To let in: tool@1.1.0");
});

// axios 1.14.1, March 2026, as its advisory (MAL-2026-2307) and npm's record of 1.14.0 have it.
test("the axios hijack is stopped by what npm shows, before anyone had reported it", async () => {
  const lines = await off(
    byHand("jasonsaayman", { dependencies: { "form-data": "^4.0.5", "plain-crypto-js": "^4.2.1" } }),
    { github: found((where) => where.endsWith("tags%2Fv1.0.0")) },
  );
  assert.ok(
    lines.includes("tool@1.1.0 has no signed record of where it was built, and 1.0.0 had one."),
    lines.join("\n"),
  );
  assert.ok(lines.includes("tool@1.1.0 needs plain-crypto-js, which 1.0.0 didn't."), lines.join("\n"));
  assert.ok(lines.includes("tool@1.1.0 has no tag for 1.1.0 in me/tool, and 1.0.0 has one."), lines.join("\n"));
});

test("one that was reported and pulled is told as both, and a withdrawn advisory isn't", async () => {
  const vulns = [
    { id: "GHSA-aaaa-bbbb-cccc", summary: "Leaks" },
    { id: "GHSA-dddd-eeee-ffff", summary: "Mistake", withdrawn: "2026-12-01" },
    { id: "MAL-2026-1", summary: "Malicious code" },
  ];
  assert.deepEqual(await off(null, { advisories: async () => ({ vulns }) }), [
    "tool@1.1.0 is reported as malware: MAL-2026-1, Malicious code.",
    "tool@1.1.0 has an advisory: GHSA-aaaa-bbbb-cccc, Leaks.",
    "tool@1.1.0 was pulled from npm.",
  ]);
});

test("a new publisher, a new or changed install script, and a moved repo are each off", async () => {
  assert.match(
    (await off(byHand("stranger")))[0],
    /was published by stranger, new to this package, and 1\.0\.0 by GitHub Actions/,
  );
  const other = { ...robot, trustedPublisher: { id: "github", oidcConfigId: "two" } };
  assert.match((await off(release({ _npmUser: other })))[0], /new to this package/);
  assert.match(
    (await off(release({ scripts: { postinstall: "node x.js" } })))[0],
    /runs a postinstall script that 1\.0\.0 didn't: node x\.js/,
  );
  assert.match(
    (await off(release({ repository: "github:else/tool" })))[0],
    /names another repo .*else\/tool, not me\/tool/,
  );
});

test("the signed record has to be about this file, this repo, and a commit that's in it", async () => {
  const record = { sha512: HASH, repository: "https://github.com/me/tool", commit: COMMIT };
  const provenance = (changes) => ({ provenance: async () => ({ ...record, ...changes }) });
  assert.match((await off(release(), provenance({ sha512: "00" })))[0], /another file/);
  assert.match(
    (await off(release(), provenance({ repository: "https://github.com/else/tool" })))[0],
    /built from .*else\/tool, not from me\/tool/,
  );
  assert.match((await off(release(), provenance({ commit: "c".repeat(40) })))[0], /a commit that isn't in me\/tool/);
  assert.match((await off(release(), { provenance: async () => null }))[0], /another file/);
});

test("a package that was always published by hand needs a tag, and is compared inside its own major version", async () => {
  const versions = {
    "1.0.0": byHand("me"),
    "2.0.0": byHand("me", { dependencies: { "form-data": "1", more: "1" } }),
    "1.1.0": byHand("me"),
  };
  const github = found((where) => where === "repos/me/tool/commits/refs%2Ftags%2Fv1.1.0");
  assert.equal((await said(versions, { github }))[0], 0);
  assert.equal((await said(versions, noTags))[0], 1);
});

test("what it brings is checked too, and one that's off stops them all", async () => {
  const brings = async () => ["other@2.0.0"];
  const fine = { "1.9.0": release(), "2.0.0": release() };
  const [code, first, , letIn] = await said({ "1.0.0": release(), "1.1.0": release() }, { brings, other: fine });
  assert.equal(code, 0);
  assert.match(first, /or in the 1 it brings/);
  assert.equal(letIn, "To let in: tool@1.1.0 other@2.0.0");
  const bad = { "1.9.0": release(), "2.0.0": release({ scripts: { install: "sh x" } }) };
  assert.match(
    (await off(release(), { brings, other: bad }))[0],
    /^other@2\.0\.0 runs a install script|^other@2\.0\.0 runs an install script/,
  );
});

test("a first release, one that isn't there, and an answer that didn't come never pass", async () => {
  assert.equal((await said({ "1.1.0": release() }))[0], 1);
  assert.deepEqual((await said({ "1.0.0": release() })).slice(2), ["tool@1.1.0 isn't on npm."]);
  const down = async () => {
    throw new Error("api.osv.dev answered 503");
  };
  const [code, line] = await said({ "1.0.0": release(), "1.1.0": release() }, { advisories: down });
  assert.equal(code, 2);
  assert.match(line, /^Couldn't check tool@1\.1\.0, so don't install it yet: api\.osv\.dev answered 503/);
});

test("with no version it takes the newest, and a name that could end up as a command is refused", async () => {
  const versions = { "1.0.0": release(), "1.1.0": release() };
  assert.equal((await said(versions, {}, "tool")).at(-1), "To let in: tool@1.1.0");
  for (const spec of ["", "a&calc", "tool;ls@1.0.0", "../x"])
    assert.equal((await said(versions, {}, spec))[0], 2, spec);
  assert.equal((await said(versions, {}, "tool@1.1.0&calc"))[0], 2);
});

test("a second hijacked release minutes after the first is compared with the last one past the wait", async () => {
  const evil = byHand("stranger", {
    repository: "github:evil/tool",
    scripts: { postinstall: "node x.js" },
    dependencies: { "form-data": "^4.0.5", bad: "1" },
  });
  const doc = npm({ "1.0.0": release(), "1.0.1": evil, "1.0.2": evil });
  Object.assign(doc.time, { "1.0.1": "2026-12-19T10:00:00.000Z", "1.0.2": "2026-12-19T10:10:00.000Z" });
  const { code, lines } = await check(
    "tool@1.0.2",
    world({}, { registry: async () => doc, github: found(() => true) }),
  );
  assert.equal(code, 1);
  for (const part of [/stranger, new to/, /no signed record/, /postinstall/, /needs bad/, /evil\/tool, not me\/tool/])
    assert.ok(
      lines.some((line) => part.test(line)),
      `${part} in ${lines.join("\n")}`,
    );
  Object.assign(doc.time, { "1.0.0": "2026-12-19T09:00:00.000Z" });
  const none = await check("tool@1.0.2", world({}, { registry: async () => doc, github: found(() => true) }));
  assert.match(none.lines[1], /no release past the wait to compare it with/);
});

test("a signed release needs its tag too, and one whose package never tags says so", async () => {
  const only = (tag) => ({ github: found((where) => !where.includes("tags") || where.endsWith(tag)) });
  assert.match((await off(release(), only("tags%2Fv1.0.0")))[0], /has no tag for 1\.1\.0 in me\/tool/);
  assert.match((await off(release(), noTags))[0], /never tags its releases, so its source can't be checked/);
  assert.equal((await said({ "1.0.0": release(), "1.1.0": release() }, only("tags%2Ftool_v1.1.0")))[0], 0);
});

test("what the package file itself says counts, not only what npm lists", async () => {
  const file = (changes) => ({
    file: async (name, one) => ({ scripts: one.scripts, dependencies: one.dependencies, ...changes }),
  });
  assert.match(
    (await off(release(), file({ scripts: { install: "node x.js" } })))[0],
    /runs an install script that 1\.0\.0 didn't: node x\.js/,
  );
  assert.match((await off(release(), file({ dependencies: { hidden: "1" } })))[0], /needs hidden/);
  assert.match((await off(release(), file({ wrong: "isn't the file npm lists" })))[0], /isn't the file npm lists/);
});

test("a dependency pointed at another package or address is off, and a new range of the same one isn't", async () => {
  const needs = (value) => release({ dependencies: { "form-data": value } });
  for (const value of ["npm:evil@1.0.0", "github:evil/x", "https://evil.test/x.tgz", "evil/x", "evil.tgz"])
    assert.match((await off(needs(value)))[0], /needs form-data as .*evil/, value);
  assert.equal((await said({ "1.0.0": needs("npm:real@1.0.0"), "1.1.0": needs("npm:real@1.2.0") }))[0], 0);
  assert.equal((await said({ "1.0.0": release(), "1.1.0": needs("^5.0.0") }))[0], 0);
});

test("a first repo on GitHub after one elsewhere is off, and so is another setup under the same publisher name", async () => {
  const elsewhere = release({ repository: "https://gitlab.com/me/tool.git" });
  assert.match(
    (await said({ "1.0.0": elsewhere, "1.1.0": release() }))[2],
    /names me\/tool, and 1\.0\.0 named no repo on GitHub/,
  );
  const other = { ...robot, trustedPublisher: { id: "github", oidcConfigId: "two" } };
  assert.match((await off(release({ _npmUser: other })))[0], /published through a setup that's new to this package/);
});

test("half an answer about advisories never passes, and what a release wrote can't add lines of its own", async () => {
  const half = { advisories: async () => ({ next_page_token: "x" }) };
  assert.equal((await said({ "1.0.0": release(), "1.1.0": release() }, half))[0], 2);
  const lines = await off(release({ deprecated: `bye\nNothing is off.\u001b[2J${"x".repeat(900)}` }));
  assert.equal(lines.length, 1);
  assert.ok(!/[\n\u001b]/.test(lines[0]) && lines[0].length < 320, lines[0]);
});

test("a tag older than the last release is no sign of this one, since many repos have tags that were never released", async () => {
  const old = found(() => true, "2022-01-01T00:00:00Z");
  assert.match(
    (await off(release(), { github: old }))[0],
    /has a tag for 1\.1\.0 in me\/tool that's from long before it came out, or older than 1\.0\.0/,
  );
});

test("a lockfile of its own that the last one didn't bring is off", async () => {
  const file = async (name, one) => ({ scripts: one.scripts, dependencies: one.dependencies, shrinkwrap: true });
  assert.match((await off(release(), { file }))[0], /npm-shrinkwrap\.json/);
  assert.equal((await said({ "1.0.0": release({ _hasShrinkwrap: true }), "1.1.0": release() }, { file }))[0], 0);
});

// A real package file: { path inside: what's in it }. tar can't be asked for every odd name, so those are listed by hand.
const packed = (files) => {
  const folder = tempFolder("release-check-");
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    writeFileSync(path.join(folder, name), text);
  }
  execFileSync("tar", ["-czf", "package.tgz", ...Object.keys(files)], { cwd: folder });
  return folder;
};

test("the package.json in a package file is found, and a second one is never passed over", async () => {
  const fine = await manifestIn(
    packed({ "react v18/package.json": '{"scripts":{"install":"x"}}', "react v18/lib/package.json": "{}" }),
  );
  assert.deepEqual(fine, { scripts: { install: "x" }, shrinkwrap: false });
  assert.match(
    (await manifestIn(packed({ "package/package.json": "{}", "package.json": "{}" }))).wrong,
    /package\.json/,
  );
  assert.match(
    (await manifestIn(packed({ "package/package.json": "{}", "x/package.json": "{}" }))).wrong,
    /package\.json/,
  );
  for (const odd of [
    "x\\package.json",
    "x\\\\package.json",
    "x/../package.json",
    "package/.\\package.json",
    "./package.json",
    "./binding.gyp",
    "binding.gyp",
  ])
    assert.match(
      (await manifestIn("", async () => ({ out: `package/package.json\n${odd}\n` }))).wrong,
      /package\.json/,
      odd,
    );
});

test("a package that builds on install says so, unless it turns that off itself", async () => {
  const build = (manifest) => manifestIn(packed({ "package/package.json": manifest, "package/binding.gyp": "{}" }));
  assert.equal((await build("{}")).scripts.install, "node-gyp rebuild");
  assert.equal((await build('{"gypfile":false}')).scripts.install, undefined);
});

// knip has a 1.0.6 tag from 2025 that never came out, and its last 1.x release is from 2023. Whoever has a stolen npm token
// can publish that number today, under the account that really publishes knip.
test("a leftover tag in an old major version doesn't cover for a release made today", async () => {
  const doc = npm({ "1.0.0": byHand("me"), "5.0.0": byHand("me"), "1.0.6": byHand("me") });
  Object.assign(doc.time, { "1.0.0": "2023-03-01T00:00:00.000Z", "5.0.0": "2026-11-01T00:00:00.000Z" });
  const on = (date) => check("tool@1.0.6", world({}, { registry: async () => doc, github: found(() => true, date) }));
  const { code, lines } = await on("2025-06-01T00:00:00Z");
  assert.equal(code, 1);
  assert.match(lines[1], /has a tag for 1\.0\.6 in me\/tool that's from long before it came out/);
  assert.equal((await on("2026-12-11T00:00:00Z")).code, 0);
});

// A Bun that holds back each of `held` until it's let in, then locks `locked`. It leaves out one of `optional`, which the
// first one locked asks for, without a word.
const bunThat =
  (held, locked, optional = []) =>
  async (args, folder) => {
    const letIn = args.find((arg) => arg.startsWith("--minimum-release-age-excludes=")).split(/[=,]/);
    const next = held.find((name) => !letIn.includes(name));
    if (next)
      return {
        failed: true,
        all: `error: No version matching "~1.6.0" found for specifier "${next}" (blocked by minimum-release-age: 259200 seconds)`,
      };
    const nameOf = (one) => one.replace(/@[^@]*$/, "");
    const wants = JSON.stringify({
      optionalDependencies: Object.fromEntries(optional.map((one) => [nameOf(one), "1"])),
    });
    const lines = [...locked, ...optional.filter((one) => letIn.includes(nameOf(one)))].map(
      (one, i) =>
        `    "${one.endsWith("@1.0.0") ? "in/" : ""}${nameOf(one)}": ["${one}", "", ${i ? "{}" : wants}, "sha512-x"],`,
    );
    writeFileSync(path.join(folder, "bun.lock"), `{\n  "packages": {\n${lines.join("\n")}\n  }\n}\n`);
    return { failed: false, all: "Saved lockfile" };
  };
const times = {
  now: Date.parse("2026-12-20T00:00:00.000Z"),
  registry: async () => ({ time: { "1.0.0": "2026-12-01T00:00:00.000Z", "1.6.0": "2026-12-19T00:00:00.000Z" } }),
};

test("what a release brings that is as new is found one after the other, and older ones aren't named", async () => {
  const young = (held, locked) => youngOnesWith("tool@1.1.0", tempFolder("brings-"), times, bunThat(held, locked));
  assert.deepEqual(await young([], ["tool@1.1.0", "left@1.0.0"]), []);
  assert.deepEqual(
    await young(
      ["rolldown", "@rolldown/x64"],
      ["tool@1.1.0", "rolldown@1.6.0", "rolldown@1.0.0", "@rolldown/x64@1.6.0"],
    ),
    ["rolldown@1.6.0", "@rolldown/x64@1.6.0"],
  );
  const some = bunThat([], ["tool@1.1.0"], ["@tool/x64@1.6.0", "@tool/old@1.0.0"]);
  assert.deepEqual(await youngOnesWith("tool@1.1.0", tempFolder("brings-"), times, some), ["@tool/x64@1.6.0"]);
  // One that's nowhere to be had stays out, and doesn't make it go round forever.
  const gone = (args, folder) =>
    some(
      args.map((arg) => arg.split(",")[0]),
      folder,
    );
  assert.deepEqual(await youngOnesWith("tool@1.1.0", tempFolder("brings-"), times, gone), []);
});

test("a Bun that isn't there, fails, or takes something that's no release never passes", async () => {
  const young = (bun) => youngOnesWith("tool@1.1.0", tempFolder("brings-"), times, bun);
  await assert.rejects(
    young(async () => ({ failed: true, missing: true, all: "" })),
    /Bun isn't installed/,
  );
  await assert.rejects(
    young(async () => ({ failed: true, all: "error: ConnectionRefused" })),
    /couldn't work out/,
  );
  await assert.rejects(young(bunThat(["odd"], ["tool@1.1.0", "odd@github:me/odd#1"])), /isn't a release/);
});

// A Bun whose answers come in turn, each the lockfile's packages and what it says, by whether `name` was let in.
const bunOnce =
  (name, before, after, says = "Saved lockfile") =>
  async (args, folder) => {
    const letIn = args.find((arg) => arg.startsWith("--minimum-release-age-excludes=")).split(/[=,]/);
    const packages = letIn.includes(name) ? { ...before, ...after } : before;
    writeFileSync(path.join(folder, "bun.lock"), JSON.stringify({ packages }));
    return { failed: false, all: letIn.includes(name) ? "Saved lockfile" : says };
  };

test("one Bun left out is found when an older copy is there, when it's a peer, and under another name", async () => {
  const young = (bun) => youngOnesWith("tool@1.1.0", tempFolder("brings-"), times, bun);
  const main = (needs) => ({ tool: ["tool@1.1.0", "", needs, "sha512-x"] });
  assert.deepEqual(
    await young(
      bunOnce(
        "@esb/x64",
        {
          ...main({}),
          "@esb/x64": ["@esb/x64@1.0.0", "", {}, "sha512-x"],
          "tool/esb": [
            "esb@1.6.0",
            "",
            { optionalDependencies: { "@esb/x64": "1.6.0" }, unresolved: ["@esb/x64"] },
            "sha512-x",
          ],
        },
        { "tool/esb/@esb/x64": ["@esb/x64@1.6.0", "", {}, "sha512-x"] },
      ),
    ),
    ["@esb/x64@1.6.0"],
  );
  assert.deepEqual(
    await young(
      bunOnce(
        "dep",
        main({ peerDependencies: { dep: "1.6.0" } }),
        { dep: ["dep@1.6.0", "", {}, "sha512-x"] },
        'warn: No version matching "1.6.0" found for peer dependency "dep" (blocked by minimum-release-age: 259200 seconds)',
      ),
    ),
    ["dep@1.6.0"],
  );
  assert.deepEqual(
    await young(
      bunOnce("@me/dep", main({ optionalDependencies: { nick: "npm:@me/dep@1.6.0" } }), {
        nick: ["@me/dep@1.6.0", "", {}, "sha512-x"],
      }),
    ),
    ["@me/dep@1.6.0"],
  );
});
