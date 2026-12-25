// Why a changed file is never worth reading: a lockfile, generated code, a snapshot, built output, someone else's code kept in the
// repo, or a file that only moved. It goes by the path first, then .gitattributes, then the comment at the top of the file. Hiding code
// someone wrote is the worse mistake, so a name that could be either isn't listed. Left out on purpose, since repos keep real code there:
// build/, out/, compiled/, external/, snapshots/, a vendor/ or generated/ folder in the middle of an app, *_generated.*, and .d.ts files.

// Every *.lock file is one too. These are the ones with another ending, in lowercase.
const LOCKFILES = new Set(
  `package-lock.json npm-shrinkwrap.json pnpm-lock.yaml .pnp.cjs .pnp.loader.mjs go.sum go.work.sum package.resolved cartfile.resolved
  packages.lock.json .terraform.lock.hcl gems.locked pylock.toml conda-lock.yml brewfile.lock.json jsonnetfile.lock.json vendir.lock.yml
  apm.lock.yaml`.split(/\s+/),
);

// Not every ending: buf.gen.yaml is settings someone wrote.
const CODE = /\.(?:dart|[cm]?[jt]sx?|cs|vb|kt|java|swift|go|rs|py|rb|cc|cpp|h|mm?|css|json|graphql|mbti)$/;

