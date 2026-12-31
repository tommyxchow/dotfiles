import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { needsRead, needsSkill } from "./screen-read.mjs";
import { spawnSync } from "node:child_process";

test("the Herdr guide covers only Herdr, and either account's UI guide covers all screens", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "guide-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const transcript_path = join(dir, "turn.jsonl");
  const needs = (file_path) => needsRead({ transcript_path, tool_input: { file_path } });
  const read = (name, input, is_error = false) =>
    writeFileSync(
      transcript_path,
      [
        { message: { content: "Start" } },
        { message: { content: [{ type: "tool_use", id: "guide", name, input }] } },
        { message: { content: [{ type: "tool_result", tool_use_id: "guide", is_error }] } },
      ]
        .map((row) => JSON.stringify(row))
        .join("\n"),
    );
  read("Read", { file_path: "docs/herdr-ui.md" });
  assert.equal(needs("herdr-app/mods/menu/view.js"), false);
  assert.equal(needs("src/menu.tsx"), true);
  assert.equal(needs("other-herdr-app/menu.tsx"), true);
  read("PowerShell", { command: String.raw`Get-Content .\docs\herdr-ui.md` });
  assert.equal(needs(String.raw`C:\example\herdr-app\shared\page.js`), false);
  read("Bash", { command: "cat docs/herdr-ui.md" }, true);
  assert.equal(needs("herdr-app/menu.css"), true);
  read("Read", { file_path: "~/.claude2/references/ui.md" });
  assert.equal(needs("src/menu.tsx"), false);
  read("Bash", { command: "cat ~/.claude2/references/ui-done.md" });
  assert.equal(needs("src/menu.tsx"), false);
});

test("each editor needs its own successful read, with either guide enough", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "guide-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const event = { transcript_path: join(dir, "s.jsonl"), tool_input: { file_path: "src/panel.tsx" } };
  const child = { ...event, agent_id: "a1" };
  assert.equal(needsRead(event), false);
  const save = (file, guide, failed = false) =>
    writeFileSync(
      file,
      [
        {
          type: "assistant",
          message: {
            content: [
              { type: "tool_use", name: "Read", id: "one", input: { file_path: `~/.claude/references/${guide}` } },
            ],
          },
        },
        { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "one", is_error: failed }] } },
      ]
        .map((row) => JSON.stringify(row))
        .join("\n"),
    );
  save(event.transcript_path, "other.md");
  assert.equal(
    needsRead({
      ...event,
      tool_input: { file_path: "herdr-app/mods/tc-side/inbox.js", new_string: "button.style.width = '50%'" },
    }),
    true,
  );
  assert.equal(needsRead(event), true);
  const result = spawnSync(process.execPath, [join(import.meta.dirname, "screen-read.mjs")], {
    input: JSON.stringify(event),
    encoding: "utf8",
  });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /ui\.md/);
  assert.equal(needsRead({ ...event, tool_input: { file_path: "src/panel.test.tsx" } }), false);
  save(event.transcript_path, "ui.md");
  assert.equal(needsRead(event), false);
  mkdirSync(join(dir, "s/subagents"), { recursive: true });
  const file = join(dir, "s/subagents/agent-a1.jsonl");
  save(file, "ui.md", true);
  assert.equal(needsRead(child), true);
  save(file, "ui-done.md");
  assert.equal(needsRead(child), false);
});

