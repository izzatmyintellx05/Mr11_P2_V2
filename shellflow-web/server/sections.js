// Who may change which part of the shared data, and the checks each part must pass.
// The server decides this, so it holds even if someone edits the page in their browser.
const ADMIN_ONLY = [];
const ANYONE = null;

const SECTION_WRITERS = {
  form_bd: ['BD'],
  form_design: ['SHELLPLAN', 'DESIGN'],
  form_gate: ['PLANNING', 'PRODUCTION', 'DISPATCH'],
  finance: ['FINANCE'],
  bankLines: ANYONE,
  // The NCA is the total of the MR11 lines: BD's estimates and Design's building-type breakdown both change
  // it, and each change is logged as a revision by whoever made it
  nca: ['BD', 'SHELLPLAN', 'DESIGN'],
  lines: ['BD'],
  // Design's breakdown of each MR11 line by building type: the actual NCA m² (18 Dec 2026: Design
  // breaks the streams down, not Shell Plan)
  streams: ['DESIGN'],
  // The list of projects (BD adds them) and each project's MR11 summary (kept by whoever works on it)
  projects: ['BD'],
  summary: ANYONE,
  // Each department keeps its own figures for each MR11 line
  lineFinance: ['FINANCE'],
  lineProduction: ['PLANNING', 'PRODUCTION'],
  lineDispatch: ['DISPATCH'],
  lineSite: ['DISPATCH'],
  shell: ['SHELLPLAN', 'DESIGN'],
  items: ['DESIGN', 'PRODUCTION'],
  panels: ['PLANNING', 'PRODUCTION', 'DISPATCH'],
  yard: ['PRODUCTION', 'DISPATCH'],
  logistics: ['DISPATCH'],
  site: ANYONE,
  // Site Status across every project: when each item is needed on site (Site and Dispatch keep it)
  siteStatus: ['SITE', 'DISPATCH'],
  // The Containers page, across every project, linked to each shipment's freight booking.
  // Dispatch keeps it until MFE says which team updates it
  containers: ['DISPATCH'],
  // Planning's own records across projects: Planning-only projects (Master Schedule only), which
  // projects are released to Production, which are past, and which Finance POs Planning has checked
  planning: ['PLANNING'],
  // Each project's short name, across every project. Planning sets it; BD may still change it
  shortNames: ['BD', 'PLANNING'],
  // The other currency each project's final selling price is also shown in (MR11 table)
  priceCurrencies: ['BD'],
  // Viacron upload: where Production put Viacron short names (and units) that match no MR11 project
  // (or line), so the next upload puts them there again. Production keeps it
  viacronMap: ['PRODUCTION'],
  // Each department's documents for a project (the files themselves are kept apart, see /api/files);
  // who may add or remove each entry is checked in checkRoleRules
  attachments: ANYONE,
  releases: ADMIN_ONLY,
  rules: ADMIN_ONLY,
  referenceRows: ['FINANCE', 'DISPATCH'],
  approvals: ANYONE,
  reminders: ANYONE,
  reports: ANYONE,
  activity: ANYONE,
  updates: ANYONE,
  notes: ANYONE,
  comments: ANYONE
};

// These only ever grow; entries from different people are combined instead of overwritten
const MERGED_LISTS = { activity: 500, updates: 500, notes: 200 };

const SAFE_KEY = /^[A-Za-z0-9][A-Za-z0-9-]{0,40}$/;

// Each project keeps its own copy of these sections, saved as name@projectId (the first project
// keeps the plain names). They follow the same writers and checks as the plain section.
const PROJECT_SCOPED = new Set(['form_bd', 'form_design', 'form_gate', 'finance', 'nca', 'shell', 'items', 'panels', 'yard', 'logistics', 'site', 'approvals', 'lines', 'streams', 'lineFinance', 'lineProduction', 'lineDispatch', 'lineSite', 'summary', 'attachments']);
// Which roles may add or remove a department's documents (Shell Plan and Design share theirs)
const ATTACH_DEPTS = { BD: ['BD'], FINANCE: ['FINANCE'], PLANNING: ['PLANNING'], DESIGN: ['DESIGN', 'SHELLPLAN'] };
const FILE_ID = /^f-[a-f0-9]{24}$/;
function baseName(name) {
  const m = /^([A-Za-z_]+)@([A-Za-z0-9][A-Za-z0-9-]{0,40})$/.exec(String(name));
  return m && PROJECT_SCOPED.has(m[1]) ? m[1] : name;
}
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// The project statuses a project can be lost from (BD's Status list)
const LOST_STAGES = ['Quoted', 'Identified', 'Confirmed', 'On Hold'];
const fail = message => { const e = new Error(message); e.invalid = true; throw e; };
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const isText = (v, max = 2000) => v === undefined || v === null || (typeof v === 'string' && v.length <= max);
const list = (data, key) => {
  const v = data[key];
  if (v === undefined) return [];
  if (!Array.isArray(v)) fail(`${key} must be a list`);
  if (v.length > 5000) fail(`${key} is too long`);
  return v;
};
// 0 is A, 25 is Z, 26 is AA
// A shell plan revision's statuses; Not Approved is a revision sent back and resubmitted as the next one
const SHELL_STATUS = ['To Be Submitted', 'Pending Consultant Drawings', 'Submitted', 'To Be Approved', 'Approved', 'Not Approved'];
const stepLetter = c => (c === 'Z' ? 'Z' : String.fromCharCode(c.charCodeAt(0) + 1));
const nextRevision = (rev, afterApproval) => (rev.length === 1 ? (afterApproval ? `${rev}A` : stepLetter(rev)) : rev.slice(0, -1) + stepLetter(rev.slice(-1)));
const revLetter = n => (n < 26 ? String.fromCharCode(65 + n) : revLetter(Math.floor(n / 26) - 1) + revLetter(n % 26));
const object = data => { if (!data || typeof data !== 'object' || Array.isArray(data)) fail('Expected an object'); return data; };

