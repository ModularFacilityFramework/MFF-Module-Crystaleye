// The "Setup" tab: its "Plate links" page, which ties RockMaker plates to MFF
// projects. The layout is the one approved for the CrystalEye desktop window's
// setup: the folder tree on the left, the plates of the chosen folder on the
// right, and below them the projects and the three buttons. For facility staff;
// the server checks the role and the project rights of every change. The tab
// does not follow the project chosen at the top of the module.
//
// Everything chosen here is kept per user (keys crystaleye.setup.*). A saved
// folder or project that is gone is simply not shown as chosen. "Link selected
// plates" and "Unlink" act only on ticked plates that are in the table, never on
// ones a search, another folder or the row limit leaves out.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import usePageState from '../hooks/usePageState';
import { Tip } from './help';
import styles from '../styles/PlateLinksTab.module.css';
import useCanWrite from './access';
import {
  BARCODE, buildTree, describeSkipped, foldersMatching, matches, plateRow
} from './plateLinksView';

const CHUNK = 500; // the most plates one request may carry
const MAX_ROWS = 1000; // the most plate rows drawn, so that typing stays quick

const PLATE_COLUMNS = {
  barcode: { value: row => row.barcode, type: 'text' },
  name: { value: row => row.name, type: 'text' },
  owner: { value: row => row.owner, type: 'text' },
  folder: { value: row => row.folder, type: 'text' },
  created: { value: row => row.created, type: 'date' },
  project: { value: row => row.project, type: 'text' },
  how: { value: row => row.how, type: 'text' }
};
const PLATE_HEADINGS = [
  ['barcode', 'Barcode'], ['name', 'Name'], ['owner', 'Owner'], ['folder', 'Folder'],
  ['created', 'Created'], ['project', 'MFF project'], ['how', 'How linked']
];
const PROJECT_COLUMNS = {
  number: { value: p => p.number, type: 'text' },
  title: { value: p => p.title, type: 'text' },
  owner: { value: p => p.ownerLabel, type: 'text' }
};
const PROJECT_HEADINGS = [['number', 'Number'], ['title', 'Title'], ['owner', 'Owner']];

const isText = value => typeof value === 'string';
const isId = value => value === null || Number.isInteger(value);
const isList = test => value => Array.isArray(value) && value.every(test);

// An older core has no sortable tables: rows then stay as they come.
const unsortedRows = rows => ({ rows });
// An older core has no date formatter: dates are then left blank rather than
// shown some other way, and the screen says why.
const noDate = () => '';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function chunks(list) {
  const parts = [];
  for (let i = 0; i < list.length; i += CHUNK) parts.push(list.slice(i, i + CHUNK));
  return parts;
}

const errorText = err => (err.response && err.response.data && err.response.data.error) || err.message;

