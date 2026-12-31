import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";

const { answerOf, foldedSmall, isSmall, smallSays } = await loadMod("../shared/small.js");

const ask = (stands, more = "", rest = {}) => ({
  number: 1,
  title: "Car USB",
  stands,
  more,
  links: [],
  by: "usb",
  ...rest,
});

test("small is an answer, or a chore that left nothing behind, in any lane", () => {
  const none = [];
  for (const one of [
    ask("answered", "Yes, for six months."),
    ask("done"),
    ask("done", "It's FAT32 now.", { project: "shop" }),
    ask("done", "", { by: "hq" }),
  ])
    assert.ok(isSmall(one, none), JSON.stringify(one));
  for (const one of [
    ask("live", "It's in the menu."),
    ask("next"),
    ask("not-doing", "Too slow."),
    ask("done", "It's written up.", { links: ["C:/docs/usb/plan.md"] }),
    ask("answered", "Paste this.", { copy: "words" }),
    ask("done", "", { steps: ["Press Start"] }),
    ask("answered", "", { questions: ["12"] }),
    ask("answered", "A long answer. ".repeat(20)),
    ask("done", "", { ship: { id: "a" } }),
  ])
    assert.ok(!isSmall(one, none), JSON.stringify(one));
});

test("a chore whose session shipped or wrote something isn't small, and a question it answered on the way is", () => {
  const entries = [
    { kind: "shipped", by: "USB" },
    { kind: "wrong", by: "disk" },
    { kind: "shipped", by: "hq" },
  ];
  assert.ok(!isSmall(ask("done"), entries));
  assert.ok(isSmall(ask("answered", "Yes."), entries));
  assert.ok(isSmall(ask("done", "", { by: "disk" }), entries));
  assert.ok(isSmall(ask("done", "", { by: "hq" }), entries), "what HQ did elsewhere says nothing of this one");
});

test("two or more of a day are one line after the others, and one alone stays where it is", () => {
  const day = [1, 2, 3, 4].map((number) => ({ number, went: 10 - number })),
    fold = (small) => foldedSmall("2026-12-23", day, ({ number }) => small.includes(number));
  assert.deepEqual(fold([1, 3]), [
    day[1],
    day[3],
    { small: [day[0], day[2]], id: "small-2026-12-23", number: "small-2026-12-23", went: 7 },
  ]);
  assert.equal(fold([3]), day);
  assert.equal(fold([]), day);
});

test("the line says how many and what they were, and one says what came of it", () => {
  assert.deepEqual(smallSays([{ title: "Make the USB drive work." }, { title: "Can oat milk be frozen?" }]), {
    title: "2 small things",
    names: "Make the USB drive work\u2003Can oat milk be frozen?",
  });
  assert.equal(answerOf(ask("answered", "Yes, for six months. Shake it after.")), "Yes, for six months");
  assert.equal(answerOf(ask("done")), "Done");
});
