/**
 * Rating survey (2026-12-05) — the two required questions shown in the popup after a star click.
 * Answers are stored on /agentRatings only (admin/committee read them in Usage & Feedback);
 * peers and creators keep seeing stars + comment. No React import: functions/verify-rating-survey.cjs
 * loads this exact file and checks its keys against functions/ratingSurveyRules.js.
 */
export const USABILITY = [
  { key: 'immediate', label: 'ใช้ได้ทันที' },
  { key: 'needs_work', label: 'ใช้ได้ แต่ต้องปรับเพิ่ม' },
  { key: 'unusable', label: 'ใช้ไม่ได้' },
];

export const OUTCOMES = [
  { key: 'accuracy', label: 'ความถูกต้องแม่นยำ' },
  { key: 'fit', label: 'ตรงกับสิ่งที่งานต้องการจริง' },
  { key: 'speed', label: 'ทำให้งานของฉันเร็วขึ้น สะดวกขึ้น' },
  { key: 'quality', label: 'คุณภาพของงานดีขึ้น เมื่อเทียบกับวิธีเดิม' },
];

// Column headers of the 1–5 grid (index 0 = score 1).
export const SCALE_LABELS = ['น้อยที่สุด', 'น้อย', 'ปานกลาง', 'มาก', 'มากที่สุด'];

/** "skill" for a Skill, "Agent" for everything else — same split as getType(). */
export function surveyNoun(agent) {
  return agent?.aiAgent === false && agent?.skillMd === true ? 'skill' : 'Agent';
}

/** Is the survey complete enough to submit? Q2 is only required when Q1 is not "unusable".
 *  "unusable" and "needs_work" also require a comment (the creator needs to know why/what). */
export function surveyComplete(usability, outcomes, comment = '') {
  if (!USABILITY.some((u) => u.key === usability)) return false;
  const needsComment = usability === 'unusable' || usability === 'needs_work';
  if (needsComment && String(comment || '').trim() === '') return false;
  if (usability === 'unusable') return true;
  return OUTCOMES.every((o) => Number.isInteger(outcomes?.[o.key]) && outcomes[o.key] >= 1 && outcomes[o.key] <= 5);
}

/** What gets sent: outcomes are dropped when the item is "unusable". */
export function surveyPayload(usability, outcomes) {
  if (usability === 'unusable') return { usability };
  return { usability, outcomes: Object.fromEntries(OUTCOMES.map((o) => [o.key, outcomes[o.key]])) };
}
