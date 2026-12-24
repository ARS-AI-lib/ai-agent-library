// Some owner teams ARE a product, so their items must appear under that product in the category menu whatever the AI
// picked (user rule 2026-12-24). Whole team name only, ignoring case and spaces: 'Connext' or 'Talent - Next Level'
// are not NEXT. Added at registration and when an admin changes the owner; never removed automatically.
const PAOTANG = 'เป๋าตัง, เป๋าตุง, ถุงเงิน';
const TEAMS = {
  NEXT: ['next'],
  [PAOTANG]: ['paotang', 'paotung', 'tungngern', 'tunggnen', 'tunggnern', 'เป๋าตัง', 'เป๋าตุง', 'ถุงเงิน', PAOTANG],
  CLICX: ['clicx'],
};
const norm = (v) => String(v ?? '').toLowerCase().replace(/\s+/g, '');

export function productForTeam(team) {
  const key = norm(team);
  return Object.keys(TEAMS).find((product) => TEAMS[product].some((alias) => norm(alias) === key)) || null;
}

export function withTeamCategory(categories, team) {
  const list = Array.isArray(categories) ? [...categories] : [];
  const product = productForTeam(team);
  if (product && !list.includes(product)) list.push(product);
  return list;
}
