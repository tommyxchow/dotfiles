import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, nested, text } from "../test/fake-host.mjs";

const { RowViews, onView } = await loadMod("../shared/row-views.js"),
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
    ids,
    inList,
    cards,
    views,
    told,
    drew,
    draw: () =>
      views.drawing(cx, () => {
        const t = Object.assign(Object.create(theme()), motion.on(theme(), cx));
        return div().children(
          it.ids.map((id) => (it.inList.includes(id) ? row(t, id) : views.row(t, id, (t) => row(t, id)))),
        );
      }),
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
});
