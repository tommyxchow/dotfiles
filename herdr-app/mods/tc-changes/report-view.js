// The report on a pull request, in Reader: what it means for whoever uses the thing, how risky it is and why, and a map of its parts, all on one screen. A session
// writes it to a file (the tldr skill's report.md), and shared/report-file.js checks that against git before any of it shows. The pull request's own page has the
// press that opens it, or that has one written, and Reader draws both as items of its page. None is written before you press, since it spends tokens.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, home, readTextFile } from "herdr";
import { totals } from "./focus-view.js";
import { setShared, shared, terminals } from "./shared/one-read.js";
import { hung, solidButton, textButton } from "./shared/buttons.js";
import { chatAt, deliver, outlives } from "./shared/deliver.js";
import { goToSession } from "./shared/doc-session.js";
import { figures } from "./shared/figures.js";
import { count, duration, thousands } from "./shared/format.js";
import { wordLines } from "./shared/lines.js";
import {
  ICON,
  ROW,
  TEXT,
  WORDS_TALL,
  lookOf,
  mix,
  typeSize,
  textStyle,
  LINE_TALL,
  headlineLine,
  SUMMARY_TALL,
  LEAD_TALL,
  buttonSide,
  distance,
} from "./shared/look.js";
import { foldArrow, lights } from "./shared/motion.js";
import { failSign } from "./shared/notice.js";
import { OUT_GAP, openPage, outArrow } from "./shared/outward.js";
import { reading, sectioned } from "./shared/page.js";
import { readingSection } from "./shared/reading-font.js";
import { pretty } from "./shared/pretty.js";
import { curly } from "./shared/quotes.js";
import { pullOf, samePull } from "./shared/pull-address.js";
import { checked, isOf, reportIn, reportPath, sinceReport } from "./shared/report-file.js";
import { sessionName } from "./shared/sessions.js";
import { startAgent } from "./shared/start-agent.js";
import { toldKept } from "./shared/tell.js";
import { tipOn } from "./shared/tip.js";
import { isHeldUp, isLimited, shownStatus, waitsFor } from "./shared/waiting.js";
import { YOURS, stateMark, yoursOf } from "./shared/work-states.js";
import { MAP_GAP, mapOf } from "./report-map.js";

const ASKED = "tc.changes.reports"; // Who writes one now, by pull request, so another copy of this panel doesn't offer to start it twice.
const LOOK_MS = 2000; // Between two looks for one that's being written.
const LONGEST_MS = 60 * 60_000; // After that it's no longer waited for, unless it waits for you.
const BEGUN_MS = 90_000; // By then a session is up, and at work on it.
const LEVELS = { low: "Low risk", medium: "Medium risk", high: "High risk" };
const READS = { low: "Skim it", medium: "Worth a look", high: "Read closely" }; // A part's, which says how to read it, so it never argues with the whole's risk.
// What a session that gets no further without you is stopped by: its mark, and what's said of it.
const STUCK = {
  asks: {
    mark: "blocked",
    title: "The report needs you",
    says: () => "Its session waits for your answer. It goes on with the report after that.",
    newer: "The session writing a new one waits for your answer.",
  },
  error: {
    mark: "blocked",
    title: "The report needs you",
    says: () => "Its session stopped on an error. Tell it to go on there.",
    newer: "The session writing a new one stopped on an error.",
  },
  limit: {
    mark: "waiting",
    title: "The report is on hold",
    says: (k) => `${waitsFor(k)}. Tell it to go on there once it can.`,
    newer: "The session writing a new one is at its usage limit.",
  },
};
const TITLE = typeSize.lead,
  IN = distance.box, // Of a block, on every side.
  SAYS_TALL = 18,
  WIDE = 400, // A block from here on has its sentence a size up, so its room does some work.
  FILES = 12, // Of a part, before the rest is asked for.
  FILES_MOST = 200; // One draw has them all.

export class Report {
  constructor(reader) {
    this.reader = reader;
    this.lookedAt = 0;
    this.reading = false;
    this.maps = null;
    this.here = null; // The paths that can be gone to.
  }

