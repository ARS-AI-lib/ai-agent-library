import { useEffect, useMemo, useRef, useState } from 'react';
import { getType } from '../lib/tier';
import { addDoc, doc, setDoc, updateDoc, collection, getDocs, serverTimestamp } from 'firebase/firestore';
import { getFunctions, httpsCallable } from '../lib/callable';
import { db } from '../lib/firebase';
import { riskLevel, RISK_DEF, scoreDraftAgainst } from '../lib/similarity';
import { duplicateBlock, isSameTeamCandidate, MIN_JUSTIFICATION } from '../lib/dupBlock';
import '../styles/DupSameTeam.css';
import { questionsFor, preGate, buildScreening } from '../lib/screening';
import { useScreeningConfig } from '../hooks/useScreeningConfig';
import { assessmentRecord } from '../lib/assessments';
import { WORKFLOW, typeFlags, buildWorkflowDoc, workflowRequiredSkills, requiredFieldStatus, SCOPE_HELP } from '../lib/registrationType';
import { DECL_FIELDS } from '../lib/declaration';
import DeclField from './DeclField';
import { ScreeningQuestions, ScreeningResultModal } from './ScreeningQuestions';
import { runSkill } from '../lib/skills';
import { warmDirectory } from '../lib/directory';
import { reindexAgent } from '../lib/reindex';
import { uniq, splitRoles, extractProcessId, processLabel, agentUseCaseNames, isValidTeamName, isPairedSubSkill, isWorkflow } from '../lib/agentUtils';
import { notifyEvent } from '../lib/notify';
import { isInternalToolName } from '../lib/internalTool';
import { categoryAreas, isMultiAreaCategory } from '../lib/approveAreas';
import { isTalentTeamName, withTalentArea } from '../lib/talent';
import useCloseGuard from '../hooks/useCloseGuard';
import ComboInput from './ComboInput';
import MultiSelect from './MultiSelect';
import TagMultiSelect from './TagMultiSelect';
import AgentMultiSelect from './AgentMultiSelect';
import CreatorPicker from './CreatorPicker';
import AgentDetailModal from './AgentDetailModal';
import { goToSkillRowError, showFieldErrors } from '../lib/formFocus';
import SkillRow, { emptySkillRow, validateSkillRows } from './SkillRow';
import Hint from './Hint';
import SdlcSuggestPanel from './SdlcSuggestPanel';
import { draftFromForm, suggestKey, applySuggestionToForm, suggestionPayload, pickDraftResult } from '../lib/sdlcSuggest';
import { withTeamCategory } from '../lib/productTeam';

// Submit is hard-blocked based on verdict FIRST, confidence as a secondary
// filter within that verdict — not a single flat confidence ceiling. Decided
// 2026-07-02 after discussion: verdict already encodes the AI's judgement of
// HOW similar something is; using it as the primary axis (with confidence
// tightening/loosening within each band) avoids a flat threshold either being
// too strict on legitimately-related-but-distinct work, or too loose on a
// high-confidence "likely_overlap" that's really a near-duplicate.
// 2026-07-02 (7th grill-me): switched to a WARN-not-block model for everything
// except a genuine near-duplicate. The LLM misclassifies verdicts often enough
// (it just rated a clear sub-function overlap as "distinct_but_related") that
// hard-blocking on its softer verdicts is too fragile — a wrongly-blocked
// legitimate specialised agent frustrates users more than a warned-but-passed
// one. So only clear_duplicate hard-blocks (that verdict is unambiguous enough
// to auto-gate); likely_overlap/distinct now WARN and route to the approver via
// an overlap flag on the stored analysisResult — a human is the real gate.
// A draft that partially overlaps this many existing agents is a "kitchen-sink"
// pattern (rebuilding work spread across the specialised library) — surfaced as
// a warning + approver flag even when each pairwise overlap is individually low.
const BREADTH_OVERLAP_COUNT = 3;

// Human-readable Thai labels for the AI's verdict enum — the raw
// snake_case values (clear_duplicate, likely_overlap, ...) are fine as an
// API contract but look unpolished shown directly in the UI.
const VERDICT_LABEL = {
  clear_duplicate: 'Clear Duplicate',
  likely_overlap: 'Likely Overlap',
  distinct_but_related: 'Related, Not Duplicate',
  unrelated: 'Unrelated',
};

// A new submission whose draft is at least this rule-based-similar to an
// existing knowledge-base entry is treated as a near-duplicate and NOT stored
// again (avoids piling up redundant analysis records).
const KB_DEDUP_THRESHOLD = 80;

// Minimum length for the free-text quality fields (Description, Business
// Value). Enforced only at submit-time in validate() — no live counter/hint
// on the field, by design (2026-07-xx request).
const MIN_DETAIL_LEN = 100;

const EMPTY_FORM = {
  agentName: '',
  type: 'Agent',          // Agent | Skill | Agent+Skill
  description: '',
  coreAbility: new Set(),
  relatedRole: new Set(),
  scope: 'Internal',      // Internal | External
  input: '',
  output: '',
  businessValue: '',
  owner: '',
  creatorPicks: [],       // [{ name, email }] — other creator/team members picked from directory, alongside the submitter
  reusable: '',           // '' | 'Reusable' | 'Reusable with Conditions' | 'Non-reusable'
  reuseCondition: '',
  hml: false,
  externalSource: false,
  humanJob: '',
  workflowName: '',       // Workflow skills only: the workflow's own name (the main form is its Starter skill)
  tool: '',
  llm: '',
  permittedDomains: '',
  prohibitedUses: '',
  requiredSkills: '',
  dataPrivacy: '',
  sdlcStage: new Set(),
  sdlcProcessMapping: new Set(),
  useCase: new Set(),
  skills: [],             // paired sub-skills when type === 'Agent+Skill' (each → its own Skill doc)
  compatibleAgents: [],   // agent doc IDs this Skill can be used with (type === 'Skill' only, reference-only, no cascade)
};

let skillSeq = 0;
// A paired sub-skill carries only the fields that make it its OWN entity; the
// rest (owner, tool, llm, dataPrivacy, SDLC, businessValue) are inherited from
// the parent Agent at submit time.
function emptySkill() {
  skillSeq += 1;
  // Shape and validation live in SkillRow.jsx so the New form and the Edit
  // form cannot drift apart (2026-08-20).
  return emptySkillRow(`sk-${skillSeq}`);
}

const REUSABLE_OPTIONS = ['Reusable', 'Reusable with Conditions', 'Non-reusable'];

// Build a clean, de-duplicated option list from existing multi-value data:
// split on comma/slash, trim, unique, sort.
function splitOptions(values) {
  return uniq(values.flatMap((v) => splitRoles(v))).sort();
}

