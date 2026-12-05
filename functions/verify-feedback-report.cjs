// Guard the Feedback report's pure helpers (2026-12-01).
//   node functions/verify-feedback-report.cjs
// Loads the SHIPPED src/lib/feedbackReport.js (same loadEsm pattern as verify-usage-page.cjs).
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src', 'lib');
function loadEsm(file, ...preludes) {
  const strip = (f) => fs.readFileSync(path.join(SRC, f), 'utf8')
    .replace(/^\s*import\s[^;]*;\s*$/gm, '')
    .replace(/^export\s+/gm, '');
  const code = [...preludes.map(strip), strip(file)].join('\n');
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  return new Function(`${code}\n;return { ${[...new Set(decls)].join(', ')} };`)();
}
const { filterFeedback, feedbackRows, groupFeedbackRows, FEEDBACK_CSV_COLUMNS, FEEDBACK_CSV_HEADERS, feedbackCsvRows, surveySummary } = loadEsm('feedbackReport.js', 'ratingSurvey.js');

let fails = 0;
const eq = (a, b, msg) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  console.log(`${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) { console.log('   got     :', JSON.stringify(a)); console.log('   expected:', JSON.stringify(b)); fails += 1; }
};

const D = (s) => new Date(s).getTime();
const it = (o) => ({ agentId: 'A', agentName: 'Alpha', owner: 'Team X', area: 'QA', name: 'n', email: 'e', rating: 5, comment: '', updatedAt: D('2026-11-10T05:00:00Z'), ...o });
const items = [
  it({ uid: 'u1', rating: 5, comment: 'great', updatedAt: D('2026-11-10T05:00:00Z') }),
  it({ uid: 'u2', rating: 3, comment: '', updatedAt: D('2026-11-20T05:00:00Z') }),
  it({ uid: 'u3', agentId: 'B', agentName: 'Beta', owner: 'Team Y', area: 'Development, QA', rating: 1, comment: 'bad', updatedAt: D('2026-10-01T05:00:00Z') }),
  it({ uid: 'u4', agentId: 'C', agentName: 'Alpha', owner: 'Team Y', area: 'Security', rating: 4, comment: '  ', updatedAt: D('2026-11-25T05:00:00Z') }),
];

// filters
eq(filterFeedback(items, {}).length, 4, 'no filter keeps everything');
eq(filterFeedback(items, { owner: 'Team Y' }).map((x) => x.uid), ['u3', 'u4'], 'owner filter');
eq(filterFeedback(items, { area: 'QA' }).map((x) => x.uid), ['u1', 'u2', 'u3'], 'area filter matches any of a multi-area agent');
eq(filterFeedback(items, { from: '2026-11-10', to: '2026-11-20' }).map((x) => x.uid), ['u1', 'u2'], 'date range inclusive on both ends');
eq(filterFeedback([it({ uid: 'x', updatedAt: D('2026-11-20T16:59:00Z') })], { to: '2026-11-20' }).length, 1, 'end date covers the whole Bangkok day (23:59 ICT)');
eq(filterFeedback([it({ uid: 'x', updatedAt: D('2026-11-20T17:01:00Z') })], { to: '2026-11-20' }).length, 0, 'end date stops at Bangkok midnight');

// one row per agent (by id, not name)
const rows = feedbackRows(items);
eq(rows.map((r) => r.agentId), ['C', 'A', 'B'], 'one row per agentId, newest feedback first');
eq(rows.filter((r) => r.agentName === 'Alpha').length, 2, 'two agents sharing a name stay separate');
const a = rows.find((r) => r.agentId === 'A');
eq([a.ratingCount, a.commentCount], [2, 1], 'counts ratings and non-empty comments');
eq(a.dist, { 1: 0, 2: 0, 3: 1, 4: 0, 5: 1 }, 'star distribution');
eq(a.lastAt, D('2026-11-20T05:00:00Z'), 'last feedback date');
eq(a.entries.map((e) => e.uid), ['u2', 'u1'], 'entries newest first');
eq(rows.find((r) => r.agentId === 'C').commentCount, 0, 'whitespace-only comment is not a comment');
eq(feedbackRows([]), [], 'empty input');

// grouping
const g = groupFeedbackRows(rows);
eq(g.map((x) => [x.owner, x.rows.length]), [['Team Y', 2], ['Team X', 1]], 'group by owner, biggest first');
eq(groupFeedbackRows([{ ...rows[0], owner: '' }]).map((x) => x.owner), ['(no owner)'], 'blank owner gets a label');

// CSV: one line per rating (not per agent), newest first
eq(FEEDBACK_CSV_COLUMNS.length, FEEDBACK_CSV_HEADERS.length, 'csv columns and headers line up');
const csv = feedbackCsvRows(items);
eq(csv.length, 4, 'one csv row per rating');
eq(csv.map((r) => r.rater), ['n', 'n', 'n', 'n'], 'rater name column');
eq(csv[0].date, '2026-11-25', 'newest first, Bangkok date');
eq(csv.find((r) => r.email === 'e' && r.rating === 3).comment, '', 'empty comment stays empty');
const evil = feedbackCsvRows([it({ uid: 'z', name: '=HYPERLINK("x")', comment: '+cmd|calc', email: '@x' })])[0];
eq([evil.rater, evil.comment, evil.email], ["'=HYPERLINK(\"x\")", "'+cmd|calc", "'@x"], 'formula-looking cells are quote-prefixed');

// survey summary (2026-12-05)
const sv = (o) => it({ usability: 'immediate', outcomes: { accuracy: 4, fit: 4, speed: 4, quality: 4 }, ...o });
const S = surveySummary([
  sv({ uid: 's1' }),
  sv({ uid: 's2', usability: 'needs_work', outcomes: { accuracy: 2, fit: 3, speed: 5, quality: 1 } }),
  sv({ uid: 's3', usability: 'unusable', outcomes: null }),
  it({ uid: 's4' }),   // legacy rating, no survey
]);
eq([S.total, S.answered], [4, 3], 'summary counts all ratings, but only answered ones feed the split');
eq(S.usability, { immediate: 1, needs_work: 1, unusable: 1 }, 'usability split');
eq(Math.round(S.pct.immediate), 33, 'percent is of answered ratings, not of all');
eq(S.avg, { accuracy: 3, fit: 3.5, speed: 4.5, quality: 2.5 }, 'outcome averages skip the unusable answer');
eq(surveySummary([]).avg.accuracy, null, 'no answers → null average, not 0');
eq(surveySummary([it({ uid: 'z' })]).pct.immediate, null, 'only legacy ratings → no percentages');
eq(feedbackRows([sv({ uid: 'a' }), sv({ uid: 'b', usability: 'unusable', outcomes: null })])[0].survey.answered, 2, 'each agent row carries its own summary');
const csv2 = feedbackCsvRows([sv({ uid: 'q' }), it({ uid: 'old', updatedAt: D('2026-01-01T00:00:00Z') })]);
eq([csv2[0].usability, csv2[0].accuracy, csv2[1].usability, csv2[1].accuracy], ['ใช้ได้ทันที', 4, '', ''], 'csv carries the answers, blank for legacy ratings');
console.log(fails ? `\n${fails} failed` : '\n✓ all feedback-report cases pass');
process.exit(fails ? 1 : 0);
