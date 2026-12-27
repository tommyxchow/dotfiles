// A choice can hold a doc's marked-up words, individual lines in a narrow list or HTML on the phone.
// Keep the order here. Only the host knows how to put two things on the same line.
export const RECOMMENDED = "Recommended",
  OWN = "Write your own answer",
  NOTE = "Add a note";

export function choiceLines({ names, tag, below = false, reasons, end = null, at = 0 }, beside) {
  const lines = [...names, ...(below ? [tag] : []), ...reasons];
  return lines.map((line, i) => {
    const label = !below && i === 0 && tag,
      action = i === at && end;
    return label || action ? beside(line, label, action) : line;
  });
}