const VALIDATORS = {
  form_bd: checkForm, form_design: checkForm, form_gate: checkForm,
  bankLines(d) {
    list(d, 'bankLines').forEach(l => {
      if (!Number.isInteger(l.id) || !isNum(l.amount) || !DATE.test(l.date)) fail('A bank line is not valid');
      if (!['OPEN', 'CONFIRMED', 'NOT_OURS'].includes(l.status)) fail('A bank line status is not valid');
      if (!isText(l.ref, 200) || !isText(l.desc, 500) || !isText(l.source, 20) || !isText(l.matchedTo, 300)) fail('Bank line text is not valid');
      if (l.score !== undefined && !isNum(l.score)) fail('A bank line score is not valid');
    });
  },
  nca(d) {
    list(d, 'ncaVersions').forEach(v => {
      if (!Number.isInteger(v.version) || !isNum(v.qty) || v.qty <= 0 || !DATE.test(v.date)) fail('An NCA version is not valid');
      if (!['PENDING', 'APPROVED', 'REJECTED'].includes(v.status)) fail('An NCA status is not valid');
      if (!isText(v.ref, 200) || !isText(v.reason, 1000) || !isText(v.rejectReason, 1000) || !isText(v.by, 120)) fail('NCA text is not valid');
      if (v.savedAt !== undefined && (!isNum(v.savedAt) || v.savedAt < 0)) fail('An NCA version is not valid');
    });
  },
  streams(d) {
    const plan = d.streamPlan;
    if (plan === undefined || plan === null) return;
    if (typeof plan !== 'object' || Array.isArray(plan)) fail('The stream split is not valid');
    const names = plan.names === undefined ? [] : plan.names;
    if (!Array.isArray(names) || names.length > 60 || names.some(n => typeof n !== 'string' || !n.trim() || n.length > 60)) fail('A stream name is not valid');
    const split = plan.split === undefined ? {} : plan.split;
    if (!split || typeof split !== 'object' || Array.isArray(split) || Object.keys(split).length > 120) fail('The stream split is not valid');
    const ids = new Set();
    Object.entries(split).forEach(([lineId, pieces]) => {
      if (!SAFE_KEY.test(lineId) || !Array.isArray(pieces) || pieces.length > 30) fail('The stream split is not valid');
      pieces.forEach(pc => {
        if (!pc || typeof pc !== 'object' || !SAFE_KEY.test(String(pc.id || '')) || ids.has(pc.id)) fail('A stream piece is not valid');
        ids.add(pc.id);
        // A piece is a building type of the line (18 Dec 2026); pieces from the old stream split carry a stream instead
        const hasType = typeof pc.type === 'string' && pc.type.length <= 80;
        const hasStream = typeof pc.stream === 'string' && pc.stream.trim() && pc.stream.length <= 60;
        if (!hasType && !hasStream) fail('A building type piece needs a building type');
        if (!isNum(pc.m2) || pc.m2 < 0 || pc.m2 > 10000000) fail('A stream piece m² is not valid');
      });
    });
  },
  lines(d) {
    const lines = list(d, 'mr11Lines');
    if (lines.length > 120) fail('There are too many MR11 lines');
    lines.forEach(l => {
      if (!l || typeof l !== 'object' || Array.isArray(l)) fail('An MR11 line is not valid');
      if (!SAFE_KEY.test(String(l.id || '')) || !isNum(l.m2) || l.m2 < 0 || l.m2 > 10000000) fail('An MR11 line is not valid');
      if (!isText(l.stream, 60) || !isText(l.blocks, 300) || !isText(l.formwork, 80) || !isText(l.product, 80) || !isText(l.terms, 80) || !isText(l.label, 500)) fail('MR11 line text is not valid');
      // Props, WPB, waler & accessories: supplied or not, and the rate in USD/m²
      if (l.props !== undefined && typeof l.props !== 'boolean') fail('An MR11 line is not valid');
      // Which of props, WPB, waler and accessories MFE supplies, each ticked on its own
      if (l.supply !== undefined) {
        const s = l.supply;
        if (!s || typeof s !== 'object' || Array.isArray(s) || Object.keys(s).some(k => !['props', 'wpb', 'waler', 'acc'].includes(k)) || Object.values(s).some(v => typeof v !== 'boolean')) fail('An MR11 line is not valid');
      }
      if (l.propsRate !== undefined && l.propsRate !== null && (!isNum(l.propsRate) || l.propsRate < 0 || l.propsRate > 100000)) fail('An MR11 line is not valid');
      // A line's own selling price in USD per m². needsPrice marks a line that must still get one
      if (l.price !== undefined && l.price !== null && (!isNum(l.price) || l.price < 0 || l.price > 1000000)) fail('An MR11 line price is not valid');
      if (l.needsPrice !== undefined && typeof l.needsPrice !== 'boolean') fail('An MR11 line price is not valid');
      // A line's own monthly forecast: up to 6 months of m²
      if (l.months !== undefined && (!Array.isArray(l.months) || l.months.length > 6 || l.months.some(m => !isNum(m) || m < 0 || m > 10000000))) fail('An MR11 line forecast is not valid');
      // A line's chosen forecast months: each a calendar month ("2027-03") with its % of the line
      // (pct, 0-100), or its m² in forecasts saved before that (value); a month once per line
      if (l.forecast !== undefined) {
        if (!Array.isArray(l.forecast) || l.forecast.length > 12) fail('An MR11 line forecast is not valid');
        l.forecast.forEach(f => {
          if (!f || typeof f !== 'object' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(f.month))) fail('An MR11 line forecast is not valid');
          const ok = f.pct !== undefined ? isNum(f.pct) && f.pct >= 0 && f.pct <= 100 : isNum(f.value) && f.value >= 0 && f.value <= 10000000;
          if (!ok) fail('An MR11 line forecast is not valid');
        });
        if (new Set(l.forecast.map(f => f.month)).size !== l.forecast.length) fail('A month can only be used once in a line forecast');
      }
    });
    // Two lines may share a formwork and product type (Tower A and Tower B each have their own), but not an id
    if (new Set(lines.map(l => l.id)).size !== lines.length) fail('Two MR11 lines have the same id');
    // Each tower's contract LME in USD/MT; null while it is still to be filled in
    if (d.towerLme !== undefined) {
      const t = d.towerLme;
      if (!t || typeof t !== 'object' || Array.isArray(t) || Object.keys(t).length > 200
        || !Object.entries(t).every(([k, v]) => k.trim() && k.length <= 300 && (v === null || (isNum(v) && v >= 0 && v <= 100000)))) fail('A tower\'s contract LME is not valid');
    }
    // Each tower or block with BD's estimated NCA m², then the actual NCA m²
    if (d.blockNca !== undefined) {
      const b = list(d, 'blockNca');
      if (b.length > 100) fail('There are too many blocks');
      b.forEach(x => {
        const m2 = v => v === null || v === undefined || (isNum(v) && v >= 0 && v <= 10000000);
        if (!x || typeof x !== 'object' || !SAFE_KEY.test(String(x.id || '')) || typeof x.block !== 'string' || !x.block.trim() || x.block.length > 80 || !m2(x.est) || !m2(x.actual)) fail('A block NCA is not valid');
      });
    }
    // LME type, contract LME, freeze adjustment, aluminium and freight for each product type
    if (d.typePricing !== undefined) {
      const tp = d.typePricing;
      if (!tp || typeof tp !== 'object' || Array.isArray(tp)) fail('Pricing by product type is not valid');
      const entries = Object.entries(tp);
      if (entries.length > 30) fail('There are too many product types');
      const amount = v => isNum(v) && Math.abs(v) <= 100000;
      entries.forEach(([type, p]) => {
        const ok = type.length > 0 && type.length <= 80 && p && typeof p === 'object' && !Array.isArray(p)
          && ['Variable', 'Fixed', 'Freeze'].includes(p.lmeMode)
          && (p.lmeBase === null || p.lmeBase === undefined || (isNum(p.lmeBase) && p.lmeBase >= 0 && p.lmeBase <= 100000))
          && amount(p.freezeAdj) && amount(p.aluminium) && amount(p.freight)
          && (p.lmeDate === undefined || p.lmeDate === '' || (typeof p.lmeDate === 'string' && DATE.test(p.lmeDate)));
        if (!ok) fail('Pricing by product type is not valid');
      });
    }
  },
  lineFinance: d => checkLineTrack(d, 'lineFinance'),
  lineProduction: d => checkLineTrack(d, 'lineProduction'),
  lineDispatch: d => checkLineTrack(d, 'lineDispatch'),
  lineSite: d => checkLineTrack(d, 'lineSite'),
  // The rules are administrators' only. They carry the system LME cash price (USD/MT), read automatically
  // each day (server/lme.js) or keyed in by an administrator
  rules(d) {
    const l = d.lmeCash;
    if (l === undefined || l === null) return;
    if (typeof l !== 'object' || Array.isArray(l) || !isNum(l.value) || l.value <= 0 || l.value > 100000 || !DATE.test(String(l.date || ''))
      || !isText(l.by, 120) || (l.prev !== undefined && l.prev !== null && !isNum(l.prev))
      // Read automatically (server/lme.js): auto, and the Malaysian day it was last confirmed as the latest
      || (l.auto !== undefined && typeof l.auto !== 'boolean') || (l.checked !== undefined && !DATE.test(String(l.checked)))
      // An administrator's override: the day of the LME price it replaced
      || (l.basis !== undefined && !DATE.test(String(l.basis)))) fail('The LME cash price is not valid');
  },
  projects(d) {
    const list = Array.isArray(d.projects) ? d.projects : d.projects === undefined ? [] : fail('projects must be a list');
    if (list.length > 200) fail('There are too many projects');
    list.forEach(p => {
      if (!p || !SAFE_KEY.test(String(p.id || '')) || !isText(p.name, 120) || !isText(p.createdAt, 40)) fail('A project is not valid');
    });
    // Lost projects, by project id: the status it had, when, why and who, and its figures that day
    if (d.lost !== undefined) {
      if (!d.lost || typeof d.lost !== 'object' || Array.isArray(d.lost)) fail('Lost projects must be an object');
      const entries = Object.entries(d.lost);
      if (entries.length > 200) fail('There are too many lost projects');
      entries.forEach(([id, r]) => {
        const ok = SAFE_KEY.test(id) && r && typeof r === 'object' && !Array.isArray(r)
          && LOST_STAGES.includes(r.before) && DATE.test(String(r.date || ''))
          && typeof r.remark === 'string' && r.remark.trim().length >= 3 && r.remark.length <= 500
          && typeof r.by === 'string' && r.by.length <= 120 && isText(r.name, 160) && isText(r.projectNo, 40)
          && isNum(r.ncaM2) && r.ncaM2 >= 0 && isNum(r.value) && r.value >= 0;
        if (!ok) fail('A lost project is not valid');
      });
    }
    // Projects in the recycle bin and completed projects, by project id: who, when, and the project's
    // name and figures that day (18 Dec 2026). purged lists the ids deleted for good.
    ['deleted', 'completed'].forEach(key => {
      const v = d[key];
      if (v === undefined) return;
      if (!v || typeof v !== 'object' || Array.isArray(v)) fail('That project list is not valid');
      const entries = Object.entries(v);
      if (entries.length > 200) fail('There are too many projects in that list');
      entries.forEach(([id, r]) => {
        const ok = SAFE_KEY.test(id) && r && typeof r === 'object' && !Array.isArray(r) && DATE.test(String(r.date || ''))
          && typeof r.by === 'string' && r.by.length <= 120 && isText(r.name, 160) && isText(r.projectNo, 40)
          && isNum(r.ncaM2) && r.ncaM2 >= 0 && isNum(r.value) && r.value >= 0;
        if (!ok) fail(key === 'deleted' ? 'A deleted project is not valid' : 'A completed project is not valid');
      });
    });
    if (d.deleted && d.completed && Object.keys(d.deleted).some(id => d.completed[id])) fail('A project cannot be both deleted and completed');
    if (d.purged !== undefined && (!Array.isArray(d.purged) || d.purged.length > 500 || !d.purged.every(id => typeof id === 'string' && SAFE_KEY.test(id)))) fail('The deleted project list is not valid');
  },
  summary(d) {
    if (JSON.stringify(d).length > 400000) fail('The project summary is too large');
    if (d.lines !== undefined && (!Array.isArray(d.lines) || d.lines.length > 600)) fail('The project summary is not valid');
    if (!isText(d.name, 160)) fail('The project summary is not valid');
  },
  shell(d) {
    list(d, 'shellRevisions').forEach(r => {
      if (!Number.isInteger(r.rev) || !isText(r.status, 60) || !isText(r.date, 20) || !isText(r.remarks, 500)) fail('A Shell Plan revision is not valid');
    });
    // Each building part's shell plan, with its revisions: only the newest can still be open; the
    // earlier ones are approved or not approved. Revision letters (18 Dec 2026): A, then after a
    // rejection the next letter (B), after an approval a second letter (BA), and a two-letter revision
    // moves its second letter (BA -> BB). Plans saved before kept A, B, C after each approval.
    const plans = list(d, 'shellPlans');
    if (plans.length > 300) fail('There are too many shell plans');
    const revOk = (r, i, revs) => {
      if (!r || typeof r.rev !== 'string') return false;
      if (i === 0) return r.rev === 'A';
      const prev = revs[i - 1], approved = prev.status === 'Approved';
      return r.rev === nextRevision(prev.rev, approved) || (approved && r.rev === revLetter(i) && revs.slice(0, i).every(x => x.status === 'Approved'));
    };
    plans.forEach(p => {
      const ok = p && SAFE_KEY.test(String(p.id || '')) && typeof p.stream === 'string' && p.stream.length <= 60 && typeof p.type === 'string' && p.type.trim() && p.type.length <= 80
        && Array.isArray(p.revs) && p.revs.length > 0 && p.revs.length <= 100 && p.revs.every((r, i) => revOk(r, i, p.revs)
          && SHELL_STATUS.includes(r.status) && (r.sent === undefined || typeof r.sent === 'boolean')
          && (DATE.test(String(r.date || '')) || (r.date === '' && r.status !== 'Approved')) && isText(r.remarks, 500) && isText(r.by, 120)
          && (i === p.revs.length - 1 ? r.status !== 'Not Approved' : ['Approved', 'Not Approved'].includes(r.status)));
      if (!ok) fail('A shell plan is not valid');
    });
    if (new Set(plans.map(p => p.id)).size !== plans.length) fail('A shell plan is not valid');
    // A building broken down into levels: [{ id, block, level, m2 }]
    list(d, 'levels').forEach(l => {
      if (!l || !SAFE_KEY.test(String(l.id || '')) || typeof l.block !== 'string' || l.block.length > 80 || typeof l.level !== 'string' || !l.level.trim() || l.level.length > 40
        || !(l.m2 === null || l.m2 === undefined || (isNum(l.m2) && l.m2 >= 0 && l.m2 <= 10000000))) fail('A building level is not valid');
    });
    if (list(d, 'levels').length > 500) fail('There are too many levels');
  },
  // Finance: the project's POs (several, and they can come after delivery)
  finance(d) {
    const pos = list(d, 'purchaseOrders');
    if (pos.length > 200) fail('There are too many POs');
    pos.forEach(p => {
      if (!p || !SAFE_KEY.test(String(p.id || '')) || typeof p.no !== 'string' || !p.no.trim() || p.no.length > 60 || !(p.date === '' || p.date === undefined || DATE.test(p.date))
        || !(p.amount === null || p.amount === undefined || (isNum(p.amount) && p.amount >= 0 && p.amount <= 1e12))
        || !(p.m2 === null || p.m2 === undefined || (isNum(p.m2) && p.m2 >= 0 && p.m2 <= 10000000)) || !isText(p.note, 300)) fail('A PO is not valid');
      // POs are no longer linked to shipments (16 Dec 2026); links saved before still load
      if (p.shipments !== undefined && (!Array.isArray(p.shipments) || p.shipments.length > 20
        || p.shipments.some(x => typeof x !== 'string' || !x.trim() || x.length > 80) || new Set(p.shipments).size !== p.shipments.length)) fail('A PO is not valid');
    });
    // Payments keyed in by hand, each against a payment line (idx), in USD and as received
    const CURRENCIES = ['USD', 'MYR', 'EUR'];
    const amount = v => isNum(v) && v > 0 && v <= 1e12;
    const receipts = list(d, 'payReceipts');
    if (receipts.length > 1000) fail('There are too many payments');
    receipts.forEach(r => {
      if (!r || !SAFE_KEY.test(String(r.id || '')) || !Number.isInteger(r.idx) || r.idx < 0 || r.idx > 50 || !amount(r.amount) || !amount(r.local) || !amount(r.rate)
        || !CURRENCIES.includes(r.currency) || !DATE.test(String(r.date || '')) || !isText(r.note, 300) || !isText(r.by, 120)) fail('A payment is not valid');
    });
    if (new Set(receipts.map(r => r.id)).size !== receipts.length) fail('A payment is not valid');
    // Invoices issued: the amount and the FX rate fixed that day, by payment line
    if (d.payInvoices !== undefined) {
      const entries = Object.entries(object(d.payInvoices));
      if (entries.length > 51 || !entries.every(([k, v]) => /^\d{1,2}$/.test(k) && v && CURRENCIES.includes(v.currency) && amount(v.rate) && isNum(v.usd) && v.usd >= 0 && v.usd <= 1e12 && DATE.test(String(v.date || '')) && isText(v.by, 120))) fail('An invoice is not valid');
    }
  },
  planning(d) {
    const ids = v => v === undefined || (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 500
      && Object.entries(v).every(([k, x]) => k.length <= 90 && /^[A-Za-z0-9:~-]+$/.test(k) && x && typeof x === 'object' && !Array.isArray(x) && (x.date === undefined || DATE.test(x.date)) && isText(x.by, 120) && isText(x.state, 20)));
    if (!ids(d.planProduction) || !ids(d.planPast) || !ids(d.poChecks)) fail('Planning records are not valid');
    const projects = list(d, 'planningProjects');
    if (projects.length > 200) fail('There are too many Planning projects');
    projects.forEach(p => {
      const ok = p && /^PL-\d{1,8}$/.test(String(p.id || '')) && typeof p.name === 'string' && p.name.trim() && p.name.length <= 160
        && isText(p.customer, 160) && isText(p.country, 60) && isText(p.pic, 120) && isText(p.formwork, 80) && isText(p.product, 80) && isText(p.shortName, 20) && isText(p.remarks, 500)
        && isNum(p.m2) && p.m2 >= 0 && p.m2 <= 10000000
        && (p.months === undefined || (Array.isArray(p.months) && p.months.length <= 12 && p.months.every(m => m && /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m.month)) && isNum(m.m2) && m.m2 >= 0 && m.m2 <= 10000000)));
      if (!ok) fail('A Planning project is not valid');
    });
  },
  shortNames(d) {
    const m = d.shortNames;
    if (m === undefined) return;
    if (!m || typeof m !== 'object' || Array.isArray(m) || Object.keys(m).length > 2000
      || !Object.entries(m).every(([k, v]) => k.length <= 90 && /^[A-Za-z0-9:~-]+$/.test(k) && typeof v === 'string' && /^[A-Z0-9]{0,5}$/.test(v))) fail('Short names must be up to 5 letters or numbers');
    const used = Object.values(m).filter(Boolean);
    if (new Set(used).size !== used.length) fail('Two projects cannot have the same short name');
  },
  priceCurrencies(d) {
    const m = d.priceCurrencies;
    if (m === undefined) return;
    if (!m || typeof m !== 'object' || Array.isArray(m) || Object.keys(m).length > 2000
      || !Object.entries(m).every(([k, v]) => k.length <= 90 && /^[A-Za-z0-9:~-]+$/.test(k) && typeof v === 'string' && /^[A-Z]{3}$/.test(v))) fail('The other currencies are not valid');
  },
  viacronMap(d) {
    const m = d.viacronMap;
    if (m === undefined) return;
    const target = /^(__skip|[A-Za-z0-9][A-Za-z0-9-]{0,40})$/;
    const ok = (o, key) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length <= 5000
      && Object.entries(o).every(([k, v]) => key.test(k) && typeof v === 'string' && target.test(v));
    if (!m || typeof m !== 'object' || Array.isArray(m) || Object.keys(m).some(k => !['projects', 'lines'].includes(k))
      || !ok(m.projects || {}, /^[A-Z0-9]{1,20}$/) || !ok(m.lines || {}, /^[A-Z0-9]{1,20}\|[A-Z0-9 ._/-]{0,60}$/)) fail('The remembered Viacron choices are not valid');
  },
  containers(d) {
    const items = list(d, 'containers');
    if (items.length > 3000) fail('There are too many containers');
    items.forEach(c => {
      const ok = c && SAFE_KEY.test(String(c.id || '')) && isText(c.project, 90) && isText(c.name, 160)
        && typeof c.booking === 'string' && (c.booking.trim() || c.mode === 'Local') && c.booking.length <= 80
        && (c.mode === undefined || ['Local', 'Overseas'].includes(c.mode)) && isText(c.line, 60) && isText(c.lineName, 160)
        && isText(c.haulier, 120) && isText(c.truck, 40) && isText(c.dest, 160)
        && [c.sent, c.atd, c.delivered].every(v => v === undefined || v === '' || DATE.test(String(v)))
        // Sailed is for overseas containers, delivered to site for local ones; either comes after leaving the warehouse
        && !(c.atd && (c.mode === 'Local' || !c.sent || c.atd < c.sent)) && !(c.delivered && (c.mode !== 'Local' || !c.sent || c.delivered < c.sent))
        && isText(c.container, 40) && ['20ft', '40ft'].includes(c.size)
        && (c.m2 === null || c.m2 === undefined || (isNum(c.m2) && c.m2 >= 0 && c.m2 <= 1000000))
        && isText(c.vessel, 120) && isText(c.pod, 120) && (c.etd === undefined || c.etd === '' || DATE.test(String(c.etd)))
        && isText(c.note, 300) && isText(c.by, 120);
      if (!ok) fail('A container is not valid');
    });
  },
  siteStatus(d) {
    const items = list(d, 'siteItems');
    if (items.length > 2000) fail('There are too many site items');
    items.forEach(s => {
      const ok = s && SAFE_KEY.test(String(s.id || '')) && isText(s.project, 90) && isText(s.customer, 160) && isText(s.name, 160) && isText(s.country, 60) && isText(s.pic, 120)
        && typeof s.item === 'string' && s.item.trim() && s.item.length <= 200 && DATE.test(String(s.needed || ''))
        && ['Waiting', 'On the way', 'Delivered', 'Late'].includes(s.status) && isText(s.note, 500);
      if (!ok) fail('A site item is not valid');
    });
  },
  attachments(d) {
    const files = list(d, 'attachFiles');
    if (files.length > 300) fail('There are too many attachments');
    files.forEach(f => {
      const ok = f && FILE_ID.test(String(f.id || '')) && ATTACH_DEPTS[f.dept] && /^[a-z]{2,20}$/.test(String(f.kind || ''))
        && typeof f.name === 'string' && f.name.trim() && f.name.length <= 160 && isNum(f.size) && f.size >= 0 && f.size <= 5000000
        && isText(f.type, 100) && isText(f.by, 120) && isText(f.at, 40) && isText(f.note, 300)
        // A PO document names the PO it belongs to
        && (f.po === undefined || SAFE_KEY.test(String(f.po)));
      if (!ok) fail('An attachment is not valid');
    });
  },
  items(d) {
    list(d, 'items').forEach(i => {
      if (!Number.isInteger(i.id) || !SAFE_KEY.test(i.row) || !['HOLING', 'ACCESSORY'].includes(i.kind)) fail('An item is not valid');
      if (!isNum(i.qtyReq) || !isNum(i.qtyDone) || !isText(i.name, 200) || !isText(i.status, 30)) fail('An item is not valid');
    });
  },
  panels(d) {
    list(d, 'panels').forEach(p => {
      if (!isText(p.code, 40) || !isNum(p.m2) || !isText(p.series, 40) || !isText(p.block, 80) || !isText(p.type, 40)) fail('A panel is not valid');
      if (!['DESIGNED', 'PROCESSED', 'PRODUCED', 'DISPATCHED', 'DELIVERED'].includes(p.stage)) fail('A panel stage is not valid');
    });
    list(d, 'panelLog').forEach(l => { if (!isNum(l.m2) || !isText(l.codes, 500) || !isText(l.stage, 20) || !isText(l.date, 20)) fail('A panel log entry is not valid'); });
    list(d, 'planningSeries').forEach(s => { if (!isNum(s.area) || !isNum(s.processed) || !isText(s.series, 40)) fail('A planning series is not valid'); });
  },
  logistics(d) {
    // Dispatch's daily packaging output
    list(d, 'packLog').forEach(p => {
      if (!p || !SAFE_KEY.test(String(p.id || '')) || !DATE.test(String(p.date || '')) || !isNum(p.m2) || p.m2 < 0 || p.m2 > 1000000
        || !(p.packs === null || p.packs === undefined || (Number.isInteger(p.packs) && p.packs >= 0 && p.packs <= 100000)) || !isText(p.note, 300) || !isText(p.by, 120)) fail('A packaging entry is not valid');
    });
    if (list(d, 'packLog').length > 2000) fail('There are too many packaging entries');
    list(d, 'lorries').forEach(l => {
      if (!/^LORRY-\d{1,6}$/.test(l.id) || !SAFE_KEY.test(l.row) || !DATE.test(l.date) || !isNum(l.m2) || !isNum(l.cap)) fail('A lorry is not valid');
      if (!['Planned', 'Loaded', 'Departed', 'Cancelled'].includes(l.status) || !isText(l.ref, 80) || !isText(l.dest, 200)) fail('A lorry is not valid');
      // The lorry log: a local or an outstation lorry (older booked lorries have no kind)
      if (l.kind !== undefined && !['Local', 'Outstation'].includes(l.kind)) fail('A lorry is not valid');
      if (!isText(l.note, 300) || !isText(l.by, 120)) fail('A lorry is not valid');
    });
    list(d, 'etdLog').forEach(e => { if (!isText(e.date, 20) || !isText(e.reason, 500) || !isText(e.who, 120)) fail('An ETD entry is not valid'); });
    if (d.sailedM2 !== undefined && !isNum(d.sailedM2)) fail('Sailed m² must be a number');
  },
  site(d) {
    list(d, 'siteRegister').forEach(s => { if (!isNum(s.m2)) fail('Site progress must be a number'); });
    if (d.siteProgressM2 !== undefined && !isNum(d.siteProgressM2)) fail('Site progress must be a number');
  },
  releases(d) { list(d, 'releases').forEach(r => { if (!SAFE_KEY.test(r.row) || !isText(r.reason, 1000)) fail('A release is not valid'); }); },
  referenceRows(d) {
    Object.entries(object(d.rows || {})).forEach(([key, r]) => {
      if (!SAFE_KEY.test(key) || !isNum(r.shippedM2) || !isText(r.advStatus, 60) || !isText(r.readinessState, 60)) fail('A row update is not valid');
    });
  },
  approvals(d) {
    list(d, 'approvals').forEach(a => {
      if (!Number.isInteger(a.id) || !SAFE_KEY.test(a.row) || !['EDIT', 'DELETE'].includes(a.type)) fail('An approval is not valid');
      // 'nca' (the NCA no. column, now removed) stays accepted so older saved edits still load and save;
      // the page no longer offers it
      if (a.type === 'EDIT' && !['country', 'pic', 'status', 'po', 'nca', 'incoterms'].includes(a.field)) fail('That column cannot be edited');
      if (!['PENDING', 'APPROVED', 'REJECTED', 'UNDONE', 'LAPSED', 'REPLACED'].includes(a.status)) fail('An approval status is not valid');
    });
  },
  reminders(d) {
    list(d, 'reminders').forEach(r => {
      if (!/^own-\d+$/.test(r.id) || !DATE.test(r.date) || !SAFE_KEY.test(r.dept) || !isText(r.title, 300)) fail('A reminder is not valid');
    });
    list(d, 'doneReminders').forEach(id => { if (!/^[A-Za-z0-9-]{1,80}$/.test(id)) fail('A reminder id is not valid'); });
    Object.keys(object(d.alertDecisions || {})).forEach(k => { if (!/^[A-Za-z0-9_:. -]{1,120}$/.test(k)) fail('An alert id is not valid'); });
  },
  reports(d) { list(d, 'reports').forEach(r => { if (!Number.isInteger(r.id) || !isText(r.date, 20) || !isText(r.trigger, 60)) fail('A report is not valid'); }); },
  comments(d) {
    Object.entries(object(d.comments || {})).forEach(([k, entries]) => {
      if (!SAFE_KEY.test(k) || !Array.isArray(entries)) fail('A comment row is not valid');
      entries.forEach(checkEntry);
    });
  },
  activity(d) { list(d, 'activity').forEach(checkEntry); },
  updates(d) { list(d, 'updates').forEach(checkEntry); },
  notes(d) { list(d, 'notes').forEach(checkEntry); }
};

