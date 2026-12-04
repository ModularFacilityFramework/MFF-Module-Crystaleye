// The views that are tables or text: "Drop information", "Plate list" and
// "Location".
import React from 'react';
import styles from '../../styles/PlateViewer.module.css';
import usePageState from '../../hooks/usePageState';
import { SortedTable, matches, useRead, yesNo } from './shared';
import { Tip } from '../help';

const isText = value => typeof value === 'string';
const isBoolean = value => typeof value === 'boolean';

const column = (key, label, value, type = 'text', show = undefined) => ({ key, label, value, type, show });
const shownValues = (columns, row) => columns.map(c => (c.show ? c.show(row) : c.value(row)));

// The old window's well and drop table, then the screen in each well.
export function DropInfoView({ coreApi, plateQuery, version, drops, drop, onDrop, formats }) {
  const [search, setSearch] = usePageState(coreApi, 'crystaleye.plates.wellSearch', '', isText);
  const [oneWell, setOneWell] = usePageState(coreApi, 'crystaleye.plates.oneWellConditions', true, isBoolean);
  const conditions = useRead(coreApi.api, `/crystaleye/view/conditions?${plateQuery}`, version);

  const wellColumns = [
    column('well', 'Well', r => r.well),
    column('drop', 'Drop', r => r.drop, 'number', r => (r.wellDropId > 0 ? r.drop : '')),
    column('wellVolume', 'Well volume', r => r.wellVolume, 'number'),
    column('currentVolume', 'Current volume', r => r.currentVolume, 'number'),
    column('proteinVolume', 'Protein volume', r => r.proteinVolume, 'number'),
    column('seedVolume', 'Seed volume', r => r.seedVolume, 'number'),
    column('dropWellVolume', 'Well volume in drop', r => r.dropWellVolume, 'number'),
    column('protein', 'Protein', r => r.protein),
    column('storageTemperature', 'Storage temperature', r => r.storageTemperature, 'number'),
    column('prepared', 'Protein prepared', r => r.prepared, 'date', r => formats.date(r.prepared)),
    column('notes', 'Protein notes', r => r.notes)
  ];
  const wellRows = drops.filter(row => matches(shownValues(wellColumns, row), search));

  const wellNames = new Map(drops.map(d => [d.wellNumber, d.well]));
  const all = conditions.data ? conditions.data.conditions : [];
  const conditionRows = all
    .map((c, i) => ({ ...c, id: i, well: wellNames.get(c.wellNumber) || `Well ${c.wellNumber}` }))
    .filter(c => !oneWell || !drop || c.well === drop.well);
  const conditionColumns = [
    column('well', 'Well', c => c.well),
    column('layer', 'Layer', c => c.layer),
    column('name', 'Name', c => c.name),
    column('shortName', 'Short name', c => c.shortName),
    column('type', 'Type', c => c.type),
    column('concentration', 'Concentration', c => c.concentration, 'number'),
    column('units', 'Units', c => c.units),
    column('ph', 'pH', c => c.ph, 'number')
  ];

  return (
    <div>
      <h4 className={styles.subTitle}>Wells and drops</h4>
      <input
        className={styles.search} type="search" placeholder="Search every column" aria-label="Search wells and drops"
        value={search} onChange={e => setSearch(e.target.value)}
      />
      <div className={styles.tableScroll}>
        <SortedTable
          coreApi={coreApi} rememberAs="crystaleye.plates.wells" defaultSort={{ column: 'well', direction: 'asc' }}
          columns={wellColumns} rows={wellRows} rowKey={r => `${r.well}:${r.drop}:${r.wellDropId}`}
          rowClass={r => (drop && r.wellDropId === drop.wellDropId ? styles.chosenRow : '')}
          onRowClick={r => { if (r.wellDropId > 0) onDrop(r.wellDropId); }}
          empty="No wells to show."
        />
      </div>
      <h4 className={styles.subTitle}>Screen conditions</h4>
      <label className={styles.tick}>
        <input type="checkbox" checked={oneWell} onChange={e => setOneWell(e.target.checked)} />
        Only the chosen well{drop ? ` (${drop.well})` : ''}
      </label>
      {conditions.loading && <p className={styles.loading}>Loading...</p>}
      {conditions.error && <p className={styles.error}>{conditions.error}</p>}
      {conditions.data && (
        <div className={styles.tableScroll}>
          <SortedTable
            coreApi={coreApi} rememberAs="crystaleye.plates.conditions" defaultSort={{ column: 'well', direction: 'asc' }}
            columns={conditionColumns} rows={conditionRows} rowKey={c => c.id}
            empty="No screen conditions are recorded."
          />
        </div>
      )}
    </div>
  );
}

