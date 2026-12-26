// A question's answers on its card, one row each, which you press to pick and then Send, and under them the box for your own words
// (home-words.js), alone the answer or a note on what you picked. The sidebar keeps and sends them, as it does what's
// pressed in the Inbox, so an answer has one way out whatever it was pressed on (shared/home-data.js).

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { sendWords, solidButton } from "./shared/buttons.js";
import { pressedOn } from "./shared/meant.js";
import { wordsBox } from "./shared/own-words.js";
import { LETTER, letterBox } from "./shared/choice-letter.js";
import { count } from "./shared/format.js";
import { chatAt } from "./shared/deliver.js";
import { HOME_ANSWERS, PRESS_SHOWS, SEND_SHOWS } from "./shared/home-data.js";
import { REASON_LINES } from "./shared/decision.js";
import { linesOf, textPx, wordLines } from "./shared/lines.js";
import { TEXT, lookOf, mix, nested } from "./shared/look.js";
import { withSign } from "./shared/notice.js";
import { NO_FILL, PICK, lights } from "./shared/motion.js";
import { goingTo, iconPx, namedLines } from "./shared/session-line.js";
import { tell, told } from "./shared/tell.js";
import { tipOn } from "./shared/tip.js";
import { nextAt } from "./shared/written-down.js";
import { edgeRed } from "./glow.js";

const ROW = 38,
  // Where the reason has no room beside the answer, it goes under it, on lines of its own. A long answer has up to MOST lines.
  TALL = 54,
  GAP = 6,
  PAD = 9,
  LINE = 18;
const MOST = 4;
// How much wider an answer is than the regular weight that textPx measures.
const MEDIUM = 1.06;
const TAG = "Recommended",
  TAG_PX = Math.ceil(textPx(TAG, TEXT));
// The least of an answer that's worth reading beside what's at its end.
const LEAST = 150;
const sendPx = (words) => Math.ceil(textPx(words, TEXT) * 1.05) + 26;
// A name longer than this is in the button's tooltip alone.
const WHO = 170;

// On a card whose answer the sidebar didn't take: it goes by its own words, so one asked or answered in others by then stays.
const NOT_TAKEN = "This changed just now, so nothing was sent. Look again, then press Send.",
  NOT_HEARD = "The sidebar didn’t answer, so nothing was sent. Press Send again.",
  HEARD_MS = 5000, // How long the sidebar can take to say that it took one, on a busy computer.
  SAID_MS = 20_000;

// What was pressed here shows at once, and stays what the row shows until the sidebar has said the same, or for PRESS_SHOWS. A Send shows for
// as long as the sidebar hasn't looked at it, up to SEND_SHOWS, and one that it looked at and didn't take is said until the next press.
export class Pressed {
  constructor() {
    this.now = new Map();
    this.last = null;
  }
  // `answer` as home-data.js has it, with what was pressed on it since. `key` is what the page knows it by, which stays as HQ words it anew.
  on(id, answer, key = null) {
    const one = this.now.get(id);
    if (one?.send || (!one && key)) return this.sent(id, answer, key);
    if (!one) return { ...answer, sending: false };
    if (Date.now() - one.at > PRESS_SHOWS || answer.picked === one.letter) {
      this.now.delete(id);
      return { ...answer, sending: false };
    }
    return { ...answer, picked: one.letter, sending: false };
  }
  // The same for a Send, on this one or on the same one in the words it had then.
  sent(id, answer, key) {
    const was = this.now.has(id) ? id : [...this.now].find(([, one]) => one.send && one.key === key)?.[0],
      one = this.now.get(was),
      as = { ...answer, sending: false };
    if (!one) return as;
    const now = Date.now(),
      past = now - one.at,
      waits = (told(HOME_ANSWERS) ?? []).some((press) => press.id === was && press.at === one.at);
    if (!waits) one.heard ??= now;
    if (answer.busy) one.took = true;
    if ((one.took && past > PRESS_SHOWS) || past > SAID_MS) {
      this.now.delete(was);
      return as;
    }
    // The sidebar takes one from a page that goes on however late, so nothing is said of that while it waits.
    if (one.took || (waits ? one.late || past <= SEND_SHOWS : now - one.heard <= HEARD_MS))
      return was === id ? { ...answer, picked: one.letter, sending: true } : as;
    return { ...as, failed: answer.failed ?? (waits ? NOT_HEARD : NOT_TAKEN) };
  }
  // One was dealt with here, by its answer or its button.
  did(id) {
    this.last = id;
  }
  // Whether its Send was pressed here a moment ago, till it's known whether that took.
  isSending(id) {
    const one = this.now.get(id);
    return Boolean(one?.send) && Date.now() - one.at <= PRESS_SHOWS;
  }
  // Whether what's on its way out went from here.
  wentHere(id) {
    return this.last === id;
  }
  // `late` for a page that goes on with the press (home-data.js).
  // `words` are those on screen in its box (home-words.js), which hands them over first, so what goes is what you see.
  press(id, answer, letter, send, cx, late = false, words = null, key = null) {
    if (send) this.did(id);
    const one = { letter, send, at: nextAt(), ...(late && { late }) },
      name = answer.options.find((option) => option.letter === letter)?.name ?? null;
    this.now.set(id, { ...one, key });
    // Quiet, since it's for the Inbox, which looks for it. As news it had Home draw itself for its own press.
    // Who it's for is who's there now, and the sidebar can take a while to get to it.
    const pressed = {
      id,
      name,
      note: words ?? answer.note,
      ...one,
      ...(send && answer.at && { chat: chatAt(answer.at) }),
    };
    tell(HOME_ANSWERS, [...(told(HOME_ANSWERS) ?? []), pressed], { quiet: true });
    cx.notify();
    cx.timer.after(PRESS_SHOWS + 20, (cx) => cx.notify()); // It didn't take, so the row is as it was.
    if (send)
      for (const ms of [2 * PRESS_SHOWS, HEARD_MS, SEND_SHOWS, 2 * HEARD_MS])
        cx.timer.after(ms + 40, (cx) => cx.notify());
  }
}

