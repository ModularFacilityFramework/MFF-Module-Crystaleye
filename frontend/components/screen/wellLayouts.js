// Where the drops and the reservoir sit in one well of a plate, in a cell of
// 100 x 100 units, picture orientation (row A at the top, column 12 on the
// right). From the approved design; MiTeGen's three drops from the stored
// imager positions, which put them in one line. Unknown formats get their drops
// in a plain grid with no reservoir, because its place is not known.

export const CELL = 100;

const circle = (drop, cx, cy, r) => ({ drop, cx, cy, r });

const KNOWN = {
  // SWISSCI 3-lens: drop 1 top left, reservoir top right, drops 2 and 3 below.
  '3 drop mrc': {
    drops: [circle(1, 27, 27, 21), circle(2, 27, 73, 21), circle(3, 73, 73, 21)],
    reservoir: { x: 53, y: 7, width: 40, height: 40 }
  },
  // Long reservoir on the left, the two drops one above the other.
  '2 drop mrc': {
    drops: [circle(1, 70, 27, 21), circle(2, 70, 73, 21)],
    reservoir: { x: 8, y: 7, width: 34, height: 86 }
  },
  '3 drop mitegen': {
    drops: [circle(1, 18, 50, 15), circle(2, 50, 50, 15), circle(3, 82, 50, 15)],
    reservoir: null
  }
};

// `count` drops, filled row by row, in as square a grid as holds them.
function grid(count) {
  const across = Math.ceil(Math.sqrt(count));
  const down = Math.ceil(count / across);
  const width = CELL / across;
  const height = CELL / down;
  const r = Math.min(width, height) * 0.42;
  return Array.from({ length: count }, (_, i) => circle(
    i + 1,
    width * (i % across + 0.5),
    height * (Math.floor(i / across) + 0.5),
    r
  ));
}

// The layout for a format { name, drops }. `drops` is how many drops to place:
// the format's, or more when the plate has used a higher drop number.
export function wellLayout(formatName, drops) {
  const known = KNOWN[String(formatName || '').trim().toLowerCase()];
  if (known && drops <= known.drops.length) return known;
  return { drops: grid(Math.max(1, drops)), reservoir: null };
}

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
