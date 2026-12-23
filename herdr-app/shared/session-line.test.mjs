import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";

const { pieces } = await loadMod("../shared/session-line.js");
const claude = { name: "Claude Code", icon: "icons/claude.svg" }, of = (words, ...who) => pieces(words, who).map(({ text, app }) => (app ? `[icon]${text}` : text)).join("");

test("a session's icon stands right before its name, where it's named and nowhere else", () => {
  assert.equal(of("Send to cards", { name: "cards", app: claude }), "Send to [icon]cards");
  assert.equal(of("cards has closed, so HQ gets these.", { name: "HQ", app: claude }, { name: "cards", app: claude }), "[icon]cards has closed, so [icon]HQ gets these.");
  assert.equal(of("Couldn't send to nav: nav-2 is busy", { name: "nav", app: claude }), "Couldn't send to [icon]nav: nav-2 is busy");
  assert.equal(of("Sent to nav-2", { name: "nav", app: claude }), "Sent to nav-2", "part of another name isn't it");
  assert.equal(of("Types \u201cupdate docs now\u201d in docs", { name: "docs", app: claude }), "Types \u201cupdate docs now\u201d in [icon]docs", "nor is a word in what's typed");
});

test("a session whose harness isn't known shows its name alone", () => {
  assert.equal(of("Send to cards", { name: "cards", app: null }), "Send to cards");
  assert.equal(of("Send to cards", { name: undefined, app: claude }), "Send to cards");
});
