import { test } from "node:test";
import assert from "node:assert/strict";
import { addressOf, withAddresses } from "./links.js";
import { register } from "./register.js";

const HOME = "C:\\Users\\me",
  PLAN = "file:///C:/Users/me/docs/house/plan.md";
const drawn = (text, isAgain) => withAddresses(text, HOME, isAgain).drawn;

test("a link to a file is drawn with its whole address, however it's written", () => {
  for (const [written, link] of [
    ["C:/Users/me/docs/house/plan.md", PLAN],
    ["c:\\Users\\me\\docs\\house\\plan.md", PLAN],
    ["~/docs/house/plan.md", PLAN],
    [PLAN, PLAN],
    ["C:/Users/me/docs/house/plan.md#cost", `${PLAN}#cost`],
    ['C:/Users/me/docs/house/plan.md "the plan"', PLAN],
    ["<C:/Users/me/my docs/plan (2).md>", "file:///C:/Users/me/my%20docs/plan%20%282%29.md"],
    ["C:/a/plan_(2).md", "file:///C:/a/plan_%282%29.md"],
    ["C:/a/my%20plan.md", "file:///C:/a/my%20plan.md"],
    ["/Users/me/docs/plan.md", "file:///Users/me/docs/plan.md"],
    ["C:/a/50%ff.md", "file:///C:/a/50%ff.md"],
  ])
    assert.equal(drawn(`See [the \`plan\` [draft]](${written}).`), `See [the \`plan\` [draft]](${link}).`, written);
});

test("a link's words can hold brackets, escaped or in pairs", () => {
  assert.equal(
    drawn("[`app/[[...slug]]/page.tsx`](C:/app/[[...slug]]/page.tsx)"),
    "[`app/[[...slug]]/page.tsx`](file:///C:/app/%5B%5B...slug%5D%5D/page.tsx)",
  );
  assert.equal(drawn("[a\\]b](C:/a.md)"), "[a\\]b](file:///C:/a.md)");
});

test("a pull request in Herdr has a way to GitHub and one to Changes, leaving comments and code alone", () => {
  const pull = "https://github.com/ada/shop/pull/12";
  assert.deepEqual(withAddresses(`See [#12](${pull}) and [web](https://example.com/a).`, HOME, false, true), {
    drawn: `See [#12 ↗](${pull}) [Changes](${pull}#herdr=changes) and [web](https://example.com/a).`,
    links: [pull, `${pull}#herdr=changes`],
  });
  assert.deepEqual(withAddresses(`[a comment](${pull}/#pullrequestreview-1) and \`[x](${pull})\``, HOME).links, []);
  const bare = `See ${pull}. Leave ${pull}/checks and \`${pull}\` alone.`;
  assert.equal(
    withAddresses(bare, HOME, false, true).drawn,
    `See [${pull} ↗](${pull}) [Changes](${pull}#herdr=changes). Leave ${pull}/checks and \`${pull}\` alone.`,
  );
  assert.equal(drawn(bare), bare);
});

test("chat offers Changes for wrapped PR links without rewriting another link or a reference", () => {
  const pull = "https://github.com/ada/shop/pull/12",
    show = (text) => withAddresses(text, HOME, false, true).drawn,
    both = (label) => `[${label} ↗](${pull}) [Changes](${pull}#herdr=changes)`;
  for (const [left, right] of [
    ["(", ")"],
    ["**", "**"],
    ["_", "_"],
    ['"', '"'],
    ["'", "'"],
  ])
    assert.equal(show(`${left}${pull}${right}.`), `${left}${both(pull)}${right}.`);
  assert.equal(show(`<${pull}>`), both(pull));
  for (const dest of [pull, `<${pull}>`, `${pull} 'title'`])
    assert.equal(show(`[Fix [WIP] nav](${dest})`), both("Fix [WIP] nav"));
  for (const raw of [`[see ${pull} here](https://example.com)`, `[a]: ${pull}`, `![img](${pull})`])
    assert.equal(show(`See ${pull}\n${raw}`), `See ${both(pull)}\n${raw}`);
});

test("everything else in a reply stays as it's written", () => {
  for (const text of [
    "[web](https://example.com/a) and [mail](mailto:me@example.com)",
    "[beside](nav/plan.md) and [here](#cost)",
    "[a share](//host/share/x.md)",
    "![a picture](C:/a/shot.png)",
    "`[in code](C:/a.md)` and ``a ` [b](C:/a.md)``",
    "```md\n[in a block](C:/a.md)\n```",
    "~~~\n[one still open](C:/a.md)",
    "- ```md\n  x\n\n  [in a list's block](C:/a.md)\n  ```",
    "1. ```md\n   - [in a list's block](C:/a.md)\n   ```",
    "> ~~~\n> [in a quote's block](C:/a.md)\n> ~~~",
    "an array[0](C:/a b.md)",
    "\\[escaped](C:/a.md)",
    "```md\n```js\n[in a block with a fence in it](C:/a.md)\n```",
  ])
    assert.deepEqual(withAddresses(text, HOME), { drawn: text, links: [] }, text);
  assert.equal(drawn("```\nx\n```\n[after a block](C:/a.md)"), "```\nx\n```\n[after a block](file:///C:/a.md)");
});

