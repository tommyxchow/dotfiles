import { setTimeout as pause } from "node:timers/promises";

// One reader per caller/account, for public JSON reads only. The one POST
// supported here is OSV's read-only advisory lookup.
const transient = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "EPIPE",
  "EAI_AGAIN",
  "ENOTFOUND",
  "ENETDOWN",
  "ETIMEDOUT",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_SOCKET",
]);

function retryAt(response, host, now) {
  const after = response.headers?.get("retry-after")?.trim(),
    limited = response.headers?.get("x-ratelimit-remaining") === "0",
    reset = limited ? Number(response.headers.get("x-ratelimit-reset")) * 1000 : 0;
  const due = /^\d+$/.test(after) ? now + Number(after) * 1000 : /^[A-Za-z]{3}, /.test(after) ? Date.parse(after) : 0;
  const floor = Math.max(due || 0, reset || 0);
  if (response.status === 403 && !limited && !floor) return null;
  if (![403, 408, 429, 500, 502, 503, 504].includes(response.status)) return null;
  const githubLimit = response.status === 429 && ["api.github.com", "raw.githubusercontent.com"].includes(host);
  return floor || (limited || githubLimit ? now + 60_000 : 0);
}

export function jsonReader(
  ask,
  {
    budget,
    attempts = 4,
    signal,
    random = Math.random,
    clock = () => performance.now(),
    wall = Date.now,
    sleep = (ms, signal) => pause(ms, undefined, { signal }),
  },
) {
  const active = new Map(),
    deferred = new Map();
  async function read(url, body) {
    const { host } = new URL(url),
      until = clock() + budget,
      owner = new AbortController(),
      current = signal ? AbortSignal.any([signal, owner.signal]) : owner.signal,
      expired = new DOMException("Read timed out", "TimeoutError");
    const timeout = setTimeout(() => owner.abort(expired), budget);
    try {
      for (let n = 0; ; n++) {
        current.throwIfAborted();
        if (clock() >= until) throw expired;
        const later = deferred.get(host);
        if (later?.retryAt > wall()) throw later;
        deferred.delete(host);
        let error,
          floor = 0;
        try {
          const response = await ask(url, { signal: current, ...(body && { method: "POST", body }) });
          if (response.ok) {
            const data = await response.json();
            current.throwIfAborted();
            if (clock() >= until) throw expired;
            return data;
          }
          error = Object.assign(new Error(`${host} answered ${response.status}`), {
            status: response.status,
          });
          floor = retryAt(response, host, wall());
          if (floor > (deferred.get(host)?.retryAt ?? 0)) deferred.set(host, Object.assign(error, { retryAt: floor }));
          await response.body?.cancel().catch(() => {});
          if (floor === null) throw error;
        } catch (cause) {
          if (!transient.has(cause?.cause?.code ?? cause?.code) && cause?.name !== "TimeoutError") throw cause;
          error = cause;
        }
        current.throwIfAborted();
        const window = Math.min(8000, 250 * 2 ** Math.min(n, 20));
        const delay = Math.max((window * (1 + random())) / 2, floor - wall());
        if (n + 1 >= attempts || delay >= until - clock()) throw error;
        await sleep(Math.ceil(delay), current);
      }
    } finally {
      clearTimeout(timeout);
    }
  }
  return (url, query) => {
    if (query !== undefined && url !== "https://api.osv.dev/v1/query")
      throw new Error("Only OSV queries can be repeated");
    const body = JSON.stringify(query),
      key = JSON.stringify([url, body]);
    if (!active.has(key))
      active.set(
        key,
        read(url, body).finally(() => active.delete(key)),
      );
    return active.get(key);
  };
}
