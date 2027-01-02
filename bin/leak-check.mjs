#!/usr/bin/env node
// leak-check: finds text that could identify an employer before it leaves a
// work machine or lands in this public repo. It matches shapes, not meaning:
// a Git host other than the public ones, a URL whose host isn't on the public
// list below, a ticket id, an email address, a chat channel, a secret-shaped
// token, and every name in a denylist kept outside this repo.
//
//   leak-check [file ...]          scan files, or stdin when none is given
//   leak-check commits <rev ...>   scan the authors, messages, file paths and
//                                  added lines of the commits
//                                  `git rev-list <rev ...>` lists
//   leak-check outgoing <sha> [url]  exclude only commits the push destination has
//   leak-check redact              replace private lines in a log on stdin
//   leak-check cloud <checkout>    check stdin for a launch in that repo
//   leak-check copy <file>         with a populated work list, copy a clean
//                                  UPSTREAM NOTE without printing it
//
// Exit 0 is clean, 1 means hits (each printed with its line), 2 is a usage
// or git error. docs/upstream.md says where each side of the loop runs it, and
// git/hooks/pre-push runs it on pushes to the public repo.
//
// The denylist is one name per line, # for comments, matched as whole words
// in any case. It lives at $LEAK_CHECK_DENYLIST or
// ~/.config/leak-check/denylist.txt, outside every repo, so it can't be
// committed with one; a commit that adds a file named like it is a hit too.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";

// Windows looks for a program in the folder it starts in before PATH, and that can be a cloned repo with a gh.exe of its own.
process.env.NoDefaultCurrentDirectoryInExePath = "1";

// Hosts that are public and say nothing about an employer. A host matches an
// entry or any subdomain of it. Add a host here, with its reason, only when
// it is a public product's own site that a public setup would link to.
export const PUBLIC_HOSTS = [
  // Source hosting anyone can use.
  "github.com",
  "githubusercontent.com",
  "github.io",
  "gitlab.com",
  "bitbucket.org",
  "codeberg.org",
  // Anthropic and the harnesses this repo configures.
  "anthropic.com",
  "claude.ai",
  "claude.com",
  "opencode.ai",
  "artificialanalysis.ai",
  // The public model benchmarks docs/decisions.md and docs/models.md link.
  "arena.ai",
  "capy.ai",
  "coderabbit.ai",
  "intelligence.ai",
  "reactbench.com",
  "sketchagent.dev",
  "threejseval.com",
  "frontier-3d.com",
  "philolabs.ai",
  "unrealbench.dev",
  "vals.ai",
  // Game studios' public docs and talks, which the 3D guide's rules come from.
  "dev.epicgames.com",
  "advances.realtimerendering.com",
  "media.gdcvault.com",
  // Docs for the stacks and tools the repo's files name.
  "nodejs.org",
  "npmjs.com",
  "bun.com",
  "pnpm.io",
  "nextjs.org",
  "vercel.com",
  "react.dev",
  "developer.mozilla.org",
  "w3.org",
  "apache.org",
  "dart.dev",
  "flutter.dev",
  "expo.dev",
  "playwright.dev",
  "developers.cloudflare.com",
  "schemastore.org",
  "fxtwitter.com",
  "shadcn.com",
  "ui.shadcn.com",
  "tailwindcss.com",
  "zod.dev",
  "parallel.ai",
  "ghostty.org",
  "code.visualstudio.com",
  "microsoft.com",
  "apple.com",
  "conventionalcommits.org",
  "cursor.com",
  "openai.com",
  // Google's own packages of Chrome, for the Linux the tests run in.
  "dl.google.com",
  // The licence and the citations in the learn skill's copy of PRINCIPLES.md.
  "creativecommons.org",
  "doi.org",
  "fightforthehuman.com",
  // The licence links in the fonts' OFL.txt files and Allo's author in its copyright line.
  "scripts.sil.org",
  "openfontlicense.org",
  "joshpuckett.me",
  // Python's public package index and its file host, in scan-skill.py.lock.
  "pypi.org",
  "files.pythonhosted.org",
  // Where release-check looks up a package: npm's registry, the public list of advisories, and the name of a build record.
  "registry.npmjs.org",
  "api.osv.dev",
  "slsa.dev",
  // Where docs/stack.md gets Homebrew, Git, the Claude in Chrome extension, Blender, and Mobbin.
  "brew.sh",
  "git-scm.com",
  "chromewebstore.google.com",
  "blender.org",
  "mobbin.com",
  // Paintings to take a real reference from (ui-look.md).
  "blick.gallery",
  // Where Herdr's own README says to download it, for GitHub's Mac.
  "releases.herdr.dev",
  // VS Code's extensions, on a domain whose other names are companies' own.
  "marketplace.visualstudio.com",
  // RFC 2606 names reserved for examples.
  "example.com",
  "example.org",
  "example.net",
  "example",
  "test",
  "invalid",
  "localhost",
];

