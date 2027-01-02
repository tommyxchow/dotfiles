// Cuts a panel's one file (bundle-mods.mjs) in pieces of about 100KB, so an update can be read a piece at a time.
//
// Herdr reads all of a panel's code in one go before a line of it runs, on the thread that draws its window: about 0.3 seconds for Docs and
// 0.2 for the sidebar, and running it takes 10ms (2026-12-25). It reads a file a panel imports while it runs in the same way, so each piece
// is a file with one function in it, and a panel's main.js only calls them. What a function is stays in the memory all panels share, so the
// copy on screen gets the next one's pieces ahead, one after another (shared/read-ahead.js), and the swap finds them there. Each copy
// calls them itself, so none has what another kept in a variable.
//
// That half second is for all a panel reads as it loads, and one that takes longer is cut off. The sidebar and Docs took 0.6 and 1.1 seconds on a full
// computer, so one start in a few had a place that stayed empty (2027-01-02). So in an engine that has neither yet, each copy of them reads some
// of the code as it loads. With some of it left, it starts empty, reads the rest with frames in between, and then becomes the panel.
//
// They're in a folder whose name starts with a dot, since Herdr loads a panel again for a change to any other file of it.

import { Transpiler, hash } from "bun";

export const PIECES = ".pieces";
const LARGE = 100_000; // About 17ms to read. One file of ours can be larger, and is a piece of its own.
const AT_START = new Set(["tc-side", "tc-docs"]); // What's on screen in every window as it opens.
const NAME = /[A-Za-z_$][\w$]*/g;

// What the main.js of a panel that's there at the start has on top. `whole` are the lines that read and run all of it, for an engine the panel
// already ran in, as at an update, where an empty one would take the keyboard from it, and for a check, which only looks at the load.
// An engine from before this has no `ran`, and its panels did run.
//
// Once all is read, the empty view becomes the panel: Herdr tells only the view it placed of a change, and only that one that it closes. All
// copies share one class, as they do where it loads whole, or a second page would take the keyboard from a first one's box.
const STARTING_NEEDS = `import { View as $View, div as $div } from "gpui-kit";
import { checking as $checking } from "herdr";`;
const starting = (mod, name, [read, run]) => `const ran = (all.ran ??= new Set(${JSON.stringify([...AT_START])})),
  missing = () => names.filter((name) => !all.made.has(name)),
  isWhole = ran.has("${mod}") || $checking(),
  readFor = async (ms) => {
    for (let from = Date.now(), name; Date.now() - from < ms && (name = missing()[0]); ) all.made.set(name, await read(name));
  };
class Starting extends $View {
  init(props, cx) {
    const isRead = () => ours.${name} || !missing().length;
    if (isRead()) return this.become(props, cx);
    const go = async (cx) => {
      if (this.error) return;
      if (isRead()) return this.become(props, cx);
      cx.timer.after(1, go); // Before it reads, since Herdr ends work that takes half a second without a word.
      await readFor(${STEP_MS}).catch((error) => {
        this.error = error;
        cx.notify();
      });
    };
    cx.timer.after(1, go);
  }
  become(props, cx) {
    try {
      if (!ours.${name}) {
        ${run}
      }
      ran.add("${mod}");
      Object.setPrototypeOf(this, ours.${name}.prototype);
      this.init(props, cx);
    } catch (error) {
      Object.setPrototypeOf(this, Starting.prototype);
      this.error = error;
    }
    cx.notify();
  }
  render() {
    if (this.error) throw this.error; // As any panel that fails.
    return $div().size_full();
  }
}
if (!isWhole) await readFor(${LOAD_MS}).catch(() => {}); // What's left is read later, and says there what's wrong.
if (isWhole || !missing().length) {
  ran.add("${mod}");
  ${read}
  ${run}
}`;
// How long it reads in its load and in a step after that, each then to the end of a piece. That's long enough for a calm computer to be nearly done as
// it loads and need a step or two more: the whole window draws between steps, and with many short ones Docs came up to a second later. A piece
// took 0.3 seconds at the worst, which can take one past Herdr's half second. What it read by then stays read, and the next goes on from there.
const LOAD_MS = 400,
  STEP_MS = 350;

// The files in `order`, which is the one they run in, in groups with none that imports a file of a later one. So files that import each other in a
// circle are in one, with all that runs between them. `inputs` is what the bundler says each imports.
function grouped(order, inputs) {
  const at = new Map(order.map((file, i) => [file, i])),
    groups = [[]];
  // The furthest down of those it imports, also by way of files with no code of their own.
  const reach = (file, seen = new Set()) => {
    if (seen.has(file)) return 0;
    seen.add(file);
    return Math.max(0, ...(inputs[file]?.imports ?? []).map(({ path }) => at.get(path) ?? reach(path, seen)));
  };
  let last = 0;
  order.forEach((file, i) => {
    groups.at(-1).push(file);
    last = Math.max(last, reach(file));
    if (last <= i && i < order.length - 1) groups.push([]);
  });
  return groups;
}

