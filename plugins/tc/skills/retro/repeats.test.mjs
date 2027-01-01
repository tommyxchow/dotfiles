// That the retro's count of repeated steps sees what a call was for, counts each call once, and never prints what someone wrote.
// Run: node --test plugins/tc/skills/retro/repeats.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { partsOf, rowSays, setsIn } from "./repeats.mjs";

const parts = (command) => partsOf(command, (file) => ["board-line.mjs", "wait-for", "close.sh"].includes(file));

test("a call is the set of commands in it, whatever stood between them", () => {
  assert.deepEqual(parts("cat x | head -3; hc ls --json | jq -r .a && date +%T"), ["date", "hc ls", "jq"]);
  assert.deepEqual(parts('git -C "/a b" -c x=y status; A=1 timeout 5 git push origin main'), [
    "git push",
    "git status",
  ]);
  assert.deepEqual(parts("node ~/x/board-line.mjs nav; bash /tmp/mine.sh; wait-for http://x 3"), [
    "a script of its own (bash)",
    "board-line.mjs",
    "wait-for",
  ]);
  assert.deepEqual(parts("until grep -q done log; do sleep 2; done"), ["sleep in a loop"]);
  assert.deepEqual(parts("sed -i 's/a/b/' ~/.local/state/hq/board.md; sed -n 1p x"), ["sed -i on board.md"]);
});

test("a script typed in place is one thing, and its text is never read as commands", () => {
  assert.deepEqual(parts("python3 - <<'E'\np='hq/board.md'\ngit push\nE\ndate"), ["date", "python on board.md"]);
  assert.deepEqual(parts("S=~/x/close.sh; git commit -F - <<E\nrm -rf everything; secret words\nE"), ["git commit"]);
  assert.deepEqual(parts('node -e "fetch(1); rm x"'), ["node, typed in place"]);
});

test("nothing prints that isn't a command or a name of ours", () => {
  for (const command of [
    "bash ~/acme/acme-payroll.sh",
    "acme-tool deploy acme",
    'TOKEN=abc curl -H "x: abc" https://acme.test',
    "cat > acme.md <<E\nacme\nE",
  ])
    assert.doesNotMatch(parts(command).join(), /acme|abc/i);
});

test("each call counts once, and a longer set wins over its parts", () => {
  const call = (names, typed = 100) => ({ parts: names.sort(), typed, ms: 60_000 });
  const sets = setsIn(
    [
      ...Array.from({ length: 10 }, () => call(["hc ls", "date"])),
      ...Array.from({ length: 2 }, () => call(["date", "gh run"])),
      ...Array.from({ length: 9 }, () => call(["python on board.md"], 50)),
      ...Array.from({ length: 30 }, () => call(["git status"])),
    ],
    { least: 8 },
  );
  assert.deepEqual(sets.map(rowSays), [
    "  10 times, 1k tokens typed, 10m: date + hc ls",
    "  9 times, 450 tokens typed, 9m: python on board.md",
  ]);
  assert.deepEqual(setsIn([]), []);
});