// A home with the design plugins, a session that read the guide, and a page to edit.
function desk(t) {
  const home = mkdtempSync(join(tmpdir(), "craft-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  mkdirSync(join(home, ".claude/plugins"), { recursive: true });
  const plugins = (names) => {
      const on = Object.fromEntries(names.map((name) => [name, true]));
      writeFileSync(join(home, ".claude/settings.json"), JSON.stringify({ enabledPlugins: on }));
      writeFileSync(join(home, ".claude/plugins/installed_plugins.json"), JSON.stringify({ plugins: on }));
    },
    transcript_path = join(home, "s.jsonl"),
    session = (...calls) =>
      writeFileSync(
        transcript_path,
        calls
          .flatMap(([name, input, is_error = false], i) => [
            { message: { content: [{ type: "tool_use", id: `c${i}`, name, input }] } },
            { message: { content: [{ type: "tool_result", tool_use_id: `c${i}`, is_error }] } },
          ])
          .map((row) => JSON.stringify(row))
          .join("\n"),
      ),
    page = join(home, "menu.tsx");
  plugins(["emil@x", "interfaces@x", "frontend-design@x"]);
  session(GUIDE);
  const event = (tool_input, more) => ({ transcript_path, tool_input: { file_path: page, ...tool_input }, ...more });
  const edit = (from, to) => {
    const text = readFileSync(page, "utf8");
    assert.ok(text.includes(from), from);
    return needsSkill(event({ old_string: from, new_string: to }), home);
  };
  return { home, page, plugins, session, event, edit };
}
const GUIDE = ["Read", { file_path: "~/.claude/references/ui.md" }],
  MENU = `export function Menu({ name, open }) {
  // The list under the button.
  return (
    <div className="flex gap-2" title="Your orders" style={{ padding: "8px" }}>
      <h1 className={cn("text-lg", open && "hidden")}>Don't lose your place</h1>
      <p>Hi {name}, you have 3 orders (2 new).</p>
      <Button label="Save chnages" onClick={() => save(name)} />
    </div>
  );
}
`;

test("the first edit of a screen waits for one craft skill, and names the one that fits", (t) => {
  const { page, session, event, edit } = desk(t);
  writeFileSync(page, MENU);
  assert.equal(edit("flex gap-2", "flex gap-4 p-3"), "interfaces:better-layout");
  assert.equal(edit('"flex gap-2"', '"flex gap-2 transition duration-200"'), "emil:emil-design-eng");
  assert.equal(edit('padding: "8px"', 'color: "#123456"'), "interfaces:better-colors");
  assert.equal(edit("text-lg", "text-xl font-medium"), "interfaces:better-typography");
  assert.equal(edit("<Button ", "<Toggle "), "emil:emil-design-eng", "no kind of its own");
  const picture = event({ file_path: page.replace("menu.tsx", "year.html"), content: "<h1>2026</h1>" });
  assert.equal(needsSkill(picture, page), null, "that home has no plugins");
  assert.equal(needsSkill(picture, join(page, "..")), "frontend-design:frontend-design", "a page made to be a picture");
  session(GUIDE, ["Skill", { skill: "interfaces:better-writing" }], ["Skill", { skill: "emil:break-ui" }, true]);
  assert.equal(edit("flex gap-2", "flex gap-4"), "interfaces:better-layout", "neither one loaded a craft skill");
  session(GUIDE, ["Skill", { skill: "interfaces:better-colors" }]);
  assert.equal(edit("flex gap-2", "flex gap-4"), null, "one is enough for the session");
  session(["Read", { file_path: "/x/emil/2.0/skills/emil-design-eng/SKILL.md" }]);
  assert.equal(edit("flex gap-2", "flex gap-4"), null, "so is reading one's file");
});

test("a copy fix is never held", (t) => {
  const { page, event, edit } = desk(t);
  writeFileSync(page, MENU);
  for (const [from, to] of [
    ["Don't lose your place", "Keep your place"],
    ["lose", "miss"],
    [", you have 3 orders (2 new).", ", 3 orders wait, 2 of them new."],
    ["chnages", "changes"],
    ['title="Your orders"', 'title="Orders"'],
    ["The list under the button.", "The list, once it's open."],
  ])
    assert.equal(edit(from, to), null, `${from} -> ${to}`);
  const whole = event({ content: MENU.replace("chnages", "changes").replace("Hi {", "Hello {") });
  assert.equal(needsSkill(whole, join(page, "..")), null, "nor one that writes the whole file again");
  whole.tool_input.content = whole.tool_input.content.replace("gap-2", "gap-6");
  assert.equal(needsSkill(whole, join(page, "..")), "interfaces:better-layout", "but its spacing is no copy");
  const panel = join(page, "../herdr-app/mods/tc-side/view.js");
  mkdirSync(join(panel, ".."), { recursive: true });
  writeFileSync(panel, 'const label = row("Needs you", "unread");\nlabel.style.width = "40px";\n');
  const change = (old_string, new_string) =>
    needsSkill(event({ file_path: panel, old_string, new_string }), join(page, ".."));
  assert.equal(change('"unread"', '"new"'), null);
  assert.equal(change('"40px"', '"50px"'), "interfaces:better-layout");
  writeFileSync(panel, "if (a) {\n  b = 1;\n}\nlist\n  .filter(Boolean)\n  .each((x) => {});\n");
  assert.notEqual(
    change("  .filter(Boolean)\n", "  .filter(Boolean)\n  .map(row.style.name)\n"),
    null,
    "a call isn't words",
  );
  writeFileSync(page, MENU);
  whole.tool_input.content = MENU.replace("<Button", '<Button className="bg-red-500"');
  assert.equal(
    needsSkill(whole, join(page, "..")),
    "interfaces:better-colors",
    "a file written again goes by what changed",
  );
});

test("nothing is held where no craft skill is turned on, or for a file that draws nothing", (t) => {
  const { home, page, plugins, event, edit } = desk(t);
  writeFileSync(page, MENU);
  assert.equal(needsSkill(event({ file_path: join(home, "sum.ts"), new_string: "color" }), home), null);
  assert.equal(needsSkill(event({ new_string: "color" }, { agent_id: "../x" }), home), null);
  plugins(["emil@x"]);
  assert.equal(edit("flex gap-2", "flex gap-4"), "emil:emil-design-eng", "the one that fits isn't here");
  plugins([]);
  assert.equal(edit("flex gap-2", "flex gap-4"), null);
});
