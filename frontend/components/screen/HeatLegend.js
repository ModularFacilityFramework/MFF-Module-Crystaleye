// "HeatLegend" of CrystalEye's generated main window: one bar for the scores 0
// to 9. props: palette, the colours at 0, 1, ... 9 (data from the program);
// threshold: below it the bar is left uncoloured. The title and the note under
// it are labels of the screen.
import React from 'react';
import styles from '../../styles/WindowWidgets.module.css';

function HeatLegend({ props }) {
  const { palette, threshold } = props || {};
  if (!Array.isArray(palette) || palette.length < 2) return null;
  const top = palette.length - 1;
  const hidden = Math.min(1, Math.max(0, (Number(threshold) || 0) / top));
  return (
    <div className={styles.heatLegend} role="img" aria-label={`Scores 0 to ${top}, coloured from ${Number(threshold) || 0}`}>
      <div className={styles.heatBar} style={{ background: `linear-gradient(to right, ${palette.join(', ')})` }}>
        <div className={styles.heatBelow} style={{ width: `${hidden * 100}%` }} />
      </div>
      <div className={styles.heatNumbers} aria-hidden="true">
        {palette.map((_, i) => <span key={i} style={{ left: `${(i / top) * 100}%` }}>{i}</span>)}
      </div>
    </div>
  );
}

export default HeatLegend;