// The old window's plate table, for the plates of the chosen project, with its
// one search box over every column.
export function PlateListView({ coreApi, plates, chosen, onOpen, formats }) {
  const [search, setSearch] = usePageState(coreApi, 'crystaleye.plates.listSearch', '', isText);
  const fact = name => p => (p.facts ? p.facts[name] : null);
  const dateColumn = (key, label) => column(key, label, fact(key), 'date', p => (p.facts ? formats.date(p.facts[key]) : ''));
  const flagColumn = (key, label) => column(key, label, p => (p.facts ? yesNo(p.facts[key]) : ''));
  const columns = [
    column('barcode', 'Barcode', p => p.barcode, 'text', p => p.barcode),
    column('name', 'Plate name', fact('name')),
    column('owner', 'Owner', fact('owner')),
    column('proteins', 'Protein(s)', fact('proteins')),
    column('format', 'Format', p => (p.facts && p.facts.format ? p.facts.format.name : null)),
    dateColumn('created', 'Created'),
    column('imagingSchedule', 'Imaging schedule', fact('imagingSchedule')),
    dateColumn('firstImaged', 'First imaged'),
    dateColumn('lastImaged', 'Last imaged'),
    column('timesImaged', 'Times imaged', fact('timesImaged'), 'number'),
    column('wells', 'Wells', fact('wells'), 'number'),
    column('drops', 'Drops', fact('drops'), 'number'),
    flagColumn('seeding', 'Seeding'),
    flagColumn('inHotel', 'In hotel'),
    column('bestScore', 'Best score', fact('bestScore'), 'number',
      p => (p.facts && typeof p.facts.bestScore === 'number' ? p.facts.bestScore.toFixed(1) : ''))
  ];
  const rows = plates.filter(p => matches(shownValues(columns, p), search));
  // The barcode is the way in from the keyboard.
  columns[0].show = p => <button type="button" className={styles.link}>{p.barcode}</button>;
  columns[columns.length - 1].head = (
    <Tip coreApi={coreApi} tab="crystaleye" tipKey="best-score" anchor="plate-list">Best score</Tip>
  );
  return (
    <div>
      <input
        className={styles.search} type="search" placeholder="Search every column" aria-label="Search the plate list"
        value={search} onChange={e => setSearch(e.target.value)}
      />
      <div className={styles.tableScroll}>
        <SortedTable
          coreApi={coreApi} rememberAs="crystaleye.plates.list" defaultSort={{ column: 'barcode', direction: 'desc' }}
          columns={columns} rows={rows} rowKey={p => p.barcode}
          rowClass={p => (chosen && p.barcode === chosen.barcode ? styles.chosenRow : '')}
          onRowClick={p => onOpen(p.barcode)}
          empty="No plates to show."
        />
      </div>
      <p className={styles.note}>
        {rows.length} of {plates.length} plates in this project. Best score uses the built-in scoring setup.
      </p>
    </div>
  );
}

export function LocationView({ coreApi, plateQuery, version }) {
  const answer = useRead(coreApi.api, `/crystaleye/view/location?${plateQuery}`, version);
  if (answer.loading) return <p className={styles.loading}>Loading...</p>;
  if (answer.error) return <p className={styles.error}>{answer.error}</p>;
  if (!answer.data) return null;
  const l = answer.data.location;
  if (!l.hasLocation) return <p className={styles.empty}>No current physical location recorded for this plate in RockImager.</p>;
  const rows = [
    ['Robot', `${l.robotName} (ID ${l.robotId})`],
    ['Hotel', `${l.hotelType} #${l.hotelNumber}`],
    ['Slot', `${l.slot} (${l.addressType})`],
    ['Plate detected', yesNo(l.plateDetected)],
    ['In slot', yesNo(l.inSlot)],
    ['Barcode scanned', yesNo(l.barcodeScanned)],
    ['In automation port (hand)', yesNo(l.inPortHand)],
    ['In automation port (storage)', yesNo(l.inPortStorage)]
  ];
  return (
    <dl className={styles.scores}>
      {rows.map(([name, value]) => (
        <React.Fragment key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}