const code = new Transpiler({ loader: "js" });
// What a part of the code names at its top. Each such line starts with one of these words, and the parser says what it names.
const named = (text) =>
  code.scan(text.replace(/^(?=(?:async function|function|class|var|let|const)\b)/gm, "export ")).exports;

// `import { a as b } from "herdr";` as [the module, what's taken of it, its name here], for each it takes.
function takes(line) {
  const [, all, one, list, from] = /^import (?:\* as ([\w$]+)|([\w$]+)|\{([^}]*)\}) from "([^"]+)";$/.exec(line) ?? [];
  if (!from) throw new Error(`An import that can't be cut: ${line}`);
  if (all) return [[from, "*", all]];
  if (one) return [[from, "default", one]];
  return list
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => [from, ...(/^([\w$]+) as ([\w$]+)$/.exec(part)?.slice(1) ?? [part, part])]);
}

// The first name a file of ours exports that it can give another value later, or undefined. In the bundle every one looks like that.
export function turning(source) {
  const left = new Set(code.scan(source.replace(/^export (?=(?:let|var)\b)/gm, "")).exports),
    // Those in an `export { a as b }`, by their name in the file, and what's in a `let` at its top, which goes on while the lines are indented.
    listed = [...source.matchAll(/^export \{([^}]*)\}(?! from)/gm)]
      .flatMap(([, list]) => list.split(","))
      .map((one) => one.trim().split(" as ")[0]),
    lets = new Set((source.match(/^(?:let|var)\b.*(?:\n(?:[ \t}\])].*|))*/gm) ?? []).flatMap((one) => one.match(NAME))),
    made = [...source.matchAll(/^export (?:default )?(?:async )?(?:function\*?|class) ([\w$]+)/gm)].map(
      ([, name]) => name,
    ),
    // `f = ...` on its own, and not in a list of consts or among the parameters of another function.
    changes = (name) => new RegExp(`(?:[;{}]|=> \\(?)\\s*${name.replaceAll("$", "\\$")}\\s*=(?![=>])`).test(source);
  return (
    code.scan(source).exports.find((name) => !left.has(name)) ??
    listed.find((name) => lets.has(name) || changes(name)) ??
    made.find(changes)
  );
}

