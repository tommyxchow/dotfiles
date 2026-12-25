import { test } from "node:test";
import assert from "node:assert/strict";
import { host } from "../test/fake-host.mjs";

const { heldPicture } = await import("./clip-image.js");

test("on a Mac the picture goes back only over its own words, told apart with an emoji across the cut too", async () => {
  const words = `${"x".repeat(199)}😀 and 😀${"y".repeat(199)}`;
  // What the script gets of the system there: `exit` comes only with stdlib, and an argument is text that has been through UTF-8.
  const mac = (script, args, board) => {
    const known = new Set(),
      $ = {
        NSBitmapImageRep: {
          imageRepWithContentsOfFile: () => ({ isNil: () => false, representationUsingTypeProperties: () => "png" }),
        },
        NSDictionary: {},
        NSPasteboard: {
          generalPasteboard: {
            stringForType: () => ({ isNil: () => board.text === null, js: board.text }),
            get clearContents() {
              return (board.text = null);
            },
            setDataForType: (data) => (board.picture = data),
          },
        },
      },
      ObjC = {
        import(name) {
          known.add(name);
          if (name === "stdlib")
            $.exit = (code) => {
              throw { code };
            };
        },
      };
    try {
      new Function("ObjC", "$", `${script}; return run;`)(ObjC, $)(args.map((arg) => Buffer.from(arg).toString()));
      return { code: 0, stdout: "", stderr: "" };
    } catch (e) {
      return { code: e.code ?? 1, stdout: "", stderr: String(e.message ?? "") };
    }
  };
  for (const [text, picture] of [
    [words, "png"],
    [words.replace(" and ", " or  "), "png"], // The same length and ends: as far as it looks.
    [`${words}!`, undefined],
    ["copied since", undefined],
  ]) {
    const board = { text };
    host.reset({
      appHome: "/tmp",
      window: { platform: "macos" },
      exec: async (_command, args) =>
        args[3].includes("writeToFileAtomically")
          ? { code: 0, stdout: "", stderr: "" }
          : mac(args[3], args.slice(4), board),
    });
    const held = await heldPicture();
    await held.back(words);
    assert.equal(board.picture, picture);
  }
});
