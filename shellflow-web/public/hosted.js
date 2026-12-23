// Connects the ShellFlow page to the server: real sign-in, access from Admin Permissions, and shared data.
(function () {
  const $id = id => document.getElementById(id);
  document.documentElement.style.visibility = 'hidden';
  // The page's own start-up reads this before anyone has signed in
  appState.roles = [];

  async function api(path, { method = 'GET', body } = {}) {
    const res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || 'The server could not complete that.');
      err.status = res.status;
      err.code = data.code;
      throw err;
    }
    return data;
  }

  // ----- Which part of the shared data each piece of the page belongs to -----
  const FORM_PATTERNS = { form_bd: /^(bd-|pt-)/, form_design: /^(sp-|des-(start|est|act|status|level|final|dcf|holing|acc|remarks))/ };
  // (form_gate held the 4-way boxes and the freight booking, removed on 18 Dec 2026; saved copies stay on the server)
  const SECTION_KEYS = {
    finance: ['advanceCleared', 'advanceReceived', 'advanceDate', 'otherPaid', 'purchaseOrders', 'payReceipts', 'payInvoices'],
    bankLines: ['bankLines'],
    nca: ['ncaVersions'],
    shell: ['shellRevisions', 'levels', 'shellPlans'],
    items: ['items'],
    panels: ['panels', 'panelLog', 'planningSeries'],
    yard: ['yardEvidence', 'confirmOver'],
    logistics: ['lorries', 'etdLog', 'sailedM2', 'packLog'],
    site: ['siteRegister', 'siteProgressM2'],
    releases: ['releases'],
    rules: ['rules', 'lmeCash'],
    approvals: ['approvals'],
    reminders: ['reminders', 'doneReminders', 'alertDecisions'],
    reports: ['reports'],
    activity: ['activity'],
    updates: ['updates'],
    notes: ['notes'],
    comments: ['comments'],
    lines: ['mr11Lines', 'typePricing', 'blockNca', 'towerLme'],
    // Planning's records across projects, Site Status, and each project's attached documents
    planning: ['planningProjects', 'planProduction', 'planPast', 'poChecks'],
    siteStatus: ['siteItems'],
    containers: ['containers'],
    // Each project's short name (Planning sets it, BD may change it)
    shortNames: ['shortNames'],
    // The other currency each project's price is also shown in (MR11 table)
    priceCurrencies: ['priceCurrencies'],
    // Where earlier Viacron uploads put short names that match no MR11 project (viacron-upload.js)
    viacronMap: ['viacronMap'],
    attachments: ['attachFiles'],
    // Shell Plan's split of each MR11 line into streams (the actual NCA m²)
    streams: ['streamPlan'],
    lineFinance: ['lineFinance'], lineProduction: ['lineProduction'], lineDispatch: ['lineDispatch'], lineSite: ['lineSite']
  };
  const WRITERS = {
    form_bd: ['BD'], form_design: ['SHELLPLAN', 'DESIGN'], form_gate: ['PLANNING', 'PRODUCTION', 'DISPATCH'], finance: ['FINANCE'], bankLines: null,
    nca: ['BD', 'SHELLPLAN', 'DESIGN'], shell: ['SHELLPLAN', 'DESIGN'], items: ['DESIGN', 'PRODUCTION'], panels: ['PLANNING', 'PRODUCTION', 'DISPATCH'], yard: ['PRODUCTION', 'DISPATCH'],
    logistics: ['DISPATCH'], site: null, releases: [], rules: [], referenceRows: ['FINANCE', 'DISPATCH'],
    approvals: null, reminders: null, reports: null, activity: null, updates: null, notes: null, comments: null, lines: ['BD'], streams: ['SHELLPLAN', 'DESIGN'],
    lineFinance: ['FINANCE'], lineProduction: ['PLANNING', 'PRODUCTION'], lineDispatch: ['DISPATCH'], lineSite: ['DISPATCH'],
    projects: ['BD'], summary: null, planning: ['PLANNING'], siteStatus: ['SITE', 'DISPATCH'], containers: ['DISPATCH'], shortNames: ['BD', 'PLANNING'], priceCurrencies: ['BD'], viacronMap: ['PRODUCTION'], attachments: null
  };
  const mayWrite = name => {
    if (appState.roles.includes('ADMIN')) return true;
    const writers = WRITERS[name];
    return writers === null || (writers || []).some(r => appState.roles.includes(r));
  };

  // ----- Projects -----
  // Each project keeps its own copy of the project sections, saved as name@projectId; the first
  // project (P1) keeps the plain names. Which project this browser works on is its own choice.
  const SCOPED = new Set(['form_bd', 'form_design', 'form_gate', 'finance', 'nca', 'shell', 'items', 'panels', 'yard', 'logistics', 'site', 'approvals', 'lines', 'streams', 'lineFinance', 'lineProduction', 'lineDispatch', 'lineSite', 'summary', 'attachments']);
  let PROJECT = 'P1';
  try { PROJECT = localStorage.getItem('mr11.project') || 'P1'; } catch {}
  window.MR11_ACTIVE_PROJECT = PROJECT;
  window.MR11_PROJECTS = [];
  window.MR11_OTHERS = {};
  const fullName = n => (SCOPED.has(n) && PROJECT !== 'P1' ? `${n}@${PROJECT}` : n);
  const seen = {};
  // Other projects' production and dispatch figures, so the Production and Logistics tables can
  // show and edit every project at once
  const TRACK_KEYS = ['lineProduction', 'lineDispatch'];
  const OTHER_TRACK = {};
  // Other projects' Design forms, so Design's master table can change their Shell Plan and Design status
  const OTHER_FORM = {};
  // From the server's names to this page's: this project's copy, the shared sections, and
  // the other projects' summaries (which MR11 lists)
  // The project list, with lost projects, the recycle bin, completed projects and the ids deleted for good
  function readProjectList(d) {
    d = d || {};
    window.MR11_PROJECTS = d.projects || [];
    window.MR11_LOST = d.lost || {};
    window.MR11_BIN = d.deleted || {};
    window.MR11_DONE = d.completed || {};
    window.MR11_PURGED = d.purged || [];
  }
  function localize(all) {
    const mine = {};
    let others = false;
    Object.entries(all || {}).forEach(([key, sec]) => {
      seen[key] = sec.version;
      const m = /^([A-Za-z_]+)@(.+)$/.exec(key);
      const base = m ? m[1] : key, id = m ? m[2] : 'P1';
      if (base === 'summary') {
        if (id === PROJECT) versions.summary = sec.version;
        else { window.MR11_OTHERS[id] = sec.data; others = true; }
        return;
      }
      if (base === 'projects') { readProjectList(sec.data); versions.projects = sec.version; return; }
      if (SCOPED.has(base)) {
        if (id === PROJECT) mine[base] = sec;
        else if (TRACK_KEYS.includes(base)) (OTHER_TRACK[id] = OTHER_TRACK[id] || {})[base] = { data: sec.data || {}, version: sec.version };
        else if (base === 'form_design') OTHER_FORM[id] = { data: sec.data || {}, version: sec.version };
        return;
      }
      if (!m) mine[key] = sec;
    });
    if (others && typeof window.mr11InjectOthers === 'function') window.mr11InjectOthers();
    return mine;
  }
  // A project that has nothing saved yet starts clean: its name, its NCA if BD knew it, one empty line,
  // no history. With no NCA the line starts at 0 m² and the first estimate BD enters logs NCA v1.
  // Any project other than the first starts without the first project's sample figures. Done after the
  // snapshot, so whoever may save the figures saves the correction.
  function resetSampleFigures(mine) {
    if (PROJECT === 'P1') return;
    // (startNewProject has just filled a brand-new project, its first NCA included)
    if (mine.form_bd) Object.entries(EMPTY).forEach(([name, empty]) => { if (!mine[name]) Object.assign(appState, copyOf(empty)); });
    const revs = appState.shellRevisions || [];
    if (revs.length === 1 && revs[0].date === '2026-11-01' && revs[0].remarks === 'Client frozen shell') appState.shellRevisions = [];
    clearSampleDesign(!mine.form_design, mine.form_design && (mine.form_design.data || {}).values);
    recalculateCommercial();
    validateShellPlanSchedule();
    validateDesignSchedule();
  }
  // Shell Plan and Design start blank too. The page's fields hold the first project's sample figures, and
  // projects added before 16 Dec 2026 saved that copy. Each of the two parts is cleared only where its
  // dates are still exactly the sample's, and only the fields nobody has changed since. Otherwise a
  // field the project has never saved (a part filled in only partly, or a field added later) starts
  // blank as well, instead of showing the sample's value next to the project's own
  const DESIGN_START = {
    sp: { dates: ['sp-start-date', 'sp-sub-date', 'sp-est-date', 'sp-act-date'], clean: { 'sp-rev-select': 'Pending Consultant Drawings', 'sp-remarks': '' } },
    des: { dates: ['des-start-date', 'des-est-date', 'des-act-date'], clean: { 'des-status': 'To Start', 'des-level': '', 'des-final-m2': '', 'des-dcf-multiplier': 'Standard' } }
  };
  function clearSampleDesign(all, saved) {
    const sample = id => (pristine && pristine.fields[id] ? pristine.fields[id].value : '');
    Object.values(DESIGN_START).forEach(part => {
      const copied = part.dates.every(id => $id(id) && $id(id).value === sample(id));
      if (all || copied) {
        part.dates.forEach(id => { $id(id).value = ''; });
        Object.entries(part.clean).forEach(([id, v]) => { const el = $id(id); if (el && (all || el.value === sample(id))) el.value = v; });
        return;
      }
      if (!saved) return;
      const unsaved = id => !Object.prototype.hasOwnProperty.call(saved, id);
      part.dates.forEach(id => { if (unsaved(id) && $id(id)) $id(id).value = ''; });
      Object.entries(part.clean).forEach(([id, v]) => { const el = $id(id); if (el && unsaved(id)) el.value = v; });
    });
  }
  // What a project other than the first has in a part nobody has saved yet: nothing, not the sample
  const EMPTY = {
    finance: { advanceCleared: false, advanceReceived: null, advanceDate: '', otherPaid: {}, purchaseOrders: [], payReceipts: [], payInvoices: {} },
    nca: { ncaVersions: [] }, shell: { shellRevisions: [], levels: [], shellPlans: [] }, items: { items: [] },
    panels: { panels: [], panelLog: [], planningSeries: [] }, yard: { yardEvidence: [], confirmOver: false },
    logistics: { lorries: [], etdLog: [], sailedM2: 0, packLog: [] }, site: { siteRegister: [], siteProgressM2: 0 }
  };
  function startNewProject() {
    let plan = {};
    try { plan = JSON.parse(sessionStorage.getItem('mr11.newProject') || '{}'); } catch {}
    sessionStorage.removeItem('mr11.newProject');
    const listed = (window.MR11_PROJECTS || []).find(x => x.id === PROJECT) || {};
    const name = plan.name || listed.name || 'New project';
    const nca = plan.nca > 0 ? plan.nca : 0;
    const set = (id, v) => { const el = $id(id); if (el) el.value = v; };
    set('bd-project-name', name); set('bd-short-name', ''); set('bd-project-no', ''); set('bd-po-no', ''); set('bd-identified-date', ''); set('bd-location', '');
    appState.ncaVersions = nca > 0 ? [{ version: 1, ref: 'NCA v1', date: DEMO_TODAY, qty: nca, reason: 'Contract NCA when the project was added', status: 'APPROVED', decidedAt: DEMO_TODAY }] : [];
    // BD's first line, at the NCA as an estimate; Shell Plan splits it into streams later
    appState.mr11Lines = [{ id: 'L1', blocks: '', formwork: appState.formworkType, product: appState.productType, m2: nca, props: false, price: null, needsPrice: true }];
    appState.streamPlan = { names: [], split: {} };
    appState.typePricing = {};
    ['lineFinance', 'lineProduction', 'lineDispatch', 'lineSite'].forEach(k => { appState[k] = {}; });
    Object.assign(appState, { advanceCleared: false, advanceReceived: null, advanceDate: '', otherPaid: {}, payReceipts: [], payInvoices: {}, items: [], panels: [], panelLog: [], planningSeries: [], yardEvidence: [], lorries: [], etdLog: [], sailedM2: 0, siteRegister: [], siteProgressM2: 0, approvals: [], purchaseOrders: [], levels: [], packLog: [], blockNca: [], attachFiles: [] });
    appState.shellRevisions = [];
    appState.shellPlans = [];
    appState.towerLme = {};
    // BD fills these in: a new project does not start with the sample's country, PIC, dates or rates
    ['bd-country-name', 'bd-pic-name', 'bd-building-name', 'bd-blocks-input', 'bd-nca-date', 'bd-po-date', 'bd-lme-base'].forEach(id => set(id, ''));
    ['bd-base-price', 'bd-props-acc'].forEach(id => set(id, 0));
    clearSampleDesign(true);
    propagateBDData();
    recalculateCommercial();
    notify(`New project "${name}" started. Fill in its details here; the other projects are kept.`, 'success');
  }
  window.mr11SaveNow = () => saveNow();
  // Saves now and says whether everything this person may change is on the server
  window.mr11SaveAll = async () => {
    clearTimeout(saveTimer);
    for (let i = 0; saving && i < 100; i++) await new Promise(done => setTimeout(done, 100));
    await saveNow();
    const now = snapshotStrings();
    return !Object.keys(now).some(n => mayWrite(n) && now[n] !== sentSnapshot[n]);
  };
  // One line figure of another project: shown at once, saved to that project's own record
  window.mr11TrackOf = (id, key) => ((OTHER_TRACK[id] || {})[key] || {}).data?.[key] || {};
  window.mr11SaveOtherTrack = async (id, key, lineId, field, value) => {
    const fields = field && typeof field === 'object' ? field : { [field]: value };
    if (!TRACK_KEYS.includes(key) || id === PROJECT) return false;
    const full = id === 'P1' ? key : `${key}@${id}`;
    const patch = data => {
      const lines = { ...((data || {})[key] || {}) };
      const entry = { ...(lines[lineId] || {}) };
      Object.entries(fields).forEach(([f, v]) => { if (v === null) delete entry[f]; else entry[f] = v; });
      lines[lineId] = entry;
      return { [key]: lines };
    };
    const slot = (OTHER_TRACK[id] = OTHER_TRACK[id] || {});
    for (let attempt = 0; attempt < 2; attempt++) {
      const cur = slot[key] || { data: {}, version: 0 };
      const data = patch(cur.data);
      slot[key] = { data, version: cur.version };
      try {
        const res = await api('/state', { method: 'PUT', body: { changes: { [full]: { data, baseVersion: cur.version || 0 } } } });
        const back = (res.sections || {})[full];
        if (back) { slot[key] = { data: back.data || {}, version: back.version }; seen[full] = back.version; }
        if (res.saved.includes(full)) return true;
        if (res.denied.length) { notify('Your role cannot change that, so it was not saved.', 'error'); return false; }
        if (res.invalid.length) { notify(res.invalid[0].error, 'error'); return false; }
        // Someone else saved that project just now: put this one change on their copy and try again
      } catch (err) {
        slot[key] = cur;
        handleApiError(err, 'Your change could not be saved. Please check your connection.');
        return false;
      }
    }
    notify('Someone else is changing that project right now. Please try again.', 'error');
    return false;
  };
  // Another project's Design form, and a change to it from Design's master table. Its MR11 summary
  // gets the new status too, so MR11 and the table show it before anyone opens that project.
  window.mr11DesignOf = id => ((OTHER_FORM[id] || {}).data || {}).values || {};
  const DESIGN_SUMMARY = { 'sp-rev-select': 'shellStatus', 'des-status': 'designStatus' };
  window.mr11SaveOtherDesign = async (id, values) => {
    if (id === PROJECT) return false;
    const formName = id === 'P1' ? 'form_design' : `form_design@${id}`;
    const sumName = id === 'P1' ? 'summary' : `summary@${id}`;
    const fields = Object.fromEntries(Object.entries(values).filter(([k]) => DESIGN_SUMMARY[k]).map(([k, v]) => [DESIGN_SUMMARY[k], v]));
    const withSummary = s => (s && s.project ? { ...s, project: { ...s.project, ...fields }, lines: (s.lines || []).map(l => ({ ...l, ...fields })) } : null);
    const formOf = f => ({ ...(f || {}), values: { ...((f || {}).values || {}), ...values } });
    let form = { data: formOf((OTHER_FORM[id] || {}).data), version: (OTHER_FORM[id] || {}).version || 0 };
    let summary = window.MR11_OTHERS[id] ? { data: withSummary(window.MR11_OTHERS[id]), version: seen[sumName] || 0 } : null;
    const before = { form: OTHER_FORM[id], summary: window.MR11_OTHERS[id] };
    for (let attempt = 0; attempt < 2; attempt++) {
      const changes = {};
      if (form) changes[formName] = { data: form.data, baseVersion: form.version };
      if (summary && summary.data) changes[sumName] = { data: summary.data, baseVersion: summary.version };
      try {
        const res = await api('/state', { method: 'PUT', body: { changes } });
        if (res.denied.length) { notify('Your role cannot change that, so it was not saved.', 'error'); return false; }
        if (res.invalid.length) { notify(res.invalid[0].error, 'error'); return false; }
        const back = res.sections || {};
        if (res.saved.includes(formName)) { OTHER_FORM[id] = { data: back[formName] ? back[formName].data : form.data, version: back[formName] ? back[formName].version : form.version + 1 }; seen[formName] = OTHER_FORM[id].version; form = null; }
        if (res.saved.includes(sumName)) { window.MR11_OTHERS[id] = back[sumName] ? back[sumName].data : summary.data; seen[sumName] = back[sumName] ? back[sumName].version : summary.version + 1; summary = null; }
        if (typeof window.mr11InjectOthers === 'function') window.mr11InjectOthers();
        if (!form && !summary) return true;
        // Someone else saved that project just now: put this change on their copy and try again
        if (form && back[formName]) form = { data: formOf(back[formName].data), version: back[formName].version };
        if (summary && back[sumName]) summary = { data: withSummary(back[sumName].data), version: back[sumName].version };
      } catch (err) {
        OTHER_FORM[id] = before.form;
        handleApiError(err, 'Your change could not be saved. Please check your connection.');
        return false;
      }
    }
    notify('Someone else is changing that project right now. Please try again.', 'error');
    return false;
  };
  // Delete a project in the recycle bin for good (project-bin.js asks first). The open project cannot be
  window.mr11PurgeProject = async id => {
    if (id === PROJECT) { notify('Open another project first: the project that is open now cannot be deleted for good.', 'error'); return false; }
    clearTimeout(saveTimer);
    for (let i = 0; saving && i < 100; i++) await new Promise(done => setTimeout(done, 100));
    await saveNow();
    try {
      const res = await api(`/projects/${encodeURIComponent(id)}/purge`, { method: 'POST', body: {} });
      if (res.projects) { readProjectList(res.projects.data); versions.projects = res.projects.version; seen.projects = res.projects.version; sentSnapshot.projects = snapshotStrings().projects; }
      delete window.MR11_OTHERS[id];
      delete OTHER_TRACK[id];
      delete OTHER_FORM[id];
      if (typeof window.mr11InjectOthers === 'function') window.mr11InjectOthers();
      return true;
    } catch (err) {
      handleApiError(err, 'That project could not be deleted. Please check your connection.');
      return false;
    }
  };
  window.mr11SwitchProject = async (id, after) => {
    clearTimeout(saveTimer);
    // Let a save that is already on its way finish, then save what is left
    for (let i = 0; saving && i < 100; i++) await new Promise(done => setTimeout(done, 100));
    await saveNow();
    // Opening the other project reloads the page, so a change that did not save would be lost
    const now = snapshotStrings();
    const unsaved = Object.keys(now).some(n => mayWrite(n) && now[n] !== sentSnapshot[n]);
    if (unsaved && !window.confirm('Your last change to this project could not be saved. Open the other project anyway and lose that change?')) return;
    // The project picker swaps the project on the page; anything else, or a swap that cannot be done, loads the page again
    if (after && after.inPlace && await swapProject(id)) return;
    try { localStorage.setItem('mr11.project', id); if (after) sessionStorage.setItem('mr11.afterSwitch', JSON.stringify(after)); } catch {}
    leaving = true;
    location.reload();
  };

  // ----- Opening another project without loading the page again -----
  // The page as it was before any project's data went in: what a reload would start from. Every field
  // and list that belongs to one project goes back to this first, so nothing is left from the last one.
  let pristine = null;
  let swapping = false;
  let swaps = 0;
  const DEPT_PANELS = [1, 2, 3, 4, 5, 6, 7, 8].map(n => `#step-panel-${n}`);
  const inPanels = what => [...document.querySelectorAll(DEPT_PANELS.map(p => `${p} ${what}`).join(','))];
  const copyOf = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  function takePristine() {
    if (pristine) return;
    const lists = {};
    Object.entries(SECTION_KEYS).forEach(([name, keys]) => { if (SCOPED.has(name)) keys.forEach(k => { lists[k] = copyOf(appState[k]); }); });
    const fields = {};
    inPanels(':is(input, select, textarea)[id]').forEach(el => { if (el.type !== 'file' && el.type !== 'password') fields[el.id] = { value: el.value, checked: el.checked }; });
    pristine = { lists, fields };
  }
  function backToPristine() {
    inPanels('form').forEach(f => f.reset());
    inPanels('input[type="file"]').forEach(el => { el.value = ''; });
    Object.entries(pristine.fields).forEach(([id, was]) => {
      const el = $id(id);
      if (!el) return;
      if (el.type === 'checkbox' || el.type === 'radio') el.checked = was.checked; else el.value = was.value;
    });
    Object.entries(pristine.lists).forEach(([k, v]) => { if (v === undefined) delete appState[k]; else appState[k] = copyOf(v); });
  }
  // True when there is nothing more to do; false when the page has to load again instead
  async function swapProject(id) {
    if (!pristine || swapping) return false;
    swapping = true;
    let started = false;
    try {
      const state = await api('/state');
      // A project with nothing saved yet gets its clean start from a normal load (startNewProject)
      if (!state.sections[id === 'P1' ? 'form_bd' : `form_bd@${id}`]) return false;
      for (let i = 0; saving && i < 100; i++) await new Promise(done => setTimeout(done, 100));
      if (saving) return false;
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      clearTimeout(saveTimer);
      clearTimeout(reportTimer);
      // From here to the end nothing waits, so no save can run while two projects are half mixed
      started = true;
      applying = true;
      swaps++;
      PROJECT = id;
      window.MR11_ACTIVE_PROJECT = id;
      try { localStorage.setItem('mr11.project', id); } catch {}
      window.MR11_OTHERS = {};
      [OTHER_TRACK, OTHER_FORM, seen, versions].forEach(o => Object.keys(o).forEach(k => { delete o[k]; }));
      let mine;
      (window.sfBatch || (work => work()))(() => {
        backToPristine();
        mine = localize(state.sections);
        window.dispatchEvent(new CustomEvent('mr11:project', { detail: { id } }));
        applyAll(mine);
      });
      sentSnapshot = snapshotStrings();
      resetSampleFigures(mine);
      applyOwnership();
      baseRefreshAll();
      applying = false;
      saveTimer = 0;
      scheduleAlertReport();
      return true;
    } catch (err) {
      // Nothing was changed yet: stay on this project and say why
      if (!started) { handleApiError(err, 'The other project could not be opened. Please check your connection.'); return true; }
      // Half way through, saving stays off (applying) and the page loads again
      clearTimeout(saveTimer);
      console.error('[shellflow] Could not open the project in place:', err);
      return false;
    } finally {
      swapping = false;
    }
  }

  function collect() {
    const out = {};
    Object.entries(FORM_PATTERNS).forEach(([name, pattern]) => {
      const values = {};
      document.querySelectorAll('.step-panel input[id], .step-panel select[id], .step-panel textarea[id]').forEach(el => {
        if (pattern.test(el.id) && el.type !== 'file' && el.type !== 'password') values[el.id] = el.value;
      });
      out[name] = { values };
    });
    // The old project payment terms have no fields on the page any more (18 Dec 2026): they are saved as before
    Object.assign(out.form_bd.values, appState.projectTermsRaw);
    Object.entries(SECTION_KEYS).forEach(([name, keys]) => {
      out[name] = Object.fromEntries(keys.map(k => [k, appState[k]]));
    });
    out.reports = { reports: appState.reports.slice(0, 12) };
    out.summary = typeof window.mr11Summary === 'function' ? window.mr11Summary() : {};
    // Lost projects (lost-projects.js) are kept with the project list, so BD and administrators keep both
    out.projects = { projects: window.MR11_PROJECTS || [], lost: window.MR11_LOST || {}, deleted: window.MR11_BIN || {}, completed: window.MR11_DONE || {}, purged: window.MR11_PURGED || [] };
    out.referenceRows = { rows: Object.fromEntries(referenceMR11Projects.filter(r => !r._otherProject).map(r => [r.key, { advStatus: r.advStatus, paymentOverdue: !!r.paymentOverdue, readinessState: r.readinessState, shippedM2: r.shippedM2, deleted: !!r.deleted }])) };
    return out;
  }

  const PROJECT_TERMS = { 'pt-pct-0': '20', 'pt-type-0': 'Advance', 'pt-pct-1': '80', 'pt-type-1': 'CAD', 'pt-pct-2': '', 'pt-type-2': 'LC' };
  function applySection(name, data) {
    if (name === 'form_bd') {
      const saved = data.values || {};
      appState.projectTermsRaw = Object.fromEntries(Object.entries(PROJECT_TERMS).map(([id, v]) => [id, saved[id] !== undefined ? String(saved[id]) : v]));
    }
    if (FORM_PATTERNS[name]) {
      Object.entries(data.values || {}).forEach(([id, value]) => {
        // Saved projects may hold an older status (Contract Issued, Completed): show it as the new one
        if (id === 'bd-status' && window.projectStatusOf) value = window.projectStatusOf(value);
        const el = $id(id);
        if (el && document.activeElement !== el) el.value = value;
      });
      return;
    }
    if (name === 'referenceRows') {
      referenceMR11Projects.forEach(r => {
        const saved = data.rows && data.rows[r.key];
        if (!saved) return;
        // Only these fields can change, so saved data can never replace a row's other figures
        ['advStatus', 'paymentOverdue', 'readinessState', 'shippedM2', 'deleted'].forEach(f => { if (saved[f] !== undefined) r[f] = saved[f]; });
      });
      return;
    }
    (SECTION_KEYS[name] || []).forEach(k => { if (data[k] !== undefined) appState[k] = data[k]; });
    if (name === 'logistics') {
      appState.lorrySeq = appState.lorries.reduce((max, l) => Math.max(max, Number(l.id.replace('LORRY-', '')) || 0), 1);
    }
  }

  let applying = false;
  const versions = {};
  let sentSnapshot = {};
  const snapshotStrings = () => Object.fromEntries(Object.entries(collect()).map(([k, v]) => [k, JSON.stringify(v)]));

  function applySections(sections) {
    applying = true;
    try {
      // Everything below is drawn once at the end, not once per step
      (window.sfBatch || (work => work()))(() => applyAll(sections));
    } finally {
      applying = false;
    }
    // Only what was just loaded counts as saved; any edit still waiting stays waiting
    const now = snapshotStrings();
    Object.keys(sections).forEach(name => { sentSnapshot[name] = now[name]; });
  }
  function applyAll(sections) {
    {
      Object.entries(sections).forEach(([name, s]) => {
        applySection(name, s.data);
        versions[name] = s.version;
      });
      if (sections.form_bd || sections.nca) propagateBDData();
      recalculateCommercial();
      validateShellPlanSchedule();
      validateDesignSchedule();
      applyDesignWarning();
      renderRules();
      baseRefreshAll();
    }
  }

  // ----- Saving -----
  let saveTimer = null;
  let saving = false;
  let dirtyAgain = false;
  // A save that did not reach the server is tried again until it does, and the page says so meanwhile
  let retryTimer = null;
  let retries = 0;
  // Set just before the page reloads itself, so it does not ask "Leave site?"
  let leaving = false;
  function setUnsaved(on) {
    let bar = $id('sf-unsaved');
    if (!on && !bar) return;
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'sf-unsaved';
      bar.setAttribute('role', 'status');
      bar.innerHTML = '<span></span><button type="button">Try now</button>';
      bar.querySelector('button').onclick = () => saveNow();
      document.body.appendChild(bar);
    }
    bar.hidden = !on;
    bar.querySelector('span').textContent = on ? 'Not saved yet. Trying again. Keep this page open.' : '';
  }
  function retryLater() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => saveNow(), Math.min(30000, 3000 * 2 ** retries));
    retries += 1;
    setUnsaved(true);
  }
  function savedAll() { clearTimeout(retryTimer); retryTimer = null; retries = 0; setUnsaved(false); }
  // The summary is worked out from the other parts, so it never counts as somebody's unsaved work
  function hasUnsaved() {
    if (!appState.me || appState.me.mustChangePassword) return false;
    const now = snapshotStrings();
    return Object.keys(now).some(n => n !== 'summary' && mayWrite(n) && now[n] !== sentSnapshot[n]);
  }
  window.addEventListener('online', () => { if (appState.me && retryTimer) saveNow(); });
  window.addEventListener('beforeunload', e => {
    if (leaving || swapping || !appState.me) return;
    // A field still being typed in counts too
    const el = document.activeElement;
    if (el && el.matches && el.matches('input, textarea, select')) el.blur();
    if (!hasUnsaved()) return;
    saveNow();
    e.preventDefault();
    e.returnValue = '';
  });
  // The same data whatever order its keys come back in
  const sorted = v => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v);
  const sameData = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
  function scheduleSave() {
    if (applying || swapping || !appState.me || appState.me.mustChangePassword) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 700);
  }
  async function saveNow() {
    if (saving) { dirtyAgain = true; return; }
    const now = snapshotStrings();
    const changes = {};
    const back = {};
    Object.keys(now).forEach(name => {
      if (now[name] === sentSnapshot[name] || !mayWrite(name)) return;
      const key = fullName(name);
      back[key] = name;
      changes[key] = { data: JSON.parse(now[name]), baseVersion: versions[name] || 0 };
    });
    if (!Object.keys(changes).length) { savedAll(); return; }
    saving = true;
    try {
      const res = await api('/state', { method: 'PUT', body: { changes } });
      Object.keys(changes).forEach(key => { if (res.saved.includes(key)) sentSnapshot[back[key]] = now[back[key]]; });
      Object.entries(res.versions || {}).forEach(([n, v]) => { seen[n] = v; if (res.saved.includes(n) && back[n]) versions[back[n]] = v; });
      savedAll();
      // Not a clash when the server already has exactly this: an earlier try arrived but its answer was lost
      const clashes = (res.conflicts || []).filter(k => !(changes[k] && res.sections && res.sections[k] && sameData(changes[k].data, res.sections[k].data)));
      res.conflicts = (res.conflicts || []).map(k => back[k] || k);
      // Merged lists come back with everyone's entries
      const refreshed = localize(res.sections || {});
      // Everyone's page works out the project's summary, so two people saving at once is normal there:
      // it is sent again on top of the newer one, and nobody has to do anything
      if (res.conflicts.includes('summary')) dirtyAgain = true;
      if (clashes.some(k => (back[k] || k) !== 'summary')) notify('Someone else just changed the same data, so the latest version has been loaded. Please check it and try again.', 'error');
      if (res.invalid.length) notify(res.invalid[0].error, 'error');
      if (res.denied.length) notify('Your role cannot change that, so it was not saved.', 'error');
      if (Object.keys(refreshed).length) {
        const keep = {};
        Object.keys(refreshed).forEach(n => { if (['activity', 'updates', 'notes', 'comments'].includes(n) || res.conflicts.includes(n)) keep[n] = refreshed[n]; });
        if (Object.keys(keep).length) applySections(keep);
      }
    } catch (err) {
      const again = !err.status || err.status >= 500 || err.status === 429;
      if (!again || !retries) handleApiError(err, 'Your change could not be saved yet. Please check your connection; this page keeps trying.');
      if (again) retryLater();
    } finally {
      saving = false;
      if (dirtyAgain) { dirtyAgain = false; scheduleSave(); }
    }
  }

  // ----- Other people's changes -----
  async function poll() {
    if (!appState.me || appState.me.mustChangePassword || document.hidden || saving || swapping || saveTimer === null) return;
    const during = swaps;
    try {
      const res = await api('/state/versions');
      // Another project was opened while this was on its way, so it no longer fits the page
      if (swapping || during !== swaps) return;
      const changedKeys = Object.keys(res.versions).filter(n => res.versions[n] !== seen[n]);
      const removed = Object.keys(seen).some(n => !(n in res.versions));
      if (removed) { leaving = true; location.reload(); return; }
      if (!changedKeys.length) return;
      const now = snapshotStrings();
      if (Object.keys(now).some(n => mayWrite(n) && now[n] !== sentSnapshot[n])) return;
      const state = await api('/state');
      if (swapping || during !== swaps) return;
      const fresh = {};
      changedKeys.forEach(k => { if (state.sections[k]) fresh[k] = state.sections[k]; });
      const mine = localize(fresh);
      if (Object.keys(mine).length) applySections(mine);
      else if (typeof window.refreshAll === 'function') baseRefreshAll();
    } catch (err) {
      if (err.status === 401) handleApiError(err);
    }
  }

  function handleApiError(err, fallback) {
    if (err.status === 401) { showSignIn('Your session ended. Please sign in again.'); return; }
    if (err.code === 'PASSWORD_CHANGE_REQUIRED') { requirePasswordChange(); return; }
    notify(err.status && err.message ? err.message : (fallback || err.message), 'error');
  }

  // ----- Sign-in -----
  function showSignIn(message) {
    appState.me = null;
    clearTimeout(saveTimer);
    $id('signin-email').value = '';
    $id('signin-password').value = '';
    $id('signin-error').textContent = message || '';
    $id('signin-screen').classList.remove('hidden');
    $id('signin-screen').classList.add('flex');
    // The quick login only shows when the server has it switched on for a local demonstration
    ['signin-quick', 'signin-quick-note'].forEach(id => { if ($id(id)) $id(id).classList.toggle('hidden', !window.SHELLFLOW_DEMO_LOGIN); });
    document.documentElement.style.visibility = 'visible';
    $id('signin-email').focus();
  }
  window.quickLoginAdmin = () => window.quickLogin('ADMIN');
  window.quickLogin = async function (role) {
    const error = $id('signin-error');
    error.textContent = '';
    try {
      const { user } = await api('/demo-login', { method: 'POST', body: { role } });
      await startSession(user, true);
    } catch (err) {
      error.textContent = err.status === 404 ? 'Quick login is switched off on this site.' : err.message;
    }
  };
  window.signOut = async function () {
    if (hasUnsaved() && !(await window.mr11SaveAll()) && hasUnsaved() && !window.confirm('Your last change is not saved yet. Sign out anyway and lose that change?')) return;
    try {
      await api('/logout', { method: 'POST', body: {} });
    } catch {
      notify('You could not be signed out. Please check your connection and try again.', 'error');
      return;
    }
    leaving = true;
    location.reload();
  };
  window.performLogin = async function () {
    const error = $id('signin-error');
    error.textContent = '';
    try {
      const { user } = await api('/login', { method: 'POST', body: { email: $id('signin-email').value, password: $id('signin-password').value } });
      $id('signin-password').value = '';
      await startSession(user, true);
    } catch (err) {
      error.textContent = err.message;
      $id('signin-password').value = '';
      $id('signin-password').focus();
    }
  };

  // ----- Access from the signed-in person's roles -----
  window.isAdmin = () => appState.roles.includes('ADMIN');
  window.can = (...roles) => appState.roles.includes('ADMIN') || roles.some(r => appState.roles.includes(r));
  window.guard = (roles, what) => {
    if (can(...roles)) return true;
    notify(`Your account cannot ${what}. Ask your administrator for access.`, 'error');
    return false;
  };
  // A head of department also opens Admin Permissions (16), shown as My Department
  window.tabAllowed = tab => appState.roles.includes('ADMIN') || COMMON_TABS.includes(tab) || appState.roles.some(r => (ROLE_TABS[r] || []).includes(tab))
    || (tab === 16 && !!(appState.me && (appState.me.headOf || []).length));
  window.allowedWorkbookDepts = () => {
    if (appState.roles.includes('ADMIN')) return Object.keys(WORKBOOK_DEPTS);
    const mapped = appState.roles.map(r => (r === 'SHELLPLAN' ? 'DESIGN' : r)).filter(r => WORKBOOK_DEPTS[r]);
    return [...new Set(mapped)];
  };
  window.logActivity = what => { appState.activity.unshift({ ...logMeta(what), who: appState.me ? appState.me.name : '', when: nowStamp(), what }); };
  // The Department Log page reads the permanent log a period at a time
  window.mr11ReadLog = (from, to) => api(`/log?from=${from}&to=${to}`);
  window.setRole = () => {};
  window.currentUser = () => appState.me;
  window.renderUserChip = () => {
    if (appState.me) $id('header-user').textContent = appState.me.name;
  };

  function applyOwnership() {
    // People can read every step they can open, but only type in their own department's fields
    Object.entries(FORM_PATTERNS).forEach(([name, pattern]) => {
      const allowed = mayWrite(name);
      document.querySelectorAll('.step-panel input[id], .step-panel select[id], .step-panel textarea[id]').forEach(el => {
        if (pattern.test(el.id) && el.id !== 'bd-nca-area') el.disabled = !allowed;
      });
    });
  }

  // ----- Password -----
  function requirePasswordChange() {
    openPasswordModal();
    const closeBtns = document.querySelectorAll('#password-modal [onclick="closePasswordModal()"]');
    closeBtns.forEach(b => b.classList.add('hidden'));
    $id('pw-error').textContent = 'Please choose your own password before you continue.';
    $id('pw-error').classList.remove('text-rose-600');
    $id('pw-error').classList.add('text-amber-700');
  }
  window.submitPasswordChange = async function () {
    const error = $id('pw-error');
    error.classList.add('text-rose-600');
    error.classList.remove('text-amber-700');
    const current = $id('pw-current').value, next = $id('pw-new').value, again = $id('pw-confirm').value;
    if (next !== again) { error.textContent = 'The two new passwords do not match.'; return; }
    try {
      const wasForced = appState.me.mustChangePassword;
      const { user } = await api('/change-password', { method: 'POST', body: { current, next } });
      appState.me = user;
      document.querySelectorAll('#password-modal [onclick="closePasswordModal()"]').forEach(b => b.classList.remove('hidden'));
      closePasswordModal();
      notify('Password changed. Use your new password the next time you sign in.', 'success');
      if (wasForced) await loadSharedData();
    } catch (err) {
      error.textContent = err.message;
    }
  };

  // ----- Admin Permissions -----
  // On screen, the roles a person holds are their departments (what they can open and change); ADMIN is
  // "Full admin", and CEO shows as Management. A person's "role" is their title: free text, no access.
  // Each department they are in, they can also head; a head sees that department's people (My Department).
  const DEPARTMENT_KEYS = [...DEPT_KEYS, 'CEO'];
  const DEPARTMENT_LABELS = { CEO: 'Management', BD: 'Business Development', FINANCE: 'Finance', SHELLPLAN: 'Shell Plan', DESIGN: 'Design', PLANNING: 'Planning', PRODUCTION: 'Production', DISPATCH: 'Dispatch', SITE: 'Site' };
  const deptName = code => DEPARTMENT_LABELS[code] || ROLES[code] || code;
  const ACCESS_ROWS = [['Full admin', 'Every page, including Rules and Admin Permissions'], ['Management', 'CEO Executive Hub, plus the shared pages'], ['Business Development', 'Step 1 and its workbook, plus the shared pages'], ['Finance', 'Step 2 and its workbook, plus the shared pages'], ['Shell Plan or Design', 'Step 3 and the combined workbook, plus the shared pages'], ['Planning or Production', 'Step 4 and its workbook, plus the shared pages'], ['Dispatch', 'Steps 6 and 7 and its workbooks, plus the shared pages'], ['Site', 'Site Receiving, plus the shared pages'], ['Head of a department', 'Also My Department: the people in each department they head']];
  const headsOf = () => (appState.me && appState.me.headOf) || [];
  async function reloadUsers() {
    try {
      if (appState.roles.includes('ADMIN')) appState.users = (await api('/users')).users;
      else if (headsOf().length) appState.departments = (await api('/department/users')).departments;
      renderAdminUsers();
    } catch (err) { handleApiError(err); }
  }
  // My Department: one list for each department the person heads
  function renderMyDepartments(root) {
    // The same sheet layout as Admin Permissions; Position says whether each person heads it or is a member
    const blocks = (appState.departments || []).map(d => {
      const rows = d.users.map(u => `<tr class="sf-dt-row">
          <td class="sf-dt-stick sf-dt-txt"><strong>${esc(u.name)}</strong><div class="text-[11px] text-slate-500">${esc(u.email)}</div></td>
          <td class="sf-dt-txt">${esc(u.title || '—')}</td>
          <td class="sf-dt-txt">${(u.headOf || []).includes(d.code) ? pill('Head', 'emerald') : pill('Member', 'slate')}</td>
          <td class="sf-dt-txt">${esc(u.roles.filter(r => r !== 'ADMIN').map(deptName).join(', ') || '—')}</td>
          <td class="sf-dt-txt">${u.active ? pill('ACTIVE', 'emerald') : pill('SUSPENDED', 'rose')}</td></tr>`).join('');
      return `<div class="space-y-2"><h3 class="text-sm font-bold text-slate-900">${esc(deptName(d.code))}</h3>
        <div class="sf-dt-wrap"><table class="sf-dt sf-dt-people"><thead><tr><th class="sf-dt-stick">Person</th><th>Role</th><th>Position</th><th>All their departments</th><th>State</th></tr></thead><tbody>${rows}</tbody></table></div>
        <h4 class="text-xs font-bold text-slate-700 pt-2">Who gets ${esc(deptName(d.code))}'s alerts</h4>${alertsTable(d.code, d.users)}</div>`;
    });
    root.innerHTML = `<p class="text-xs text-slate-600 mb-3">You head ${esc(headsOf().map(deptName).join(' and '))}. These are the people in ${headsOf().length > 1 ? 'those departments' : 'that department'}. An administrator adds people and decides who is in which department.</p><div class="space-y-5">${blocks.join('')}</div>`;
  }
  // Who gets which alerts: the kinds of alert a department gets down the side, its people across.
  // Everyone in a department gets its alerts until a head (or a full admin) switches one off for them.
  function alertsTable(code, people) {
    const rules = Object.keys(ALERT_RULES).filter(r => alertRuleDepts(r).includes(code));
    if (!people.length) return '<p class="text-[11px] text-slate-500" data-keep-text>Nobody is in this department yet.</p>';
    const head = `<tr><th class="sf-dt-stick">Alert</th>${people.map(u => `<th class="sf-dt-check" title="${esc(u.email)}">${esc(u.name)}</th>`).join('')}</tr>`;
    const rows = rules.map(r => `<tr class="sf-dt-row"><td class="sf-dt-stick sf-dt-txt">${esc(ALERT_RULES[r].name)}<div class="text-[11px] text-slate-500 font-mono">${esc(r)}</div></td>${people.map(u => {
      const on = !(u.alertsOff || []).includes(r);
      return `<td class="sf-dt-check"><input type="checkbox" ${on ? 'checked' : ''} onchange="setPersonAlert('${esc(u.id)}', '${r}', this.checked)" aria-label="${esc(u.name)} gets: ${esc(ALERT_RULES[r].name)}"></td>`;
    }).join('')}</tr>`).join('');
    return `<div class="sf-dt-wrap"><table class="sf-dt sf-dt-alerts"><thead>${head}</thead><tbody>${rows}</tbody></table></div>
      <p class="text-[11px] text-slate-500 mt-1">Ticked: they get it on Alerts, My Work and the bell. ${code === 'CEO' ? 'Management gets the high alerts of every department.' : 'Some alerts also go to other departments; untick one and they stop getting it from any department.'}</p>`;
  }
  // The person's record, wherever this page loaded it from
  const personById = id => (appState.users || []).find(u => u.id === id) || (appState.departments || []).flatMap(d => d.users).find(u => u.id === id);
  window.setPersonAlert = async (id, rule, on) => {
    const u = personById(id);
    if (!u) return;
    // A kind of alert that was removed from the site is left out
    const had = (u.alertsOff || []).filter(r => ALERT_RULES[r]);
    const off = on ? had.filter(r => r !== rule) : [...new Set([...had, rule])];
    try {
      await api(`/department/users/${id}/alerts`, { method: 'PUT', body: { off } });
      logActivity(`${u.email} ${on ? 'gets' : 'no longer gets'} the alert "${ALERT_RULES[rule].name}"`);
      notify('Saved. It applies the next time they open the page.', 'success');
    } catch (err) { handleApiError(err); }
    await reloadUsers();
    // Your own alerts change at once
    if (appState.me && id === appState.me.id) { try { appState.me = { ...appState.me, ...(await api('/me')).user }; refreshAll(); } catch {} }
  };
  window.saveAlertSeen = (id, seen) => {
    api('/me/alerts-seen', { method: 'POST', body: { id, seen } })
      .then(r => { if (appState.me) appState.me.alertsSeen = r.alertsSeen; })
      .catch(err => handleApiError(err, 'Seen could not be saved. Please try again.'));
  };
  window.renderAdminUsers = function () {
    const root = $id('admin-users');
    const form = $id('admin-form');
    const title = $id('admin-page-title'), hint = $id('admin-page-hint');
    if (!appState.roles.includes('ADMIN')) {
      form.classList.add('hidden');
      $id('admin-matrix-head').classList.add('hidden');
      if (headsOf().length) {
        if (title) title.textContent = 'My Department';
        if (hint) hint.textContent = 'The people in the departments you head.';
        const navLabel = $id('tab-btn-16') && $id('tab-btn-16').querySelector('span');
        if (navLabel) navLabel.textContent = 'My Department';
        renderMyDepartments(root);
      } else root.innerHTML = '<p class="text-sm text-slate-600">Admin Permissions opens for administrators only.</p>';
      return;
    }
    form.classList.remove('hidden');
    $id('admin-matrix-head').classList.remove('hidden');
    const first = $id('admin-new-dept');
    const options = `<option value="ADMIN">Full admin</option>${DEPARTMENT_KEYS.map(k => `<option value="${k}">${esc(deptName(k))}</option>`).join('')}`;
    if (first.dataset.filled !== '1') { first.innerHTML = options; first.dataset.filled = '1'; }
    // The same sheet layout as the department tables (dept-tables.js): fields fill their cells
    const rows = appState.users.map((u, index) => {
      const locked = u.isProtected;
      const self = appState.me && u.id === appState.me.id;
      const role = `<td><input type="text" maxlength="80" value="${esc(u.title || '')}" onchange="setUserTitle(${index}, this.value)" placeholder="e.g. Head of Stock" aria-label="Role of ${esc(u.name)}" class="sf-dt-in sf-dt-text"></td>`;
      const full = `<td class="sf-dt-check"><input type="checkbox" onchange="setUserFullAdmin(${index}, this.checked)" ${u.roles.includes('ADMIN') ? 'checked' : ''} ${locked || self ? 'disabled' : ''} aria-label="${esc(u.name)} is a full admin"></td>`;
      const depts = DEPARTMENT_KEYS.map(k => {
        const v = (u.headOf || []).includes(k) ? 'HEAD' : u.roles.includes(k) ? 'MEMBER' : '';
        return `<td><select onchange="setUserDepartment(${index}, '${k}', this.value)" aria-label="${esc(u.name)} in ${esc(deptName(k))}" class="sf-dt-in sf-dt-dept${v === 'HEAD' ? ' is-head' : v ? ' is-member' : ''}">
          <option value="" ${v ? '' : 'selected'}>—</option><option value="MEMBER" ${v === 'MEMBER' ? 'selected' : ''}>Member</option><option value="HEAD" ${v === 'HEAD' ? 'selected' : ''}>Head</option></select></td>`;
      });
      const state = `<td class="sf-dt-txt">${u.active ? pill('ACTIVE', 'emerald') : pill('SUSPENDED', 'rose')}</td>`;
      const link = (run, text, tone) => `<button type="button" onclick="${run}" class="text-[11px] font-semibold ${tone} hover:underline">${text}</button>`;
      const action = `<td class="sf-dt-txt"><div class="sf-dt-actions">${locked ? pill('Protected', 'amber') : ''}${link(`resetUserPassword(${index})`, 'Reset password', 'text-sky-700')}${locked || self ? '' : link(`toggleUserActive(${index})`, u.active ? 'Suspend' : 'Restore', 'text-amber-700') + link(`deleteUser(${index})`, 'Delete', 'text-rose-700')}</div></td>`;
      return `<tr class="sf-dt-row"><td class="sf-dt-stick sf-dt-txt"><strong>${esc(u.name)}</strong><div class="text-[11px] text-slate-500">${esc(u.email)}</div></td>${role}${full}${depts.join('')}${state}${action}</tr>`;
    });
    const SHORT = { BD: 'BD', CEO: 'Management' };
    const head = `<tr><th class="sf-dt-stick">Person</th><th>Role</th><th class="sf-dt-check">Full admin</th>${DEPARTMENT_KEYS.map(k => `<th title="${esc(deptName(k))}">${esc(SHORT[k] || deptName(k))}</th>`).join('')}<th>State</th><th>Action</th></tr>`;
    root.innerHTML = `<div class="sf-dt-wrap"><table class="sf-dt sf-dt-people"><thead>${head}</thead><tbody>${rows.join('')}</tbody></table></div>`
      + '<p class="text-[11px] text-slate-500 mt-2">Departments: — not in it, Member, or Head. A head sees the people of the departments they head. A full admin opens every page whatever their departments.</p>'
      + adminAlertsBlock()
      + `<div class="pt-4"><h3 class="text-sm font-bold text-slate-900 mb-2">What Each Department Can Open</h3>${table(['Department', 'Pages'], ACCESS_ROWS)}<p class="text-[11px] text-slate-500 mt-2">Shared pages: MR11 Master Schedule, Readiness Gate, Alerts, Approvals &amp; Log, Reports and Mobile App. The server enforces all of this, and a change applies straight away.</p></div>`
      + `<div class="pt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 mt-4"><span class="text-xs text-slate-500">Sample data can be restored for a demonstration. Users and passwords are not affected.</span><button onclick="resetSharedData()" class="px-3 py-1.5 rounded-lg border border-rose-300 text-rose-700 text-xs font-semibold hover:bg-rose-50">Reset Shared Data to Sample</button></div>`;
  };
  // Full admins can set who gets which alerts in any department, one department at a time
  function adminAlertsBlock() {
    const code = DEPARTMENT_KEYS.includes(appState.alertDeptPick) ? appState.alertDeptPick : DEPARTMENT_KEYS[0];
    const people = appState.users.filter(u => u.roles.includes(code));
    return `<div class="pt-4"><div class="flex flex-wrap items-center gap-2 mb-2"><h3 class="text-sm font-bold text-slate-900">Who Gets Which Alerts</h3>
        <select onchange="appState.alertDeptPick = this.value; renderAdminUsers()" aria-label="Department" class="px-2 py-1 rounded-lg border border-slate-300 text-xs font-semibold">${DEPARTMENT_KEYS.map(k => `<option value="${k}" ${k === code ? 'selected' : ''}>${esc(deptName(k))}</option>`).join('')}</select></div>
      ${alertsTable(code, people)}<p class="text-[11px] text-slate-500 mt-1">Full admins get every alert. Heads of department can change this for their own departments on My Department.</p></div>`;
  }
  async function adminCall(path, method, body, message) {
    try {
      await api(path, { method, body });
      if (message) notify(message, 'success');
      await reloadUsers();
    } catch (err) { handleApiError(err); await reloadUsers(); }
  }
  window.createUser = function () {
    adminCall('/users', 'POST', { name: $id('admin-new-name').value, email: $id('admin-new-email').value, password: $id('admin-new-password').value, title: $id('admin-new-title').value, roles: [$id('admin-new-dept').value] }, 'Account created. They must change the temporary password when they first sign in. Add more departments in the table.')
      .then(() => { ['admin-new-name', 'admin-new-email', 'admin-new-password', 'admin-new-title'].forEach(id => { $id(id).value = ''; }); });
  };
  window.setUserTitle = (i, value) => {
    const u = appState.users[i];
    logActivity(`Set the role of ${u.email} to "${value.trim()}"`);
    adminCall(`/users/${u.id}`, 'PATCH', { title: value }, 'Saved.');
  };
  window.setUserFullAdmin = (i, on) => {
    const u = appState.users[i];
    const roles = on ? [...u.roles, 'ADMIN'] : u.roles.filter(r => r !== 'ADMIN');
    if (!roles.length) { notify('Give them a department first: everyone needs at least one department, or full admin.', 'error'); renderAdminUsers(); return; }
    logActivity(`${on ? 'Made' : 'Removed'} ${u.email} ${on ? 'a' : 'as'} full admin`);
    adminCall(`/users/${u.id}`, 'PATCH', { roles }, 'Saved. It applies straight away.');
  };
  // '' = not in the department, MEMBER, or HEAD (which also makes them a member)
  window.setUserDepartment = (i, dept, value) => {
    const u = appState.users[i];
    const roles = value ? [...new Set([...u.roles, dept])] : u.roles.filter(r => r !== dept);
    const headOf = value === 'HEAD' ? [...new Set([...(u.headOf || []), dept])] : (u.headOf || []).filter(d => d !== dept);
    if (!roles.length) { notify('Everyone needs at least one department, or full admin. To stop their access, use Suspend Access.', 'error'); renderAdminUsers(); return; }
    logActivity(`${u.email}: ${deptName(dept)} set to ${value === 'HEAD' ? 'head' : value ? 'member' : 'not in it'}`);
    adminCall(`/users/${u.id}`, 'PATCH', { roles, headOf }, 'Saved. It applies straight away.');
  };
  window.toggleUserActive = i => {
    const u = appState.users[i];
    logActivity(`${u.active ? 'Suspended' : 'Restored'} access for ${u.email}`);
    adminCall(`/users/${u.id}`, 'PATCH', { active: !u.active }, u.active ? 'Access suspended. They are signed out straight away.' : 'Access restored.');
  };
  window.resetUserPassword = i => {
    const u = appState.users[i];
    askModal({
      title: 'Reset Password', desc: `${u.name} will be signed out and must choose a new password at next sign-in. Give them this temporary password privately.`, label: 'Temporary password (at least 8 characters)', confirm: 'Reset Password', min: 8,
      onOk: password => {
        logActivity(`Reset the password for ${u.email}`);
        adminCall(`/users/${u.id}`, 'PATCH', { password }, 'Password reset.');
      }
    });
  };
  window.deleteUser = i => {
    const u = appState.users[i];
    askModal({
      title: 'Delete User Account', desc: `This removes ${u.email} and cannot be undone. Type the email address to confirm.`, label: 'Email address', confirm: 'Delete User', min: 3,
      onOk: typed => {
        if (typed.trim().toLowerCase() !== u.email) { notify('The email address did not match, so nothing was deleted.', 'error'); return; }
        logActivity(`Deleted user ${u.email}`);
        adminCall(`/users/${u.id}`, 'DELETE', undefined, 'User deleted.');
      }
    });
  };
  window.resetSharedData = () => {
    askModal({
      title: 'Reset Shared Data', desc: 'This replaces everything people have entered with the sample data. It cannot be undone. Type RESET to confirm.', label: 'Type RESET', confirm: 'Reset Data', min: 5,
      onOk: typed => {
        if (typed !== 'RESET') { notify('Nothing was changed.', 'info'); return; }
        api('/state', { method: 'DELETE' }).then(() => { leaving = true; location.reload(); }, err => handleApiError(err));
      }
    });
  };

  // ----- Alert emails -----
  // The server emails alerts, but they are worked out here, so the page reports its project's open
  // (unresolved) alerts: a few seconds after a change, and again every 10 minutes while open
  let reportTimer = null, lastReport = '', lastReportAt = 0;
  function scheduleAlertReport() {
    if (!appState.me || appState.me.mustChangePassword || saveTimer === null) return;
    clearTimeout(reportTimer);
    reportTimer = setTimeout(() => {
      let alerts;
      try { alerts = computeAlerts().filter(a => a.decision !== 'RESOLVED'); } catch { return; }
      const list = alerts.map(a => ({ id: a.id, rule: a.rule, severity: a.severity, depts: a.depts.filter(d => d !== 'CEO'), message: a.message }));
      const sig = PROJECT + JSON.stringify(list);
      if (sig === lastReport && Date.now() - lastReportAt < 10 * 60000) return;
      lastReport = sig; lastReportAt = Date.now();
      api('/alerts/report', { method: 'POST', body: { project: PROJECT, projectName: appState.projectName || PROJECT, alerts: list } })
        .catch(() => { lastReport = ''; });
    }, 4000);
  }
  setInterval(() => { if (!document.hidden) scheduleAlertReport(); }, 10 * 60000);

  // ----- Start-up -----
  let baseRefreshAll = null;
  async function loadSharedData() {
    const state = await api('/state');
    takePristine();
    const mine = localize(state.sections);
    // This browser's project was deleted for good: open another one (nothing of it may be saved again)
    if ((window.MR11_PURGED || []).includes(PROJECT)) {
      const next = ['P1', ...(window.MR11_PROJECTS || []).map(p => p.id)].find(id => !window.MR11_PURGED.includes(id));
      if (next) { try { localStorage.setItem('mr11.project', next); } catch {} leaving = true; location.reload(); return new Promise(() => {}); }
    }
    if (Object.keys(mine).length) applySections(mine);
    const isNew = PROJECT !== 'P1' && !mine.form_bd;
    if (isNew) startNewProject();
    sentSnapshot = snapshotStrings();
    // A new project's fresh start is saved straight away (by BD, who added it)
    if (isNew) Object.keys(sentSnapshot).forEach(n => { if (SCOPED.has(n)) sentSnapshot[n] = ''; });
    resetSampleFigures(mine);
    let after = null;
    try { after = JSON.parse(sessionStorage.getItem('mr11.afterSwitch') || 'null'); sessionStorage.removeItem('mr11.afterSwitch'); } catch {}
    if (after && after.page) setTimeout(() => {
      if (after.line && typeof window.openLineEditor === 'function') window.openLineEditor(after.line, after.page);
      else if (tabAllowed(after.page)) switchTab(after.page);
    }, 300);
    applyOwnership();
    if (appState.roles.includes('ADMIN') || headsOf().length) await reloadUsers();
    baseRefreshAll();
    saveTimer = 0;
    scheduleAlertReport();
    // The first admin sign-in stores the starting data, so the server can tell a new entry from an old one
    if (appState.roles.includes('ADMIN')) {
      const missing = Object.keys(sentSnapshot).filter(name => !state.sections[name]);
      if (missing.length) {
        missing.forEach(name => { delete sentSnapshot[name]; });
        await saveNow();
      }
    }
  }
  async function startSession(user, signedInNow) {
    appState.me = user;
    appState.mySeen = (user.alertsSeen || []).slice();
    appState.roles = user.roles;
    appState.role = user.roles.includes('ADMIN') ? 'ADMIN' : user.roles[0];
    appState.currentUserEmail = user.email;
    appState.users = [];
    $id('signin-screen').classList.add('hidden');
    $id('signin-screen').classList.remove('flex');
    applyRoleNav();
    // Everyone starts at the MR11 Master Schedule. A reload, or a page link such as #timeline,
    // keeps that page; signing in always opens MR11.
    const first = 9;
    const asked = !signedInNow && typeof startPage === 'function' ? startPage() : null;
    switchTab(asked && tabAllowed(asked) ? asked : tabAllowed(first) ? first : 9);
    renderUserChip();
    document.documentElement.style.visibility = 'visible';
    if (user.mustChangePassword) { requirePasswordChange(); return; }
    await loadSharedData();
  }

  window.addEventListener('DOMContentLoaded', async () => {
    baseRefreshAll = window.refreshAll;
    window.refreshAll = function () { baseRefreshAll(); scheduleSave(); scheduleAlertReport(); };
    // New ids start from the clock, so two people cannot create the same one
    appState.nextId = Math.floor(Date.now() / 1000);
    appState.roles = [];
    // The audit trail starts empty on a hosted site, so nothing in it is sample data
    appState.activity = [];
    appState.updates = [];
    appState.notes = [];
    appState.comments = {};
    // Controls that only make sense in the single-file demonstration
    $id('role-select').parentElement.classList.add('hidden');
    document.querySelectorAll('[onclick="resetAllDemoData()"],[onclick="downloadStandaloneHTML()"]').forEach(el => el.classList.add('hidden'));
    setInterval(poll, 15000);
    // A section the server changed itself (the LME price read or put back, app.js) is taken in at once:
    // the check for changes waits while the page has unsaved work, and a save on top of the old version
    // would clash. Not while this page has its own unsaved change to that section; true when taken in.
    window.sfTakeSection = (name, sec) => {
      if (!sec || typeof sec !== 'object' || !Number.isInteger(sec.version) || swapping) return false;
      if (seen[name] === sec.version) return true;
      const now = snapshotStrings();
      if (name in now && now[name] !== sentSnapshot[name]) return false;
      const mine = localize({ [name]: sec });
      if (Object.keys(mine).length) applySections(mine);
      return true;
    };
    try {
      const { user } = await api('/me');
      await startSession(user);
    } catch (err) {
      if (err.status === 401) showSignIn();
      else { showSignIn('The server could not be reached. Please try again.'); }
    }
  });
})();
