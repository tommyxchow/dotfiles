// The packages a changed manifest adds, drops or moves to another version, read from its diff, and whether that's all it does (`only`):
// those one-liners then tell a manifest that changes nothing else, and any other has to be read. So whatever isn't surely a plain package
// line makes `only` false: a script, an override, another source than the registry, a feature, or a list the diff doesn't show.
//
// A diff shows three lines around a change, which in a long list doesn't reach the list's name, so ask git for all of them (`-U99999`).

const CATALOGS = "catalogs"; // Of lists, each under a name of its own.
// How each manifest is read, and which of its lists hold packages. Not a Gemfile: a block around its lines can change their source.
const MANIFESTS = new Map([
  ["package.json", json("dependencies", "devDependencies", "peerDependencies", "optionalDependencies")],
  ["composer.json", json("require", "require-dev")],
  ["pubspec.yaml", yaml("dependencies", "dev_dependencies")],
  ["pnpm-workspace.yaml", yaml("catalog", CATALOGS)],
  ["Cargo.toml", toml(/^(?:workspace\.|target\..+\.)?(?:dev-|build-)?dependencies$/)],
  ["pyproject.toml", toml(/^tool\.poetry\.(?:group\.[\w-]+\.)?(?:dev-)?dependencies$/)],
  ["go.mod", goMod],
]);
// The arrays of packages in a pyproject.toml, by table and key.
const ARRAYS = /^(?:.* (?:dev-)?dependencies|(?:project\.optional-dependencies|dependency-groups) .*)$/;
// Look like packages and are the project's own version, the tool or language it runs on, or a setting of a package from elsewhere.
const NOT_PACKAGES = new Set(
  "version node npm yarn pnpm bun deno vscode php python sdk flutter edition rust-version resolver ref".split(" "),
);
const NAME = /^(?=.{1,100}$)@?[\w.~+-]+(?:\/[\w.~+-]+)*$/;
// A version, a range or one kept elsewhere in the same repo. Not a link, a path, an alias or a tag like "latest".
const PLAIN = /^(?:-|[\^~<>=!]*(?:v?[\d*][\w.*+-]*)?)$/,
  SHARED = /^(?:any|workspace|workspace:[\^~]|catalog:[\w.-]*)$/;
const isPlain = (version) =>
  version.length <= LONGEST.version &&
  (SHARED.test(version) ||
    (/[\d*]/.test(version) &&
      version
        .replace(/^workspace:/, "")
        .split(/[ ,|]/)
        .every((part) => PLAIN.test(part))));
// The version of a package that doesn't come from where the others do.
const ELSEWHERE = "elsewhere";
const LONGEST = { line: 500, version: 100 };
const MOST = 300;

const HUNK = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@ ?(.*)/s;
const clean = (text) => text.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").slice(0, LONGEST.version);
const indentOf = (line) => line.length - line.trimStart().length;

