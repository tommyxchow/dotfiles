import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { rename, renameHere } = await loadMod("../shared/rename.js");
const setUp = ({ tab = {}, pane = {}, space = {} } = {}) =>
  host.reset({
    spaces: [
      {
        id: "s1",
        name: "api",
        named: false,
        folder: "/code/api",
        active: true,
        tabs: [{ id: "t1", name: "1", named: false, active: true, ...tab }],
        ...space,
      },
    ],
    panes: [
      {
        pane: "p1",
        tab: "t1",
        terminal: "k1",
        cwd: "/code/api",
        name: null,
        program: { name: "pwsh", shell: true },
        focused: true,
        ...pane,
      },
    ],
    terminals: [{ address: "k1" }],
  });
const asked = (go) => {
  host.ran = [];
  go();
  const [[what, { props }]] = host.ran;
  assert.equal(what, "openOverlay");
  return props;
};

test("one with no name of its own starts empty, and shows what it's called without one", () => {
  setUp();
  for (const [what, id, args] of [
    ["tab", "t1", { id: "t1" }],
    ["pane", "p1", { pane: "p1" }],
    ["space", "s1", { id: "s1" }],
  ]) {
    const { name, hint, title, command } = asked(() => rename(what, id));
    assert.deepEqual(
      [name, hint, title, command],
      [
        "",
        `It goes by “${what === "pane" ? "pwsh" : "api"}” until you name it.`,
        `Rename ${what}`,
        { name: `${what}.rename`, args },
      ],
    );
  }
});

test("one you named starts with that, and still says what it goes back to", () => {
  setUp({ tab: { name: "Orders", named: true }, pane: { name: "Logs" }, space: { name: "Shop", named: true } });
  for (const [what, id, want] of [
    ["tab", "t1", "Orders"],
    ["pane", "p1", "Logs"],
    ["space", "s1", "Shop"],
  ]) {
    const { name, hint } = asked(() => rename(what, id));
    assert.deepEqual(
      [name, hint],
      [want, `Leave it empty to go back to ${{ tab: "“Logs”", pane: "“pwsh”", space: "its folder's name" }[what]}.`],
    ); // A tab is called after its pane.
  }
});

test("renaming a pane previews its session name when the field is cleared", () => {
  const program = { name: "Claude Code", agent: true };
  for (const [title, name] of [
    ["✳ Claude Code", "New session"],
    ["✳ Fix the footer", "Fix the footer"],
  ]) {
    setUp({ pane: { program, title, name: "custom" } });
    assert.equal(asked(() => rename("pane", "p1")).hint, `Leave it empty to go back to “${name}”.`);
  }
  host.state.terminals = [{ address: "k1", state: "live", program, name: "nav-flicker" }];
  assert.equal(asked(() => rename("pane", "p1")).hint, "Leave it empty to go back to “Nav flicker”.");
});

test("a shortcut renames what's in front of you", () => {
  setUp();
  for (const what of ["tab", "pane", "space"])
    assert.equal(asked(() => renameHere(`${what}.rename`)).title, `Rename ${what}`);
});

test("with who it is first, a tab still goes back to its task's name, and one you named keeps yours", () => {
  const program = { name: "Claude Code", agent: true, icon: "icons/claude.svg" },
    named = (tab) => {
      setUp({ tab, pane: { program } });
      host.state.terminals = [{ address: "k1", state: "live", program, name: "nav-flicker", labels: {} }];
      host.state.shared = { "tc.side.animals": { k1: "wolf" }, "tc.names.first": true };
      return asked(() => rename("tab", "t1"));
    };
  assert.equal(named({}).hint, "It goes by “Nav flicker” until you name it.");
  assert.deepEqual(
    [named({ named: true, name: "release" }).name, named({ named: true, name: "release" }).hint],
    ["release", "Leave it empty to go back to “Nav flicker”."],
  );
});
