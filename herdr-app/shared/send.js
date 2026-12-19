// Why an `hc send` failed, in words a panel can show after "Couldn't send". It imports nothing,
// so Node can test it.
export function sendFailure(result) {
  const said = (result.stderr || result.stdout).trim();
  try {
    // hc writes `{"error":{"kind":"blocked",...}}` to stderr.
    const { error } = JSON.parse(said);
    if (error?.kind === "blocked") return "it's waiting on a prompt. Answer it there, then send again";
    if (error?.message) return error.message;
  } catch {}
  return said || `hc send exited with ${result.code}`;
}