export default function PreRegModal({ onClose, approvedAgents, allAgents = [], schema, user, onSubmitted, onAddRelatedRole, onAddTeam, onOpenAgent, prefill = null }) {
  const [tab, setTab] = useState('form');
  // Lazy initializer: `prefill` (e.g. from the Workshop "Register for AI
  // Library" bridge — agentName/description/owner from a completed idea) is
  // only ever read once, at mount, which is correct because this modal is
  // always a fresh conditional-render instance per open.
  const [form, setForm] = useState(() => ({ ...EMPTY_FORM, ...(prefill || {}) }));
  const [validationMsg, setValidationMsg] = useState('');
  const [ranked, setRanked] = useState(null);   // rule-based top-N (for fallback display)
  const [connections, setConnections] = useState([]);  // rule-based directional connections
  const [aiResult, setAiResult] = useState(null);
  const [overlapReason, setOverlapReason] = useState('');
  const [versionChoice, setVersionChoice] = useState(null);   // null | 'version' | 'new' (same-team overlap)
  useEffect(() => { setVersionChoice(null); }, [aiResult]);
  const screeningConfig = useScreeningConfig();
  const [screeningAnswers, setScreeningAnswers] = useState({});
  const [assessOpen, setAssessOpen] = useState(false);
  const [assessResultOpen, setAssessResultOpen] = useState(false);   // result popup after Continue
  const [assessLocked, setAssessLocked] = useState(false);            // first answers stand once the result was shown
  // Opt-in (default on) to REQUEST the AI-suggested link; a person still confirms it.
  const [requestLink, setRequestLink] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [useCases, setUseCases] = useState([]);   // full sdlcUseCases docs (processId, name)
  const [processes, setProcesses] = useState([]);
  const [detailAgent, setDetailAgent] = useState(null);   // click-through preview from analysis results

  // In-memory, session-only analysis cache: keyed on the exact payload sent to
  // the AI. Re-running the check on an UNCHANGED draft returns the same result
  // (identical numbers while the user is testing) without another LLM call —
  // this is what smooths out the "3 runs, 3 different numbers" jitter. It never
  // touches Firestore, so nothing is stored for an un-submitted draft, and it's
  // cleared on submit (and naturally discarded when the modal unmounts).
  const analysisCacheRef = useRef(new Map());

  // AI SDLC process suggestion (Assessment step). Never blocks; cached per form content.
  const [sgs, setSgs] = useState({ status: 'idle' });
  const sgsCacheRef = useRef(new Map());
  const sgsKeyRef = useRef('');
  const sgsInflightRef = useRef(new Set());
  const sgsCatalog = useMemo(() => ({ processes: new Map(processes.map((p) => [p.id, { id: p.id, name: p.name, stage: p.stage }])) }), [processes]);

  function startSuggest() {
    const key = suggestKey(form);
    sgsKeyRef.current = key;
    const cached = sgsCacheRef.current.get(key);
    if (cached) { setSgs(cached); return; }
    setSgs({ status: 'loading' });
    if (sgsInflightRef.current.has(key)) return;   // already requested: its response will set state
    sgsInflightRef.current.add(key);
    const call = httpsCallable(getFunctions(undefined, 'asia-southeast1'), 'suggestSdlc')({ draft: draftFromForm(form) });
    const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 12000));
    Promise.race([call, timeout]).then((res) => {
      const r = pickDraftResult(res);
      if (!r) throw new Error('empty');
      const next = { status: 'ready', suggestion: r };
      sgsCacheRef.current.set(key, next);
      if (sgsKeyRef.current === key) setSgs(next);
    }).catch(() => { if (sgsKeyRef.current === key) setSgs({ status: 'error' }); })
      .finally(() => { sgsInflightRef.current.delete(key); });
  }
  function sgsChoose(choice) {
    const next = { ...sgs, choice };
    sgsCacheRef.current.set(sgsKeyRef.current, next);
    setSgs(next);
  }

  // Warm the directory cache the moment the form opens — a safety net for when
  // login happened long enough ago that the post-login warm didn't stick.
  useEffect(() => { warmDirectory(); }, []);

  // Use Case dropdown + connection-engine catalog both come from the
  // authoritative SDLC collections, not free-typed agent data.
  useEffect(() => {
    let alive = true;
    Promise.all([
      getDocs(collection(db, 'sdlcUseCases')),
      getDocs(collection(db, 'sdlcProcesses')),
    ])
      .then(([ucSnap, procSnap]) => {
        if (!alive) return;
        setUseCases(ucSnap.docs.map((d) => d.data()).filter((u) => u.name));
        setProcesses(procSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
      })
      .catch(() => { if (alive) { setUseCases([]); setProcesses([]); } });
    return () => { alive = false; };
  }, []);

  // 2026-08-10: canonical /config/schema.team unioned with owners already in
  // use — existing agent.owner values predate the team list and mostly don't
  // match it (submitter codenames like "Wolfy" vs real org teams), so both
  // sources stay visible rather than the roster silently hiding history.
  const ownerOptions = useMemo(
    () => uniq([...(schema.team || []), ...approvedAgents.map((a) => a.owner)]).sort(),
    [approvedAgents, schema.team]
  );
  const abilityOptions = useMemo(
    () => (schema.coreAbility?.length ? schema.coreAbility : splitOptions(approvedAgents.map((a) => a.coreAbility))),
    [schema.coreAbility, approvedAgents]
  );
  // Merges roles already in use with any newly-typed roles persisted to
  // /config/schema.relatedRole (2026-07-06 free-add) — visible immediately.
  const roleOptions = useMemo(
    () => uniq([...splitOptions(approvedAgents.map((a) => a.relatedRole)), ...(schema.relatedRole || [])]),
    [approvedAgents, schema.relatedRole]
  );
  const stageOptions = schema.sdlcStage?.length ? schema.sdlcStage : [];
  // Process Mapping is cascaded from the selected SDLC Stage(s), using the
  // real stage↔process link from the /sdlcProcesses catalog (source of truth:
  // the SDLC Google Sheet, gid=1166115430) — NOT the flat schema list, so a
  // process from an unrelated stage can never be picked.
  const processOptions = useMemo(() => {
    if (form.sdlcStage.size === 0) return [];
    return uniq(
      processes
        .filter((p) => form.sdlcStage.has(p.stage))
        .map(processLabel)
    ).sort();
  }, [processes, form.sdlcStage]);

  // Use Case is scoped to the selected Process Mapping(s) — sdlcUseCases.processId
  // joins directly against the process id prefix of each selected mapping
  // string (e.g. "4.1 High-Level Design" → "4.1"). Empty (not "every use
  // case") when no process is selected yet (2026-08-11) — the full-106-item
  // fallback used to let Use Case be picked before Stage/Process, defeating
  // the whole point of the cascade; the field now requires Process Mapping
  // first, same as Process Mapping requires Stage first.
  const useCaseOptions = useMemo(() => {
    if (form.sdlcProcessMapping.size === 0) return [];
    const selectedIds = new Set([...form.sdlcProcessMapping].map(extractProcessId));
    return uniq(useCases.filter((u) => selectedIds.has(u.processId)).map((u) => u.name)).sort();
  }, [useCases, form.sdlcProcessMapping]);

  // If the user changes Stage after already picking Process(es), drop any
  // selected process that no longer belongs to the (new) selected stages.
  useEffect(() => {
    setForm((f) => {
      if (f.sdlcProcessMapping.size === 0) return f;
      const valid = new Set(processOptions);
      const kept = new Set([...f.sdlcProcessMapping].filter((p) => valid.has(p)));
      if (kept.size === f.sdlcProcessMapping.size) return f;
      return { ...f, sdlcProcessMapping: kept };
    });
  }, [processOptions]);

  // Same one level down: a Use Case picked under an earlier Process Mapping
  // selection that no longer applies once Process Mapping changes.
  useEffect(() => {
    setForm((f) => {
      if (f.useCase.size === 0) return f;
      const valid = new Set(useCaseOptions);
      const kept = new Set([...f.useCase].filter((u) => valid.has(u)));
      if (kept.size === f.useCase.size) return f;
      return { ...f, useCase: kept };
    });
  }, [useCaseOptions]);

  function setField(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  // ── Paired-skill list management (Agent+Skill only) ──
  function addSkill() {
    setForm((f) => ({ ...f, skills: [...f.skills, emptySkill()] }));
  }
  function removeSkill(id) {
    // The first skill row can never be removed (always at least one, default
    // visible) — guard here too, not just in the UI, in case of future callers.
    setForm((f) => (f.skills[0]?._id === id ? f : { ...f, skills: f.skills.filter((s) => s._id !== id) }));
  }
  function setSkillField(id, key, value) {
    setForm((f) => ({ ...f, skills: f.skills.map((s) => (s._id === id ? { ...s, [key]: value } : s)) }));
  }

  // Workflow skills: members are listed in step order; Required Skills is derived from them.
  const isWf = form.type === WORKFLOW;
  const hasPairedSkills = form.type === 'Agent+Skill' || isWf;
  const skillRowName = (r) => (r.link?.mode === 'existing'
    ? ((allAgents.length ? allAgents : approvedAgents).find((a) => a.id === r.link.id)?.agentName || '')
    : (r.link?.name || '').trim());
  const lib = allAgents.length ? allAgents : approvedAgents;
  const workflowTakenIds = isWf ? lib.filter((a) => isWorkflow(a) || isPairedSubSkill(a, lib)).map((a) => a.id) : [];
  const requiredSkillsValue = isWf ? workflowRequiredSkills(form.agentName, form.skills.map(skillRowName)) : form.requiredSkills;

  // Every failing check, in field order, so the form can flag all fields at once.
  function collectErrors() {
    const errs = [];
    if (!form.agentName.trim()) errs.push('ใส่ชื่อ Agent/Skill');
    // Quality gate (deliberately NOT surfaced on the field itself — enforced
    // only after the user hits submit, so it reads as a nudge to elaborate
    // rather than an upfront hurdle): Description & Business Value must be
    // substantial enough to be useful for dedup/review.
    if (!form.description.trim()) errs.push('ใส่ Description');
    else if (form.description.trim().length < MIN_DETAIL_LEN) {
      errs.push(`Description สั้นเกินไป — ช่วยขยายความให้ครบถ้วน (อย่างน้อย ${MIN_DETAIL_LEN} ตัวอักษร, ตอนนี้ ${form.description.trim().length})`);
    }
    if (form.coreAbility.size === 0) errs.push('เลือก Core Ability อย่างน้อย 1 อย่าง');
    if (form.relatedRole.size === 0) errs.push('เลือก Related Role อย่างน้อย 1 อย่าง');
    if (!form.input.trim()) errs.push('ใส่ Input');
    if (!form.output.trim()) errs.push('ใส่ Output');
    if (!form.businessValue.trim()) errs.push('ใส่ Business Value');
    else if (form.businessValue.trim().length < MIN_DETAIL_LEN) {
      errs.push(`Business Value สั้นเกินไป — ช่วยอธิบายคุณค่าทางธุรกิจให้ชัด (อย่างน้อย ${MIN_DETAIL_LEN} ตัวอักษร, ตอนนี้ ${form.businessValue.trim().length})`);
    }
    if (isWf) {
      const wn = form.workflowName.trim();
      if (!wn) errs.push('ใส่ Workflow Name');
      else if (wn.toLowerCase() === form.agentName.trim().toLowerCase()) errs.push('Workflow Name ต้องต่างจากชื่อ Starter skill');
      else if (lib.some((a) => String(a.agentName || '').trim().toLowerCase() === wn.toLowerCase())) errs.push('ชื่อ Workflow ซ้ำกับรายการที่มีอยู่แล้วใน library');
      if (form.skills.length < 1) errs.push('Workflow ต้องมี skill เพิ่มอีกอย่างน้อย 1 ตัวนอกจาก Starter skill');
    }
    if (hasPairedSkills) {
      const skErr = validateSkillRows(form.skills, allAgents);
      if (skErr) errs.push(skErr);
    }
    const dv = { permittedDomains: form.permittedDomains, prohibitedUses: form.prohibitedUses, tool: form.tool, requiredSkills: requiredSkillsValue, llm: form.llm };
    for (const f of DECL_FIELDS) if (!String(dv[f.key] ?? '').trim()) errs.push(`ใส่ ${f.label} (หรือติ๊ก "${f.none}")`);
    if (!form.owner.trim()) errs.push('ใส่ Owner team');
    else if (!isValidTeamName(form.owner)) errs.push('ชื่อ Owner team ต้องมีอย่างน้อย 2 ตัวอักษร');
    if (!form.reusable) errs.push('เลือก Reusable');
    if (form.reusable === 'Reusable with Conditions' && !form.reuseCondition.trim()) errs.push('ใส่ Reuse Conditions');
    if (form.hml && !form.humanJob.trim()) errs.push('ใส่ Human Job (เมื่อเปิด HML)');
    return errs;
  }
  const validate = () => collectErrors()[0] || '';

  // Validation failed → show the message AND take the user to that field
  // (shared standard: src/lib/formFocus.js).
  const ERROR_FIELDS = [
    ['Workflow Name', /Workflow Name|ชื่อ Workflow/],
    [isWf ? 'Starter Skill Name' : 'Agent / Skill Name', /^ใส่ชื่อ/],
    ['Description', /^(ใส่ )?Description/],
    ['Core Ability', /Core Ability/],
    ['Related Role', /Related Role/],
    ['Input', /^ใส่ Input/],
    ['Output', /^ใส่ Output/],
    ['Business Value', /Business Value/],
    ...DECL_FIELDS.map((f) => [f.label, new RegExp(`^ใส่ ${f.label} `)]),
    ['Owner team', /Owner team/],
    ['Reuse Conditions', /Reuse Conditions/],
    ['Reusable', /^เลือก Reusable/],
    ['Human Job', /Human Job/],
  ];
  // Which declaration field the current validation message is about (drives the red border).
  const declErr = DECL_FIELDS.find((f) => validationMsg.startsWith(`ใส่ ${f.label} `))?.key || '';
  // Flag every failing field (small red text above it); anything that matches no field stays in the banner.
  function reportErrors(errs) {
    const rows = errs.filter((e) => /^Skill #\d+/.test(e));
    const fieldErrs = errs.filter((e) => !rows.includes(e));
    const unmapped = showFieldErrors('.mbox.mform', fieldErrs, ERROR_FIELDS);
    setValidationMsg(unmapped[0] || rows[0] || '');
    if (rows.length && unmapped.length === fieldErrs.length) goToSkillRowError('.mbox.mform', rows[0]);   // nothing else to flag: go to the skill row
  }

  // Step 1 → 2: validate the form, then the screening assessment (pre-assessment).
  // The duplicate check only starts from the Assessment step (runCheck below).
  function goAssess() {
    const errs = collectErrors();
    if (errs.length) { reportErrors(errs); return; }
    setValidationMsg('');
    setAssessOpen(true);
    setTab('assess');
    startSuggest();
  }

  async function runCheck() {
    const errs = collectErrors();
    if (errs.length) { reportErrors(errs); return; }
    setValidationMsg('');

    const draft = {
      agentName: form.agentName.trim(),
      description: form.description.trim(),
      coreAbility: [...form.coreAbility],
      input: form.input.trim(),
      output: form.output.trim(),
      businessValue: form.businessValue.trim(),
    };
    // Skills run through the shared registry (same layer the chat agent will
    // call as tools). ctx carries the library + SDLC catalog.
    //
    // Two different libraries on purpose (2026-07-22 archive rules):
    //   dupCtx    — INCLUDES archived work, because "someone already built
    //               this and it was retired" is exactly what a new registrant
    //               needs to hear; hiding it invites rebuilding a dead end.
    //   activeCtx — EXCLUDES archived work, because a connection/integration
    //               suggestion has to point at something you can actually use.
    // Semantic arm for the duplicate check (2026-08-04). The rule scorer only
    // compares surface tokens, so a duplicate written in different words — or
    // in Thai when the original is in English — ranks far below the window and
    // the AI never sees it. Measured: a Thai-reworded duplicate of TC Writer
    // sat at #7 of 15. Embedding the draft lets search_library union in
    // semantic neighbours on top of the rule hits.
    //
    // Both calls are best-effort. If either fails the check still runs exactly
    // as it does today — a duplicate check that refuses to run is worse than
    // one that runs with fewer candidates.
    let vectors = null;
    let queryVector = null;
    try {
      const [vecSnap, embedded] = await Promise.all([
        getDocs(collection(db, 'agentVectors')),
        httpsCallable(getFunctions(undefined, 'asia-southeast1'), 'embedQuery')({
          text: [draft.agentName, draft.description, `input: ${draft.input}`, `output: ${draft.output}`,
            (draft.coreAbility || []).join(', '), draft.businessValue].join('. ').replace(/\s+/g, ' ').trim(),
        }),
      ]);
      vectors = new Map(vecSnap.docs.map((d) => [d.id, d.data()?.v]).filter(([, v]) => Array.isArray(v)));
      queryVector = embedded?.data?.v || null;
    } catch (e) {
      console.warn('semantic duplicate arm unavailable, using rule-based only:', e?.message || e);
    }

    const dupCtx = { library: allAgents.length ? allAgents : approvedAgents, processes, vectors, queryVector };
    const activeCtx = { library: approvedAgents, processes };
    // Top-15 nearest by raw rule score, NO threshold — so the AI always has
    // material even when surface-token similarity is low — plus semantic
    // neighbours unioned on top (never replacing the rule hits).
    const top = runSkill('search_library', { draft, limit: 15 }, dupCtx);
    // Deterministic directional connection scoring ("ต่อกับตัวนี้ได้").
    const connDraft = {
      agentName: draft.agentName,
      input: draft.input,
      output: draft.output,
      tool: form.tool.trim(),
      owner: form.owner.trim(),
      sdlcProcessMapping: [...form.sdlcProcessMapping],
    };
    const conns = runSkill('connection_suggest', { draft: connDraft, limit: 6 }, activeCtx);
    setRanked(top);
    setConnections(conns);
    setAiResult(null);
    setOverlapReason('');
    setTab('analysis');

    const candidates = top.map((m) => ({
      agentName: m.existing.agentName,
      description: m.existing.description || '',
      coreAbility: m.existing.coreAbility,
      useCase: agentUseCaseNames(m.existing).join(', '),
      // Reusability of the EXISTING item is a first-class signal for the AI:
      // a freely "Reusable" match is a strong "just use it" duplicate; a
      // "Non-reusable"/"Reusable with Conditions" match may leave room for a
      // new build precisely because the existing one can't be adopted as-is.
      reusable: m.existing.reusable || '',
      reuseCondition: m.existing.reuseCondition || '',
      input: (m.existing.input || '').slice(0, 300),
      output: (m.existing.output || '').slice(0, 300),
      // Archived matches are a WARNING, never a "use this instead": the AI is
      // told the item is retired (and why) so it can say "this was tried and
      // dropped because X" rather than pointing the user at something gone.
      archived: m.existing.archived === true,
      archiveReason: m.existing.archiveReason || '',
      ruleConfidence: Math.round(m.confidence),
      // How the library already files it (2026-09-29): team + placement, so
      // the AI stays consistent with the draft's team family.
      owner: m.existing.owner || '',
      approveArea: Array.isArray(m.existing.approveArea) ? m.existing.approveArea : [],
      category: Array.isArray(m.existing.category) ? m.existing.category : [],
    }));
    const connectionCandidates = conns.map((c) => ({
      agentName: c.target,
      direction: c.direction,
      type: c.type,
      // So the AI won't suggest a "Non-reusable" item as a shared sub-skill.
      reusable: agentByName(c.target)?.reusable || '',
      ruleConfidence: Math.round(c.confidence),
      reason: c.reason,
    }));
    const payload = {
      draft: {
        name: draft.agentName,
        type: form.type,
        scope: form.scope,
        description: draft.description,
        // Team — the server builds the team context from Firestore itself.
        owner: form.owner.trim(),
        ability: draft.coreAbility,
        input: draft.input,
        output: draft.output,
        businessValue: draft.businessValue,
        reusable: form.reusable,
        reuseCondition: form.reusable === 'Reusable with Conditions' ? form.reuseCondition.trim() : '',
      },
      candidates,
      connectionCandidates,
    };

    // Cache key = the exact payload. Same draft (→ same candidates/connections)
    // ⇒ same key ⇒ reuse the stored result instead of re-calling the LLM.
    const cacheKey = JSON.stringify(payload);
    const cached = analysisCacheRef.current.get(cacheKey);
    if (cached) {
      setAiResult(cached);
      return;
    }

    setAnalyzing(true);
    try {
      const fn = httpsCallable(getFunctions(undefined, 'asia-southeast1'), 'analyzeDuplicate');
      const { data } = await fn(payload);
      analysisCacheRef.current.set(cacheKey, data);
      setAiResult(data);
    } catch (e) {
      setAiResult({ error: e.message || 'AI analysis unavailable' });
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleSubmit() {
    setSubmitting(true);
    setSubmitError('');
    try {
      // Workflow skills: the main form IS the Starter skill (a plain Skill); the workflow doc wraps it below.
      const { aiAgent, skillMd } = typeFlags(isWf ? 'Skill' : form.type);
      const workflowName = form.workflowName.trim();
      const isExternal = form.scope === 'External';
      const agentName = form.agentName.trim();
      const createdBy = user?.uid || '';
      // Submitter's own email is always included, deduped against whoever
      // else was picked in the Creator/Team member field (case-insensitive —
      // Google emails aren't case-sensitive in practice).
      const creatorEmails = [
        ...new Map(
          [...form.creatorPicks.map((p) => p.email), user?.email || '']
            .filter(Boolean)
            .map((e) => [e.toLowerCase(), e])
        ).values(),
      ];
      // `creator` (display) must list ALL creators, not just the submitter, so
      // the card/detail show the whole team (2026-07-xx fix). Submitter's name
      // first, then each picked member's display name, deduped.
      const creator = [
        ...new Map(
          [
            { name: user?.displayName || user?.email || '', email: (user?.email || '').toLowerCase() },
            ...form.creatorPicks.map((p) => ({ name: p.name || p.email, email: (p.email || '').toLowerCase() })),
          ]
            .filter((p) => p.name)
            .map((p) => [p.email || p.name, p.name])
        ).values(),
      ].join(', ');

      // Fields the paired sub-skills inherit verbatim from the parent Agent.
      const inheritedFromAgent = {
        owner: form.owner.trim(),
        tool: form.tool.trim(),
        llm: form.llm.trim(),
        permittedDomains: form.permittedDomains.trim(),
        prohibitedUses: form.prohibitedUses.trim(),
        requiredSkills: requiredSkillsValue.trim(),
        dataPrivacy: form.dataPrivacy.trim(),
        businessValue: form.businessValue.trim(),
        // Array since 2026-08-17: 1 discipline + optionally 1 product. It used
        // to be hard-wrapped into a single element, which is half of why no
        // agent ever carried a product category — the other half being that
        // the prompt never told the model products were in the list at all.
        // Still accepts a bare string so a response from the previous
        // Functions deploy keeps working during rollout. Server already
        // validated every value against /config/schema.category.
        // A product team's items always carry that product (NEXT, เป๋าตัง…), whatever the AI chose.
        category: withTeamCategory(Array.isArray(aiResult?.suggested_category)
          ? aiResult.suggested_category
          : (aiResult?.suggested_category ? [aiResult.suggested_category] : []), form.owner),
        // Server-side validated against /config/schema.approveArea, so this is
        // safe to store directly. Empty is fine — agentApproveAreas() then
        // falls back to process/category/role rather than leaving the entry
        // unroutable, which is the failure mode this field exists to prevent.
        // 2026-10-01: a category that routes to several areas (Resource
        // Planning → Resource Management + Delivery Management) gets all of
        // them — the AI picks one, and the stored value is final (layer 1).
        // 2026-12-22: an item whose owner is a Talent team always carries Talent FIRST (only a Tech Coach decides it).
        approveArea: ((list) => (isTalentTeamName(form.owner) ? withTalentArea(list) : list))([...new Set([
          ...(Array.isArray(aiResult?.suggested_approve_area) ? aiResult.suggested_approve_area : []),
          ...[].concat(aiResult?.suggested_category || [])
            .filter(isMultiAreaCategory)
            .flatMap((c) => categoryAreas(c, schema?.categoryAreaMap)),
        ])]),
      };

      // Resolve the AI suggestion to a real approved Agent (by exact name)
      // only for a Skill the submitter chose to request a link for.
      const linkTarget = (form.type === 'Skill' && requestLink && aiResult?.suggested_matching_agent)
        ? (approvedAgents || []).find((a) => a.agentName === aiResult.suggested_matching_agent && getType(a) === 'agent') || null
        : null;

      const mainDoc = {
        agentName,
        description: form.description.trim(),
        aiAgent,
        skillMd,
        owner: inheritedFromAgent.owner,
        coreAbility: [...form.coreAbility],
        relatedRole: [...form.relatedRole],
        customerFacing: isExternal,
        internalUse: !isExternal,
        // Auto-flag internal implementation entries at submit time (2026-08-11)
        // instead of waiting for someone to remember to run flag-internal.cjs.
        // Rule imported from src/lib/internalTool.js — the SAME module that
        // script now loads, so the two can't drift. Demotes the entry in chat
        // search ranking and routes its approver area; it does not hide it.
        internalTool: isInternalToolName(agentName),
        reusable: form.reusable,
        reuseCondition: form.reusable === 'Reusable with Conditions' ? form.reuseCondition.trim() : '',
        hml: form.hml,
        humanJob: form.hml ? form.humanJob.trim() : '',
        externalSource: form.type === 'Skill' && form.externalSource,
        tool: inheritedFromAgent.tool,
        llm: inheritedFromAgent.llm,
        permittedDomains: inheritedFromAgent.permittedDomains,
        prohibitedUses: inheritedFromAgent.prohibitedUses,
        requiredSkills: inheritedFromAgent.requiredSkills,
        dataPrivacy: inheritedFromAgent.dataPrivacy,
        // Sanitised on the way IN as well as at render time — a hostile scheme
        // should never reach Firestore, so no future reader has to remember to
        // re-check it. NOT inherited by sub-skills: each has its own location.
        // 2026-08-11: no longer blanked for External. Scope (who consumes the
        // agent) is independent of which SDLC process it performs — a
        // customer-facing agent can still be built through, and tracked
        // against, a real process. Same change as EditAgentModal's Write 2.
        sdlcStage: [...form.sdlcStage],
        sdlcProcessMapping: [...form.sdlcProcessMapping],
        useCase: [...form.useCase],
        // Category (2026-08 sidebar shortcuts): AI-assigned at submit time,
        // never hand-typed. suggested_category is always the closest existing
        // /config/schema.category value (fallback), even when the AI also
        // proposes a brand-new one below — so this agent is never left
        // uncategorized while a proposal awaits admin approval.
        category: inheritedFromAgent.category,
        // 2026-09-28 fix: computed since 2026-08-10 but never written, so every
        // new submission had no stored area (server-side routing reads only this).
        approveArea: inheritedFromAgent.approveArea,
        input: form.input.trim(),
        output: form.output.trim(),
        compatibleAgents: form.type === 'Skill' ? form.compatibleAgents : [],
        businessValue: inheritedFromAgent.businessValue,
        // 2026-09-30: the AI's suggested parent is NO LONGER written here —
        // that silent write is how skills got linked to other teams' agents.
        // A Skill with a suggestion carries it as a pending link request,
        // confirmed in the Pending queue (functions/linkRules.js).
        // Workflow skills: the Starter points at its workflow by name (approval cascade); otherwise empty.
        matchingAgent: isWf ? workflowName : '',
        ...(linkTarget ? { linkSuggestion: { agentId: linkTarget.id, agentName: linkTarget.agentName, status: 'pending', source: 'ai' } } : {}),
        // Snapshot of the duplicate-check result at submit time, so the
        // Pending Approval queue can show reviewers the same risk signal
        // without re-running the check.
        analysisResult: aiResult && !aiResult.error
          ? {
              overallRisk: aiResult.overall_risk || 'low',
              summary: aiResult.summary || '',
              maxConfidence: maxAiConfidence,
              // Approver-routing flags (7th grill-me): surface the overlap breadth
              // signal in the pending queue so a human can gate what the AI only warns on.
              overlapAgents: aiStats?.overlapAgents ?? 0,
              breadthFlag,
              ...(needsReason ? { overlapJustification: overlapReason.trim(), overlapWith: dupBlock.candidate?.agentName || '', overlapConfidence: dupBlock.candidate?.confidence ?? null } : {}),
              ...(needsChoice && versionChoice === 'new' ? { sameTeamOverlap: { agentId: sameTeamAgent?.id || '', name: dupBlock.sameTeamCandidate?.agentName || '', confidence: dupBlock.sameTeamCandidate?.confidence ?? null } } : {}),
              // Why this area/category (esp. when it departs from the team's usual).
              approveAreaReason: aiResult.approve_area_reason || '',
              categoryReason: aiResult.category_reason || '',
            }
          : null,
        screening: { ...buildScreening(screeningConfig, screeningAnswers), preAt: serverTimestamp() },
        // SDLC suggestion shown in the Assessment step (parent doc only). A suggestion that was
        // ignored is stored with accepted:false.
        ...(sgs.status === 'ready' && sgs.suggestion ? (() => {
          const pl = suggestionPayload(sgs.suggestion, sgs.choice === 'use');
          if (pl.sdlcNotApplicable) pl.sdlcNotApplicable = { ...pl.sdlcNotApplicable, by: user?.email || '', at: serverTimestamp() };
          return pl;
        })() : {}),
        developmentPhase: 'To Do',
        devProgress: 0,
        phaseSince: serverTimestamp(),
        progressUpdatedAt: serverTimestamp(),
        deploymentStatus: 'none',
        launchDate: null,
        approvalStatus: 'pending',
        approvedBy: '',
        creator,
        creatorEmails,
        createdBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const agentRef = await addDoc(collection(db, 'agents'), mainDoc);
      // One assessment record per registration (for a workflow: on its Starter skill). Never blocks the submit.
      addDoc(collection(db, 'assessments'), {
        ...assessmentRecord({ ...mainDoc, id: agentRef.id }, 'pre', screeningAnswers, createdBy),
        createdAt: serverTimestamp(),
      }).catch((e) => console.warn('assessment record not saved:', e?.message || e));

      // ── Category proposal (2026-08): the AI decided no existing shortcut
      // fits well. Best-effort, never blocks submission — the agent already
      // has its fallback category from suggested_category above, so a failure
      // here just means the new-category suggestion is lost, not the agent.
      if (aiResult?.proposed_new_category?.name) {
        try {
          await addDoc(collection(db, 'categoryProposals'), {
            name: aiResult.proposed_new_category.name,
            reason: aiResult.proposed_new_category.reason || '',
            agentId: agentRef.id,
            agentName,
            // MUST stay a single string — CategoryApprovalPanel feeds it to
            // arrayRemove() to swap the placeholder off the agent once the
            // proposed category is approved. suggested_category became an
            // array on 2026-08-17, so take the DISCIPLINE (always element 0
            // after server-side normalisation): a proposed new category
            // replaces the discipline it stood in for, never the product tag.
            fallbackCategory: (Array.isArray(aiResult.suggested_category)
              ? aiResult.suggested_category[0]
              : aiResult.suggested_category) || null,
            status: 'pending',
            createdBy,
            createdAt: serverTimestamp(),
          });
        } catch { /* proposal is groundwork, never fatal to the submission */ }
      }

      // ── Knowledge base: persist the FULL analysis, but only at submit time
      // (never for an un-submitted draft), and skip if a near-identical draft
      // was already recorded (rule-based similarity ≥ KB_DEDUP_THRESHOLD) so we
      // don't pile up redundant entries. Best-effort: a KB failure must not
      // block the submission itself. Doc id = the agent's id (1:1), so the
      // approve/reject step can attach the human outcome later.
      if (aiResult && !aiResult.error) {
        try {
          const kbDraft = {
            agentName, description: form.description.trim(), coreAbility: [...form.coreAbility],
            input: form.input.trim(), output: form.output.trim(), businessValue: inheritedFromAgent.businessValue,
          };
          const existing = await getDocs(collection(db, 'analysisRuns'));
          const isDup = existing.docs.some((d) => {
            const prev = d.data()?.draft;
            return prev && scoreDraftAgainst(kbDraft, prev).confidence >= KB_DEDUP_THRESHOLD;
          });
          if (!isDup) {
            await setDoc(doc(db, 'analysisRuns', agentRef.id), {
              agentId: agentRef.id,
              agentName,
              draft: kbDraft,
              result: {
                overall_risk: aiResult.overall_risk || 'low',
                summary: aiResult.summary || '',
                candidates: aiResult.candidates || [],
                integration_suggestions: aiResult.integration_suggestions || [],
                suggested_matching_agent: aiResult.suggested_matching_agent || null,
                suggested_ability: aiResult.suggested_ability || null,
                suggested_approve_area: aiResult.suggested_approve_area || [],
                approve_area_reason: aiResult.approve_area_reason || '',
                category_reason: aiResult.category_reason || '',
              },
              outcome: 'pending',   // ← becomes approved/rejected when a reviewer acts
              createdBy,
              createdAt: serverTimestamp(),
            });
          }
        } catch { /* KB is groundwork, never fatal to the submission */ }
      }

      // Agent+Skill → each paired skill becomes its OWN pending Skill doc,
      // linked back to the parent Agent via matchingAgent. Skills carry their
      // own scope/ability/role/input/output/reusable/HML; everything else is
      // inherited from the Agent above. They are NOT individually dup-checked
      // (analysisResult null) — only the parent Agent was analyzed.
      const childIds = [];
      if (hasPairedSkills) {
        for (const s of form.skills) {
          // An EXISTING library skill is only LINKED — never re-created and
          // never rewritten. It belongs to whoever registered it and may be a
          // child of other agents too.
          if (s.link?.mode === 'existing') { childIds.push(s.link.id); continue; }
          const sName = s.link.name.trim();
          const sExternal = s.scope === 'External';
          const skillRef = await addDoc(collection(db, 'agents'), {
            agentName: sName,
            description: s.description.trim(),
            aiAgent: false,
            skillMd: true,
            owner: inheritedFromAgent.owner,
            coreAbility: [...s.ability],
            relatedRole: [...s.relatedRole],
            customerFacing: sExternal,
            internalUse: !sExternal,
            // Same auto-flag as the parent Agent above — a paired sub-skill
            // named e.g. "3.safety.md" must be caught too.
            internalTool: isInternalToolName(sName),
            reusable: s.reusable,
            reuseCondition: s.reusable === 'Reusable with Conditions' ? s.reuseCondition.trim() : '',
            hml: s.hml,
            humanJob: s.hml ? s.humanJob.trim() : '',
            externalSource: !!s.externalSource,
            tool: inheritedFromAgent.tool,
            llm: inheritedFromAgent.llm,
            permittedDomains: inheritedFromAgent.permittedDomains,
            prohibitedUses: inheritedFromAgent.prohibitedUses,
            requiredSkills: inheritedFromAgent.requiredSkills,
            dataPrivacy: inheritedFromAgent.dataPrivacy,
            // SDLC context inherited from the Agent (blanked when the skill
            // itself is customer-facing, mirroring the Agent rule).
            sdlcStage: [...form.sdlcStage],
            sdlcProcessMapping: [...form.sdlcProcessMapping],
            useCase: [...form.useCase],
            category: inheritedFromAgent.category,
            approveArea: inheritedFromAgent.approveArea,
            input: s.input.trim(),
            output: s.output.trim(),
            businessValue: inheritedFromAgent.businessValue,
            matchingAgent: isWf ? workflowName : agentName,   // ← link to parent Agent / workflow
            analysisResult: null,
            screening: { ...buildScreening(screeningConfig, screeningAnswers), preAt: serverTimestamp() },
            developmentPhase: 'To Do',
            devProgress: 0,
            phaseSince: serverTimestamp(),
            progressUpdatedAt: serverTimestamp(),
            deploymentStatus: 'none',
            launchDate: null,
            approvalStatus: 'pending',
            approvedBy: '',
            creator,
            creatorEmails,
            createdBy,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          childIds.push(skillRef.id);
          reindexAgent(skillRef.id);
        }
      }

      // Explicit doc-ID link on the PARENT. matchingAgent (a name) still ties
      // new skills back for legacy readers, but only this survives a rename
      // and only this works across submitters (CLAUDE.md §25).
      // Workflow skills: wrap the Starter + members in the workflow doc (members in step order,
      // Starter first); the Starter itself never carries childSkillIds.
      let workflowId = null;
      if (isWf) {
        const wfRef = await addDoc(collection(db, 'agents'), buildWorkflowDoc(mainDoc, workflowName, agentRef.id, childIds, { internalTool: isInternalToolName(workflowName) }));
        workflowId = wfRef.id;
        reindexAgent(wfRef.id);
      } else if (childIds.length) {
        await updateDoc(doc(db, 'agents', agentRef.id), { childSkillIds: childIds, updatedAt: serverTimestamp() });
      }

      // Index the new entries so the very next duplicate check and the chat can
      // both see them semantically. Fire-and-forget — a submit must never fail
      // because the search index is unavailable.
      reindexAgent(agentRef.id);
      // One email for the whole submission — the parent agent. Sub-skills are
      // filed as separate docs but reviewed as a package, and the notifier
      // skips anything carrying matchingAgent for exactly that reason.
      notifyEvent('agent.pending', { agentId: workflowId || agentRef.id });
      if (linkTarget) notifyEvent('link.requested', { agentId: agentRef.id });

      // Analysis is now committed to the KB — drop the transient session cache
      // so nothing lingers post-submit (per the "clear cache after submit" rule).
      analysisCacheRef.current.clear();

      // Grow-only: a freshly-typed team name that isn't in the canonical list
      // yet joins it, same self-service pattern as Related Role. Fire-and-
      // forget — the agent is already saved; this only affects future
      // dropdowns and must never block or fail the submission.
      onAddTeam?.([form.owner.trim()].filter(Boolean));
      onClose();
    } catch (e) {
      setSubmitError(e.message || 'บันทึกไม่สำเร็จ — โปรดลองอีกครั้ง');
    } finally {
      setSubmitting(false);
    }
  }

  const aiCandidates = aiResult && !aiResult.error ? (aiResult.candidates || []) : null;
  // Fallback list when AI is unavailable: rule-based matches >= medium risk.
  const fallbackMatches = (ranked || []).filter((m) => m.confidence >= 40);
  const analysisCount = aiCandidates ? aiCandidates.length : fallbackMatches.length;
  const ruleScoreFor = (name) => {
    const hit = (ranked || []).find((m) => m.existing.agentName === name);
    return hit ? Math.round(hit.confidence) : null;
  };
  const agentByName = (name) => approvedAgents.find((a) => a.agentName === name) || null;
  const reusableFor = (name) => agentByName(name)?.reusable || '';
  const REUSE_COLOR = { Reusable: 'var(--ok)', 'Reusable with Conditions': 'var(--warn)', 'Non-reusable': 'var(--late)' };

  // Aggregate stats over the AI's own confidences — so the overall verdict is
  // legible ("where does the 85% come from?") instead of a lone scary number.
  const aiStats = (() => {
    if (!aiCandidates?.length) return null;
    const confs = aiCandidates.map((c) => c.confidence);
    const max = Math.max(...confs);
    const avg = Math.round(confs.reduce((s, v) => s + v, 0) / confs.length);
    const top = aiCandidates.find((c) => c.confidence === max) || null;
    const dupCount = aiCandidates.filter((c) => c.verdict === 'clear_duplicate').length;
    const overlapCount = aiCandidates.filter((c) => c.verdict === 'likely_overlap').length;
    // Breadth: how many existing agents this draft overlaps at all (partial or
    // full). Deterministic backstop to the prompt's own breadth rule (2c).
    const overlapAgents = aiCandidates.filter(
      (c) => c.verdict === 'clear_duplicate' || c.verdict === 'likely_overlap'
    ).length;
    return { count: aiCandidates.length, max, avg, top, dupCount, overlapCount, overlapAgents };
  })();

  // Block rule lives in src/lib/dupBlock.js (2026-11-26): high overall risk, or any
  // candidate >= 80% similar. Archived candidates only warn.
  const archivedNames = new Map((allAgents || []).map((a) => [String(a.agentName || '').trim().toLowerCase(), a.archived === true]));
  const dupBlock = duplicateBlock(aiResult, (n) => archivedNames.get(String(n || '').trim().toLowerCase()) === true, {
    sameTeam: (c) => isSameTeamCandidate(c, { owner: form.owner, email: user?.email }, allAgents),
  });
  const blockingCandidate = dupBlock.candidate;
  const blockedByHardLimit = dupBlock.blocked;
  const needsChoice = dupBlock.needsVersionChoice && !blockedByHardLimit;
  const versionMode = needsChoice && versionChoice === 'version';
  const choiceMissing = needsChoice && versionChoice === null;
  const needsReason = dupBlock.needsJustification || (needsChoice && versionChoice === 'new');
  const sameTeamAgent = needsChoice
    ? (allAgents || []).find((a) => String(a.agentName || '').trim().toLowerCase() === String(dupBlock.sameTeamCandidate?.agentName || '').trim().toLowerCase())
    : null;
  const reasonMissing = needsReason && overlapReason.trim().length < MIN_JUSTIFICATION;
  const maxAiConfidence = aiStats?.max ?? 0;
  const preAssess = preGate(screeningConfig, screeningAnswers);
  const reqStatus = requiredFieldStatus({ ...form, requiredSkills: requiredSkillsValue }, isWf);
  // "Kitchen-sink" breadth flag — deterministic, doesn't depend on the AI
  // getting overall_risk right. Warns and is stamped on the stored analysis so
  // the approver sees it in the pending queue.
  const breadthFlag = (aiStats?.overlapAgents ?? 0) >= BREADTH_OVERLAP_COUNT;

  // Closing the modal abandons whatever draft/analysis was in progress —
  // drop the session cache here too, not just after a real submit.
  function handleClose() {
    analysisCacheRef.current.clear();
    onClose();
  }

  // Only ✕ / Cancel / Escape close this form, with a discard prompt if
  // anything changed (2026-09-30) — a stray backdrop click used to wipe it.
  const { requestClose, arm, confirmDialog } = useCloseGuard([form, requestLink], handleClose);

  return (
    <div className="mov open">
      <div className="mbox wide mform" style={{ padding: 0 }} onPointerDownCapture={arm} onKeyDownCapture={arm}>
        <button className="mclose" onClick={requestClose} style={{ zIndex: 1 }}>✕</button>

        {/* V7: the same two tabs, presented as a 2-step header. Step 2 stays
            locked until an analysis exists (ranked !== null), as before. */}
        <div className="v7-steps" role="tablist" aria-label="Registration steps">
          <button
            role="tab"
            aria-selected={tab === 'form'}
            className={`v7-step ${tab === 'form' ? 'active' : ''} ${ranked !== null ? 'done' : ''}`}
            onClick={() => setTab('form')}
          >
            <span className="v7-step-n">{ranked !== null && tab !== 'form' ? '✓' : '1'}</span>
            Fill in details
          </button>
          <span className="v7-step-line" aria-hidden="true" />
          <button
            role="tab"
            aria-selected={tab === 'assess'}
            aria-disabled={!assessOpen}
            className={`v7-step ${tab === 'assess' ? 'active' : ''} ${!assessOpen ? 'locked' : ''} ${ranked !== null ? 'done' : ''}`}
            onClick={() => assessOpen && setTab('assess')}
          >
            <span className="v7-step-n">{ranked !== null && tab !== 'assess' ? '✓' : '2'}</span>
            Assessment
          </button>
          <span className="v7-step-line" aria-hidden="true" />
          <button
            role="tab"
            aria-selected={tab === 'analysis'}
            aria-disabled={ranked === null}
            className={`v7-step ${tab === 'analysis' ? 'active' : ''} ${ranked === null ? 'locked' : ''}`}
            onClick={() => ranked !== null && setTab('analysis')}
          >
            <span className="v7-step-n">3</span>
            Analysis {ranked !== null ? `(${analysisCount})` : ''}
          </button>
        </div>

        {tab === 'form' && (
          <div className="tab-panel">
            <div className="m-head">
              <div className="m-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
              </div>
              <div>
                <h2 className="mtitle">Register a new Agent / Skill</h2>
                <p>AI checks for duplicates before you submit</p>
              </div>
            </div>

            {validationMsg && (
              <div className="msg error"><span className="dot" style={{ background: '#ea4335' }} />{validationMsg}</div>
            )}

            <div className="fsec"><div className="fsec-h"><h4>What are you registering?</h4></div></div>
            <div className="ftype" role="radiogroup" aria-label="Type">
              {[['Agent', 'ทำงานเองหลายขั้นตอน'], ['Skill', 'ความสามารถเดี่ยว'], ['Agent+Skill', 'Agent ที่เรียก skill'], [WORKFLOW, 'Starter + skill ต่อกัน']].map(([t, hint]) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={form.type === t}
                  className={`ftype-card${form.type === t ? ' on' : ''}`}
                  onClick={() => setForm((f) => ({
                    ...f,
                    type: t,
                    // The first skill row exists the moment a paired type is selected.
                    skills: (t === 'Agent+Skill' || t === WORKFLOW) && f.skills.length === 0 ? [emptySkill()] : f.skills,
                  }))}
                >
                  <b>{t}</b><small>{hint}</small>
                </button>
              ))}
            </div>
            <div style={{ height: 14 }} />

            {isWf && (
              <div className="fg">
                <label>Workflow Name <span className="req">*</span><Hint text="ชื่อ workflow ที่ครอบ Starter skill นี้ (ข้อมูลในฟอร์มด้านล่างคือของ Starter skill)" /></label>
                <input value={form.workflowName} onChange={(e) => setField('workflowName', e.target.value)} placeholder="เช่น Release Note Pipeline" />
              </div>
            )}

            <div className="fg">
              <label>{isWf ? 'Starter Skill Name' : 'Agent / Skill Name'} <span className="req">*</span></label>
              <input value={form.agentName} onChange={(e) => setField('agentName', e.target.value)} placeholder="เช่น Epic Writer v2" />
            </div>

            <div className="fg">
              <label>Scope <span className="req">*</span></label>
              <div className="toggle2" role="radiogroup" aria-label="Scope">
                {[['Internal', 'Internal Use'], ['External', 'Customer Facing']].map(([v, lbl]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={form.scope === v}
                    className={form.scope === v ? 'sel' : ''}
                    onClick={() => setField('scope', v)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="fhelp">{SCOPE_HELP}</div>
            </div>

            {form.type === 'Skill' && (
              <div className="fg">
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                  <input type="checkbox" checked={form.externalSource} onChange={(e) => setField('externalSource', e.target.checked)} />
                  External Source
                </label>
                <div style={{ fontSize: 11.5, color: 'var(--mu)', marginTop: 2 }}>Skill ที่นำมาจากภายนอกองค์กร (ไม่ได้พัฒนาเอง)</div>
              </div>
            )}

            {form.type === 'Skill' && !form.externalSource && (
              <div className="fg">
                <label>Compatible Agents <span style={{ fontWeight: 400, color: 'var(--mu)' }}>(optional)</span></label>
                <AgentMultiSelect
                  label="Select compatible agents…"
                  agents={approvedAgents}
                  selected={new Set(form.compatibleAgents)}
                  onChange={(s) => setField('compatibleAgents', [...s])}
                />
              </div>
            )}

            <div className="fsec"><div className="fsec-h"><h4>What it does</h4><span>ใช้ตรวจความซ้ำและแสดงในไลบรารี</span></div></div>
            <div className="fg">
              <label>Description <span className="req">*</span></label>
              <textarea rows={3} value={form.description} onChange={(e) => setField('description', e.target.value)} placeholder="อธิบายว่า Agent/Skill นี้ทำอะไร" />
            </div>

            <div className="grid2">
              <div className="fg">
                <label>Core Ability <span className="req">*</span></label>
                <MultiSelect label="Select ability…" options={abilityOptions} selected={form.coreAbility} onChange={(s) => setField('coreAbility', s)} />
              </div>
              <div className="fg">
                <label>Related Role <span className="req">*</span></label>
                <TagMultiSelect label="Select role…" options={roleOptions} selected={form.relatedRole} onChange={(s) => setField('relatedRole', s)} onAddNew={onAddRelatedRole} />
              </div>
            </div>

            <div className="grid2">
              <div className="fg">
                <label>Input <span className="req">*</span></label>
                <textarea rows={2} value={form.input} onChange={(e) => setField('input', e.target.value)} placeholder="ข้อมูลที่ Agent/Skill รับ" />
              </div>
              <div className="fg">
                <label>Output <span className="req">*</span></label>
                <textarea rows={2} value={form.output} onChange={(e) => setField('output', e.target.value)} placeholder="ผลลัพธ์ที่สร้าง" />
              </div>
            </div>

            <div className="fsec"><div className="fsec-h"><h4>Scope of use</h4><span>ประกาศขอบเขตตามแบบคัดกรองของธนาคาร</span></div></div>
            <div className="grid2">
              <DeclField field={DECL_FIELDS[0]} value={form.permittedDomains} onChange={(v) => setField('permittedDomains', v)} error={declErr === 'permittedDomains'} />
              <DeclField field={DECL_FIELDS[1]} value={form.prohibitedUses} onChange={(v) => setField('prohibitedUses', v)} error={declErr === 'prohibitedUses'} />
            </div>

            <div className="fg">
              <label>Business Value <span className="req">*</span></label>
              <textarea rows={2} value={form.businessValue} onChange={(e) => setField('businessValue', e.target.value)} placeholder="คุณค่าทางธุรกิจ" />
            </div>

            {/* Owner + Creator/Team member — half width each */}
            <div className="fsec"><div className="fsec-h"><h4>Ownership & reuse</h4></div></div>
            <div className="grid2">
              <div className="fg">
                <label>Owner team <span className="req">*</span></label>
                <ComboInput value={form.owner} onChange={(v) => setField('owner', v)} options={ownerOptions} placeholder="เช่น Wolfy" />
              </div>
              <div className="fg">
                <label>Creator / Team member <Hint text="รายชื่อสมาชิกในทีม หรือผู้ติดต่อหลัก" /></label>
                <CreatorPicker
                  selected={form.creatorPicks}
                  onChange={(v) => setField('creatorPicks', v)}
                  placeholder="พิมพ์ชื่อหรืออีเมล…"
                />
              </div>
            </div>

            {/* Reusable group */}
            <div className="grid2">
              <div className="fg">
                <label>Reusable <span className="req">*</span></label>
                <ComboInput value={form.reusable} onChange={(v) => setField('reusable', v)} options={REUSABLE_OPTIONS} placeholder="— เลือก —" readOnly />
              </div>
              {form.reusable === 'Reusable with Conditions' && (
                <div className="fg">
                  <label>Reuse Conditions <span className="req">*</span></label>
                  <input value={form.reuseCondition} onChange={(e) => setField('reuseCondition', e.target.value)} placeholder="เงื่อนไขในการนำกลับมาใช้" />
                </div>
              )}
            </div>

            {/* HML group — Human Job stacked directly under the toggle */}
            <div className="fg">
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                <input type="checkbox" checked={form.hml} onChange={(e) => setField('hml', e.target.checked)} />
                HML (Human-in-the-Loop)
              </label>
            </div>
            {form.hml && (
              <div className="fg">
                <label>Human Job <span className="req">*</span></label>
                <input value={form.humanJob} onChange={(e) => setField('humanJob', e.target.value)} placeholder="หน้าที่ของ Human ใน loop" />
              </div>
            )}

            {/* Endpoint input removed 2026-08-19. A new entry has nowhere to
                point yet, and the location is now captured at the moment it
                matters — the transition to 100% (markAgentReady), which
                refuses to let an agent be declared Ready-to-Use without one. */}

            {/* SDLC group — shown regardless of Scope (2026-08-11). It used to
                be Internal-only, which meant a customer-facing submission
                could never record which SDLC process it belongs to, and any
                SDLC values already filled in were discarded on submit if the
                user later switched Scope to External. Scope and SDLC
                participation are independent. */}
            <>
                <div className="grid2">
                  <div className="fg">
                    <label>SDLC Stage</label>
                    <MultiSelect label="Select SDLC stage…" options={stageOptions} selected={form.sdlcStage} onChange={(s) => setField('sdlcStage', s)} />
                  </div>
                  <div className="fg">
                    <label>SDLC Process Mapping</label>
                    {form.sdlcStage.size === 0 ? (
                      <div style={{ fontSize: 11, color: 'var(--mu)', padding: '8px 0' }}>เลือก SDLC Stage ก่อน เพื่อดูรายการ Process ที่ผูกกับ Stage นั้น</div>
                    ) : (
                      <MultiSelect label="Select process…" options={processOptions} selected={form.sdlcProcessMapping} onChange={(s) => setField('sdlcProcessMapping', s)} />
                    )}
                  </div>
                </div>
                <div className="fg">
                  <label>Use Case</label>
                  {form.sdlcProcessMapping.size === 0 ? (
                    <div style={{ fontSize: 11, color: 'var(--mu)', padding: '8px 0' }}>เลือก SDLC Process Mapping ก่อน เพื่อดูรายการ Use Case ที่ผูกกับ Process นั้น</div>
                  ) : (
                    <MultiSelect label="Select use case…" options={useCaseOptions} selected={form.useCase} onChange={(s) => setField('useCase', s)} />
                  )}
                </div>
            </>

            {/* Declaration (bank screening D1–D6): purpose = Description above; Domains + Prohibited Uses sit before Business Value; the rest below */}
            <div className="fsec"><div className="fsec-h"><h4>Tools & dependencies</h4></div></div>
            <div className="grid2">
              <DeclField field={DECL_FIELDS[2]} value={form.tool} onChange={(v) => setField('tool', v)} error={declErr === 'tool'} />
              <DeclField field={DECL_FIELDS[4]} value={form.llm} onChange={(v) => setField('llm', v)} error={declErr === 'llm'} />
            </div>
            {isWf ? (
              <DeclField field={DECL_FIELDS[3]} value={requiredSkillsValue} onChange={() => {}} readOnly hint="เติมอัตโนมัติจาก Starter skill และ skill ที่เพิ่ม" placeholder="เติมอัตโนมัติจาก skill ใน workflow" />
            ) : (
              <DeclField field={DECL_FIELDS[3]} value={form.requiredSkills} onChange={(v) => setField('requiredSkills', v)} error={declErr === 'requiredSkills'} />
            )}

            <div className="fg">
              <label>Data Privacy</label>
              <input value={form.dataPrivacy} onChange={(e) => setField('dataPrivacy', e.target.value)} placeholder="เช่น PDPA, PII Masking" />
            </div>

            {/* ── Paired sub-skills (Agent+Skill, Workflow skills) ── */}
            {hasPairedSkills && (
              <div style={{ marginTop: 6, padding: '12px 14px', border: '1px solid var(--bd-soft)', borderRadius: 'var(--r-md)', background: 'var(--sf2)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{isWf ? 'Additional Skills' : 'Cascade Skills'}</div>
                  <button type="button" className="btn btn-secondary v7-btn-compact" onClick={addSkill}>+ Add Skill</button>
                </div>

                {form.skills.map((s, idx) => (
                  <SkillRow
                    key={s._id}
                    skill={s}
                    index={idx}
                    onField={(k, v) => setSkillField(s._id, k, v)}
                    onRemove={() => removeSkill(s._id)}
                    canRemove={form.skills.length > 1}
                    label={isWf ? `Skill #${idx + 2}` : undefined}
                    allAgents={allAgents.length ? allAgents : approvedAgents}
                    excludeIds={[
                      ...form.skills.filter((x) => x._id !== s._id && x.link?.mode === 'existing').map((x) => x.link.id),
                      // One workflow per skill: anything already in a workflow/paired under an Agent is not offered.
                      ...(isWf ? workflowTakenIds : []),
                    ]}
                    abilityOptions={abilityOptions}
                    roleOptions={roleOptions}
                    onAddRelatedRole={onAddRelatedRole}
                  />
                ))}
              </div>
            )}

            <div className="fsticky">
              <span className="fmeta">Required fields: {reqStatus.done} of {reqStatus.total}</span>
              <div className="fbtns">
                <button className="btn btn-secondary" onClick={() => { setForm(EMPTY_FORM); setScreeningAnswers({}); setAssessLocked(false); setAssessOpen(false); analysisCacheRef.current.clear(); }}>Clear</button>
                <button className="btn btn-primary" onClick={goAssess}>Next: Assessment →</button>
              </div>
            </div>
          </div>
        )}

        {tab === 'assess' && (
          <div className="tab-panel">
            <div className="m-head">
              <div>
                <h2 className="mtitle">Pre-assessment</h2>
                <div className="msub">ตอบแบบประเมินก่อนตรวจความซ้ำซ้อน</div>
              </div>
            </div>
            <SdlcSuggestPanel
              state={sgs.status === 'ready' ? {
                ...sgs,
                currentHasProcess: form.sdlcProcessMapping.size > 0,
                suggestion: { ...sgs.suggestion, processes: (sgs.suggestion?.processes || []).map((p) => ({ ...p, name: sgsCatalog.processes.get(p.id)?.name, stage: sgsCatalog.processes.get(p.id)?.stage })) },
              } : sgs}
              onUse={() => {
                const nf = applySuggestionToForm(form, sgs.suggestion, sgsCatalog);
                if (!nf) return;   // nothing resolvable: do not mark accepted
                setForm(nf); sgsChoose('use');
              }}
              onKeep={() => sgsChoose('keep')}
            />
            <ScreeningQuestions
              config={screeningConfig}
              questionIds={questionsFor(screeningConfig, 'pre').map((q) => q.id)}
              answers={screeningAnswers}
              blockKey="blocksPre"
              locked={assessLocked}
              onChange={(code, v) => setScreeningAnswers((prev) => ({ ...prev, [code]: v }))}
            />
            <div className="btn-group" style={{ marginTop: 14 }}>
              <button className="btn btn-secondary" onClick={() => setTab('form')}>← Back to Form</button>
              <button
                className="btn btn-primary"
                onClick={() => { setAssessLocked(true); setAssessResultOpen(true); }}
                disabled={!preAssess.complete}
                title={!preAssess.complete ? 'ตอบ C1–C9 ให้ครบก่อน' : undefined}
              >
                {!preAssess.complete ? 'ตอบให้ครบก่อน' : 'Continue'}
              </button>
            </div>
            {assessResultOpen && (
              <ScreeningResultModal
                config={screeningConfig}
                answers={screeningAnswers}
                questionIds={questionsFor(screeningConfig, 'pre').map((q) => q.id)}
                stage="pre"
                blockKey="blocksPre"
                blocked={preAssess.blocked}
                reasons={preAssess.reasons}
                final
                onClose={() => setAssessResultOpen(false)}
                onFinish={() => { setAssessResultOpen(false); handleClose(); }}
                onContinue={() => { setAssessResultOpen(false); runCheck(); }}
                continueLabel="Continue to Duplicate Check"
              />
            )}
          </div>
        )}

        {tab === 'analysis' && ranked !== null && (
          <div className="tab-panel">
            <div className="m-head">
              <div className="m-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
              </div>
              <div>
                <h2 className="mtitle">Duplicate check result</h2>
                <p>{form.agentName || 'ผลการวิเคราะห์'}</p>
              </div>
            </div>
            {submitError && <div className="msg error"><span className="dot" style={{ background: '#ea4335' }} />{submitError}</div>}

            {analyzing && (
              <div className="msg info"><span className="spin" style={{ width: 14, height: 14, borderWidth: 2 }} />AI กำลังวิเคราะห์ความคล้ายเชิงความหมาย…</div>
            )}

            {aiResult && !aiResult.error && (
              <>
                <div className={`msg ${aiResult.overall_risk === 'high' ? 'error' : aiResult.overall_risk === 'medium' ? 'warn' : 'success'}`}
                     style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                  <div>ระดับความซ้ำซ้อน: <strong style={{ textTransform: 'uppercase' }}>{aiResult.overall_risk}</strong></div>
                  {aiResult.summary && <div style={{ fontSize: 12 }}>{aiResult.summary}</div>}
                  {aiStats && (
                    <div style={{ fontSize: 11.5, color: 'var(--tx2)', display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 2 }}>
                      <span>วิเคราะห์ <strong>{aiStats.count}</strong> รายการ</span>
                      <span>สูงสุด <strong>{aiStats.max}%</strong>{aiStats.top ? ` (${aiStats.top.agentName})` : ''}</span>
                      <span>เฉลี่ย <strong>{aiStats.avg}%</strong></span>
                      {aiStats.dupCount > 0 && <span style={{ color: 'var(--late)' }}>ซ้ำชัด {aiStats.dupCount}</span>}
                      {aiStats.overlapCount > 0 && <span style={{ color: 'var(--warn)' }}>ทับซ้อนบางส่วน {aiStats.overlapCount}</span>}
                    </div>
                  )}
                </div>

                {blockedByHardLimit && (
                  <div className="msg error"><span className="dot" style={{ background: '#ea4335' }} />
                    {dupBlock.reason === 'similar' && blockingCandidate
                      ? <>ไม่สามารถ Submit ได้ — <strong>{blockingCandidate.agentName}</strong> ซ้ำซ้อนถึง {blockingCandidate.confidence}%
                        {blockingCandidate.verdict === 'clear_duplicate' ? ' (AI ประเมินว่าเป็นรายการเดียวกัน)' : ' (ทำงานทับกันเกือบทั้งหมด)'}</>
                      : <>ไม่สามารถ Submit ได้ — AI ประเมินความเสี่ยงซ้ำซ้อนโดยรวมระดับ HIGH{blockingCandidate ? <> (ใกล้เคียงที่สุด: <strong>{blockingCandidate.agentName}</strong> {blockingCandidate.confidence}%)</> : null}</>}
                    {' '}— โปรดปรับให้แตกต่างจากรายการเดิม หรือใช้รายการเดิมแทน
                  </div>
                )}

                {needsChoice && dupBlock.sameTeamCandidate && (
                  <div className="msg warn dsm-panel" style={{ display: 'block' }}>
                    <div><strong>{dupBlock.sameTeamCandidate.agentName}</strong> เป็นของทีมคุณและทำงานทับกับรายการนี้ถึง {dupBlock.sameTeamCandidate.confidence}% — เลือกว่ารายการนี้คืออะไร</div>
                    <label className="dsm-opt">
                      <input type="radio" name="dsm-choice" checked={versionChoice === 'version'} onChange={() => setVersionChoice('version')} />
                      <span>This is a new version of {dupBlock.sameTeamCandidate.agentName}</span>
                    </label>
                    <label className="dsm-opt">
                      <input type="radio" name="dsm-choice" checked={versionChoice === 'new'} onChange={() => setVersionChoice('new')} />
                      <span>This is a new item</span>
                    </label>
                    {versionMode && (
                      <div className="dsm-note">
                        ไม่ต้องลงทะเบียนใหม่ — เปิดรายการเดิมแล้วอัปเดตไฟล์/endpoint ผ่าน ☰ Manage Endpoint File หรือขอเปลี่ยนชื่อ (Rename) ได้
                        {!(onOpenAgent && sameTeamAgent) && <> · ปุ่มเปิดไม่พร้อมใช้งานที่นี่ — กลับไปเปิด <strong>{dupBlock.sameTeamCandidate.agentName}</strong> จาก Library แล้วทำรายการที่นั่น (กด Back เพื่อกลับไปแก้ฟอร์ม)</>}
                      </div>
                    )}
                    {versionChoice === 'new' && (
                      <>
                        <div className="dsm-note">ต้องอธิบายว่ารายการใหม่ต่างจากของเดิมอย่างไร (approver จะเห็นเหตุผลนี้)</div>
                        <textarea
                          value={overlapReason}
                          onChange={(e) => setOverlapReason(e.target.value)}
                          placeholder={`ต่างจาก ${dupBlock.sameTeamCandidate.agentName} อย่างไร (อย่างน้อย ${MIN_JUSTIFICATION} ตัวอักษร)`}
                          rows={3}
                          style={{ width: '100%', marginTop: 8, fontFamily: 'inherit', fontSize: 12.5 }}
                        />
                      </>
                    )}
                  </div>
                )}

                {dupBlock.needsJustification && dupBlock.candidate && (
                  <div className="msg warn" style={{ display: 'block' }}>
                    <div><strong>{dupBlock.candidate.agentName}</strong> ทำงานทับกับรายการนี้ถึง {dupBlock.candidate.confidence}% — Submit ได้ แต่ต้องอธิบายว่ารายการใหม่ต่างจากของเดิมอย่างไร (approver จะเห็นเหตุผลนี้)</div>
                    <textarea
                      value={overlapReason}
                      onChange={(e) => setOverlapReason(e.target.value)}
                      placeholder={`ต่างจาก ${dupBlock.candidate.agentName} อย่างไร (อย่างน้อย ${MIN_JUSTIFICATION} ตัวอักษร)`}
                      rows={3}
                      style={{ width: '100%', marginTop: 8, fontFamily: 'inherit', fontSize: 12.5 }}
                    />
                  </div>
                )}

                {/* Breadth warning (7th grill-me): submit is still allowed, but the
                    kitchen-sink pattern is flagged and routed to the approver. */}
                {!blockedByHardLimit && breadthFlag && (
                  <div className="msg warn"><span className="dot" style={{ background: 'var(--warn)' }} />
                    ไอเดียนี้ทำงานทับกับ Agent เดิม <strong>{aiStats.overlapAgents} ตัว</strong> —
                    มีลักษณะเป็น Agent อเนกประสงค์ ซึ่งขัดกับหลัก Agent เฉพาะทาง แนะนำให้แยกเป็น skill เฉพาะทาง
                    หรือใช้/เชื่อมต่อของเดิมแทน — submit ได้ แต่จะถูกส่งให้ผู้อนุมัติพิจารณาเป็นพิเศษ
                  </div>
                )}

                {aiResult.integration_suggestions?.length > 0 && (
                  <div className="msg info" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 5 }}>
                    <strong>ข้อเสนอการเชื่อมต่อ/ทำงานร่วมกับของเดิม:</strong>
                    {aiResult.integration_suggestions.map((s, i) => (
                      <div key={i} style={{ fontSize: 12 }}>• <strong>{s.agentName}</strong> — {s.how}</div>
                    ))}
                    {aiResult.tech_stack_hint && (
                      <div style={{ fontSize: 12, marginTop: 3, color: 'var(--tx2)' }}>
                        <strong>แนวทางเทคนิค:</strong> {aiResult.tech_stack_hint}
                      </div>
                    )}
                  </div>
                )}

                {(() => {
                  // Only surface suggested_ability when it's actually DIFFERENT
                  // from what the user already picked in the form — if the AI
                  // just confirms the existing choice, showing it is noise.
                  const abilityDiffers = aiResult.suggested_ability && !form.coreAbility.has(aiResult.suggested_ability);
                  // Unlike ability, the area is always worth showing: the
                  // submitter has no field for it anywhere in this form, so
                  // this line is the only place they learn who will review the
                  // entry. Server-validated against the approved area list.
                  const areas = Array.isArray(aiResult.suggested_approve_area) ? aiResult.suggested_approve_area : [];
                  const showBlock = aiResult.suggested_matching_agent || abilityDiffers || areas.length > 0;
                  if (!showBlock) return null;
                  return (
                    <div className="msg info" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                      {aiResult.suggested_matching_agent && form.type === 'Skill' && (
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                          <input type="checkbox" checked={requestLink} onChange={(e) => setRequestLink(e.target.checked)} />
                          <span>Request link to <strong>{aiResult.suggested_matching_agent}</strong> <span style={{ color: 'var(--mu)' }}>(ต้องมีคนยืนยันก่อนผูกจริง)</span></span>
                        </label>
                      )}
                      {abilityDiffers && <div>แนะนำ Core Ability: <strong>{aiResult.suggested_ability}</strong></div>}
                      {areas.length > 0 && <div>Approve area: <strong>{areas.join(' + ')}</strong></div>}
                      {areas.length > 0 && aiResult.approve_area_reason && <div style={{ color: 'var(--mu)', fontSize: 12 }}>{aiResult.approve_area_reason}</div>}
                    </div>
                  );
                })()}
              </>
            )}

            {aiResult?.error && (
              <div className="msg warn"><span className="dot" style={{ background: 'var(--warn)' }} />AI ไม่พร้อมใช้งานชั่วคราว ({aiResult.error}) — แสดงผล rule-based ด้านล่างแทน</div>
            )}

            {/* ── Rule-based directional connections ("ต่อกับตัวนี้ได้") ── */}
            {connections.length > 0 && (
              <>
                <div className="sec-title" style={{ marginTop: 4 }}>Related Connections (rule-based) <Hint text="Agent/Skill ที่อาจส่งข้อมูลต่อกัน เรียกใช้กัน หรือใช้ context ร่วมกับรายการนี้" /></div>
                {connections.map((c, i) => {
                  const tColor = { 'Data Handoff': '#2f6bff', Trigger: '#b45309', 'Shared Context/Tool': '#0b7a68' }[c.type] || 'var(--mu)';
                  return (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '8px 11px', background: 'var(--sf2)', border: 'none', borderRadius: 'var(--r-sm)', marginBottom: 5 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: tColor, fontFamily: "'IBM Plex Mono',monospace", minWidth: 40 }}>{c.confidence.toFixed(0)}%</span>
                      <span style={{ fontSize: 9.5, fontWeight: 700, color: tColor, background: `color-mix(in srgb, ${tColor} 9%, transparent)`, border: `1px solid color-mix(in srgb, ${tColor} 25%, transparent)`, padding: '2px 6px', borderRadius: 4, whiteSpace: 'nowrap' }}>{c.type}</span>
                      <span style={{ fontWeight: 600, flex: 1, fontSize: 12 }}>
                        {c.direction === 'draft→existing' ? '(ไอเดียนี้) → ' : ''}
                        <span
                          role="button"
                          tabIndex={0}
                          style={{ cursor: agentByName(c.target) ? 'pointer' : 'default', textDecoration: agentByName(c.target) ? 'underline' : 'none', textDecorationStyle: 'dotted' }}
                          onClick={() => agentByName(c.target) && setDetailAgent(agentByName(c.target))}
                        >
                          {c.target}
                        </span>
                        {c.direction === 'existing→draft' ? ' → (ไอเดียนี้)' : ''}
                        {c.dataIncomplete && <span title="Input/Output ไม่ครบ" style={{ color: "var(--warn)" }}> (ข้อมูลไม่ครบ)</span>}
                      </span>
                      <span style={{ fontSize: 10.5, color: 'var(--mu)' }}>{c.reason}</span>
                    </div>
                  );
                })}
              </>
            )}

            {/* ── Candidate list ── */}
            {aiCandidates && <div className="sec-title" style={{ marginTop: 10 }}>Detected Overlaps</div>}
            {aiCandidates ? (
              aiCandidates.length === 0 ? (
                <div className="msg success"><span className="dot" style={{ background: 'var(--ok)' }} />AI ไม่พบ Agent/Skill ที่ทับซ้อนอย่างมีนัยสำคัญ — ปลอดภัยที่จะลงทะเบียนใหม่</div>
              ) : (
                aiCandidates.map((c, i) => {
                  const rs = ruleScoreFor(c.agentName);
                  const vColor = c.verdict === 'clear_duplicate' ? 'var(--late)'
                    : c.verdict === 'likely_overlap' ? 'var(--warn)'
                    : c.verdict === 'distinct_but_related' ? '#2f6bff' : 'var(--ok)';
                  return (
                    <div className="dup-row" key={i} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 5 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div className="dup-score" style={{ color: vColor }}>{c.confidence}%</div>
                        <div style={{ flex: 1 }}>
                          <div
                            className="dup-name"
                            role="button"
                            tabIndex={0}
                            style={{ cursor: 'pointer', textDecoration: 'underline', textDecorationStyle: 'dotted', width: 'fit-content' }}
                            onClick={() => agentByName(c.agentName) && setDetailAgent(agentByName(c.agentName))}
                          >
                            {c.agentName}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--mu)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            <span>rule-based: {rs != null ? `${rs}%` : '—'}</span>
                            {reusableFor(c.agentName) && (
                              <span style={{ fontSize: 9.5, fontWeight: 700, color: REUSE_COLOR[reusableFor(c.agentName)] || 'var(--mu)', background: `color-mix(in srgb, ${REUSE_COLOR[reusableFor(c.agentName)] || 'var(--mu)'} 9%, transparent)`, border: `1px solid color-mix(in srgb, ${REUSE_COLOR[reusableFor(c.agentName)] || 'var(--mu)'} 25%, transparent)`, padding: '1px 5px', borderRadius: 4 }}>
                                {reusableFor(c.agentName)}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="risk-badge" style={{ color: vColor, background: `color-mix(in srgb, ${vColor} 9%, transparent)` }}>{VERDICT_LABEL[c.verdict] || c.verdict}</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--tx2)', lineHeight: 1.5 }}>{c.reason}</div>
                    </div>
                  );
                })
              )
            ) : (
              // AI unavailable → deterministic fallback
              fallbackMatches.length === 0 ? (
                <div className="msg success"><span className="dot" style={{ background: 'var(--ok)' }} />rule-based ไม่พบรายการที่คล้ายเกินเกณฑ์</div>
              ) : (
                fallbackMatches.map((m, i) => {
                  const rd = RISK_DEF[riskLevel(m.confidence)];
                  return (
                    <div className="dup-row" key={i}>
                      <div className="dup-score" style={{ color: rd.color }}>{m.confidence.toFixed(0)}%</div>
                      <div style={{ flex: 1 }}>
                        <div
                          className="dup-name"
                          role="button"
                          tabIndex={0}
                          style={{ cursor: 'pointer', textDecoration: 'underline', textDecorationStyle: 'dotted', width: 'fit-content' }}
                          onClick={() => setDetailAgent(m.existing)}
                        >
                          {m.existing.agentName}
                        </div>
                        <div className="dup-owner">{m.existing.owner || '—'}</div>
                      </div>
                      <span className="risk-badge" style={{ color: rd.color, background: rd.bg }}>{rd.label}</span>
                    </div>
                  );
                })
              )
            )}

            <div className="btn-group">
              <button className="btn btn-secondary" onClick={() => setTab('form')}>← Back to Form</button>
              {versionMode && onOpenAgent && sameTeamAgent ? (
                <button className="btn btn-success" onClick={() => { handleClose(); onOpenAgent(sameTeamAgent); }}>
                  Open {sameTeamAgent.agentName}
                </button>
              ) : versionMode ? null : (
              <button
                className="btn btn-success"
                onClick={handleSubmit}
                disabled={submitting || analyzing || blockedByHardLimit || reasonMissing || choiceMissing}
                title={blockedByHardLimit ? (blockingCandidate ? `บล็อก: ใกล้เคียง ${blockingCandidate.agentName} ${blockingCandidate.confidence}%` : 'บล็อก: ความเสี่ยงซ้ำซ้อนสูง') : undefined}
              >
                {submitting ? 'Saving…' : blockedByHardLimit ? 'ถูกบล็อกเนื่องจากความซ้ำซ้อนสูง' : choiceMissing ? 'เลือกก่อน Submit' : reasonMissing ? 'กรอกเหตุผลก่อน Submit' : 'Submit for Approval'}
              </button>
              )}
            </div>
          </div>
        )}
      </div>

      {detailAgent && (
        <AgentDetailModal
          agent={detailAgent}
          allAgents={approvedAgents}
          onClose={() => setDetailAgent(null)}
          user={user}
          isAdmin={false}
        />
      )}
      {confirmDialog}
    </div>
  );
}
