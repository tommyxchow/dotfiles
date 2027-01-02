// Reader: what changed and whether to care, as one page to read. It opens with what the change does,
// in words somebody already wrote, and a line for each file; then each file's changed parts, Markdown
// as a page and code as its lines. reader.js works out what's on it, tested without Herdr.
//
// The page is one scroll area, scrolled to a place in it by an empty child put there. Each item has a `key`, which is its id and what its measured height is kept under.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { exec, hc, home, notify, readTextFile, settings } from "herdr";
import { terminals } from "./shared/one-read.js";
import { claudeSession } from "./shared/claude-session.js";
import {
  biggestFirst,
  CAPS,
  COMMIT_FORMAT,
  DIFF_FORMAT,
  lastSaid,
  oneLine,
  pageItems,
  parseCommits,
  piecesOf,
  readSteps,
  shortNames,
  shownHere,
  splitDiff,
  summaryOf,
  UNREAD,
} from "./reader.js";
import { charWidth, diffFlags, nextUnviewed, rowPitch, syntaxFor, colorRows, rowBreaks } from "./diff.js";
import { rowLit, rowText, rowTint } from "./row-text.js";
import { Deeper } from "./deeper.js";
import { bodyOf, findIn, focusOf, knownOf, piecesBeside, viewOf, warningsOf, withFiles, wordsOf } from "./focus.js";
import { BAND_IN, drawFocus, focusTall, modePx, modeSwitch, stacksUp, totals, totalsPx } from "./focus-view.js";
import { Report } from "./report-view.js";
import { askPull, commitsAfter, commitsSince } from "./shared/pull-commits.js";
import { listIn } from "./shared/focus-list.js";
import { pullOf, reviewedAt, splitPath } from "./shared/pull-address.js";
import { isCss } from "./shared/color-spots.js";
import {
  Counted,
  drawPiece,
  listInset,
  markdown,
  pageFont,
  reading,
  titled,
  titleSize,
  topsOf,
} from "./shared/page.js";
import { readThrough } from "./shared/soft-marks.js";
import { COVERED, PlainPairs } from "./shared/pairs.js";
import { hash, literal, resolvePath, sectionOf } from "./shared/markdown.js";
import { imageCopier, pictureIn, waits } from "./shared/doc-images.js";
import { figures, figuresPx } from "./shared/figures.js";
import { count, day, momentTip, thousands } from "./shared/format.js";
import { drawnPx, folderIn, textPx } from "./shared/lines.js";
import { LOW, hung, iconButton, textButton } from "./shared/buttons.js";
import { lendTo, reads, sizeAs } from "./shared/carry-on.js";
import { columnOf } from "./shared/width-switch.js";
import { statusColor } from "./shared/status.js";
import { sessionName } from "./shared/sessions.js";
import { codeWords, codeWordsPx } from "./shared/code-font.js";
import { floatBar, floatCorner, floatSteps, heldBar } from "./shared/float-bar.js";
import {
  TEXT,
  ROW,
  ICON,
  lookOf,
  shortCorner,
  typeSize,
  textStyle,
  titleLine,
  readingLine,
  LINE_TALL,
  BODY_TALL,
  stepsBack,
  buttonSide,
  distance,
} from "./shared/look.js";
import { uiFont } from "./shared/interface-font.js";
import { readingBody, textLayout } from "./shared/reading-font.js";
import { bar, block, fainter } from "./shared/skeleton.js";
import { foldArrow, gapArrow, lights, putOut } from "./shared/motion.js";
import { offersCopy } from "./shared/open-menu.js";
import { goesTo, isFolder, isOtherAddress, mayBeFolder, openOrSay, partsOf } from "./shared/open-file.js";
import { pressPull } from "./shared/open-pull.js";
import { OUT_GAP, openOut, openPage, outArrow } from "./shared/outward.js";
import { saysIn } from "./shared/link-says.js";
import { pathTip } from "./shared/tip-face.js";
import { tipOn, tipRoom } from "./shared/tip.js";
import { scrollBar } from "./shared/scroll-bar.js";
import { down, staysAt } from "./shared/stays-down.js";
import { chooses, copiesPlainly, pretty } from "./shared/pretty.js";
import { called } from "./shared/session-name.js";

const copyImage = imageCopier("changes-images"); // Apart from the other mods' copies, since each starts by emptying its folder.

const HOLD = 1000; // How long after a jump or a new width the place is kept while heights come in.
const FILE_GAP = distance.sections,
  CLOSE_GAP = distance.ends; // Over a file's bar: a section's worth, and a list row's between two with nothing under them.
const HANG = 2; // Columns a wrapped line of code is set in by, as it has no line number to tell it from a new one.
const SIGNS = { "+": "+", "-": "−" }, // As in the whole diff.
  SIGN_GAP = 6;
const AFTER = 96; // Under the last item, so the floating bar never covers it.
const ABOVE = 72; // What a step to a change leaves above it, about two lines of what leads up to it.
const PULL_WAIT = 1500,
  PULL_AGAIN = 10 * 60000; // GitHub answers in under a second, and its text rarely changes.
const PATIENCE = 2000; // How long the words over a page wait for what is under them.
const TAIL = 400000; // The end of a session's transcript: its last message, past a long run of tool output.
const COMMAND_MOST = 8000; // Characters of paths in one git command. Windows stops at 32,767.
const FAILS = 20; // Failed answers split before giving up. One bad file among a hundred takes seven.
const SLICE = 12; // Milliseconds of work between letting Herdr draw.
// How much is drawn past each end of what's in view: half a screen, as in Docs (shared/page.js), and at most this many px, since
// on a tall window that was two screens of code at once, near the 50ms where Herdr cuts a draw off.
const AHEAD = 0.5,
  AHEAD_MOST = 400;
const RESTS = 150; // How long after the last turn of the wheel the page holds still.
const isShort = ({ count, text }) => count <= 2 && text.length < 240; // Taken-out text that shows as it was, with nothing to open.
const BATCH = 10; // Milliseconds of a draw spent on items out of sight, to learn their heights. Herdr stops a draw near 100.
const SUMMARY_PIECES = 8; // A commit's or a pull request's text shown before the rest folds, about a screen.

const BAND_PAD = 4,
  BAND = ROW + 2 * BAND_PAD; // A file's bar, with its buttons as far from its top as from its end.
const NARROW = 460; // Narrower than this, a row keeps only its name, its counts and a short note.

const gapOver = ({ close }) => (close ? CLOSE_GAP : FILE_GAP);
// A way to more, quieter than what it's under, with its words level with the column's.
const quiet = (id, label, t, onClick) => hung(textButton(id, label, t, onClick, null, true));
// What of a pull request shows: `all` for every file, the part picked, what's searched for with what it found, and the files opened from a row.
const freshView = () => ({ all: false, part: null, words: "", hits: null, extra: new Set() });
const LOOK_MS = 180; // After the last letter typed.
const under = (root, path) => `${root.endsWith("/") ? root : root + "/"}${path}`;
let pagesMade = 0;

export class Reader {
  // `panel` is the Changes view: it has the files and the options, and does what reaches past this page.
  constructor(panel) {
    this.panel = panel;
    this.pairs = new PlainPairs();
    this.page = null;
    this.want = null;
    this.held = null;
    this.landed = null;
    this.moving = null;
    this.turn = 0;
    this.scrolledAt = 0;
    this.heads = new WeakMap();
    this.learning = false;
    this.pulls = new Map();
    this.lent = false; // Whether the page is still the last copy's (goOnFrom).
    this.spare = ScrollHandle.new(); // For that page: it can come as a draw starts, where none can be made.
    this.missed = false; // Whether a file couldn't be read, so the next look has to try again.
    this.tokens = new WeakSet();
    this.height = 0;
    this.view = freshView();
    this.deeper = new Deeper(this);
    this.report = new Report(this);
    this.inReport = false; // Whether the page is the report on the pull request instead of its files.
    this.looked = 0;
  }

  // Another folder's page.
  clear() {
    this.page = null;
    this.held = null;
    this.landed = null;
    this.moving = null;
    this.view = freshView();
    this.inReport = false;
    this.deeper.clear();
    this.known = null;
    this.looked++;
  }

  // The page the last copy had up before an update, at the same place, until this one has read the change itself.
  goOnFrom(reader, files) {
    const { page, height, pulls } = reader;
    pagesMade = Math.max(pagesMade, page.id + 1);
    sizeAs(this, { height });
    lendTo(this, {
      lent: true,
      // Or the words over it would come without their pull request first. The last copy hears no answer any more, so what it still asked is asked again.
      pulls: new Map([...pulls].map(([key, pull]) => [key, pull.answered ? pull : { ...pull, at: 0 }])),
      view: { ...reader.view },
      inReport: Boolean(reader.inReport),
      page: {
        ...page,
        files,
        focus: page.focus && withFiles(page.focus, files),
        scroll: this.spare, // The old one went with its view.
        heights: new Counted(page.heights),
        measured: new Set(page.measured),
        opened: new Set(page.opened),
        images: new Map(page.images),
      },
    });
    this.compose();
    const width = this.panel.width;
    if (page.at) staysAt(this.spare, { x: 0, y: page.at }, { width, height }, { width, height: this.tops().at(-1) });
  }

  // ---- reading the change

