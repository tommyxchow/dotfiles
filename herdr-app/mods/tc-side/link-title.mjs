// Prints what one link is to, as JSON: { title } of a web page, or { kind, title, stands, at } of what's on a GitHub you're signed in to, or
// {} where nothing could be told. shared/link-looks.js runs it as you rest on a link: `node link-title.mjs <address>`.
//
// It asks a stranger's computer from yours, on a rest and not a press, so it's careful in this order:
//   which      shared/link-asks.js says no to an address that could do something or that has something private in it
//   where      only https, on its usual port. The name is looked up once, by the connection itself, and that ends when any of its numbers is
//              one of this computer, this network or a company's. So a name can't answer one way when it's checked and another after
//   sent on    only within the same site, a few times, and each place is judged as the first was
//   what       no cookie, sign-in, name of yours or page you came from, and no proxy, which would hear the address
//   how much   the start of the page, for a few seconds, read as plain text. Nothing in it is run, loaded or followed
// Whatever goes wrong is no answer, and it's quiet.
import { execFile } from "node:child_process";
import dns from "node:dns";
import { mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import https from "node:https";
import { BlockList, isIPv4, isIPv6 } from "node:net";
import { homedir, networkInterfaces } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { githubOf, mayAsk } from "./shared/link-asks.js";
import { hosts } from "./reviews.mjs";
import { replaceFile } from "./replace-file.mjs";

const LIMIT_MS = 5000,
  MOST = 1024 * 1024, // YouTube's title is 830 KB in.
  HOPS = 4,
  TITLE = 200;

// ---- where

// Every IPv4 number that isn't somebody's on the internet (IANA's special-purpose list).
const PRIVATE = new BlockList();
for (const [from, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
])
  PRIVATE.addSubnet(from, bits, "ipv4");
// Of IPv6 only 2000::/3 is, and in that not the parts that stand for an IPv4 number, a tunnel or an example.
const PUBLIC = new BlockList();
PUBLIC.addSubnet("2000::", 3, "ipv6");
for (const [from, bits] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
])
  PRIVATE.addSubnet(from, bits, "ipv6");
// The networks this computer is on, since at home each device has a public IPv6 number too. Only those that would pass for public: `::1`
// taken as a network would hold all of IPv4.
export function ownNetworks(cards = networkInterfaces()) {
  const own = new BlockList(),
    none = new BlockList();
  for (const { address, family, cidr } of Object.values(cards).flat()) {
    if (!isPublic(address, none)) continue;
    const bits = Number(cidr?.split("/")[1] ?? (family === "IPv6" ? 64 : 32));
    own.addSubnet(address, family === "IPv6" ? Math.min(bits, 64) : bits, family.toLowerCase());
  }
  return own;
}
export function isPublic(address, own = ownNetworks()) {
  if (isIPv4(address)) return !PRIVATE.check(address, "ipv4") && !own.check(address, "ipv4");
  return (
    isIPv6(address) &&
    !address.includes("%") &&
    PUBLIC.check(address, "ipv6") &&
    !PRIVATE.check(address, "ipv6") &&
    !own.check(address, "ipv6")
  );
}
// The connection's own look for the name's numbers, so what's checked here is what it connects to.
export const publicOnly =
  (lookup = dns.lookup, own = ownNetworks()) =>
  (host, options, done) =>
    lookup(host, { family: options.family, hints: options.hints, all: true }, (error, found) => {
      if (error) return done(error);
      if (!found.length || !found.every(({ address }) => isPublic(address, own)))
        return done(new Error("not a public address"));
      return options.all ? done(null, found) : done(null, found[0].address, found[0].family);
    });

// The address as it would be asked for, or null when it may not be. Node can write it another way than it came, so that's judged as well.
export function askable(link) {
  if (!mayAsk(link)) return null;
  const url = new URL(link);
  url.hash = "";
  return mayAsk(url.href) && !url.port && !url.username && !url.password ? url : null;
}
const bareHost = ({ hostname }) => hostname.replace(/^www\.(?=.+\.)/, "");
const sameSite = (a, b) => {
  const [one, other] = [bareHost(a), bareHost(b)];
  return one === other || one.endsWith(`.${other}`) || other.endsWith(`.${one}`);
};

