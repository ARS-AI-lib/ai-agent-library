// Prompt + response schema for the SDLC process suggestion (no network here).
'use strict';

const clip = (v, n) => String(v == null ? '' : Array.isArray(v) ? v.join(', ') : v).replace(/\s+/g, ' ').trim().slice(0, n);

// items: [{key, name, type, description, relatedRole, input, output, sdlcProcessMapping}]
// cards: [{id, name, card}]; catalog: {processes: Map, useCasesByProcess: Map, workTypes: []}
function buildSdlcPrompt({ items, cards, catalog }) {
  const ids = [...catalog.processes.keys()];
  const usable = (cards || []).filter((c) => catalog.processes.has(c.id));
  const system = `You map AI Agents / Skills of a bank's software delivery library to SDLC processes.
Answer for each item by asking these questions IN ORDER:
1) Is this software-delivery work (building, testing, designing, running software)?
2) If yes, which process (at most 2) fits best? Use only the process ids listed below, and a use case only from that process's own use-case list.
3) If it is not software-delivery work, choose the work type from the allowed list (verdict not_sdlc).
4) If the evidence is not enough, answer verdict unsure.
5) If the item already has a process mapping, say whether it fits (currentFits true/false); otherwise null.
Confidence is an integer percent from 0-100 (for example 85), never a 0-10 score.
Rules: never invent a process id, use case or work type — answer only with values given here. Evidence order: name > description > relatedRole > input/output. Give each reason as one short sentence. Return one result per item, with the same key.

Allowed work types: ${catalog.workTypes.join(' | ')}

Processes:
${usable.map((c) => {
    const ucs = catalog.useCasesByProcess.get(c.id) || [];
    return `[${c.id}] ${catalog.processes.get(c.id).name} (stage: ${catalog.processes.get(c.id).stage || '-'})\n${clip(c.card, 900)}${ucs.length ? `\nUse cases: ${ucs.join(' | ')}` : ''}`;
  }).join('\n\n')}`;
  const user = `Items:\n\n${(items || []).map((a) => `key: ${a.key}\nname: ${clip(a.name, 160)}\ntype: ${clip(a.type, 40)}\nrelatedRole: ${clip(a.relatedRole, 160)}\ndescription: ${clip(a.description, 600)}\ninput: ${clip(a.input, 200)}\noutput: ${clip(a.output, 200)}\ncurrent mapping: ${clip(a.sdlcProcessMapping, 200) || '(none)'}`).join('\n\n---\n\n')}`;
  const schema = {
    type: 'ARRAY',
    items: {
      type: 'OBJECT',
      properties: {
        key: { type: 'STRING' },
        verdict: { type: 'STRING', enum: ['sdlc', 'not_sdlc', 'unsure'] },
        processes: { type: 'ARRAY', items: { type: 'OBJECT', properties: { id: { type: 'STRING', enum: ids }, confidence: { type: 'INTEGER', description: 'Percent, 0-100 (for example 85). Not a 0-10 score.' }, reason: { type: 'STRING' } }, required: ['id', 'confidence', 'reason'] } },
        useCase: { type: 'STRING', nullable: true },
        workType: { type: 'STRING', enum: catalog.workTypes, nullable: true },
        reason: { type: 'STRING' },
        currentFits: { type: 'BOOLEAN', nullable: true },
      },
      required: ['key', 'verdict', 'processes', 'reason'],
    },
  };
  return { system, user, schema };
}

module.exports = { buildSdlcPrompt };