  // Lists the files at once, then fills in their changes. `context` is the visit it's for, and a file
  // whose diff is the one already here is left as it is.
  // `same` is when the files and their changes are known to be the ones here, so only the words over them are read.
  async load(context, cx, same = false) {
    const { panel } = this,
      { files, options } = panel,
      turn = ++this.turn;
    const still = () =>
      panel.current(context) && panel.files === files && panel.options === options && this.turn === turn;
    let page = this.page,
      summary;
    const known = same && page?.files === files;
    // A new file's size is only known once it's read, so until then it's what it was.
    for (const file of files)
      if (file.fresh) file.add ||= page?.files?.find((each) => each.path === file.path)?.add ?? 0;
    // Beside the words, which take a program or two of their own.
    // What older code made of a file isn't kept, even where the file is the same.
    const before = (!this.lent && page?.sections) || new Map(),
      isPull = options.compare === "pull";
    // Which files a pull request opens on is worked out first, so only those are read. A branch's own files are read meanwhile, since most
    // have no list.
    const focusing = isPull && !known ? this.readFocus(files, panel.base?.facts, options.pull, cx) : null,
      reading = known
        ? null
        : isPull
          ? focusing.then((its) => still() && this.readSections(this.wanted(its, files), before, options, still, cx))
          : this.readSections(files, before, options, still, cx);
    const reporting = isPull
      ? this.report.read(options.pull, panel.base, page?.report).catch((error) => {
          console.log(`tc-changes: couldn't read the report: ${error?.message ?? error}`);
          return null;
        })
      : null;
    reading?.catch(() => {}); // Thrown where it's awaited, if this look gets that far.
    // Focus can move to another session here while this one's words are read, so then they're read again.
    do {
      this.askedOf = panel.location().target;
      summary = await this.readSummary(page === null, cx);
      if (!still()) return;
    } while (this.quotesAnother(summary));
    this.askedOf = null; // Answered, by whichever session was the one shown by then.
    const report = await reporting;
    if (!still()) return;
    if (known && JSON.stringify(summary) === JSON.stringify(page.summary) && report === (page.report ?? null)) return;
    const about = isPull
      ? known
        ? page
        : await focusing
      : await this.readFocus(files, { body: summary.raw }, summary.url, cx, true);
    if (!still()) return;
    const { focus = null, notes = [], stack = null } = about ?? {};
    // The first time, the files' own changes come with the words over them, so a page that's up doesn't fill in under your eyes. Past
    // PATIENCE the words are worth having alone.
    if (!page && reading) {
      await Promise.race([reading.catch(() => {}), cx.sleep(PATIENCE)]);
      if (!still()) return;
    }
    // One the last copy lent may have been given back meanwhile, here or while the files are read.
    // Herdr reports a size only when it isn't what that id's last was, so a new page needs ids of its own.
    const its = () =>
      Object.assign(
        (this.page ??= {
          id: pagesMade++,
          scroll: ScrollHandle.new(),
          heights: new Counted(),
          measured: new Set(),
          opened: new Set(),
          sections: new Map(),
          images: new Map(),
          items: [],
        }),
        { summary, files, focus, notes, stack, report },
      );
    for (const picture of its().images.values()) picture.old = true;
    this.holdPlace();
    this.compose();
    cx.notify();
    const sections = await reading;
    if (!sections) return;
    its().sections = sections;
    this.lent = false;
    reads(this);
    this.holdPlace();
    this.compose();
    this.fill(cx);
    if (this.view.words) this.look(this.view.words, cx, 0);
  }