// { main, pieces }, where `pieces` has each one's text by its file's name. `text` is the bundled panel `mod` and `inputs` what went into it.
export function cut(mod, text, inputs) {
  const imports = [],
    gives = new Map(), // What main.js exports, each with its name in here.
    byFile = new Map(); // The code of each, in the order it runs.
  const body = text.replace(/^export \{([^}]*)\};\n?$/m, (_, list) => {
    for (const one of list.split(",")) {
      const [name, as = name] = one.trim().split(" as ");
      gives.set(as, name);
    }
    return "";
  });
  // A line in a string can look like one of these, and what's in it would go missing or somewhere else.
  const looks = (what) => {
    throw new Error(`${mod} has a line that only looks like ${what}`);
  };
  let file = null,
    lines = 0,
    under = false; // Whether nothing but imports came since the file's name.
  for (const line of body.match(/^import\b(?!\()[^;]*;\n|.*\n|.+$/gm)) {
    const name = /^\/\/ (.+)\n$/.exec(line)?.[1];
    if (name && inputs[name]) {
      file = name;
      under = true;
    } else if (/^import\b(?!\()/.test(line)) {
      if (!under) looks("an import");
      imports.push(...takes(line.trim()));
      lines++;
    } else if (under && !line.trim()) continue;
    else if (!file) throw new Error(`${mod} has code of no file`);
    else {
      if (under && byFile.has(file)) looks(`the start of ${file}`);
      byFile.set(file, (byFile.get(file) ?? `// ${file}\n`) + line);
      under = false;
    }
  }
  const all = [...byFile.values()].join("");
  if (!gives.has("default") || code.scan(all).exports.length) looks("an export");
  if (code.scanImports(text).filter(({ kind }) => kind === "import-statement").length !== lines) looks("an import");
  if (/\bimport\.meta\b/.test(all)) throw new Error(`${mod} asks where its own file is`);
  // What one piece gives another is copied over once, so a later change of it would stay where it's made.
  const turns = [...byFile.keys()].find((one) => inputs[one]?.turns);
  if (turns) throw new Error(`${turns} gives something that can change: ${inputs[turns].turns}`);
  // The shared sizes and colors have no dependencies. In Docs they otherwise land
  // inside a 450 KB group, all of which the engine keeps again for one size change.
  const order = [...byFile.keys()],
    look =
      all.length > LARGE
        ? order.find((file) => /(?:^|\/)shared\/look\.js$/.test(file) && !inputs[file].imports.length)
        : undefined,
    pieces = [];
  for (const group of grouped(
    order.filter((file) => file !== look),
    inputs,
  )) {
    const its = group.map((one) => byFile.get(one)).join("");
    if (pieces.length && pieces.at(-1).length + its.length <= LARGE) pieces[pieces.length - 1] += its;
    else pieces.push(its);
  }
  if (look) pieces.unshift(byFile.get(look));
  const names = pieces.map(named),
    uses = pieces.map((piece) => new Set(piece.match(NAME))),
    from = [...new Set(imports.map(([one]) => one))],
    made = {};
  const odd = [...names.flat(), ...imports.map(([, , here]) => here)].find((name) => !/^[\w$]+$/.test(name));
  if (odd) throw new Error(`${mod} has a name other than in plain letters: ${odd}`);
  const files = pieces.map((piece, i) => {
    const theirs = from.flatMap((one, k) => {
        const its = imports.filter(([where, , here]) => where === one && uses[i].has(here));
        const whole = its
            .filter(([, what]) => what === "*")
            .map(([, , here]) => `  const ${here} = $theirs[${k}]["*"];\n`),
          some = its.filter(([, what]) => what !== "*").map(([, what, here]) => `${what}: ${here}`);
        return [...whole, ...(some.length ? [`  const { ${some.join(", ")} } = $theirs[${k}];\n`] : [])];
      }),
      before = names.slice(0, i).flatMap((list) => list.filter((name) => uses[i].has(name))),
      after = names[i].filter(
        (name) => uses.slice(i + 1).some((all) => all.has(name)) || [...gives.values()].includes(name),
      );
    const says = `export default function ($theirs, $ours) {
${theirs.join("")}${before.length ? `  const { ${before.join(", ")} } = $ours;\n` : ""}${piece}Object.assign($ours, { ${after.join(", ")} });
}
`;
    code.scan(says); // It throws on what can't run, like a name that's there twice.
    const name = `${mod}-${hash(says).toString(36)}.js`;
    made[name] = says;
    return name;
  });
  // By its name, so that one Herdr no longer has fails as the panel starts, where the install's check sees it.
  const theirs = from.map((one, k) =>
    [...new Set(imports.filter(([where]) => where === one).map(([, what]) => what))].map((what, i) => [
      what,
      `theirs${k}_${i}`,
    ]),
  );
  // Herdr stops a panel's load after about 500 ms of running. Reads between pieces count, so start them
  // together before running any piece. Keep each success even if another fails, or a retry reads them all again.
  const early = AT_START.has(mod),
    whole = [
      `await Promise.all(names.filter((name) => !all.made.has(name)).map(async (name) => all.made.set(name, await read(name))));`,
      `for (const name of names) all.made.get(name)(theirs, ours);`,
    ];
  const main = `// The panel ${mod}, whose code is in the files named here. herdr-app/pieces.mjs says why.
${from.flatMap((one, k) => theirs[k].map(([what, name]) => `import ${what === "*" ? `* as ${name}` : `{ ${what} as ${name} }`} from ${JSON.stringify(one)};`)).join("\n")}
${early ? `${STARTING_NEEDS}\n` : ""}
const all = (globalThis.tcPieces ??= { made: new Map(), of: {}, ran: new Set() }),
  read = (name) => import(\`./${PIECES}/\${name}\`).then((piece) => piece.default),
  names = ${JSON.stringify(files, null, 2)};
all.of[${JSON.stringify(mod)}] = { names, read };
const theirs = [
${theirs.map((its) => `    { ${its.map(([what, name]) => `${JSON.stringify(what)}: ${name}`).join(", ")} },\n`).join("")}  ],
  ours = {};
${early ? starting(mod, gives.get("default"), whole) : whole.join("\n")}
const { ${[...gives].map(([as, name]) => `${name}: ${as === "default" ? `Panel${early ? " = Starting" : ""}` : as}`).join(", ")} } = ours;
export { ${[...gives.keys()].map((as) => (as === "default" ? "Panel as default" : as)).join(", ")} };
`;
  code.scan(main);
  return { main, pieces: made };
}
