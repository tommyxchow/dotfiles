// Why an `hc send` failed, in words a panel can show after "Couldn't send". It imports nothing,
// so Node can test it.
export function sendFailure(result) {
  try {
    const error = JSON.parse(result.stdout).error;
    if (error?.kind === "blocked") return "it's waiting on a prompt. Answer it there, then send again";
    if (error?.message) return error.message;
  } catch {}
  return (result.stderr || result.stdout).trim() || `hc send exited with ${result.code}`;
}
