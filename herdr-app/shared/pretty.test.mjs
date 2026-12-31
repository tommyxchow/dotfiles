import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll } from "../test/fake-host.mjs";

const { HOLD, pretty, plainly, hearsPlainly, copiesPlainly, forgetCards, forgetChosen } =
    await import("../shared/pretty.js"),
  { twoLines, wordLines, wide, textEm } = await import("../shared/lines.js"),
  { neat, exactly } = await import("../shared/quotes.js"),
  { selectable } = await import("../shared/select.js"),
  { withButton } = await import("../shared/page.js"),
  { div } = await import("gpui-kit");
const shown = (words) => words.replaceAll("\u00a0", "_");

test("the last word of a text takes the one before it along", () => {
  assert.equal(shown(pretty("Show every invoice that a customer has")), "Show every invoice that a customer_has");
  assert.equal(plainly(pretty("Show every invoice that a customer has")), "Show every invoice that a customer has");
});
test("an end of two very short words takes a third, so a number and its unit aren't alone either", () => {
  assert.equal(shown(pretty("The picture came to 4 MB")), "The picture came to_4_MB");
  assert.equal(shown(pretty("Two fixes went in with #644")), "Two fixes went in with_#644");
});
test("a text with nothing to leave on the line over it stays as it is", () => {
  for (const words of ["Loading", "Nothing here", "", "  ", "a  b"]) assert.equal(pretty(words), words);
  assert.equal(pretty(null), null);
});
test("two long last words that may not fit together break as they did", () => {
  const long = "It was renamed to internationalization configuration";
  assert.equal(pretty(long), long);
  assert.equal(shown(pretty("Read the other one", 4)), "Read the other one");
});
test("each line of a text is a text, and asking twice changes nothing", () => {
  const once = pretty("One line that ends here\nAnd another that does too");
  assert.equal(shown(once), "One line that ends_here\nAnd another that does_too");
  assert.equal(pretty(once), once);
  assert.equal(textEm(pretty("Two words here")), textEm("Two words here"), "as wide as it was");
});
// Herdr's own way to break a line, near enough: as many words as fit.
const breaks = (words, room) =>
  words.split(" ").reduce((lines, word) => {
    const both = `${lines.at(-1)} ${word}`;
    if (lines.length && wide(both, 14) <= room) lines[lines.length - 1] = both;
    else lines.push(word);
    return lines;
  }, []);
test("no text takes another line, at any width it wraps in, and none ends in one word", () => {
  for (const words of [
    "Show every invoice that a customer has",
    "The six that failed go out now, and the tests run",
    "It asks before it deletes a file of 4 MB",
  ])
    for (let room = 170; room < 420; room += 3) {
      const now = breaks(pretty(words), room);
      assert.equal(now.length, breaks(words, room).length, `${words} at ${room}`);
      assert.ok(now.length === 1 || /[\s]/.test(now.at(-1)), `${words} at ${room}`);
    }
});

test("lines that are measured here keep their end together too, in plain spaces", () => {
  const words = "Show every invoice that a customer has",
    room = wide("Show every invoice that a customer", 14) + 2;
  assert.deepEqual(twoLines(words, 14, room), { first: "Show every invoice that a", rest: "customer has", cut: false });
  assert.deepEqual(wordLines(words, 14, room, 3), ["Show every invoice that a", "customer has"]);
  assert.equal(wordLines(words, 14, room, 1)[0], "Show every invoice that a…", "one that's cut is cut where it was");
});

test("Markdown is held at the end of each paragraph and item, and never in code, an address or a mark", () => {
  const says = (text) => shown(neat(text));
  assert.equal(
    says("One paragraph ends here.\n\nAnd **so does this**"),
    "One paragraph ends_here.\n\nAnd **so does_this**",
  );
  assert.equal(says("- one item of a list\n- of it"), "- one item of_a_list\n- of it");
  assert.equal(says("Before that, run `pnpm test`"), "Before that, run_`pnpm test`");
  assert.equal(says("It's all in [the long plan](<a b.md>)"), "It’s all in [the long_plan](<a b.md>)");
  assert.equal(says("| a b c | d e f |\n|-|-|"), "| a b c | d e f |\n|-|-|");
  for (const text of ["```\nlet me be here\n```", "a word\\\nhere", "- [ ] Do", "<b title='a b c'>"])
    assert.equal(neat(text), text);
  assert.equal(says("A line someone wrapped\nby hand"), "A line someone wrapped\nby_hand");
});
test("what's selected is handed on with the spaces and marks the doc has", () => {
  const source = 'He said "yes" to the long plan',
    heard = [];
  const drawn = neat(source);
  exactly(
    (found) => heard.push(found),
    source,
    drawn,
  )({ text: drawn.slice(8), range: { start: 8, end: drawn.length } });
  exactly(
    (found) => heard.push(found),
    source,
    drawn,
  )({ text: drawn.slice(17), range: { start: 17, end: drawn.length } });
  hearsPlainly((found) => heard.push(found), "Read the long plan")({ text: "long\u00a0plan" });
  assert.deepEqual(
    heard.map(({ text }) => text),
    ['"yes" to the long plan', "the long plan", "long plan"],
  );
  assert.ok(
    heard.every(({ drawn, text }) => drawn !== text),
    "and a page knows that it has to copy them itself",
  );
  const own = "Ten\u00a0km from the old hills";
  let kept;
  exactly((found) => (kept = found.text), own, neat(own))({ text: neat(own), range: { start: 0, end: own.length } });
  assert.equal(kept, own, "one the doc has itself stays");
});

