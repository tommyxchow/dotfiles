// A question's answers on its card, one row each, which you press to pick and then Send, and under them the box for your own words
// (home-words.js), alone the answer or a note on what you picked. The sidebar keeps and sends them, as it does what's
// pressed in the Inbox, so an answer has one way out whatever it was pressed on (shared/home-data.js).

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { BUSY, SOLID_MIN, sendWords, solidButton } from "./shared/buttons.js";
import { pressedOn } from "./shared/meant.js";
import { fieldSend, wordsBox } from "./shared/own-words.js";
import { LETTER, SMALL_LETTER, letterAt, letterBox, optionRow } from "./shared/choice-letter.js";
import { choiceLines, RECOMMENDED } from "./shared/choice-row.js";
import { count } from "./shared/format.js";
import { chatAt } from "./shared/deliver.js";
import { HOME_ANSWERS, PRESS_SHOWS, SEND_SHOWS, cardOf, homeCards, homePicks } from "./shared/home-data.js";
import { REASON_LINES } from "./shared/decision.js";
import { linesOf, textPx, wordLines } from "./shared/lines.js";
import { distance, TEXT, lookOf, nested, typeSize, textStyle } from "./shared/look.js";
import { withSign } from "./shared/notice.js";
import { NO_FILL } from "./shared/motion.js";
import { goingTo, iconPx, namedLines } from "./shared/session-line.js";
import { tell, told } from "./shared/tell.js";
import { tipOn } from "./shared/tip.js";
import { nextAt } from "./shared/written-down.js";

const ROW = 38,
  GAP = 6,
  PAD = 9,
  LINE = 18;
const MOST = 4;
// How much wider an answer is than the regular weight that textPx measures.
const MEDIUM = 1.06;
const tagPx = () => textPx(RECOMMENDED, TEXT),
  TAG_GAP = 8; // Between a name and "Recommended" after it.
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
  press(id, answer, letter, send, cx, late = false, words = null, key = null, shown = null) {
    if (send) this.did(id);
    const one = { letter, send, at: nextAt(), ...(late && { late }) },
      name = answer.options.find((option) => option.letter === letter)?.name ?? null;
    // Quiet, since it's for the Inbox, which looks for it. As news it had Home draw itself for its own press.
    // Who it's for is who's there now, and the sidebar can take a while to get to it.
    const pressed = {
      id,
      name,
      note: words ?? answer.note,
      ...one,
      ...(send && answer.at && { chat: chatAt(answer.at) }),
      ...(send && { ways: answer.ways }), // The comments its card said go along, and no others.
    };
    // Follow only this page's own unacknowledged picks. A Send keeps its pick alive even if
    // the sidebar takes several frames to reach it behind other windows' presses.
    const queue = told(HOME_ANSWERS) ?? [],
      last = this.now.get(id),
      previous = last && !last.send && queue.find((press) => press.at === last.at && press.id === id),
      prior = previous && homeCards.get(previous),
      card = cardOf(answer),
      same = prior && prior.card === card,
      shownPick = shown ? shown.picked : answer.picked,
      over = same && previous.letter === shownPick ? prior.over : shownPick;
    if (send && same && previous.letter === letter) prior.confirmed = pressed;
    homeCards.set(pressed, {
      card,
      over,
      since: homePicks.get(id)?.picked,
    });
    this.now.set(id, { ...one, key });
    tell(HOME_ANSWERS, [...queue, pressed], { quiet: true });
    cx.notify();
    cx.timer.after(PRESS_SHOWS + 20, (cx) => cx.notify()); // It didn't take, so the row is as it was.
    if (send)
      for (const ms of [2 * PRESS_SHOWS, HEARD_MS, SEND_SHOWS, 2 * HEARD_MS])
        cx.timer.after(ms + 40, (cx) => cx.notify());
  }
}

