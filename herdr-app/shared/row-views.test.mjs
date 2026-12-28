import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, nested, text } from "../test/fake-host.mjs";
import { keepRows } from "../test/kept-rows.mjs";

const { Round, RowViews, onView } = await loadMod("../shared/row-views.js"),
  { HoverCards } = await loadMod("../shared/hover-card.js"),
  { tipOn } = await loadMod("../shared/tip.js");
const { Motion } = await import("./motion.js"),
  { theme } = await import("herdr"),
  { div } = await import("gpui-kit");

// A list whose rows are views of their own, except those in `inList`, and what each redraw is of.
function list(ids, inList = []) {
  const motion = new Motion(),
    views = new RowViews(),
    cards = new HoverCards(),
    told = [],
    drew = [],
    waits = [];
  let now = 0;
  const cx = {
    new: (View, props) => nested(View, props, cx),
    notify: (one) => told.push(one ? ([...views.views].find(([, own]) => own.entity === one)?.[0] ?? "gone") : "here"),
    spawn() {},
    timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) },
  };
  cards.redraw = () => told.push("list");
  const row = (t, id) => {
    drew.push(id);
    return cards.card(
      id,
      t,
      div()
        .id(`the-${id}`)
        .child(id)
        .map(tipOn(t, `icon-${id}`, "Pin")),
      () => `about ${id}`,
      { beside: true },
    );
  };
  const it = {
    cx,
    motion,
    ids,
    inList,
    cards,
    views,
    told,
    drew,
    draw: (how) =>
      views.drawing(
        cx,
        () => {
          const t = Object.assign(Object.create(theme()), motion.on(theme(), cx));
          return div().children(
            it.ids.map((id) => (it.inList.includes(id) ? row(t, id) : views.row(t, id, (t) => row(t, id)))),
          );
        },
        how,
      ),
    pass: (ms) => {
      const until = now + ms;
      for (;;) {
        const due = waits.filter((w) => w.at <= until).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        waits.splice(waits.indexOf(due), 1);
        now = due.at;
        due.fn(cx);
      }
      now = until;
    },
    over: (id, on = true) => find(it.draw(), `row-${id}`).handlers.on_hover(on, cx),
    up: () => {
      const root = it.draw();
      return ids.filter((id) => find(root, `${id}-inside`)).join();
    },
  };
  it.draw();
  it.pass(0);
  told.length = 0;
  drew.length = 0;
  return it;
}

test("a kept row's hover card waits for the picture to close, while another list still hears moves", () => {
  host.reset({});
  const one = list(["one"]),
    two = list(["two"]);
  let covered = false;
  one.motion.coveredByPicture = () => covered;
  const row = find(one.draw(), "row-one");
  covered = true;
  const move = { bounds: { x: 0, y: 0, width: 200, height: 40 } };
  row.handlers.on_hover(true, one.cx);
  row.handlers.on_mouse_move(move, one.cx);
  one.pass(1000);
  assert.equal(one.cards.on, null);
  assert.equal(one.cards.near?.id, undefined);
  find(two.draw(), "row-two").handlers.on_mouse_move(move, two.cx);
  assert.equal(two.cards.near.id, "two");
  covered = false;
  row.handlers.on_mouse_move(move, one.cx);
  assert.equal(one.cards.near.id, "one");
});

test("two rows called the same both show, the second drawn in the list", () => {
  const later = [],
    views = new RowViews();
  const cx = {
    new: (View, props) => nested(View, props, cx),
    notify() {},
    spawn() {},
    timer: { after: (_ms, fn) => later.push(fn), every() {} },
  };
  const draw = () => {
    const at = new Motion().on(theme(), cx);
    const el = views.drawing(cx, () =>
      div().children(["one", "two"].map((words) => views.row(at, "same", () => div().child(words)))),
    );
    for (const fn of later.splice(0)) fn(cx);
    return text(el);
  };
  assert.match(draw(), /one.*two/s);
  assert.match(draw(), /one.*two/s, "once the first has its view");
});

