// A choice can hold a doc's marked-up words, individual lines in a narrow list or HTML on the phone.
// Keep the order here: "Recommended" comes right after the name's last word, or `below` it where it doesn't fit there, as one more word
// would. Only the host knows how to put two things on the same line.
export const RECOMMENDED = "Recommended",
  OWN = "Write your own answer",
  NOTE = "Add a note",
  // What the same field says once Send was pressed with nothing picked or written.
  PICK_FIRST = "Pick one of these, or write your own answer here",
  WRITE_FIRST = "Write your answer here";

export function choiceLines({ names, tag, below = false, reasons, end = null, at = 0 }, beside) {
  const lines = [...names, ...(below ? [tag] : []), ...reasons];
  return lines.map((line, i) => {
    const label = !below && i === names.length - 1 && tag,
      action = i === at && end;
    return label || action ? beside(line, label, action) : line;
  });
}
