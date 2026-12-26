import assert from "node:assert/strict";
import test from "node:test";
import { byText } from "./by-text.js";
import { alike } from "./answer-text.js";

test("what's made of a text is made once, and of another text anew, however many there have been", () => {
  let made = 0;
  const its = byText((text) => (made++, text ? text.length : undefined));
  assert.deepEqual([its("two"), its("two"), its("three"), its(""), its("")], [3, 3, 5, undefined, undefined]);
  assert.equal(made, 3);
  for (let i = 0; i < 2000; i++) assert.equal(its(`${i}`), `${i}`.length);
  assert.equal(its("two"), 3, "let go meanwhile, and the same again");
});
test("the words of a choice are the same each time they're asked for", () => {
  for (let i = 0; i < 2; i++) assert.equal(alike("**Publish**  now."), "publish now");
});