function checkEntry(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) fail('A log entry is not valid');
  Object.values(e).forEach(value => { if (!['string', 'boolean', 'number'].includes(typeof value) && value !== null) fail('A log entry is not valid'); if (typeof value === 'string' && value.length > 2000) fail('A log entry is too long'); });
}

// A department's figures per MR11 line: { lineId: { field: number, date, short text, true/false or null } }
function checkLineTrack(d, key) {
  const v = d[key];
  if (v === undefined) return;
  const lines = object(v);
  if (Object.keys(lines).length > 600) fail('There are too many MR11 lines');
  Object.entries(lines).forEach(([id, entry]) => {
    if (!SAFE_KEY.test(id)) fail('An MR11 line is not valid');
    Object.entries(object(entry)).forEach(([field, x]) => {
      const ok = x === null || typeof x === 'boolean' || (isNum(x) && x >= 0 && x <= 100000000000) || (typeof x === 'string' && x.length <= 40);
      if (!/^[a-zA-Z][a-zA-Z0-9]{0,29}$/.test(field) || !ok) fail('A line figure is not valid');
    });
  });
}

function checkForm(d) {
  Object.entries(object(d.values || {})).forEach(([id, v]) => {
    if (!/^[a-z0-9-]{2,40}$/.test(id) || !isText(v, 500)) fail('A form field is not valid');
  });
}

