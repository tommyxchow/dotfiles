// Random nests of the places the backup passes over, and a left-out list that changes between sends. Each file has a copy among
// the docs: one that a line covers, now or at the send before, stays here, and any other goes. SEED replays one run and SEEDS
// sets how many there are.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { PROJECT, computer } from "./docs-backup.fixture.mjs";
import { linkTo, list } from "./docs-backup-left-out.fixture.mjs";

const FOLDERS = ["app", "node_modules", "own", "b.bak", "memory-backup-1", "x-before-y", ".git", "deep", "run.log"];
const ENDINGS = [".md", ".md", ".txt", ".log", ".bak.md", ".png", ".jsonl"];
const ROOTS = [
  "docs/app",
  "docs/.github",
  "docs/phone",
  "state/hq/notes",
  "state/hq/other",
  `memory/${PROJECT}/memory`,
  `memory/${PROJECT}/other`,
];
// The backup never looks in `other`, so only a line over the folder it's in covers that.
const ABOVE = ["state/hq", `memory/${PROJECT}`];

function chance(seed) {
  let n = seed;
  const next = () => {
    n = (n + 0x6d2b79f5) | 0;
    let x = Math.imul(n ^ (n >>> 15), 1 | n);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
  };
  return { one: (from) => from[Math.floor(next() * from.length)], yes: (odds) => next() < odds };
}

const seeds = process.env.SEED
  ? [Number(process.env.SEED)]
  : Array.from({ length: Number(process.env.SEEDS) || 3 }, (_, i) => i + 1);
for (const seed of seeds)
  test(`a copy of a left-out file stays here wherever the file is, seed ${seed}`, (t) => {
    const c = computer(t),
      { one, yes } = chance(seed),
      trees = { docs: c.docs, state: c.state(".."), memory: path.join(c.noteFile("x"), "../../..") },
      onDisk = (name) => path.join(trees[name.split("/")[0]], ...name.split("/").slice(1)),
      texts = [],
      fars = [];
    // Puts a file in a folder, and folders and links to folders outside the backup. Some links share one, or lead in a circle.
    const fill = (at, depth) => {
      fs.mkdirSync(at, { recursive: true });
      texts.push(`text ${texts.length} of ${seed}.`);
      fs.writeFileSync(path.join(at, `f${texts.length}${one(ENDINGS)}`), texts.at(-1));
      if (!depth) return;
      for (const folder of new Set([one(FOLDERS), one(FOLDERS)])) {
        const to = path.join(at, folder);
        if (yes(0.6)) fill(to, depth - 1);
        else if (fars.length && yes(0.4)) linkTo(c, one(fars), to);
        else {
          const far = `far-${fars.length}`;
          fars.push(far);
          fill(path.join(c.docs, "..", "outside", far), depth - 1);
          linkTo(c, far, to);
        }
      }
    };
    for (const root of ROOTS) fill(onDisk(root), 2);
    for (const [i, text] of texts.entries()) c.doc(`copies/${i}.md`, text);

    // Every name a line could give, through links too, but not around a circle.
    const names = [...ABOVE];
    const name = (at, above) => {
      names.push(at);
      if (!fs.statSync(onDisk(at)).isDirectory()) return;
      const real = fs.realpathSync(onDisk(at));
      if (!above.includes(real))
        for (const inside of fs.readdirSync(onDisk(at))) name(`${at}/${inside}`, [...above, real]);
    };
    for (const root of ROOTS) if (!root.endsWith("/other")) name(root, []);
    // All a line covers: whatever can be reached from there.
    const reach = (at, seen, found) => {
      if (!fs.statSync(at).isDirectory()) return found.add(fs.readFileSync(at, "utf8"));
      const real = fs.realpathSync(at);
      if (!seen.has(real))
        for (const inside of fs.readdirSync(seen.add(real) && at)) reach(path.join(at, inside), seen, found);
    };
    const covered = (lines) => {
      const found = new Set();
      for (const line of lines) reach(onDisk(line), new Set(), found);
      return found;
    };

    const went = new Set();
    let lines = [];
    for (let send = 1; send <= 4; send++) {
      const before = lines;
      // The same again at times, or a line made narrower, as well as new ones.
      if (send !== 3)
        lines = [
          ...new Set([
            ...before.filter(() => yes(0.3)),
            ...before.flatMap((line) => names.filter((one) => one.startsWith(`${line}/`) && yes(0.1)).slice(0, 1)),
            one(names),
            one(names),
          ]),
        ];
      list(c, ...lines);
      const say = `seed ${seed}, send ${send}, with ${lines.join(", ")} after ${before.join(", ")}`;
      const r = c.run("send");
      assert.equal(r.code, 0, `${say}: ${r.out}`);
      const stays = covered([...lines, ...before]),
        there = new Set(c.files("docs")),
        all = c.everything();
      for (const [i, text] of texts.entries()) {
        assert.equal(there.has(`copies/${i}.md`), !stays.has(text), `${text} ${say}`);
        if (!stays.has(text)) went.add(text);
        else if (!went.has(text)) assert.ok(!all.includes(text), `${text} ${say}`);
      }
    }
  });