// ---- the title

const NAMED = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
  middot: "·",
  bull: "•",
  copy: "©",
  reg: "®",
  trade: "™",
};
const letterOf = (code) => (code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? code : 0xfffd);
// As one line of plain words: without what's not seen, what turns the rest of a line around, and marks piled on a letter.
export const cleaned = (words) =>
  [
    ...String(words ?? "")
      .slice(0, 20 * TITLE)
      .normalize("NFC")
      .replace(/[\p{Zs}\p{Zl}\p{Zp}\t\n\v\f\r]+/gu, " ")
      .replace(/[\p{Cc}\p{Cs}\p{Co}\p{Cn}\ufffd]|(?!\u200d)\p{Cf}/gu, "")
      .replace(/(\p{M}{2})\p{M}+/gu, "$1")
      .replace(/ +/g, " ")
      .trim(),
  ]
    .slice(0, TITLE)
    .join("")
    .trim();
const unescaped = (words) =>
  words.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,6}));/gi, (all, ten, hex, name) =>
    name
      ? (NAMED[name.toLowerCase()] ?? all)
      : String.fromCodePoint(letterOf(Number.parseInt(ten ?? hex, ten ? 10 : 16))),
  );

// The words in a page's title, or null. It goes through the page once and steps over what only looks like one: a note, a script, a drawing.
export function titleIn(page) {
  const OVER =
    /<(?:(!--)|(script|style|svg|template|noscript|textarea|iframe)(?=[\s>/])|(title)(?=[\s>/])|(body)(?=[\s>/]))/gi;
  const after = (words, from) => {
    const end = new RegExp(words, "gi");
    end.lastIndex = from;
    const found = end.exec(page);
    return found ? { at: found.index, end: end.lastIndex } : null;
  };
  for (let found = OVER.exec(page); found; found = OVER.exec(page)) {
    const [, note, skipped, title] = found;
    if (title) {
      const from = page.indexOf(">", OVER.lastIndex) + 1,
        to = from && after("</title", from);
      return to ? cleaned(unescaped(page.slice(from, to.at))) || null : null;
    }
    if (!note && !skipped) return null;
    const end = after(note ? "-->" : `</${skipped}`, OVER.lastIndex);
    if (!end) return null;
    OVER.lastIndex = end.end;
  }
  return null;
}
// What a site says in place of the page, which is no title of it.
const NOT_IT =
  /^(?:(?:please )?(?:log|sign)[ -]?(?:in|on|up)\b|just a moment|attention required|access (?:to this page )?(?:has been )?denied|are you (?:a )?(?:human|robot)|verify(?:ing)? |security check|checking your browser|one moment|(?:error )?[45]\d\d\b|(?:page )?not found|forbidden|redirecting|loading|untitled|error$|javascript is|robot check|captcha)/i;

// Nor is the site's own name on a page further in, which says less than the address.
const lettersOf = (words) => words.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const saysMore = (title, { hostname, pathname }) =>
  !NOT_IT.test(title) && (pathname === "/" || !hostname.split(".").some((label) => label === lettersOf(title)));

// The page's words, up to the end of its title. A page can end a hundred things that only look like one, so after a few of those it's
// gone through again only once more of it has come. Its time is kept here too, since a timer waits for all that's come already.
const LOOKS = 8,
  MORE = 64 * 1024;
