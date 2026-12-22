// Fictional library data for the user-guide screenshots (2026-12-01).
// Pure: builds plain objects, never touches Firestore. seed-guide.cjs writes them to the EMULATOR.
// Every name, team and email here is invented; config comes from code constants, never from production.
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src', 'lib');
function loadEsm(file, injected = {}) {
  const code = fs
    .readFileSync(path.join(SRC, file), 'utf8')
    .replace(/^\s*import\s[^;]*;\s*$/gm, '')
    .replace(/^export\s+/gm, '');
  const names = Object.keys(injected);
  const decls = [...code.matchAll(/^(?:function|const|let)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  const body = `${code}\n;return { ${[...new Set(decls)].join(', ')} };`;
  return new Function(...names, body)(...names.map((n) => injected[n]));
}
const noop = () => [];
const AREAS = loadEsm('approveAreas.js', { agentProcessIds: noop, splitRoles: noop, agentCategories: noop, isInternalOrExternal: noop });
const SCREENING = loadEsm('screening.js');

function processCatalog() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'sdlc-migrate.cjs'), 'utf8');
  const start = src.indexOf('const PROCESS_CATALOG = [');
  const block = src.slice(start, src.indexOf('\n];', start) + 3);
  return new Function(`${block}; return PROCESS_CATALOG;`)();
}

const UID = '__GUIDE_UID__';
const GUIDE_USER = { email: 'emu.user@arise.tech', name: 'สมชาย ใจดี', uid: UID };
const TEAMS = ['ทีมเหยี่ยว', 'ทีมกระทิง', 'ทีมนกฮูก', 'ทีมสิงห์'];

