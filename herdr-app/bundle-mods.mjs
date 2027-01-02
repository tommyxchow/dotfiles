// Puts each panel's code in one file, as the installer does (install-mods.sh) and as stress.mjs does in the window it times:
//
//   .github/bun.sh herdr-app/bundle-mods.mjs <herdr-app folder> <folder to write in> [custom.js]
//
// Herdr reads, hashes and looks up a file again at every line that imports it, on the thread that draws its window, and a panel has 400 to
// 1,500 of those. So the first press on Changes after an install stopped the window for 1.8 seconds (2026-12-25), and one file has none.
// A panel whose code came out the same isn't loaded again either: what of a shared file it doesn't use isn't in its own, nor are comments.
//
// It's Bun's own bundler, so this runs in Bun and not in Node. For each panel it writes <panel>/main.js, and <panel>.files and <panel>.shared,
// the names of all that goes in: what Herdr reads by name, and the scripts Node runs with all they import. With a
// problem in any panel it says so and ends with 1, and the installer puts them all in as the files they are.

import { Transpiler, build, hash, write } from "bun";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { PIECES, cut, letsIn, turning } from "./pieces.mjs";

// What Herdr itself starts of a panel: the panel, and what opens a file pressed in a terminal, which some have.
const STARTS = ["main.js", "link.js"];
const timing = import.meta.main && process.argv[2] === "--here";
// What one copy of a panel may hand on to the next as it is (shared/carry-on.js): its code is the same as long as all these are, with all
// they import but what's `apart`.
const SAME = {
  TC_LOG_CODE: () => ({
    files: ["shared/activity.js", "shared/gist.js", "shared/stories.js", "shared/worked-out.js"],
    // Each panel fits titles to its own rows. The words stories keep come from shipped.js.
    apart: ["shared/look.js", "shared/short-title.js"],
  }),
  TC_WORDS_CODE: () => ({ files: ["shared/words.js"] }),
  TC_DOCS_CODE: readersOf,
  TC_STORE_CODE: readersOf,
};
// Files whose own words count for that too, without all they import: they say what the things handed on are made of.
const SHAPES = { TC_LOG_CODE: ["shared/activity-view.js"], TC_STORE_CODE: ["store.js"] };
async function readersOf(docs) {
  const list = join(docs, "own-code.js");
  if (!existsSync(list)) return { files: [] };
  const { READERS, APART } = await import(list);
  return { files: READERS, apart: APART };
}
// `docs` is where the Docs panel's own files are.
export async function sameCode(docs, find) {
  const fileOf = (name) => (name.startsWith("shared/") ? find(name.slice(7)) : join(docs, name));
  const said = await Promise.all(
    Object.entries(SAME).map(async ([name, listed]) => {
      const { files, apart } = await listed(docs),
        its = await Promise.all(
          files
            .map(fileOf)
            .filter(existsSync)
            .map((file) => bundled(file, find, {}, apart)),
        );
      for (const file of (SHAPES[name] ?? []).map(fileOf).filter(existsSync)) its.push(readFileSync(file, "utf8"));
      return [`globalThis.${name}`, JSON.stringify(hash(its.join("")).toString(36))];
    }),
  );
  return { "globalThis.TC_CARRIES_ON": "true", ...Object.fromEntries(said) };
}
// `find` gives where a shared file is by its name, since a panel finds them in a folder of its own that only an install makes. Those in
// `apart` are only named in what comes out, without their code.
export const bundled = async (...asked) => (await bundle(...asked)).text;
// Only the panels that go through cut need their imports and mutable exports. The bundles for sameCode and
// link.js only use the text, so don't open and scan all their source files a second time.
async function bundle(entry, find, define = {}, apart = []) {
  const { logs, metafile, outputs, success } = await build({
    entrypoints: [entry],
    format: "esm",
    metafile: true,
    packages: "external", // Herdr's own: "herdr", "gpui-kit" and the rest.
    throw: false,
    define,
    plugins: [
      {
        name: "shared",
        setup: (build) => {
          // These stand in for Herdr in the timing window. Bundling their `export *` adds helpers before the
          // first file, so cut() would fall back to reloading the entire panel on every update.
          if (timing)
            build.onResolve({ filter: /^\.{1,2}\/stress-(herdr|kit)\.js$/ }, ({ path }) => ({
              path: `./${basename(path)}`,
              external: true,
            }));
          build.onResolve({ filter: /^\.\/(?:shared\/)?[^/]+\.js$/ }, ({ path, importer }) => {
            const [, own, name] = /^\.\/(shared\/)?(.+)$/.exec(path);
            if (!own && !/[\\/]shared[\\/][^\\/]+$/.test(importer)) return; // One shared file asks for another beside it.
            return apart.includes(`shared/${name}`)
              ? { path: `./shared/${name}`, external: true }
              : { path: find(name) };
          });
        },
      },
    ],
  });
  if (!success)
    throw new Error(
      logs.map(({ message, position: at }) => (at ? `${at.file}:${at.line}: ${message}` : message)).join("\n"),
    );
  // Each file is named over its part, by where it is. My own custom.js is in a folder with another name at each install.
  const named = (file) => file.replace(/^.*\/custom\.js$/, "herdr-app/custom.js"),
    text = (await outputs[0].text()).replace(/^\/\/ (.*\/custom\.js)$/gm, (_, file) => `// ${named(file)}`),
    inputs = () =>
      Object.fromEntries(
        Object.entries(metafile.inputs).map(([file, { imports }]) => {
          const source = readFileSync(file, "utf8");
          return [
            named(file),
            {
              imports: imports.map(({ path }) => ({ path: named(path) })),
              turns: turning(source),
              lets: letsIn(source),
            },
          ];
        }),
      );
  return { text, inputs };
}
// What a panel goes in as, by each file's name: main.js, and its pieces where it's long enough to have more than one. One that can't be cut
// is one file, and `says` has why.
export async function panelFiles(mod, entry, find, define) {
  const { text, inputs } = await bundle(entry, find, define),
    sources = inputs();
  try {
    const { main, pieces } = cut(mod, text, sources),
      names = Object.keys(pieces);
    if (names.length < 2) return { files: { "main.js": text } };
    return {
      files: { "main.js": main, ...Object.fromEntries(names.map((name) => [`${PIECES}/${name}`, pieces[name]])) },
    };
  } catch (e) {
    return { files: { "main.js": text }, says: `${mod} is read in one go: ${e.message}` };
  }
}

