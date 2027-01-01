// What's too small to judge at its own size, each in a box `w` by `h` that zoom.js places and kitchen-sink.mjs draws four times as big.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { CLAUDE, STEPS } from "./made-up.js";
import { meter } from "./side/meters.js";
import { drawAnimal } from "./shared/animals.js";
import { harnessIcon } from "./shared/app-icon.js";
import { sendWords, solidButton, switcher, textButton } from "./shared/buttons.js";
import { changeSwitch } from "./shared/changed.js";
import { letterBox, SMALL_LETTER } from "./shared/choice-letter.js";
import { colorSquare } from "./shared/color-square.js";
import { bead } from "./shared/finish.js";
import { HOLIDAYS } from "./shared/holidays.js";
import { ICON } from "./shared/look.js";
import { rowAnimal, workOver } from "./shared/plays.js";
import { programMark } from "./shared/program-mark.js";
import { copyMark } from "./shared/select.js";
import { named } from "./shared/session-line.js";
import { STATUS_PX, stepLine } from "./shared/steps-view.js";
import { WORK_STATES, stateMark, stepState } from "./shared/work-states.js";
import { HQ_ANIMAL, LOOKS, breedOf } from "./shared/agent-animals.js";

const none = () => {};
const one = (says, w, h, draw) => ({ says, w, h, draw });
const icon = (name, color = "foreground") =>
  one(name.split("/").pop(), 20, 20, (t) => svg(`mods/${name}.svg`).size(ICON).text_color(t[color]));

const stood = (says, thing, pose, today = null) =>
  one(says, 40, 44, () =>
    div()
      .size(30)
      .mt(10)
      .child(drawAnimal(thing, pose, 30, today)),
  );
export const SMALL_THINGS = {
  "Colors in code": [
    ["Red", "#fb2c36ff"],
    ["White", "#ffffffff"],
    ["Black", "#000000ff"],
    ["See-through", "#0f62fe33"],
  ].map(([says, color]) => one(says, 20, 20, (t) => colorSquare(t, color))),
  Steps: [
    ...STEPS.map(([says, steps, status, wrong], i) =>
      one(says, STATUS_PX + 6, 18, (t) => stepLine(t, `z${i}`, steps, stepState(status, wrong), STATUS_PX)),
    ),
  ],
  Buttons: [
    one("Send, with an icon", 172, 34, (t) =>
      solidButton("z-send", sendWords(t, "nav-flicker", true, CLAUDE), t, none),
    ),
    one("Pressed", 80, 34, (t, v) => {
      Object.assign(v.motion.key("z-solid@down"), { x: 20, w: 72, lit: true, down: true });
      return solidButton("z-solid@down", "Answer", t, none);
    }),
    one("Ends work", 80, 34, (t) => solidButton("z-ends", "Close", t, none, false, true)),
    one("With an icon", 90, 34, (t) => textButton("z-text", "Reload", t, none, "mods/tc-files/refresh-cw.svg")),
    one("Switch", 118, 34, (t) =>
      switcher(
        "z-two",
        [
          { id: "a", label: "Cards" },
          { id: "b", label: "Steps" },
        ],
        "a",
        t,
        none,
      ),
    ),
    one("Session in words", 160, 24, (t) =>
      h_flex()
        .line_height("18px") // As every panel draws it. By itself a line is a part of a pixel taller, and the icon falls on the next one.
        .children(named(t, "Send to nav-flicker", [{ name: "nav-flicker", app: CLAUDE }])),
    ),
  ],
  Marks: [
    ...WORK_STATES.map(({ id, name }) => one(name, 20, 20, (t) => stateMark(t, id, true))),
    one("Finished", 28, 28, (t) =>
      div()
        .relative()
        .size(20)
        .child(bead(t, "z-bead", "before", 10, 10)),
    ),
    one("Meter", 28, 28, (t) => meter(t, { id: "z", icon: "mods/tc-side/chip.svg", high: 85 }, 62)),
    one("Letter", 24, 24, (t) => letterBox(t, "z-a", "a", true)),
    one("Letter, small", 24, 24, (t) => letterBox(t, "z-b", "b", false, SMALL_LETTER)),
    one("Changes", 100, 28, (t) => changeSwitch(t, "z-changes", 16, true, none)),
    one("Changes, hidden", 100, 28, (t) => changeSwitch(t, "z-changes-off", 16, false, none)),
    one("Changes, small", 60, 28, (t) => changeSwitch(t, "z-changes-small", 16, true, none, { form: "number" })),
    one("Copy", 28, 28, (t) => h_flex().children(copyMark(t, "z-copy", ""))),
  ],
  // Every one of them, so two that look alike at this size show.
  Characters: [...LOOKS.map((thing) => [breedOf(thing), CLAUDE, thing]), ["HQ", CLAUDE, HQ_ANIMAL]].map(
    ([says, app, animal]) => one(says, 20, 20, (t) => programMark({ ...app, animal }, ICON, t.foreground)),
  ),
  "Agent rows": [
    ["Working", "working"],
    ["Waiting", "waiting"],
    ["Asleep", "waiting", true],
    ["Finished", "done"],
    ["Went wrong", "wrong"],
    ["Needs you", "blocked"],
  ].map(([says, state, sleeps = false]) =>
    one(says, 24, 24, (t) => {
      const dog = { ...CLAUDE, animal: "dog" },
        agent = { state, sleeps };
      return div()
        .relative()
        .child(rowAnimal(t, dog, agent, null, null, true))
        .children([workOver(dog, agent, says, { left: 0, top: 0 })].filter(Boolean));
    }),
  ),
  // And as large as on Home and the hills, each on the square it stands in, and one of them in all it does.
  Animals: LOOKS.map((thing) => stood(breedOf(thing), thing, "stands")),
  "Animals at work": [
    ...LOOKS.map((thing) => stood(breedOf(thing), thing, "works")),
    stood("Waits", "lion", "sits"),
    stood("Done", "lion", "rests"),
    stood("Went wrong", "lion", "stuck"),
    stood("Asleep", "lion", "nap"),
    stood("One eye open", "lion", "peek"),
    stood("Needs you", "lion", "faces"),
    stood("On Halloween", "lion", "stands", { is: "ghost" }),
    stood(
      "At Christmas",
      "lion",
      "stands",
      HOLIDAYS.find(({ name }) => name === "Christmas"),
    ),
  ],
  HQ: ["stands", "right", "left", "up"].map((pose) =>
    one(`HQ ${pose}`, 56, 60, () =>
      div()
        .size(36)
        .mt(20)
        .ml(6)
        .child(drawAnimal(HQ_ANIMAL, pose, 36)),
    ),
  ),
  Icons: [
    one("Claude", 20, 20, (t) => h_flex().children(harnessIcon(t, "z-app", CLAUDE, true))),
    icon("tc-docs/check", "finished"),
    icon("tc-docs/x"),
    icon("tc-docs/arrow-right"),
    icon("tc-docs/message-square"),
    icon("tc-docs/message-square-fill", "unread"),
    icon("tc-docs/maximize-2"),
    icon("tc-side/triangle-alert", "wrong"),
  ],
};