// `answer` is one of Pressed's, `room` how wide the rows are, and `press(letter, send, cx)` what a press does, or null while none counts.
// `done` is once the answer went, when nothing in the card is red any more, and `shows(letter, room)` the picture under an answer, or null.
// `sends` is false on a question's own page, where one Send stands under them all, and they look as a doc's choices do, with no red.
// `box` is where your own words go, or null where they're only shown, and `redraw` draws what this is in.
export function answerRows(
  t,
  name,
  answer,
  room,
  press,
  { done = false, shows = (_letter, _room) => null, sends = true, box = null, redraw = (cx) => cx.notify() } = {},
) {
  const { options, picked, note, words: typed, to, at, app, failed, busy, sending, comments = 0 } = answer,
    { corner, card, line } = lookOf(t),
    fill = done ? NO_FILL : sends ? mix(t.background, t.needs, 0.03) : card,
    inner = room - 2 * PAD - 2 - LETTER.box - 10 - 12,
    named = sendPx(`Send to ${to}`) + iconPx(app),
    names = textPx(to, TEXT) <= WHO && inner - named >= LEAST,
    plain = !sends ? TAG_PX : names ? named : sendPx("Send"),
    // In a narrow pane "Recommended" goes under the answer.
    slim = inner - Math.max(TAG_PX, plain) < LEAST;
  // As much room whether it's picked or not, so a press moves nothing.
  const most = inner - (slim ? plain : Math.max(TAG_PX, plain));
  return v_flex()
    .id(`${name}-answers`)
    .gap(GAP)
    .children(
      options.map(({ letter, name: says, why, gives, recommended }) => {
        const id = `${name}-answer-${letter}`,
          on = picked === letter,
          px = Math.ceil(textPx(says, TEXT) * MEDIUM),
          reason = [why, gives].filter(Boolean).join(" "),
          beside = Boolean(reason) && !slim && textPx(reason, TEXT) <= most - px - 10,
          both = px > most ? wordLines(says, TEXT, most / MEDIUM, MOST) : [says],
          // As many of its lines as the Inbox has. Only a longer one has a tooltip, beside the list, so it covers nothing you weigh it against, or
          // with no room there under it, clear of the question.
          under = beside ? linesOf("", "", TEXT, most) : linesOf(why ?? "", gives || "", TEXT, most, REASON_LINES),
          tagged = slim && recommended,
          lines = both.length + under.first.length + under.second.length + (tagged ? 1 : 0),
          tall = lines > 1,
          whole = both.join(" ") === says && !under.cut;
        const words = (el, words, color) => el.truncate().text_color(color).child(words),
          high = tall ? TALL + (lines - 2) * LINE : ROW,
          its = shows(letter, room - 2 * PAD - 2);
        return v_flex()
          .id(id)
          .rounded(corner)
          .border_1()
          .border_color(on ? `${t.foreground}90` : done ? t.border : sends ? edgeRed(t) : line)
          .bg(fill)
          .when(Boolean(press), (el) => el.map(lights(t, id, { radius: corner - 1, color: on ? NO_FILL : t.hover })))
          .relative()
          .child(
            div()
              .id(`${id}-picked`)
              .absolute()
              .top(0)
              .left(0)
              .right(0)
              .bottom(0)
              .rounded(corner - 1)
              .bg(t.selected)
              .opacity(on ? 1 : 0)
              .transition("opacity", PICK),
          )
          .map(
            tipOn(t, `${id}-picked`, whole ? null : { title: says, under: [why, gives] }, { aside: true, below: true }),
          )
          .on_click((e, cx) => {
            cx.stop_propagation();
            pressedOn(e, `${name}-send`); // Its Send comes up right here.
            press?.(on ? null : letter, false, cx);
          })
          .when(Boolean(press), (el) => el.cursor_pointer())
          .child(
            h_flex()
              .h(high - 2) // Its edge is outside this.
              .px(PAD)
              .gap(10)
              .items_center()
              .child(letterBox(t, id, letter, on))
              .child(
                (tall ? v_flex() : h_flex().gap(10))
                  .flex_1()
                  .min_w(0)
                  .line_height(`${LINE}px`)
                  .children(
                    both.map((line) =>
                      words(beside ? div().flex_none() : div().w_full().min_w(0), line, t.foreground).font_medium(),
                    ),
                  )
                  .when(tagged, (el) => el.child(words(div(), TAG, t.muted)))
                  .when(beside, (el) => el.child(words(div().flex_1().min_w(0), reason, t.muted)))
                  .children(under.first.map((line) => words(div(), line, t.muted)))
                  .children(under.second.map((line) => words(div(), line, lookOf(t).faint))),
              )
              .when(on && sends, (el) =>
                el.child(
                  solidButton(
                    `${name}-send`,
                    names ? sendWords(t, to, !(busy || sending), app) : "Send",
                    t,
                    (cx) => press?.(letter, true, cx),
                    busy || sending || !press,
                    false,
                    nested(corner, 4),
                  )
                    .mr(-4)
                    .map(tipOn(t, `${name}-send`, names ? null : `To ${to}`)),
                ),
              )
              .when(!(on && sends) && recommended && !slim, (el) =>
                el.child(div().flex_none().text_color(t.muted).child(TAG)),
              ),
          )
          .children(its ? [div().px(PAD).pb(PAD).child(its)] : []);
      }),
    )
    .child(
      wordsBox(t, name, press ? box : null, {
        answer: { pick: picked, note: typed ?? note },
        hasChoices: options.length > 0,
        padX: PAD,
        padY: (ROW - 2 - LINE) / 2,
        gap: 10,
        line: LINE,
        mark: LETTER.box,
        redraw,
        // Words alone go from here, and a note with its pick. Its room is there from the start, so Send moves no words as it comes.
        end:
          !sends || picked
            ? null
            : h_flex()
                .h(LINE)
                .min_w(plain - 4)
                .mr(-4)
                .flex_none()
                .self_end()
                .justify_end()
                .children(
                  note
                    ? [
                        solidButton(
                          `${name}-send`,
                          names ? sendWords(t, to, !(busy || sending), app) : "Send",
                          t,
                          (cx) => press?.(null, true, cx),
                          busy || sending || !press,
                          false,
                          nested(corner, 4),
                        ).map(tipOn(t, `${name}-send`, names ? null : `To ${to}`)),
                      ]
                    : [],
                ),
      }),
    )
    .when(comments > 0, (el) =>
      el.child(
        div()
          .text_color(t.muted)
          .child(`Goes with your ${count(comments, "comment")} on its doc`),
      ),
    )
    .when(Boolean(failed), (el) =>
      el.child(
        div()
          .text_color(t.foreground)
          .child(withSign(t, namedLines(t, failed, [goingTo(`${name}-failed`, to, at)]))),
      ),
    );
}
