// Shared config lists are written by any user (team, relatedRole) or by Timeline viewers (milestones), so a value of
// the wrong type must never reach a render (round 2, 2026-12-24). firestore.rules refuses maps; numbers pass the
// rules and are dropped here.
const LIST_KEYS = ['sdlcStage', 'sdlcProcessMapping', 'developmentPhase', 'coreAbility', 'reusable', 'relatedRole', 'category', 'productCategory', 'approveArea', 'team'];

export function cleanSchema(data) {
  const out = { ...data };
  LIST_KEYS.forEach((k) => {
    if (k in out) out[k] = Array.isArray(out[k]) ? out[k].filter((v) => typeof v === 'string') : [];
  });
  return out;
}

export function cleanMilestones(list) {
  return (Array.isArray(list) ? list : []).filter((m) => m && typeof m === 'object' && typeof m.name === 'string');
}
