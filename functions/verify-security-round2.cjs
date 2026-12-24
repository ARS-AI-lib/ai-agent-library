// Round 2: chat input, rate limits, MCP batch, shared-list cleaning. Offline.
const fs = require('fs'); const path = require('path');
const { cleanChatInput } = require('./chatInput');
let failed = 0;
const t = (n, f) => { let ok = false, x = ''; try { ok = f() !== false; } catch (e) { x = e.message; } if (!ok) failed++; console.log(`${ok ? '✓' : '✗'} ${n} ${ok ? '' : x}`); };
const throws = (f) => { try { f(); return false; } catch { return true; } };
const NAMES = ['query_library', 'query_sdlc'];
const bad = { history: [{ role: 'user', text: 'hi' }], message: 'm', toolResults: [{ name: 'query_library', args: { q: 'x' }, result: { n: 1 }, modelParts: [
  { functionCall: { name: 'query_library', args: {} }, thoughtSignature: 'sig' }, { fileData: { fileUri: 'gs://bucket/x', mimeType: 'text/plain' } },
  { functionCall: { name: 'query_library', args: {} }, fileData: { fileUri: 'gs://bucket/y' } }, { inlineData: { data: 'AA' } }] }] };
t('file parts are dropped from model parts', () => { const o = cleanChatInput(bad, NAMES); return !JSON.stringify(o).includes('gs://') && !JSON.stringify(o).includes('inlineData') && o.toolResults[0].modelParts.length === 2 && o.toolResults[0].modelParts[0].thoughtSignature === 'sig'; });
t('unknown tool name is refused', () => throws(() => cleanChatInput({ message: 'm', toolResults: [{ name: 'evil', result: 1 }] }, NAMES)));
t('history text must be a string', () => cleanChatInput({ message: 'm', history: [{ role: 'user', text: { fileData: 1 } }] }, NAMES).history.length === 0);
t('long history is trimmed to the latest 40', () => cleanChatInput({ message: 'm', history: Array.from({ length: 90 }, (_, i) => ({ role: 'user', text: `t${i}` })) }, NAMES).history[39].text === 't89');
t('non-string message refused', () => throws(() => cleanChatInput({ message: { a: 1 } }, NAMES)));
t('oversized message refused', () => throws(() => cleanChatInput({ message: 'x'.repeat(30000) }, NAMES)));
t('oversized tool result refused', () => throws(() => cleanChatInput({ toolResults: [{ name: 'query_sdlc', result: 'x'.repeat(900000) }] }, NAMES)));
t('too many tool results refused', () => throws(() => cleanChatInput({ toolResults: Array(20).fill({ name: 'query_sdlc', result: 1 }) }, NAMES)));
const idx = fs.readFileSync(path.join(__dirname, 'index.js'), 'utf8');
for (const fn of ['chatLibrary', 'analyzeDuplicate', 'reindexAgentVectors']) t(`${fn} is rate limited`, () => new RegExp(`\\b${fn}: \\d+`).test(idx) && idx.includes(`enforceRateLimit(request.auth.uid, '${fn}')`));
t('MCP refuses batched requests', () => /Array\.isArray\(req\.body\)/.test(fs.readFileSync(path.join(__dirname, 'skillsMcp/handler.js'), 'utf8')));
const src = fs.readFileSync(path.join(__dirname, '../src/lib/configClean.js'), 'utf8').replace(/^export\s+/gm, '');
const { cleanSchema, cleanMilestones } = new Function(`${src}; return { cleanSchema, cleanMilestones };`)();
t('shared lists keep strings only', () => { const s = cleanSchema({ team: ['A', { toString: 'x' }, 5, null], relatedRole: 'oops', category: ['c'], categoryAreaMap: { c: 'QA' } }); return JSON.stringify(s) === JSON.stringify({ team: ['A'], relatedRole: [], category: ['c'], categoryAreaMap: { c: 'QA' } }); });
t('milestones keep well-formed entries only', () => cleanMilestones([null, 'x', { id: 'a', name: { b: 1 } }, { id: 'b', name: 'M', start: '2026-01-01' }]).length === 1 && cleanMilestones('x').length === 0);
console.log(failed ? `\n${failed} FAILED` : '\nall passed'); process.exit(failed ? 1 : 0);
