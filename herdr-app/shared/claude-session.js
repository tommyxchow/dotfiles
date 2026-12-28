import { home, readTextFile } from "herdr";

// The installer can link sessions and projects independently. A process number
// reused across two separate histories is unsafe to send to.
export async function claudeSession(pid) {
  if (!Number.isInteger(pid)) throw new Error("unknown process");
  const base = home()
      .replace(/[\\/]+$/, "")
      .replace(/\\/g, "/"),
    folders = [`${base}/.claude`, `${base}/.claude2`],
    files = await Promise.all(folders.map((dir) => readTextFile(`${dir}/sessions/${pid}.json`))),
    sessions = files.filter((file) => file !== null).map((file) => JSON.parse(file));
  if (sessions.length === 2 && sessions[0].sessionId !== sessions[1].sessionId) throw new Error("conflicting sessions");
  if (files[0] === null) folders.reverse();
  return { session: sessions[0], folders };
}