  // ---- the file

  // What there is on the pull request that's shown, as { text, report, since, wrong }: `report` null with no `wrong` where there's none. Read again only when the
  // file or the pull request changed.
  async read(link, base, was = null) {
    const pull = pullOf(link);
    if (!pull || !base?.to) return null;
    const text = await readTextFile(reportPath(pull, home())).catch(() => null);
    if (was && was.text === text && was.to === base.to && was.base === base.sha) return was;
    const its = { text, to: base.to, base: base.sha, report: null, since: null, wrong: null };
    if (text === null) return its;
    const { report, wrong } = reportIn(text);
    if (!report || wrong.length) return { ...its, wrong: wrong[0] };
    if (!isOf(report, link)) return { ...its, wrong: "It's about another pull request" };
    const git = this.reader.git(),
      ask = (args) => git(args).catch(() => ({ code: 1, stdout: "", stderr: "" })),
      held = await checked(ask, report);
    if (!held) return { ...its, wrong: "Git no longer has the commit it's about" };
    if (held.wrong.length) return { ...its, wrong: held.wrong[0] };
    return { ...its, report: held.report, since: await sinceReport(ask, held.report, { base: base.sha, to: base.to }) };
  }

  // ---- having one written

  get link() {
    return this.reader.panel.options.pull;
  }
  asked() {
    const its = shared(ASKED)?.[samePull(this.link)];
    if (!its) return null;
    // One started for this does nothing else, so its hour starts again as it goes on, like once it's answered.
    const k = this.writes(its),
      since = Math.max(its.held ?? its.at, k?.created_ms >= its.at ? (k.status_ms ?? 0) : 0);
    return Date.now() - since < LONGEST_MS || this.stuck(its) ? its : null;
  }
  // The session that writes it, while it's there: its tab goes on as a shell once it quits. Herdr calls it an agent (`isAgent`) only from its
  // first status on, which is after the questions it can start with.
  writes = ({ to }) =>
    (to && terminals().find((k) => k.address === to && k.state === "live" && !k.program?.shell)) || null;
  // Why that one gets no further without you (STUCK), or null, by what the sidebar marks it for. Of what's open for one at rest, only a question its last
  // words ask is about this: the rest can be of work it did before.
  stuck(asked) {
    const k = asked.why ? null : this.writes(asked);
    if (!k) return null;
    const status = shownStatus(k);
    if (isLimited(k)) return "limit";
    if (status === "error") return "error";
    if (isHeldUp(k) || status === "blocked") return "asks";
    return this.isBegun(asked) && yoursOf(toldKept(YOURS), k.address, status)?.turn === (k.turn ?? 0) ? "asks" : null;
  }
  isBegun = ({ at }) => Date.now() - at > BEGUN_MS;
  // Why nothing comes of one that was asked for, or null while it's still being written, which only holds until its session is through.
  /** @param {{ at: number, to: string | null, why?: string }} asked */
  endOf(asked) {
    const { to, why } = asked,
      session = this.writes(asked),
      isOld = this.isBegun(asked);
    if (why) return `${why[0].toUpperCase()}${why.slice(1)}.`;
    if (!to) return isOld ? "Its session never started." : null; // Herdr closed meanwhile, say.
    if (!session) return "Its session closed before it was done.";
    return isOld && ["idle", "done"].includes(session.status) && !this.stuck(asked)
      ? "Its session stopped without one."
      : null;
  }
  note(link, its) {
    const { [samePull(link)]: _gone, ...rest } = shared(ASKED) ?? {};
    setShared(ASKED, its ? { ...rest, [samePull(link)]: its } : rest);
  }
  // The session whose checkout is at the pull request's last commit, which is most likely the one that built it and knows why. Otherwise a new one.
  async writer() {
    const { panel } = this.reader,
      { to } = panel.base;
    for (const { address, root, on } of panel.sessions()) {
      if (on || !root) continue;
      const head = await exec("git", ["--no-optional-locks", "rev-parse", "HEAD"], { cwd: root, on }).catch(() => null);
      if (head?.code === 0 && head.stdout.trim() === to) return address;
    }
    return null;
  }
  start(cx) {
    const { panel } = this.reader,
      { link } = this,
      { number, url } = pullOf(link),
      { root } = panel,
      at = Date.now();
    const was = this.asked();
    if (was && this.endOf(was) === null) return;
    const words = `/tldr report pr ${url}`,
      now = (more) => this.note(link, { at, to: null, had: this.reader.page?.report?.text ?? null, ...more });
    now({});
    cx.notify();
    // It goes on after this panel closes, or a session would be starting that nothing knows of.
    outlives(cx, async (cx) => {
      let to = null;
      try {
        to = await this.writer();
        if (to) {
          now({ to });
          await deliver({ address: to, chat: chatAt(to) }, words, cx);
        } else {
          to = await startAgent({ name: `report-${number}`, folder: root, task: words }, cx);
          now({ to });
        }
      } catch (error) {
        now({ to, why: error?.message ?? String(error) });
      }
    });
  }
  // Whether the one that's being written has come, asked every half second by the panel. One that was given up on can still come.
  look(cx) {
    const { reader } = this,
      { page } = reader,
      { base, options } = reader.panel,
      asked = page?.report && options.compare === "pull" ? this.asked() : null;
    if (!asked || this.reading || Date.now() - this.lookedAt < LOOK_MS) return;
    this.lookedAt = Date.now();
    this.reading = true;
    const { link } = this;
    // Its hour starts again while it waits for you. Not at each look, since every panel draws at a note.
    if (Date.now() - (asked.held ?? asked.at) > LONGEST_MS / 2 && this.stuck(asked))
      this.note(link, { ...asked, held: Date.now() });
    cx.spawn(async (cx) => {
      try {
        const its = await this.read(link, base, page.report);
        if (reader.page !== page || this.link !== link || reader.panel.base !== base) return;
        if (its && its.text !== asked.had) {
          this.note(link, null);
          reader.showReport(its, cx);
        }
      } finally {
        this.reading = false;
        cx.notify(); // Its time, too.
      }
    });
  }

