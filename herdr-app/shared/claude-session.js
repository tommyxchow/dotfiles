import { home, readTextFile } from "herdr";

// The installer can link sessions and projects independently. A process number
// can be reused, so try the newer session's transcript folder first.
export async function claudeSession(pid) {
  if (!Number.isInteger(pid)) throw new Error("unknown process");
  const base = home()
      .replace(/[\\/]+$/, "")
      .replace(/\\/g, "/"),
    folders = [`${base}/.claude`, `${base}/.claude2`],
    files = await Promise.all(folders.map((dir) => readTextFile(`${dir}/sessions/${pid}.json`))),
    [main, second] = files.map((file) => (file === null ? null : JSON.parse(file)));
  if (
    main &&
    second &&
    main.sessionId !== second.sessionId &&
    (!Number.isFinite(main.startedAt) || !Number.isFinite(second.startedAt) || main.startedAt === second.startedAt)
  )
    throw new Error("conflicting sessions");
  if (second && (!main || second.startedAt > main.startedAt)) return { session: second, folders: folders.reverse() };
  return { session: main, folders };
}