test("the list draws none of its rows again once each is a view of its own", () => {
  host.reset({});
  const it = list(["a", "b"]);
  it.draw();
  assert.deepEqual(it.drew, []);
  assert.equal(text(it.draw()), "ab");
  it.draw();
  it.pass(0);
  assert.deepEqual([...new Set(it.told)], ["a", "b"], "but tells each one, since what it shows can have changed");
});

test("a row past those in sight leaves its room until its view is there, and one that looks the same isn't told", () => {
  host.reset({});
  const views = new RowViews(),
    waits = [],
    told = [],
    drew = [],
    cx = {
      new: (View, props) => nested(View, props, cx),
      notify: (one) => told.push(one ? [...views.views].find(([, own]) => own.entity === one)[0] : "here"),
      spawn() {},
      timer: { after: (_ms, fn) => waits.push(fn) },
    };
  const looks = { a: "1", b: "1", c: "1" };
  let slow = () => false;
  const draw = () =>
    views.drawing(
      cx,
      () => {
        const t = new Motion().on(theme(), cx);
        const row = (id) =>
          views.row(t, id, () => (drew.push(id), div().id(`the-${id}`).child(id)), { look: looks[id], tall: 60 });
        return div().children(Object.keys(looks).map(row));
      },
      { most: 2, full: () => slow() },
    );
  assert.equal(text(draw()), "ab");
  waits.splice(0).forEach((fn) => fn(cx));
  assert.deepEqual(told, ["here"]);
  assert.equal(text(draw()), "abc");
  told.length = 0;
  waits.splice(0).forEach((fn) => fn(cx));
  assert.deepEqual(told, []);
  looks.b = "2";
  draw();
  waits.splice(0).forEach((fn) => fn(cx));
  assert.deepEqual(told, ["b"]);
  // The same once the draw has taken long enough, for those with no view yet.
  Object.assign(looks, { d: "1", e: "1" });
  drew.length = 0;
  slow = () => drew.length > 0;
  assert.equal(text(draw()), "abcd");
  waits.splice(0).forEach((fn) => fn(cx));
  assert.equal(text(draw()), "abcde");
});

test("what a press puts off is no view's, so it goes on once the row or the card that was pressed has closed", async () => {
  const owners = [],
    task = {
      notify() {},
      spawn: (_fn, how) => owners.push(how?.owner),
      timer: { after: (_ms, _fn, how) => owners.push(how?.owner) },
    },
    press = onView({ spawn: (fn) => fn(task) });
  press((cx) => {
    cx.spawn(() => {});
    cx.timer.after(1, () => {});
  });
  for (let i = 0; i < 4; i++) await null;
  assert.deepEqual(owners, [null, null]);
});

test("what a press on the view puts off is run on the view too, and drawn", async () => {
  // As in Herdr: a timer started in a task redraws nothing by its own `cx`.
  const timers = [],
    drawn = [],
    dead = { notify() {} },
    task = { notify: (view) => drawn.push(view ?? "view"), timer: { after: (_ms, fn) => timers.push(fn) } };
  const press = onView({ spawn: (fn) => fn(task) }),
    turn = async () => {
      for (let i = 0; i < 4; i++) await null;
    },
    ran = [];
  press((cx) => {
    ran.push("press");
    cx.timer.after(200, (cx) => {
      ran.push("end");
      cx.notify("marker");
    });
  });
  await turn();
  assert.deepEqual([ran, drawn], [["press"], ["view"]]);
  timers.shift()(dead);
  await turn();
  assert.deepEqual(
    [ran, drawn],
    [
      ["press", "end"],
      ["view", "marker", "view"],
    ],
  );

  let read;
  drawn.length = 0;
  task.spawn = (fn) => fn(dead);
  press((cx) =>
    cx.spawn(async (cx) => {
      await new Promise((done) => {
        read = done;
      });
      cx.notify();
    }),
  );
  await turn();
  assert.deepEqual(drawn, ["view"]);
  read();
  await turn();
  await turn();
  assert.deepEqual(drawn, ["view", "view"], "and what it read shows");

  drawn.length = 0;
  press(
    (cx) =>
      cx.spawn(async (cx) => {
        await new Promise((done) => {
          read = done;
        });
        cx.notify();
      }),
    { quiet: true },
  );
  await turn();
  assert.deepEqual(drawn, [], "a quiet one has nothing to show as it begins");
  read();
  await turn();
  await turn();
  assert.deepEqual(drawn, ["view"], "only once it has read something");
});

