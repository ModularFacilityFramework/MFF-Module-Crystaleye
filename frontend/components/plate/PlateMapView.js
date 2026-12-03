// The plate map: every well drawn as the real plate, with its reservoir and the
// drops where they are, each coloured by the ticked models' scores.
import React, { useState } from 'react';
import styles from '../../styles/PlateViewer.module.css';
import { HEAT_STOPS, dropValue, formatValue, heatColour, modelResult } from './heat';
import { CELL, rowLetter, wellLayout } from './wellLayouts';

const MARGIN = 40; // room for the row letters and column numbers

// "A" -> 0, "AA" -> 26.
const rowIndex = letters => Array.from(String(letters)).reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

// The plate's size: its format's, widened to whatever its drops use.
export function plateSize(format, drops) {
  let rows = (format && format.rows) || 0;
  let columns = (format && format.columns) || 0;
  let perWell = (format && format.drops) || 0;
  for (const d of drops) {
    rows = Math.max(rows, rowIndex(d.row) + 1);
    columns = Math.max(columns, d.column);
    perWell = Math.max(perWell, d.drop);
  }
  return { rows, columns, perWell };
}

function PlateMapView({
  detail, format, inspection, models, index, setup, mappings, selected, onOpen
}) {
  const [pointed, setPointed] = useState(null); // the text for the drop pointed at
  const { rows, columns, perWell } = plateSize(format, detail.drops);
  if (rows === 0 || columns === 0) return <p className={styles.empty}>This plate has no wells to draw.</p>;
  const layout = wellLayout(format && format.name, perWell);
  const records = new Map();
  for (const d of detail.drops) {
    if (d.wellDropId > 0) records.set(`${rowIndex(d.row)}:${d.column}:${d.drop}`, d);
  }

  // Each drop's value in this inspection.
  const values = new Map();
  if (inspection) {
    for (const d of records.values()) {
      values.set(d.wellDropId, dropValue(models, d.wellDropId, inspection.batchId, index, setup, mappings));
    }
  }
  const known = [...values.values()].filter(v => v !== null);
  const colouredCount = known.filter(v => v >= setup.threshold).length;
  const describe = (record, value) => {
    const lines = [`${record.well} drop ${record.drop}: ${value === null ? 'no score' : formatValue(value)}`];
    for (const model of models) {
      const result = modelResult(model, record.wellDropId, inspection.batchId, index, setup, mappings);
      if (result) lines.push(`${model.label}: ${result.text}`);
    }
    return lines;
  };

  const wells = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 1; c <= columns; c += 1) {
      const x = MARGIN + (c - 1) * CELL;
      const y = MARGIN + r * CELL;
      wells.push(
        <g key={`${r}:${c}`} transform={`translate(${x} ${y})`}>
          <rect className={styles.well} x="2" y="2" width={CELL - 4} height={CELL - 4} rx="6" />
          {layout.reservoir && <rect className={styles.reservoir} rx="4" {...layout.reservoir} />}
          {layout.drops.map(place => {
            const record = records.get(`${r}:${c}:${place.drop}`);
            if (!record || !inspection) {
              return <circle key={place.drop} className={styles.noDrop} cx={place.cx} cy={place.cy} r={place.r} />;
            }
            const value = values.get(record.wellDropId);
            const shows = value !== null && value >= setup.threshold;
            const lines = describe(record, value);
            const chosen = selected === record.wellDropId;
            return (
              <circle
                key={place.drop}
                className={`${chosen ? styles.dropChosen : styles.drop}${shows ? '' : ` ${styles.uncoloured}`}`}
                cx={place.cx} cy={place.cy} r={place.r}
                fill={shows ? heatColour(value) : undefined}
                role="button" tabIndex="0" aria-label={lines[0]}
                data-well={record.well} data-drop={record.drop}
                onClick={() => onOpen(record.wellDropId)}
                onKeyDown={e => {
                  if (e.key !== 'Enter' && e.key !== ' ') return;
                  e.preventDefault();
                  onOpen(record.wellDropId);
                }}
                onMouseEnter={() => setPointed(lines.join(' · '))}
                onMouseLeave={() => setPointed(null)}
                onFocus={() => setPointed(lines.join(' · '))}
                onBlur={() => setPointed(null)}
              >
                <title>{lines.join('\n')}</title>
              </circle>
            );
          })}
        </g>
      );
    }
  }

  return (
    <div>
      <div className={styles.mapScroll}>
        <svg
          className={styles.map}
          viewBox={`0 0 ${MARGIN + columns * CELL} ${MARGIN + rows * CELL}`}
          aria-label={`Plate map, ${rows} rows by ${columns} columns`}
        >
          {Array.from({ length: columns }, (_, i) => (
            <text key={`c${i}`} className={styles.axis} x={MARGIN + (i + 0.5) * CELL} y={MARGIN - 12}>{i + 1}</text>
          ))}
          {Array.from({ length: rows }, (_, i) => (
            <text key={`r${i}`} className={styles.axis} x={MARGIN / 2} y={MARGIN + (i + 0.5) * CELL + 10}>{rowLetter(i)}</text>
          ))}
          {wells}
        </svg>
      </div>
      <p className={styles.pointed} aria-live="polite">{pointed || 'Point at a drop for its scores; click it to open it.'}</p>
      <div className={styles.legend}>
        <span>0</span>
        <span className={styles.legendBar} style={{ background: `linear-gradient(to right, ${HEAT_STOPS.join(', ')})` }} />
        <span>9</span>
        <span>Drops below {setup.threshold} stay uncoloured.</span>
      </div>
      {inspection && (
        <p className={styles.note}>
          {known.length === 0
            ? 'No score from the ticked models for this inspection (scoring can lag behind imaging).'
            : `${colouredCount} of ${known.length} scored drops coloured.`}
        </p>
      )}
      {!layout.reservoir && (
        <p className={styles.note}>The layout of this plate format is not known: its drops are drawn in a plain grid.</p>
      )}
    </div>
  );
}

export default PlateMapView;