function Folder({ id, depth, tree, shown, openFolders, chosen, onToggle, onChoose }) {
  const node = tree.byId.get(id);
  if (shown && !shown.has(id)) return null;
  const children = shown ? node.children.filter(child => shown.has(child)) : node.children;
  const open = shown ? true : openFolders.includes(id);
  return (
    <li>
      <div className={chosen === id ? styles.folderChosen : styles.folder} style={{ paddingLeft: depth * 14 }}>
        {children.length > 0 ? (
          <button
            type="button"
            className={styles.toggle}
            onClick={() => onToggle(id)}
            disabled={!!shown}
            aria-expanded={open}
            aria-label={`${open ? 'Close' : 'Open'} ${node.name}`}
          >
            {open ? '▾' : '▸'}
          </button>
        ) : <span className={styles.toggle} />}
        <button type="button" className={styles.folderName} aria-pressed={chosen === id} onClick={() => onChoose(id)}>
          <span>{node.name}</span>
          <span className={styles.folderInfo}>
            {plural(node.total, 'plate')}{node.linkText ? ` · ${node.linkText}` : ''}
          </span>
        </button>
      </div>
      {open && children.length > 0 && (
        <ul className={styles.tree}>
          {children.map(child => (
            <Folder
              key={child} id={child} depth={depth + 1} tree={tree} shown={shown}
              openFolders={openFolders} chosen={chosen} onToggle={onToggle} onChoose={onChoose}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function PlateLinksTab({ coreApi }) {
  const { api } = coreApi;
  const may = useCanWrite(coreApi, 'setup');
  const useRows = coreApi.useSortedRows || unsortedRows;
  const formatDate = coreApi.dates ? coreApi.dates.formatDate : noDate; // dd/MM/yyyy
  const SortHeader = coreApi.ui && coreApi.ui.SortHeader;

  const [savedFolder, setSavedFolder] = usePageState(coreApi, 'crystaleye.setup.folder', null, isId);
  const [openFolders, setOpenFolders] = usePageState(coreApi, 'crystaleye.setup.openFolders', [], isList(Number.isInteger));
  const [folderSearch, setFolderSearch] = usePageState(coreApi, 'crystaleye.setup.folderSearch', '', isText);
  const [plateSearch, setPlateSearch] = usePageState(coreApi, 'crystaleye.setup.plateSearch', '', isText);
  const [selected, setSelected] = usePageState(coreApi, 'crystaleye.setup.selectedPlates', [], isList(isText));
  const [savedProject, setSavedProject] = usePageState(coreApi, 'crystaleye.setup.project', null, isId);
  const [projectSearch, setProjectSearch] = usePageState(coreApi, 'crystaleye.setup.projectSearch', '', isText);

  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState(null); // { lines, failed }
  const alive = useRef(true);

  const load = useCallback(() => api.get('/crystaleye/setup/plate-links')
    .then(res => {
      if (!alive.current) return;
      setData(res.data);
      setLoadError(null);
    })
    .catch(err => { if (alive.current) setLoadError(errorText(err)); }), [api]);

  useEffect(() => {
    alive.current = true;
    load();
    return () => { alive.current = false; };
  }, [load]);

  const projectsById = useMemo(() => new Map((data ? data.projects : []).map(p => [p.id, p])), [data]);
  const tree = useMemo(
    () => buildTree(data ? data.folders : [], data ? data.plates : [], projectsById),
    [data, projectsById]
  );
  const allRows = useMemo(
    () => (data ? data.plates.map(plate => plateRow(plate, projectsById, formatDate)) : []),
    [data, projectsById, formatDate]
  );

  const folder = tree.byId.has(savedFolder) ? tree.byId.get(savedFolder) : null;
  const filteredRows = useMemo(() => allRows.filter(row =>
    (!folder || folder.subtree.has(row.plate.folderId))
    && matches([row.barcode, row.name, row.owner, row.folder, row.createdText, row.project, row.how], plateSearch)
  ), [allRows, folder, plateSearch]);
  const takingProjects = useMemo(() => (data ? data.projects.filter(p => p.takesPlates) : []), [data]);
  const filteredProjects = useMemo(
    () => takingProjects.filter(p => matches([p.number, p.title, p.ownerLabel], projectSearch)),
    [takingProjects, projectSearch]
  );

  const plateTable = useRows(filteredRows, PLATE_COLUMNS,
    { rememberAs: 'crystaleye.setup.plates', defaultSort: { column: 'barcode', direction: 'desc' } });
  const projectTable = useRows(filteredProjects, PROJECT_COLUMNS,
    { rememberAs: 'crystaleye.setup.projects', defaultSort: { column: 'number', direction: 'asc' } });

  if (loadError && !data) return <div className={styles.error}>{loadError}</div>;
  if (!data) return <div className={styles.loading}>Loading...</div>;

  const project = takingProjects.find(p => p.id === savedProject) || null;
  const shownFolders = foldersMatching(tree, folderSearch);
  const selectedSet = new Set(selected);
  const shownRows = plateTable.rows.slice(0, MAX_ROWS); // cut after sorting
  const ticked = shownRows.filter(row => selectedSet.has(row.barcode)).map(row => row.plate);
  const tickedLinked = ticked.filter(plate => plate.link);
  const allTicked = shownRows.length > 0 && ticked.length === shownRows.length;

  const toggleFolder = id => setOpenFolders(open => (open.includes(id) ? open.filter(x => x !== id) : [...open, id]));
  const tick = (barcode, on) => setSelected(list => (on ? [...list.filter(x => x !== barcode), barcode] : list.filter(x => x !== barcode)));
  const tickAll = on => {
    const here = new Set(shownRows.map(row => row.barcode));
    setSelected(list => {
      const others = list.filter(x => !here.has(x));
      return on ? [...others, ...here] : others;
    });
  };

  // Runs one change made of one or more requests, then reloads the list. What
  // was done before a request failed is still reported.
  async function change(verb, requests) {
    setBusy(true);
    setOutcome(null);
    let done = 0;
    let notUpdated = 0;
    let pending = 0;
    const skipped = [];
    let failure = null;
    try {
      for (const request of requests) {
        const answer = (await request()).data;
        done += (answer.linked || answer.unlinked || []).length;
        skipped.push(...(answer.skipped || []));
        notUpdated += answer.itemsNotUpdated || 0;
        pending += answer.itemsPending || 0;
      }
    } catch (err) {
      failure = errorText(err);
    }
    await load();
    if (!alive.current) return;
    const lines = [`${verb} ${plural(done, 'plate')}.`, ...describeSkipped(skipped)];
    if (notUpdated) lines.push(`The project pages in Science could not be updated for ${plural(notUpdated, 'entry')}; the links themselves are saved.`);
    if (pending) lines.push('The project pages in Science are still being updated.');
    if (failure) lines.unshift(`Stopped: ${failure}`);
    else setSelected([]);
    setOutcome({ lines, failed: !!failure });
    setBusy(false);
  }

  const linkFolder = () => {
    if (!window.confirm(`Link the ${plural(folder.total, 'plate')} in "${folder.path}" to ${project.number}?\n`
      + 'Plates linked one by one or by an MX request keep their project.')) return;
    change('Linked', [() => api.post('/crystaleye/plate-links/folder', { projectId: project.id, folderId: folder.id })]);
  };

  const linkPlates = () => {
    const moving = tickedLinked.filter(plate => plate.link.projectId !== project.id);
    const fromMx = moving.filter(plate => plate.link.source === 'mx_request').length;
    if (moving.length > 0 && !window.confirm(`Link ${plural(ticked.length, 'plate')} to ${project.number}?\n`
      + `${moving.length} of them move from another project${fromMx ? ` (${fromMx} linked by an MX request)` : ''}.`)) return;
    const usable = ticked.filter(plate => BARCODE.test(plate.barcode));
    const unusable = ticked.filter(plate => !BARCODE.test(plate.barcode));
    const requests = chunks(usable).map(part => () => api.post('/crystaleye/plate-links', {
      projectId: project.id,
      source: 'plate',
      plates: part.map(plate => (plate.rockmakerPlateId
        ? { barcode: plate.barcode, rockmakerPlateId: plate.rockmakerPlateId }
        : { barcode: plate.barcode }))
    }));
    if (unusable.length > 0) {
      requests.push(async () => ({ data: { skipped: unusable.map(p => ({ barcode: p.barcode, reason: 'invalid_barcode' })) } }));
    }
    change('Linked', requests);
  };

  const unlink = () => {
    if (!window.confirm(`Remove the project from ${plural(tickedLinked.length, 'plate')}?`)) return;
    change('Unlinked', chunks(tickedLinked.map(plate => plate.barcode))
      .map(part => () => api.post('/crystaleye/plate-links/unlink', { barcodes: part })));
  };

  const tip = (tipKey, children) => (
    <Tip coreApi={coreApi} tab="setup" tipKey={tipKey} anchor="plate-links">{children}</Tip>
  );
  const head = (column, label) => (column === 'how' ? tip('how-linked', label) : label);
  const heading = (table, [column, label]) => (SortHeader && table.toggle
    ? <SortHeader key={column} table={table} column={column} label={label}>{head(column, label)}</SortHeader>
    : <th key={column}>{head(column, label)}</th>);

  return (
    <div>
      {data.listError ? (
        <p className={styles.warning}>
          {data.listError.error}. Only plates that already have a project are shown, and there are no folders to link.
        </p>
      ) : (
        <p className={styles.note}>
          Plate list read live from RockMaker{coreApi.dates && data.listedAt ? ` on ${formatDate(data.listedAt)}` : ''}.
          {data.seesAllPlates ? '' : ' It lists your own plates only; other plates that have a project are shown too.'}
        </p>
      )}
      {!coreApi.dates && <p className={styles.note}>Dates need core v0.1.247 or later.</p>}
      {loadError && <p className={styles.error}>The list could not be reloaded: {loadError}</p>}

      <div className={styles.columns}>
        <div className={styles.folderPane}>
          <input
            className={styles.search} type="search" placeholder="Search folders" aria-label="Search folders"
            value={folderSearch} onChange={e => setFolderSearch(e.target.value)}
          />
          {tip('folder')}
          <div className={styles.scroll}>
            <button
              type="button" className={folder ? styles.allPlates : styles.allPlatesChosen}
              aria-pressed={!folder} onClick={() => setSavedFolder(null)}
            >
              All plates
            </button>
            <ul className={styles.tree}>
              {tree.roots.map(id => (
                <Folder
                  key={id} id={id} depth={0} tree={tree} shown={shownFolders} openFolders={openFolders}
                  chosen={folder ? folder.id : null} onToggle={toggleFolder} onChoose={setSavedFolder}
                />
              ))}
            </ul>
          </div>
        </div>

        <div className={styles.platePane}>
          <input
            className={styles.search} type="search" placeholder="Search every column" aria-label="Search plates"
            value={plateSearch} onChange={e => setPlateSearch(e.target.value)}
          />
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox" aria-label="Tick all plates shown" checked={allTicked}
                      disabled={!may || shownRows.length === 0} onChange={e => tickAll(e.target.checked)}
                    />
                  </th>
                  {PLATE_HEADINGS.map(h => heading(plateTable, h))}
                </tr>
              </thead>
              <tbody>
                {shownRows.map(row => (
                  <tr key={row.barcode}>
                    <td>
                      <input
                        type="checkbox" aria-label={`Tick plate ${row.barcode}`} checked={selectedSet.has(row.barcode)} disabled={!may}
                        onChange={e => tick(row.barcode, e.target.checked)}
                      />
                    </td>
                    <td>{row.barcode}</td>
                    <td>{row.name}</td>
                    <td>{row.owner}</td>
                    <td>{row.folder}</td>
                    <td>{row.createdText}</td>
                    <td>{row.project}</td>
                    <td>{row.how}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredRows.length === 0 && <p className={styles.empty}>No plates to show.</p>}
          </div>
          <p className={styles.note}>
            {filteredRows.length > shownRows.length
              ? `The first ${shownRows.length} of ${filteredRows.length} plates shown (search or choose a folder for the rest)`
              : `${plural(filteredRows.length, 'plate')} shown`}, {ticked.length} ticked.
          </p>
        </div>
      </div>

      <div className={styles.projectPane}>
        <input
          className={styles.search} type="search" placeholder="Search projects" aria-label="Search projects"
          value={projectSearch} onChange={e => setProjectSearch(e.target.value)}
        />
        <div className={styles.projectScroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th aria-label="Chosen" />
                {PROJECT_HEADINGS.map(h => heading(projectTable, h))}
              </tr>
            </thead>
            <tbody>
              {projectTable.rows.map(p => (
                <tr key={p.id} className={project && project.id === p.id ? styles.chosenRow : undefined}>
                  <td>
                    <input
                      type="radio" name="crystaleye-setup-project" aria-label={`Choose ${p.number}`} disabled={!may}
                      checked={!!project && project.id === p.id} onChange={() => setSavedProject(p.id)}
                    />
                  </td>
                  <td>{p.number}</td>
                  <td>{p.title}</td>
                  <td>{p.ownerLabel}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {filteredProjects.length === 0 && <p className={styles.empty}>No project you can add plates to.</p>}
        </div>
      </div>

      {may ? (
        <>
          <p className={styles.note}>
            {project ? `Chosen project: ${project.number} ${project.title}` : 'No project chosen.'} {tip('project')}
          </p>
          <div className={styles.buttons}>
            <button type="button" onClick={linkFolder} disabled={busy || !project || !folder || folder.total === 0}>
              Link folder
            </button>
            {tip('link-folder')}
            <button type="button" onClick={linkPlates} disabled={busy || !project || ticked.length === 0}>
              Link selected plates
            </button>
            {tip('link-selected')}
            <button type="button" className={styles.danger} onClick={unlink} disabled={busy || tickedLinked.length === 0}>
              Unlink
            </button>
            {tip('unlink')}
            {busy && <span className={styles.loading}>Working...</span>}
          </div>
        </>
      ) : (
        <p className={styles.note}>You can see the plate links but not change them.</p>
      )}
      {outcome && (
        <div className={outcome.failed ? styles.outcomeFailed : styles.outcome} role="status">
          {outcome.lines.map(line => <div key={line}>{line}</div>)}
        </div>
      )}
    </div>
  );
}

export default PlateLinksTab;
