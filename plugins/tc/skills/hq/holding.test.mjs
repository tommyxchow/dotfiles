// Tests for holding.mjs. Run: node --test plugins/tc/skills/hq/holding.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { fromPs, holders, processes, words } from "./holding.mjs";

const GB = 1024 ** 3;
// pid parent bytes cpu_ms name
const table = (cpu = {}) =>
  processes(
    [
      `10 0 ${GB} 0 claude.exe`,
      `11 10 ${GB} 0 node.exe`,
      `20 0 ${2 * GB} 0 chrome.exe`,
      `21 20 ${GB} 0 chrome.exe`,
      `30 0 ${GB / 2} 0 spotify.exe`,
      `31 30 100 0 esbuild.exe`,
      `40 0 100 0 node.exe`,
      `41 40 100 0 node.exe`,
      `50 0 100 0 MsMpEng.exe`,
    ]
      .map((line) => {
        const [pid, parent, bytes, , name] = line.split(" ");
        return `${pid} ${parent} ${bytes} ${cpu[pid] ?? 0} ${name}`;
      })
      .join("\r\n"),
  );
test("what an agent started is ours, their apps are apart, and the offer is made once", () => {
  // A tool only agents run is ours with no agent above it left to see, and so is a test's browser.
  const lost = processes(`60 0 ${GB} 0 node.exe\n61 0 ${GB} 0 headless chrome.exe`);
  assert.deepEqual(holders(lost, lost, 5000).theirs, []);
  const found = holders(table(), table(), 5000);
  const said = words(found, false);
  assert.match(said.lines[0], /ours: (claude|node) 1\.0 GB, (claude|node) 1\.0 GB$/);
  assert.match(said.lines[1], /apps: chrome 3\.0 GB, spotify 0\.5 GB/);
  assert.doesNotMatch(said.lines.join("\n"), /msmpeng/);
  assert.match(said.lines[2], /closing chrome would free about 3\.0 GB.*without a yes/);
  assert.equal(said.offers, true);
  assert.equal(words(found, true).lines.length, 2);
});

test("an app is offered by its own name, a system service never, and one opened from Herdr is still theirs", () => {
  const mac = processes(
    fromPs(
      [
        `7 1 ${GB / 1024} 0:00.00 /Applications/Google Chrome.app/Contents/Frameworks/x/Google Chrome Helper (Renderer).app/Contents/MacOS/Google Chrome Helper (Renderer)`,
        `8 1 ${GB / 1024} 0:00.00 /System/Library/Frameworks/CoreServices.framework/Support/mds_stores`,
        `9 1 ${GB / 1024} 0:00.00 /usr/local/bin/node`,
      ].join("\n"),
    ),
  );
  const apart = (found) => [found.ours.map((one) => one.name), found.theirs.map((one) => one.name)];
  assert.deepEqual(apart(holders(mac, mac, 5000)), [["node"], ["google chrome"]]);
  const opened = processes(`70 0 ${GB} 0 herdr-app.exe\n71 70 ${GB} 0 chrome.exe\n72 71 ${GB} 0 chrome.exe`);
  assert.deepEqual(apart(holders(opened, opened, 5000)), [["herdr-app"], ["chrome"]]);
});

test("a Mac's processor time and memory are read in the same units", () => {
  const one = processes(fromPs("  7   1  2048 1-01:02:03.50 /Applications/Arc.app/Contents/MacOS/Arc\n")).get(7);
  assert.deepEqual(one, { parent: 1, bytes: 2097152, cpu: 90123500, name: "arc", system: false });
});
