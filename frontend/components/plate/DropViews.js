// The "Drop" and "Imaging history" views of the chosen drop. Pictures cannot be
// brought to MFF yet, and scores are given and crystals marked in the desktop
// window, so these show the scores only.
import React from 'react';
import styles from '../../styles/PlateViewer.module.css';
import {
  byImaged, dropValue, formatValue, heatColour, inspectionKey, isAvailable, modelResult, typeLabel
} from './heat';
import { SortedTable } from './shared';
import { Tip } from '../help';

const NO_PICTURES = 'Pictures are not shown in MFF yet. Use the CrystalEye desktop window to see them, '
  + 'to score drops and to mark crystals.';

// Previous and next, greyed out at either end.
function Stepper({ label, value, list, current, onChoose }) {
  const at = list.indexOf(current);
  return (
    <span className={styles.stepper}>
      <button type="button" disabled={at <= 0} aria-label={`Previous ${label}`} onClick={() => onChoose(list[at - 1])}>‹</button>
      <span>{value}</span>
      <button
        type="button" disabled={at < 0 || at >= list.length - 1} aria-label={`Next ${label}`}
        onClick={() => onChoose(list[at + 1])}
      >
        ›
      </button>
    </span>
  );
}

function Swatch({ value, setup }) {
  if (value === null) return <span className={styles.noScore}>—</span>;
  const colour = value >= setup.threshold ? heatColour(value) : 'var(--surface)';
  return (
    <span className={styles.value}>
      <span className={styles.swatch} style={{ backgroundColor: colour }} />
      {formatValue(value)}
    </span>
  );
}

export function DropView({
  coreApi, barcode, barcodes, onPlate, drops, drop, onDrop, inspection, models, ticked, index, setup, mappings, formats
}) {
  const wells = [...new Set(drops.map(d => d.well))];
  const inWell = drops.filter(d => d.well === drop.well);
  const chooseWell = well => {
    // The same drop number in the other well when it has one.
    const there = drops.filter(d => d.well === well);
    onDrop((there.find(d => d.drop === drop.drop) || there[0]).wellDropId);
  };
  const value = inspection
    ? dropValue(ticked, drop.wellDropId, inspection.batchId, index, setup, mappings) : null;
  return (
    <div>
      <div className={styles.steppers}>
        <Stepper label="plate" value={`Plate ${barcode}`} list={barcodes} current={barcode} onChoose={onPlate} />
        <Stepper label="well" value={`Well ${drop.well}`} list={wells} current={drop.well} onChoose={chooseWell} />
        <Stepper
          label="drop" value={`Drop ${drop.drop}`} list={inWell.map(d => d.wellDropId)} current={drop.wellDropId}
          onChoose={onDrop}
        />
      </div>
      <div className={styles.picture}>{NO_PICTURES}</div>
      {!inspection ? <p className={styles.empty}>This plate has not been imaged.</p> : (
        <>
          <h4 className={styles.subTitle}>
            Scores, {formats.dateTime(inspection.imaged)} {typeLabel(inspection)}
          </h4>
          <dl className={styles.scores}>
            {models.filter(m => isAvailable(m, index)).map(model => {
              const result = modelResult(model, drop.wellDropId, inspection.batchId, index, setup, mappings);
              return (
                <React.Fragment key={model.id}>
                  <dt>{model.label}</dt>
                  <dd>
                    {!result && <span className={styles.noScore}>No score in this inspection</span>}
                    {result && result.level && (
                      <span className={styles.swatch} style={{ backgroundColor: result.level.colour }} />
                    )}
                    {result && result.text}
                    {result && result.by ? ` — ${result.by}, ${formats.dateTime(result.at)}` : ''}
                  </dd>
                </React.Fragment>
              );
            })}
            <dt><Tip coreApi={coreApi} tab="crystaleye" tipKey="heat-value" anchor="plate-map">Heat map value</Tip></dt>
            <dd><Swatch value={value} setup={setup} /></dd>
          </dl>
        </>
      )}
    </div>
  );
}

export function HistoryView({
  coreApi, drop, inspections, chosen, onInspection, models, ticked, index, setup, mappings, formats
}) {
  const rows = byImaged(inspections).map(inspection => {
    const results = {};
    for (const model of models) {
      results[model.id] = modelResult(model, drop.wellDropId, inspection.batchId, index, setup, mappings);
    }
    return {
      inspection,
      results,
      value: dropValue(ticked, drop.wellDropId, inspection.batchId, index, setup, mappings)
    };
  });
  const columns = [
    {
      key: 'imaged',
      label: 'Imaged',
      type: 'date',
      value: r => r.inspection.imaged,
      show: r => (
        <button type="button" className={styles.link} onClick={() => onInspection(r.inspection)}>
          {formats.dateTime(r.inspection.imaged) || 'Date unknown'}
        </button>
      )
    },
    { key: 'days', label: 'Days since set-up', type: 'number', value: r => r.inspection.days },
    { key: 'type', label: 'Imaging type', type: 'text', value: r => typeLabel(r.inspection) },
    ...models.filter(m => isAvailable(m, index)).map(model => ({
      key: `model:${model.id}`,
      label: model.label,
      type: 'number',
      value: r => (r.results[model.id] ? r.results[model.id].counts : null),
      show: r => (r.results[model.id] ? r.results[model.id].text : '—')
    })),
    {
      key: 'value',
      label: 'Heat map value',
      head: <Tip coreApi={coreApi} tab="crystaleye" tipKey="heat-value" anchor="plate-map">Heat map value</Tip>,
      type: 'number',
      value: r => r.value,
      show: r => <Swatch value={r.value} setup={setup} />
    }
  ];
  const chosenKey = chosen ? inspectionKey(chosen) : null;
  return (
    <div>
      <h4 className={styles.subTitle}>Well {drop.well}, drop {drop.drop}</h4>
      <p className={styles.note}>{NO_PICTURES}</p>
      <div className={styles.tableScroll}>
        <SortedTable
          coreApi={coreApi} rememberAs="crystaleye.plates.history" defaultSort={{ column: 'imaged', direction: 'asc' }}
          columns={columns} rows={rows} rowKey={r => inspectionKey(r.inspection)}
          rowClass={r => (inspectionKey(r.inspection) === chosenKey ? styles.chosenRow : '')}
          empty="This plate has not been imaged."
        />
      </div>
    </div>
  );
}
