// This module's top-level content - the component actually passed to
// registerDashboardTab/registerMenuPage in frontend/index.js. Renders inside
// core's own Dashboard content wrapper (registerDashboardTab case) or inside
// the persistent shell (registerMenuPage case) - either way core already
// applies the outer page padding/background, so this component starts
// directly with its own sub-tab bar, no full-page wrapper of its own. See
// docs/MFF-Core_module-ui-guide.md (sub-tab bar pattern) for where these style values
// come from - they're not invented, they match core's own Setup tab
// (Preferences/File Upload) exactly, so this stays visually native.
//
// Add a new tab here for every real page/section this module grows -
// OverviewTab is this template's one example tab, PageAccessTab is a
// genuinely reusable pattern (gate this module's own tabs by role), not
// template filler - keep it as new tabs get added.
import React, { useEffect, useState } from 'react';
import OverviewTab from './OverviewTab';
import PageAccessTab from './PageAccessTab';
import PlateLinksTab from './PlateLinksTab';
import usePageState from '../hooks/usePageState';

// 'setup' and 'page-access' are deliberately not in here - they are staff-only,
// by the same canManageUsers check that gates editing the access list in
// PageAccessTab.js, not something the access list itself can grant/revoke.
const TABS = [
  { key: 'overview', label: 'Overview', component: OverviewTab }
];

const tabBarStyle = {
  display: 'flex',
  borderBottom: '1px solid #dee2e6',
  marginBottom: '20px',
  backgroundColor: '#f8f9fa'
};

function tabStyle(isActive) {
  return {
    padding: '10px 20px',
    cursor: 'pointer',
    backgroundColor: isActive ? '#ffffff' : 'transparent',
    borderBottom: isActive ? '2px solid #007bff' : 'none',
    fontWeight: isActive ? 'bold' : 'normal',
    border: isActive ? '1px solid #dee2e6' : 'none',
    fontSize: '13px'
  };
}

const contentPanelStyle = {
  backgroundColor: '#ffffff',
  padding: '20px',
  border: '1px solid #dee2e6',
  borderRadius: '0 0 4px 4px'
};

// Core's own-page slot (registerMenuPage) is a flex row beside the sidebar: take
// the full width, as inside the Dashboard tab, and allow shrinking (minWidth) so
// that a wide table scrolls in its own box instead of widening the page.
const rootStyle = { width: '100%', minWidth: 0 };

const noticeStyle = { marginBottom: '20px' };

// Stands in for ProjectTabs' selection on a core without them: nothing
// project-specific is shown.
const NO_SELECTION = { ready: false, projectId: null, project: null, canCreate: false };

const loadingStyle = { textAlign: 'center', padding: '20px' };

function Dashboard({ coreApi }) {
  const { api, useAuth, useRoles } = coreApi;
  const { userData } = useAuth();
  const { canManageUsers, roles: userRoles } = useRoles(userData);

  // PageAccessTab.js writes this same config - staff always see every tab
  // (same as elsewhere in this module), everyone else only sees a tab once
  // one of their roles has been explicitly granted it there.
  const [access, setAccess] = useState(null);
  // Selected tab survives leaving the page and reloads, per user. A saved tab
  // that is gone or no longer visible falls back to the first one below.
  // Core's project tabs, the layer at the top of the page. They choose and
  // remember the project per user (rememberAs) and hand it to their children
  // as `selection` - see "Projects" in docs/MFF-Core_module-core-api.md.
  const ProjectTabs = coreApi.ui && coreApi.ui.ProjectTabs;
  const [activeTab, setActiveTab] = usePageState(coreApi, 'crystaleye.dashboard.activeTab', null, v => v === null || typeof v === 'string');

  useEffect(() => {
    api.get('/crystaleye/page-access')
      .then(res => setAccess(res.data.access))
      .catch(() => setAccess({}));
  }, [api]);

  if (access === null) return <div style={loadingStyle}>Loading...</div>;

  const visibleTabs = TABS.filter(
    tab => canManageUsers || (access[tab.key] || []).some(role => userRoles.includes(role))
  );
  // Setup is for staff too: the same roles its server routes accept.
  if (canManageUsers) {
    visibleTabs.push({ key: 'setup', label: 'Setup', component: PlateLinksTab });
    visibleTabs.push({ key: 'page-access', label: 'Page Access', component: PageAccessTab });
  }

  const currentTab = visibleTabs.find(t => t.key === activeTab) || visibleTabs[0];
  if (!currentTab) return <div style={loadingStyle}>You don't have access to any tab in this module.</div>;
  const ActiveComponent = currentTab.component;

  // `selection` goes to every tab: show only what belongs to
  // selection.projectId, and create only when selection.canCreate.
  const renderContent = selection => (
    <>
      <div style={tabBarStyle}>
        {visibleTabs.map(tab => (
          <div
            key={tab.key}
            style={tabStyle(tab.key === currentTab.key)}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </div>
        ))}
      </div>
      <div style={contentPanelStyle}>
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
