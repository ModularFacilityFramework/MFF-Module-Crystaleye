// The server's side of the "Page Access" tab: facility staff always see a page,
// anyone else only when one of their roles was granted it there. The same rule
// decides which tabs the browser shows; this is what enforces it.
const STAFF = ['developer', 'administrator', 'facility_manager', 'facility_staff'];

// -> middleware for a route of the page `pageKey`; mount after authenticateToken.
function requireTab(coreApi, pageKey) {
  return async (req, res, next) => {
    try {
      const roles = await coreApi.getUserRoles(req.user);
      if (roles.some(role => STAFF.includes(role))) return next();
      const rows = await coreApi.pool.query('SELECT role FROM crystaleye_page_access WHERE page_key = ?', [pageKey]);
      if (rows.some(row => roles.includes(row.role))) return next();
      return res.status(403).json({ error: 'You do not have access to this page' });
    } catch (err) {
      console.error('crystaleye: could not check page access:', err);
      return res.status(500).json({ error: 'Could not check page access' });
    }
  };
}

module.exports = { STAFF, requireTab };
