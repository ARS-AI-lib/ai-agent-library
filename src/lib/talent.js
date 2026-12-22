// Talent teams + Tech Coach role (2026-12-22). Single source for the client; functions/talentRules.js mirrors it
// (drift test: functions/verify-talent.cjs). ⛔ Do not re-implement these checks at a call site.
//
// An item whose owner/team is one of TALENT_TEAMS carries the Talent approve area first. Once an item has the Talent
// area only a Tech Coach (or committee/admin) may decide on it; approvers of its other areas can still read it.

export const TALENT_AREA = 'Talent';
export const TECH_COACH_ROLE = 'techCoach';

export const TALENT_TEAMS = [
  'Talent Team', 'Talent - On3รh0t(1Shot)', 'Talent - Next Level', 'Talent - Alpha', 'Talent - Gang Rocket',
  'Talent - MiniVanz', 'Talent - Capybara', 'Talent - Isekai', 'Talent - 925', 'Talent - Coruscant',
  'Talent - หมีพูห์', 'Talent - Cosmic', 'Talent - CHA-CHA-CHA', 'Talent - Coffee Mate', 'Talent - Elza',
  'Talent - SARAHPAKJAI', 'Talent - แสงอุษา', 'Talent - มิตรภาพลาบก้อย', 'Talent - (Pickachu)', 'Talent - The 21',
  'Talent - Big Boat', 'Talent - ปลาหมึกสายลับ', 'Talent - Delivery Manager', 'Talent - Tester',
];

const norm = (v) => String(v == null ? '' : v).trim().toLowerCase();
const TEAM_SET = new Set(TALENT_TEAMS.map(norm));

export const isApproverRole = (role) => role === 'approver' || role === TECH_COACH_ROLE;
export const isTalentTeamName = (name) => TEAM_SET.has(norm(name));
export const isTalentItem = (agent) => !!agent && (isTalentTeamName(agent.owner) || isTalentTeamName(agent.team));
export const hasTalentArea = (areas) => Array.isArray(areas) && areas.includes(TALENT_AREA);

// Talent first, the rest keep their order, no duplicates.
export function withTalentArea(areas) {
  const rest = (Array.isArray(areas) ? areas : []).filter((a) => a && a !== TALENT_AREA);
  return [TALENT_AREA, ...rest];
}

// May this role make approval decisions on an item whose areas include Talent?
export const canDecideTalent = (role) => role === TECH_COACH_ROLE || role === 'committee' || role === 'admin';

// True when `role` may NOT decide on an item with these areas (only an approver-side role can be blocked;
// users/staff never decided anyway).
export const talentBlocksDecision = (areas, role) => hasTalentArea(areas) && !canDecideTalent(role);
