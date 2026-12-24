import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";

const { notices, dropNotice } = await loadMod("../shared/notices.js"),
  { default: Notice } = await loadMod("tc-notice/main.js"),
  { sayAway } = await loadMod("../shared/tell-outside.js");

// What one toast of Herdr's comes to: what the row of tabs has to say, and what the system was asked to.
function open(props, state = {}) {
  for (const { id } of notices()) dropNotice(id);
  const ran = [];
  host.reset({
    props: { overlay: "o1", ...props },
    exec: async (...args) => {
      ran.push(args);
      return { code: 0, stdout: "", stderr: "" };
    },
    ...state,
  });
  new Notice().init();
  assert.equal(host.state.closed, "o1", "nothing is left in the corner");
  return { says: notices().map(({ title }) => title), ran };
}
const agent = (level) => ({ title: "nav needs you", level, action: { name: "agent.focus", args: { terminal: "k1" } } }),
  terminals = [{ address: "k1", report: { msg: 'approve Bash: git push "it\'s"' } }],
  away = (platform) => ({ terminals, window: { platform, active: false } });

test("what an agent does isn't said in the window, and anything else is", () => {
  assert.deepEqual(open(agent("error"), { terminals }), { says: [], ran: [] });
  assert.deepEqual(
    open(agent("info"), away("windows")),
    { says: [], ran: [] },
    "one that finished needs nothing of you",
  );
  assert.deepEqual(open({ title: "Couldn't send", level: "error" }, away("windows")).says, ["Couldn't send"]);
  assert.deepEqual(open({ title: "Saved", body: null }).says, ["Saved"]);
});

test("with another app in front the system says an agent needs you, and no quote in its words ends the script early", () => {
  const [[mac, macArgs]] = open(agent("error"), away("macos")).ran;
  assert.equal(mac, "osascript");
  assert.deepEqual(macArgs.slice(-2), ["nav needs you", 'Approve Bash: git push "it\'s"']);
  const [[windows, args]] = open(agent("error"), away("windows")).ran;
  assert.equal(windows, "powershell");
  assert.doesNotMatch(args.at(-1), /git push|it's/);
  const [[, bare]] = open(agent("error"), { window: { platform: "windows", active: false } }).ran;
  assert.match(bare.at(-1), /Escape\(''\)/, "one that says nothing");
  sayAway(true);
  assert.deepEqual(open(agent("error"), away("windows")).ran, [], "nobody is there while HQ is on autopilot");
  sayAway(false);
  // A name that starts like an option is still only a word.
  const [[, dashed]] = open({ ...agent("error"), title: "-e do shell script" }, away("macos")).ran;
  assert.deepEqual(dashed.slice(2, 4), ["herdr", "-e do shell script"]);
});
