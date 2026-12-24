/**
 * What a chatLibrary caller may send to the model (round 2, 2026-12-24). The callable is reachable without the UI,
 * so nothing from the request reaches Vertex as-is: a `fileData` part would make Vertex read any gs:// object the
 * service account can see. Only text, known function calls (with their thoughtSignature) and tool results pass.
 */
const MAX_TURNS = 40;
const MAX_TEXT = 20000;
const MAX_TOOL_RESULTS = 8;
const MAX_TOOL_BYTES = 800000;
const bad = (message) => Object.assign(new Error(message), { code: 'invalid-argument' });

function cleanChatInput(data, toolNames) {
  const { history, message, toolResults } = data || {};
  if (message != null && (typeof message !== 'string' || message.length > MAX_TEXT)) throw bad('message is too long or not text');
  const turns = (Array.isArray(history) ? history : [])
    .filter((h) => h && typeof h.text === 'string')
    .slice(-MAX_TURNS)
    .map((h) => ({ role: h.role === 'model' ? 'model' : 'user', text: h.text.slice(0, MAX_TEXT) }));
  const list = Array.isArray(toolResults) ? toolResults : [];
  if (list.length > MAX_TOOL_RESULTS) throw bad('too many tool results');
  if (JSON.stringify(list).length > MAX_TOOL_BYTES) throw bad('tool results are too large');
  const call = (name, args) => ({ name, args: args && typeof args === 'object' && !Array.isArray(args) ? args : {} });
  const results = list.map((r) => {
    if (!r || !toolNames.includes(r.name)) throw bad('unknown tool');
    const modelParts = (Array.isArray(r.modelParts) ? r.modelParts : [])
      .filter((p) => p?.functionCall && toolNames.includes(p.functionCall.name))
      .map((p) => ({
        functionCall: { ...call(p.functionCall.name, p.functionCall.args), ...(typeof p.functionCall.id === 'string' ? { id: p.functionCall.id } : {}) },
        ...(typeof p.thoughtSignature === 'string' ? { thoughtSignature: p.thoughtSignature } : {}),
      }));
    return { name: r.name, args: call(r.name, r.args).args, result: r.result ?? null, modelParts };
  });
  return { history: turns, message: message || '', toolResults: results };
}

module.exports = { cleanChatInput };
