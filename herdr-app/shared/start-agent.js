// Starting an agent from one of our panels, behind the tab you're in.

import { hc, home, knownAgents, run, spaces, window } from "herdr";
import { linux } from "./where.js";
import { panes, terminals } from "./one-read.js";
import { hqAccount } from "./account.js";

// The agents we offer to start, by Herdr's own name for each (`key` in what knownAgents gives). Herdr knows about
// twenty and has no setting to leave one out, so this is that list: to have one back, add its name.
export const STARTS = ["claude", "opencode"];

export function agentCommand(agent, space) {
  if (spaces().find((s) => (space ? s.id === space : s.active))?.machine) return agent.run;
  // Mini, OpenCode's small one. Another computer's may not have it, and Herdr doesn't say.
  if (agent.key === "opencode") return [agent.run[0], "mini", ...agent.run.slice(1)];
  if (agent.key !== "claude") return agent.run;
  if (hqAccount(terminals()) !== "claude2") return agent.run;
  // hc starts an executable directly. A .cmd wrapper would cut a multiline prompt.
  const command =
    window()?.platform === "windows" && !linux()
      ? ["pwsh", "-NoProfile", "-File", `${home()}/.local/bin/claude2.ps1`]
      : ["claude2"];
  return [...command, ...agent.run.slice(1)];
}

// How long one gets to show up, and between one look and the next.
const UP_MS = 30_000,
  LOOK_MS = 250;
const tabs = () => spaces().flatMap((space) => space.tabs ?? []);

// The one you start most, in `folder`, in a tab of `space` or else of the one showing, with `task` as its first message and called `name`. Gives its address. Fails with why, in words to put
// after "Couldn't start a session:".
export async function startAgent({ name, folder, space = null, task }, cx) {
  const agent = (await knownAgents()).find((one) => one.installed && STARTS.includes(one.key));
  if (!agent) throw new Error("no agent is installed here");
  const before = new Set(tabs().map(({ id }) => id));
  const argv = agentCommand(agent, space),
    // Herdr puts a first message right after the command, and Mini takes none there (2.7.0).
    first = task && argv[1] === "mini" ? { argv: [...argv, `--prompt=${task}`] } : { argv, task };
  run("tab.new", { name, ...first, focus: false, folder, ...(space && { space }) });
  for (let waited = 0; waited < UP_MS; waited += LOOK_MS) {
    await cx.sleep(LOOK_MS);
    // By its own new tab, since another session can start meanwhile.
    const tab = tabs().find(({ id, name: called }) => !before.has(id) && called === name),
      at = tab && panes().find((pane) => pane.tab === tab.id)?.terminal,
      up = at && terminals().find((k) => k.address === at && k.state === "live" && k.program?.key === agent.key);
    if (!up) continue;
    await hc(["label", up.address, `tc.agent=${name}`]).catch(() => null); // Only what it's called.
    return up.address;
  }
  throw new Error("it didn't come up. Look for its tab before you try again");
}
