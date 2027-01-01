// Each test file gets one snapshot, shared by its checks and gone when the file finishes.
import { globSync, readFileSync } from "node:fs";

const cwd = new URL("../", import.meta.url);
export const panelSources = globSync(["mods/*/*.js", "shared/*.js"], { cwd }).map((path) => {
  const file = path.replaceAll("\\", "/");
  return { file, code: readFileSync(new URL(file, cwd), "utf8") };
});
