// Why an `hc send` failed, in words a panel can show after "Couldn't send". It imports nothing,
// so Node can test it.
export const AT_PROMPT = "it's waiting on a prompt. Answer it there, then send again";
export function sendFailure(result) {
  const said = (result.stderr || result.stdout).trim();
  try {
    // hc writes `{"error":{"kind":"blocked",...}}` to stderr.
    const { error } = JSON.parse(said);
    if (error?.kind === "blocked") return AT_PROMPT;
    if (error?.message) return error.message;
  } catch {}
  return said || `it ended with code ${result.code}`;
}

// Words as they go into a terminal, without what a key would send: one of those in a line of a diff could end the paste early
// and press Enter, or anything else.
export const keyless = (words) => words.replace(/\r\n?/g, "\n").replace(/[^\P{Cc}\n\t]/gu, " ");
