// What this thread has used of the processor so far, in ms, for a test that something is worked out in time to be drawn. By the clock such
// a test failed on a busy computer, where other programs take their turn in between.
export function cpuMs() {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1000;
}