// Four parts, of which `cut` ones are always cut off as they're drawn, on a computer where each takes all the time there is.
for (const cut of [null, "a", "c", "d"])
  test(`each part of a page gets its turn and then the page rests${cut ? `, also with ${cut} cut off each time` : ""}`, () => {
    const round = new Round(),
      had = new Map(),
      waits = [];
    let asked = true,
      drawn = 0;
    const cx = { timer: { after: (_ms, then) => waits.push(then) }, notify: () => (asked = true) };
    while (asked && drawn < 60) {
      asked = false;
      drawn++;
      const motion = { spent: 0 };
      try {
        round.draw(cx, () => {
          for (const id of ["a", "b", "c", "d"]) {
            if (!round.has(id, motion)) continue;
            motion.spent += 25;
            if (id === cut) throw new Error("interrupted");
            had.set(id, drawn);
          }
        });
      } catch {
        asked = true; // As a look a moment later asks, for one that was cut off (motion.js).
      }
      for (const then of waits.splice(0)) then(cx);
    }
    assert.ok(!asked, "it comes to rest");
    assert.deepEqual(
      [...had.keys()].sort(),
      ["a", "b", "c", "d"].filter((id) => id !== cut),
    );
    assert.ok(Math.min(...had.values()) > 4, "and each is drawn again after a round that took several draws");
  });

test("one put out as its page went is drawn again on the way back, also when the first draw has no time for it", () => {
  host.reset({});
  const views = new RowViews(["a"]),
    waits = [],
    told = [];
  const cx = {
    new: (View, props) => nested(View, props, cx),
    notify: (one) => told.push(one),
    spawn() {},
    timer: { after: (_ms, fn) => waits.push(fn) },
  };
  views.ahead(cx);
  const { entity } = views.views.get("a");
  const draw = (row) => {
    const t = new Motion().on(theme(), cx);
    const el = views.drawing(cx, () => div().children([row(t)].filter(Boolean)));
    text(el);
    waits.splice(0).forEach((fn) => fn(cx));
  };
  const whole = (t) => views.row(t, "a", () => div().child("a"), { look: "1" });
  draw(whole);
  views.views.get("a").motion.over.add("lit");
  views.putOut();
  draw(() => views.still("a"));
  told.length = 0;
  draw(whole);
  assert.deepEqual(told, [entity]);
});

test("a row too large for the list's draw is only ever drawn in its own view, and leaves its room until then", () => {
  host.reset({});
  const views = new RowViews(),
    waits = [],
    drew = [],
    cx = {
      new: (View, props) => nested(View, props, cx),
      notify() {},
      spawn() {},
      timer: { after: (_ms, fn) => waits.push(fn) },
    };
  const list = new Motion().on(theme(), cx),
    row = (t) =>
      views.row(t, "a", (its) => (drew.push(its === t), div().child("day")), { look: "1", tall: 60, alone: true }),
    draw = () => views.drawing(cx, () => div().child(row(list)));
  assert.equal(text(draw()), "");
  assert.deepEqual(drew, []);
  waits.splice(0).forEach((fn) => fn(cx));
  assert.equal(text(draw()), "day");
  assert.deepEqual([...new Set(drew)], [false]);
});

