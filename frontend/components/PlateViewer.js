// The "Plates" tab: the approved CrystalEye design, two areas, a left panel and
// the main screen, for the plates of the project chosen at the top of the module
// (core's ProjectTabs). The server decides which plates a person sees and reads
// each one live; see backend/routes/plateRoutes.js.
//
// Kept per user (keys crystaleye.plates.*): the view, the plate order, the plate
// of each project, the inspection and drop of each plate, the unticked models,
// and the tables' searches and sorting. A saved choice that is gone falls back
// to the usual one. An inspection is remembered only while it is not the latest,
// so that a plate opens on its newest imaging.
import React, { useEffect, useMemo, useState } from 'react';
import usePageState from '../hooks/usePageState';
import { Help, Tip } from './help';
import styles from '../styles/PlateViewer.module.css';
import {
  indexResults, inspectionKey, isAvailable, latestInspection, mappingsByClass, sortPlates
} from './plate/heat';
import {
  Inspections, ModelChoice, PLATE_ORDERS, PlateChoice, PlateFacts, SCOPES, ScopeChoice, VIEWS, ViewChoice
} from './plate/LeftPanel';
import PlateMapView from './plate/PlateMapView';
import { DropView, HistoryView } from './plate/DropViews';
import { DropInfoView, LocationView, PlateListView } from './plate/TableViews';
import { dateFormats, isPairs, recall, remember, useRead } from './plate/shared';

// The section of the help page "crystaleye" for each view.
const VIEW_HELP = {
  map: 'plate-map', drop: 'drop', history: 'history', info: 'drop-information', list: 'plate-list', location: 'location'
};

const isTexts = value => Array.isArray(value) && value.every(v => typeof v === 'string');
const NO_PLATES = [];
const NO_MODELS = [];

