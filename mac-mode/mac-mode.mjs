#!/usr/bin/env node
// mac-mode: opens a MacBook to one PC for a day at most, with one press on the Mac, and closes it again.
//
//   on the Mac   mac-mode setup       makes the button. The button opens it, and nothing else does
//                mac-mode status      whether it's on, and why it went off
//                mac-mode off         turns it off, and clears up after a crash
//                mac-mode log         when it was open, and who came in
//   on the PC    mac-mode setup       makes this PC's key
//                mac-mode             finds the Mac, adds it to Herdr and shows its simulator, until Ctrl+C or the Mac closes
//                mac-mode status      whether the Mac is open
//                mac-mode name <name> what it's called in Herdr
//                mac-mode forget      after the Mac was set up again
//   on either    mac-mode uninstall
//
// `hold` is what the button runs, and `hello` and `sim <port>` are what the PC asks for on the Mac. README.md says how it works.
import { Told } from "./shared.mjs";

const [verb, ...rest] = process.argv.slice(2);
const mac = (process.env.MAC_MODE_AS || process.platform) === "darwin";
const verbs = mac
  ? {
      setup: "setup",
      hold: "hold",
      hello: "hello",
      sim: "sim",
      status: "status",
      off: "off",
      log: "showLog",
      uninstall: "uninstall",
    }
  : { "": "connect", setup: "setup", status: "status", name: "name", forget: "forget", uninstall: "uninstall" };
const does = Object.hasOwn(verbs, verb ?? "") ? verbs[verb ?? ""] : undefined;
try {
  if (!does)
    throw new Told(
      `usage: mac-mode ${Object.keys(verbs)
        .filter((each) => !["hold", "hello", "sim"].includes(each))
        .join(" | ")}`,
      64,
    );
  const half = await import(mac ? "./mac.mjs" : "./pc.mjs");
  await half[does](...rest);
  // Readline would keep it waiting for more.
  if (["setup", "uninstall", "connect"].includes(does)) process.exit(0);
} catch (error) {
  if (!(error instanceof Told)) throw error;
  console.error(error.message);
  process.exit(error.code);
}