test("a list too long for one draw of a slow computer shows a little at a time, and has it all in the end", () => {
  host.reset({});
  const views = new RowViews(),
    ids = Array.from({ length: 12 }, (_, i) => `r${i}`),
    waits = [];
  const cx = {
    new: (View, props) => nested(View, props, cx),
    notify() {},
    spawn() {},
    timer: { after: (_ms, fn) => waits.push(fn) },
  };
  let longest = 0;
  const draw = () => {
    const motion = new Motion();
    let spent = 0;
    Object.defineProperty(motion, "spent", { get: () => spent });
    const t = motion.on(theme(), cx),
      el = views.drawing(cx, () =>
        div().children(
          ids.map((id) => views.row(t, id, (its) => ((spent += its === t ? 9 : 0), div().child(`${id} `)))),
        ),
      );
    longest = Math.max(longest, spent);
    waits.splice(0).forEach((fn) => fn(cx));
    return text(el);
  };
  for (let i = 0; i < 3; i++) draw();
  assert.equal(draw().trim(), ids.join(" "));
  assert.ok(longest < 50, `${longest}ms, and Herdr stops a draw at 50`);
});

test("a kept row that was away still shows in a draw with no time for it, and is told in the next one", () => {
  host.reset({});
  const views = new RowViews(["a"]),
    waits = [],
    told = [];
  const cx = {
    new: (View, props) => nested(View, props, cx),
    notify: (one) => told.push(one),
    spawn() {},
    timer: { after: (_ms, fn) => waits.push(fn) },
  };
  views.ahead(cx);
  const own = views.views.get("a"),
    draw = (row) => {
      const t = new Motion().on(theme(), cx),
        el = views.drawing(cx, () => div().children([row(t)].filter(Boolean)));
      const says = text(el);
      waits.splice(0).forEach((fn) => fn(cx));
      return says;
    };
  const saying = (word) => (t) => views.row(t, "a", () => div().child(word), { look: word });
  draw(saying("old"));
  told.length = 0;
  views.away(cx);
  views.away(cx);
  assert.deepEqual(told, [own.entity], "once, however long it's away");
  assert.equal(
    draw(() => views.still("a")),
    "old",
    "its room isn't left empty",
  );
  assert.equal(draw(saying("new")), "new");
});

test("rows that all changed while the list was away are drawn within its limits, never with their old words", () => {
  host.reset({});
  const views = new RowViews(),
    waits = [],
    ids = Array.from({ length: 12 }, (_, i) => `r${i}`);
  let asked = 0;
  const cx = {
    new: (View, props) => nested(View, props, cx),
    notify: (one) => void (one || asked++),
    spawn() {},
    timer: { after: (_ms, fn) => waits.push(fn) },
  };
  const run = () => waits.splice(0).forEach((fn) => fn(cx));
  let inList = 0;
  const list = (word) => {
    inList = 0;
    const t = new Motion().on(theme(), cx),
      row = (id) =>
        views.row(
          t,
          id,
          (its) => {
            if (its === t) inList++;
            return div().child(`${word} `);
          },
          { look: word, tall: 40 },
        );
    return views.drawing(cx, () => div().children(ids.map(row)), { most: 3 });
  };
  const stale = keepRows(cx, views, () => {
    list("old");
    run();
  });
  assert.deepEqual(stale(), []);
  views.away(cx);
  const cutOff = text(list("new")); // Herdr stopped this one, so what it put off never comes.
  waits.length = 0;
  for (const says of [cutOff, text(list("new"))]) {
    assert.equal(inList, 3);
    assert.equal(says.trim(), "new new new", "the others leave their room");
  }
  asked = 0;
  run();
  assert.equal(asked, 1, "the list is asked once more, for those");
  assert.equal(text(list("new")).match(/new/g).length, 12);
  assert.equal(inList, 0, "each in its own view again");
  run();

  // One that has drawn itself since, like under the pointer, keeps its view, and so the card that's up on it.
  views.away(cx);
  const { entity } = views.views.get("r0");
  cx.notify(entity);
  void text(entity);
  assert.equal(views.views.get("r0").old, false);
});