// Each reader takes a line and where its hunk is so far, and gives the package on it. `at.list` is null until the hunk shows which list
// it's in, and "" in one that isn't of packages. `rest` is what else the line says, which has to stay as it was.
function json(...lists) {
  return (line, at) => {
    const text = line.trim(),
      opens = /^"([\w-]+)"\s*:\s*\{$/.exec(text)?.[1],
      [, name, version] = /^"([^"\\]+)"\s*:\s*"([^"\\]*)"\s*,?$/.exec(text) ?? [];
    // A list inside another setting is further in than one of the manifest's own.
    if (name && (at.list === null || (at.list && indentOf(line) === 2 * at.indent))) return { name, version };
    if (text) Object.assign(at, { list: lists.includes(opens) ? opens : "", indent: indentOf(line) });
  };
}

function yaml(...lists) {
  return (line, at) => {
    const text = line.trim(),
      indent = indentOf(line);
    if (!text || text.startsWith("#")) return;
    if (!indent)
      return void Object.assign(at, { list: lists.find((list) => text === `${list}:`) ?? "", least: Infinity });
    if (!at.list) return;
    at.least = Math.min(at.least, indent);
    const [, , name, , version, rest] = /^(["']?)([^\s"':]+)\1:(?:\s+(["']?)([^"'#]+)\3(.*))?$/s.exec(text) ?? [];
    // The packages stand the least far in, and under them what's more to say of each. One with nothing after its name says there where
    // it comes from, like a fork on GitHub.
    if (name && (at.list === CATALOGS ? version : indent === at.least))
      return { name, version: version?.trim() ?? ELSEWHERE, rest };
  };
}

function toml(tables) {
  return (line, at) => {
    const text = line.trim();
    if (text.startsWith("[")) {
      const table = /^\[([^[\]]+)\]/.exec(text)?.[1] ?? "";
      Object.assign(at, { table, list: tables.test(table) ? table : "", isArray: false });
    } else if (at.isArray) {
      const item = /^"([^"]*)"\s*,?$/.exec(text) ?? /^'([^']*)'\s*,?$/.exec(text);
      if (item) return pip(item[1], at);
      if (text.startsWith("]")) Object.assign(at, { list: "", isArray: false });
    } else {
      const shared = /^([\w-]+)(?:\.workspace\s*=\s*true|\s*=\s*\{\s*workspace\s*=\s*true\s*\})$/.exec(text),
        [, key, value] = /^([\w-]+)\s*=\s*(["{[].*)$/s.exec(text) ?? [],
        array = `${at.table ?? ""} ${key}`;
      if (value === "[" && ARRAYS.test(array)) Object.assign(at, { list: array, isArray: true });
      if (value === "[" || at.list === "") return;
      if (shared) return { name: shared[1], version: "workspace" };
      const [found, version] = /^"([^"]*)"/.exec(value) ?? /\bversion\s*=\s*"([^"]*)"/.exec(value) ?? [];
      if (key)
        return { name: key, version: version ?? value, rest: value.replace(found, "").replace(/^\{[\s,]*\}$/, "") };
    }
  };
}

function goMod(line, at) {
  const text = line.trim(),
    [, own, name, version] = /^(require )?(\S+) (v\S+)(?: \/\/ indirect)?$/.exec(text) ?? [];
  if (name && (own || at.list === "require")) return { name, version, list: "require" };
  if (/^\w+ \($|^\)/.test(text)) at.list = text.split(" ")[0];
}

function pip(line, { list }) {
  const [, name, extras = "", range, rest] = /^([a-z\d][\w.-]*)\s*(\[[^\]]*\])?([^;#@]*)(.*)/is.exec(line.trim()) ?? [];
  if (name)
    return {
      name,
      // A file in the repo, like a wheel, can hold anything.
      version: /\.(?:whl|zip|gz)$/i.test(name) ? ELSEWHERE : range.trim() || (rest.startsWith("@") ? rest : "*"),
      rest: extras + rest,
      list: list ?? "all",
    };
}

function readerOf(path) {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return MANIFESTS.get(name) ?? (name.includes("requirements") && name.endsWith(".txt") ? pip : null);
}

// Whether a file is one this can read, so its whole diff is worth asking for.
export const isManifest = (path) => readerOf(path) !== null;
// Null when the file isn't a manifest or its diff isn't there. `was` is null for a new package and `version` for one that's gone.
export function packagesIn({ path, patch, add = 0, del = 0 }) {
  const read = readerOf(path);
  if (!read || !patch) return null;
  const rows = new Map(),
    left = { was: 0, version: 0 }, // Lines of the hunk still to come, of the old file and of the new one.
    changed = { was: 0, version: 0 };
  let only = true,
    hunks = 0,
    // Where the old file and the new one are, since all of a list's old lines can come before its new ones.
    at;
  for (const whole of patch.split("\n")) {
    const line = whole.slice(0, LONGEST.line).replace(/\r$/, "");
    if (!left.was && !left.version) {
      const [, was = 1, version = 1, above] = HUNK.exec(line) ?? [];
      if (above === undefined) continue; // The diff's own headers.
      Object.assign(left, { was: Number(was), version: Number(version) });
      at = { was: { list: null }, version: { list: null } };
      for (const its of Object.values(at)) read(above, its); // Git writes here the nearest line above that starts at the margin, like "dependencies:".
      hunks++;
      continue;
    }
    const sign = line.charAt(0),
      text = line.slice(1),
      side = sign === "-" ? "was" : "version";
    if (sign === "\\") continue; // "No newline at end of file".
    if (sign !== "+") left.was--;
    if (sign !== "-") left.version--;
    const its = at[side],
      found = read(text, its);
    if (sign !== "+" && sign !== "-") {
      read(text, at.was);
      continue;
    }
    changed[side]++;
    // One that only closes a list goes with the line that opened it.
    if (/^[\s)}\],]*$/.test(text)) continue;
    const {
        name,
        version,
        rest = "",
        list = its.list,
      } = /** @type {{ name?: string, version?: string, rest?: string, list?: string }} */ (found ?? {}),
      isPackage = !!found && NAME.test(name) && !NOT_PACKAGES.has(name),
      isSound = isPackage && isPlain(version) && whole.length <= LONGEST.line;
    if (!isSound || list === null) only = false;
    // Without its list a script looks like a package too.
    if (!isPackage || (!isSound && list === null)) continue;
    const key = `${list ?? hunks} ${name}`,
      row = rows.get(key) ?? { name, was: null, version: null, rest: { was: "", version: "" } };
    if (row[side] !== null) only = false;
    row[side] = clean(version);
    row.rest[side] = rest;
    rows.set(key, row);
  }
  // A diff that was cut short.
  if (!hunks || left.was || left.version || changed.was < del || changed.version < add) only = false;

  const without = (side) => new Set([...rows.values()].filter((row) => row[side] === null).map(({ name }) => name)),
    come = without("was"),
    gone = without("version"),
    packages = new Map();
  for (const { name, version, was, rest } of rows.values()) {
    // From one list to another, like from the tests' packages to the app's, is neither new nor gone.
    const isMoved = come.has(name) && gone.has(name);
    if (isMoved || rest.was !== rest.version) only = false;
    // A line that only got a comma has the same version.
    if (!isMoved && version !== was) packages.set(`${name} ${was} ${version}`, { name, version, was, path });
  }
  return { packages: [...packages.values()].slice(0, MOST), only: only && packages.size <= MOST };
}