// A panel's clipboard, and Herdr's own copy of what's selected in `line`.
const clipboard = () => {
  const at = {
    words: "",
    cx: { read_from_clipboard: () => at.words, write_to_clipboard: (words) => (at.words = words) },
  };
  return at;
};
const select = (line, words, drawn = pretty(words)) =>
  line.handlers.on_selection_change(
    words && { text: drawn, range: { start: line.arg.text.indexOf(drawn), end: line.arg.text.length } },
    {},
  );
const COPY = "on_action tc-copy-exact";

test("what Herdr copies from a card has its own spaces as the keys come up, on a Mac too, and another clipboard stays", () => {
  const board = clipboard(),
    { handlers } = copiesPlainly(div()),
    line = selectable("card-name", `Ten${HOLD}km of the way to go`),
    drawn = line.arg.text;
  assert.notEqual(drawn, `Ten${HOLD}km of the way to go`);
  const copies = () => (board.words = drawn);
  copies();
  handlers.on_key_up({ key: "c" }, board.cx);
  assert.equal(board.words, drawn, "with nothing selected here it isn't ours");
  select(line, drawn, drawn);
  handlers.on_key_up({ key: "x" }, board.cx);
  assert.equal(board.words, drawn);
  handlers.on_key_up({ key: "c" }, board.cx);
  assert.equal(board.words, `Ten${HOLD}km of the way to go`);
  copies();
  handlers.on_modifiers_changed({}, board.cx);
  assert.equal(board.words, `Ten${HOLD}km of the way to go`, "a Mac says only that ⌘ came up");
  board.words = `from${HOLD}elsewhere`;
  handlers.on_key_up({ key: "c" }, board.cx);
  assert.equal(board.words, `from${HOLD}elsewhere`);
  select(line, null);
});

test("a page's own Ctrl+C over a card copies what's selected in it, from the top down, and nothing of a card before", () => {
  const board = clipboard(),
    { handlers } = copiesPlainly(div());
  const first = selectable("card-title", "Stop the menu from jumping"),
    second = selectable("card-says", "It waits for the session");
  board.words = "older";
  handlers[COPY](null, board.cx);
  assert.equal(board.words, "older", "with nothing selected");
  select(second, "the session");
  select(first, "from jumping");
  handlers[COPY](null, board.cx);
  assert.equal(board.words, "from jumping\nthe session");
  forgetCards(); // As the next card comes up.
  select(selectable("card-point", "Then it draws the links"), "the links");
  handlers[COPY](null, board.cx);
  assert.equal(board.words, "the links");
  forgetChosen();
  board.words = "older";
  handlers[COPY](null, board.cx);
  assert.equal(board.words, "older");
});

test("Markdown that means something by where its line stands is never joined to the next", () => {
  for (const text of [
    "Title here\n===",
    "Some text\n---",
    "Some text\nmore words\n---\nafter",
    "aa | bb\n--|--\n1 2 | 3 4",
    "$$\na b\n$$",
  ])
    assert.equal(neat(text), text);
});
test("a quote is held at its end alone, however many lines it was written in", () => {
  assert.equal(shown(neat("> one two three four\n> five six seven")), "> one two three four\n> five six_seven");
  assert.equal(shown(neat("> one two three four\n>\n> five six seven")), "> one two three_four\n>\n> five six_seven");
});
test("a no-break space written by name in code doesn't count as one that's drawn", () => {
  const source = "Use `&nbsp;` in the old place",
    drawn = neat(source);
  let heard;
  const hears = exactly((found) => (heard = found.text), source, drawn);
  hears({ text: drawn.replaceAll("`", ""), range: { start: 0, end: drawn.length } });
  assert.equal(heard, "Use &nbsp; in the old place");
});
test("a title in a narrow place holds no more than fits there", () => {
  const says = "How we handle authentication providers",
    drawn = (width) => {
      const [words] = findAll(
        withButton("t", says, [], { width, size: 24, on: false }, null),
        (n) => n.kind === "text_view",
      );
      return shown(words.arg.text);
    };
  assert.equal(drawn(292), says);
  assert.equal(drawn(700), "How we handle authentication_providers");
});