test("after an update a list's first draw has every row in a view of its own, however long it takes, and none that went", () => {
  host.reset({});
  const drew = [],
    waits = [],
    cx = {
      new: (View, props) => nested(View, props, cx),
      notify() {},
      spawn() {},
      timer: { after: (_ms, fn) => waits.push(fn), every() {} },
    };
  // Each row that's drawn in the list takes more time than there is for all of them.
  const draw = (views, ids) => {
    const at = new Motion().on(theme(), cx);
    let spent = 0;
    Object.defineProperty(at.motion, "spent", { get: () => spent });
    drew.length = 0;
    const el = views.drawing(cx, () =>
      div().children(
        ids.map((id) =>
          views.row(at, id, () => {
            spent += 25;
            drew.push(id);
            return div().child(id);
          }),
        ),
      ),
    );
    const inList = drew.length;
    return { inList, words: text(el) };
  };
  globalThis.TC_CARRIES_ON = true;
  try {
    const [was, is] = [new RowViews(), new RowViews()];
    was.ahead(cx, "agents");
    assert.equal(draw(was, ["a", "b", "c"]).words, "a", "with nothing to go by it's a little at a time");
    is.ahead(cx, "agents");
    assert.deepEqual(draw(is, ["a", "b"]), { inList: 0, words: "ab" });
    const inside = new RowViews();
    is.views.get("a").motion.rows = inside;
    assert.equal(draw(inside, ["one", "two", "three"]).words, "one");
    const next = new RowViews(["a"]);
    next.ahead(cx, null, is);
    const list = next.views.get("a").motion.rows ?? new RowViews();
    assert.equal(draw(list, ["one", "two", "three"]).words, "onetwothree");
    for (const run of waits.splice(0)) run(cx);
    assert.deepEqual([...is.views.keys()], ["a", "b"]);
  } finally {
    delete globalThis.TC_CARRIES_ON;
    delete globalThis.tcCarriesOn;
  }
});

test("a row that fails on what an older copy handed on shows nothing for a moment, and then what its list has now", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const { takeOver } = await import("./carry-on.js"),
    waits = [],
    told = [],
    cx = {
      new: (View, props) => nested(View, props, cx),
      notify: (one) => told.push(one ?? "the list"),
      spawn() {},
      timer: { after: (_ms, run) => waits.push(run) },
    },
    was = { items: [{ title: "in an older shape" }] },
    is = { items: [] },
    [older, views] = [new RowViews(), new RowViews()],
    motion = new Motion(),
    draw = () =>
      motion.drawing(cx, () => {
        const at = motion.on(theme(), cx);
        return views.drawing(cx, () =>
          div().children(is.items.map((item) => views.row(at, "a", () => div().child(item.words.join(" "))))),
        );
      });
  takeOver("items", was, ["items"]);
  takeOver("items", is, ["items"]);
  older.ahead(cx, "items");
  older.ids = ["a"];
  views.ahead(cx, "items");
  assert.equal(text(draw()), "");
  assert.deepEqual(is.items, []);
  for (const run of waits.splice(0)) run(cx);
  assert.ok(told.includes("the list"));
  is.items = [{ words: ["read", "again"] }];
  const el = draw();
  for (const run of waits.splice(0)) run(cx);
  assert.equal(text(el), "read again");
});

test("the parts of a page always come a few at a time, the one under the pointer first, and all at once in another size", () => {
  const it = list(["a", "b", "c", "d"]),
    parts = (as) => {
      it.told.length = 0;
      for (const own of it.views.views.values()) own.motion.took = 8;
      it.draw({ as });
      it.pass(0);
      return it.told.splice(0).join("");
    },
    later = (ms) => (it.pass(ms), it.told.splice(0).join(""));
  parts("wide"); // Each has its view by now.
  assert.equal(parts("wide"), "", "the page itself just drew, and nobody waits for one of them");
  assert.equal(later(60), "a");
  assert.equal(later(60), "b");
  assert.equal(later(60), "c");
  assert.equal(later(60), "d");
  it.views.views.get("c").motion.over.add("a button");
  assert.equal(parts("wide"), "c", "what you pressed is in that one");
  assert.equal(later(180), "abd");
  it.views.views.get("c").motion.over.clear();
  it.views.views.get("d").motion.rows = { views: new Map([["a row in it", { motion: { over: new Set(["it"]) } }]]) };
  assert.equal(parts("wide"), "d", "or in a row of it");
  it.views.views.get("d").motion.rows = null;
  later(180);
  assert.equal(parts("narrow"), "abcd", "one that waited would have the old width");
  assert.equal(parts("narrow"), "");
  later(240);
  globalThis.tcLists.saidAt = Date.now();
  try {
    assert.equal(parts("wide"), "abcd", "also right after a session changed");
  } finally {
    delete globalThis.tcLists.saidAt;
  }
});

