// The private window writes a reply and kitchen-sink.mjs reads it.
// Herdr writes at most 1 MiB. One UTF-16 unit takes at most three bytes
// in UTF-8, and the two halves of a supplementary character must stay together.
const LIMIT = Math.floor(2 ** 20 / 3);

export async function writeReply(file, reply, write) {
  const text = JSON.stringify(reply);
  if (text.length <= LIMIT) return write(file, text);

  let chunks = 0;
  for (let from = 0; from < text.length;) {
    let end = from + LIMIT;
    const last = text.charCodeAt(end - 1);
    if (last >= 0xd800 && last <= 0xdbff) end--;
    await write(`${file}.${chunks++}`, text.slice(from, end));
    from = end;
  }
  // The reader looks for this file, so publish it last.
  await write(file, JSON.stringify({ n: reply.n, chunks }));
}

export function readReply(file, read) {
  const reply = JSON.parse(read(file, "utf8"));
  if (!reply.chunks) return reply;
  let text = "";
  for (let i = 0; i < reply.chunks; i++) text += read(`${file}.${i}`, "utf8");
  return JSON.parse(text);
}