// `answer` is one of Pressed's, `room` how wide the rows are, and `press(letter, send, cx)` what a press does, or null while none counts.
// `done` is once the answer went, when nothing in the card is red any more, and `shows(letter, room)` the picture under an answer, or null.
// `onward` gives the question's id, its bar's Send and where it leads on a question's own page, and whether that was pressed with no answer (`lacks`).
// `box` is where your own words go, or null where they're only shown, and `redraw` draws what this is in.
export function answerRows(
  t,
  name,
  answer,
  room,
  press,
  { done = false, shows = (_letter, _room) => null, onward = null, box = null, redraw = (cx) => cx.notify() } = {},
) {
  const { options, picked, note, words: typed, to, at, app, failed, busy, sending, comments = 0 } = answer,
    sends = !onward,
    { corner, card } = lookOf(t),
    size = onward ? typeSize.body : TEXT,
    high = onward ? 24 : LINE,
    pad = onward ? 14 : PAD + 1,
    mark = onward ? LETTER : SMALL_LETTER,
    inner = room - 2 * pad - mark.box - 10,
    named = sendPx(`Send to ${to}`) + iconPx(app),
    names = textPx(to, TEXT) <= WHO && inner - named - 6 >= LEAST,
    button = Math.max(SOLID_MIN, names ? named : sendPx("Send"));
  // As much room whether it's picked or not, so a press moves nothing.
  const most = sends ? inner - button - 6 : inner; // The 10px gap, less the 4px the button reaches into the padding.
  return v_flex()
    .id(`${name}-answers`)
    .gap(GAP)
    .children(
      options.map(({ letter, name: says, why, gives, recommended }) => {
        const id = `${name}-answer-${letter}`,
          on = picked === letter,
          px = Math.ceil(textPx(says, size) * MEDIUM),
          both = px > most ? wordLines(says, size, most / MEDIUM, MOST) : [says],
          // As many of its lines as the Inbox has. Only a longer one has a tooltip, beside the list, so it covers nothing you weigh it against, or
          // with no room there under it, clear of the question.
          under = linesOf(why ?? "", gives || "", size, most, onward ? Infinity : REASON_LINES),
          below = recommended && Math.ceil(textPx(both.at(-1), size) * MEDIUM) + tagPx() + TAG_GAP > most,
          whole = both.join(" ") === says && !under.cut;
        const words = (words, color) => div().truncate().text_color(color).child(words),
          its = shows(letter, room - 2 * pad);
        const lines = choiceLines(
          {
            names: both.map((line) => words(line, t.foreground).map(textStyle.label)),
            tag: recommended ? words(RECOMMENDED, t.muted).text_size(TEXT).flex_none() : null,
            below,
            reasons: [
              ...under.first.map((line) => words(line, t.muted)),
              ...under.second.map((line) => words(line, lookOf(t).faint)),
            ],
          },
          (name, tag) => h_flex().gap(TAG_GAP).items_start().child(name.min_w(0)).child(tag),
        );
        return optionRow(t, id, { on, open: Boolean(press), face: done ? NO_FILL : card })
          .when(!its, (el) => el.h(lines.length * high + (onward ? 24 : ROW - LINE)))
          .flex_col()
          .items_stretch()
          .map(
            tipOn(t, `${id}-picked`, whole ? null : { title: says, under: [why, gives] }, { aside: true, below: true }),
          )
          .on_click((e, cx) => {
            cx.stop_propagation();
            pressedOn(e, `${name}-send`); // Its Send comes up right here.
            press?.(on ? null : letter, false, cx);
          })
          .child(
            h_flex()
              .px(pad)
              .py(onward ? 12 : (ROW - LINE) / 2)
              .gap(distance.next)
              .items_start()
              .child(letterAt(high, letterBox(t, id, letter, on, mark)))
              .child(v_flex().flex_1().min_w(0).text_size(size).line_height(`${high}px`).children(lines))
              .when(sends, (el) =>
                el.child(
                  h_flex()
                    .w(button)
                    .mr(-4) // Send is 4 from the box at all its sides.
                    .flex_none()
                    .h(high)
                    .items_center()
                    .justify_end()
                    .when(on, (e) =>
                      e.child(
                        solidButton(
                          `${name}-send`,
                          names ? sendWords(t, to, true, app) : "Send",
                          t,
                          (cx) => press?.(letter, true, cx),
                          busy || sending ? BUSY : !press,
                          false,
                          nested(corner, 4),
                        ).map(tipOn(t, `${name}-send`, names ? null : `To ${to}`)),
                      ),
                    ),
                ),
              ),
          )
          .children(its ? [div().px(PAD).pb(PAD).child(its)] : []);
      }),
    )
    .child(
      wordsBox(t, name, press ? box : null, {
        answer: { pick: picked, note: typed ?? note },
        hasChoices: options.length > 0,
        lacks: Boolean(onward?.lacks),
        padX: pad - 1,
        padY: (ROW - 2 - LINE) / 2,
        gap: 10,
        line: LINE,
        mark: mark.box,
        redraw,
        // Words alone go from here, and a note with its pick. Its room is there from the start, so Send moves no words as it comes.
        end: picked
          ? null
          : fieldSend(
              t,
              `${name}-send`,
              LINE,
              pad - 1,
              note ? (onward?.send ?? ((cx) => press?.(null, true, cx))) : null,
              onward?.next ? `Send to ${to}, then open “${onward.next.title}”` : `Send to ${to}`,
              busy || sending || !press,
              onward?.id ?? name,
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
