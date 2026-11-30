// The "Overview" tab inside Dashboard.js: the plates of the project whose tab
// is chosen at the top of the module (core's ProjectTabs). These are the plates
// linked to that project; the plate views are not built yet. Only ever touches
// core through the coreApi prop passed down from frontend/index.js's register()
// call. See
// docs/MFF-Core_module-core-api.md for the contract.
import React, { useEffect, useState } from 'react';
import styles from '../styles/OverviewTab.module.css';

function OverviewTab({ coreApi, selection }) {
  const { api } = coreApi;
  const { ready, project } = selection;
  // No project until the tabs have loaded.
  const projectId = ready ? selection.projectId : null;
  // The answer is kept with the project it belongs to, so one project's plates
  // are never shown under another while the next request is running.
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (projectId == null) return undefined;
    let current = true;
    setResult(null);
    api.get('/crystaleye/plates', { params: { projectId } })
      .then(res => { if (current) setResult({ projectId, ...res.data }); })
      .catch(err => {
        if (!current) return;
        const message = (err.response && err.response.data && err.response.data.error) || err.message;
        setResult({ projectId, error: message });
      });
    return () => { current = false; };
  }, [api, projectId]);

  // While loading, or when loading failed, ProjectTabs says so itself.
  if (!ready) return null;

  let content;
  if (projectId == null) {
    content = <p className={styles.empty}>Choose a project to see its plates.</p>;
  } else if (!result || result.projectId !== projectId) {
    content = <div className={styles.loading}>Loading...</div>;
  } else if (result.error) {
    content = <div className={styles.error}>{result.error}</div>;
  } else {
    const shown = result.project || project;
    const name = shown ? `${shown.number} ${shown.title}` : 'this project';
    content = result.plates.length === 0 ? (
      <p className={styles.empty}>No plates yet in {name}.</p>
    ) : (
      <ul>
        {result.plates.map(plate => <li key={plate.id}>{plate.title}</li>)}
      </ul>
    );
  }

  return (
    <div className={styles.container}>
      <h3>Plates</h3>
      {content}
    </div>
  );
}

export default OverviewTab;