test("a part with no news of its own waits until the page is quiet, however often that draws, but never long", () => {
  const it = list(["a", "b", "c"]),
    { views } = it,
    news = { a: "1", b: "1", c: null };
  const draws = () => {
      it.told.length = 0;
      for (const own of views.views.values()) own.motion.took = 8;
      views.drawing(
        it.cx,
        () => {
          const t = Object.assign(Object.create(theme()), it.motion.on(theme(), it.cx));
          return div().children(
            it.ids.map((id) => views.row(t, id, () => div().child(`${id} ${it.turn}`), { news: news[id] })),
          );
        },
        { as: "wide" },
      );
      it.pass(0);
      return seen();
    },
    // What was told to draw does so, as Herdr has it.
    seen = () => {
      const told = it.told.splice(0);
      for (const id of told) if (views.views.has(id)) text(views.views.get(id).entity);
      return told.join("");
    },
    later = (ms) => (it.pass(ms), seen());
  draws();
  for (const own of views.views.values()) text(own.entity);
  it.turn = 1;
  assert.equal(draws(), "");
  assert.equal(later(60), "c", "one that can't say whether it has news comes as ever");
  assert.equal(later(120), "");
  it.turn = 2;
  news.b = "2";
  draws();
  assert.equal(later(180), "bc", "news comes as ever, and another draw of the page has the others wait on");
  assert.equal(later(180), "a", "once it's quiet it comes too, so nothing on it stays old");
  assert.equal(text(views.views.get("a").entity), "a 2");
  assert.equal(later(600), "", "and once");
  views.views.get("a").motion.over.add("a button");
  assert.equal(draws(), "a", "the one you're at never waits");
  views.views.get("a").motion.over.clear();
  later(600);
  let waited = 0;
  for (; waited < 6000; waited += 120) {
    draws();
    if (later(120).includes("a")) break;
  }
  assert.ok(waited > 1000 && waited < 2500, `${waited} ms while the page draws all the time`);
});

test("a part that rests while the page scrolls is drawn again once, as that's over, and a pressed one at once", () => {
  const it = list([]),
    { views } = it,
    drawn = (rests) => {
      it.told.length = 0;
      views.drawing(it.cx, () => {
        const t = Object.assign(Object.create(theme()), it.motion.on(theme(), it.cx));
        const { turn } = it;
        return views.part(t, "a", () => div().child(`now ${turn}`), div(), { rests });
      });
      it.pass(0);
      return seen();
    },
    seen = () => {
      const told = it.told.splice(0);
      if (told.includes("a")) text(views.views.get("a").entity);
      return told.join("");
    };
  drawn(false);
  text(views.views.get("a").entity);
  assert.equal(drawn(false), "a", "at rest it's drawn with the page");
  for (it.turn = 1; it.turn < 8; it.turn++) {
    assert.equal(drawn(true), "");
    it.pass(50);
    assert.equal(seen(), "");
  }
  it.pass(400);
  assert.equal(seen(), "a");
  assert.equal(text(views.views.get("a").entity), "now 7", "with what the page had last");
  it.pass(3000);
  assert.equal(seen(), "", "and once");
  views.pressed.add("a");
  assert.equal(drawn(true), "a");
});

