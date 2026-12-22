// Talent teams + Tech Coach role (2026-12-22) — server mirror of src/lib/talent.js
// (functions/verify-talent.cjs fails on drift). Pure; no Firestore.
const TALENT_AREA = 'Talent';
const TECH_COACH_ROLE = 'techCoach';

const TALENT_TEAMS = [
  'Talent Team', 'Talent - On3รh0t(1Shot)', 'Talent - Next Level', 'Talent - Alpha', 'Talent - Gang Rocket',
  'Talent - MiniVanz', 'Talent - Capybara', 'Talent - Isekai', 'Talent - 925', 'Talent - Coruscant',
  'Talent - หมีพูห์', 'Talent - Cosmic', 'Talent - CHA-CHA-CHA', 'Talent - Coffee Mate', 'Talent - Elza',
  'Talent - SARAHPAKJAI', 'Talent - แสงอุษา', 'Talent - มิตรภาพลาบก้อย', 'Talent - (Pickachu)', 'Talent - The 21',
  'Talent - Big Boat', 'Talent - ปลาหมึกสายลับ', 'Talent - Delivery Manager', 'Talent - Tester',
];

const norm = (v) => String(v == null ? '' : v).trim().toLowerCase();
const TEAM_SET = new Set(TALENT_TEAMS.map(norm));

const isApproverRole = (role) => role === 'approver' || role === TECH_COACH_ROLE;
const isTalentTeamName = (name) => TEAM_SET.has(norm(name));
const isTalentItem = (agent) => !!agent && (isTalentTeamName(agent.owner) || isTalentTeamName(agent.team));
const hasTalentArea = (areas) => Array.isArray(areas) && areas.includes(TALENT_AREA);
function withTalentArea(areas) {
  const rest = (Array.isArray(areas) ? areas : []).filter((a) => a && a !== TALENT_AREA);
  return [TALENT_AREA, ...rest];
}
const canDecideTalent = (role) => role === TECH_COACH_ROLE || role === 'committee' || role === 'admin';
const talentBlocksDecision = (areas, role) => hasTalentArea(areas) && !canDecideTalent(role);
// Stored approveArea of a doc: the only thing the server reads (CLAUDE.md §24/§25).
const isTalentDoc = (agent) => hasTalentArea(agent && agent.approveArea);

module.exports = {
  TALENT_AREA, TECH_COACH_ROLE, TALENT_TEAMS, isApproverRole, isTalentTeamName, isTalentItem, hasTalentArea,
  withTalentArea, canDecideTalent, talentBlocksDecision, isTalentDoc,
};
