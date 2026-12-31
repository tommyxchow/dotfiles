// How a video's length reads. It needs nothing of a window's, as `phone-doc` says it too. clip-mark.js draws it.

export const lengthOf = (seconds) => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
