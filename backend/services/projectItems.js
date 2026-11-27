// Registers plates as items of a Science project, through Science's own
// /external routes (docs/MFF-Module-Science_projects.md). Needs "science" in
// module.manifest.json "requires". Nothing calls this yet: there are no plates.
//
// `token` is the calling user's own Authorization header (req.headers.authorization):
// Science applies that user's project rights (write is needed; an archived
// project answers 409). Whatever creates a plate must first check on the server
// (the browser's project lock is only a screen aid): coreApi.projects.access says
// can_write, access.project is neither is_template nor archived, and
// coreApi.projects.hasWritableProject(req.user) is true.
// Like coreApi.callModule, these never throw and return
// { ok, status, data, error }.
const ITEM_TYPE = 'plate';

function registerPlateItem(coreApi, token, projectId, plate) {
  return coreApi.callModule(token, 'science', 'POST', `/external/projects/${encodeURIComponent(projectId)}/items`, {
    body: {
      item_type: ITEM_TYPE,
      item_id: String(plate.id),
      title: plate.title,
      status: plate.status,
      link: '/dashboard?tab=crystaleye' // this module's dashboard tab; point at the plate itself once it has a page
    }
  });
}

function removePlateItem(coreApi, token, projectId, plateId) {
  return coreApi.callModule(token, 'science', 'DELETE',
    `/external/projects/${encodeURIComponent(projectId)}/items/${ITEM_TYPE}/${encodeURIComponent(plateId)}`);
}

module.exports = { ITEM_TYPE, registerPlateItem, removePlateItem };
