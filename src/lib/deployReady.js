// What is missing from a filed deploy request (round 6, F71). The creator writes screening and the checklist, so the
// approver's screen recomputes them from the live questionnaire instead of trusting the stored level.
import { deployGate, normalizeAnswers } from './screening';
import { checklistGate } from './deployChecklist';

export function deployIssues(config, agent, tier) {
  const gate = deployGate(config, normalizeAnswers(config, agent?.screening?.answers));
  const issues = [];
  if (!gate.complete) issues.push('ตอบแบบประเมินไม่ครบ');
  if (gate.blocked) issues.push('มีคำตอบที่ติดเงื่อนไขห้าม deploy');
  if (!checklistGate(tier, agent?.deployChecklist?.checked).complete) issues.push('Deployment checklist ข้อบังคับยังไม่ครบ');
  return issues;
}
