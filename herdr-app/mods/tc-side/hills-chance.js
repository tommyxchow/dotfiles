// A number from 0 to 1 that's the same each time for the same `a` and `b`, so what is by chance in the hills stays where it is. No Herdr imports, so
// land-pictures.mjs draws by it too.
export const chance = (a, b = 0) => {
  let h = (Math.imul(a + 101, 374761393) + Math.imul(b + 7, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