// Hosts whose first label names the customer: a company's own chat, tracker,
// or wiki on a shared service. Matched in bare text too, not only in URLs.
const TENANT_SERVICES = [
  "atlassian.net",
  "jira.com",
  "slack.com",
  "okta.com",
  "oktapreview.com",
  "sharepoint.com",
  "service-now.com",
  "servicenow.com",
  "zendesk.com",
  "pagerduty.com",
  "datadoghq.com",
  "sentry.io",
  "notion.site",
  "monday.com",
  "webex.com",
  "zoom.us",
  "ghe.com",
  "visualstudio.com",
  "awsapps.com",
];
// Services that put the customer in the URL's path instead, like
// dev.azure.com/<company>/<project>.
const PATH_TENANT_SERVICES = ["dev.azure.com", "linear.app"];
// First path segments that are the service's own public pages, not a customer.
const PATH_TENANT_PUBLIC = new Set([
  "docs",
  "pricing",
  "changelog",
  "about",
  "blog",
  "careers",
  "method",
  "features",
  "customers",
  "contact",
  "security",
  "download",
  "integrations",
  "readme",
  "login",
  "signup",
  "privacy",
  "terms",
]);

// Schemes that reach a server, where a host with no dot or a bare IP address
// can only be on a private network. Others, like chrome:// or vscode://, name
// a local page with a single word.
const NETWORK_SCHEMES = new Set(["http", "https", "ssh", "git", "ftp", "ws", "wss"]);
const LOOPBACK = /^(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0)$/i;
// Single words that tests and docs use as stand-in hosts.
const PLACEHOLDER_HOSTS = new Set([
  "host",
  "hostname",
  "server",
  "remote",
  "foo",
  "bar",
  "baz",
  "example",
  "domain",
  "myhost",
  "yourhost",
]);

// Top-level names only a private network resolves.
const PRIVATE_TLDS = ["internal", "corp", "intranet", "intra", "lan", "local", "private", "home.arpa"];

// Uppercase words before a dash and a number that are standards, not tickets.
const NOT_TICKETS = new Set([
  "UTF",
  "ISO",
  "SHA",
  "RFC",
  "CVE",
  "CWE",
  "AES",
  "RSA",
  "HTTP",
  "TLS",
  "SSL",
  "GPT",
  "ES",
  "ECMA",
  "WCAG",
  "IPV",
  "MD",
  "BASE",
  "PEP",
  "ECMASCRIPT",
  "IEEE",
  "UTC",
  "GMT",
  "COVID",
  "LICENSE",
  // License names.
  "GPL",
  "LGPL",
  "AGPL",
  "MPL",
  "EPL",
  "BSD",
  "CC",
  "OFL",
  "EUPL",
]);
// The docs and tests write example tickets as ABC-<number>.
const EXAMPLE_TICKET_PREFIX = "ABC";

// Addresses that name no employer: this repo's owner, whose own address is in
// git/.gitconfig, coding agents in commit trailers, GitHub's no-reply forms, and
// the reserved example names. The owner's is written out here rather than read
// from that file, where a work fork may hold a work address.
const PUBLIC_EMAILS = new Set([
  "tommyxchow@gmail.com",
  "noreply@anthropic.com",
  "cursoragent@cursor.com",
  "noreply@github.com",
]);
const PUBLIC_EMAIL_DOMAINS = [
  "users.noreply.github.com",
  "example.com",
  "example.org",
  "example.net",
  "example",
  "test",
  "invalid",
];
// A placeholder value in a test or doc, not a secret.
const PLACEHOLDER = /fake|example|placeholder|dummy|not-a-real|redacted|x{6,}/i;

// The shape of a secret's name. The sidebar has the same line in its secrets.mjs. It's copied and not imported because this file also
// runs alone, saved out of a clone as docs/upstream.md says, and the tests fail when the two differ.
export const SECRET_NAME = String.raw`(?<![\w-])[\w-]*(?:(?:api|access|secret|private|account)key|[_-]key|secret|token|password|passwd|passphrase|pwd|[_-]pass|credential)s?(?:[_-][\w-]*)?`;

