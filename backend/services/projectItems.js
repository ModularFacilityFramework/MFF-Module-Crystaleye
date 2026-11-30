// Keeps Science's list of a project's items in step with the plate links,
// through Science's own /external routes (docs/MFF-Module-Science_projects.md).
// Needs "science" in module.manifest.json "requires".
//
// This is only the listing on the project page: the link table is the truth, so
// a failure here never undoes a link. `token` is the calling user's own
// Authorization header (req.headers.authorization): Science applies that user's
// project rights (write is needed; an archived project answers 409). Links the
// desktop tools write straight into the table are not listed in Science.
// Like coreApi.callModule, these never throw.
const ITEM_TYPE = 'plate';

function registerPlateItem(coreApi, token, projectId, plate) {
  return coreApi.callModule(token, 'science', 'POST', `/external/projects/${encodeURIComponent(projectId)}/items`, {
    body: {
      item_type: ITEM_TYPE,
      item_id: String(plate.id),
      title: plate.title,
      status: plate.status,
      link: '/dashboard?tab=crystaleye' // core opens the module from here; point at the plate itself once it has a page
    }
  });
}

function removePlateItem(coreApi, token, projectId, plateId) {
  return coreApi.callModule(token, 'science', 'DELETE',
    `/external/projects/${encodeURIComponent(projectId)}/items/${ITEM_TYPE}/${encodeURIComponent(plateId)}`);
}

// changes = [{ barcode, from, to }], project ids or null. Returns how many
// listing updates did not happen. Stops asking once Science cannot be reached
// or is failing, so that a long list cannot hang the request.
async function syncPlateItems(coreApi, token, changes) {
  const calls = [];
  for (const { barcode, from, to } of changes) {
    if (from !== null && from !== to) calls.push(() => removePlateItem(coreApi, token, from, barcode));
    if (to !== null) {
      calls.push(() => registerPlateItem(coreApi, token, to,
        { id: barcode, title: `Plate ${barcode}`, status: 'linked' }));
    }
  }
  let notUpdated = 0;
  for (let i = 0; i < calls.length; i += 1) {
    const result = await calls[i]();
    if (result.ok) continue;
    if (result.status === 0 || result.status >= 500) return notUpdated + calls.length - i;
    notUpdated += 1;
  }
  return notUpdated;
}

module.exports = { ITEM_TYPE, registerPlateItem, removePlateItem, syncPlateItems };