// A before and an after, one over the other, is a part that rests while its page scrolls (pairs.js).
for (const what of ["another in its place after a save", "a new size, whose first draw was cut off"])
  test(`a pair that rests is drawn at once with ${what}`, async () => {
    const { Pairs } = await loadMod("../shared/pairs.js"),
      it = list([]),
      pairs = new Pairs(() => {}),
      size = { width: 1600, height: 800 };
    let src = "old",
      wide = 400,
      scrolls = false;
    pairs.scrolls = () => scrolls;
    const drawn = (isCut = false) => {
      it.told.length = 0;
      const draw = () =>
        pairs.views.drawing(it.cx, () => {
          pairs
            .parts(Object.assign(Object.create(theme()), it.motion.on(theme(), it.cx)), {
              doc: { key: "d", blocks: [{ src: `${src}-a.png` }, { src: `${src}-b.png` }] },
              group: { first: 0, all: [0, 1], names: new Map([[0, `d|0|${src}`]]), sides: ["Before", "After"] },
              column: 700,
              room: { wide: wide + 2, out: 0, high: 202, shown: { wide, high: 200 } },
              picture: (i) => ({ path: `${src}-${i}.png`, size }),
              came: () => true,
              away: false,
              framed: (_t, el) => el,
              pinned: (_t, el) => el,
              words: () => ({}),
            })
            .stage();
          if (isCut) throw new Error("cut off");
        });
      if (isCut) assert.throws(draw, /cut off/);
      else draw();
      it.pass(0);
      const told = it.told.length;
      if (told) text(pairs.views.views.get("d|0").entity);
      return told;
    };
    drawn();
    text(pairs.views.views.get("d|0").entity);
    drawn();
    scrolls = true;
    assert.equal(drawn(), 0, "it rests");
    if (what.startsWith("another")) src = "new";
    else {
      wide = 200;
      drawn(true);
    }
    assert.equal(drawn(), 1);
    assert.equal(drawn(), 0, "and rests again");
  });

test("only a part that says its news waits, and one you pressed has its turn though the first draw had no time for it", () => {
  const it = list(["a", "b"]),
    { views } = it;
  let turn = 0;
  const draws = (left = []) => {
    turn++;
    for (const own of views.views.values()) own.motion.took = 8;
    views.drawing(
      it.cx,
      () => {
        const t = Object.assign(Object.create(theme()), it.motion.on(theme(), it.cx));
        return div()
          .children(
            it.ids.map((id) =>
              left.includes(id) ? views.still(id) : views.row(t, id, () => div().child(`${id} ${turn}`), { news: "1" }),
            ),
          )
          .child(views.part(t, "animals", () => div().child(`${turn}`), div()));
      },
      { as: "wide" },
    );
    it.pass(0);
  };
  const seen = () => {
    const told = it.told.splice(0).filter((id) => views.views.has(id));
    for (const id of told) text(views.views.get(id).entity);
    return told.join();
  };
  draws();
  for (const own of views.views.values()) text(own.entity);
  it.told.length = 0;
  draws();
  it.pass(60);
  assert.equal(seen(), "animals");
  it.pass(600);
  seen();
  views.pressed.add("b");
  draws(["b"]);
  it.told.length = 0;
  draws(["a"]);
  assert.equal(seen(), "b");
});

test("parts a page draws something over come together, right after the one under the pointer or with it", () => {
  const it = list(["a", "b", "c", "d"]),
    parts = (together) => {
      it.told.length = 0;
      for (const own of it.views.views.values()) own.motion.took = 8;
      it.draw({ as: "wide", together });
      it.pass(0);
      return it.told.splice(0).join("");
    };
  parts();
  assert.equal(parts(["b", "d"]), "bd");
  it.pass(180);
  it.views.views.get("c").motion.over.add("a button");
  assert.equal(parts(["b", "d"]), "cbd");
  it.pass(180);
  assert.equal(parts(), "c", "only for that draw, and the pointer is on this one");
  it.pass(180);
  // Another draw before they're told takes nothing back.
  it.told.length = 0;
  for (const own of it.views.views.values()) own.motion.took = 8;
  it.draw({ as: "wide", together: ["b", "d"] });
  it.draw({ as: "wide" });
  it.pass(0);
  assert.match(it.told.splice(0).join(""), /^cbd/);
});