  // ---- its items in Reader's page

  items(add) {
    const { report, since } = this.reader.page.report,
      { opened } = this.reader.page;
    add("report-back", { kind: "rback" });
    add("report-title", { kind: "rtitle", text: this.reader.page.summary.title });
    if (since || this.asked()) add("report-since", { kind: "rsince" });
    add("report-what", { kind: "rwhat", text: report.what });
    add("report-risk", { kind: "rrisk", text: report.risk.why });
    if (report.flow) add("report-flow", { kind: "rflow" });
    add("report-map", { kind: "rmap" });
    const files = (key, its) => {
      const max = opened.has(`${key}|all`) ? Infinity : 20;
      for (const file of its.slice(0, max)) add(`${key}|${file.path}`, { kind: "rfile", file });
      if (its.length > max) add(`${key}|all`, { kind: "rmore", foldKey: `${key}|all`, count: its.length - max });
    };
    if (report.left.length) {
      const open = opened.has("report-left");
      add("report-left", { kind: "rleft", open, foldKey: "report-left" });
      if (open)
        report.left.forEach(({ why, files: its }, i) => {
          add(`report-left-${i}`, { kind: "rhead", text: why });
          files(`report-left-${i}`, its);
        });
    }
  }
  // One part's files at a time, under its row of the map.
  pick(i, cx) {
    const { page } = this.reader,
      key = `report-part-${i}`,
      was = page.opened.has(key);
    for (const one of [...page.opened]) if (/^report-part-\d+$/.test(one)) page.opened.delete(one);
    if (!was) page.opened.add(key);
    this.reader.compose();
    cx.notify();
  }

