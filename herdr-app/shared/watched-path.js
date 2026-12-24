// A path as `watchFolder` tells it, with plain slashes and none at its end, to compare with one of ours. Windows tells them as
// \\?\C:\…, and one on a network as \\?\UNC\server\….
export const watchedPath = (path) =>
  path
    .replace(/\\/g, "/")
    .replace(/^\/\/\?\/(UNC(?=\/))?/i, (_, share) => (share ? "/" : ""))
    .replace(/\/+$/, "");
