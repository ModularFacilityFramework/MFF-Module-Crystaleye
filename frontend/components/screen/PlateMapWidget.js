// "PlateMapWidget" of CrystalEye's generated main window (core's ScreenHost
// draws the rest from the program's .ui file and bindings). Drawing only: where
// the drops sit, their colours, the hover texts and the threshold all arrive in
// the props, from the program; a click on a drop is sent back as "selected".
//
// props: rows, columns; layout { drops, reservoirs }: [x, y, width, height] as
// fractions of one well's square cell, drop N being drops[N - 1];
// drops: [{ well_drop_id, well, row, column (0-based), drop, colour ('' = not
// coloured), text }]; well and drop: the selected one, or null.
import React from 'react';
import styles from '../../styles/PlateViewer.module.css';
import { CELL, rowLetter } from '../plate/wellLayouts';

const MARGIN = 40; // room for the row letters and column numbers

const box = ([x, y, width, height]) => ({ x: x * CELL, y: y * CELL, width: width * CELL, height: height * CELL });
const circle = ([x, y, width, height]) => ({
  cx: (x + width / 2) * CELL, cy: (y + height / 2) * CELL, r: (Math.min(width, height) / 2) * CELL
});

function PlateMapWidget({ props, emit, disabled }) {
  const { rows, columns, layout, drops, well, drop } = props || {};
  // Nothing while loading, or for a plate with no wells (the screen says why).
  if (!(rows > 0) || !(columns > 0) || !layout || !Array.isArray(layout.drops)) return null;
  const places = layout.drops.map(circle);
  const reservoirs = (layout.reservoirs || []).map(box);
  const byWell = new Map(); // "row:column" -> its drops
  for (const d of Array.isArray(drops) ? drops : []) {
    const key = `${d.row}:${d.column}`;
    if (!byWell.has(key)) byWell.set(key, []);
    byWell.get(key).push(d);
  }
  const open = d => {
    if (!disabled) emit('selected', { well: d.well, drop: d.drop });
  };

  const cells = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < columns; c += 1) {
      const key = `${r}:${c}`;
      cells.push(
        <g key={key} transform={`translate(${MARGIN + c * CELL} ${MARGIN + r * CELL})`}>
          <rect className={styles.well} x="2" y="2" width={CELL - 4} height={CELL - 4} rx="6" />
          {reservoirs.map((place, i) => <rect key={i} className={styles.reservoir} rx="4" {...place} />)}
          {places.map((place, i) => <circle key={i} className={styles.noDrop} {...place} />)}
          {(byWell.get(key) || []).filter(d => places[d.drop - 1]).map(d => {
            const chosen = d.well === well && d.drop === drop;
            const label = String(d.text || `${d.well} drop ${d.drop}`);
            return (
              <circle
                key={d.drop}
                className={`${chosen ? styles.dropChosen : styles.drop}${d.colour ? '' : ` ${styles.uncoloured}`}`}
                {...places[d.drop - 1]}
                fill={d.colour || undefined}
                role="button" tabIndex={disabled ? -1 : 0} aria-label={label.split('\n')[0]}
                aria-disabled={disabled || undefined}
                data-well={d.well} data-drop={d.drop}
                onClick={() => open(d)}
                onKeyDown={e => {
                  if (e.key !== 'Enter' && e.key !== ' ') return;
                  e.preventDefault();
                  open(d);
                }}
              >
                <title>{label}</title>
              </circle>
            );
          })}
        </g>
      );
    }
  }

  const width = MARGIN + columns * CELL;
  const height = MARGIN + rows * CELL;
  return (
    // Square cells, as large as the space the screen gives allows.
    <svg className={styles.widgetMap} viewBox={`0 0 ${width} ${height}`} aria-label={`Plate map, ${rows} rows by ${columns} columns`}>
      {Array.from({ length: columns }, (_, i) => (
        <text key={`c${i}`} className={styles.axis} x={MARGIN + (i + 0.5) * CELL} y={MARGIN - 12}>{i + 1}</text>
      ))}
      {Array.from({ length: rows }, (_, i) => (
        <text key={`r${i}`} className={styles.axis} x={MARGIN / 2} y={MARGIN + (i + 0.5) * CELL + 10}>{rowLetter(i)}</text>
      ))}
      {cells}
    </svg>
  );
}

export default PlateMapWidget;