// PostgreSQL stores JSON keys in its own order, so comparisons must not depend on key order
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).filter(k => value[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}
const same = (a, b) => canonical(a) === canonical(b);

// NCA revisions need no approval: a new one counts as soon as it is saved. For 10 minutes after
// saving (savedAt), a revision can be edited (reference, date, qty, reason) or, if it is the newest,
// deleted, to fix a typo. After that it is locked for everyone, and a change needs a new revision.
const NCA_EDIT_MS = 10 * 60 * 1000;
const NCA_GRACE_MS = 60 * 1000;
const NCA_EDITABLE_FIELDS = ['ref', 'date', 'qty', 'reason'];
function checkNcaRevisions(before, after, now = Date.now()) {
  const old = before?.ncaVersions || [];
  const next = after.ncaVersions || [];
  const open = v => isNum(v.savedAt) && v.status !== 'REJECTED' && now - v.savedAt < NCA_EDIT_MS + NCA_GRACE_MS;
  const strip = v => Object.fromEntries(Object.entries(v).filter(([k]) => !NCA_EDITABLE_FIELDS.includes(k)));
  let i = 0;
  old.forEach((o, k) => {
    const n = next[i];
    if (n && n.version === o.version) {
      i++;
      if (same(n, o)) return;
      if (!open(o)) fail('That NCA revision is locked: it can only be changed for 10 minutes after saving. Save a new revision instead');
      if (!same(strip(n), strip(o))) fail('Only the reference, date, quantity and reason of an NCA revision can be edited');
      return;
    }
    // Missing from the new list: deleted
    if (k !== old.length - 1) fail('Only the newest NCA revision can be deleted');
    if (!open(o)) fail('That NCA revision is locked: it can only be deleted for 10 minutes after saving');
  });
  const top = Math.max(0, ...old.map(v => v.version));
  next.slice(i).forEach(v => {
    if (v.version <= top) fail('NCA revisions must keep their order');
    if (v.status !== 'APPROVED') fail('A new NCA revision counts as soon as it is saved');
    if (!isNum(v.savedAt) || v.savedAt > now + 5 * 60 * 1000) fail('A new NCA revision needs the time it was saved. Check this computer\'s clock');
  });
  if (old.some(v => v.status !== 'REJECTED') && !next.some(v => v.status !== 'REJECTED')) fail('The project must keep an NCA');
}

// Status changes only an administrator may make, even on a list everyone can add to
function checkRoleRules(name, before, after, user, newProject) {
  const admin = user.roles.includes('ADMIN');
  const finance = user.roles.includes('FINANCE');
  // The first save of a project's NCA (a new project, or one whose NCA was never saved) sets where
  // its history starts; after that see checkNcaRevisions
  if (name === 'nca' && before) checkNcaRevisions(before, after);
  else if (name === 'nca' && (after.ncaVersions || []).some(v => v.status === 'PENDING')) fail('A new NCA revision counts as soon as it is saved');
  // An approved shell plan revision is frozen for good, for administrators too
  if (name === 'shell') {
    const next = new Map((after.shellPlans || []).map(p => [p.id, p]));
    (before?.shellPlans || []).forEach(p => (p.revs || []).forEach((r, i) => {
      if (r.status !== 'Approved' && r.status !== 'Not Approved') return;
      const now = next.get(p.id);
      if (!now || now.stream !== p.stream || now.type !== p.type || !same(now.revs[i], r)) fail(`Revision ${r.rev} is approved and frozen. Start the next revision instead`);
    }));
  }
  // Only an administrator deletes, completes, restores or reopens a project. Deleting for good is the
  // server's own step (POST /api/projects/:id/purge), so no save changes that list
  if (name === 'projects') {
    if (!admin && ['deleted', 'completed'].some(k => !same(before?.[k] || {}, after[k] || {}))) fail('Only an administrator can delete, complete or restore a project');
    if (!same(before?.purged || [], after.purged || [])) fail('A project is deleted for good from the recycle bin');
  }
  if (name === 'approvals' && !admin) {
    const old = new Map((before?.approvals || []).map(a => [a.id, a]));
    (after.approvals || []).forEach(a => {
      const prior = old.get(a.id);
      if (prior ? (!same(prior, a) && !(prior.status === 'APPROVED' && a.status === 'LAPSED')) : a.status !== 'PENDING') fail('Only an administrator can decide changes');
    });
  }
  // A department's documents: only that department (or an administrator) adds or removes them
  if (name === 'attachments' && !admin) {
    const may = f => (ATTACH_DEPTS[f.dept] || []).some(r => user.roles.includes(r));
    const key = f => canonical(f);
    const old = new Map((before?.attachFiles || []).map(f => [f.id, f]));
    const next = new Map((after.attachFiles || []).map(f => [f.id, f]));
    next.forEach((f, id) => { const prior = old.get(id); if ((!prior || key(prior) !== key(f)) && !may(f)) fail('Only that department can add its documents'); });
    old.forEach((f, id) => { if (!next.has(id) && !may(f)) fail('Only that department can remove its documents'); });
  }
  if (name === 'bankLines' && !admin && !finance) {
    const old = new Map((before?.bankLines || []).map(l => [l.id, l]));
    (after.bankLines || []).forEach(l => {
      const prior = old.get(l.id);
      if (prior ? !same(prior, l) : (l.status !== 'OPEN' || l.source !== 'Mobile')) fail('Only Finance can confirm or change bank lines');
    });
  }
}

const entryKey = e => { const { who, ...rest } = e; return canonical(rest); };

// The entries that are not stored yet, naming the signed-in person as the author
function newEntries(stored, incoming, author) {
  const seen = new Set((stored || []).map(entryKey));
  return (incoming || []).filter(e => e && typeof e === 'object' && !seen.has(entryKey(e))).map(e => ({ ...e, who: author }));
}
// Adds new entries to what is stored
function mergeList(stored, incoming, author, cap) {
  return [...newEntries(stored, incoming, author), ...(stored || [])].slice(0, cap);
}
function mergeComments(stored, incoming, author) {
  const out = { ...(stored || {}) };
  Object.entries(incoming || {}).forEach(([row, entries]) => {
    if (!Array.isArray(entries)) fail('Comments must be a list');
    const seen = new Set((out[row] || []).map(entryKey));
    out[row] = [...(out[row] || []), ...entries.filter(e => !seen.has(entryKey(e))).map(e => ({ ...e, who: author }))].slice(-200);
  });
  return out;
}

function canWrite(fullName, user) {
  const name = baseName(fullName);
  if (!(name in SECTION_WRITERS)) return false;
  if (user.roles.includes('ADMIN')) return true;
  const writers = SECTION_WRITERS[name];
  return writers === ANYONE || writers.some(r => user.roles.includes(r));
}

function validateSection(fullName, data, before, user) {
  const name = baseName(fullName);
  object(data);
  if (VALIDATORS[name]) VALIDATORS[name](data);
  checkRoleRules(name, before, data, user, name !== fullName);
}

module.exports = { SECTION_WRITERS, MERGED_LISTS, ATTACH_DEPTS, PROJECT_SCOPED, canWrite, validateSection, newEntries, mergeList, mergeComments };