// What a path says: [reason, whether the path alone settles it, the pattern, the only endings it's for]. One that doesn't settle it is a
// good guess, so a file that must be read, like a sign-in, still wins over it. No pattern can take long on a long path: each looks for
// one fixed piece, and an ending is its own pattern.
/** @type {[string, boolean, RegExp, RegExp?][]} */
const PATHS = [
  ["vendored", true, /(?:^|\/)(?:node_modules|bower_components|site-packages|Godeps\/_workspace)\//],
  ["vendored", true, /(?:^|\/)\.yarn\/(?:releases|plugins|sdks|cache|unplugged)\//],
  ["vendored", true, /^Pods\/|(?:^|\/)(?:ios|macos)\/Pods\/|(?:^|\/)Carthage\/(?:Build|Checkouts)\//],
  // As Go keeps it: vendor/github.com/...
  ["vendored", true, /(?:^|\/)vendor\/[\w-]+(?:\.[\w-]+)+\//],
  // A shop has a vendor/ folder of its own, for the people who sell, but not at the top or among its static files.
  ["vendored", true, /^vendor\/|(?:^|\/)(?:static|public|assets|js|css)\/vendor\//],
  // Flutter keeps packages it looks after itself in third_party/packages.
  ["vendored", true, /(?:^|\/)third_party\/(?!packages\/)|^third-party\//],
  ["vendored", false, /(?:^|\/)(?:gradlew(?:\.bat)?|mvnw(?:\.cmd)?)$/],

  ["snapshot", true, /(?:^|\/)__(?:image_)?snapshots__\/|\.(?:spec|test|e2e)\.[cm]?[jt]sx?-snapshots\//],
  ["snapshot", true, /\.(?:snap|snap\.(?:ios|android|native|web)|ambr|snapshot|golden)$/],
  ["snapshot", true, /(?:^|\/)goldens?\//, /\.png$/],
  // Drizzle's own copy of the tables, beside the migrations people do read.
  ["snapshot", true, /(?:^|\/)meta\/(?:\d+_snapshot|_journal)\.json$/],

  ["built", true, /\.min\.(?:[cm]?js|css)$|\.(?:[cm]?[jt]sx?|css)\.map$|\.tsbuildinfo$/],
  ["built", true, /(?:^|\/)(?:\.next|\.nuxt|\.svelte-kit|\.dart_tool|__pycache__|htmlcov)\//],
  ["built", true, /(?:^|\/)dist\//, /\.(?:[cm]?js|css|d\.[cm]?ts|wasm)$/],

  ["generated", true, /(?:^|\/)(?:__generated__|_generated|\.sqlx)\/|(?:^|\/)zz_generated\./],
  ["generated", true, /\.(?:g|gen|generated)\.(?:d\.)?\w+$/, CODE],
  ["generated", true, /\.(?:freezed|gr|mocks|pb|pbenum|pbjson|pbserver|pbgrpc)\.dart$|\.designer\.(?:cs|vb)$/i],
  ["generated", true, /\.pb\.(?:(?:gw\.|validate\.)?go|cc?|h|swift|rs|[jt]s)$/],
  ["generated", true, /_pb2(?:_grpc)?\.pyi?$|_pb\.(?:(?:d\.)?ts|js|rb)$/],
  ["generated", true, /(?:^|\/)(?:next-env|worker-configuration)\.d\.ts$/],
  ["generated", true, /(?:^|\/)generated_?plugin(?:s|_?registrant)\.\w+$/i],
  ["generated", false, /(?:^|\/)(?:src|pkg|lib)\/generated\/|(?:^|\/)database\.types\.ts$/],
];

// What a generator writes at the top of what it makes, at the start of a comment line, so a script that only speaks of it stays.
const GENERATED =
  /^(?:this (?:file|code) is )?(?:automatically )?@generated(?: by\b| from\b| signedsource\b|\W*$)|^<auto-?generated\b|^(?:this (?:is|(?:file|code) (?:is|was|has been)) )?(?:an? )?auto(?:matically)?[- ]?generated(?: file| code)?(?: by\b| from\b| using\b| ?[.!,;:]| -|\W*$)/i;
// Too little without DO_NOT_EDIT beside it: `gradle init` and Django's migrations say they were generated as well, and people edit those.
const MADE = /^(?:this (?:file|code) (?:is|was|has been) )?(?:code )?generated\b/i;
const DO_NOT_EDIT = /(?:^|[.,;:-] *)(?:please )?(?:do not|don't) (?:edit|modify|make direct changes)\b/i;
// What can stand before it on its line: "NOTE: This file is auto generated", "DO NOT MODIFY - This file has been generated".
const WARNING = /^(?:note|warning|attention|(?:do not|don't) (?:edit|modify))\b[\s:.!,-]*/i;
// The first lines of `supabase gen types`, which says nothing of itself.
const SUPABASE_TYPES = /^export type Json =\s*$/m;

const COMMENT = /^\s*(\/\*|<!--|"""|'''|\/\/|#|--|;|%)/;
// In a document those are headings and bullets.
const DOCUMENT = /\.(?:mdx?|markdown|rst|adoc)$/i;
const CLOSES = new Map([
  ["/*", "*/"],
  ["<!--", "-->"],
  ['"""', '"""'],
  ["'''", "'''"],
]);
// Can stand above the comment: "use client", <?php, <?xml, <!doctype html>.
const BEFORE = /^(?:["']use \w+["'];?|<\?\w+.*|<!doctype.*)?$/i;
// Enough for a licence and the marker under it, and no more, however long the text is.
const TOP = 6000;

// What the comments at the top of a file say, up to its first line of code.
function topComments(head, isDocument) {
  const said = [];
  let closes;
  for (const line of head.slice(0, TOP).split("\n")) {
    const mark = COMMENT.exec(line),
      isComment = closes || (mark && (!isDocument || mark[1] === "<!--"));
    if (!isComment) {
      if (BEFORE.test(line.trim())) continue;
      break;
    }
    const text = closes ? line : line.slice(mark[0].length);
    // Without what decorates it, like a star, a row of dashes or a warning sign.
    said.push(text.replace(/^[^\w@<]+/, ""));
    closes ??= CLOSES.get(mark[1]);
    if (closes && text.includes(closes)) closes = undefined;
  }
  return said;
}

function saysGenerated({ path, head }) {
  if (!head) return false;
  const said = topComments(head, DOCUMENT.test(path));
  const says = (what) => said.some((text) => what.test(text.replace(WARNING, "")));
  if (says(GENERATED)) return true;
  if (says(MADE) && said.some((text) => DO_NOT_EDIT.test(text))) return true;
  return path.endsWith(".ts") && SUPABASE_TYPES.test(head.slice(0, TOP));
}

// { reason, certain }, or null for a file to read. `certain` is whether the path alone settles it: a comment or a mark is only a claim,
// and a stranger could write one into a workflow.
export function noiseOf(file) {
  const { path, status, add, del, binary, same, generated, vendored } = file,
    because = (reason, certain) => ({ reason, certain });
  // Of a picture that moved, only git's own "100%" says it's the same. A copy isn't a move: both of them are there.
  if (status === "R" && !add && !del && (!binary || same)) return because("moved", true);
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  if (LOCKFILES.has(name) || /\.lock(?:b|file)?$/.test(name)) return because("lockfile", true);
  // The repo says people do write this one. A lockfile stays one: some repos say it there only to see its changes on GitHub.
  const isWritten = generated === false || vendored === false,
    found = !isWritten && PATHS.find(([, , at, only]) => at.test(path) && (!only || only.test(path)));
  if (found) return because(found[0], found[1]);
  if (generated) return because("generated", false);
  if (vendored) return because("vendored", false);
  return !isWritten && saysGenerated(file) ? because("generated", false) : null;
}
