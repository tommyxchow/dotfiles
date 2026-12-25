import assert from "node:assert/strict";
import { test } from "node:test";
import { dollars } from "./dollars.js";

// What Herdr is handed, with each backslash that was put in shown as ¦, so it's told from one that was written.
function marked(words) {
  const { text, to } = dollars(words);
  let out = "";
  for (let i = 0; i < words.length; i++) out += (to(i + 1) - to(i) > 1 && words[i] === "$" ? "¦" : "") + words[i];
  assert.equal(text, out.replaceAll("¦", "\\"));
  return out;
}
const same = (...all) => {
  for (const words of all) assert.equal(marked(words), words);
};

test("two prices in a line are prices, in links, bold, tables, bullets and a paragraph under a bullet", () => {
  for (const [words, drawn] of [
    [
      "[1.14 acres asking $2.1 million](https://example.com/x) and [2.72 acres asking $3.5 million](https://example.com/y)",
      "[1.14 acres asking ¦$2.1 million](https://example.com/x) and [2.72 acres asking ¦$3.5 million](https://example.com/y)",
    ],
    [
      "[$1,200](https://example.com), 910 below at $600, garage at $400",
      "[¦$1,200](https://example.com), 910 below at ¦$600, garage at ¦$400",
    ],
    [
      "**About $1,240 a foot.** At $1,300 it's $10.2 million",
      "**About ¦$1,240 a foot.** At ¦$1,300 it's ¦$10.2 million",
    ],
    ["| Land | $2 |\n| - | - |\n| **$5** | [$6](a) |", "| Land | ¦$2 |\n| - | - |\n| **¦$5** | [¦$6](a) |"],
    ["- One at $5.\n\n    More at **$6**.", "- One at ¦$5.\n\n    More at **¦$6**."],
    ["$5-$10, US$5/US$6, $5/$6 and $3k", "¦$5-¦$10, US¦$5/US¦$6, ¦$5/¦$6 and ¦$3k"],
    ["$HOME and $PATH, A$AP and Ke$ha, $x-$y", "¦$HOME and ¦$PATH, A¦$AP and Ke¦$ha, ¦$x-¦$y"],
    ["From $$ to $$$ and **$$** places", "From ¦$¦$ to ¦$¦$¦$ and **¦$¦$** places"],
    ["a $x **and** b$ or [$x](y$)", "a ¦$x **and** b¦$ or [¦$x](y¦$)"],
    [
      "[https://example.com/$x](https://example.com/$x) at $5",
      "[https://example.com/¦$x](https://example.com/¦$x) at ¦$5",
    ],
    ["- a `tick and $5\n- another ` and $6", "- a `tick and ¦$5\n- another ` and ¦$6"],
  ])
    assert.equal(marked(words), drawn);
});
test("code, HTML, a bare address and a dollar sign with a backslash stay as they're written", () => {
  same(
    "`$HOME` and `$PATH`",
    "```sh\necho $HOME $PATH\n```",
    "- A step:\n\n  ```sh\n  echo $HOME\n\n  echo $PATH\n  ```",
    "    echo $HOME\n    echo $PATH",
    "\\$5 and \\$6",
    'https://example.com/$x and <a href="$y">this</a>',
    "one price, $5",
    "<details>\n<summary>Cost</summary>\n- $5 or $6\n</details>",
    "Prices:\n<table>\n<tr><td>$5</td></tr>\n<tr><td>$6</td></tr>\n</table>",
  );
  assert.equal(marked("<b>$5</b> or\n\n$6"), "<b>¦$5</b> or\n\n¦$6");
  assert.equal(marked("`$a` costs $5 or $6"), "`$a` costs ¦$5 or ¦$6");
});
test("a formula stays one, beside a price too", () => {
  same(
    "$x$ and $x^2 + y_1$",
    "$\\frac{a}{b}$, $2^n$ and ($n$)",
    "$$\nE = mc^2\n\nF = ma\n$$",
    "$$a = b$$",
    "Text\n$$\\{a\\}$$",
    "The sum $$a_1 * b * c$$ is",
  );
  assert.equal(marked("It's $5 for $n$ of them, or $6"), "It's ¦$5 for $n$ of them, or ¦$6");
});
test("a place in the words is found in what's drawn, and back", () => {
  const words = "a $5 and **$6** b",
    { text, to, from } = dollars(words);
  for (const part of ["a ", "5 and", "6**", " b"]) {
    const at = words.indexOf(part);
    assert.equal(text.slice(to(at), to(at) + part.length), part);
    assert.equal(from(to(at)), at);
  }
  for (let i = 0; i <= words.length; i++) assert.equal(from(to(i)), i);
  assert.equal(
    text.slice(to(words.indexOf("$6")), to(words.indexOf("$6") + 2)),
    "\\$6",
    "a mark over a price takes its backslash along",
  );
});
