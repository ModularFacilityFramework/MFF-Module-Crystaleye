// This module's top-level content - the component actually passed to
// registerDashboardTab/registerMenuPage in frontend/index.js. Renders inside
// core's own Dashboard content wrapper (registerDashboardTab case) or inside
// the persistent shell (registerMenuPage case) - either way core already
// applies the outer page padding (8 px), so this component starts directly with
// its own sub-tab bar, no full-page wrapper, padding or page heading of its own.
// The tab styles are core's, in variables (docs/MFF-Core_module-ui-guide.md,
// "Theme and layout"): no hex colours.
//
// Add a new tab here for every real page/section this module grows -
// PlateViewer is the module's main screen. Who gets which tab is set on core's
// Access page, for the pages module.manifest.json declares: a new tab needs one.
import React from 'react';
import PlateViewer from './PlateViewer';
import SetupTab from './SetupTab';
import usePageState from '../hooks/usePageState';
import styles from '../styles/Dashboard.module.css';
import manifest from '../../module.manifest.json';

// `pages`: the tab shows when the user has any of these of the manifest's pages.
const TABS = [
  { key: 'plates', label: 'Plates', pages: ['plates'], component: PlateViewer },
  { key: 'setup', label: 'Setup', pages: ['setup', 'rockmaker_users'], component: SetupTab }
];

// Core's own-page slot (registerMenuPage) is a flex row beside the sidebar: take
// the full width, as inside the Dashboard tab, and allow shrinking (minWidth) so
// that a wide table scrolls in its own box instead of widening the page.
// The page is a viewer (no padding from core): fill the height, and let the
// content below the tab row scroll in its own box.
const rootStyle = { width: '100%', minWidth: 0, height: '100%', display: 'flex', flexDirection: 'column' };
const contentStyle = { flex: 1, minHeight: 0, overflow: 'auto' };

const noticeStyle = { marginBottom: '8px' };

// Stands in for ProjectTabs' selection on a core without them: nothing
// project-specific is shown.
const NO_SELECTION = { ready: false, projectId: null, project: null, canCreate: false };

const loadingStyle = { textAlign: 'center', padding: '20px' };

function Dashboard({ coreApi }) {
  // pages: the manifest's pages this user has; null when core knows of none.
  const { loading, pages } = coreApi.useModuleAccess(manifest.id);
  // Selected tab survives leaving the page and reloads, per user. A saved tab
  // that is gone or no longer visible falls back to the first one below.
  // Core's project tabs, the layer at the top of the page. They choose and
  // remember the project per user (rememberAs) and hand it to their children
  // as `selection` - see "Projects" in docs/MFF-Core_module-core-api.md.
  const ProjectTabs = coreApi.ui && coreApi.ui.ProjectTabs;
  const [activeTab, setActiveTab] = usePageState(coreApi, 'crystaleye.dashboard.activeTab', null, v => v === null || typeof v === 'string');

  if (loading) return <div style={loadingStyle}>Loading...</div>;

  const visibleTabs = TABS.filter(tab => pages === null || tab.pages.some(page => pages.includes(page)));

  const currentTab = visibleTabs.find(t => t.key === activeTab) || visibleTabs[0];
  if (!currentTab) return <div style={loadingStyle}>You don't have access to any tab in this module.</div>;
  const ActiveComponent = currentTab.component;

  // `selection` goes to every tab: show only what belongs to
  // selection.projectId, and create only when selection.canCreate.
  const renderContent = selection => (
    <>
      <div className={styles.tabBar}>
        {visibleTabs.map(tab => (
          <button
            key={tab.key}
            type="button"
            className={tab.key === currentTab.key ? `${styles.tab} ${styles.tabActive}` : styles.tab}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div style={contentStyle}>
        <ActiveComponent coreApi={coreApi} selection={selection} />
      </div>
    </>
  );

  return (
    <div style={rootStyle}>
      {ProjectTabs ? (
        <ProjectTabs rememberAs="crystaleye.dashboard" moduleId="crystaleye">
          {renderContent}
        </ProjectTabs>
      ) : (
        <>
          <div style={noticeStyle}>Project tabs need core v0.1.227 or later.</div>
          {renderContent(NO_SELECTION)}
        </>
      )}
    </div>
  );
}

export default Dashboard;