// What goes in beside each panel's one file, by the panel's name: { files, shared }, the names of its own files and of the shared ones.
// mod.json leads and main.js comes last, as in install-mods.sh.
export function besides(mods, names, find) {
  const code = new Transpiler({ loader: "js" }),
    all = new Map(names.map((mod) => [mod, { own: new Set(), shared: new Set() }]));
  const add = (mod, name, isShared) => {
    const among = all.get(mod)?.[isShared ? "shared" : "own"],
      file = isShared ? find(name) : join(mods, mod, name);
    if (!among || among.has(name) || !existsSync(file)) return;
    among.add(name);
    if (!/\.m?js$/.test(name)) return;
    for (const { path } of code.scanImports(readFileSync(file, "utf8"))) {
      const [, other, shared, its] =
        /^\.()\/(shared\/)?([^/]+)$/.exec(path) ?? /^\.\.\/([^/]+)\/()([^/]+)$/.exec(path) ?? [];
      if (its) add(other || mod, its, isShared || Boolean(shared)); // One script can use another panel's.
    }
  };
  for (const mod of names)
    for (const name of readdirSync(join(mods, mod)))
      if (/^[^.].*\.(?!js$)/.test(name) && !/\.test\.|^(?:gpui-kit\.d\.ts|jsconfig\.json|mod\.json)$/.test(name))
        add(mod, name, false);
  return new Map(
    [...all].map(([mod, { own, shared }]) => [
      mod,
      {
        files: [
          "mod.json",
          ...[...own, ...STARTS.slice(1).filter((name) => existsSync(join(mods, mod, name)))].sort(),
          "main.js",
        ],
        shared: [...shared].sort(),
      },
    ]),
  );
}

// For stress.mjs: each of these files in place, with a panel's folder as it is once installed.
if (timing) {
  const files = process.argv.slice(3).map((file) => resolve(file)),
    findFor = (file) => (name) => join(dirname(file), "shared", name),
    docs = files.find((file) => basename(dirname(file)) === "tc-docs") ?? files[0],
    define = await sameCode(dirname(docs), findFor(docs)),
    said = await Promise.all(files.map((file) => panelFiles(basename(dirname(file)), file, findFor(file), define)));
  for (const { says } of said) if (says) console.error(says);
  await Promise.all(
    said.flatMap(({ files: its }, i) =>
      Object.entries(its).map(([name, text]) =>
        write(name === "main.js" ? files[i] : join(dirname(files[i]), name), text),
      ),
    ),
  );
} else if (import.meta.main) {
  const [from, to, custom] = process.argv.slice(2).map((path) => path && resolve(path)),
    mods = join(from, "mods"),
    find = (name) => (custom && name === "custom.js" ? custom : join(from, "shared", name));
  const names = readdirSync(mods).filter((name) => existsSync(join(mods, name, "mod.json"))),
    lines = (list) => list.map((one) => `${one}\n`).join("");
  const define = await sameCode(join(mods, "tc-docs"), find).catch(() => ({})); // What's wrong with a file is said below.
  const said = await Promise.allSettled(
    names.flatMap((name) =>
      STARTS.filter((file) => existsSync(join(mods, name, file))).map(async (file) => {
        const entry = join(mods, name, file);
        if (file !== "main.js") return write(join(to, name, file), await bundled(entry, find, define));
        const { files, says } = await panelFiles(name, entry, find, define);
        if (says) console.log(says);
        await Promise.all(Object.entries(files).map(([one, text]) => write(join(to, name, one), text)));
      }),
    ),
  );
  for (const [name, { files, shared }] of besides(mods, names, find)) {
    await write(join(to, `${name}.files`), lines(files));
    await write(join(to, `${name}.shared`), lines(shared));
  }
  for (const says of new Set(said.flatMap(({ reason }) => reason?.message ?? []))) console.error(says); // A shared file fails in each panel.
  if (said.some(({ reason }) => reason)) process.exit(1);
}