  // One item of the page, or null for one that isn't the report's.
  draw(item, t, column) {
    const { kind } = item,
      box = () => div().w(column),
      said = (el, color = t.muted) => el.text_size(TEXT).line_height(LINE_TALL).text_color(color);
    if (kind === "rentry") return this.entry(t, column);
    if (kind === "rback")
      return box()
        .pt(distance.blocks)
        .child(
          h_flex().child(
            hung(
              textButton(
                "report-back",
                "Back to the files",
                t,
                (cx) => this.reader.openReport(false, cx),
                "mods/tc-docs/arrow-left.svg",
                true,
              ),
            ),
          ),
        );
    if (kind === "rtitle") return this.title(t, column);
    if (kind === "rwhat") {
      const narrow = column < 460;
      return box()
        .pt(distance.near)
        .text_size(narrow ? typeSize.body : typeSize.intro)
        .line_height(narrow ? "25px" : "27px")
        .map(reading)
        .child(pretty(curly(item.text)));
    }
    if (kind === "rsince") return this.since(t, column);
    if (kind === "rrisk") return this.risk(t, column);
    if (kind === "rflow") return this.flow(t, column);
    if (kind === "rmap") return this.map(t, column);
    if (kind === "rleft") return this.left(item, t, column);
    if (kind === "rhead")
      return said(box().pt(distance.groups).pb(distance.near), t.foreground)
        .map(textStyle.section)
        .child(pretty(item.text));
    if (kind === "rfile") return this.file(item.file, t, column);
    if (kind === "rmore")
      return box().child(
        h_flex().child(
          hung(
            textButton(
              item.foldKey,
              `Show ${count(item.count, "more file", "more files")}`,
              t,
              (cx) => {
                this.reader.flip(item.foldKey);
                cx.notify();
              },
              null,
              true,
            ),
          ),
        ),
      );
    return null;
  }