function PlateViewer({ coreApi, selection }) {
  const { api } = coreApi;
  const { ready, project } = selection;
  // No project until the tabs have loaded.
  const projectId = ready ? selection.projectId : null;
  const formats = dateFormats(coreApi);

  const [view, setView] = usePageState(coreApi, 'crystaleye.plates.view', 'map', VIEWS.map(v => v[0]));
  const [order, setOrder] = usePageState(coreApi, 'crystaleye.plates.order', 'latest', PLATE_ORDERS.map(o => o[0]));
  // "mine" or "all" (all only for facility staff; the server falls back to
  // "mine" for anyone else, whatever was saved).
  const [savedScope, setScope] = usePageState(coreApi, 'crystaleye.plates.scope', 'mine', SCOPES.map(s => s[0]));
  const [savedPlates, setSavedPlates] = usePageState(coreApi, 'crystaleye.plates.chosen', [], isPairs);
  const [savedInspections, setSavedInspections] = usePageState(coreApi, 'crystaleye.plates.inspections', [], isPairs);
  const [savedDrops, setSavedDrops] = usePageState(coreApi, 'crystaleye.plates.drops', [], isPairs);
  const [unticked, setUnticked] = usePageState(coreApi, 'crystaleye.plates.untickedModels', [], isTexts);
  // "Read again": how often it was pressed, and in which project it was last
  // pressed. Only that project's plate list is made the server read RockMaker's
  // again (it takes seconds); others use what the server keeps.
  const [{ version, reloaded }, setReload] = useState({ version: 0, reloaded: null });

  const listed = useRead(api, projectId === null ? null
    : `/crystaleye/plates?projectId=${projectId}&scope=${savedScope}${reloaded === projectId ? '&reload=1' : ''}`, version);
  // Once that answer is here, later reads of the list are ordinary ones.
  const settled = !listed.loading;
  useEffect(() => {
    if (reloaded !== null && settled && reloaded !== projectId) setReload(r => ({ ...r, reloaded: null }));
  }, [reloaded, settled, projectId]);
  const setupAnswer = useRead(api, '/crystaleye/view/setup', version);

  const plates = listed.data ? listed.data.plates : NO_PLATES;
  const ordered = useMemo(() => sortPlates(plates, order), [plates, order]);
  const savedBarcode = recall(savedPlates, projectId);
  const chosen = ordered.find(p => p.barcode === savedBarcode) || ordered[0] || null;
  const plateQuery = chosen && chosen.facts
    ? `projectId=${projectId}&scope=${savedScope}&barcode=${encodeURIComponent(chosen.barcode)}` : null;
  const read = useRead(api, plateQuery === null ? null : `/crystaleye/view/plate?${plateQuery}`, version);
  const detail = read.data;

  const setup = setupAnswer.data ? setupAnswer.data.setup : null;
  const models = setupAnswer.data ? setupAnswer.data.models : NO_MODELS;
  const index = useMemo(() => (detail ? indexResults(detail.scores, detail.manual) : null), [detail]);
  const mappings = useMemo(() => (setup ? mappingsByClass(setup) : null), [setup]);
  const ticked = index ? models.filter(m => isAvailable(m, index) && !unticked.includes(m.id)) : NO_MODELS;

  const inspections = detail ? detail.inspections : [];
  const latest = latestInspection(inspections);
  const savedKey = chosen ? recall(savedInspections, chosen.barcode) : null;
  const inspection = inspections.find(i => inspectionKey(i) === savedKey) || latest;
  const drops = useMemo(() => (detail ? detail.drops.filter(d => d.wellDropId > 0) : []), [detail]);
  const savedDrop = chosen ? recall(savedDrops, chosen.barcode) : null;
  const drop = drops.find(d => d.wellDropId === savedDrop) || drops[0] || null;

  // While loading, or when loading failed, ProjectTabs says so itself.
  if (!ready) return null;
  if (projectId === null) return <p className={styles.empty}>Choose a project to see its plates.</p>;

  const choosePlate = barcode => setSavedPlates(pairs => remember(pairs, projectId, barcode));
  const chooseInspection = i => setSavedInspections(pairs => remember(pairs, chosen.barcode,
    latest && inspectionKey(i) === inspectionKey(latest) ? null : inspectionKey(i)));
  const chooseDrop = wellDropId => setSavedDrops(pairs => remember(pairs, chosen.barcode, wellDropId));
  const openDrop = wellDropId => { chooseDrop(wellDropId); setView('drop'); };
  const openPlate = barcode => { choosePlate(barcode); setView('map'); };
  const tick = (id, on) => setUnticked(list => (on ? list.filter(x => x !== id) : [...list.filter(x => x !== id), id]));

  const scoring = {
    models, ticked, index, setup, mappings, formats
  };

  function plateContent() {
    if (!chosen) {
      const shown = (listed.data && listed.data.project) || project;
      const where = shown ? `${shown.number} ${shown.title}` : 'this project';
      return (
        <p className={styles.empty}>
          {listed.data && listed.data.scope === 'mine' ? `None of your plates are in ${where} yet.` : `No plates yet in ${where}.`}
        </p>
      );
    }
    if (!chosen.facts) {
      return (
        <p className={styles.warning}>
          Plate {chosen.barcode} is linked to this project.{' '}
          {listed.data.factsError
            ? 'Its details cannot be read just now.'
            : 'RockMaker does not list it among your plates, so its details cannot be shown.'}
        </p>
      );
    }
    if (view === 'location') return <LocationView coreApi={coreApi} plateQuery={plateQuery} version={version} />;
    if (read.loading) return <p className={styles.loading}>Reading the plate...</p>;
    if (read.error) return <p className={styles.error}>{read.error}</p>;
    if (!detail) return null;
    if (view === 'info') {
      return (
        <DropInfoView
          coreApi={coreApi} plateQuery={plateQuery} version={version} drops={detail.drops}
          drop={drop} onDrop={chooseDrop} formats={formats}
        />
      );
    }
    // The other views show scores, which need the setup.
    if (setupAnswer.loading) return <p className={styles.loading}>Loading the scoring setup...</p>;
    if (!setup) return <p className={styles.error}>{setupAnswer.error}</p>;
    if (view === 'map') {
      return (
        <PlateMapView
          detail={detail} format={chosen.facts.format} inspection={inspection} models={ticked}
          index={index} setup={setup} mappings={mappings} selected={drop ? drop.wellDropId : null} onOpen={openDrop}
        />
      );
    }
    if (!drop) return <p className={styles.empty}>This plate has no drops.</p>;
    if (view === 'drop') {
      return (
        <DropView
          coreApi={coreApi} barcode={chosen.barcode} barcodes={ordered.map(p => p.barcode)} onPlate={choosePlate}
          drops={drops} drop={drop} onDrop={chooseDrop} inspection={inspection} {...scoring}
        />
      );
    }
    return (
      <HistoryView
        coreApi={coreApi} drop={drop} inspections={inspections} chosen={inspection}
        onInspection={chooseInspection} {...scoring}
      />
    );
  }

  let main;
  if (listed.loading) main = <p className={styles.loading}>Reading the plates...</p>;
  else if (listed.error) main = <p className={styles.error}>{listed.error}</p>;
  else if (view === 'list') {
    main = <PlateListView coreApi={coreApi} plates={plates} chosen={chosen} onOpen={openPlate} formats={formats} />;
  } else main = plateContent();

  const title = VIEWS.find(v => v[0] === view)[1];

  return (
    <div className={styles.layout}>
      <aside className={styles.left}>
        {listed.data && listed.data.canSeeAll && <ScopeChoice coreApi={coreApi} scope={listed.data.scope} onScope={setScope} />}
        <PlateChoice coreApi={coreApi} plates={ordered} chosen={chosen} order={order} onOrder={setOrder} onChoose={choosePlate} />
        <ViewChoice coreApi={coreApi} view={view} onView={setView} />
        {detail && (
          <Inspections coreApi={coreApi} inspections={inspections} chosen={inspection} formats={formats} onChoose={chooseInspection} />
        )}
        <ModelChoice coreApi={coreApi} models={models} index={index} unticked={unticked} onTick={tick} />
        <PlateFacts plate={chosen} formats={formats} />
      </aside>
      <div className={styles.main}>
        <div className={styles.mainHead}>
          <h3>
            {title}{chosen && view !== 'list' ? ` — plate ${chosen.barcode}` : ''}{' '}
            <Help coreApi={coreApi} page="crystaleye" anchor={VIEW_HELP[view]} label={title} />
          </h3>
          <Tip coreApi={coreApi} tab="crystaleye" tipKey="read-again" anchor="choosing-a-plate" />
          <button
            type="button" className={styles.reload}
            onClick={() => setReload(r => ({ version: r.version + 1, reloaded: projectId }))}
            title="Read the plates, scores and setup again"
          >
            Read again
          </button>
        </div>
        {!coreApi.dates && <p className={styles.note}>Dates need core v0.1.247 or later.</p>}
        {listed.data && listed.data.factsError && <p className={styles.error}>{listed.data.factsError.error}</p>}
        {setupAnswer.data && setupAnswer.data.unreadable && (
          <p className={styles.warning}>The saved scoring setup could not be read; the built-in one is used.</p>
        )}
        {main}
      </div>
    </div>
  );
}

export default PlateViewer;
