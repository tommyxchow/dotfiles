// How a doc's video is played, for the page (clip.js) and for what makes its pieces (clip.mjs).
export const FPS = 30,
  PIECE = 8, // Frames in one: about a quarter of a second, which is also the most a pause is late by.
  WIDE = 1280,
  TALL = 1280,
  MOST_S = 60; // Longer than that opens in the computer's own player.

export const lengthOf = (seconds) => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
