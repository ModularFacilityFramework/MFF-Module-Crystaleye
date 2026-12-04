// Small things the plate views share.
import React, { useEffect, useState } from 'react';
import styles from '../../styles/PlateViewer.module.css';

export const errorText = err => (err.response && err.response.data && err.response.data.error) || err.message;

// Core's formatters (dd/MM/yyyy). An older core has none: dates are then left
// blank rather than shown some other way, and the plate page says why.
const noDate = () => '';
export const dateFormats = coreApi => ({
  date: coreApi.dates ? coreApi.dates.formatDate : noDate,
  dateTime: coreApi.dates ? coreApi.dates.formatDateTime : noDate
});

// GET url -> { loading, data, error }. url null: nothing to read. The answer is
// kept with the address it came from, so one plate's data is never shown under
// another while the next request is running. `version` reads it again.
export function useRead(api, url, version = 0) {
  const [result, setResult] = useState(null);
  const key = url === null ? null : `${version} ${url}`;
  useEffect(() => {
    if (url === null) return undefined;
    let current = true;
    api.get(url)
      .then(res => { if (current) setResult({ key, data: res.data }); })
      .catch(err => { if (current) setResult({ key, error: errorText(err) }); });
    return () => { current = false; };
  }, [api, url, key]);
  if (key === null) return { loading: false, data: null, error: null };
  if (!result || result.key !== key) return { loading: true, data: null, error: null };
  return { loading: false, data: result.data || null, error: result.error || null };
}

// A few remembered choices, one per plate or project: [[key, value]], the most
// recently changed last. A null value forgets the key.
const KEPT = 40;
export const isPairs = value => Array.isArray(value) && value.every(p => Array.isArray(p) && p.length === 2);
export const recall = (pairs, key) => {
  const found = pairs.find(p => p[0] === key);
  return found ? found[1] : null;
};
export const remember = (pairs, key, value) => {
  const others = pairs.filter(p => p[0] !== key);
  return (value === null ? others : [...others, [key, value]]).slice(-KEPT);
};

// An older core has no sortable tables: rows then stay as they come.
const unsortedRows = rows => ({ rows });

// A table with core's two sort buttons on every column. columns:
// [{ key, label, head (what the heading draws, else the label),
//    value(row) (what is sorted), type, show(row) }]
export function SortedTable({
  coreApi, rememberAs, defaultSort, columns, rows, rowKey, rowClass, onRowClick, empty
}) {
  const useRows = coreApi.useSortedRows || unsortedRows;
  const SortHeader = coreApi.ui && coreApi.ui.SortHeader;
  const definitions = {};
  for (const c of columns) definitions[c.key] = { value: c.value, type: c.type };
  const table = useRows(rows, definitions, { rememberAs, defaultSort });
  return (
    <>
      <table className={styles.table}>
        <thead>
          <tr>
            {columns.map(c => (SortHeader && table.toggle
              ? <SortHeader key={c.key} table={table} column={c.key} label={c.label}>{c.head || c.label}</SortHeader>
              : <th key={c.key}>{c.head || c.label}</th>))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map(row => (
            <tr
              key={rowKey(row)}
              className={`${rowClass ? rowClass(row) : ''}${onRowClick ? ` ${styles.clickable}` : ''}`.trim() || undefined}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {columns.map(c => <td key={c.key}>{c.show ? c.show(row) : c.value(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className={styles.empty}>{empty}</p>}
    </>
  );
}

// Case-insensitive text anywhere in any of the shown values.
export function matches(values, search) {
  const text = search.trim().toLowerCase();
  return !text || values.some(value => String(value === null || value === undefined ? '' : value).toLowerCase().includes(text));
}

export const yesNo = value => (value ? 'Yes' : 'No');
