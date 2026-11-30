// What the setup screen's "Plate links" page shows: the copied RockMaker folders
// and plates (empty until a desktop tool fills them, see db/schema.sql), every
// plate that has a project, and the projects the user can see.
const { listLinks, folderRef } = require('./plateLinks');

const SEES_ALL_PROJECTS = ['developer', 'administrator'];
const MAX_PATH_IN_REF = 1000; // leaves room for "<id>:" in source_ref

async function listFolders(pool) {
  const rows = await pool.query(
    `SELECT node_id, parent_node_id, name, path FROM crystaleye_folders
      WHERE gone_at IS NULL ORDER BY name, node_id`
  );
  return rows.map(row => ({ id: row.node_id, parentId: row.parent_node_id, name: row.name, path: row.path }));
}

// Listed plates with their link, then linked plates the copy does not have (all
// of them while it is empty), so that every link can be seen and removed.
async function listPlates(pool, folders) {
  const rows = await pool.query(
    `SELECT barcode, rockmaker_plate_id, name, folder_node_id, owner_name,
            DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%sZ') AS created_at
       FROM crystaleye_plates WHERE gone_at IS NULL ORDER BY barcode`
  );
  const links = new Map((await listLinks(pool)).map(link => [link.barcode, link]));
  const paths = new Map(folders.map(folder => [folder.id, folder.path]));
  const plates = rows.map(row => {
    const link = links.get(row.barcode) || null;
    links.delete(row.barcode);
    return {
      barcode: row.barcode,
      rockmakerPlateId: row.rockmaker_plate_id,
      name: row.name,
      ownerName: row.owner_name,
      folderId: row.folder_node_id,
      folderPath: paths.get(row.folder_node_id) || null,
      createdAt: row.created_at,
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

async function listedAt(pool) {
  const [row] = await pool.query(
    "SELECT DATE_FORMAT(MAX(last_seen_at), '%Y-%m-%dT%H:%i:%sZ') AS listed_at FROM crystaleye_plates"
  );
  return row.listed_at;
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
  const folders = await listFolders(coreApi.pool);
  return {
    folders,
    plates: await listPlates(coreApi.pool, folders),
    listedAt: await listedAt(coreApi.pool),
    projects: await listProjects(coreApi, user)
  };
}

// The listed plates in a folder and in everything below it, and the link's
// source_ref. null when there is no such folder.
async function folderContents(pool, folderId) {
  const folders = await listFolders(pool);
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
  const rows = await pool.query(
    'SELECT barcode, rockmaker_plate_id, folder_node_id FROM crystaleye_plates WHERE gone_at IS NULL'
  );
  return {
    sourceRef: folderRef({ id: folderId, path: folder.path.slice(0, MAX_PATH_IN_REF) || folder.name }),
    plates: rows.filter(row => ids.has(row.folder_node_id))
      .map(row => ({ barcode: row.barcode, rockmakerPlateId: row.rockmaker_plate_id }))
  };
}

module.exports = { setupData, folderContents };