test("parts left for the next draw in another size, as time ran out, still come at once there", () => {
  const it = list(["a", "b", "c", "d"]),
    { views } = it,
    parts = (as, left = []) => {
      it.told.length = 0;
      for (const own of views.views.values()) own.motion.took = 8;
      views.drawing(
        it.cx,
        () => {
          const t = Object.assign(Object.create(theme()), it.motion.on(theme(), it.cx));
          return div().children(
            it.ids.map((id) => (left.includes(id) ? views.still(id) : views.row(t, id, () => div().child(id)))),
          );
        },
        { as },
      );
      it.pass(0);
      return it.told.splice(0).join("");
    };
  parts("wide");
  it.pass(180);
  for (const own of views.views.values()) text(own.entity); // Drawn, as each is by now.
  assert.equal(parts("narrow", ["b", "c", "d"]), "a");
  assert.equal(parts("narrow", ["a"]), "bcd");
  assert.equal(parts("narrow"), "abcd", "the last of that round");
  assert.equal(parts("narrow"), "");
});

test("they come a few at a time too when a session just changed and Herdr had the page draw by itself", (t) => {
  t.after(() => delete globalThis.tcLists.saidAt);
  const it = list(["a", "b", "c", "d"]);
  it.draw();
  it.pass(0);
  const again = () => {
    it.told.length = 0;
    for (const own of it.views.views.values()) own.motion.took = 8;
    it.draw();
    it.pass(0);
    return it.told.splice(0).join("");
  };
  globalThis.tcLists.saidAt = Date.now() - 1000;
  assert.equal(again(), "abcd", "that was a while ago");
  globalThis.tcLists.saidAt = Date.now();
  assert.equal(again(), "a");
  it.pass(60);
  assert.equal(it.told.splice(0).join(""), "b");
  it.pass(120);
  assert.equal(it.told.splice(0).join(""), "cd");
});

test("rows that changed while the list was away all draw at once as it's back, or the later ones would show their old words", (t) => {
  t.after(() => delete globalThis.tcLists.saidAt);
  host.reset({});
  const views = new RowViews(),
    waits = [],
    told = [],
    ids = ["a", "b", "c", "d"],
    cx = {
      new: (View, props) => nested(View, props, cx),
      notify: (one) => one && told.push(one),
      spawn() {},
      timer: { after: (_ms, fn) => waits.push(fn) },
    },
    draw = (word) => {
      const at = new Motion().on(theme(), cx);
      views.drawing(cx, () =>
        div().children(ids.map((id) => views.row(at, id, () => div().child(word), { look: word, tall: 40 }))),
      );
      for (const fn of waits.splice(0, 1)) fn(cx);
    };
  draw("old");
  draw("old");
  for (const own of views.views.values()) {
    text(own.entity); // Drawn, as each is by now.
    own.motion.took = 8;
  }
  views.away(cx);
  waits.length = told.length = 0;
  globalThis.tcLists.saidAt = Date.now();
  draw("new");
  assert.equal(new Set(told).size, 4);
});

test("rows drawn again for news come a few at a time, and all at once for a press", () => {
  const it = list(["a", "b", "c", "d"]),
    { motion } = it,
    takes = { a: 8, b: 6, c: 8, d: 2 };
  it.draw(); // Each has its view by now.
  it.pass(0);
  const again = (forNews) => {
    it.told.length = 0;
    for (const [id, own] of it.views.views) own.motion.took = takes[id];
    it.draw();
    motion.forNews = forNews;
  };
  const all = () => it.told.splice(0).join("");
  again(false);
  it.pass(0);
  assert.equal(all(), "abcd");
  again(true);
  it.pass(0);
  assert.equal(all(), "ab");
  it.pass(59);
  assert.equal(all(), "");
  it.pass(1);
  assert.equal(all(), "cd");
  // A press in between has them all, and the ones that waited aren't drawn twice.
  again(true);
  it.pass(0);
  assert.equal(all(), "ab");
  it.draw();
  motion.forNews = false;
  it.pass(0);
  assert.equal(all(), "abcd");
  for (const own of it.views.views.values()) own.shown = own.told;
  it.pass(1000);
  assert.equal(all(), "");
});