test("a stray backtick leaves the links after it alone", () => {
  for (const before of [
    "Press the ` key.\n\nSee",
    "Escape \\` it. See",
    "```x``` is it.\n\nSee",
    "- the ` key\n- see",
    "1. the ` key\n2. see",
    "| Ctrl+` | toggles it |\n|",
    "> the ` key\n>\n> see",
    "The ` key\n## See",
    "The ` key:\n```js\nx\n```\nSee",
    "The ` key\r\n\r\nSee",
    "- ```md\n  x\n\n  y\n  ```\n\nSee",
    "```md\r\nx\r\n```\r\nSee",
  ])
    assert.equal(
      drawn(`${before} [a](C:/a.md) and run \`b\`.`),
      `${before} [a](file:///C:/a.md) and run \`b\`.`,
      before,
    );
});

test("a long run of anything takes no time", () => {
  const start = process.cpuUsage(); // The processor's time, since a busy machine makes everything look slow.
  for (const one of ["`", "[", "[a](C:/", "\\", "`a ", "\n", "~", "[a]("])
    drawn(`a ${one.repeat(100_000 / one.length)}`);
  drawn(`${"`".repeat(50_000)}${"x".repeat(50_000)}\``);
  const { user, system } = process.cpuUsage(start),
    took = (user + system) / 1000;
  assert.ok(took < 1500, `${took}ms`);
});

test("the other spelling is another text for the same file", () => {
  assert.equal(addressOf("C:/a.md", HOME, true), "file:///c:/a.md");
  const mac = addressOf("/Users/me/a.md", "/Users/me", true);
  assert.notEqual(mac, addressOf("/Users/me/a.md", "/Users/me"));
  assert.equal(decodeURI(mac), "file:///Users/me/a.md");
});

// What the mod does with a reply, on a made-up Claude Code.
async function reply(
  text,
  { env = { HC_TERMINAL_ID: "t1" }, isFullscreen = true, exitCode = 0, focus = "blurred" } = {},
) {
  let draw;
  register((_event, _matcher, hook) => (draw = hook));
  const ran = [],
    said = [],
    make = (type) => (props) => ({ type, props }),
    vars = { USERPROFILE: HOME, ...env };
  const $ = {
    env: { get: async (name) => vars[name] },
    state: { get: async () => ({ value: focus }) },
    process: {
      run: async (argv) => {
        ran.push(argv);
        return { exitCode };
      },
    },
    ui: {
      resolve: () => ({ Box: make("Box"), Markdown: make("Markdown"), Text: make("Text") }),
      toast: (words) => said.push(words),
    },
  };
  const e = { surface: "terminal", viewport: { isFullscreen }, props: { text, isFirstOfReply: true } },
    tree = await draw($, e, (given) => ({ own: given.props.text }));
  return { tree, ran, said, markdown: tree.props?.children[1].props.children[0].props };
}

test("a click on a doc's link opens it in Herdr, and says so when Herdr doesn't answer", async () => {
  const link = `${PLAN}#cost`,
    { markdown, ran, said } = await reply("[a](C:/Users/me/docs/house/plan.md#cost) [b](https://example.com)");
  assert.deepEqual(markdown.pressableLinks, [link], "a web link is left to Claude Code");
  await markdown.onLinkPress({ href: link });
  assert.deepEqual([ran, said], [[["herdr-app", "do", `tc-docs.link=${link}`]], []]);
  const lost = await reply(`[a](${link})`, { exitCode: 1 });
  await lost.markdown.onLinkPress({ href: link });
  await lost.markdown.onLinkPress({ href: "file:///C:/a/50%ff.md" });
  assert.deepEqual(lost.said, [
    "Couldn't open house/plan.md: Herdr's window didn't answer",
    "Couldn't open a/50%ff.md: Herdr's window didn't answer",
  ]);
});

test("links are written anew as the terminal gets the focus back, so Herdr knows them again", async () => {
  const [away, back] = [await reply("[a](C:/a.md)"), await reply("[a](C:/a.md)", { focus: "focused" })];
  assert.deepEqual(
    [away.markdown.text, back.markdown.text, back.markdown.pressableLinks],
    ["[a](file:///C:/a.md)", "[a](file:///c:/a.md)", ["file:///c:/a.md"]],
  );
});

test("Claude Code draws the reply itself with no file in it, outside Herdr, and out of full screen", async () => {
  assert.deepEqual((await reply("no link")).tree, { own: "no link" });
  for (const how of [{ env: {} }, { isFullscreen: false }])
    assert.deepEqual((await reply(`[a](C:/a.md)`, how)).tree, { own: "[a](file:///C:/a.md)" });
});
