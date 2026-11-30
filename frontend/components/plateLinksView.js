// What PlateLinksTab.js works out from the server's data, kept free of React.

export const HOW_LINKED = { folder: 'Folder', plate: 'This plate', mx_request: 'MX request' };

export const SKIP_REASONS = {
  linked_individually: 'linked one by one or by an MX request, so the project is kept',
  in_another_request: 'part of another MX request',
  no_write_access_to_current_project: 'in a project you cannot change',
  not_linked: 'no project to remove',
  changed_meanwhile: 'changed by someone else meanwhile',
  invalid_barcode: 'barcode that cannot be linked'
};

export const BARCODE = /^[A-Za-z0-9_.-]{1,64}$/;

export function projectLabel(projectsById, projectId) {
  const project = projectsById.get(projectId);
  return project ? project.number : `No access (project ${projectId})`;
}

export function formatDate(iso) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

// The folder tree: roots, and for each folder its children, the ids of itself
// and everything below it, its number of plates and the project(s) they are in.
export function buildTree(folders, plates, projectsById) {
  const byId = new Map(folders.map(folder => [folder.id, { ...folder, children: [] }]));
  const roots = [];
  for (const folder of folders) { // the server's order (by name) is kept
    const parent = folder.parentId === null ? undefined : byId.get(folder.parentId);
    (parent ? parent.children : roots).push(folder.id);
  }
  const own = new Map();
  for (const plate of plates) {
    if (!byId.has(plate.folderId)) continue;
    if (!own.has(plate.folderId)) own.set(plate.folderId, []);
    own.get(plate.folderId).push(plate);
  }
  const visit = id => {
    const node = byId.get(id);
    node.subtree = new Set([id]);
    node.total = 0;
    node.linked = new Map(); // project id -> number of plates
    for (const plate of own.get(id) || []) {
      node.total += 1;
      if (plate.link) node.linked.set(plate.link.projectId, (node.linked.get(plate.link.projectId) || 0) + 1);
    }
    for (const childId of node.children) {
      const child = visit(childId);
      child.subtree.forEach(x => node.subtree.add(x));
      node.total += child.total;
      child.linked.forEach((n, projectId) => node.linked.set(projectId, (node.linked.get(projectId) || 0) + n));
    }
    node.linkText = '';
    if (node.linked.size > 1) node.linkText = `${node.linked.size} projects`;
    if (node.linked.size === 1) {
      const [[projectId, count]] = node.linked;
      const label = projectLabel(projectsById, projectId);
      node.linkText = count === node.total ? label : `${label} (${count} of ${node.total})`;
    }
    return node;
  };
  roots.forEach(visit); // a folder in a parent loop is under no root and is not shown
  return { roots, byId };
}

// The folders to show for a search: those whose name matches and the folders
// above them. null = no search.
export function foldersMatching(tree, search) {
  const text = search.trim().toLowerCase();
  if (!text) return null;
  const shown = new Set();
  const visit = id => {
    const node = tree.byId.get(id);
    let show = node.name.toLowerCase().includes(text);
    for (const childId of node.children) show = visit(childId) || show;
    if (show) shown.add(id);
    return show;
  };
  tree.roots.forEach(visit);
  return shown;
}

export function plateRow(plate, projectsById) {
  const link = plate.link;
  return {
    plate,
    barcode: plate.barcode,
    name: plate.name || '',
    owner: plate.ownerName || '',
    folder: plate.folderPath || '',
    created: plate.createdAt,
    createdText: formatDate(plate.createdAt),
    project: link ? projectLabel(projectsById, link.projectId) : '',
    how: link ? HOW_LINKED[link.source] || link.source : ''
  };
}

// Case-insensitive text anywhere in any of the shown columns.
export function matches(values, search) {
  const text = search.trim().toLowerCase();
  return !text || values.some(value => String(value || '').toLowerCase().includes(text));
}

// Skipped plates of one or more answers, one sentence per reason.
export function describeSkipped(skipped) {
  const byReason = new Map();
  for (const item of skipped) {
    if (!byReason.has(item.reason)) byReason.set(item.reason, []);
    byReason.get(item.reason).push(item.barcode);
  }
  return [...byReason].map(([reason, barcodes]) => {
    const some = barcodes.slice(0, 10).join(', ');
    const more = barcodes.length > 10 ? ` and ${barcodes.length - 10} more` : '';
    return `Skipped ${barcodes.length} (${SKIP_REASONS[reason] || reason}): ${some}${more}`;
  });
}
