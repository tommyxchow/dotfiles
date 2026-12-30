// What an agent is started with, from the + menu and from a panel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { agentCommand, startAgent } = await loadMod("../shared/start-agent.js");
const opencode = { key: "opencode", run: ["opencode"] };

test("OpenCode starts as Mini here, and as it is on another computer, whose OpenCode can be older", () => {
  host.reset({
    spaces: [
      { id: "here", active: true, tabs: [] },
      { id: "there", machine: "studio", tabs: [] },
    ],
  });
  assert.deepEqual(agentCommand(opencode), ["opencode", "mini"]);
  assert.deepEqual(agentCommand(opencode, "here"), ["opencode", "mini"]);
  assert.deepEqual(agentCommand({ ...opencode, run: ["opencode", "--auto"] }), ["opencode", "mini", "--auto"]);
  assert.deepEqual(agentCommand(opencode, "there"), ["opencode"]);
  assert.deepEqual(opencode.run, ["opencode"], "what Herdr says of it stays as it was");
});

test("a first message goes to Mini whole, by name, since it refuses one that only follows its command", async () => {
  const task = `--look at "this"\nLine two\n\nThe last`,
    started = async (key) => {
      host.reset({
        spaces: [{ id: "here", active: true, tabs: [] }],
        knownAgents: [{ key, run: [key], installed: true }],
      });
      await startAgent({ name: "Late orders", folder: "C:/shop", task }, { sleep: async () => {} }).catch(() => {});
      const [[, { argv, task: rest }]] = host.ran;
      return [argv, rest];
    };
  assert.deepEqual(await started("opencode"), [["opencode", "mini", `--prompt=${task}`], undefined]);
  assert.deepEqual(await started("claude"), [["claude"], task]);
});