const SECRETS = [
  ["GitHub token", /(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})/g],
  ["GitLab token", /\bglpat-[A-Za-z0-9_-]{20,}/g],
  ["API key", /\bsk-(?:ant-|proj-|live_|test_)?[A-Za-z0-9_-]{24,}/g],
  ["Slack token", /\bxox[abposr]-[A-Za-z0-9-]{10,}/g],
  ["AWS key", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ["Google key", /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ["JWT", /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g],
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/g],
  ["Stripe key", /\b[sr]k_(?:live|test)_[A-Za-z0-9]{20,}/g],
  ["npm token", /\bnpm_[A-Za-z0-9]{36}\b/g],
  ["Hugging Face token", /\bhf_[A-Za-z0-9]{30,}/g],
  ["Google OAuth secret", /\b(?:GOCSPX-[A-Za-z0-9_-]{20,}|ya29\.[A-Za-z0-9_-]{20,})/g],
  ["Linear key", /\blin_(?:api|oauth)_[A-Za-z0-9]{30,}/g],
  // Its value has a digit, so words after "bearer" aren't one.
  ["bearer token", /\bBearer\s+(?=[A-Za-z_\-.~+/]*\d)[A-Za-z0-9_\-.~+/]{20,}/gi],
  // As in postgres://app:<it>@host. One that starts like a variable or a blank to fill in isn't it.
  ["password in an address", /\b([a-z][a-z0-9+.-]*):\/\/[^\s/:@]*:([^\s/@$<{%"'`][^\s/@]{7,})@/gi],
  // Any name with one of these words in it, like OPENAI_API_KEY or clientSecret, and its value.
  ["assigned secret", new RegExp(String.raw`(${SECRET_NAME})["']?\s*[:=]\s*["']?([A-Za-z0-9_\-\/+=]{20,})`, "gi")],
];
// Which of a hit's kinds are a secret, for docs-backup, which has no use for the rest.
export const SECRET_KINDS = new Set(SECRETS.map(([kind]) => kind));

// A file named like the denylist, or work's own picks of tools. Committing one here would publish it.
const DENYLIST_FILE = /(?:^|\/)(?:(?:leak-)?denylist(?:\.txt)?|work-tools\.txt)$/i;

// Only these synthetic matches in their own fixtures. Even the rest of the
// same line still counts, including every denylisted word and credential.
const planted = ["github." + "quillfeather-corp.com", "git." + "qfcorp.net", "QFP" + "-4821"];
const FIXTURES = new Map([
  [
    "bin/leak-check.test.mjs",
    new Set([
      ...planted,
      "wiki.qfcorp.net",
      "m.okafor" + "@quillfeather.co",
      "#" + "qf-platform-help",
      "quillfeather." + "atlassian.net",
      "build-cache.qf." + "internal",
      "qfplatform." + "ghe.com",
      "10.20.30.40",
      "jenkins",
      "dev.azure.com/quillfeather",
      "sam" + "@quillfeather.co",
    ]),
  ],
  [
    "git/hooks/pre-push.test.sh",
    new Set([...planted, "sam" + "@quillfeather-corp.com", "github-personal", "github.com-personal"]),
  ],
]);

// Only verified public projects. A different repo under the same owner
// can be private, and looking it up would send its name.
const PUBLIC_PROJECTS = new Set([
  "tommyxchow/dotfiles",
  "tommyxchow/frosty",
  "tommyxchow/next-template",
  "nodejs/node",
]);
const PROJECT =
  /(?<![\w.-])(?:(?:www\.)?github\.com|api\.github\.com\/repos|raw\.githubusercontent\.com)(?::\d+)?[:/]+([\w-]+\/[\w.-]*[\w-])/gi;

// Plain words with a short number in them, like a storage key's "panel-state-v2".
const PLAIN_NAME = /^[a-z]+(?:[-_](?:[a-z]+|v?\d{1,3}))+$/;
// Names whose value is a secret even when it is plain words, like a passphrase.
const SURELY_SECRET =
  /(?:api|access|secret|private|account)[_-]?key|secret|token|passw|passphrase|pwd|[_-]pass|credential/i;

const HOST = String.raw`(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]`;
const URL_RE = new RegExp(String.raw`\b[a-z][a-z0-9+.-]*://(?:[^\s/@]+@)?(${HOST})(?::\d+)?(/[\w.~%-]*[\w~%-])?`, "gi");
// Any URL's host, dotted or not, to catch the single-word and IP hosts above.
const URL_ANY_HOST_RE = /\b([a-z][a-z0-9+.-]*):\/\/(?:[^\s/@]+@)?([a-z0-9-]+(?:\.[a-z0-9-]+)*)/gi;
const SSH_RE = new RegExp(String.raw`\b[a-z0-9_.-]+@(${HOST}):`, "gi");
const BARE_HOST_RE = new RegExp(String.raw`(?<![\w.@/-])(${HOST})(?![\w-]|\.[\w-])`, "gi");
const GIT_LABEL = /^(?:git|github|gitlab|bitbucket|gitea|ghe|gerrit|stash|gogs)$/;
// A ticket can lead a branch name, like ABC-123-fix-login, so text may follow
// it; only another digit or a dash and a digit, as in CVE-2024-1234, can't.
const TICKET_RE = /(?<![\w-])([A-Z][A-Z0-9]{1,9})-(\d{1,6})(?!\d|-\d)/g;
// Short counters like choice-2 dominate the lowercase matches. For small
// numbers look for a ticket reference or an abbreviated key like qfp.
const LOWER_TICKET = /(?<![\w-])([a-z][a-z0-9]{1,9})-(\d{1,6})(?![a-zA-Z0-9]|-\d)/g;
const EMAIL_RE = new RegExp(String.raw`(?<![\w.+-])([a-z0-9._%+-]+)@(${HOST})`, "gi");
const CHANNEL_RE = /(?<![\w/#&.\]-])(?<!\]\()#([a-z][a-z0-9]*(?:[-_][a-z0-9]+)+)(?![\w-])/g;

function hostMatches(host, list) {
  host = host.toLowerCase();
  return list.some((entry) => host === entry || host.endsWith(`.${entry}`));
}

function isGitHost(host) {
  return host
    .toLowerCase()
    .split(".")
    .slice(0, -1)
    .some((label) => GIT_LABEL.test(label));
}

function isPrivateHost(host) {
  return hostMatches(host, PRIVATE_TLDS);
}

function isTenantHost(host) {
  host = host.toLowerCase();
  return TENANT_SERVICES.some((service) => host.endsWith(`.${service}`));
}

// Bare text is full of dotted names that aren't hosts, like github.event or
// git.exe, so a host outside a URL counts only when it ends in a common
// top-level domain or a private one.
const BARE_TLDS = new Set([
  "com",
  "net",
  "org",
  "io",
  "dev",
  "co",
  "ai",
  "app",
  "cloud",
  "tech",
  "biz",
  "info",
  "us",
  "uk",
  "de",
  "ca",
  "au",
  "in",
  "eu",
  "jp",
  "xyz",
  ...PRIVATE_TLDS,
]);

// The kind of hit a host is, or null when it is fine to publish.
function hostKind(host, inUrl) {
  if (hostMatches(host, PUBLIC_HOSTS)) return null;
  // A service's own name, with no customer label in front, names no one.
  if (TENANT_SERVICES.includes(host.toLowerCase())) return null;
  if (!inUrl && !BARE_TLDS.has(host.toLowerCase().split(".").pop())) return null;
  if (isGitHost(host)) return "git host";
  if (isTenantHost(host)) return "tenant host";
  if (isPrivateHost(host)) return "private host";
  return inUrl ? "unlisted URL host" : null;
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function readDenylist(
  file = process.env.LEAK_CHECK_DENYLIST || path.join(os.homedir(), ".config", "leak-check", "denylist.txt"),
) {
  if (!file || !fs.existsSync(file)) return { file: null, names: [] };
  const names = fs
    .readFileSync(file, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
  return { file, names };
}

function denylistMatchers(names) {
  return names.map((name) => ({
    name,
    re: new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(name)}(?![\\p{L}\\p{N}])`, "giu"),
  }));
}

// An advisory stops a work copy but only needs a look on a push or cloud start.
export function scanLine(line, matchers = []) {
  const hits = [];
  const seen = new Set();
  const add = (kind, match, advisory = false) => {
    const key = `${kind}\0${match.toLowerCase()}\0${advisory}`;
    if (seen.has(key)) return;
    seen.add(key);
    hits.push(advisory ? { kind, match, advisory } : { kind, match });
  };
  const hostsSeen = new Set();

  for (const m of line.matchAll(URL_RE)) {
    hostsSeen.add(m[1].toLowerCase());
    if (PATH_TENANT_SERVICES.includes(m[1].toLowerCase())) {
      if (m[2] && !PATH_TENANT_PUBLIC.has(m[2].slice(1).toLowerCase())) add("tenant path", `${m[1]}${m[2]}`);
      continue;
    }
    const kind = hostKind(m[1], true);
    if (kind) add(kind, m[1]);
  }
  for (const m of line.matchAll(URL_ANY_HOST_RE)) {
    const [, scheme, host] = m;
    if (!NETWORK_SCHEMES.has(scheme.toLowerCase()) || LOOPBACK.test(host)) continue;
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) add("IP host", host);
    else if (!host.includes(".") && host.length >= 3 && !PLACEHOLDER_HOSTS.has(host.toLowerCase()))
      add("single-word host", host);
  }
  for (const m of line.matchAll(SSH_RE)) {
    hostsSeen.add(m[1].toLowerCase());
    if (!hostMatches(m[1], PUBLIC_HOSTS)) add("git host", m[1]);
  }
  for (const m of line.matchAll(EMAIL_RE)) {
    const [whole, local, domain] = m;
    hostsSeen.add(domain.toLowerCase());
    // git@host: is an SSH remote, which the SSH pattern above judges.
    if (local.toLowerCase() === "git" && line[m.index + whole.length] === ":") continue;
    if (PUBLIC_EMAILS.has(whole.toLowerCase()) || hostMatches(domain, PUBLIC_EMAIL_DOMAINS)) continue;
    // icon@2x.png is a picture's size, not an address.
    if (/^\dx\.(?:png|jpe?g|gif|webp|avif|svg)$/i.test(domain)) continue;
    add("email", whole);
  }
  for (const m of line.matchAll(BARE_HOST_RE)) {
    if (hostsSeen.has(m[1].toLowerCase())) continue;
    const kind = hostKind(m[1], false);
    if (kind) add(kind, m[1]);
  }
  for (const m of line.matchAll(TICKET_RE)) {
    if (NOT_TICKETS.has(m[1]) || m[1] === EXAMPLE_TICKET_PREFIX) continue;
    add("ticket id", m[0]);
  }
  for (const m of line.matchAll(LOWER_TICKET)) {
    const key = m[1].toUpperCase();
    if (NOT_TICKETS.has(key) || key === EXAMPLE_TICKET_PREFIX) continue;
    const shortKey = /^[a-z]{3}$/.test(m[1]) && m[2].length === 2;
    const explicit = /\b(?:ticket|issue|jira|fixes|fixed|refs|closes|closed|resolves|resolved|follow)[\s:#(`]+$/i.test(
      line.slice(0, m.index),
    );
    if (explicit || m[2].length >= 3 || shortKey) add("lowercase ticket", m[0], !explicit);
  }
  for (const m of line.matchAll(PROJECT)) {
    const project = m[1].toLowerCase().replace(/\.git$/, "");
    if (!project.endsWith("/..") && !PUBLIC_PROJECTS.has(project))
      add("GitHub project", m[1], !project.startsWith("tommyxchow/"));
  }
  // Include the closing quote even in escaped JSON. An unquoted identifier
  // usually names a variable. The existing token checks below still run.
  for (const m of line.matchAll(
    /\b[\w-]*(?:password|passwd|passphrase|pwd)(?:\\?["'`”’])?\s*[:=]\s*(?:\\?(?:"([^"\n]*?)\\?"|'([^'\n]*?)\\?'|`([^`\n]*?)\\?`|“([^”\n]*?)\\?”|‘([^’\n]*?)\\?’)|([\w-]+(?:[ \t]+[\w-]+)*)(?![\w-]|\s*\())/gi,
  )) {
    const value = m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5] ?? m[6];
    if (value.length < 12 || PLACEHOLDER.test(value)) continue;
    if (m[6] && /^[a-z_]+$/i.test(value)) continue;
    if (/\b(?:password|passphrase)\b/i.test(value) || /^(?:[${<\\/]|(?:~|\.{1,2}|[a-z]:)[\\/])/i.test(value)) continue;
    add("assigned secret", m[0]);
  }
  for (const m of line.matchAll(CHANNEL_RE)) add("chat channel", m[0]);
  for (const [kind, re] of SECRETS) {
    for (const m of line.matchAll(re)) {
      const value = m[2] ?? m[0];
      if (PLACEHOLDER.test(value)) continue;
      // The password rule above already captured the whole quoted value.
      if (kind === "assigned secret" && hits.some((hit) => hit.kind === kind && hit.match.startsWith(m[0]))) continue;
      // A generic key set to just a word is often configuration.
      if ((kind === "assigned secret" || kind === "password in an address") && !/\d/.test(value)) continue;
      // Any other _KEY often names a storage slot rather than a secret.
      if (kind === "assigned secret" && !SURELY_SECRET.test(m[1]) && PLAIN_NAME.test(value)) continue;
      add(kind, m[0]);
    }
  }
  for (const { re } of matchers) {
    for (const m of line.matchAll(re)) add("denylisted name", m[0]);
  }
  return hits;
}

// Scans text and returns hits as { source, line, kind, match, text }.
export function scanText(text, source, matchers = []) {
  const hits = [];
  text.split(/\r?\n/).forEach((lineText, index) => {
    for (const hit of scanLine(lineText, matchers)) {
      hits.push({ source, line: index + 1, ...hit, text: lineText });
    }
  });
  return hits;
}

function git(args, cwd, input) {
  return execFileSync("git", args, { cwd, input, encoding: "utf8", stdio: "pipe", maxBuffer: 256 * 1024 * 1024 });
}

// A fetch URL can belong to a different repo, and tracking refs survive URL changes.
// Ask the push URL itself. A sibling checkout may already have pushed a
// newer tip. Get the objects only, without changing any of this clone's refs.
function destinationTips(url = git(["remote", "get-url", "--push", "origin"]).trim()) {
  const refs = git(["ls-remote", "--heads", "--tags", "--", url])
    .split("\n")
    .filter(Boolean)
    .map((row) => row.split("\t"));
  if (!refs.length) return [];
  const inspect = () =>
    git(["cat-file", "--batch-check=%(objectname) %(objecttype)"], undefined, refs.map(([id]) => id).join("\n") + "\n")
      .trimEnd()
      .split("\n");
  let known = inspect();
  const branches = refs.filter(([, ref], i) => ref.startsWith("refs/heads/") && known[i].endsWith(" missing"));
  if (branches.length) {
    try {
      git(
        [
          "fetch",
          "--no-write-fetch-head",
          "--no-tags",
          "--no-prune",
          "--no-recurse-submodules",
          "--refmap=",
          "--stdin",
          "--",
          url,
        ],
        undefined,
        branches.map(([, ref]) => ref).join("\n") + "\n",
      );
    } catch {
      // Missing objects only widen the scan. Keep every tip we already verified.
      console.error("leak-check: couldn't fetch missing branches, checking against the known tips");
    }
    known = inspect();
  }
  return known.filter((row) => row.endsWith(" commit")).map((row) => row.split(" ")[0]);
}

// Hits on who wrote or committed: a name like any other text, and any address not
// known to be public, whatever its shape, since Git makes one up when none is set.
function scanPerson(name, email, source, matchers) {
  const text = `${name} <${email}>`;
  const hits = scanLine(text, matchers).filter((hit) => hit.kind !== "email");
  const known = email.toLowerCase();
  if (!PUBLIC_EMAILS.has(known) && !hostMatches(known.split("@").pop(), PUBLIC_EMAIL_DOMAINS)) {
    hits.push({ kind: "email", match: email });
  }
  return hits.map((hit) => ({ source, line: 0, ...hit, text }));
}

// The lines a diff adds. How many lines a hunk has is in its header, and only that tells an added "++ x" from the "+++ x" that
// names the next file. A merge's diff has a mark for each parent, and an added line has a + in one of them and a - in none.
function* addedLines(diff) {
  let file = "",
    line = 0,
    left = 0,
    parents = 1;
  for (const text of diff.split("\n")) {
    if (left > 0) {
      const marks = text.slice(0, parents);
      if (marks.includes("-") || marks[0] === "\\") continue; // "\ No newline at end of file" is no line of it.
      if (marks.includes("+")) yield { file, line, text: text.slice(parents) };
      line += 1;
      left -= 1;
      continue;
    }
    if (text.startsWith("+++ ")) file = text.replace(/^\+\+\+ (?:b\/)?/, "").replace(/\t$/, ""); // It ends in a tab where the name has a space.
    const hunk = /^(@@+) .*?\+(\d+)(?:,(\d+))? @/.exec(text);
    if (hunk) {
      parents = hunk[1].length - 1;
      line = Number(hunk[2]);
      left = Number(hunk[3] ?? 1);
    }
  }
}

// Their bytes read as text look like a ticket's number now and then, which would stop a push, so of these only a secret counts.
const NO_TEXT = /\.(?:ttf|otf|ttc|woff2?|png|jpe?g|gif|webp|avif|ico|icns|mp4|webm|mov|pdf|zip|gz)"?$/i;
const MEDIA =
  /\.(?:png|apng|jpe?g|gif|webp|avif|heic|heif|svgz?|ico|icns|bmp|tiff?|mp4|webm|mov|m4v|mkv|avi|mpeg|mpg|wmv|ogv)$/i;
// Scans who made each listed commit, its message, the path of each file it adds
// or changes, and the lines its diff adds.
export function scanCommits(revArgs, matchers = [], cwd = process.cwd(), exclude = []) {
  // A busy destination can have more tips than fit on a Windows command line.
  const shas = git(["rev-list", ...revArgs, "--stdin"], cwd, exclude.map((id) => `^${id}\n`).join(""))
    .split("\n")
    .filter(Boolean);
  const hits = [];
  const media = new Map();
  for (const sha of shas) {
    const short = sha.slice(0, 7);
    const [author, authorEmail, committer, committerEmail] = git(
      ["log", "-1", "--format=%an%x00%ae%x00%cn%x00%ce", sha],
      cwd,
    )
      .trimEnd()
      .split("\0");
    hits.push(...scanPerson(author, authorEmail, `${short} author`, matchers));
    hits.push(...scanPerson(committer, committerEmail, `${short} committer`, matchers));
    const message = git(["log", "-1", "--format=%B", sha], cwd);
    hits.push(...scanText(message, `${short} message`, matchers));

    // Listed apart from the diff below, which has no line naming an empty or a binary file.
    const paths = git(["show", "--format=", "--name-only", "-z", "--no-renames", "--diff-filter=d", sha], cwd)
      .split("\0")
      .filter(Boolean);
    for (const file of paths) {
      // Include earlier versions even if the file is gone at the tip.
      if (MEDIA.test(file) && !media.has(file)) media.set(file, short);
      if (DENYLIST_FILE.test(file)) {
        hits.push({
          source: `${short} ${file}`,
          line: 0,
          kind: "denylist file",
          match: file,
          text: "a file that only belongs at work",
        });
      }
      for (const hit of scanLine(file, matchers)) hits.push({ source: `${short} path`, line: 0, ...hit, text: file });
    }

    // As text whatever Git takes it for: one zero byte makes a file binary to it, and UTF-16 has one beside each letter.
    const diff = git(
      [
        "show",
        "--format=",
        "--unified=0",
        "--text",
        "--no-color",
        "--no-ext-diff",
        "--no-textconv",
        "--no-renames",
        sha,
      ],
      cwd,
    );
    for (const { file, line, text } of addedLines(diff)) {
      // Without its zero bytes for UTF-16, and with a space for each for a program, where one ends a key.
      const ways = text.includes("\0") ? [text.replaceAll("\0", ""), text.replaceAll("\0", " ")] : [text],
        found = new Map();
      for (const way of ways)
        for (const hit of scanLine(way, matchers)) {
          if (hit.kind !== "denylisted name" && FIXTURES.get(file)?.has(hit.match)) continue;
          const key = `${hit.kind}\0${hit.match}`;
          if (!found.has(key) || found.get(key).advisory) found.set(key, { ...hit, text: way });
        }
      for (const hit of found.values())
        if (SECRET_KINDS.has(hit.kind) || !NO_TEXT.test(file)) hits.push({ source: `${short} ${file}`, line, ...hit });
    }
  }
  return { hits, commits: shas.length, media };
}

// A path can itself be the leak. Keep the commit id if the file has to be hidden.
function safeSource(source, matchers) {
  if (/[\x00-\x1f]/.test(source) || scanLine(source, matchers).length)
    return `${/^[a-f0-9]{7} /.exec(source)?.[0] ?? ""}[private path]`;
  return source;
}

export function formatHits(hits, matchers = []) {
  return hits
    .map(({ source, line, kind }) => `  ${safeSource(source, matchers)}${line ? `:${line}` : ""}  ${kind}`)
    .join("\n");
}

function logLine(line, matchers) {
  const plain = line.replace(/\x1b\[[0-9;]*m/g, "");
  const [hit] = scanLine(plain, matchers);
  if (!hit) return line;
  const suite = /^(?:::error::)?[\w./-]+\.test\.(?:sh|mjs) failed: /.exec(plain)?.[0];
  const prefix = suite && !scanLine(suite, matchers).length ? suite : plain.startsWith("::error::") ? "::error::" : "";
  return `${prefix}[private line: ${hit.kind}]`;
}

export function redactLog(text) {
  const matchers = denylistMatchers(readDenylist().names);
  return text
    .split(/\r?\n/)
    .map((line) => logLine(line, matchers))
    .join("\n");
}

// The platform's own clipboard command, or LEAK_CHECK_CLIPBOARD (a JSON array
// of a command and its arguments), which the tests set.
function clipboardCommand() {
  if (process.env.LEAK_CHECK_CLIPBOARD) return JSON.parse(process.env.LEAK_CHECK_CLIPBOARD);
  if (process.platform === "darwin") return ["pbcopy"];
  if (process.platform === "win32")
    return ["powershell", "-NoProfile", "-Command", "[Console]::In.ReadToEnd() | Set-Clipboard"];
  return process.env.WAYLAND_DISPLAY ? ["wl-copy"] : ["xclip", "-selection", "clipboard"];
}

function copyNote(file, matchers, denylistNote) {
  if (!matchers.length) {
    process.stderr.write("leak-check: add work names to the denylist before copying a note. Nothing was copied.\n");
    return 1;
  }
  const text = fs.readFileSync(file, "utf8");
  if (!/^\uFEFF?UPSTREAM NOTE\b/.test(text)) {
    process.stderr.write("leak-check: the file must start with UPSTREAM NOTE. Nothing was copied.\n");
    return 1;
  }
  const hits = scanText(text, file, matchers);
  if (hits.length) {
    process.stdout.write(
      `leak-check: ${hits.length} hit${hits.length === 1 ? "" : "s"}, so nothing was copied\n${formatHits(hits, matchers)}\n`,
    );
    return 1;
  }
  const [command, ...args] = clipboardCommand();
  const copied = spawnSync(command, args, { input: text });
  if (copied.status !== 0) {
    process.stderr.write("leak-check: the clipboard command failed. Check it and retry.\n");
    return 2;
  }
  process.stdout.write(`leak-check: clean (${denylistNote}), copied to the clipboard\n`);
  return 0;
}

// A launch can refer to the project it already targets. Resolve it locally,
// and never exempt the same owner/repo on a different server.
function cloudProject(checkout) {
  if (!checkout) return;
  try {
    const origin = git(["remote", "get-url", "origin"], checkout).trim();
    return /^(?:(?:https?|ssh):\/\/(?:[^/@]+@)?github\.com(?::\d+)?\/|(?:[\w.-]+@)?github\.com:)([\w-]+\/[\w.-]+)\/?$/i
      .exec(origin)?.[1]
      .toLowerCase()
      .replace(/\.git$/, "");
  } catch {
    // With no origin the usual checks all apply.
  }
}

async function main(argv) {
  const denylist = readDenylist();
  const matchers = denylistMatchers(denylist.names);
  const denylistNote = denylist.file ? `denylist: ${denylist.names.length} names` : "denylist: none";

  let hits;
  let scanned;
  try {
    if (argv[0] === "redact") {
      for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity }))
        console.log(logLine(line, matchers));
      return 0;
    }
    if (argv[0] === "copy") {
      if (argv.length !== 2) {
        process.stderr.write("usage: leak-check copy <note file>\n");
        return 2;
      }
      return copyNote(argv[1], matchers, denylistNote);
    }
    if (argv[0] === "commits" || argv[0] === "outgoing") {
      if (argv.length < 2) {
        process.stderr.write("usage: leak-check commits <rev-list arguments>\n");
        return 2;
      }
      let exclude = [];
      if (argv[0] === "outgoing") {
        try {
          exclude = destinationTips(argv[2]);
        } catch {
          console.error(
            "leak-check: couldn't ask the push destination which commits it has, check the network or sign-in",
          );
          return 2;
        }
      }
      const result = scanCommits(argv[0] === "outgoing" ? [argv[1]] : argv.slice(1), matchers, process.cwd(), exclude);
      for (const [file, short] of result.media) console.log(`leak-check: media ${short} ${safeSource(file, matchers)}`);
      hits = result.hits;
      scanned = `${result.commits} commits`;
    } else if (argv[0] === "cloud") {
      const own = cloudProject(argv[1]);
      hits = scanText(fs.readFileSync(0, "utf8"), "stdin", matchers).filter(
        (hit) => hit.kind !== "GitHub project" || hit.match.toLowerCase().replace(/\.git$/, "") !== own,
      );
      scanned = "stdin";
    } else {
      const files = argv.length ? argv : ["-"];
      hits = files.flatMap((file) =>
        scanText(fs.readFileSync(file === "-" ? 0 : file, "utf8"), file === "-" ? "stdin" : file, matchers),
      );
      scanned =
        files.length === 1 ? (files[0] === "-" ? "stdin" : safeSource(files[0], matchers)) : `${files.length} files`;
    }
  } catch (error) {
    process.stderr.write(`leak-check: couldn't check the input (${error.code ?? "read error"})\n`);
    return 2;
  }

  for (const { advisory, source, line, kind } of hits)
    if (advisory) console.log(`leak-check: check ${safeSource(source, matchers)}${line ? `:${line}` : ""}  ${kind}`);
  hits = hits.filter((hit) => !hit.advisory);
  if (!hits.length) {
    process.stdout.write(`leak-check: clean (${scanned}, ${denylistNote})\n`);
    return 0;
  }
  process.stdout.write(
    `leak-check: ${hits.length} hit${hits.length === 1 ? "" : "s"} in ${scanned} (${denylistNote})\n${formatHits(hits, matchers)}\n`,
  );
  if (hits.some(({ kind }) => kind === "GitHub project"))
    console.log("leak-check: only a verified public project belongs in PUBLIC_PROJECTS in bin/leak-check.mjs.");
  if (hits.some(({ kind }) => kind === "unlisted URL host"))
    console.log("leak-check: only a verified public host belongs in PUBLIC_HOSTS in bin/leak-check.mjs.");
  return 1;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = await main(process.argv.slice(2)).catch(() => {
    console.error("leak-check: couldn't read the denylist");
    return 2;
  });
}
