// What the setup screen's "Plate links" page shows: RockMaker's project folders
// and plates, read live (CrystalEye's quick request "links.plates": the calling
// user's own plates, every plate for those the tools count as staff), every plate that
// has a project, and the projects the user can see. When RockMaker cannot be
// read, the linked plates are still listed, so that links can be removed.
const { listLinks, folderRef } = require('./plateLinks');
const { ReadFailed, unexpected, quick, sameUser } = require('./nucleoRead');

const SEES_ALL_PROJECTS = ['developer', 'administrator'];
const MAX_PATH_IN_REF = 1000; // leaves room for "<id>:" in source_ref

const byName = (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' }) || a.id - b.id;

// RockMaker's folders have no path of their own: made from the names above.
// A parent that is not listed, or a loop, ends it.
function withPaths(folders) {
  const byId = new Map(folders.map(f => [f.id, f]));
  return folders.map(folder => {
    const names = [];
    const seen = new Set();
    for (let at = folder; at && !seen.has(at.id); at = byId.get(at.parent_id)) {
      seen.add(at.id);
      names.unshift(String(at.name || ''));
    }
    return {
      id: folder.id,
      parentId: byId.has(folder.parent_id) ? folder.parent_id : null,
      name: String(folder.name || ''),
      path: names.join('/')
    };
  }).sort(byName);
}

// -> { folders, plates (as RockMaker gives them), readAt, seesAll }. Throws
// ReadFailed.
async function readRockMaker(coreApi, user) {
  const who = await sameUser(coreApi, user);
  const result = await quick(coreApi, 'links.plates', {}, user);
  if (!Array.isArray(result.plates) || !Array.isArray(result.folders)) throw unexpected();
  return {
    folders: withPaths(result.folders),
    // A plate without a barcode cannot be linked.
    plates: result.plates.filter(p => typeof p.barcode === 'string' && p.barcode !== ''),
    readAt: result.read_at || null,
    seesAll: who.staff === true // the tools' rule for who is facility staff
  };
}

// One plate per barcode, as the link table has one row per barcode: of several,
// the one the link means, else the newest.
function onePerBarcode(plates, links) {
  const chosen = new Map();
  for (const plate of plates) {
    const other = chosen.get(plate.barcode);
    const wanted = links.get(plate.barcode)?.rockmakerPlateId;
    if (!other || plate.plate_id === wanted || (other.plate_id !== wanted && plate.plate_id > other.plate_id)) {
      chosen.set(plate.barcode, plate);
    }
  }
  return [...chosen.values()].sort((a, b) => (a.barcode < b.barcode ? -1 : 1));
}

// RockMaker's plates with their links, then linked plates it did not give (all
// of them when it cannot be read), so that every link can be seen and removed.
async function listPlates(pool, listed, folders) {
  const links = new Map((await listLinks(pool)).map(link => [link.barcode, link]));
  const paths = new Map(folders.map(folder => [folder.id, folder.path]));
  const plates = onePerBarcode(listed, links).map(p => {
    const link = links.get(p.barcode) || null;
    links.delete(p.barcode);
    return {
      barcode: p.barcode,
      rockmakerPlateId: p.plate_id,
      name: p.name || null,
      ownerName: p.owner || null,
      folderId: paths.has(p.folder_id) ? p.folder_id : null,
      folderPath: paths.get(p.folder_id) || null,
      createdAt: p.created || null,
      link
    };
  });
  for (const link of links.values()) {
    plates.push({
      barcode: link.barcode,
      rockmakerPlateId: link.rockmakerPlateId,
      name: null,
      ownerName: null,
      folderId: null,
      folderPath: null,
      createdAt: null,
      link
    });
  }
  return plates;
}

function takesPlates(project) {
  return !!project.can_write && !project.archived && !project.is_template;
}

// Every project the user can read. takesPlates: new links to it are allowed.
async function listProjects(coreApi, user) {
  const scopes = user.roles.some(role => SEES_ALL_PROJECTS.includes(role)) ? ['all'] : ['mine', 'shared'];
  const byId = new Map();
  for (const scope of scopes) {
    for (const project of await coreApi.projects.list(user, { scope, includeArchived: true })) {
      byId.set(Number(project.id), {
        id: Number(project.id),
        number: project.number,
        title: project.title,
        ownerLabel: project.owner_label,
        takesPlates: takesPlates(project)
      });
    }
  }
  return [...byId.values()];
}

async function setupData(coreApi, user) {
  let rockMaker = null;
  let listError = null;
  try {
    rockMaker = await readRockMaker(coreApi, user);
  } catch (err) {
    if (!(err instanceof ReadFailed)) throw err;
    console.warn(`crystaleye: the plate list was not read (${err.reason}): ${err.message}`);
    listError = { error: err.message, reason: err.reason };
  }
  const folders = rockMaker ? rockMaker.folders : [];
  return {
    folders,
    plates: await listPlates(coreApi.pool, rockMaker ? rockMaker.plates : [], folders),
    listedAt: rockMaker ? rockMaker.readAt : null,
    seesAllPlates: !!rockMaker && rockMaker.seesAll,
    listError,
    projects: await listProjects(coreApi, user)
  };
}

// The plates RockMaker lists for the user in a folder and in everything below
// it, read now, and the link's source_ref. null when there is no such folder.
// Throws ReadFailed.
async function folderContents(coreApi, user, folderId) {
  const { folders, plates } = await readRockMaker(coreApi, user);
  const folder = folders.find(f => f.id === folderId);
  if (!folder) return null;
  const children = new Map();
  for (const f of folders) {
    if (!children.has(f.parentId)) children.set(f.parentId, []);
    children.get(f.parentId).push(f.id);
  }
  const ids = new Set([folderId]);
  for (const id of ids) { // a Set also visits what is added while looping
    for (const child of children.get(id) || []) ids.add(child);
  }
  return {
    sourceRef: folderRef({ id: folderId, path: folder.path.slice(0, MAX_PATH_IN_REF) || folder.name }),
    plates: onePerBarcode(plates.filter(p => ids.has(p.folder_id)), new Map())
      .map(p => ({ barcode: p.barcode, rockmakerPlateId: p.plate_id }))
  };
}

module.exports = { setupData, folderContents };
