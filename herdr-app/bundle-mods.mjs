// Puts each panel's code in one file, as the installer does (install-mods.sh) and as stress.mjs does in the window it times:
//
//   .github/bun.sh herdr-app/bundle-mods.mjs <herdr-app folder> <folder to write in> [custom.js]
//
// Herdr reads, hashes and looks up a file again at every line that imports it, on the thread that draws its window, and a panel has 400 to
// 1,500 of those. So the first press on Changes after an install stopped the window for 1.8 seconds (2026-12-25), and one file has none.
// A panel whose code came out the same isn't loaded again either: what of a shared file it doesn't use isn't in its own, nor are comments.
//
// It's Bun's own bundler, so this runs in Bun and not in Node. For each panel it writes <panel>/main.js, and <panel>.files and <panel>.shared,
// the names of all that goes in: what Herdr reads by name, the scripts Node runs with all they import, and code a panel reads itself. With a
// problem in any panel it says so and ends with 1, and the installer puts them all in as the files they are.

import { Transpiler, build, write } from "bun";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

// What Herdr itself starts of a panel: the panel, and what opens a file pressed in a terminal, which some have.
const STARTS = ["main.js", "link.js"];
// `find` gives where a shared file is by its name, since a panel finds them in a folder of its own that only an install makes.
export async function bundled(entry, find) {
  const { logs, outputs, success } = await build({
    entrypoints: [entry],
    format: "esm",
    packages: "external", // Herdr's own: "herdr", "gpui-kit" and the rest.
    throw: false,
    plugins: [
      {
        name: "shared",
        setup: (build) =>
          build.onResolve({ filter: /^\.\/(?:shared\/)?[^/]+\.js$/ }, ({ path, importer }) => {
            const [, own, name] = /^\.\/(shared\/)?(.+)$/.exec(path);
            if (own || /[\\/]shared[\\/][^\\/]+$/.test(importer)) return { path: find(name) }; // One shared file asks for another beside it.
          }),
      },
    ],
  });
  if (!success)
    throw new Error(
      logs.map(({ message, position: at }) => (at ? `${at.file}:${at.line}: ${message}` : message)).join("\n"),
    );
  // Each file is named over its part, by where it is. My own custom.js is in a folder with another name at each install.
  return (await outputs[0].text()).replace(/^\/\/ .*\/custom\.js$/gm, "// herdr-app/custom.js");
}

// What goes in beside each panel's one file, by the panel's name: { files, shared }, the names of its own files and of the shared ones.
// mod.json leads and main.js comes last, as in install-mods.sh.
export async function besides(mods, names, find) {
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
  // A panel that reads code of its own as it runs lists it.
  for (const mod of names) {
    const list = join(mods, mod, "own-code.js"),
      { own, shared } = all.get(mod);
    if (existsSync(list))
      for (const name of (await import(list)).READERS)
        name.startsWith("shared/") ? shared.add(name.slice(7)) : own.add(name);
  }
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

if (import.meta.main) {
  const [from, to, custom] = process.argv.slice(2).map((path) => path && resolve(path)),
    mods = join(from, "mods"),
    find = (name) => (custom && name === "custom.js" ? custom : join(from, "shared", name));
  const names = readdirSync(mods).filter((name) => existsSync(join(mods, name, "mod.json"))),
    lines = (list) => list.map((one) => `${one}\n`).join("");
  const said = await Promise.allSettled(
    names.flatMap((name) =>
      STARTS.filter((file) => existsSync(join(mods, name, file))).map(async (file) =>
        write(join(to, name, file), await bundled(join(mods, name, file), find)),
      ),
    ),
  );
  for (const [name, { files, shared }] of await besides(mods, names, find)) {
    await write(join(to, `${name}.files`), lines(files));
    await write(join(to, `${name}.shared`), lines(shared));
  }
  for (const says of new Set(said.flatMap(({ reason }) => reason?.message ?? []))) console.error(says); // A shared file fails in each panel.
  if (said.some(({ reason }) => reason)) process.exit(1);
}