function buildGuideFixtures({ now }) {
  const day = 86400000;
  const ago = (d) => new Date(now.getTime() - d * day);
  const ahead = (d) => new Date(now.getTime() + d * day);

  const base = (over) => ({
    approvalStatus: 'approved', archived: false, aiAgent: true, skillMd: false,
    internalUse: true, customerFacing: false, deploymentStatus: 'none',
    owner: 'ทีมเหยี่ยว', creator: 'มานะ พัฒนา', creatorEmails: ['emu.dev@arise.tech'], createdBy: 'guide_seed_dev',
    category: ['Requirements & Product'], approveArea: ['Business Analysis'],
    coreAbility: ['Generate'], relatedRole: 'Business Analyst', reusable: 'Reusable',
    sdlcStage: ['Discovery'], sdlcProcessMapping: '2.2 High-level User Story Development', useCase: [],
    tool: 'Gemini', llm: 'Gemini 3.5 Flash',
    permittedDomains: 'งานภายในทีมพัฒนา', prohibitedUses: 'ห้ามใช้กับข้อมูลส่วนบุคคลของลูกค้า', requiredSkills: 'ไม่ต้อง',
    createdAt: ago(60), updatedAt: ago(5),
    ...over,
  });
  const skill = (over) => base({ aiAgent: false, skillMd: true, ...over });
  const external = { internalUse: false, customerFacing: true };
  const mine = { owner: 'ทีมนกฮูก', creator: GUIDE_USER.name, creatorEmails: [GUIDE_USER.email], createdBy: UID };
  const phase = (p) => (p >= 100 ? 'Ready to Use' : p >= 90 ? 'Pilot' : p > 10 ? 'In Progress' : 'To Do');
  const cfg = SCREENING.DEFAULT_CONFIG;
  const answersFor = (blockQ) => Object.fromEntries(cfg.questions.map((q) => {
    const pick = q.id === blockQ ? q.options.find((o) => SCREENING.isBlocking(q, o)) : q.options.reduce((b, o) => (o.score < b.score ? o : b), q.options[0]);
    return [q.id, pick.id];
  }));
  const screeningFor = (blockQ) => ({ ...SCREENING.buildScreening(cfg, answersFor(blockQ)), preAt: ago(12), deployAt: ago(10) });
  const A = (id, name, over) => {
    const p = over.devProgress ?? 0;
    const launchDate = p >= 100 ? ago(30) : ahead(20);
    return { id: `guide_${id}`, data: { agentName: name, developmentPhase: phase(p), launchDate, ...over } };
  };

  const agents = [
    A('user_story_writer', 'User Story Writer', base({
      description: 'ช่วยเขียน user story พร้อม acceptance criteria จาก requirement ที่ได้จากการคุยกับผู้ใช้งาน',
      input: 'บันทึกการประชุมหรือรายการ requirement', output: 'User story และ acceptance criteria พร้อมใช้',
      businessValue: 'ลดเวลาเขียน backlog ลงประมาณครึ่งหนึ่ง', devProgress: 100,
      endpoint: 'https://example.com/user-story-writer',
      childSkillIds: ['guide_acceptance_criteria', 'guide_story_splitter'],
    })),
    A('acceptance_criteria', 'Acceptance Criteria Skill', skill({
      description: 'สร้างเกณฑ์การยอมรับงานในรูปแบบ Given/When/Then', input: 'User story', output: 'รายการ acceptance criteria',
      businessValue: 'เกณฑ์ชัดเจน ลดการแก้งานซ้ำ', devProgress: 100, matchingAgent: 'User Story Writer', endpoint: 'https://example.com/ac-skill',
    })),
    A('story_splitter', 'Story Splitter Skill', skill({
      description: 'แตก user story ใหญ่เป็นเรื่องย่อยที่ทำเสร็จได้ใน sprint เดียว', input: 'User story ขนาดใหญ่', output: 'รายการ story ย่อย',
      businessValue: 'วางแผน sprint ได้แม่นขึ้น', devProgress: 100, matchingAgent: 'User Story Writer', endpoint: 'https://example.com/story-splitter',
    })),
    A('test_case_generator', 'Test Case Generator', base({
      owner: 'ทีมสิงห์', creator: 'สุดา ตรวจสอบ', creatorEmails: ['emu.qa@arise.tech'], category: ['QA'], approveArea: ['QA'],
      sdlcStage: ['Test'], sdlcProcessMapping: '11.2 Test Case Development', relatedRole: 'QA Engineer',
      description: 'สร้าง test case จาก user story และเกณฑ์การยอมรับงาน', input: 'User story และ acceptance criteria', output: 'ชุด test case',
      businessValue: 'ครอบคลุมกรณีทดสอบมากขึ้นและเร็วขึ้น', devProgress: 95, endpoint: 'https://example.com/test-case-generator',
    })),
    A('journey_mapper', 'Journey Mapper', base({
      owner: 'ทีมกระทิง', category: ['UX Research'], approveArea: ['UX Research'], sdlcStage: ['Design'],
      sdlcProcessMapping: '3.2 User Journey Design', relatedRole: 'UX Designer',
      description: 'วาด user journey จากผลสัมภาษณ์ผู้ใช้', input: 'ผลสัมภาษณ์ผู้ใช้', output: 'แผนภาพ journey พร้อมจุดที่ผู้ใช้ติดขัด',
      businessValue: 'สรุปผลวิจัยได้เร็วขึ้น', devProgress: 60, launchDate: ahead(45),
    })),
    A('research_digest', 'Research Digest', skill({
      owner: 'ทีมกระทิง', category: ['Requirements & Product'], sdlcStage: ['Initiation'], sdlcProcessMapping: '1.2 Deep Research & Benchmark',
      description: 'สรุปรายงานวิจัยและคู่แข่งเป็นหน้าเดียว', input: 'ลิงก์หรือไฟล์รายงาน', output: 'สรุปหนึ่งหน้า',
      businessValue: 'ประหยัดเวลาอ่านรายงาน', devProgress: 5, launchDate: ahead(90),
    })),
    A('faq_assistant', 'FAQ Assistant', base({
      ...external, owner: 'ทีมกระทิง', category: ['Virtual Assistant'], approveArea: ['Business & Product'],
      sdlcStage: [], sdlcProcessMapping: '', relatedRole: 'Customer Support',
      description: 'ตอบคำถามที่พบบ่อยของลูกค้าจากฐานความรู้ที่ผ่านการอนุมัติ', input: 'คำถามของลูกค้า', output: 'คำตอบพร้อมแหล่งอ้างอิง',
      businessValue: 'ลดภาระทีมซัพพอร์ต', devProgress: 100, endpoint: 'https://example.com/faq-assistant',
    })),
    A('chat_summary_skill', 'Chat Summary Skill', skill({
      ...external, owner: 'ทีมกระทิง', category: ['Virtual Assistant'], approveArea: ['Business & Product'], sdlcStage: [], sdlcProcessMapping: '',
      description: 'สรุปบทสนทนากับลูกค้าก่อนส่งต่อเจ้าหน้าที่', input: 'ข้อความสนทนา', output: 'สรุปสั้นและประเด็นที่ลูกค้าต้องการ',
      businessValue: 'เจ้าหน้าที่รับช่วงต่อได้ทันที', devProgress: 100, endpoint: 'https://example.com/chat-summary',
    })),
    A('tone_polisher', 'Tone Polisher', skill({
      externalSource: true, owner: 'ทีมกระทิง', category: ['Writing & Content'], approveArea: ['Content & UX Writing'], sdlcStage: [], sdlcProcessMapping: '',
      relatedRole: 'Content Writer', description: 'ปรับน้ำเสียงข้อความให้เป็นธรรมชาติ นำมาจากภายนอกองค์กร', input: 'ข้อความร่าง', output: 'ข้อความที่ปรับน้ำเสียงแล้ว',
      businessValue: 'ข้อความอ่านง่ายขึ้น', devProgress: 100, endpoint: 'https://example.com/tone-polisher',
    })),
    A('onboarding_workflow', 'Onboarding Checklist Workflow', skill({
      owner: 'ทีมกระทิง', category: ['People Development'], approveArea: ['People'], sdlcStage: [], sdlcProcessMapping: '', relatedRole: 'HR',
      description: 'ลำดับขั้นการต้อนรับพนักงานใหม่ ตั้งแต่เตรียมเอกสารจนถึงนัดพบทีม', input: 'ข้อมูลพนักงานใหม่', output: 'เช็กลิสต์ครบทุกขั้น',
      businessValue: 'พนักงานใหม่พร้อมทำงานเร็วขึ้น', devProgress: 90, isWorkflow: true,
      childSkillIds: ['guide_wf_step1', 'guide_wf_step2', 'guide_wf_step3'],
    })),
    ...[['wf_step1', 'Prepare Documents'], ['wf_step2', 'Set Up Accounts'], ['wf_step3', 'Schedule Team Intro']].map(([id, name]) => A(id, name, skill({
      owner: 'ทีมกระทิง', category: ['People Development'], approveArea: ['People'], sdlcStage: [], sdlcProcessMapping: '', relatedRole: 'HR',
      description: `ขั้นตอน ${name} ในการต้อนรับพนักงานใหม่`, input: 'ข้อมูลพนักงานใหม่', output: 'งานในขั้นนี้เสร็จเรียบร้อย',
      businessValue: 'ไม่ตกหล่นขั้นตอน', devProgress: 90, matchingAgent: 'Onboarding Checklist Workflow',
    }))),
    A('code_review_helper', 'Code Review Helper', base({
      category: ['Software Development'], approveArea: ['Development'], sdlcStage: ['Build'], sdlcProcessMapping: '10.3 Code Review', relatedRole: 'Developer',
      description: 'ตรวจ pull request หาจุดเสี่ยงและเสนอแนวทางแก้ก่อนส่งให้คนรีวิว', input: 'Pull request diff', output: 'รายการข้อสังเกตเรียงตามความสำคัญ',
      businessValue: 'รีวิวเร็วขึ้นและพลาดน้อยลง', devProgress: 100, endpoint: 'https://example.com/code-review-helper',
    })),

    A('my_meeting_summarizer', 'Meeting Summarizer', skill({
      ...mine, category: ['Writing & Content'], approveArea: ['Content & UX Writing'], sdlcStage: [], sdlcProcessMapping: '', relatedRole: 'Project Manager',
      description: 'สรุปการประชุมเป็นรายการสิ่งที่ตกลงและผู้รับผิดชอบ', input: 'ไฟล์บันทึกการประชุม', output: 'สรุปและ action items',
      businessValue: 'ทุกคนได้รับสรุปภายในไม่กี่นาที', devProgress: 100, deploymentStatus: 'approved',
      endpoint: 'http://localhost/f/guide_my_meeting_summarizer', deployDecidedAt: ago(20), launchDate: ago(18),
      endpointFile: { name: 'meeting-summarizer-v2.zip', size: 48213, contentType: 'application/zip', sha256: 'a'.repeat(64), storagePath: 'endpointFiles/guide_my_meeting_summarizer/v2/meeting-summarizer-v2.zip', uploadedAt: ago(3), uploadedBy: UID },
      endpointFileVersion: 2,
      assessment: { status: 'pass', firstAssessedAt: ago(40), lastAssessedAt: ago(40), lastBy: GUIDE_USER.email, reasons: [] },
      screening: screeningFor(null),
    })),
    A('my_draft_agent', 'Release Note Drafter', base({
      ...mine, category: ['Writing & Content'], approveArea: ['Content & UX Writing'], sdlcStage: ['Deployment'], sdlcProcessMapping: '14.4 CAB Document & Presentation',
      description: 'ร่าง release note จากรายการ ticket ที่ปิดในรอบ', input: 'รายการ ticket', output: 'ร่าง release note',
      businessValue: 'ลดเวลาเตรียมเอกสารก่อนเปิดตัว', devProgress: 40, launchDate: ahead(30),
    })),
    A('my_ready_to_request', 'Sprint Retro Facilitator', base({
      ...mine, category: ['Project & Delivery'], approveArea: ['Delivery Management'], sdlcStage: ['Build'], sdlcProcessMapping: '6.2 Project Governance',
      description: 'สรุปประเด็น retrospective และเสนอแนวทางปรับปรุง', input: 'โพสต์อิทจากทีม', output: 'สรุปประเด็นพร้อมข้อเสนอ',
      businessValue: 'retro จบเร็วและมี action ชัดเจน', devProgress: 95, launchDate: ahead(10),
    })),
    A('my_deploy_requested', 'Standup Digest', base({
      ...mine, category: ['Project & Delivery'], approveArea: ['Delivery Management'], sdlcStage: ['Build'], sdlcProcessMapping: '6.2 Project Governance',
      description: 'รวมความคืบหน้ารายวันของทีมเป็นข้อความเดียว', input: 'อัปเดตรายวัน', output: 'ข้อความสรุป',
      businessValue: 'หัวหน้าทีมเห็นภาพรวมทันที', devProgress: 95, deploymentStatus: 'requested', deployRequestedAt: ago(2), launchDate: ahead(7),
    })),
    A('my_rejected_agent', 'Story Writer Copy', base({
      ...mine, approvalStatus: 'rejected', rejectionReason: 'ใกล้เคียงกับ User Story Writer ที่มีอยู่แล้ว ลองใช้ตัวเดิมหรือเสนอส่วนที่ต่างกัน', rejectedAt: ago(4),
      description: 'ช่วยเขียน user story', input: 'Requirement', output: 'User story', businessValue: 'ลดเวลาเขียน backlog', devProgress: 20,
    })),
    A('my_pending_agent', 'Risk Register Helper', base({
      ...mine, approvalStatus: 'pending', category: ['Compliance & Governance'], approveArea: ['Governance & Compliance'], sdlcStage: ['Initiation'], sdlcProcessMapping: '1.4 Legal & Compliance',
      description: 'ช่วยร่างทะเบียนความเสี่ยงของโครงการ', input: 'รายละเอียดโครงการ', output: 'ร่างทะเบียนความเสี่ยง',
      businessValue: 'เริ่มโครงการได้เร็วขึ้น', devProgress: 15, createdAt: ago(1),
    })),
    ...[['my_failed_assessment', 'Contract Clause Finder', 'fail'], ['my_review_pending', 'Policy Q&A Bot', 'pending_review'], ['my_reopened', 'Invoice Checker', 'reopened']].map(([id, name, st]) => A(id, name, base({
      ...mine, category: ['Compliance & Governance'], approveArea: ['Governance & Compliance'], sdlcStage: ['Initiation'], sdlcProcessMapping: '1.4 Legal & Compliance',
      description: `${name} ช่วยตรวจเอกสารภายในตามเกณฑ์ที่กำหนด`, input: 'เอกสารภายใน', output: 'รายการข้อสังเกต',
      businessValue: 'ลดเวลาตรวจเอกสาร', devProgress: 95, endpoint: `https://example.com/${id}`,
      assessment: { status: st, firstAssessedAt: ago(10), lastAssessedAt: ago(10), lastBy: GUIDE_USER.email, reasons: ['C7', 'High'] },
      screening: screeningFor('C7'),
    }))),
  ];

  const stat = (r) => ({ detailOpens: 24, endpointClicks: 9, searchHits: 31, r1: r[0], r2: r[1], r3: r[2], r4: r[3], r5: r[4], ratingCount: r.reduce((a, b) => a + b, 0) });
  const agentStats = [
    { id: 'guide_user_story_writer', data: stat([0, 0, 1, 2, 3]) },
    { id: 'guide_code_review_helper', data: stat([0, 1, 1, 2, 2]) },
    { id: 'guide_test_case_generator', data: stat([0, 0, 0, 1, 1]) },
  ];
  const comments = ['ใช้แล้วประหยัดเวลาเขียน backlog จริง', 'ผลลัพธ์ใช้ได้เลย แต่ต้องแก้ศัพท์เฉพาะทีมเล็กน้อย', 'อยากให้รองรับภาษาอังกฤษด้วย'];
  const reviews = ['guide_user_story_writer', 'guide_code_review_helper'].flatMap((agentId) => comments.map((c, i) => ({
    agentId, id: `r${i + 1}`, data: { rating: 5 - i, comment: c, createdAt: ago(10 + i) },
  })));
  const versions = [
    { agentId: 'guide_my_meeting_summarizer', id: 'v1', data: { version: 1, name: 'meeting-summarizer.zip', size: 45120, contentType: 'application/zip', sha256: 'b'.repeat(64), storagePath: 'endpointFiles/guide_my_meeting_summarizer/v1/meeting-summarizer.zip', uploadedAt: ago(18), uploadedBy: UID, uploadedByEmail: GUIDE_USER.email, uploadedByName: GUIDE_USER.name, state: 'complete', fileDeleted: false } },
    { agentId: 'guide_my_meeting_summarizer', id: 'v2', data: { version: 2, name: 'meeting-summarizer-v2.zip', size: 48213, contentType: 'application/zip', sha256: 'a'.repeat(64), storagePath: 'endpointFiles/guide_my_meeting_summarizer/v2/meeting-summarizer-v2.zip', uploadedAt: ago(3), uploadedBy: UID, uploadedByEmail: GUIDE_USER.email, uploadedByName: GUIDE_USER.name, state: 'complete', fileDeleted: false } },
  ];

  const catalog = processCatalog();
  const stages = [...new Set(catalog.map((c) => c[1]))];
  const sdlcProcesses = catalog.map(([group, stage, id, name]) => {
    const docId = id.replace(/\//g, '_');
    return { id: docId, data: { id: docId, name, stage, group, creator: '', owner: '' } };
  });

  const config = [
    { id: 'schema', data: {
      category: Object.keys(AREAS.CATEGORY_AREA), team: TEAMS, approveArea: AREAS.AREA_ORDER,
      coreAbility: ['Generate', 'Summarize', 'Analyze', 'Classify', 'Search'],
      relatedRole: ['Business Analyst', 'Developer', 'QA Engineer', 'UX Designer', 'Project Manager', 'HR', 'Customer Support'],
      reusable: ['Reusable', 'Reusable with Conditions', 'Non-reusable'],
      developmentPhase: ['To Do', 'In Progress', 'Pilot', 'Ready to Use'],
      sdlcStage: stages, sdlcProcessMapping: catalog.map((c) => `${c[2]} ${c[3]}`.replace(/^(\S+) \1$/, '$1')),
    } },
    { id: 'screening', data: JSON.parse(JSON.stringify(SCREENING.DEFAULT_CONFIG)) },
    { id: 'mail', data: { enabled: false, provider: 'none', emailEnabled: false, allowRecipients: [] } },
    { id: 'alerts', data: { enabled: false, dryRun: true, reviewers: [] } },
    { id: 'timeline', data: { viewers: [] } },
    { id: 'dashboard', data: { viewers: [] } },
  ];

  const u = (id, email, displayName, role, approveAreas = []) => ({ id, data: { email, displayName, role, approveAreas, createdAt: ago(90) } });
  const users = [
    u(UID, GUIDE_USER.email, GUIDE_USER.name, 'user'),
    u('guide_u_approver', 'emu.approver@arise.tech', 'วิภา รักงาน', 'approver', ['Business Analysis', 'QA']),
    u('guide_u_admin', 'emu.admin@arise.tech', 'ประเสริฐ ดูแลดี', 'admin', AREAS.AREA_ORDER),
    u('guide_u_dev', 'emu.dev@arise.tech', 'มานะ พัฒนา', 'user'),
    u('guide_u_qa', 'emu.qa@arise.tech', 'สุดา ตรวจสอบ', 'user'),
  ];

  const announcements = [
    { id: 'guide_ann_1', data: { title: 'เปิดให้ลงทะเบียน Agent และ Skill ใหม่', body: 'ทีมที่มีเครื่องมือ AI ใช้งานอยู่ สามารถลงทะเบียนเข้าคลังได้แล้ว ดูขั้นตอนได้ที่เมนู User Guide', audience: 'all', pinned: true, expiresAt: null, createdBy: 'guide_u_admin', createdByName: 'ประเสริฐ ดูแลดี', createdAt: ago(3) } },
    { id: 'guide_ann_2', data: { title: 'ปิดปรับปรุงระบบคืนวันเสาร์', body: 'ระบบจะไม่พร้อมใช้งานช่วง 22:00 ถึง 23:00 ขออภัยในความไม่สะดวก', audience: 'all', pinned: false, expiresAt: ahead(5), createdBy: 'guide_u_admin', createdByName: 'ประเสริฐ ดูแลดี', createdAt: ago(1) } },
  ];

  return { users, agents, config, sdlcProcesses, sdlcUseCases: [], agentStats, reviews, versions, announcements };
}

module.exports = { buildGuideFixtures, GUIDE_USER, UID };
