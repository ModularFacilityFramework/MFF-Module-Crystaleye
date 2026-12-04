// The left panel of the approved design, top to bottom: the plate, the view,
// the inspections, the scoring models and the plate's facts. The design's
// Project choice is core's project tabs at the top of the module, and its User
// choice is core's own "view as".
import React from 'react';
import styles from '../../styles/PlateViewer.module.css';
import { Tip } from '../help';
import { byImaged, inspectionKey, isAvailable, typeLabel } from './heat';
import { yesNo } from './shared';

export const VIEWS = [
  ['map', 'Plate map'], ['drop', 'Drop'], ['history', 'Imaging history'],
  ['info', 'Drop information'], ['list', 'Plate list'], ['location', 'Location']
];
export const PLATE_ORDERS = [['latest', 'Latest first'], ['last4', 'By barcode']];

const plateLabel = p => (p.facts && p.facts.name ? `${p.barcode} — ${p.facts.name}` : p.barcode);

export function PlateChoice({ coreApi, plates, chosen, order, onOrder, onChoose }) {
  return (
    <section>
      <label className={styles.label} htmlFor="crystaleye-plate">
        <Tip coreApi={coreApi} tab="crystaleye" tipKey="plate" anchor="choosing-a-plate">Plate</Tip>
      </label>
      <select
        id="crystaleye-plate" className={styles.select} value={chosen ? chosen.barcode : ''}
        disabled={plates.length === 0} onChange={e => onChoose(e.target.value)}
      >
        {plates.length === 0 && <option value="">No plates</option>}
        {plates.map(p => <option key={p.barcode} value={p.barcode}>{plateLabel(p)}</option>)}
      </select>
      <div className={styles.orders}>
        {PLATE_ORDERS.map(([key, label]) => (
          <button
            key={key} type="button" aria-pressed={order === key}
            className={order === key ? styles.orderChosen : styles.order}
            title={key === 'last4' ? 'By the last 4 characters of the barcode' : 'The most recently created plate first'}
            onClick={() => onOrder(key)}
          >
            {label}
          </button>
        ))}
        <Tip coreApi={coreApi} tab="crystaleye" tipKey="plate-order" anchor="choosing-a-plate" />
      </div>
    </section>
  );
}

// Whose plates: only facility staff (the server says so with canSeeAll) can pick
// "All"; everyone else never sees this choice.
export const SCOPES = [['mine', 'Mine'], ['all', 'All']];
export function ScopeChoice({ coreApi, scope, onScope }) {
  return (
    <fieldset className={styles.group}>
      <legend><Tip coreApi={coreApi} tab="crystaleye" tipKey="scope" anchor="mine-or-all">Plates</Tip></legend>
      {SCOPES.map(([key, label]) => (
        <label key={key} className={styles.tick}>
          <input type="checkbox" checked={scope === key} onChange={() => onScope(key)} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

// Tick boxes, never a drop-down; exactly one is ticked.
export function ViewChoice({ coreApi, view, onView }) {
  return (
    <fieldset className={styles.group}>
      <legend><Tip coreApi={coreApi} tab="crystaleye" tipKey="view">View</Tip></legend>
      {VIEWS.map(([key, label]) => (
        <label key={key} className={styles.tick}>
          <input type="checkbox" checked={view === key} onChange={() => onView(key)} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

// Every inspection of the plate, the newest at the top.
export function Inspections({ coreApi, inspections, chosen, formats, onChoose }) {
  return (
    <section>
      <div className={styles.label}>
        <Tip coreApi={coreApi} tab="crystaleye" tipKey="inspections" anchor="inspections">Inspections</Tip>
      </div>
      {inspections.length === 0 && <p className={styles.empty}>This plate has not been imaged.</p>}
      <ol className={styles.timeline}>
        {byImaged(inspections).reverse().map(i => {
          const active = !!chosen && inspectionKey(i) === inspectionKey(chosen);
          return (
            <li key={inspectionKey(i)}>
              <button
                type="button" aria-pressed={active} title={i.profile}
                className={active ? styles.inspectionChosen : styles.inspection}
                onClick={() => onChoose(i)}
              >
                <span>{formats.dateTime(i.imaged) || 'Date unknown'}</span>
                <span className={styles.inspectionInfo}>
                  {typeof i.days === 'number' ? `day ${i.days} · ` : ''}
                  <span className={styles.type}>{typeLabel(i)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// One tick box per scoring model. A model with nothing on this plate is greyed
// out. index null: the plate's results are not loaded.
export function ModelChoice({ coreApi, models, index, unticked, onTick }) {
  return (
    <fieldset className={styles.group}>
      <legend><Tip coreApi={coreApi} tab="crystaleye" tipKey="models" anchor="inspections">Scoring models</Tip></legend>
      {models.length === 0 && <p className={styles.empty}>Not available.</p>}
      {models.map(model => {
        const available = !!index && isAvailable(model, index);
        return (
          <label
            key={model.id} className={available ? styles.tick : styles.tickOff}
            title={available || !index ? undefined : 'Nothing scored by this model on this plate'}
          >
            <input
              type="checkbox" checked={available && !unticked.includes(model.id)} disabled={!available}
              onChange={e => onTick(model.id, e.target.checked)}
            />
            {model.label}
          </label>
        );
      })}
    </fieldset>
  );
}

export function PlateFacts({ plate, formats }) {
  const facts = plate && plate.facts;
  if (!facts) return null;
  const format = facts.format || {};
  const rows = [
    ['Barcode', facts.barcode],
    ['Name', facts.name],
    ['Format', format.name],
    ['Owner', facts.owner],
    ['Protein(s)', facts.proteins],
    ['Created', formats.date(facts.created)],
    ['Times imaged', facts.timesImaged],
    ['In hotel', yesNo(facts.inHotel)]
  ];
  return (
    <section>
      <div className={styles.label}>Plate facts</div>
      <dl className={styles.facts}>
        {rows.map(([name, value]) => (
          <React.Fragment key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </React.Fragment>
        ))}
      </dl>
    </section>
  );
}
