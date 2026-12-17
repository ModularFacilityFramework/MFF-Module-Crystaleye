// The size of one well's square cell on the plate map, and the row letters.

export const CELL = 100;

// 0 -> "A", 25 -> "Z", 26 -> "AA".
export function rowLetter(index) {
  let n = index;
  let text = '';
  do {
    text = String.fromCharCode(65 + (n % 26)) + text;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return text;
}