function read(answer, charset, until) {
  return new Promise((done, fail) => {
    const parts = [];
    let size = 0,
      tail = "",
      looks = 0,
      looked = 0,
      over = false;
    const text = () => {
      const bytes = Buffer.concat(parts),
        named =
          charset ??
          /<meta[^>]{0,200}?charset\s{0,9}=\s{0,9}["']?([\w-]{2,20})/i.exec(bytes.toString("latin1", 0, 2048))?.[1];
      try {
        return new TextDecoder(named).decode(bytes);
      } catch {
        return new TextDecoder().decode(bytes);
      }
    };
    answer.on("data", (part) => {
      if (over) return;
      if (Date.now() > until) {
        over = true;
        fail(new Error("out of time"));
        return;
      }
      const some = part.subarray(0, MOST - size);
      parts.push(some);
      size += some.length;
      tail = tail.slice(-8) + some.toString("latin1");
      const full = size >= MOST;
      let title = null;
      if (full || (/<\/title/i.test(tail) && (looks < LOOKS || size - looked >= MORE))) {
        looks++;
        looked = size;
        title = titleIn(text());
      }
      over = full || Boolean(title);
      if (over) done(title);
    });
    answer.on("end", () => done(titleIn(text())));
    answer.on("error", fail);
    answer.on("aborted", () => fail(new Error("cut off")));
  });
}

// One question to one address: { to } when it sends on, or { title }.
function one(url, { request, lookup, signal, until }) {
  return new Promise((done, fail) => {
    const asked = request(
      {
        protocol: "https:",
        hostname: url.hostname,
        port: 443,
        path: url.pathname + url.search,
        method: "GET",
        // Its own connection, which goes by no proxy the environment names, and by its certificate whatever that says.
        agent: false,
        rejectUnauthorized: true,
        lookup,
        signal,
        headers: {
          "User-Agent": "link-title/1.0",
          Accept: "text/html",
          "Accept-Language": "en",
          "Accept-Encoding": "identity",
        },
      },
      (answer) => {
        const { statusCode: code, headers } = answer,
          ends = (what) => {
            done(what);
            asked.destroy();
          };
        answer.on("error", () => {}); // It ends early on purpose.
        if ([301, 302, 303, 307, 308].includes(code)) return ends({ to: headers.location ?? null });
        // It's busy or broken, which says nothing of the page.
        if ([408, 425, 429].includes(code) || code >= 500) {
          fail(new Error(`it said ${code}`));
          asked.destroy();
          return undefined;
        }
        const [, charset] = /;\s*charset="?([\w-]{2,20})/i.exec(headers["content-type"] ?? "") ?? [];
        if (
          code !== 200 ||
          !/^(?:text\/html|application\/xhtml\+xml)\b/i.test(headers["content-type"] ?? "") ||
          !/^(?:identity)?$/i.test(headers["content-encoding"] ?? "")
        )
          return ends({ title: null });
        return read(answer, charset, until).then(
          (title) => ends({ title }),
          (error) => {
            fail(error);
            asked.destroy();
          },
        );
      },
    );
    asked.on("error", fail);
    asked.end();
  });
}

// `answered` is false when nobody did, which is worth asking again before long.
export async function pageTitle(link, { request = https.request, lookup = publicOnly(), ms = LIMIT_MS } = {}) {
  let url = askable(link);
  const signal = AbortSignal.timeout(ms),
    until = Date.now() + ms;
  try {
    for (let hop = 0; url && hop <= HOPS; hop++) {
      const { to, title } = await one(url, { request, lookup, signal, until });
      if (to === undefined) return { title: title && saysMore(title, url) ? title : null, answered: true };
      const next = to && askable(new URL(to, url).href);
      url = next && sameSite(url, next) ? next : null;
    }
    return { title: null, answered: true };
  } catch {
    return { title: null, answered: false };
  }
}

// ---- remembered, on this computer only

const KEPT = join(process.env.XDG_STATE_HOME || join(homedir(), ".local/state"), "herdr-link-titles.json"),
  MOST_KEPT = 500,
  DAY = 24 * 60 * 60_000,
  LASTS = (title) => (title ? 30 * DAY : DAY);
const readKept = (file) => {
  try {
    const all = JSON.parse(readFileSync(file, "utf8"));
    return Array.isArray(all) ? all.filter((one) => typeof one?.link === "string" && typeof one.at === "number") : [];
  } catch {
    return [];
  }
};
export async function remembered(link, ask = pageTitle, { file = KEPT, now = Date.now() } = {}) {
  const url = askable(link)?.href;
  if (!url) return null;
  const had = readKept(file).find((one) => one.link === url);
  if (had && now - had.at < LASTS(had.title)) return cleaned(had.title) || null;
  const { title, answered } = await ask(url);
  if (!answered) return cleaned(had?.title) || null;
  const half = `${file}.${process.pid}`;
  try {
    const all = [{ link: url, title, at: now }, ...readKept(file).filter((one) => one.link !== url)].slice(
      0,
      MOST_KEPT,
    );
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(half, JSON.stringify(all), { mode: 0o600 });
    replaceFile(half, file);
  } catch {
    // Another one saving at the same moment, as can be on Windows. Then it's asked again another time.
    rmSync(half, { force: true });
  }
  return title;
}

// ---- GitHub, through gh and only to read

const ASKS = {
  pull: [(id) => `pulls/${id}`, "{title, state, draft, at: (.merged_at // .closed_at), merged: (.merged_at != null)}"],
  issue: [(id) => `issues/${id}`, "{title, state, at: .closed_at}"],
  commit: [(id) => `commits/${id}`, "{title: .commit.message, at: .commit.committer.date}"],
  run: [(id) => `actions/runs/${id}`, "{title: .display_title, state: (.conclusion // .status), at: .updated_at}"],
  release: [
    (id) => `releases/tags/${encodeURIComponent(id)}`,
    '{title: (if (.name // "") == "" then .tag_name else .name end), at: .published_at}',
  ],
  repo: [() => "", "{title: .full_name, about: .description}"],
};
const RUNS = {
  success: "passed",
  failure: "failed",
  timed_out: "failed",
  startup_failure: "failed",
  cancelled: "stopped",
};
// Where one stands, in a word or two, and when it came to that.
const standsIn = {
  pull: ({ state, draft, merged, at }) =>
    merged ? ["merged", at] : state === "closed" ? ["closed", at] : [draft ? "a draft" : "open", null],
  issue: ({ state, at }) => (state === "closed" ? ["closed", at] : ["open", null]),
  commit: ({ at }) => ["made", at],
  run: ({ state, at }) =>
    RUNS[state] ? [RUNS[state], at] : state === "in_progress" ? ["running", null] : [null, null],
  release: ({ at }) => ["out", at],
  repo: () => [null, null],
};
export function githubSays(kind, said) {
  const title = cleaned(String(said?.title ?? "").split("\n")[0]);
  if (!title) return null;
  const [stands, at] = standsIn[kind](said),
    when = at ? Date.parse(at) : NaN;
  return { kind, title, stands, at: Number.isNaN(when) ? null : when, about: cleaned(said.about) || null };
}
export const githubArgs = ({ host, repo, kind, id }) => {
  const [path, picks] = ASKS[kind];
  return ["api", "--method", "GET", "--hostname", host, `repos/${repo}/${path(id)}`.replace(/\/$/, ""), "--jq", picks];
};
// It has no short limit: gh can be renewing your sign-in, and one that's killed halfway signs you out (reviews.mjs).
const ASK_MS = 4 * 60_000;
const askGitHub = (what) =>
  new Promise((done) => {
    execFile(
      "gh",
      githubArgs(what),
      { timeout: ASK_MS, encoding: "utf8", maxBuffer: 1024 * 1024, windowsHide: true },
      (error, stdout) => {
        try {
          done(error ? null : githubSays(what.kind, JSON.parse(stdout)));
        } catch {
          done(null);
        }
      },
    );
  });

// The same from the title of its page on GitHub, "Links say more by me · Pull Request #12 · me/app · GitHub", where gh isn't signed in to ask.
const ON_PAGE = {
  pull: /^(.+) by \S+ · Pull Request #\d+ · /,
  issue: /^(.+) · Issue #\d+ · /,
  commit: /^(.+) · \S+@[0-9a-f]+ · /,
  run: /^(.+) · \S+@[0-9a-f]+ · /,
  release: /^Release (.+) · \S+ · /,
  repo: /^GitHub - [^:]+: (.+)$/,
};
export function pageSays({ kind, repo }, title) {
  const said = ON_PAGE[kind]?.exec(title)?.[1];
  if (!said) return { title };
  return kind === "repo" ? { kind, title: repo, about: said } : { kind, title: said };
}

export async function whatIs(link, { signedIn = hosts, github = askGitHub, page = remembered } = {}) {
  const what = githubOf(link);
  if (what?.kind === "file") return {};
  if (what && signedIn().includes(what.host)) return (await github(what)) ?? {};
  const title = await page(link);
  if (!title) return {};
  return what ? pageSays(what, title) : { title };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const said = await whatIs(process.argv[2] ?? "").catch(() => ({}));
  // A name still being looked up would keep it running.
  process.stdout.write(JSON.stringify(said), () => process.exit(0));
}
