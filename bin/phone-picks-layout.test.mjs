import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { htmlFor, PHONES, tryPage } from "./phone-picks.mjs";
import { browser, home, read, test } from "./phone-picks.fixture.mjs";

test("the try says when a picture doesn't open, and passes twenty questions", async () => {
  const twenty = {
    round: "r",
    ...read(
      Array.from(
        { length: 20 },
        (_, i) =>
          `## ${i + 90}. Question ${i} with averyveryverylongunbrokenwordthathasnowheretowrapatall/in/it?\n\n- **a. Yes.** Recommended: why.\n- **b. No.**`,
      ).join("\n\n"),
    ),
  };
  const file = path.join(home, "try.html");
  fs.writeFileSync(file, htmlFor(twenty));
  assert.deepEqual(await tryPage(browser, file, twenty), []);
  const bad = read("## 3. Which?\n\n![Gone](broken.svg)\n\n- **a. One.**\n- **b. Two.**");
  fs.writeFileSync(file, htmlFor(bad));
  assert.match(
    (await tryPage(browser, file, bad, [PHONES[0]])).join("\n"),
    /3 on a large iPhone: has a picture that doesn't open/,
  );
});
