// What an agent runs, in words. Run: node --test herdr-app/shared/model-name.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { modelName, runsOn } from "./model-name.js";

test("a model's id is said as its name, and a name stays as it is", () => {
  const names = {
    "gpt-6.3-astra": "GPT-6.3 Astra",
    "gpt-6": "GPT-6",
    "gpt-6.2-sol-mini": "GPT-6.2 Sol Mini",
    "openai/gpt-6.3-astra": "GPT-6.3 Astra",
    "claude-opus-5-6": "Opus 5.6",
    "claude-haiku-4-5-20251001": "Haiku 4.5",
    "gemini-3-pro": "Gemini 3 Pro",
    "vendor/kimi-k3": "Kimi K3",
    "Opus 5.6": "Opus 5.6",
    "GPT-6.3 Astra": "GPT-6.3 Astra",
  };
  assert.deepEqual(Object.fromEntries(Object.keys(names).map((id) => [id, modelName(id)])), names);
  assert.equal(modelName(undefined), null);
  assert.equal(modelName(""), null);
});

test("every program says the same three things in one order, and leaves out what it doesn't know", () => {
  assert.equal(
    runsOn({ model: "gpt-6.3-astra", effort: "high", program: "OpenCode" }),
    "GPT-6.3 Astra · high · OpenCode",
  );
  assert.equal(
    runsOn({ model: "Opus 5.6", effort: "medium", program: "Claude Code" }),
    "Opus 5.6 · medium · Claude Code",
  );
  assert.equal(runsOn({ program: "OpenCode" }), "OpenCode");
  assert.equal(runsOn({}), null);
});
