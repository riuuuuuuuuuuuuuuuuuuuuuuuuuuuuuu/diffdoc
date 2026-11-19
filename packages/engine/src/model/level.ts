// The alpha of every level, 0 to 255, as the fraction of 255 it is.
//
// The picture engine reads the alpha of every pixel of every picture, and a
// division there costs more than a table lookup. The table holds the very
// numbers `level / 255` gives, so every result is the same as before.

export const OVER_255: Float64Array = (() => {
  const table = new Float64Array(256);
  for (let level = 0; level < 256; level++) table[level] = level / 255;
  return table;
})();
