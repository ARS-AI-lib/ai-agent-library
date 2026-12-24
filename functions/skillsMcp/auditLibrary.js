// Is what an audit row talks about something we have in the Library? (2026-12-24)
// A search row holds free text the AI tool sent; matched against live item names and skill package names.
const norm = (v) => String(v ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const live = (a) => !!a && a.approvalStatus === 'approved' && a.archived !== true;

function libraryNames(agents) {
  const names = new Set();
  agents.forEach((a) => {
    if (!live(a)) return;
    for (const n of [a.agentName, a.endpointFile?.skillPackage?.name]) if (norm(n)) names.add(norm(n));
  });
  return names;
}

function inLibrary(row, agents, names) {
  if (row.agentId) return live(agents.get(row.agentId));
  return names.has(norm(row.query));
}

module.exports = { libraryNames, inLibrary };