  // Which files to read, as { focus, notes, stack }: by the pull request's own list, or a review's one on this computer, or the rules. With
  // `listed`, only where one of the first two is there.
  async readFocus(files, facts, link, cx, listed = false) {
    const { root, on, base } = this.panel,
      pull = pullOf(link);
    if (!pull || !base || !files.length) return null;
    const git = this.git(),
      ends = { sha: base.sha, to: base.to ?? null };
    try {
      const review = (await readTextFile(splitPath(pull, home())).catch(() => null)) ?? null,
        description = facts?.body ?? "";
      if (listed && ![review, description].some((text) => listIn(text, files)?.items.length)) return null;
      const signed = JSON.stringify([
        root,
        on,
        ends,
        files.map(({ path, status, add, del }) => [path, status, add, del]),
      ]);
      // Between two commits that's all there is to go by. Files as they are can say something else in as many lines, so there it takes the
      // same look at them.
      if (this.known?.signed !== signed || !(ends.to || this.known.of === files))
        this.known = { signed, of: files, files: await knownOf(git, files, ends) };
      await cx.sleep(0);
      const focus = focusOf(files, this.known.files, { description, review });
      // A branch's page asked only for its words, and the rest is wanted once it has a list.
      const more = listed
        ? await askPull(
            (args) => exec("gh", args, { cwd: root, on, timeout: 4 * 60_000 }).catch(() => ({ code: 1 })),
            pull,
          )
        : facts;
      const range = { ...ends, to: ends.to ?? "HEAD" };
      let late = 0,
        isSure = true;
      if (focus.from === "review") {
        const last = reviewedAt(review);
        late = last ? await commitsSince(git, range, last) : 0;
      } else if (focus.from === "list" && (more?.editedAt ?? more?.openedAt)) {
        isSure = more.editedAt !== null;
        late = await commitsAfter(git, range, more.editedAt ?? more.openedAt);
      }
      const { below = null, above = [] } = more ?? {};
      return {
        focus,
        notes: warningsOf(focus, { late, isSure }),
        stack: below || above.length ? { below, above } : null,
      };
    } catch (error) {
      console.log(`tc-changes: couldn't sort the files: ${error?.message ?? error}`);
      return null; // All of them show then.
    }
  }
  git() {
    const { root, on } = this.panel;
    return (args) =>
      exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.quotePath=false", ...args], {
        cwd: root,
        on,
      });
  }
  // The files whose changes are on the page.
  wanted(about, files) {
    if (!about?.focus || this.view.all) return files;
    return viewOf(about.focus, { ...this.view, opened: this.page?.opened }).bands.map(({ file }) => file);
  }
  // Reads the changes of files that came onto the page after it was read, like ones opened from a row.
  fill(cx) {
    const { page, panel } = this;
    if (!page?.focus || this.lent || page.filling) return;
    const { files } = page,
      missing = shownHere(this.view.all ? files : page.shown).filter(({ path }) => !page.sections.has(path));
    if (!missing.length || files !== panel.files) return;
    page.filling = true;
    const { options } = panel,
      still = () => this.page === page && page.files === files && panel.options === options;
    cx.spawn(async (cx) => {
      let more = null;
      try {
        more = await this.readSections(missing, new Map(), options, still, cx);
      } finally {
        page.filling = false;
      }
      if (!more || !still()) return;
      page.sections = new Map([...page.sections, ...more]);
      this.holdPlace();
      this.compose();
      cx.notify();
      this.fill(cx);
    });
  }

  // ---- what of it shows

  // Changes that and keeps the section's head where it was, so what was pressed stays under the pointer.
  show(change, cx) {
    const { page } = this,
      headAt = () => page.items.findIndex(({ kind }) => kind === "fhead" || kind === "files"),
      was = headAt(),
      down = was < 0 ? 0 : this.tops()[was] - page.scroll.offset().y;
    this.deeper.clear();
    Object.assign(this.view, change);
    this.landed = null;
    this.compose();
    const at = headAt();
    if (at >= 0) this.hold(page.items[at], 0, down >= 0 && down < this.height ? down : 12);
    cx.notify();
    this.fill(cx);
  }
  showAll(all, cx) {
    if (all !== this.view.all) this.show({ all }, cx);
  }
  pickPart(part, cx) {
    this.looked++;
    this.panel.focusInput.set_value("");
    this.show({ part, words: "", hits: null }, cx);
  }
  openRow(file, cx) {
    if (!this.page.shown.includes(file)) {
      this.view.extra.add(file.path);
      this.compose();
      this.fill(cx);
    }
    this.goTo(file.path);
    cx.notify();
  }
  // The report in place of the page's files, and back to where you were in them.
  openReport(isUp, cx) {
    const { page } = this;
    if (isUp === this.inReport || (isUp && !page?.report?.report)) return;
    this.settle();
    this.deeper.clear();
    if (isUp) page.leftAt = page.scroll.offset().y;
    this.inReport = isUp;
    this.landed = null;
    this.want = null;
    this.compose();
    this.hold(page.items[0], 0, isUp ? 0 : -(page.leftAt ?? 0));
    cx.notify();
    if (!isUp) this.fill(cx);
  }
  openFromReport(path, cx) {
    this.openReport(false, cx);
    if (this.places(path)) this.goTo(path);
    else this.panel.toList(path, null, cx);
    cx.notify();
  }
  // Whether the page has room for a file. Past its limits List has it.
  places(path) {
    return shownHere(this.page.files).some((file) => file.path === path);
  }
  // One that was just written.
  showReport(report, cx) {
    this.page.report = report;
    this.holdPlace();
    this.compose();
    cx.notify();
  }
  // Finds files by your own words, a moment after the last letter.
  look(words, cx, wait = LOOK_MS) {
    const turn = ++this.looked,
      { page } = this;
    if (!page?.focus) return;
    if (!wordsOf(words).length) {
      if (this.view.words) this.show({ words: "", hits: null }, cx);
      return;
    }
    cx.spawn(async (cx) => {
      if (wait) await cx.sleep(wait);
      const { focus } = page,
        still = () => this.looked === turn && this.page === page && page.focus === focus;
      if (!still()) return;
      const { sha, to } = this.panel.base,
        hits = await findIn(this.git(), focus, { sha, to }, words);
      if (still() && hits) this.show({ words, hits, part: null }, cx);
    });
  }

  // Whether what a summary was read for, one session's last words, is about another than the one shown.
  quotesAnother(summary) {
    return summary?.of !== undefined && summary.of !== this.panel.location().target;
  }
  // Whether to read it again for the session shown now, asked at each draw and true once for each move.
  outdated() {
    if (!this.quotesAnother(this.page?.summary) || this.askedOf === this.panel.location().target) return false;
    this.askedOf = this.panel.location().target;
    return true;
  }

  async readSections(files, before, options, still, cx) {
    const { root, on, hasHead, base } = this.panel,
      out = new Map(),
      listed = shownHere(files);
    const plainNew = (file) => file.fresh || (!hasHead && file.status === "A");
    const chunks = [[]],
      diffs = new Map(),
      versions = new Map(),
      unread = new Set();
    let length = 0;
    for (const file of listed.filter((file) => !plainNew(file))) {
      length += file.path.length + (file.oldPath?.length ?? 0);
      if (length > COMMAND_MOST) {
        chunks.push([]);
        length = file.path.length;
      }
      chunks.at(-1).push(file);
    }
    const flags = diffFlags({ ...options, wholeFile: false }, { file: true });
    let failed = 0;
    const ask = async (chunk) => {
      const r = await exec(
        "git",
        [
          "--no-optional-locks",
          "--literal-pathspecs",
          "-c",
          "core.fsmonitor=false",
          "-c",
          "diff.autoRefreshIndex=false",
          "-c",
          "core.quotePath=false",
          "diff",
          ...(base ? [base.sha, ...(base.to ? [base.to] : [])] : []),
          ...flags,
          ...DIFF_FORMAT,
          "--",
          ...chunk.flatMap((file) => (file.oldPath ? [file.oldPath, file.path] : [file.path])),
        ],
        { cwd: root, on, timeout: 120000 },
      ).catch(() => null);
      // Past a few, it's git that fails and not a file.
      if (r?.code === 0 || chunk.length === 1 || ++failed > FAILS || !still())
        return [[chunk, r?.code === 0 ? r.stdout : null]];
      // One file too big for an answer fails all of them, so each half is asked for on its own.
      const half = chunk.length >> 1;
      return [...(await ask(chunk.slice(0, half))), ...(await ask(chunk.slice(half)))];
    };
    const answers = (await Promise.all(chunks.filter((chunk) => chunk.length).map(ask))).flat();
    if (!still()) return null;
    this.missed = false;
    for (const [chunk, output] of answers) {
      if (output === null) for (const file of chunk) unread.add(file.path);
      else for (const [path, lines] of splitDiff(output, chunk, versions)) diffs.set(path, lines);
    }
    // Where it came from counts too, since a file that only moved has no lines to tell by.
    const signed = ({ path, status, oldPath = "" }) =>
      `${status} ${oldPath}\n${versions.get(path) ?? ""}\n${diffs.get(path).join("\n")}`;
    // Herdr cuts off a script that runs too long at once, so a long read pauses to let it draw.
    let began = Date.now();
    const pause = async () => {
      if (Date.now() - began > SLICE) {
        await cx.sleep(0);
        began = Date.now();
      }
      return still();
    };
    for (let i = 0; i < listed.length; i += 8) {
      const some = listed.slice(i, i + 8);
      const texts = await Promise.all(
        some.map((file) => {
          return diffs.has(file.path) && before.get(file.path)?.sig === signed(file)
            ? undefined
            : this.panel.textOf(file.path);
        }),
      );
      if (!still()) return null;
      for (const [k, file] of some.entries()) {
        const known = before.get(file.path);
        if (unread.has(file.path) || texts[k] === null) this.missed = true;
        if (unread.has(file.path)) {
          out.set(file.path, known ?? { note: UNREAD });
          continue;
        }
        const lines = plainNew(file) ? null : (diffs.get(file.path) ?? []),
          text = texts[k] ?? null;
        // A file that couldn't be read has none, so the next refresh tries it again.
        const sig = texts[k] === null ? null : lines ? (diffs.has(file.path) ? signed(file) : "") : text;
        if (lines === null && text !== null && !text.includes("\0"))
          file.add = text ? text.split("\n").length - Number(text.endsWith("\n")) : 0;
        if (known && sig !== null && known.sig === sig) {
          out.set(file.path, known);
          continue;
        }
        // An untracked file's size is only known once it's read.
        if (oneLine(file)) {
          out.set(file.path, { sig });
          continue;
        }
        const steps = readSteps(file, lines, text, versions.get(file.path));
        let step = steps.next();
        for (; !step.done; step = steps.next()) if (!(await pause())) return null;
        out.set(file.path, { sig, ...step.value });
        if (!(await pause())) return null;
      }
    }
    return out;
  }

  // What the change does, from what's already written: no model is asked.
  async readSummary(first, cx) {
    const { panel } = this,
      { root, on, base, branch, hasHead, options } = panel,
      { compare } = options;
    if (compare === "pull") return this.pullSummary(base, options.pull);
    const unpushed = compare === "unpushed",
      isOne = compare === "commit",
      ahead = (unpushed || compare === "branch") && base?.ahead > 0;
    const log = hasHead
      ? await exec(
          "git",
          [
            "--no-optional-locks",
            "log",
            `--format=${COMMIT_FORMAT}`,
            ...(!ahead
              ? ["-1", ...(isOne ? [options.commit] : [])]
              : unpushed
                ? ["HEAD", "--not", "--remotes"]
                : [`${base.sha}..HEAD`]),
          ],
          { cwd: root, on },
        ).catch(() => null)
      : null;
    const all = log?.code === 0 ? parseCommits(log.stdout) : [],
      commits = ahead || isOne || compare === "last" ? all : [];
    const pull = ahead && !unpushed && !on ? await this.readPull(root, branch, first, cx) : null;
    const { target } = panel.location(),
      said = commits.length ? null : await this.readSaid(target, all[0]?.at ?? 0);
    return {
      ...summaryOf({
        compare,
        branch,
        commits,
        pull,
        said: said?.said,
        session: said?.session,
        loose: isOne ? 0 : (panel.loose ?? 0), // What isn't committed is no part of it.
      }),
      compare,
      of: commits.length || pull ? undefined : target,
      ...(pull && { raw: String(pull.body ?? "") }), // As it was written, for the list it may have.
    };
  }
  // A pull request's own words, or what its commits say where GitHub couldn't be asked.
  async pullSummary({ sha, to, facts }, link) {
    const { number, url } = pullOf(link),
      compare = "pull";
    if (facts) return { ...summaryOf({ compare, pull: { ...facts, number, url } }), compare };
    const said = await this.git()(["log", `--format=${COMMIT_FORMAT}`, `${sha}..${to}`]).catch(() => null),
      commits = said?.code === 0 ? parseCommits(said.stdout) : [],
      its = summaryOf({ compare, commits });
    return { ...its, ...(commits.length !== 1 && { title: `Pull request #${number}` }), compare, url };
  }

  // The branch's pull request, or null. Only a branch pushed somewhere can have one. The first page
  // waits for it a moment, so the words don't change under a reader; a later answer shows at the next refresh.
  async readPull(root, branch, first, cx) {
    const key = `${root}|${branch}`,
      known = this.pulls.get(key);
    if (known && Date.now() - known.at < PULL_AGAIN) return known.pull;
    const asked = { at: Date.now(), pull: known?.pull ?? null };
    this.pulls.set(key, asked);
    const ask = (async () => {
      const pushed = await exec("git", ["rev-parse", "--abbrev-ref", "@{upstream}"], { cwd: root }).catch(() => null);
      // A worktree's branch can track the default branch it was cut from, which has no request of its own.
      if (pushed?.code !== 0 || !pushed.stdout.trim().endsWith(`/${branch}`)) {
        asked.pull = null;
        return;
      }
      // Long enough for gh to renew your sign-in first, since one stopped halfway signs you out. Only the first page waits, and not for all of it.
      const r = await exec("gh", ["pr", "view", "--json", "number,title,body,url"], {
        cwd: root,
        timeout: 4 * 60_000,
      }).catch(() => null);
      let pull = null;
      try {
        pull = r?.code === 0 ? JSON.parse(r.stdout) : null;
      } catch {
        /* Not an answer. */
      }
      asked.pull = pull?.title ? pull : null;
    })().finally(() => (asked.answered = true));
    if (first) await Promise.race([ask, cx.sleep(PULL_WAIT)]);
    return asked.pull;
  }

  // What the shown session said when it finished, if that's newer than the last commit. Claude Code
  // keeps which session each of its processes runs, and each session's messages, in files.
  async readSaid(target, since) {
    const { on } = this.panel.location(),
      t = target && !on ? terminals().find((each) => each.address === target) : null;
    if (!t || (t.agent && t.agent !== "claude-code")) return null;
    try {
      const got = await hc(["get", target, "--json"]);
      const pid = got.code === 0 ? JSON.parse(got.stdout).foreground?.pid : null;
      if (!Number.isInteger(pid)) return null;
      const { session, folders } = await claudeSession(pid),
        { sessionId, cwd } = session ?? {};
      if (!/^[\w-]+$/.test(sessionId ?? "") || !cwd) return null;
      // Read through git, which brings `tail` along on Windows too.
      for (const claude of folders) {
        const tail = await exec(
          "git",
          [
            "-c",
            `alias.tc-tail=!tail -c ${TAIL} --`,
            "tc-tail",
            `${claude}/projects/${cwd.replace(/[^A-Za-z0-9]/g, "-")}/${sessionId}.jsonl`,
          ],
          { cwd: this.panel.root },
        );
        if (tail.code !== 0) continue;
        const said = lastSaid(tail.stdout);
        return said && said.at > since ? { said, session: sessionName(t, this.panel.root) } : null;
      }
      return null;
    } catch {
      return null;
    } // The files alone still say what changed.
  }

  // ---- the page's items

  compose() {
    const { page } = this;
    this.moving = null; // What was moving is of the page before.
    if (!page) return;
    const { files, summary, sections, opened } = page,
      items = [],
      used = new Map();
    const add = (key, item) => {
      const nth = used.get(key) ?? 0;
      used.set(key, nth + 1);
      items.push({ ...item, key: nth ? `${key}~${nth}` : key });
    };
    const body = (key, text, isBrief = false) => {
      if (!text) return;
      const { blocks } = piecesOf(text),
        // To its first words, past a heading over them.
        most = isBrief ? blocks.findIndex(({ kind }) => !/^h\d$/.test(kind)) + 1 || blocks.length : SUMMARY_PIECES,
        foldKey = `${key}|rest`,
        long = blocks.length > most + 1,
        open = opened.has(foldKey);
      blocks.forEach((block, index) => {
        if (!long || open || index < most)
          add(`${key}|${index}`, { kind: "piece", blocks, index, marks: [], path: null });
      });
      if (long) add(foldKey, { kind: "rest", foldKey, open });
    };
    if (this.inReport && !page.report?.report) this.inReport = false; // The one that was up no longer holds.
    if (this.inReport) {
      this.report.items(add);
      Object.assign(page, { items, changes: [], shown: [] });
      return;
    }
    add("title", { kind: "title" });
    const { focus } = page,
      inFocus = Boolean(focus) && !this.view.all;
    // The list is drawn as rows, so the words over it leave it out. Only the first of them stay open, so the files are on the first screen.
    if (inFocus) body("summary", focus.from === "list" ? bodyOf(summary.body, files).trim() : summary.body, true);
    else body("summary", summary.body);
    const commits =
      summary.commits.length <= CAPS.commits + 1 || opened.has("commits")
        ? summary.commits
        : summary.commits.slice(0, CAPS.commits);
    for (const commit of commits) {
      const key = `commit|${commit.sha}`,
        open = opened.has(key);
      add(key, { kind: "commit", commit, foldKey: key, open });
      if (open) body(`${key}|body`, commit.body);
    }
    if (summary.commits.length > CAPS.commits + 1)
      add("commits", { kind: "commits", count: summary.commits.length - commits.length });
    if (page.report) add("report", { kind: "rentry" });
    if (page.stack) add("stack", { kind: "fstack", ...page.stack });
    if (files.length && !inFocus) add("files", { kind: "files" });
    page.biggest = biggestFirst(files).slice(0, CAPS.listed); // Here and not as it draws, since there can be thousands.
    const here = new Set(shownHere(files)),
      names = shortNames(files.map((file) => file.path));
    this.names = new Map(files.map((file, i) => [file.path, names[i]]));
    this.widest = Math.max(0, ...files.map(totalsPx)); // Of all their counts.
    const shown = inFocus ? viewOf(focus, { ...this.view, opened }) : null;
    if (shown) this.focusItems(shown, add);
    const onPage = (page.shown = (
      shown ? shown.bands.map(({ file }) => file) : files.filter((file) => here.has(file) || oneLine(file))
    ).slice(0, CAPS.files));
    let before = false;
    for (const [i, file] of onPage.entries()) {
      const { path } = file,
        section = sections.get(path),
        note = oneLine(file) ?? (section && !section.page && !section.items ? section.note : null),
        alone = note !== null,
        its = shown?.bands[i];
      // Files with nothing under them sit together, like a list.
      add(`${path}|file`, {
        kind: "file",
        path,
        file,
        alone,
        close: alone && before,
        note: note ?? (file.status === "A" ? "New" : null),
        change: alone,
      });
      before = alone && !its?.why;
      if (its?.why) add(`${path}|why`, { kind: "fwhy", path, why: its.why });
      const parts = section?.page ? pageItems(section.page, { opened, path }) : (section?.items ?? []),
        beside = its && section?.items ? piecesBeside(parts, its) : new Set();
      const put = (part) => {
        const block = part.kind === "piece" ? part.blocks[part.index] : null;
        add(`${path}|${part.kind}|${block ? block.kind + hash(block.text) : (part.key ?? part.id ?? part.line)}`, {
          ...part,
          foldKey: part.key,
          path,
          file,
        });
      };
      for (const part of parts) if (!beside.has(part.id)) put(part);
      // What's in the file and about something else, under one row, in the order it has there.
      if (beside.size) {
        const foldKey = `${path}|beside`,
          open = opened.has(foldKey);
        add(foldKey, { kind: "fbeside", path, count: beside.size, foldKey, open });
        if (open) for (const part of parts) if (beside.has(part.id)) put(part);
      }
    }
    if (shown) {
      if (files.length > onPage.length) add("end", { kind: "fend", count: files.length });
    } else if (onPage.length < files.length) add("past", { kind: "past", count: files.length - onPage.length });
    page.items = items;
    page.changes = items.flatMap((item, i) => (item.change ? [i] : []));
  }

  // The rows over the files: how much there is, and each with why.
  focusItems({ rows, sum, left = undefined }, add) {
    const { page } = this,
      { words, hits, part } = this.view,
      said = words && hits ? (sum.count ? count(sum.count, "file matches", "files match") : "Nothing matches") : null;
    add("files", { kind: "fhead", sum, left, all: page.files.length, said, notes: said || part ? [] : page.notes });
    if (!said && !sum.count) add("none", { kind: "fnone", label: "Nothing here needs a close look" });
    for (const row of rows) add(row.key, row);
  }
  // Whether the rows' whys have a line of their own at this width.
  stacksAt(column) {
    const { items } = this.page;
    if (this.stacks?.items !== items || this.stacks.column !== column)
      this.stacks = { items, column, is: stacksUp(items, this.names, column) };
    return this.stacks.is;
  }

  // Opens or folds the page's list of files or commits. Folded, its button stays where it was, or a long list would
  // leave the page far down in code it had not reached yet.
  toggleList(kind, cx) {
    const at = () => this.page.items.findIndex((item) => item.kind === kind),
      folds = this.page.opened.has(kind),
      i = at();
    const under =
      folds && i >= 0 ? this.tops()[i] + this.heightOf(this.page.items[i]) - this.page.scroll.offset().y : null;
    if (folds || kind === "files") this.flip(kind);
    else this.toggle(kind, cx); // Its button holds still, and files change their order, so neither can slide.
    cx.notify();
    if (under !== null && at() >= 0) this.hold(this.page.items[at()], 1, under);
  }

  flip(key) {
    const { opened } = this.page;
    if (opened.has(key)) opened.delete(key);
    else opened.add(key);
    this.landed = null;
    this.compose();
  }
  // Opens or closes what's under `key` in place. What it adds to the page or takes from it are items of their own, which
  // move as one, and stay on the page until they have closed.
  toggle(key, cx) {
    this.settle();
    const { page } = this,
      { motion } = this.panel,
      name = `reader-${key}`,
      open = !page.opened.has(key),
      { items, changes } = page;
    cx.notify();
    this.flip(key);
    // One run of items, found by where the two pages part: a key can move on to a later item with the same words.
    const [more, less] = open ? [page.items, items] : [items, page.items],
      from = more.findIndex((item, i) => item.key !== less[i]?.key),
      moves = more.slice(from, from + more.length - less.length);
    if (from < 0 || !moves.length) return motion.fold(name, open, cx); // It opens inside an item.
    const tall = moves.reduce((sum, item) => sum + this.heightOf(item), 0);
    motion.fold(name, open, cx, tall);
    if (!motion.folds.has(name)) return;
    this.moving = { key, name, open, tall, keys: new Set(moves.map((item) => item.key)) };
    if (!open) Object.assign(page, { items, changes });
  }
  // The page as it is once what was moving is done.
  settle() {
    if (this.moving) this.compose();
  }

  // ---- where the page is scrolled to

  // Asked for several times a draw, so it's added up again only once a height or the items have changed.
  tops() {
    const { page } = this,
      {
        items,
        heights: { turn },
      } = page;
    if (page.placed?.items !== items || page.placed.turn !== turn)
      page.placed = { items, turn, tops: topsOf(items.map((item) => this.heightOf(item))) };
    return page.placed.tops;
  }
  // What an item measured, or about what it will before its first draw.
  heightOf(item) {
    const known = this.page.heights.get(item.key);
    if (known !== undefined) return known;
    if (/^f[a-z]/.test(item.kind) && !["file", "files", "fold"].includes(item.kind))
      return focusTall({ ...item, stacked: this.stacks?.is });
    if (item.kind === "code") return 52 + item.rows.length * 18;
    if (item.kind === "gone" && !item.open && !isShort(item)) return ROW + 20;
    const text = item.kind === "piece" ? item.blocks[item.index].text : item.text;
    return 18 + 26 * Math.ceil((text?.length ?? 1) / 75);
  }

  // Keeps the point `share` of the way into an item `down` from the view's top, while heights settle.
  hold({ key, path, line }, share, down) {
    this.held = { key, path, line, share, down, until: Date.now() + HOLD, moved: true, anchor: null };
  }

  // New heights above would move the words being read, so what's a third of the way down the view,
  // about where the eyes are, stays there. The page's top stays its top.
  holdPlace() {
    const { page } = this,
      now = Date.now();
    // A page that moves on its own is still at the item jumped to.
    if (this.landed && page?.items.length) {
      this.reading();
      if (this.landed) this.landed.y = null;
    }
    if (this.held && now < this.held.until) {
      this.held.until = now + HOLD;
      return;
    }
    if (!page?.items.length) return;
    const y = page.scroll.offset().y,
      down = page.scroll.viewport_size().height / 3;
    if (y <= 0 || !down) return;
    const tops = this.tops(),
      at = Math.min(
        page.items.length - 1,
        tops.findLastIndex((top) => top <= y + down),
      );
    this.hold(page.items[at], (y + down - tops[at]) / (this.heightOf(page.items[at]) || 1), down);
  }

  // The empty child to scroll to, if any. As tall as the view, it lands exactly where it starts.
  anchor() {
    const { page } = this;
    if (this.want) this.goToWanted();
    const { held } = this;
    if (!held) return null;
    if (held.moved) {
      const at = this.find(held),
        tall = page.scroll.viewport_size().height;
      if (at < 0) {
        this.held = null;
        return null;
      }
      if (!tall) return null;
      const tops = this.tops(),
        top = tops[at] + this.heightOf(page.items[at]) * held.share - held.down;
      held.anchor = { top: Math.max(0, Math.min(Math.round(top), tops.at(-1) + AFTER - tall)), tall };
      held.moved = false;
      page.scroll.scroll_to_item(0);
    } else if (Date.now() > held.until) {
      this.held = null;
      return null;
    }
    return held.anchor;
  }

  // Puts an item near the top, a file's bar right under the header.
  jump(at) {
    const item = this.page.items[at],
      down = item?.kind === "file" ? distance.blocks - gapOver(item) : ABOVE;
    if (!item) return;
    this.hold(item, 0, down);
    this.landed = { key: item.key, path: item.path, line: item.line, y: null };
  }

  // To a file, or the item nearest a line of it. Asked for before its changes are there, it waits.
  goTo(path, line = null) {
    if (this.inReport) {
      this.inReport = false; // Its page has no files to go to.
      this.unread = true;
      this.compose();
    }
    this.want = { path, line };
  }
  // To the page's top.
  goToTop() {
    this.want = null;
    if (this.page?.items.length) this.jump(0);
  }
  goToWanted() {
    const { path, line } = this.want,
      { sections, files } = this.page;
    if (files !== this.panel.files) return; // Still the page of what was compared before, which may not have it.
    // One that Focus leaves out comes onto the page once it's asked for.
    if (this.page.focus && !this.view.all && !this.page.shown.some((file) => file.path === path)) {
      const file = files.find((each) => each.path === path);
      if (file && !this.view.extra.has(path)) {
        this.view.extra.add(path);
        this.compose();
        this.unread = true; // Its changes, which this draw asks for.
      }
    }
    if (line !== null && !sections.has(path) && shownHere(files).some((file) => file.path === path)) return;
    this.want = null;
    this.jump(this.nearest(path, line));
  }
  // Where an item is now, or the nearest part of its file once it has changed itself.
  find({ key, path, line }) {
    const at = this.page.items.findIndex((item) => item.key === key);
    return at < 0 && path ? this.nearest(path, line) : at;
  }
  // What a file shows nearest above a line of it, else its bar, or -1. A row that only leads to List
  // isn't a place in the file.
  nearest(path, line) {
    const { items } = this.page;
    let at = items.findIndex((item) => item.path === path),
      best = 0;
    if (line)
      items.forEach((item, i) => {
        if (item.path === path && item.kind !== "more" && item.line > best && item.line <= line) {
          at = i;
          best = item.line;
        }
      });
    return at;
  }

  // The item being read: the one jumped to, until the page is scrolled, else the last to start in
  // the top of the view.
  reading() {
    const { page, landed } = this,
      y = page.scroll.offset().y,
      at = landed ? this.find(landed) : -1;
    if (landed) {
      if (at >= 0 && this.held) return at;
      landed.y ??= y;
      if (at >= 0 && landed.y === y) return at;
      this.landed = null;
    }
    return Math.min(
      page.items.length - 1,
      Math.max(
        0,
        this.tops().findLastIndex((top) => top <= y + ABOVE + 1),
      ),
    );
  }
  // Which change that is, from 0, or -1 while still in the summary. A file's bar is its first one's.
  changeAt() {
    const { items, changes } = this.page,
      at = this.reading(),
      first = items[at]?.kind === "file" ? changes.findIndex((i) => i >= at && items[i].path === items[at].path) : -1;
    return first >= 0 ? first : changes.findLastIndex((i) => i <= at);
  }
  // The file and line being read, or null in the summary.
  place() {
    const item = this.page?.items[this.page.items.length ? this.reading() : 0];
    return item?.path ? { path: item.path, line: item.line ?? null } : null;
  }

  stepChange(by) {
    if (!this.page?.changes?.length) return;
    const { changes } = this.page,
      now = this.changeAt(),
      next = now < 0 ? (by > 0 ? 0 : changes.length - 1) : (now + by + changes.length) % changes.length;
    this.jump(changes[next]);
  }
  stepFile(by) {
    const files = this.page?.items.flatMap((item, i) => (item.kind === "file" ? [i] : [])) ?? [];
    if (!files.length) return;
    const now = files.findLastIndex((i) => i <= this.reading());
    this.jump(files[Math.max(0, Math.min(files.length - 1, now + by))]);
  }

  // Ticks the file being read and goes to the next one still to look at.
  viewedNext(cx) {
    const path = this.place()?.path,
      file = this.page?.files.find((each) => each.path === path);
    if (!file) return;
    const was = file.viewed,
      on = (cx) => {
        // A new file is ticked a moment later, when you may have gone on by yourself.
        if (!was && (this.want || this.place()?.path !== path)) {
          cx.notify();
          return;
        }
        const { files, shown } = this.page,
          next = nextUnviewed(
            shown,
            shown.findIndex((each) => each.path === path),
          );
        if (next >= 0) this.goTo(shown[next].path);
        else if (file.viewed && was) this.panel.toList(files.find((each) => !each.viewed)?.path ?? null, null, cx);
        cx.notify();
      };
    if (file.viewed) on(cx);
    else this.panel.toggleViewed(cx, file, on);
  }

  scrolled(cx) {
    this.held = null;
    this.scrolledAt = Date.now();
    if (this.landed) this.landed.y ??= this.page.scroll.offset().y;
    if (this.watching) return;
    this.watching = true;
    // The wheel's own move shows in the offset only after the next frame.
    cx.spawn(async (cx) => {
      await cx.sleep(30);
      this.watching = false;
      this.follow(cx);
    });
  }
  follow(cx) {
    if (this.moved()) cx.notify();
  }
  // Whether the page was scrolled past what's drawn, or the floating bar is out of date.
  moved() {
    if (!this.page?.files.length) return false; // Nothing of it is drawn.
    this.page.at = this.page.scroll.offset().y; // For the next copy, which can't ask the handle any more.
    return Math.abs(this.page.at - this.drawnAt) > this.ahead() / 2 || this.barState() !== this.drawnBar;
  }
  barState() {
    const at = this.changeAt(),
      path = this.place()?.path;
    return path ? `${Math.max(0, at)}|${path}|${this.landed?.path ?? ""}` : ""; // With the file whose own bar is lit.
  }

  // ---- drawing

  picture(block, path, cx) {
    const { page, panel } = this,
      id = `${path}|${block.src}`,
      known = page.images.get(id);
    if (known && !known.old) return known;
    const from = !panel.on && path ? under(panel.root, path) : null;
    let now = { ...(known?.path || !from ? { ...known, loading: !known?.path } : waits(block.src, from)), old: false };
    const asked = now;
    page.images.set(id, asked);
    cx.spawn(async (cx) => {
      // Another machine's pictures can't be read from here. With nothing to wait for, this is still
      // the draw that asked, when a redraw can't be.
      if (!from) await cx.sleep(0);
      const copy =
        from &&
        (await pictureIn(copyImage, block.src, from, cx, (more) => {
          if (known?.path || page.images.get(id) !== now) return;
          page.images.set(id, (now = { ...now, ...more }));
          cx.notify();
        }));
      if (page.images.get(id) === now) page.images.set(id, { ...copy, loading: false });
      cx.notify();
    });
    return asked;
  }

  // A file's pieces that a link can go to, and what's in them. One list for all its links, since its headings are found by it.
  headed(path) {
    const all = this.page.sections.get(path)?.page?.pieces;
    if (!all) return { pieces: [], blocks: null };
    if (!this.heads.has(all)) {
      const pieces = all.filter(({ block }) => block);
      this.heads.set(all, { pieces, blocks: pieces.map(({ block }) => block) });
    }
    return this.heads.get(all);
  }
  // What resting on a link says, as `openLink` has it.
  linkSays(t, path) {
    const { root } = this.panel;
    return (url) =>
      saysIn(
        t,
        { path: under(root, path), blocks: url.startsWith("#") ? this.headed(path).blocks : null },
        { inFiles: under(root, ""), away: Boolean(this.panel.on) },
      )(url);
  }
  // A link to the web opens there, one to a heading goes to it, and one to a file of this checkout opens in Files. Any
  // other file opens as from a link anywhere else.
  openLink(url, path, cx) {
    if (!url) return;
    if (url.startsWith("#")) {
      const { pieces, blocks } = this.headed(path),
        at = blocks && sectionOf({ blocks }, url);
      if (at === -1) this.goTo(path);
      else if (at !== null) {
        this.unfold(path, pieces[at].line);
        this.goTo(path, pieces[at].line);
      }
      if (at !== null) cx.notify();
      return;
    }
    if (/^https?:/i.test(url)) {
      if (!pressPull(url)) openOut(url, cx);
      return;
    }
    if (!path || isOtherAddress(url)) return;
    const { root } = this.panel,
      top = under(root, ""),
      { path: file, line, section } = partsOf(this.panel.on ? url : url.replace(/^~(?=[\\/])/, home())),
      abs = resolvePath(file, under(root, path));
    if (!abs) return;
    const isHere = abs.toLowerCase().startsWith(top.toLowerCase()),
      isShown = ["docs", "files"].includes(goesTo(abs)); // By Files, which on another machine says it isn't.
    const show = () => this.panel.showInFiles(root, abs.slice(top.length), line, false, section && `#${section}`);
    if (isHere && !this.panel.on && mayBeFolder(abs))
      cx.spawn(async () => ((await isFolder(abs)) ? openOrSay(abs) : show()));
    else if (isHere && (isShown || this.panel.on)) show();
    else if (this.panel.on) notify({ title: "That file is on another computer", level: "info" });
    else cx.spawn(() => openOrSay(abs, { line, section }));
  }

  // Opens the fold a line of a file is in, if any.
  unfold(path, line) {
    const fold = this.page.items.find(
      (item) =>
        item.kind === "fold" && !item.open && item.path === path && item.line <= line && line < item.line + item.count,
    );
    if (fold) {
      this.page.opened.add(fold.foldKey);
      this.compose();
    }
  }

  // What's left of the panel inside the page's margins, which a page at full width takes all of.
  pad() {
    return this.panel.width < 480 ? 18 : 36;
  }
  room() {
    return this.panel.width - 2 * this.pad();
  }
  across() {
    const { width } = this.panel,
      pad = this.pad(),
      column = columnOf(this.room(), this.panel.wide("reader")),
      left = Math.round((width - column) / 2);
    return { left, column, reach: left - pad, past: left - pad, height: this.height };
  }

  ahead() {
    return Math.min(AHEAD * (this.height || 1000), AHEAD_MOST);
  }
  // Only what's in view or near it is drawn, as a line of code takes 0.2ms and a page can
  // have thousands. The rest keep their place by height, and the ones never drawn at this width and font
  // take turns until each has been, so a jump lands where it should.
  nearby(column, at) {
    const { page } = this,
      tops = this.tops(),
      tall = this.height || 1000,
      ahead = this.ahead(),
      size = `${column}|${pageFont()}|${textLayout()}|${settings().font_size}|${settings().terminal_line_height}`;
    if (page.size !== size) {
      if (page.size) this.holdPlace();
      page.size = size;
      page.measured.clear();
    }
    this.drawnAt = page.at = at;
    // What's under a fold is near for where it is while that's shut, too, but not what's in it, which can be a whole file.
    let shut = 0;
    return page.items.map((item, i) => {
      const inside = this.moving?.keys.has(item.key);
      if (inside) shut += tops[i + 1] - tops[i];
      return (inside ? [0] : [0, shut]).some(
        (less) => tops[i + 1] - less >= at - ahead && tops[i] - less <= at + tall + ahead,
      );
    });
  }

  render(t, cx) {
    if (this.moving && !this.panel.motion.folds.has(this.moving.name)) this.settle();
    const { page, moving } = this,
      zoom = settings().zoom ?? 1,
      across = this.across(),
      anchor = this.anchor(),
      near = this.nearby(across.column, anchor?.top ?? page.scroll.offset().y);
    if (this.unread) {
      this.unread = false;
      this.fill(cx);
    }
    this.drawnBar = this.barState();
    // Neighbors that aren't drawn share one empty child, since even that many empty ones take too long.
    const all = [],
      inside = [],
      leave = () => {
        if (space) children.push(div().h(space).flex_none());
        space = 0;
      };
    // Learning heights waits until the page holds still, since each step of a scroll or a fold needs the time.
    const tops = this.tops(),
      still = !moving && Date.now() - this.scrolledAt >= RESTS;
    let spent = 0,
      waiting = false,
      space = 0,
      children = all,
      at = -1;
    page.items.forEach((item, i) => {
      // What moves is in a box of its own.
      const into = moving?.keys.has(item.key) ? inside : all;
      if (into !== children) {
        leave();
        children = into;
        if (into === inside) at = all.length;
      }
      const known = page.measured.has(item.key);
      if (!near[i] && (known || !still || spent > BATCH)) {
        waiting ||= !known;
        space += this.heightOf(item);
        return;
      }
      leave();
      const began = performance.now(),
        drawn = this.draw(item, t, across, cx);
      if (!near[i]) spent += performance.now() - began;
      page.measured.add(item.key);
      children.push(
        div()
          .id(`item-${page.id}|${item.key}`)
          .pl(across.left)
          .w_full()
          .flex_none()
          .on_size_change((size, cx) => {
            const height = size.height / zoom;
            if (height === page.heights.get(item.key)) return;
            // One above the view that wasn't the height it was taken for would push the words down.
            if (!this.held && tops[i] < page.scroll.offset().y) this.holdPlace();
            page.heights.set(item.key, height);
            if (this.held) {
              this.held.moved = true;
              cx.notify();
            }
          })
          .child(drawn),
      );
    });
    leave();
    if (at >= 0) all.splice(at, 0, ...this.panel.motion.folded(moving.name, moving.open, () => inside));
    if (waiting && !this.learning) {
      this.learning = true;
      cx.spawn(async (cx) => {
        await cx.sleep(still ? 16 : RESTS);
        this.learning = false;
        cx.notify();
      });
    }
    return div()
      .id("reader")
      .flex_1()
      .min_h(0)
      .w_full()
      .relative()
      .on_size_change((size, cx) => {
        if (size.height / zoom !== this.height) {
          this.height = size.height / zoom;
          cx.notify();
        }
      })
      .on_window_mouse_move((_e, cx) => this.follow(cx)) // A drag of the scrollbar.
      .child(
        v_flex()
          .id(`reader-${page.id}`)
          .size_full()
          .font_family(uiFont())
          .map(copiesPlainly)
          .overflow_y_scroll()
          .track_scroll(page.scroll)
          .on_scroll_wheel((_e, cx) => this.scrolled(cx))
          .children(
            down(
              page.scroll,
              anchor && div().id("scroll-anchor").absolute().left(0).w(1).top(anchor.top).h(anchor.tall),
            ),
          )
          .children(all)
          .child(div().h(AFTER).flex_none())
          .map((el) => this.pairs.inReader(el, page)),
      )
      .children(scrollBar(t, `reader-${page.id}`, page.scroll))
      .when(this.drawnBar !== "" && page.changes.length > 0, (e) => e.child(this.bar(t)));
  }

  draw(each, t, across, cx) {
    const { moving } = this,
      item = moving && each.foldKey === moving.key ? { ...each, open: moving.open } : each; // Still the page from before it closed.
    const { column } = across,
      box = () => div().w(column),
      { kind } = item;
    if (kind === "title") return this.title(t, column);
    const ofReport = this.report.draw(item, t, column);
    if (ofReport) return ofReport;
    const inFocus = drawFocus(this, kind === "frow" ? { ...item, stacked: this.stacksAt(column) } : item, t, column);
    if (inFocus) return inFocus;
    if (kind === "fbeside")
      return box()
        .pt(distance.blocks)
        .child(
          this.band(
            `beside-${item.key}`,
            `${item.open ? "Hide" : "Show"} ${count(item.count, "other change", "other changes")}`,
            item,
            t,
          ),
        );
    if (kind === "commit") return this.commit(item, t, column);
    if (kind === "files") return this.fileLines(t, column);
    if (kind === "file") return this.fileBand(item, t, column);
    if (kind === "code") return this.code(item, t, column);
    if (kind === "gone") return this.gone(item, t, column);
    if (kind === "piece") {
      const block = item.blocks[item.index],
        marks = item.marks.map(([from, to]) => [from, to, lookOf(t).fresh]),
        head = block.kind === "h2" || block.kind === "h3",
        // By its place in the page, so the line stays where it is while the file is read again.
        pair = this.pairs.inPage(
          t,
          `${this.page.id}|${item.path}`,
          item.blocks,
          item.index,
          across,
          (b) => this.picture(b, item.path, cx),
          under(this.panel.root, item.path),
        );
      if (pair === COVERED) return div();
      return drawPiece(t, `${this.page.id}|${item.key}`, item.blocks, item.index, across, {
        owner: this,
        key: `${this.panel.root}|${item.path}`,
        group: pair,
        onLink: (url, cx) => this.openLink(url, item.path, cx),
        linkSays: this.linkSays(t, item.path),
        picture: (b) => this.picture(b, item.path, cx),
        fresh: pair ? item.pairFresh : item.fresh,
        marks: head || block.kind === "front" ? [] : marks,
        code: { removed: item.removed },
        found: head ? marks : [],
        freshNames: item.names,
        picks: chooses(`${this.page.id}|${item.key}`, true),
      });
    }
    if (kind === "old") {
      const wide = ["code", "table", "front"].includes(item.like);
      const { size, line } = wide ? { size: typeSize.lead, line: readingLine } : readingBody();
      return box()
        .pt(distance.next)
        .text_size(size)
        .line_height(line)
        .when(!wide, reading)
        .text_color(t.dim)
        .child(
          div()
            .pl(item.inset ? listInset(size) : 0)
            .child(this.oldWords(item, t)),
        );
    }
    if (kind === "fold")
      return box()
        .py(distance.blocks)
        .child(
          this.band(
            `fold-${item.key}`,
            `${item.open ? "Hide" : "Show"} ${count(item.count, "line", "lines")}`,
            item,
            t,
          ),
        );
    if (kind === "rest")
      return box()
        .pt(distance.next)
        .child(this.band("rest", item.open ? "Show less" : "Show the rest", item, t));
    const button = (id, label, onClick, top) =>
      box()
        .pt(top)
        .child(h_flex().child(quiet(id, label, t, onClick)));
    if (kind === "commits")
      return button(
        "more-commits",
        item.count ? `Show ${count(item.count, "earlier commit", "earlier commits")}` : "Show fewer commits",
        (cx) => this.toggleList("commits", cx),
        distance.ends,
      );
    if (kind === "past")
      return button(
        "past",
        `Open ${count(item.count, "more file", "more files")} in List`,
        (cx) => this.panel.toList(null, null, cx),
        distance.sections,
      );
    return button(
      `more-${item.key}`,
      `Open ${item.lines ? count(item.lines, "more changed line", "more changed lines") : count(item.changes, "more change", "more changes")} in List`,
      (cx) => this.panel.toList(item.path, item.line, cx),
      distance.next,
    );
  }

  // The page before it's read: its title and what that's from, the list of its files, and the first one's change.
  bars(t, come) {
    const { left, column } = this.across(),
      size = titleSize(column),
      { files } = this.panel,
      title = come && this.page?.summary?.title,
      source = come && this.page?.summary && this.sourceOf(this.page.summary);
    return v_flex()
      .pl(left)
      .w(left + column)
      .child(div().h(distance.sections))
      .child(bar(t, title ? drawnPx(title, size) : Math.min(column * 0.6, 340), size, Math.round(size * titleLine)))
      .child(div().h(distance.next))
      .child(bar(t, source ? drawnPx(source, TEXT) : Math.min(column * 0.5, 270), TEXT, Math.round(TEXT * 1.5)))
      .child(div().h(distance.blocks + distance.sections))
      .child(
        h_flex()
          .justify_between()
          .child(bar(t, 58, typeSize.subheading, 26))
          .child(bar(t, 60, TEXT, 26)),
      )
      .child(div().h(distance.near))
      .children(
        [220, 96, 64, 140, 88].map((wide, i) =>
          fainter(h_flex(), i * 0.7)
            .h(32)
            .gap(distance.next)
            .items_center()
            .child(block(t, 12, 12, 3))
            .child(
              div()
                .flex_1()
                .min_w(0)
                .child(bar(t, come && files[i] ? drawnPx(files[i].path.split("/").at(-1), TEXT) : wide, TEXT, 32)),
            )
            .child(bar(t, 44, TEXT, 32).flex_none()),
        ),
      )
      .child(div().h(FILE_GAP))
      .child(fainter(div(), 3).child(block(t, column, 36, lookOf(t).box)))
      .child(div().h(distance.near + distance.blocks))
      .child(fainter(div(), 4).child(bar(t, 120, TEXT, 26)))
      .child(fainter(div(), 5).child(block(t, column, 150, lookOf(t).box)));
  }

  // Where the page's words are from.
  sourceOf({ from, number, commits, at, session, note, compare }) {
    if (compare === "unpushed" && from)
      return `${at ? `Committed ${day(at, { spelled: true })}, not` : "Not"} on GitHub yet${note}`;
    const source =
      {
        pull: `From pull request #${number}`,
        commit: "From the commit message",
        commits: `From ${thousands(commits.length)} commit messages`,
        session: `From what ${called(session)} last said`,
      }[from] ?? "No commit or pull request describes this yet";
    return `${source}${at ? `, ${day(at, { spelled: true })}` : ""}${note}`;
  }
  title(t, column) {
    const { title, url, at } = this.page.summary;
    const size = titleSize(column);
    return div()
      .w(column)
      .pt(distance.sections)
      .pb(distance.blocks)
      .child(div().text_size(size).line_height(titleLine).map(textStyle.title).map(titled(size)).child(pretty(title)))
      .child(
        h_flex()
          .pt(distance.next)
          .text_size(TEXT)
          .line_height(LINE_TALL)
          .text_color(t.dim)
          .child(
            h_flex()
              .id("summary-source")
              .min_w(0)
              .gap(OUT_GAP)
              .items_center()
              .when(Boolean(url || at), (e) =>
                e.map(tipOn(t, "summary-source", url ? "Open on GitHub" : momentTip(at))),
              )
              .when(Boolean(url), (e) =>
                e
                  .cursor_pointer()
                  .hover((s) => s.text_color(t.foreground))
                  .on_click((_e, cx) => openPage(url, cx)),
              )
              .child(
                div()
                  .min_w(0)
                  .child(pretty(this.sourceOf(this.page.summary))),
              )
              .children(url ? [outArrow(t)] : []),
          ),
      );
  }

  commit({ commit, foldKey, open, key }, t, column) {
    const body = Boolean(commit.body);
    return div()
      .w(column)
      .child(
        h_flex()
          .id(`row-${key}`)
          .ml(-distance.side)
          .mr(-distance.side)
          .px(distance.side)
          .py(distance.near)
          .gap(distance.next)
          .items_start()
          .rounded(lookOf(t).corner)
          .map(offersCopy("Copy commit hash", commit.sha, { leaving: (cx) => putOut(t, cx) }))
          .when(body, (e) =>
            e
              .cursor_pointer()
              .map(lights(t, `row-${key}`))
              .on_click((_e, cx) => this.toggle(foldKey, cx)),
          )
          .child(
            h_flex()
              .h(24)
              .w(ICON)
              .flex_none()
              .items_center()
              .when(body, (e) => e.text_color(t.dim).child(foldArrow(t, `arrow-${key}`, open))),
          )
          .child(div().flex_1().min_w(0).text_size(typeSize.body).line_height(BODY_TALL).child(pretty(commit.title)))
          .when(Boolean(commit.area) && column >= NARROW, (e) =>
            e.child(
              div()
                .flex_none()
                .max_w(140)
                .truncate()
                .text_size(TEXT)
                .line_height(BODY_TALL)
                .text_color(t.dim)
                .child(commit.area),
            ),
          )
          .child(
            div()
              .id(`when-${key}`)
              .flex_none()
              .text_size(TEXT)
              .line_height(BODY_TALL)
              .text_color(t.dim)
              .map(tipOn(t, `when-${key}`, momentTip(commit.at)))
              .child(day(commit.at)),
          ),
      );
  }

  // One line for each file: what it is, where in it the changes are, and how much. A click goes to it. A list too long
  // to show whole starts with the biggest changes, and opened it goes by path, as the page under it does.
  fileLines(t, column) {
    const { files, sections, opened, items } = this.page,
      all = files.length <= CAPS.listed + 2 || opened.has("files"),
      listed = all ? files.slice(0, CAPS.files) : this.page.biggest;
    const sum = (name) => files.reduce((n, file) => n + file[name], 0),
      viewed = files.filter((file) => file.viewed).length,
      onPage = new Set(items.map((item) => item.path));
    // The totals sit over the pairs they add up, so nothing in the list needs more room than the widest of them.
    const total = { add: sum("add"), del: sum("del") },
      narrow = column < NARROW;
    const pairs = BAND_IN + Math.max(...[total, ...listed].map(totalsPx));
    // On a narrow panel a note shows only where it leaves the name whole, past the letter's and the row's own space.
    const fits = (file, note) =>
      note && textPx(this.names.get(file.path) + note, TEXT) + pairs + 32 + 3 * distance.next <= column;
    // On a narrow panel the viewed count leaves before it would push the totals out, and then how the list is sorted.
    const label = `${this.panel.limited ? "First " : ""}${count(files.length, "file", "files")}`,
      notes = [!all && "Biggest first", viewed > 0 && `${thousands(viewed)} viewed`].filter(Boolean);
    const roomy = () =>
      textPx(label, typeSize.subheading) * 1.06 +
        notes.reduce((px, note) => px + textPx(note, TEXT) + distance.next, 0) +
        pairs +
        2 * distance.next <=
      column; // 18 is semibold, a little wider.
    const switches = Boolean(this.page.focus);
    if (switches) notes.splice(0); // Its switch takes their room, and is where Focus has it.
    while (notes.length && !roomy()) notes.pop();
    return div()
      .id("file-lines")
      .w(column)
      .pt(distance.sections)
      .map((el) => this.panel.still.on(el))
      .child(
        h_flex()
          .h(ROW)
          .mb(distance.near)
          .gap(distance.next)
          .items_center()
          .child(div().text_size(typeSize.subheading).map(textStyle.section).child(label))
          .children(notes.map((note) => div().flex_none().text_size(TEXT).text_color(t.dim).child(note)))
          .when(switches && textPx(label, typeSize.subheading) * 1.06 + pairs + modePx() + 40 <= column, (e) =>
            e.child(totals(t, total)),
          )
          .child(div().flex_1())
          .child(switches ? modeSwitch(this, t) : totals(t, total).mr(BAND_IN)),
      )
      .children(
        listed.map((file) => {
          const ink = file.viewed ? stepsBack(t) : t;
          // A name keeps its whole self while its note does too, and past that at least 45% of the line.
          const note = sections.get(file.path)?.note ?? oneLine(file) ?? "",
            path = file.oldPath ? `${file.oldPath} → ${file.path}` : file.path;
          // The path only where the row doesn't have all of it, since most show the name alone, and the note where it's cut.
          const name = this.names.get(file.path),
            // The letter, the gaps, the check and a little room, as a width is a guess.
            besides = 26 + 3 * distance.next + (file.viewed ? ICON + distance.next : 0),
            nameMost = narrow
              ? column
              : Math.max(Math.round(column * 0.45), column - pairs - besides - textPx(note, TEXT));
          const noteRoom = narrow ? 0 : column - pairs - besides - Math.min(textPx(name, TEXT), nameMost),
            noted = narrow ? fits(file, note) : textPx(note, TEXT) <= noteRoom;
          const tip =
            name !== path || textPx(name, TEXT) > nameMost
              ? pathTip(file.path, file.oldPath, !noted && note)
              : !noted && note;
          return h_flex()
            .id(`line-${file.path}`)
            .ml(-distance.side)
            .mr(-distance.side)
            .h(32)
            .px(distance.side)
            .gap(distance.next)
            .items_center()
            .rounded(lookOf(t).corner)
            .cursor_pointer()
            .map(lights(t, `line-${file.path}`))
            .map(tipOn(t, `line-${file.path}`, tip))
            .text_color(ink.foreground)
            .on_click((_e, cx) => {
              if (onPage.has(file.path)) this.goTo(file.path);
              else this.panel.toList(file.path, null, cx);
              cx.notify();
            })
            .child(this.letter(file, ink))
            .child(
              div()
                .min_w(0)
                .max_w(nameMost)
                .truncate()
                .text_ellipsis_middle()
                .text_size(TEXT)
                .map(textStyle.name)
                .child(name),
            )
            .when(narrow && fits(file, note), (e) =>
              e.child(div().flex_none().text_size(TEXT).text_color(ink.muted).child(note)),
            )
            .child(
              div()
                .flex_1()
                .min_w(0)
                .when(narrow, (e) => e.ml(-distance.next))
                .truncate()
                .text_size(TEXT)
                .text_color(ink.muted)
                .child(narrow ? "" : note),
            )
            .when(Boolean(file.viewed), (e) =>
              e.child(svg("mods/tc-docs/check.svg").size(ICON).flex_none().text_color(ink.muted)),
            )
            .child(totals(ink, file).mr(BAND_IN));
        }),
      )
      .when(files.length > CAPS.listed + 2, (e) =>
        e.child(
          h_flex()
            .pt(distance.ends)
            .child(
              quiet(
                "all-files",
                all ? "Show fewer files" : `Show ${count(files.length - listed.length, "more file", "more files")}`,
                t,
                (cx) => this.toggleList("files", cx),
              ),
            )
            .when(all && listed.length < files.length, (row) =>
              row.child(
                quiet("list-files", `Open all ${thousands(files.length)} files in List`, t, (cx) =>
                  this.panel.toList(null, null, cx),
                ),
              ),
            ),
        ),
      );
  }

  // M, A or D in a slot of its own width, so the names after it line up.
  letter(file, t) {
    return div().w(11).flex_none().text_color(statusColor(file.status, t)).child(file.status);
  }

  // A file's name over its changes, in a filled bar, so it never reads as one of a document's headings.
  fileBand({ path, file, alone, close, note }, t, column) {
    const name = this.names.get(path),
      folder = path.slice(0, path.length - name.length).replace(/\/$/, ""),
      small = column < 420;
    // Every bar has its counts, and in a narrow panel none has the word Viewed, so its box is at one spot from file to file. The name gives way.
    const counts = this.widest && this.widest + 8;
    const spare = column - 118 - codeWordsPx(name),
      labeled = !small;
    const folderRoom = Math.max(1, spare - counts - 64 - (note ? 8 + textPx(note, TEXT) : 0));
    // Where not even the end of its folder fits, only the name shows, since a folder cut inside a word says nothing.
    const inCode = codeWords(),
      said = folderIn(folder, folderRoom, TEXT, codeWordsPx),
      whole = folder ? !small && codeWordsPx(folder) <= folderRoom : spare >= counts + (labeled ? 56 : 0);
    return div()
      .w(column)
      .pt(gapOver({ close }))
      .pb(alone ? 0 : distance.near)
      .child(
        h_flex()
          .map(tipRoom(t, `band-${path}`, BAND_PAD))
          .h(BAND)
          .px(BAND_IN)
          .gap(distance.next)
          .items_center()
          .rounded(lookOf(t).box)
          // The file you came to, until you scroll: near the page's end it can't get to the top.
          .bg(this.landed?.path === path ? t.selected : lookOf(t).card)
          .text_size(TEXT)
          .child(this.letter(file, t))
          .child(
            h_flex()
              .id(`band-${path}`)
              .flex_1()
              .min_w(0)
              .gap(distance.next)
              .items_center()
              .overflow_hidden()
              .map(tipOn(t, `band-${path}`, (file.oldPath || !whole) && pathTip(path, file.oldPath)))
              .map(offersCopy("Copy path", path))
              .child(div().min_w(0).truncate().text_ellipsis_middle().map(inCode).map(textStyle.emphasis).child(name))
              .when(!small && Boolean(folder) && codeWordsPx(said) <= folderRoom, (e) =>
                e.child(
                  div()
                    .min_w(0)
                    .flex_shrink(1000)
                    .truncate()
                    .text_ellipsis_start()
                    .map(inCode)
                    .text_color(t.dim)
                    .child(said),
                ),
              )
              .when(Boolean(note), (e) =>
                e.child(div().min_w(0).flex_shrink(1000).truncate().text_color(t.muted).child(note)),
              ),
          )
          .child(
            h_flex()
              .flex_none()
              .gap(distance.set)
              .child(this.panel.viewedToggle(file, t, labeled, `viewed-${path}`, lookOf(t).box - BAND_PAD))
              .child(
                iconButton(
                  `list-${path}`,
                  "mods/tc-changes/list.svg",
                  true,
                  t,
                  (cx) => this.panel.toList(path, null, cx),
                  "Open in List",
                  lookOf(t).box - BAND_PAD,
                ),
              ),
          )
          // Last, on the line where the list's end, in the widest one's room, so Viewed is at one spot in every bar.
          .child(totals(t, file).min_w(this.widest).justify_end()),
      );
  }

  // What's folded: quieter than List's own bands, since what didn't change shouldn't read first.
  band(id, label, { open, foldKey }, t) {
    return h_flex()
      .id(id)
      .h(ROW)
      .ml(-distance.side)
      .mr(-distance.side)
      .px(distance.side)
      .gap(distance.next)
      .items_center()
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .text_size(TEXT)
      .text_color(t.dim)
      .map(lights(t, id))
      .hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => this.toggle(foldKey, cx))
      .child(gapArrow(t, `arrow-${id}`, open))
      .child(label);
  }

  oldWords(item, t) {
    const id = `${this.page.id}|${item.key}`,
      words = literal(item.text).replaceAll("\n", "  \n");
    return readThrough(
      t,
      id,
      div().line_through().child(item.text),
      markdown(id, words, [[0, words.length, lookOf(t).marks.lines["-"].over]], chooses(id, true))
        .text_color(t.foreground)
        .selectable(true),
    );
  }

  // Text taken out with nothing in its place: a line or two as it was, more as one line to open.
  gone(item, /** @type {Drawn} */ t, column) {
    const { size, line } = readingBody();
    const words = div()
      .map(reading)
      .pt(distance.ends)
      .text_size(size)
      .line_height(line)
      .text_color(t.dim)
      .child(this.oldWords(item, t));
    if (isShort(item)) return div().w(column).pt(distance.set).pb(distance.next).child(words);
    return div()
      .w(column)
      .py(distance.blocks)
      .child(
        h_flex()
          .id(`gone-${item.key}`)
          .h(ROW)
          .px(buttonSide.words)
          .gap(distance.next)
          .items_center()
          .rounded(lookOf(t).corner)
          .cursor_pointer()
          .bg(`${t.removed}14`)
          .text_size(TEXT)
          .text_color(t.muted)
          .map(lights(t, `gone-${item.key}`, { color: `${t.removed}18`, press: `${t.removed}2c` }))
          .on_click((_e, cx) => this.toggle(item.foldKey, cx))
          .child(foldArrow(t, `gone-arrow-${item.key}`, item.open))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .child(item.title ? `Removed “${item.title}”` : "Removed text"),
          )
          .child(
            div()
              .flex_none()
              .text_color(t.dim)
              .child(count(item.count, "line", "lines")),
          ),
      )
      .children(this.panel.motion.folded(`reader-${item.foldKey}`, Boolean(item.open), () => [words]));
  }

  // Lines of code in a box. `press` makes each one pressable, `under` gives what's open under one, and `lit` is the number of one that stands out.
  codeBox(rows, path, t, column, { press = null, under = null, lit = null } = {}) {
    const size = settings().font_size,
      height = rowPitch(size, Number(settings().terminal_line_height) || 1),
      wide = charWidth(size);
    // The indent every line shares is cut, so code deep in a function gets the width back.
    const insets = rows.filter((row) => row.text.trim()).map((row) => row.text.length - row.text.trimStart().length),
      inset = insets.length ? Math.min(...insets) : 0,
      // A + or − before each line that changed, since the tints alone are one gray to some eyes.
      isChange = rows.some(({ kind }) => SIGNS[kind]),
      signs = isChange ? Math.ceil(wide) + SIGN_GAP : 0,
      columns = Math.max(8, Math.floor((column - 2 * BAND_IN - signs) / wide)) + inset;
    if (!this.tokens.has(rows)) {
      const family = syntaxFor(path);
      if (family) colorRows(rows, family, isCss(path));
      this.tokens.add(rows); // After, since a draw can be cut off halfway.
    }
    return v_flex()
      .mt(distance.set)
      .py(distance.ends)
      .rounded(lookOf(t).corner)
      .border_1()
      .border_color(lookOf(t).line)
      .overflow_hidden()
      .map(this.panel.codeFont)
      .text_size(size)
      .line_height(`${height}px`)
      .children(
        rows.flatMap((row, at) => {
          const breaks = rowBreaks(row, columns, HANG, inset),
            tint = rowTint(row.kind, t) ?? (lit !== null && row.number === lit ? t.hover : null);
          const line = h_flex()
            .min_h(height)
            .flex_none()
            .px(BAND_IN - 1) // With the box's line, as far in as the words of its file's bar.
            .items_start()
            .when(Boolean(tint), (e) => e.bg(tint))
            .map((e) => press?.(e, row, at) ?? e)
            .when(isChange, (e) =>
              e.child(
                div()
                  .w(signs)
                  .flex_none()
                  .text_color(row.kind === "+" ? t.added_words : t.removed)
                  .child(SIGNS[row.kind] ?? ""),
              ),
            )
            .child(
              rowText(row, t, height, { breaks: breaks.length ? breaks : null, columns, hang: HANG, least: inset }).ml(
                -inset * wide,
              ),
            );
          return [line, ...(under?.(row, at) ?? [])];
        }),
      );
  }

  // A run of changed lines in a box, under where it is. Its caption opens the same lines in List.
  code(item, t, column) {
    const open = (cx) => this.panel.toList(item.path, item.line, cx);
    // A line opens what's behind it, right under it (deeper.js).
    const { deeper } = this,
      press = (el, row, at) => {
        const id = `code-${item.key}|${at}`;
        return el
          .id(id)
          .cursor_pointer()
          .hover((s) => s.bg(rowLit(row.kind, t)))
          .on_click((_e, cx) => deeper.press(item, row, at, cx));
      },
      under = (_row, at) => (deeper.isAt(item.key, at) ? deeper.draw(t, column) : []);
    return div()
      .w(column)
      .pt(distance.blocks)
      .child(
        h_flex().child(
          h_flex()
            .id(`part-${item.key}`)
            .ml(-buttonSide.short)
            .px(buttonSide.short)
            .h(LOW)
            .gap(distance.next)
            .min_w(0)
            .items_center()
            .rounded(shortCorner(t, LOW))
            .cursor_pointer()
            .text_size(TEXT)
            .text_color(t.dim)
            .map(tipOn(t, `part-${item.key}`, "Open in List"))
            .map(lights(t, `part-${item.key}`, { radius: shortCorner(t, LOW) }))
            .hover((s) => s.text_color(t.foreground))
            .on_click((_e, cx) => open(cx))
            .child(div().flex_none().child(`Line ${item.line}`))
            .when(Boolean(item.name), (e) => e.child(div().min_w(0).truncate().text_color(t.muted).child(item.name))),
        ),
      )
      .child(this.codeBox(item.rows, item.path, t, column, { press, under }))
      .when(item.cut > 0, (e) =>
        e.child(
          h_flex()
            .pt(distance.ends)
            .child(
              quiet(
                `cut-${item.key}`,
                `Open ${count(item.cut, "more changed line", "more changed lines")} in List`,
                t,
                open,
              ),
            ),
        ),
      );
  }

  // Once past the summary, where you are and the way on.
  bar(t) {
    const { changes, files, shown } = this.page,
      at = Math.max(0, this.changeAt()),
      path = this.place()?.path,
      file = files.find((each) => each.path === path),
      left = shown.some((each) => !each.viewed && each !== file),
      inFocus = Boolean(this.page.focus) && !this.view.all,
      past = !inFocus && files.some((each) => !each.viewed && !shown.includes(each));
    const corner = floatCorner(t);
    const total = thousands(changes.length),
      next = file?.viewed
        ? left
          ? "Next file"
          : past
            ? "The rest in List"
            : null
        : left
          ? "Viewed, next file"
          : "Viewed";
    const width = this.panel.width,
      says = `${thousands(at + 1)} of ${total}${width < 360 ? "" : changes.length === 1 ? " change" : " changes"}`;
    if (this.floated?.width !== width) this.floated = { width, wide: 0, at: null, eases: null };
    const held = this.floated;
    return floatBar(
      t,
      "reader-bar",
      [
        floatSteps(
          t,
          h_flex().child(figures(says, TEXT)),
          figuresPx(says, TEXT),
          iconButton(
            "reader-prev",
            "mods/tc-changes/chevron-up.svg",
            changes.length > 1,
            t,
            (cx) => {
              this.stepChange(-1);
              cx.notify();
            },
            "Previous change",
            corner,
          ),
          iconButton(
            "reader-next",
            "mods/tc-docs/chevron-down.svg",
            changes.length > 1,
            t,
            (cx) => {
              this.stepChange(1);
              cx.notify();
            },
            "Next change",
            corner,
          ),
          next
            ? h_flex()
                .id("viewed-next")
                .h(ROW)
                .px(buttonSide.words)
                .justify_center()
                .items_center()
                .rounded(corner)
                .cursor_pointer()
                .map(textStyle.label)
                .map(lights(t, "viewed-next", { radius: corner }))
                .on_click((_e, cx) => this.viewedNext(cx))
                .child(next)
            : h_flex().px(buttonSide.words).text_color(t.dim).child("All viewed"),
        ),
      ],
      {
        held,
        onHover: (on, cx) => heldBar(held, width, on, cx),
        onSize: (size) => {
          held.wide = size.width / (settings().zoom ?? 1);
        },
      },
    );
  }
}