  // On the pull request's own page: the press that opens it, or has one written.
  entry(t, column) {
    const { report, wrong, since } = this.reader.page.report,
      asked = this.asked(),
      { on } = this.reader.panel;
    const row = (title, under, ...buttons) => this.card(pretty(curly(title)), under, buttons, t, column),
      signed =
        (sign) =>
        (title, under, ...buttons) =>
          this.card(
            h_flex()
              .gap(distance.icon)
              .items_center()
              .child(sign)
              .child(
                div()
                  .min_w(0)
                  .child(pretty(curly(title))),
              ),
            under,
            buttons,
            t,
            column,
          ),
      failed = signed(failSign(t)),
      stopped = (mark, ...rest) => signed(stateMark(t, mark))(...rest);
    const write = (label, isMain = false) =>
        (isMain ? solidButton : textButton)("report-write", label, t, (cx) => this.start(cx)),
      open = () => solidButton("report-open", "Open the report", t, (cx) => this.reader.openReport(true, cx));
    if (asked && !report) return this.waiting(asked, { row, failed, stopped, write }, t);
    if (report)
      return this.card(
        this.meter(report.risk.level, t),
        asked
          ? this.newer(asked)
          : since
            ? this.sinceSays()
            : `What it changes, what could break, and a map of its ${report.parts.length > 1 ? count(report.parts.length, "part") : "files"}`,
        [...(asked && this.stuck(asked) ? [this.see(asked, t)] : []), open()],
        t,
        column,
      );
    if (wrong)
      return failed(
        "The report on this doesn't match the change",
        `${wrong}.`,
        ...(on ? [] : [write("Write it again")]),
      );
    if (on) return row("No report on this yet", "One can't be started for a folder on another computer.");
    return row(
      "New to this change?",
      "A session can explain it on one screen. It takes a few minutes and uses tokens.",
      write("Write a report"),
    );
  }
  card(title, under, buttons, t, column) {
    return div()
      .w(column)
      .pt(distance.groups)
      .child(
        h_flex()
          .py(distance.blocks)
          .pl(distance.box)
          .pr(distance.blocks)
          .gap(distance.blocks)
          .items_center()
          .rounded(lookOf(t).box)
          .bg(lookOf(t).card)
          .text_size(TEXT)
          .line_height(LINE_TALL)
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .child(div().map(textStyle.title).child(title))
              .child(
                div()
                  .text_color(t.muted)
                  .child(pretty(curly(under))),
              ),
          )
          .when(buttons.length > 0, (e) =>
            e.child(
              h_flex()
                .flex_none()
                .gap(distance.blocks)
                .items_center()
                .when(column < 460, (its) => its.flex_col().gap(distance.icon).items_stretch())
                .children(buttons),
            ),
          ),
      );
  }
  // How risky the whole is, as three steps and in words.
  meter(level, t, size = TEXT) {
    const steps = Object.keys(LEVELS).indexOf(level) + 1,
      color = steps === 3 ? t.needs : t.foreground;
    return h_flex()
      .gap(distance.next)
      .items_center()
      .text_size(size)
      .child(
        h_flex()
          .gap(distance.near)
          .children(
            [1, 2, 3].map((n) =>
              div()
                .w(14)
                .h(5)
                .rounded(2.5)
                .bg(n <= steps ? color : lookOf(t).thread),
            ),
          ),
      )
      .child(div().map(textStyle.emphasis).child(LEVELS[level]));
  }
  see = ({ to }, t, button = textButton) => button("report-session", "Open its session", t, () => goToSession(to));
  waiting(asked, { row, failed, stopped, write }, t) {
    const { at } = asked,
      end = this.endOf(asked),
      session = this.writes(asked),
      see = session ? [this.see(asked, t)] : [];
    const stuck = STUCK[this.stuck(asked)];
    if (stuck) return stopped(stuck.mark, stuck.title, stuck.says(session), this.see(asked, t, solidButton));
    if (end !== null)
      return failed(asked.why ? "Couldn't start the report" : "No report came", end, ...see, write("Try again"));
    return row(
      "Writing the report",
      `${session ? `${sessionName(session)}, ` : ""}${this.soFar(at)}. It shows here once it's done.`,
      ...see,
    );
  }
  soFar = (at) => `${duration(Date.now() - at, { words: true })} so far`;
  // How the next one is coming along, where there's one to read meanwhile.
  newer(asked) {
    const stuck = STUCK[this.stuck(asked)];
    if (stuck) return `${stuck.newer} This is the one before.`;
    const end = this.endOf(asked);
    return end === null
      ? `A new one is being written, ${this.soFar(asked.at)}. This is the one before.`
      : `Couldn't write a new one. ${end}`;
  }
  sinceSays() {
    const { report, since } = this.reader.page.report,
      { commits, parts, fresh, left } = since,
      names = parts.map((i) => `“${report.parts[i].title}”`),
      list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
    return [
      commits === null
        ? "The pull request's commits were rewritten after this report."
        : commits
          ? `${count(commits, "commit")} came after this report.`
          : "What the pull request is based on changed after this report.",
      ...(names.length
        ? [`${list} changed.`]
        : fresh.length
          ? []
          : [left ? "Only files it leaves out changed." : "None of its files changed."]),
      ...(fresh.length ? [`It doesn't cover ${count(fresh.length, "new file")}.`] : []),
    ].join(" ");
  }
  since(t, column) {
    const asked = this.asked(),
      row = (_title, under, ...buttons) =>
        h_flex()
          .w(column)
          .pb(distance.blocks)
          .gap(distance.blocks)
          .items_center()
          .text_size(TEXT)
          .line_height(LINE_TALL)
          .text_color(t.muted)
          .child(
            div()
              .flex_1()
              .min_w(0)
              .child(pretty(curly(under))),
          )
          .children(buttons);
    const update = (label) => textButton("report-update", label, t, (cx) => this.start(cx));
    if (asked) {
      const isOver = this.endOf(asked) !== null;
      return row(
        "",
        this.reader.page.report.since ? `${this.newer(asked)} ${this.sinceSays()}` : this.newer(asked),
        ...(this.writes(asked) ? [this.see(asked, t)] : []),
        ...(isOver ? [update("Try again")] : []),
      );
    }
    return row("", this.sinceSays(), ...(this.reader.panel.on ? [] : [update("Update it")]));
  }

  // Smaller than on the page of the change itself, since all of this is to fit one screen, and it says that a session wrote the words, not the author.
  title(t, column) {
    const { title, url } = this.reader.page.summary,
      { commit } = this.reader.page.report.report,
      says = `A session’s report on #${pullOf(this.link).number}, as of`;
    return div()
      .w(column)
      .pt(distance.next)
      .pb(distance.next)
      .child(div().text_size(readingSection().size).line_height(headlineLine).map(sectioned).child(pretty(title)))
      .child(
        h_flex()
          .pt(distance.ends)
          .text_size(TEXT)
          .line_height(LINE_TALL)
          .text_color(t.dim)
          .child(
            h_flex()
              .id("report-source")
              .min_w(0)
              .gap(OUT_GAP)
              .items_center()
              .cursor_pointer()
              .map(tipOn(t, "report-source", "Open on GitHub"))
              .hover((s) => s.text_color(t.foreground))
              .on_click((_e, cx) => openPage(url ?? pullOf(this.link).url, cx))
              .child(div().min_w(0).child(pretty(says)))
              .child(
                div().flex_none().map(this.reader.panel.codeFont).text_size(typeSize.small).child(commit.slice(0, 7)),
              )
              .child(outArrow(t)),
          ),
      );
  }
  risk(t, column) {
    const { level, why, guess } = this.reader.page.report.report.risk;
    return v_flex()
      .w(column)
      .pt(distance.groups)
      .gap(distance.near)
      .child(this.meter(level, t, TITLE).line_height(LINE_TALL))
      .child(
        div()
          .text_size(typeSize.summary)
          .line_height(SUMMARY_TALL)
          .child(pretty(curly(why))),
      )
      .children(
        guess
          ? [
              div()
                .text_size(TEXT)
                .line_height(LINE_TALL)
                .text_color(t.dim)
                .child(pretty(curly(`A guess: ${guess}`))),
            ]
          : [],
      );
  }

  // What happens now beside what happened: the steps that are new are lit, and those that went are dim.
  flow(t, column) {
    const { before, after } = this.reader.page.report.report.flow,
      isStacked = column < 460;
    const step = (words, isNew, isGone) =>
      div()
        .flex_none()
        .max_w(column)
        .px(buttonSide.words)
        .py(distance.ends)
        .rounded(lookOf(t).corner)
        .bg(isNew ? t.solid : lookOf(t).card)
        .text_color(isNew ? t.solid_foreground : isGone ? t.dim : t.foreground)
        .child(pretty(curly(words)));
    const line = (name, steps, others) =>
      h_flex()
        .gap(isStacked ? distance.icon : distance.blocks)
        .items_start()
        .when(isStacked, (e) => e.flex_col())
        .child(div().w(44).flex_none().py(distance.ends).text_color(t.dim).child(name))
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .flex_wrap()
            .gap(distance.icon)
            .items_center()
            .children(
              steps.map((words, i) =>
                h_flex()
                  .gap(distance.icon)
                  .items_center()
                  .child(step(words, name === "After" && !others.includes(words), !others.includes(words)))
                  .children(
                    i < steps.length - 1
                      ? [svg("mods/tc-docs/arrow-right.svg").size(ICON).flex_none().text_color(t.dim)]
                      : [],
                  ),
              ),
            ),
        );
    return v_flex()
      .w(column)
      .pt(distance.sections)
      .gap(distance.next)
      .text_size(TEXT)
      .line_height(WORDS_TALL)
      .child(line("Before", before, after))
      .child(line("After", after, before));
  }

  // ---- the map

  // How a block's words fall at a width: its title and its sentence, line by line.
  words({ title, says }, width) {
    const room = width - 2 * IN;
    return {
      title: wordLines(title, TITLE * 1.05, room - ICON - distance.icon, Infinity).length,
      says: wordLines(says, this.saysPx(width), room, Infinity).length,
    };
  }
  saysPx = (width) => (width >= WIDE ? typeSize.summary : TEXT);
  saysTall = (width) => (width >= WIDE ? 23 : SAYS_TALL);
  map(t, column) {
    const { report } = this.reader.page.report;
    if (this.maps?.report !== report || this.maps.column !== column) {
      const parts = report.parts.map((part) => ({
        size: part.add + part.del,
        tall: (width) => {
          const { title, says } = this.words(part, width);
          return 2 * IN + title * 21 + distance.set + says * this.saysTall(width) + distance.next + SAYS_TALL;
        },
      }));
      this.maps = { report, column, rows: mapOf(parts, column, Math.min(360, 90 + 60 * parts.length)) };
    }
    const all = [...report.parts, ...report.left].reduce((sum, { files }) => sum + files.length, 0),
      { add, del } = [...report.parts, ...report.left].reduce(
        (sum, one) => ({ add: sum.add + one.add, del: sum.del + one.del }),
        { add: 0, del: 0 },
      );
    return v_flex()
      .w(column)
      .pt(distance.groups)
      .child(
        h_flex()
          .pb(distance.next)
          .gap(distance.next)
          .items_center()
          .text_size(TEXT)
          .line_height(LINE_TALL)
          .child(
            div()
              .flex_none()
              .text_size(typeSize.subheading)
              .map(textStyle.section)
              .child(count(report.parts.length, "part")),
          )
          .child(totals(t, { add, del }))
          .child(div().flex_1())
          .child(
            div()
              .min_w(0)
              .truncate()
              .text_color(t.dim)
              .child(
                column < 460 || report.parts.length < 2
                  ? count(all, "file")
                  : `${count(all, "file")}. Bigger blocks changed more lines.`,
              ),
          ),
      )
      .child(
        v_flex()
          .gap(MAP_GAP)
          .children(
            this.maps.rows.flatMap(({ from, widths, height }) => {
              const open = widths.findIndex((_width, i) => this.reader.page.opened.has(`report-part-${from + i}`));
              return [
                h_flex()
                  .gap(MAP_GAP)
                  .items_start()
                  .children(widths.map((width, i) => this.block(from + i, width, height, t))),
                ...(open < 0 ? [] : [this.filesOf(from + open, t, column)]),
              ];
            }),
          ),
      );
  }
  // A part's files, right under the row its block is in, so the press shows where you look.
  filesOf(i, t, column) {
    const { title, files } = this.reader.page.report.report.parts[i],
      key = `report-part-${i}|all`,
      max = this.reader.page.opened.has(key) ? FILES_MOST : FILES;
    return v_flex()
      .w(column)
      .pb(distance.next)
      .child(
        div()
          .pt(distance.next)
          .pb(distance.set)
          .text_size(TEXT)
          .line_height(LINE_TALL)
          .map(textStyle.emphasis)
          .child(pretty(curly(`Files in “${title}”`))),
      )
      .children(files.slice(0, max).map((file) => this.file(file, t, column)))
      .children(
        files.length <= max
          ? []
          : max === FILES
            ? [this.draw({ kind: "rmore", foldKey: key, count: files.length - max }, t, column)]
            : [
                div()
                  .text_size(TEXT)
                  .line_height(LINE_TALL)
                  .text_color(t.dim)
                  .child(`And ${count(files.length - max, "more file", "more files")}`),
              ],
      );
  }
  block(i, width, height, t) {
    const { report, since } = this.reader.page.report,
      { title, says, risk, files, ...sum } = report.parts[i],
      id = `report-block-${i}`,
      isOpen = this.reader.page.opened.has(`report-part-${i}`),
      isLit = risk === "high",
      fill = risk === "high" ? t.solid : risk === "medium" ? mix(t.background, t.foreground, 0.26) : lookOf(t).card,
      words = isLit ? t.solid_foreground : t.foreground,
      quiet = isLit ? `${t.solid_foreground}c8` : risk === "medium" ? mix(fill, t.foreground, 0.8) : t.muted,
      radius = lookOf(t).corner;
    return v_flex()
      .id(id)
      .w(width)
      .h(height)
      .flex_none()
      .p(IN)
      .rounded(radius)
      .bg(fill)
      .cursor_pointer()
      .map(
        lights(t, id, { radius, ...(isLit && { color: `${t.solid_foreground}14`, press: `${t.solid_foreground}24` }) }),
      )
      .map(tipOn(t, id, isOpen ? "Hide its files" : `Show its ${count(files.length, "file")}`))
      .on_click((_e, cx) => this.pick(i, cx))
      .text_color(words)
      .child(
        h_flex()
          .gap(distance.icon)
          .items_start()
          .child(
            div()
              .flex_1()
              .min_w(0)
              .text_size(TITLE)
              .line_height(LEAD_TALL)
              .map(textStyle.emphasis)
              .child(pretty(curly(title))),
          )
          .child(
            div()
              .pt((21 - ICON) / 2)
              .child(foldArrow(t, `${id}-arrow`, isOpen)),
          ),
      )
      .child(
        div()
          .pt(distance.set)
          .text_size(this.saysPx(width))
          .line_height(`${this.saysTall(width)}px`)
          .text_color(quiet)
          .child(pretty(curly(says))),
      )
      .child(div().flex_1())
      .child(
        h_flex()
          .gap(distance.next)
          .text_size(TEXT)
          .line_height(`${SAYS_TALL}px`)
          .text_color(quiet)
          .when(sum.add > 0, (e) => e.child(figures(`+${thousands(sum.add)}`, TEXT)))
          .when(sum.del > 0, (e) => e.child(figures(`−${thousands(sum.del)}`, TEXT)))
          .child(div().flex_1())
          .child(
            div()
              .min_w(0)
              .truncate()
              .child(`${READS[risk]}${since?.parts.includes(i) ? ", changed" : ""}`),
          ),
      );
  }

  // Everything the report leaves out, as one line, which opens to its files.
  left({ open, foldKey }, t, column) {
    const { left } = this.reader.page.report.report,
      files = left.flatMap((one) => one.files),
      sum = left.reduce((all, one) => ({ add: all.add + one.add, del: all.del + one.del }), { add: 0, del: 0 });
    return v_flex()
      .id("report-left")
      .w(column + 2 * distance.side)
      .ml(-distance.side)
      .mt(distance.blocks)
      .px(distance.side)
      .py(distance.ends)
      .gap(distance.icon)
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .map(lights(t, "report-left"))
      .on_click((_e, cx) => this.reader.toggle(foldKey, cx))
      .child(
        h_flex()
          .gap(distance.next)
          .items_center()
          .text_size(TEXT)
          .line_height(LINE_TALL)
          .child(foldArrow(t, "report-left-arrow", open))
          .child(
            div()
              .flex_none()
              .text_color(t.muted)
              .child(`Left out: ${count(files.length, "file")}`),
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_color(t.dim)
              .child(left.map(({ why }) => why).join(", ")),
          )
          .child(totals(t, sum)),
      );
  }
  file(file, t, column) {
    const id = `report-file-${file.path}`,
      { files } = this.reader.panel;
    if (this.here?.files !== files) this.here = { files, paths: new Set(files.map(({ path }) => path)) };
    if (!this.here.paths.has(file.path))
      return h_flex()
        .w(column)
        .h(ROW)
        .gap(distance.next)
        .items_center()
        .text_size(TEXT)
        .line_height(WORDS_TALL)
        .text_color(t.dim)
        .child(div().flex_1().min_w(0).truncate().text_ellipsis_middle().child(file.path))
        .child(div().flex_none().child("No longer changed"));
    return h_flex()
      .id(id)
      .w(column + 2 * distance.side)
      .ml(-distance.side)
      .h(ROW)
      .px(distance.side)
      .gap(distance.next)
      .items_center()
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .text_size(TEXT)
      .line_height(WORDS_TALL)
      .map(lights(t, id))
      .map(tipOn(t, id, { title: file.path, copy: file.path }, { cut: TEXT }))
      .on_click((_e, cx) => this.reader.openFromReport(file.path, cx))
      .child(div().flex_1().min_w(0).truncate().text_ellipsis_middle().child(file.path))
      .child(totals(t, file));
  }
}
