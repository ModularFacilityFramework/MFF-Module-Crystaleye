import React, { useEffect, useState } from 'react';
import usePageState from '../hooks/usePageState';
import { Help, Tip } from './help';

const wrapperStyle = { border: '1px solid var(--line)', borderRadius: '4px', overflow: 'auto' };
const tableStyle = { width: '100%', borderCollapse: 'collapse' };
const theadStyle = { backgroundColor: 'var(--surface-alt)' };
const thStyle = { padding: '12px', textAlign: 'left', borderBottom: '1px solid var(--line)', fontSize: '13px' };
const tdStyle = { padding: '12px', textAlign: 'left', borderBottom: '1px solid var(--line)', fontSize: '13px' };
const loadingStyle = { textAlign: 'center', padding: '20px' };
const errorStyle = { textAlign: 'center', padding: '20px', color: 'var(--danger)', border: '1px solid var(--danger)', borderRadius: '4px', margin: '10px 0' };
const hintStyle = { fontSize: '12px', color: 'var(--ink)', backgroundColor: 'color-mix(in srgb, var(--status-warn) 18%, var(--surface))', border: '1px solid var(--status-warn)', borderRadius: '4px', padding: '8px 12px', display: 'inline-block', marginBottom: '12px' };
const saveButtonStyle = { padding: '5px 10px', color: 'var(--on-chrome)', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', backgroundColor: 'var(--brand)', marginTop: '12px' };
const discardButtonStyle = { padding: '5px 10px', border: '1px solid var(--line)', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', backgroundColor: 'transparent', color: 'var(--ink)', marginTop: '12px', marginLeft: '8px' };
const savedChipStyle = { display: 'inline-block', padding: '2px 6px', margin: '0 0 0 10px', borderRadius: '3px', fontSize: '11px', color: 'var(--on-chrome)', backgroundColor: 'var(--status-ok)' };

// Only for a core older than v0.1.223 (no shared table sorting): rows stay in
// the order given and the headers are plain.
const useUnsortedRows = rows => ({ rows });
const PlainHeader = ({ table, column, label, ...props }) => <th {...props} />;

function PageAccessTab({ coreApi }) {
  const { api } = coreApi;
  // The server's answer to "may I save?"; null until it is known.
  const [canSave, setCanSave] = useState(null);
  const [pages, setPages] = useState([]);
  const [roles, setRoles] = useState([]);
  const [savedAccess, setSavedAccess] = useState({});
  // Unsaved checkbox edits are a form draft: kept per user across leaving the
  // page and reloads until saved or discarded (null = no draft).
  const [draft, setDraft, resetDraft] = usePageState(coreApi, 'crystaleye.pageAccess.draft', null, v => v === null || (typeof v === 'object' && !Array.isArray(v)));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.get('/crystaleye/page-access')
      .then(res => { setPages(res.data.pages); setRoles(res.data.roles); setSavedAccess(res.data.access); })
      .catch(err => setError(err.message))
      .finally(() => setLoading(false));
  }, [api]);

  useEffect(() => {
    api.get('/crystaleye/page-access/can-save').then(() => setCanSave(true)).catch(() => setCanSave(false));
  }, [api]);

  // Draft wins over the server copy; entries for pages or roles that no
  // longer exist are dropped so a stale draft never errors.
  // Only for someone who may save: nobody else sees an old unsaved edit.
  const hasDraft = canSave && draft !== null && typeof draft === 'object';
  const access = {};
  for (const page of pages) {
    const source = hasDraft && Array.isArray(draft[page.key]) ? draft[page.key] : (savedAccess[page.key] || []);
    access[page.key] = source.filter(role => roles.includes(role));
  }

  // Every column sorts with core's shared table sorting ("Sortable tables" in
  // docs/MFF-Core_module-core-api.md), saved per user. A role column sorts on
  // whether the page is granted to that role, as shown (draft included).
  const columns = { page: page => page.label };
  for (const role of roles) {
    columns[`role:${role}`] = { value: page => (access[page.key].includes(role) ? 1 : 0), type: 'number' };
  }
  const useRows = coreApi.useSortedRows || useUnsortedRows;
  const table = useRows(pages, columns, { rememberAs: 'crystaleye.pageAccess.table' });
  const SortHeader = (coreApi.useSortedRows && coreApi.ui && coreApi.ui.SortHeader) || PlainHeader;

  function toggleRole(pageKey, role) {
    if (!canSave) return;
    setSaved(false);
    const current = access[pageKey] || [];
    const next = current.includes(role) ? current.filter(r => r !== role) : [...current, role];
    setDraft({ ...access, [pageKey]: next });
  }

  function handleSave() {
    setSaving(true);
    setError('');
    api.put('/crystaleye/page-access', { access })
      .then(() => { setSavedAccess(access); resetDraft(); setSaved(true); })
      .catch(err => setError(err.message))
      .finally(() => setSaving(false));
  }

  if (loading || canSave === null) return <div style={loadingStyle}>Loading...</div>;
  if (error) return <div style={errorStyle}>{error}</div>;

  return (
    <div>
      {!canSave && <p style={hintStyle}>Read-only - you cannot change page access.</p>}
      <div>
        <Tip coreApi={coreApi} tab="page-access" tipKey="roles">Who can open each page</Tip>{' '}
        <Help coreApi={coreApi} page="page-access" anchor="what-to-do" label="Page access" />
      </div>
      <div style={wrapperStyle}>
        <table style={tableStyle}>
          <thead style={theadStyle}>
            <tr>
              <SortHeader table={table} column="page" label="Page" style={thStyle}>Page</SortHeader>
              {roles.map(role => <SortHeader key={role} table={table} column={`role:${role}`} label={role} style={thStyle}>{role}</SortHeader>)}
            </tr>
          </thead>
          <tbody>
            {table.rows.map(page => (
              <tr key={page.key}>
                <td style={tdStyle}>{page.label}</td>
                {roles.map(role => (
                  <td key={role} style={tdStyle}>
                    <input type="checkbox" checked={(access[page.key] || []).includes(role)} disabled={!canSave} onChange={() => toggleRole(page.key, role)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canSave && (
        <div>
          <button style={saveButtonStyle} onClick={handleSave} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
          {hasDraft && <button style={discardButtonStyle} onClick={resetDraft} disabled={saving}>Discard changes</button>}
          {hasDraft && <span style={hintStyle}>Unsaved changes</span>}
          {saved && <span style={savedChipStyle}>Saved</span>}
        </div>
      )}
    </div>
  );
}
export default PageAccessTab;
