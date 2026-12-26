#!/usr/bin/env run-js
// release-check: looks at one npm release before it's let in ahead of the three-day wait. It installs nothing.
//
//   release-check vite@8.4.6     that release, and what it brings that's also under three days old
//   release-check vite           its newest
//
// It ends with 0 when nothing is off, 1 when something is, and 2 when it couldn't check. npm's and Bun's own audits read
// packages that are already in the lockfile, so they come too late for this.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const WAIT_MINUTES = 3 * 24 * 60;
// Of 42 popular packages, the longest time from tag to release was nine hours (12/25).
const TAG_DAYS = 7;
// Both go into a command and an address, so nothing else gets through.
const NAME = /^(@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/i,
  VERSION = /^\d+\.\d+\.\d+(-[0-9a-z.-]+)?(\+[0-9a-z.-]+)?$/i;
const INSTALL_SCRIPTS = ["preinstall", "install", "postinstall"];

const splitSpec = (spec) => {
  const at = spec.indexOf("@", 1);
  return at < 0 ? [spec, "latest"] : [spec.slice(0, at), spec.slice(at + 1)];
};
const sha512Of = ({ dist }) =>
  Buffer.from(/^sha512-(\S+)/.exec(dist.integrity ?? "")?.[1] ?? "", "base64").toString("hex");
const repoOf = (release) => {
  const url = typeof release?.repository === "string" ? release.repository : release?.repository?.url;
  const [, repo] = /(?:github\.com[/:]|^github:|^)([\w.-]+\/[\w.-]+?)(?:\.git)?(?:[/#].*)?$/.exec(url ?? "") ?? [];
  return repo?.toLowerCase();
};
// Where a dependency really comes from when its value isn't a plain range: another package, a repo, or an address.
const sourceOf = (value) => {
  const text = String(value);
  if (text.startsWith("npm:")) return `npm:${splitSpec(text.slice(4))[0]}`;
  return /[:/]|\.(tgz|tar|tar\.gz)$/i.test(text) ? text : "";
};
const dependenciesOf = (one) =>
  new Map(
    Object.entries({ ...one.dependencies, ...one.optionalDependencies, ...one.peerDependencies }).map(
      ([name, value]) => [name, sourceOf(value)],
    ),
  );
// Trusted publishing goes by the setup on npm that let it in, and anything else by the account.
const publisherOf = ({ _npmUser: user }) =>
  user?.trustedPublisher ? `${user.trustedPublisher.id} ${user.trustedPublisher.oidcConfigId}` : user?.name;
const publisherName = ({ _npmUser: user }) => user?.name ?? "nobody named";
// A release's own words go to the session that reads this, so they stay on one short line.
const oneLine = (text) =>
  String(text)
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ")
    .slice(0, 280);

// The releases before this one that are past the wait themselves, newest first. A hijacker often publishes twice within
// minutes, and the second must not be compared with the first.
const settledBefore = (doc, version, now) =>
  Object.keys(doc.versions)
    .filter((v) => doc.time[v] < doc.time[version] && Date.parse(doc.time[v]) < now - WAIT_MINUTES * 60_000)
    .sort((a, b) => (doc.time[a] < doc.time[b] ? 1 : -1));

// What is off about one release, each as the end of a sentence that starts with its name.
async function offWith(name, version, api) {
  const doc = await api.registry(name);
  if (!doc.time?.[version]) return ["isn't on npm"];
  const answer = (await api.advisories(name, version)) ?? {};
  if (answer.next_page_token) throw new Error("the list of advisories came back incomplete");
  const reports = (answer.vulns ?? []).filter(({ withdrawn }) => !withdrawn);
  const malware = reports.filter(({ id }) => id.startsWith("MAL-")),
    holes = reports.filter(({ id }) => !id.startsWith("MAL-"));
  const told = ({ id, summary }) => (summary ? `${id}, ${summary}` : id);
  const off = malware.map((report) => `is reported as malware: ${told(report)}`);
  if (holes.length)
    off.push(`has ${holes.length === 1 ? "an advisory" : `${holes.length} advisories, the first`}: ${told(holes[0])}`);
  const release = doc.versions[version];
  if (!release) return [...off, "was pulled from npm"];
  if (release.deprecated) off.push(`is marked deprecated: ${release.deprecated}`);

  // The last one in the same major version when there is one, since an older major gets patches in between.
  const settled = settledBefore(doc, version, api.now);
  const steady = settled.filter((v) => version.includes("-") || !v.includes("-"));
  const last = steady.find((v) => v.split(".")[0] === version.split(".")[0]) ?? steady[0];
  if (!last) return [...off, "has no release past the wait to compare it with"];
  const was = doc.versions[last];

  const publisher = publisherOf(release);
  if (!publisher || !settled.some((v) => publisherOf(doc.versions[v]) === publisher))
    off.push(
      publisherName(release) === publisherName(was)
        ? `was published through a setup that's new to this package, though by the same name as ${last}, ${publisherName(was)}`
        : `was published by ${publisherName(release)}, new to this package, and ${last} by ${publisherName(was)}`,
    );
  if (!release.dist.attestations && was.dist.attestations)
    off.push(`has no signed record of where it was built, and ${last} had one`);

  // npm lists what the publisher sent beside the package, and what runs is in the file, so both are read.
  const file = await api.file(name, release);
  if (file.wrong) return [...off, file.wrong];
  for (const script of INSTALL_SCRIPTS) {
    const now = [file, release]
      .map(({ scripts }) => scripts?.[script])
      .find((one) => one && one !== was.scripts?.[script]);
    if (now) off.push(`runs ${script === "install" ? "an" : "a"} ${script} script that ${last} didn't: ${now}`);
  }
  if (file.shrinkwrap && !was._hasShrinkwrap)
    off.push(`brings an npm-shrinkwrap.json, which can point its dependencies anywhere, and ${last} didn't`);
  const had = dependenciesOf(was);
  const needs = new Map();
  for (const [dependency, source] of [...dependenciesOf(release), ...dependenciesOf(file)])
    if (had.get(dependency) !== source) needs.set(dependency, source ? `${dependency} as ${source}` : dependency);
  if (needs.size) off.push(`needs ${[...needs.values()].join(", ")}, which ${last} didn't`);

  return [...off, ...(await offWithSource(name, version, last, doc, api))];
}

// When the commit behind a version's tag was made, or null with no tag. Several tags could be meant, so it looks until one
// is newer than `after`.
async function tagged(name, version, repo, api, after = 0) {
  const short = name.split("/").pop();
  const names = [
    `v${version}`,
    version,
    `${name}@${version}`,
    `${short}@${version}`,
    `${short}-v${version}`,
    `${short}_v${version}`,
  ];
  let newest = null;
  for (const tag of new Set(names)) {
    const behind = await api.github(`repos/${repo}/commits/${encodeURIComponent(`refs/tags/${tag}`)}`);
    if (behind) newest = Math.max(newest ?? 0, Date.parse(behind.commit.committer.date));
    if (newest > after) break;
  }
  return newest;
}

// Whether the release's repo has it: a tag for the version, and the commit its signed record names. The commit alone
// isn't enough, since GitHub also finds one that's only in somebody's fork.
async function offWithSource(name, version, last, doc, api) {
  const release = doc.versions[version];
  const repo = repoOf(release),
    wasRepo = repoOf(doc.versions[last]);
  if (!repo) return ["names no repo on GitHub, so its source can't be looked up"];
  if (repo !== wasRepo)
    return [
      wasRepo
        ? `names another repo than ${last}: ${repo}, not ${wasRepo}`
        : `names ${repo}, and ${last} named no repo on GitHub`,
    ];
  if (release.dist.attestations) {
    const record = await api.provenance(name, version);
    if (record?.sha512 !== sha512Of(release)) return ["has a signed record that's about another file"];
    if (repoOf({ repository: record.repository }) !== repo)
      return [`was built from ${record.repository}, not from ${repo}`];
    if (!/^[0-9a-f]{40}$/.test(record.commit ?? "") || !(await api.github(`repos/${repo}/commits/${record.commit}`)))
      return [`was built from a commit that isn't in ${repo}`];
  }
  // Many repos have tags for versions that never came out, some in a major version that ended years ago, and a hijacker can
  // pick one of those numbers. When it was published is the one thing they can't pick, so the tag has to be from then.
  const after = Math.max(Date.parse(doc.time[last]), Date.parse(doc.time[version]) - TAG_DAYS * 24 * 60 * 60_000);
  const at = await tagged(name, version, repo, api, after);
  if (at !== null)
    return at > after
      ? []
      : [`has a tag for ${version} in ${repo} that's from long before it came out, or older than ${last}`];
  return (await tagged(name, last, repo, api)) !== null
    ? [`has no tag for ${version} in ${repo}, and ${last} has one`]
    : [`comes from ${repo}, which never tags its releases, so its source can't be checked`];
}

// check(spec, api): what to say about a release and all it brings, and the code to end with.
export async function check(spec, api) {
  const [name, wanted] = splitSpec(spec);
  if (!NAME.test(name)) return { code: 2, lines: ["Usage: release-check <name>[@<version>]"] };
  try {
    const version = VERSION.test(wanted) ? wanted : (await api.registry(name))["dist-tags"]?.[wanted];
    if (!VERSION.test(version ?? "")) return { code: 2, lines: [`${name} has no release called ${wanted}.`] };
    const main = `${name}@${version}`;
    const mainOff = await offWith(name, version, api);
    // One that's off isn't resolved any further, and one that was pulled can't be.
    const brought = mainOff.length ? [] : await api.brings(main);
    const others = await Promise.all(brought.map(async (other) => [other, await offWith(...splitSpec(other), api)]));
    const off = [[main, mainOff], ...others].flatMap(([one, lines]) =>
      lines.map((line) => `${oneLine(`${one} ${line}`)}.`),
    );
    if (off.length) return { code: 1, lines: [`Don't install ${main}.`, ...off] };
    const with_ = brought.length ? ` or in the ${brought.length} it brings that are as new` : "";
    return {
      code: 0,
      lines: [
        `Nothing is off in ${main}${with_}. A fresh hijack may not be reported yet, so this doesn't prove it's safe.`,
        "Checked: advisories and malware reports, who published it and how, install scripts, new dependencies, and its tag on GitHub.",
        `To let in: ${[main, ...brought].join(" ")}`,
      ],
    };
  } catch (error) {
    return { code: 2, lines: [`Couldn't check ${spec}, so don't install it yet: ${oneLine(error.message)}`] };
  }
}

const run = (command, args, options = {}) =>
  new Promise((resolve) =>
    execFile(command, args, { timeout: 60_000, maxBuffer: 1 << 24, windowsHide: true, ...options }, (error, out, err) =>
      resolve({ failed: Boolean(error), missing: error?.code === "ENOENT", out, all: `${out}\n${err}` }),
    ),
  );

async function json(url, body) {
  const answer = await fetch(url, {
    ...(body && { method: "POST", body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(20_000),
  });
  if (answer.status === 404) return null;
  if (!answer.ok) throw new Error(`${new URL(url).host} answered ${answer.status}`);
  return answer.json();
}

async function inFolder(work) {
  const folder = mkdtempSync(path.join(os.tmpdir(), "release-check-"));
  try {
    return await work(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const inBun = (args, cwd) => run("bun", args, { cwd });

// What a release brings that's under three days old too, each as name@version. Bun works out what it needs, in a lockfile in
// this empty folder, and installs nothing. It stops at a package whose only fitting versions are too new, and leaves out an
// optional one like that without a word, as with a tool's build for each system. So those are let in and it goes again.
export async function youngOnesWith(spec, folder, { registry, now }, bun = inBun) {
  const letIn = new Set();
  let locked;
  for (;;) {
    // Anew each time, since Bun keeps to a lockfile that's there.
    rmSync(path.join(folder, "bun.lock"), { force: true });
    writeFileSync(path.join(folder, "package.json"), '{ "name": "release-check", "private": true }\n');
    const { failed, missing, all } = await bun(
      [
        "add",
        spec,
        "--lockfile-only",
        "--ignore-scripts",
        "--registry=https://registry.npmjs.org/",
        `--minimum-release-age=${WAIT_MINUTES * 60}`,
        `--minimum-release-age-excludes=${[spec, ...letIn].join(",")}`,
      ],
      folder,
    );
    if (missing) throw new Error("Bun isn't installed");
    // Said as it stops, or as a warning when only a peer is held back.
    const held = [...all.matchAll(/for (?:specifier|peer dependency) "([^"]+)" \(blocked by minimum-release-age/g)].map(
      ([, name]) => name,
    );
    if (!failed) {
      // Bun's lockfile is JSON with a comma after each last item.
      const text = readFileSync(path.join(folder, "bun.lock"), "utf8").replace(/,(\s*[}\]])/g, "$1");
      locked = Object.entries(JSON.parse(text).packages ?? {});
      const there = new Set(locked.map(([where]) => where));
      for (const [, [, , needs]] of locked) {
        const optional = needs?.optionalDependencies ?? {};
        // `unresolved` names one that's left out while another version of it is there.
        for (const name of [...Object.keys(optional).filter((one) => !there.has(one)), ...(needs?.unresolved ?? [])]) {
          const from = sourceOf(optional[name] ?? "");
          held.push(from.startsWith("npm:") ? from.slice(4) : name);
        }
      }
    }
    const more = [...new Set(held)].filter((name) => !letIn.has(name));
    for (const name of more) {
      if (!NAME.test(name)) throw new Error("Bun named something that isn't a package");
      letIn.add(name);
    }
    if (failed && !more.length) throw new Error("Bun couldn't work out what it brings");
    if (!failed && !more.length) break;
  }
  const young = new Set();
  for (const [where, [one]] of locked) {
    const [name, version] = splitSpec(one);
    // Where it sits is its name, after the names of what it sits in. One asked for under another name is let in by that one.
    const asked = [...letIn].some((other) => other === name || where === other || where.endsWith(`/${other}`));
    if (!asked || one === spec) continue;
    if (!VERSION.test(version)) throw new Error("Bun named something that isn't a release");
    if (!(Date.parse((await registry(name)).time?.[version]) < now - WAIT_MINUTES * 60_000)) young.add(one);
  }
  return [...young];
}

const HIDDEN = "hides which package.json is its own";
// The package.json in the package file in this folder. Nothing is unpacked: tar prints that one file.
export async function manifestIn(cwd, tar = (args) => run("tar", args, { cwd })) {
  const listed = await tar(["-tzf", "package.tgz"]);
  if (listed.failed) throw new Error("tar couldn't read the package file");
  const inside = listed.out.split(/\r?\n/).filter(Boolean);
  // Installers read a backslash as a slash, follow "." and "..", and take a file outside any folder. No honest package needs those,
  // so one with any is refused. GNU tar writes a letter like é as \303\251, which isn't a backslash.
  if (inside.some((one) => /\\|(^|\/)\.{1,2}(\/|$)|^[^/]*$/.test(one.replace(/\\[23]\d\d/g, ""))))
    return { wrong: HIDDEN };
  // The first folder can have any name, and installers drop it.
  const named = (file) =>
    inside.filter((one) => path.posix.normalize(one).toLowerCase().split("/").slice(1).join("/") === file);
  const [manifest, ...more] = named("package.json");
  if (!manifest || more.length || !/^[^-*?[\]/][^*?[\]/]*\/package\.json$/.test(manifest)) return { wrong: HIDDEN };
  const printed = await tar(["-xzOf", "package.tgz", manifest]);
  if (printed.failed) throw new Error("tar couldn't read the package file");
  const { scripts = {}, ...rest } = JSON.parse(printed.out.replace(/^\uFEFF/, ""));
  // npm builds a package with this file on install, with no script that says so.
  if (named("binding.gyp").length && rest.gypfile !== false && !scripts.install && !scripts.preinstall)
    scripts.install = "node-gyp rebuild";
  return { ...rest, scripts, shrinkwrap: named("npm-shrinkwrap.json").length > 0 };
}

// The package.json inside the package file, whose hash has to be the one npm lists. Nothing is unpacked: tar prints that
// one file.
const readFile = (release) =>
  inFolder(async (cwd) => {
    const { hostname, protocol } = new URL(release.dist.tarball);
    if (protocol !== "https:" || hostname !== "registry.npmjs.org")
      return { wrong: "has its file somewhere else than npm" };
    const answer = await fetch(release.dist.tarball, { signal: AbortSignal.timeout(60_000) });
    if (!answer.ok) throw new Error(`npm answered ${answer.status} for the package file`);
    const hash = createHash("sha512");
    const hashing = new Transform({
      transform(chunk, _, next) {
        hash.update(chunk);
        next(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(answer.body), hashing, createWriteStream(path.join(cwd, "package.tgz")));
    if (hash.digest("hex") !== sha512Of(release)) return { wrong: "isn't the file npm lists" };
    return manifestIn(cwd);
  });

// Four at a time, since a release can bring twenty packages of several megabytes each.
function fourAtATime(work) {
  let busy = 0;
  const waiting = [];
  return async (...args) => {
    if (busy >= 4) await new Promise((go) => waiting.push(go));
    else busy++;
    try {
      return await work(...args);
    } finally {
      if (waiting.length) waiting.shift()();
      else busy--;
    }
  };
}

function realApi() {
  const kept = new Map();
  const once = (key, make) => kept.get(key) ?? kept.set(key, make()).get(key);
  const file = fourAtATime(readFile);
  const api = {
    now: Date.now(),
    file: (name, release) => file(release),
    registry: (name) =>
      once(name, async () => {
        const doc = await json(`https://registry.npmjs.org/${name.replace("/", "%2f")}`);
        if (!doc) throw new Error(`${name} isn't on npm`);
        return doc;
      }),
    advisories: (name, version) =>
      json("https://api.osv.dev/v1/query", { version, package: { name, ecosystem: "npm" } }),
    async provenance(name, version) {
      const answer = await json(
        `https://registry.npmjs.org/-/npm/v1/attestations/${name.replace("/", "%2f")}@${version}`,
      );
      const signed = answer?.attestations?.find(({ predicateType }) =>
        predicateType.startsWith("https://slsa.dev/provenance/"),
      );
      if (!signed) return null;
      const { subject, predicate } = JSON.parse(Buffer.from(signed.bundle.dsseEnvelope.payload, "base64"));
      const { externalParameters, resolvedDependencies } = predicate.buildDefinition ?? {};
      return {
        sha512: subject?.[0]?.digest?.sha512,
        repository: externalParameters?.workflow?.repository,
        commit: resolvedDependencies?.[0]?.digest?.gitCommit,
      };
    },
    // Through gh, since GitHub gives a request with no sign-in only 60 an hour.
    github: (where) =>
      once(where, async () => {
        const { failed, missing, out, all } = await run("gh", ["api", where]);
        if (!failed) return JSON.parse(out);
        if (!missing && /HTTP (404|422)/.test(all)) return null;
        throw new Error(missing ? "gh isn't installed" : `GitHub didn't answer: ${all.trim().split("\n")[0]}`);
      }),
    brings: (spec) => inFolder((folder) => youngOnesWith(spec, folder, api)),
  };
  return api;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, lines } = process.argv.length === 3 ? await check(process.argv[2], realApi()) : await check("", {});
  console.log(lines.join("\n"));
  process.exitCode = code;
}
