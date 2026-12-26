// Prints the sessions that run in the cloud, for cloud.js: `cloud-sessions list --ask` (bin/cloud-sessions.mjs), from the copy on this
// computer's PATH. With those that work here with no terminal (alone.mjs), so it's one look for both. A file of its own here, so a window on made-up sessions can have a made-up one in its place (photos-demo.mjs).
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { aloneNow } from "./alone.mjs";

try {
  const { listNow } = await import(pathToFileURL(realpathSync(join(homedir(), ".local/bin/cloud-sessions"))));
  console.log(JSON.stringify({ ...(await listNow(homedir(), { asks: true })), alone: aloneNow(homedir()) }));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
