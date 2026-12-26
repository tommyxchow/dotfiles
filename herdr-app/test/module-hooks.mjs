// `registerHooks` of node:module, for the tests: Node's own there, and on Bun, which has none (1.5.0), the same made of `Bun.plugin`.
//
// Bun tells a plugin who imports something without the `?load=3` that makes a copy of a file its own, and tells it nothing of what it
// has resolved before. So here every import of a file of ours is resolved as that file is loaded, and is a full address by the time Bun reads it.

import module, { isBuiltin } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const app = new URL("../", import.meta.url).href,
  hooks = []; // The last one is asked first, as in Node.
export const registerHooks = module.registerHooks ?? ((its) => (hooks.push(its), hooks.length === 1 && plugIn()));

const ask = (kind, last, given, context) => {
  const from = (i) => (what, about) =>
    i < 0 ? last(what, about) : hooks[i][kind] ? hooks[i][kind](what, about, from(i - 1)) : from(i - 1)(what, about);
  return from(hooks.length - 1)(given, context);
};
const resolved = (specifier, parentURL) =>
  ask(
    "resolve",
    (name, { parentURL }) => ({
      url: isBuiltin(name)
        ? `node:${name.replace(/^node:/, "")}`
        : /^[./]|^file:/.test(name)
          ? new URL(name, parentURL).href
          : name,
    }),
    specifier,
    { parentURL },
  ).url;
const loaded = (url) =>
  String(ask("load", (its) => ({ source: readFileSync(new URL(its.split("?")[0])) }), url, {}).source);

// A file's text cut at what it imports, so every second piece is a name. Once for each text, since a test loads a panel hundreds of times.
const cut = new Map();
function pieces(source, url) {
  if (cut.has(source)) return cut.get(source);
  const its = source.split(/(?<=(?:^|[;}\s])(?:from|import)\s*\(?\s*)("[^"\n]+"|'[^'\n]+')/),
    names = new Set(new Bun.Transpiler({ loader: "js" }).scanImports(source).map((one) => one.path)),
    found = new Set();
  // A sentence that only looks like an import stays as it is.
  for (let i = 1; i < its.length; i += 2) {
    const name = its[i].slice(1, -1);
    if (names.has(name)) found.add(name) && (its[i] = { name });
  }
  for (const name of names)
    if (!found.has(name)) throw new Error(`module-hooks.mjs didn't find where ${url} imports ${name}`);
  cut.set(source, its);
  return its;
}

function plugIn() {
  Bun.plugin({
    name: "module-hooks",
    setup(build) {
      // What a test itself imports, whose own text is left alone.
      const swap = ({ path, importer }) => {
        const url = resolved(path, pathToFileURL(importer).href);
        return url.startsWith("file:") && !/^[./]|^file:/.test(path) ? { path: fileURLToPath(url) } : undefined;
      };
      build.onResolve({ filter: /^[^./]/ }, swap);
      build.onResolve({ filter: /./, namespace: "node" }, swap);
      build.onLoad({ filter: /\.m?js(\?.*)?$/ }, ({ path }) => {
        const [file, ...query] = path.split("?"),
          url = [pathToFileURL(file).href, ...query].join("?");
        if (!url.startsWith(app) || url.startsWith(`${app}test/`) || /\.test\.mjs/.test(url)) return;
        const contents = pieces(loaded(url), url)
          .map((one) => (typeof one === "string" ? one : JSON.stringify(resolved(one.name, url))))
          .join("");
        return { contents, loader: "js" };
      });
    },
  });
}
