// Each distinct problem is logged once, not on every refresh.
const warned = new Set();
export function warn(what, err) {
  const line = `tc-side: ${what}: ${err}`;
  if (!warned.has(line)) console.log(line);
  warned.add(line);
  return null;
}
