// Validation of the rating survey answers (2026-12-05). Pure CommonJS — shared by submitRating and
// verify-rating-survey.cjs, which also checks these keys against src/lib/ratingSurvey.js.
const USABILITY_KEYS = ['immediate', 'needs_work', 'unusable'];
const OUTCOME_KEYS = ['accuracy', 'fit', 'speed', 'quality'];

// Returns { error } or { usability, outcomes } (outcomes null when unusable).
// "unusable" also requires a non-empty comment (2026-12-05).
function checkSurvey(usability, outcomes, comment = '') {
  if (!USABILITY_KEYS.includes(usability)) return { error: 'ต้องตอบว่าใช้ได้กับงานหรือไม่' };
  if (usability === 'unusable') {
    if (String(comment || '').trim() === '') return { error: 'ตอบว่าใช้ไม่ได้ ต้องเขียน Comment บอกเหตุผลด้วย' };
    if (outcomes !== undefined && outcomes !== null) return { error: 'ตอบว่าใช้ไม่ได้ จึงไม่ต้องให้คะแนนผลลัพธ์' };
    return { usability, outcomes: null };
  }
  if (!outcomes || typeof outcomes !== 'object') return { error: 'ต้องให้คะแนนผลลัพธ์ครบทุกข้อ' };
  const keys = Object.keys(outcomes);
  if (keys.length !== OUTCOME_KEYS.length || keys.some((k) => !OUTCOME_KEYS.includes(k))) return { error: 'หัวข้อผลลัพธ์ไม่ถูกต้อง' };
  const clean = {};
  for (const k of OUTCOME_KEYS) {
    const v = outcomes[k];
    if (!Number.isInteger(v) || v < 1 || v > 5) return { error: 'คะแนนผลลัพธ์ต้องเป็นจำนวนเต็ม 1–5' };
    clean[k] = v;
  }
  return { usability, outcomes: clean };
}

module.exports = { USABILITY_KEYS, OUTCOME_KEYS, checkSurvey };
