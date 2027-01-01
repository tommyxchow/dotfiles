// Pressing a line of the code you're reading brings up who wrote it: what the commit was, the session it's from and when, and what you had
// asked that session. From there it's one press to the commit, to that session's doc, or to every commit the file has had.
//
// Git knows the line's commit, which works on any computer a folder is on. The rest is in this computer's own notes (who-asked.mjs), so where
// there are none it's the author and what the commit says.

import { h_flex, v_flex } from "gpui-base";
import { checking, exec } from "herdr";
import { hung, textButton } from "./shared/buttons.js";
import { openChange } from "./shared/open-changes.js";
import { openOrSay } from "./shared/open-file.js";
import { namedLines, whoAre } from "./shared/session-line.js";
import { selectable } from "./shared/select.js";
import { SLOW, bar } from "./shared/skeleton.js";
import { TEXT, textStyle, distance } from "./shared/look.js";
import { READ, blameArgs, byLine, isNew, parseBlame, titleOf, whyOf } from "./shared/blame.js";
import { helper } from "./shared/where.js";
import { CodeCard } from "./code-card.js";
import { repoOf } from "./history.js";

// A second press this soon is a double click, which starts an edit.
const SECOND_MS = 260,
  LINE = 19, // A card's own (hover-card.js).
  ASKED_LIMIT = 5000;

const splitPath = (path) => {
  const at = path.replaceAll("\\", "/").lastIndexOf("/");
  return [path.slice(0, at) || "/", path.slice(at + 1)];
};

export class WhoWrote {
  constructor(panel) {
    this.panel = panel;
    this.card = new CodeCard();
    this.turn = 0;
    this.line = null; // Whose card is up, or on its way.
    this.isSaid = false; // Whether it has its words.
    this.pressed = null;
  }

  // A press: the card that's up goes, and the same line's stays away.
  press(e, cx) {
    this.pressed = this.line;
    this.close(cx);
    if (e.click_count > 1) this.pressed = null;
  }
  clicked(line, cx) {
    if (checking() || line === this.pressed || !this.panel.isRepo) return;
    this.open(line, cx);
  }
  // With the file, at once.
  gone() {
    this.turn++;
    this.line = this.card.now = null;
  }
  close(cx) {
    this.turn++;
    this.line = null;
    this.card.close(cx);
  }

  // The file changed: the card goes along with its line, and goes away where that isn't what it was. `lineOf` says where a line is now, from 1.
  follow(was, now, lineOf, cx) {
    if (this.line === null) return;
    const line = lineOf(this.line + 1) - 1;
    if (!this.card.isUp || !this.isSaid || was.raw(this.line) !== now.raw(line)) this.close(cx);
    else this.line = this.card.now.line = line;
  }

  open(line, cx) {
    const { file, code } = this.panel,
      turn = ++this.turn,
      still = () => this.turn === turn && this.panel.file === file && this.panel.code === code;
    this.line = line;
    this.isSaid = false;
    const show = (draw, cx) => this.card.open({ line, lit: true, draw }, cx);
    cx.spawn(async (cx) => {
      let said;
      const asked = this.find(file, line + 1).then((found) => (said = found));
      await cx.sleep(SECOND_MS);
      if (!still()) return;
      if (said === undefined) await Promise.race([asked, cx.sleep(SLOW - SECOND_MS)]);
      if (!still()) return;
      if (said === undefined) {
        show(waiting, cx);
        await asked;
        if (!still()) return;
      }
      this.isSaid = Boolean(said);
      if (said) show((t) => this.draw(t, file, said), cx);
      else this.close(cx);
      cx.notify();
    });
  }

  // { loose } for a line in no commit, { commit, by, ask, doc, why } for one that is, or null where Git can't say.
  async find(file, line) {
    const on = this.panel.onOf(file),
      [cwd, name] = splitPath(file.abs),
      git = (args) => exec("git", args, { cwd, on }).catch(() => null),
      blamed = await git(blameArgs(name, line));
    if (blamed?.code !== 0) return blamed && isNew(blamed.stderr) ? { isNew: true } : null;
    const commit = parseBlame(blamed.stdout);
    if (!commit || commit.loose) return commit;
    const [message, known] = await Promise.all([
      git([...READ, "log", "-1", "--format=%B", commit.sha]),
      whoAsked(commit),
    ]);
    return { commit, ...known, why: known.why ?? (known.ask || message?.code !== 0 ? null : whyOf(message.stdout)) };
  }

  draw(t, file, { commit, isNew, by, ask, doc, why }) {
    const go = (id, label, does) =>
      hung(
        textButton(
          `who-${id}`,
          label,
          t,
          (cx) => {
            this.close(cx);
            does(cx);
          },
          null,
          true,
        ),
      );
    const changes = commit ? null : this.panel.changesOf(file);
    const does = commit
      ? [
          go("commit", "Open the commit", () => this.openCommit(file, commit)),
          ...(doc ? [go("doc", "Its doc", () => openOrSay(doc))] : []),
          go("history", "File history", (cx) => this.panel.history.open(file, cx)),
        ]
      : [
          ...(changes ? [go("change", "See the change", () => changes())] : []),
          ...(isNew ? [] : [go("history", "File history", (cx) => this.panel.history.open(file, cx))]),
        ];
    const title = commit ? titleOf(commit.subject) : "Not in a commit yet",
      under = commit
        ? byLine(commit, by)
        : isNew
          ? "Git has no version of this file so far"
          : "This line changed after the file's last commit";
    return v_flex()
      .gap(distance.next)
      .child(
        v_flex()
          .child(v_flex().map(textStyle.title).child(selectable("who-title", title)))
          .child(
            v_flex()
              .text_color(t.muted)
              .child(namedLines(t, under, whoAre(by ? [by] : []))),
          ),
      )
      .children(
        ask
          ? [v_flex().child(v_flex().text_color(t.dim).child("You asked for")).child(selectable("who-ask", ask))]
          : why
            ? [selectable("who-why", why)]
            : [],
      )
      .children(does.length ? [h_flex().flex_wrap().gap(distance.next).mb(-distance.near).children(does)] : []);
  }

  openCommit(file, { sha, path, line }) {
    openChange({ id: `who-${sha}`, ...repoOf(this.panel, file, path), compare: "commit", commit: sha, path, line });
  }
}

// About as tall as most, so little moves as the words come.
const waiting = (t) =>
  v_flex()
    .gap(distance.next)
    .child(
      v_flex()
        .child(bar(t, 220, TEXT, LINE))
        .child(bar(t, 150, TEXT, LINE)),
    )
    .child(
      v_flex()
        .child(bar(t, 290, TEXT, LINE))
        .child(bar(t, 180, TEXT, LINE)),
    );

/** @param {{ sha?: string, at?: number, subject?: string }} commit */
async function whoAsked({ sha, at, subject }) {
  try {
    const { code, stdout } = await helper("tc-files/who-asked.mjs", [sha, String(at), subject], {
      timeout: ASKED_LIMIT,
    });
    return code === 0 ? JSON.parse(stdout) : {};
  } catch {
    return {}; // The author and the commit's own words do.
  }
}
