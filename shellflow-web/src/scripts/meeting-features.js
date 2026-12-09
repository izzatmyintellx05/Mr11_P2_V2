    // =========================================================================
    // Requests from the 2 Dec 2026 department meetings.
    //   BD:        towers/blocks with estimated and actual NCA m², selling price by product type,
    //              NCA documents, Country and PIC required, priority for Design
    //   Finance:   several POs per project, cross-checks with other departments, payment slips and POs
    //   Design:    their own master table first (priority, Master Schedule forecast, 1 or 3 months),
    //              buildings broken down into levels, drawings
    //   Planning:  Planning-only projects (Master Schedule only), release to Production, ongoing and
    //              past projects, PO checks, comparison documents
    //   Dispatch:  daily packaging output (m² and pieces; the pieces are saved as packs)
    //   Site:      Site Status, when each item is needed on site
    //   Everyone:  Ongoing / Past switch on MR11 and the department tables; the shell plan breakdown
    // Data lives in appState and is saved by the page's usual sections (see hosted.js SECTION_KEYS).
    // Documents are uploaded to /api/files; the list of a project's documents is the attachments section.
    // =========================================================================
    (function () {
      const HOSTED = !!window.SHELLFLOW_HOSTED;
      const $m = id => document.getElementById(id);
      const activeId = () => window.MR11_ACTIVE_PROJECT || 'P1';
      const idOf = r => (!r ? '' : r.isLive ? activeId() : String(r.key || ''));
      const byName = () => (appState.me && appState.me.name) || ROLES[appState.role] || '';
      const uid = p => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const today = () => DEMO_TODAY;
      const myRoles = () => (Array.isArray(appState.roles) && appState.roles.length ? appState.roles : [appState.role]);
      const may = (...roles) => myRoles().includes('ADMIN') || roles.some(r => myRoles().includes(r));
      const n0 = v => Number(v) || 0;
      const fmtD = v => (typeof fmtDate === 'function' ? fmtDate(v) : v);

      // ---- Starting values (saved data replaces them when it loads) ----
      ['purchaseOrders', 'crossChecks', 'levels', 'packLog', 'blockNca', 'attachFiles', 'planningProjects', 'siteItems'].forEach(k => { if (!Array.isArray(appState[k])) appState[k] = []; });
      ['planProduction', 'planPast', 'poChecks'].forEach(k => { if (!appState[k] || typeof appState[k] !== 'object' || Array.isArray(appState[k])) appState[k] = {}; });

      // ---- Small pieces of markup ----
      const card = (id, title, hint, extra = '') => `<div id="${id}" class="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-3 mf-card"${extra}>
        <div class="flex flex-wrap items-start justify-between gap-2"><div><h3 class="text-sm font-bold text-slate-900">${title}</h3>${hint ? `<p class="text-[11px] text-slate-500 mt-0.5">${hint}</p>` : ''}</div><span class="mf-new">New</span></div>
        <div data-mf-body></div></div>`;
      const body = id => $m(id) && $m(id).querySelector('[data-mf-body]');
      const tbl = (heads, rows, foot = '') => `<div class="overflow-x-auto"><table class="mf-table"><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${heads.length}" class="mf-empty">Nothing here yet.</td></tr>`}</tbody>${foot}</table></div>`;
      const btn = (attrs, text, kind = '') => `<button ${/\btype=/.test(attrs) ? '' : 'type="button" '}${attrs} class="mf-btn ${kind}">${text}</button>`;
      const inp = 'mf-in';
      const readOnlyNote = who => `<p class="mf-note">Read only: ${who} keep${/ and |, /.test(who) ? '' : 's'} this.</p>`;
      const pill = (text, tone) => `<span class="mf-pill mf-${tone}">${esc(text)}</span>`;

      // ---- Where each card goes ----
      function mount() {
        const put = (panelId, html, where = 'beforeend', anchor) => {
          const p = $m(panelId);
          if (!p) return;
          const at = anchor ? p.querySelector(anchor) : p;
          (at || p).insertAdjacentHTML(at && anchor ? 'afterend' : where, html);
        };
        // BD
        put('step-panel-1', card('mf-bd-blocks', 'Towers / blocks: estimated and actual NCA', 'Each block with its estimated NCA m² from BD, then the actual NCA m² once known.'), 'beforeend', '.sf-bd-card');
        put('step-panel-1', card('mf-bd-types', 'Selling price by product type', 'From the MR11 lines: the selling price of each product type, mainly for MFE New. The same product can carry different prices on different lines (for example a promotion).')
          + card('mf-bd-breakdown', 'Shell plan breakdown', 'How Shell Plan breaks this project down: streams, the lines in each, and the building levels.'), 'beforeend', '.sf-bd-stream');
        // Finance
        // PO attachments are the only documents asked for so far (5 Dec 2026 update): each PO carries its own file
        put('step-panel-2', card('mf-fin-pos', 'Purchase orders', 'Several POs per project, each with its PO document attached. A PO can come only after delivery. POs and shipments are not one to one: 2 POs can go in 1 shipment, or 1 PO in 2 shipments. Planning ticks each PO once checked.')
          + card('mf-fin-checks', 'Cross-checks after a payment', 'After a payment, Finance checks the figures with the other departments and records the result.'));
        // Design & Shell Plan: their master table first
        put('step-panel-3', card('mf-des-master', 'Design &amp; Shell Plan master table', 'Every project, highest priority first, with the forecast from the Master Schedule. Open a project\'s card to key in its details.'), 'afterbegin');
        const banner = $m('design-hard-stop-banner'), master = $m('mf-des-master');
        if (banner && master) banner.after(master);
        put('step-panel-3', card('mf-des-levels', 'Building levels', 'Break each building or block down into levels, with the m² of each.'));
        // Planning
        put('step-panel-5', card('mf-plan-projects', 'Projects: release to Production, ongoing or past', 'A project shows in Production only after Planning releases it. Move a project between ongoing and past here.')
          + card('mf-plan-own', 'Planning-only projects', 'Projects Planning creates. They show only in the Master Schedule, with no project code, and do not change BD or Design.')
          + card('mf-plan-pos', 'PO checks', 'Finance\'s POs for the open project: tick each once Planning has checked it.')
          + card('mf-plan-breakdown', 'Shell plan breakdown', 'How Shell Plan breaks the open project down.'));
        // CEO: every month has its own m², new formwork only (a mockup for the CEO's feedback)
        put('step-panel-15', card('mf-ceo-months', 'Monthly m²: new formwork only', 'Every month has its own forecast m², from the MFE New lines of every live project. Other product types (used, modification, re-design, direct) are left out.'), 'afterbegin');
        // Dispatch
        put('step-panel-7', card('mf-dis-pack', 'Daily packaging output', 'Packed m² each day, with the number of pieces (pcs).'), 'afterbegin');
        // Site
        put('step-panel-8', card('mf-site-status', 'Site Status', 'When each item is needed on site, for every project: customer, project, country, PIC and the date needed.')
          + card('mf-site-breakdown', 'Shell plan breakdown', 'How Shell Plan breaks the open project down.'), 'afterbegin');
        // The Ongoing / Past switch on MR11 and the department tables
        [9, 4, 5, 7].forEach(t => put(`step-panel-${t}`, `<div class="mf-viewbar" data-mf-viewbar></div>`, 'afterbegin'));
      }

      // Attachment cards that were not requested, kept in the code but not shown (see mount)
      var PARKED_ATTACH = { PLANNING: true };

      // =====================================================================
      // Ongoing and past projects, and Planning's release to Production
      // =====================================================================
      let VIEW = 'ongoing';
      try { VIEW = localStorage.getItem('mf.view') || 'ongoing'; } catch {}
      const isPast = r => !!appState.planPast[idOf(r)];
      const inView = r => VIEW === 'all' || (VIEW === 'past' ? isPast(r) : !isPast(r));
      // Projects added from today on wait for Planning; the ones from before stay in Production
      const GATE_FROM = '2026-12-03';
      function released(r) {
        const id = idOf(r);
        const st = (appState.planProduction[id] || {}).state;
        if (st === 'released') return true;
        if (st === 'held') return false;
        const listed = (window.MR11_PROJECTS || []).find(p => p.id === id);
        return !(listed && String(listed.createdAt || '').slice(0, 10) >= GATE_FROM);
      }
      window.mfReleased = released;
      window.mfInView = inView;
      // The switch filters what MR11 and the department tables show (header-scope.js uses sfInScope there)
      window.sfInScope = (orig => r => (orig ? orig(r) : true) && (!r || inView(r)))(window.sfInScope);

      function renderViewbars() {
        const all = allMr11Rows();
        const past = all.filter(isPast).length;
        document.querySelectorAll('[data-mf-viewbar]').forEach(bar => {
          const prodNote = bar.closest('#step-panel-4') ? (() => {
            const held = (typeof mr11RowsKeepLive === 'function' ? mr11RowsKeepLive() : all).filter(r => (r.isLive || r._otherProject) && !released(r));
            return held.length ? `<span class="mf-note">${plural(held.length, 'project')} waiting for Planning to release ${held.length === 1 ? 'it' : 'them'} to Production: ${held.map(r => esc(r.shortName || r.customerProject)).join(', ')}</span>` : '';
          })() : '';
          bar.innerHTML = `<div class="mf-seg" role="group" aria-label="Which projects to show">${[['ongoing', `Ongoing (${all.length - past})`], ['past', `Past (${past})`], ['all', 'All']]
            .map(([k, l]) => `<button type="button" data-mf-view="${k}" aria-pressed="${VIEW === k}">${l}</button>`).join('')}</div>${prodNote}`;
        });
      }

      function renderPlanProjects() {
        const b = body('mf-plan-projects');
        if (!b) return;
        const edit = may('PLANNING');
        const rows = (typeof mr11RowsKeepLive === 'function' ? mr11RowsKeepLive() : allMr11Rows()).filter(r => r.isLive || r._otherProject);
        const own = appState.planningProjects.map(p => ({ key: p.id, customerProject: p.name, shortName: p.shortName, status: 'Planning only', _planning: true }));
        b.innerHTML = tbl(['Project', 'Short name', 'Status', 'Production', 'Ongoing / past', ''], [...rows, ...own].map(r => {
          const id = idOf(r);
          const rel = r._planning ? null : released(r);
          const past = isPast(r);
          // Planning sets the short name here (BD may still change it on the BD page)
          const short = edit ? `<input data-mf-short="${esc(id)}" data-name="${esc(r.customerProject)}" value="${esc(r.shortName || '')}" maxlength="5" placeholder="Not set" aria-label="Short name of ${esc(r.customerProject)}" class="${inp} mf-mono" style="width:90px">`
            : (r.shortName ? esc(r.shortName) : '<span class="mf-muted">Not set</span>');
          return `<tr><td><strong>${esc(r.customerProject)}</strong>${r.isLive ? ' <span class="mf-muted">(open)</span>' : ''}</td>
            <td>${short}</td>
            <td>${esc(r.status || '')}</td>
            <td>${rel === null ? '<span class="mf-muted">Not in Production</span>' : rel ? pill('Released', 'ok') : pill('Waiting for Planning', 'warn')}</td>
            <td>${past ? pill('Past', 'muted') : pill('Ongoing', 'info')}</td>
            <td class="mf-right">${edit ? `${rel === null ? '' : btn(`data-mf="release" data-id="${esc(id)}" data-on="${rel ? '0' : '1'}"`, rel ? 'Hold back' : 'Release to Production', rel ? '' : 'mf-primary')} ${btn(`data-mf="past" data-id="${esc(id)}" data-on="${past ? '0' : '1'}"`, past ? 'Make ongoing' : 'Move to past')}` : ''}</td></tr>`;
        })) + (edit ? '' : readOnlyNote('Planning'));
      }

      // Planning-only projects join the MR11 table (and nothing else): no project code, no BD or Design
      function planningRows() {
        const start = Math.max(0, MONTH_KEYS.indexOf(today().slice(0, 7)));
        return appState.planningProjects.map(p => {
          const monthsM2 = MONTH_KEYS.map(k => n0(((p.months || []).find(m => m.month === k) || {}).m2));
          const total = monthsM2.reduce((a, b) => a + b, 0);
          return {
            key: p.id, isLive: false, _planning: true, _pending: {}, deleted: false, customerProject: p.customer ? `${p.customer} - ${p.name}` : p.name,
            buildingStream: '', projectNo: '', country: p.country || '', pic: p.pic || '', status: 'Planning only', product: p.product || 'MFE New', po: '',
            ncaQty: n0(p.m2), ncaRevDate: '', designFinal: null, shortName: p.shortName || '', location: '', lmeType: '', shellStatus: '', designStatus: '',
            paymentDate: '', processedDate: '', producedDate: '', dispatchDate: '', etd: '', atd: '', paymentTerm: '', advStatus: '', advancePct: 0,
            shellDate: '', designDate: '', lme: 0, incoterms: '', basePrice: 0, propsAcc: 0, lmeAdj: 0, freightAdj: 0, aluminium: 0, finalPrice: 0,
            monthsM2, totalForecastM2: total, formworkSystem: p.formwork || '', producedM2: 0, shippedM2: 0, pendingM2: n0(p.m2), readinessState: 'Planning only', _start: start
          };
        });
      }
      window.mfPlanningRows = planningRows;
      window.mr11ShownRows = (orig => function (all, alerts) {
        const out = orig.apply(this, arguments);
        if (!appState.planningProjects.length || typeof mr11Lines !== 'function') return out;
        const term = (($m('mr11-search') || {}).value || '').trim().toLowerCase();
        const extra = mr11Lines(planningRows()).filter(r => inView(r) && (!term || [r.customerProject, r.shortName, r.pic, r.country].some(v => String(v || '').toLowerCase().includes(term))));
        return [...out, ...extra];
      })(window.mr11ShownRows);

      function renderPlanOwn() {
        const b = body('mf-plan-own');
        if (!b) return;
        const edit = may('PLANNING');
        const start = Math.max(0, MONTH_KEYS.indexOf(today().slice(0, 7)));
        const months = MONTH_KEYS.slice(start, start + 3);
        const fw = Object.keys(typeof FORMWORK_FILL !== 'undefined' ? FORMWORK_FILL : {});
        const pr = Object.keys(typeof PRODUCT_FONT !== 'undefined' ? PRODUCT_FONT : {});
        const rows = appState.planningProjects.map(p => `<tr><td><strong>${esc(p.name)}</strong>${p.customer ? `<br><span class="mf-muted">${esc(p.customer)}</span>` : ''}</td><td>${esc(p.shortName || '')}</td><td>${esc(p.country || '')}</td><td>${esc(p.pic || '')}</td>
          <td>${esc(p.formwork || '')}<br><span class="mf-muted">${esc(p.product || '')}</span></td><td class="mf-num">${fmtNum(p.m2, 0)}</td>
          <td>${(p.months || []).filter(m => m.m2 > 0).map(m => `${esc(MONTH_LABELS[MONTH_KEYS.indexOf(m.month)] || m.month)}: ${fmtNum(m.m2, 0)}`).join('<br>') || '<span class="mf-muted">None</span>'}</td>
          <td>${isPast({ key: p.id }) ? pill('Past', 'muted') : pill('Ongoing', 'info')}</td>
          <td class="mf-right">${edit ? btn(`data-mf="plan-del" data-id="${esc(p.id)}"`, 'Remove', 'mf-danger') : ''}</td></tr>`);
        const form = !edit ? readOnlyNote('Planning') : `<form class="mf-form" data-mf-form="plan-add">
            <label>Project name *<input name="name" required maxlength="160" class="${inp}"></label>
            <label>Customer<input name="customer" maxlength="160" class="${inp}"></label>
            <label>Short name<input name="shortName" maxlength="5" pattern="[A-Za-z0-9]{1,5}" title="Up to 5 letters or numbers" class="${inp} mf-mono"></label>
            <label>Country<input name="country" maxlength="60" class="${inp}"></label>
            <label>PIC<input name="pic" maxlength="120" class="${inp}"></label>
            <label>Formwork type<select name="formwork" class="${inp}">${fw.map(f => `<option>${esc(f)}</option>`).join('')}</select></label>
            <label>Product type<select name="product" class="${inp}">${pr.map(f => `<option>${esc(f)}</option>`).join('')}</select></label>
            <label>Total m² *<input name="m2" type="number" min="0" step="0.01" required class="${inp}"></label>
            ${months.map((k, i) => `<label>Forecast ${esc(MONTH_LABELS[start + i] || k)} (m²)<input name="m_${k}" type="number" min="0" step="0.01" class="${inp}"></label>`).join('')}
            <div class="mf-form-go">${btn('type="submit"', 'Add Planning project', 'mf-primary')}</div></form>`;
        b.innerHTML = tbl(['Project', 'Short name', 'Country', 'PIC', 'Formwork / product', 'm²', 'Forecast', 'Ongoing / past', ''], rows) + form;
      }

      // =====================================================================
      // Documents
      // =====================================================================
      const ATTACH_DEPTS = { BD: ['BD'], FINANCE: ['FINANCE'], PLANNING: ['PLANNING'], DESIGN: ['DESIGN', 'SHELLPLAN'] };
      const KINDS = { nca: 'NCA', payment: 'Payment slip', po: 'PO', comparison: 'Comparison', drawing: 'Drawing' };
      const mayAttach = dept => may(...(ATTACH_DEPTS[dept] || []));
      const kb = n => (n >= 1048576 ? `${fmtNum(n / 1048576, 1)} MB` : `${fmtNum(Math.max(1, n / 1024), 0)} KB`);
      function renderAttach(id, dept, kinds) {
        const b = body(id);
        if (!b) return;
        const files = appState.attachFiles.filter(f => f.dept === dept && kinds.includes(f.kind));
        const edit = mayAttach(dept);
        const rows = files.map(f => `<tr><td>${HOSTED ? `<a href="/api/files/${encodeURIComponent(f.id)}" class="mf-link" download>${esc(f.name)}</a>` : esc(f.name)}</td><td>${esc(KINDS[f.kind] || f.kind)}</td><td>${kb(f.size)}</td><td>${esc(f.by || '')}</td><td>${esc(fmtD(String(f.at || '').slice(0, 10)))}</td><td>${esc(f.note || '')}</td>
          <td class="mf-right">${edit && HOSTED ? btn(`data-mf="file-del" data-id="${esc(f.id)}"`, 'Remove', 'mf-danger') : ''}</td></tr>`);
        const form = !HOSTED ? '<p class="mf-note">Documents can be attached on the hosted site.</p>' : !edit ? readOnlyNote(dept === 'DESIGN' ? 'Design and Shell Plan' : ROLES[dept]) : `<form class="mf-form" data-mf-form="file-add" data-dept="${dept}">
            ${kinds.length > 1 ? `<label>Kind<select name="kind" class="${inp}">${kinds.map(k => `<option value="${k}">${KINDS[k]}</option>`).join('')}</select></label>` : `<input type="hidden" name="kind" value="${kinds[0]}">`}
            <label>File (PDF, picture, Excel, Word, CSV, DWG, DXF or ZIP; up to 3 MB)<input name="file" type="file" required class="${inp}" accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.docx,.doc,.csv,.dwg,.dxf,.zip"></label>
            <label>Note<input name="note" maxlength="300" class="${inp}"></label>
            <div class="mf-form-go">${btn('type="submit"', 'Attach', 'mf-primary')}</div></form>`;
        b.innerHTML = tbl(['File', 'Kind', 'Size', 'By', 'Date', 'Note', ''], rows) + form;
      }
      async function uploadFile(form) {
        const dept = form.dataset.dept;
        const file = form.file.files[0];
        if (!file) return notify('Choose a file first.', 'error');
        if (file.size > 3 * 1024 * 1024) return notify('A file can be at most 3 MB.', 'error');
        const data = await new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = bad; r.readAsDataURL(file); });
        const go = form.querySelector('[type=submit]') || { };
        const goText = go.textContent;
        go.disabled = true; go.textContent = 'Uploading…';
        try {
          const res = await fetch('/api/files', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: activeId(), dept, kind: form.kind.value, name: file.name, data }) });
          const out = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(out.error || 'The file could not be uploaded.');
          const f = out.file;
          appState.attachFiles = [...appState.attachFiles, { id: f.id, dept, kind: form.kind.value, name: f.name, size: f.size, type: f.type, by: f.by || byName(), at: new Date().toISOString().slice(0, 19), note: (form.note ? form.note.value : '').trim().slice(0, 300), ...(form.dataset.po ? { po: form.dataset.po } : {}) }];
          logActivity(`Attached ${f.name} (${KINDS[form.kind.value]}) to ${appState.projectName}`);
          notify(`${f.name} is attached.`, 'success');
          refreshAll();
        } catch (err) {
          notify(err.message, 'error');
          go.disabled = false; go.textContent = goText;
        }
      }
      async function removeFile(id) {
        const f = appState.attachFiles.find(x => x.id === id);
        if (!f || !mayAttach(f.dept)) return;
        if (!window.confirm(`Remove ${f.name}? The file is deleted.`)) return;
        try {
          const res = await fetch(`/api/files/${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'same-origin' });
          if (!res.ok) { const out = await res.json().catch(() => ({})); throw new Error(out.error || 'The file could not be removed.'); }
          appState.attachFiles = appState.attachFiles.filter(x => x.id !== id);
          logActivity(`Removed ${f.name} from ${appState.projectName}`);
          refreshAll();
        } catch (err) { notify(err.message, 'error'); }
      }

      // =====================================================================
      // BD
      // =====================================================================
      function renderBlocks() {
        const b = body('mf-bd-blocks');
        if (!b) return;
        const edit = may('BD');
        const list = appState.blockNca;
        const est = list.reduce((a, x) => a + n0(x.est), 0), act = list.reduce((a, x) => a + n0(x.actual), 0);
        const hasAct = list.some(x => x.actual !== null && x.actual !== undefined && x.actual !== '');
        const num = (x, f) => edit ? `<input type="number" min="0" step="0.01" data-mf-blk="${esc(x.id)}" data-f="${f}" value="${x[f] === null || x[f] === undefined ? '' : x[f]}" class="${inp} mf-num" aria-label="${f === 'est' ? 'Estimated' : 'Actual'} NCA m² for ${esc(x.block)}">` : (x[f] === null || x[f] === undefined ? '—' : fmtNum(x[f]));
        const rows = list.map(x => `<tr><td><strong>${esc(x.block)}</strong></td><td>${num(x, 'est')}</td><td>${num(x, 'actual')}</td><td class="mf-num">${x.actual === null || x.actual === undefined || x.est === null || x.est === undefined ? '—' : fmtNum(n0(x.actual) - n0(x.est))}</td><td class="mf-right">${edit ? btn(`data-mf="blk-del" data-id="${esc(x.id)}"`, 'Remove', 'mf-danger') : ''}</td></tr>`);
        const foot = list.length ? `<tfoot><tr><td>Total</td><td class="mf-num">${fmtNum(est)}</td><td class="mf-num">${hasAct ? fmtNum(act) : '—'}</td><td class="mf-num">${hasAct ? fmtNum(act - est) : '—'}</td><td></td></tr></tfoot>` : '';
        const nca = n0(appState.ncaArea);
        const warn = list.length && Math.abs(est - nca) > 0.5 ? `<p class="mf-note mf-warn-t">The blocks' estimates add up to ${fmtNum(est)} m²; the project NCA is ${fmtNum(nca)} m².</p>` : '';
        const known = [...new Set([...(appState.blocks || []), ...appState.mr11Lines.flatMap(l => String(l.blocks || '').split(',').map(s => s.trim()))].filter(Boolean))];
        const form = !edit ? readOnlyNote('BD') : `<form class="mf-form" data-mf-form="blk-add"><label>Tower / block *<input name="block" list="mf-blocks-dl" required maxlength="80" class="${inp}"></label><datalist id="mf-blocks-dl">${known.map(k => `<option value="${esc(k)}">`).join('')}</datalist>
          <label>Estimated NCA m²<input name="est" type="number" min="0" step="0.01" class="${inp}"></label><div class="mf-form-go">${btn('type="submit"', 'Add block', 'mf-primary')}</div></form>`;
        b.innerHTML = tbl(['Tower / block', 'Estimated NCA m²', 'Actual NCA m²', 'Difference', ''], rows, foot) + warn + form;
      }

      function renderPriceTypes() {
        const b = body('mf-bd-types');
        if (!b || typeof mr11Lines !== 'function') return;
        const live = (typeof mr11RowsKeepLive === 'function' ? mr11RowsKeepLive() : allMr11Rows()).filter(r => r.isLive);
        const lines = mr11Lines(live);
        const groups = {};
        lines.forEach(l => {
          const k = l.product || 'Not set';
          const g = groups[k] = groups[k] || { n: 0, m2: 0, prices: [], value: 0, finalW: 0 };
          g.n++; g.m2 += n0(l.ncaQty); g.value += n0(l._value); g.finalW += n0(l.finalPrice) * n0(l.ncaQty);
          if (l._ownPrice || n0(l.basePrice) > 0) g.prices.push(n0(l.basePrice));
        });
        const rows = Object.entries(groups).sort((a, b) => (a[0] === 'MFE New' ? -1 : b[0] === 'MFE New' ? 1 : a[0].localeCompare(b[0]))).map(([k, g]) => {
          const lo = Math.min(...g.prices), hi = Math.max(...g.prices);
          const sell = !g.prices.length ? '—' : lo === hi ? fmtNum(lo) : `${fmtNum(lo)} – ${fmtNum(hi)}`;
          return `<tr${k === 'MFE New' ? ' class="mf-hl"' : ''}><td><strong>${esc(k)}</strong></td><td class="mf-num">${g.n}</td><td class="mf-num">${fmtNum(g.m2)}</td><td class="mf-num">${sell}</td><td class="mf-num">${g.m2 ? fmtNum(g.finalW / g.m2) : '—'}</td><td class="mf-num">${formatUSD(g.value)}</td></tr>`;
        });
        b.innerHTML = tbl(['Product type', 'Lines', 'm²', 'Selling price (USD/m²)', 'Average final price (USD/m²)', 'Value'], rows) + '<p class="mf-note">Prices are set on each MR11 line above. A range means lines of that product type have different prices.</p>';
      }

      // How Shell Plan breaks the open project down: streams, the lines in each, and building levels
      function breakdownHtml() {
        const plan = appState.streamPlan || { names: [], split: {} };
        const byStream = {};
        appState.mr11Lines.forEach((l, i) => {
          const pieces = (plan.split || {})[l.id] || [];
          if (!pieces.length) { const s = l.stream || 'Not split yet'; (byStream[s] = byStream[s] || []).push({ l, i, m2: n0(l.m2), est: true }); return; }
          pieces.forEach(pc => (byStream[pc.stream] = byStream[pc.stream] || []).push({ l, i, m2: n0(pc.m2) }));
        });
        const names = Object.keys(byStream).sort((a, b) => (parseFloat(String(a).replace(/[^0-9.]/g, '')) || 999) - (parseFloat(String(b).replace(/[^0-9.]/g, '')) || 999));
        const rows = names.map(s => {
          const items = byStream[s];
          const total = items.reduce((a, x) => a + x.m2, 0);
          return `<tr><td><strong>${esc(s)}</strong></td><td>${items.map(x => `Line ${x.i + 1}: ${esc(x.l.formwork || '')}${x.l.product ? ` · ${esc(x.l.product)}` : ''}${x.l.blocks ? ` · ${esc(x.l.blocks)}` : ''} — ${fmtNum(x.m2)} m²${x.est ? ' <span class="mf-muted">(BD estimate)</span>' : ''}`).join('<br>')}</td><td class="mf-num">${fmtNum(total)}</td></tr>`;
        });
        const levels = {};
        appState.levels.forEach(l => (levels[l.block || '—'] = levels[l.block || '—'] || []).push(l));
        const lv = Object.entries(levels).map(([blk, ls]) => `<tr><td><strong>${esc(blk)}</strong></td><td>${ls.map(l => `${esc(l.level)}${l.m2 ? ` (${fmtNum(l.m2)} m²)` : ''}`).join(', ')}</td><td class="mf-num">${fmtNum(ls.reduce((a, l) => a + n0(l.m2), 0))}</td></tr>`);
        return `<p class="text-[11px] font-semibold text-slate-600">${esc(appState.projectName)}</p>${tbl(['Stream', 'Lines in the stream', 'm²'], rows)}${lv.length ? `<p class="text-[11px] font-semibold text-slate-600 mt-2">Building levels</p>${tbl(['Building / block', 'Levels', 'm²'], lv)}` : ''}`;
      }

      // Country and PIC are required: the gate already counts them; the fields say so as you type
      function markRequired() {
        ['bd-country-name', 'bd-pic-name'].forEach(id => {
          const el = $m(id);
          if (!el) return;
          const bad = !el.value.trim();
          el.setAttribute('aria-invalid', String(bad));
          el.classList.toggle('mf-bad', bad);
          let msg = el.parentElement.querySelector('.mf-req-msg');
          if (bad && !msg) { el.insertAdjacentHTML('afterend', `<p class="mf-req-msg">${id === 'bd-country-name' ? 'Country' : 'PIC'} is required.</p>`); }
          else if (!bad && msg) msg.remove();
        });
      }

      // =====================================================================
      // Finance
      // =====================================================================
      const poKey = id => `${activeId()}:${id}`;
      // A PO's own document (the only attachment asked for so far) and its shipments. POs and
      // shipments are not one to one: 2 POs can go in 1 shipment, or 1 PO in 2 shipments.
      const poFiles = id => appState.attachFiles.filter(f => f.dept === 'FINANCE' && f.kind === 'po' && f.po === id);
      const fileLink = f => (HOSTED ? `<a href="/api/files/${encodeURIComponent(f.id)}" class="mf-link" download>${esc(f.name)}</a>` : esc(f.name));
      const shipsOf = p => (Array.isArray(p.shipments) ? p.shipments : []);
      const cleanShips = text => [...new Set(String(text || '').split(/[,;\n]/).map(x => x.trim().slice(0, 80)).filter(x => x && x !== '-'))].slice(0, 20);
      // The shipments Dispatch already knows for the open project: the freight booking, its containers' bookings, its lorries
      function knownShipments() {
        const out = [];
        const add = (ref, what) => { if (ref && !out.some(o => o.ref === ref)) out.push({ ref, what }); };
        add(String(appState.freightRef || '').trim(), 'Freight booking');
        (appState.containers || []).filter(c => c.project === activeId()).forEach(c => add(String(c.booking || '').trim(), 'Container booking'));
        (appState.lorries || []).filter(l => l.row === 'LIVE' && l.status !== 'Cancelled').forEach(l => add(l.id, `${l.kind || ''} lorry${l.ref ? ` ${l.ref}` : ''}`.trim()));
        return out;
      }
      function renderPOs() {
        const b = body('mf-fin-pos');
        if (!b) return;
        const edit = may('FINANCE');
        const list = appState.purchaseOrders;
        const total = list.reduce((a, p) => a + n0(p.amount), 0);
        const rows = list.map(p => {
          const chk = appState.poChecks[poKey(p.id)];
          const files = poFiles(p.id);
          const doc = (files.length ? files.map(f => `<div class="mf-file">${fileLink(f)}${edit && HOSTED ? ` ${btn(`data-mf="file-del" data-id="${esc(f.id)}" aria-label="Remove ${esc(f.name)}"`, '×', 'mf-danger mf-xs')}` : ''}</div>`).join('') : '<span class="mf-muted">No document</span>')
            + (edit && HOSTED ? `<form class="mf-form mf-inline" data-mf-form="file-add" data-dept="FINANCE" data-po="${esc(p.id)}"><input type="hidden" name="kind" value="po"><input name="file" type="file" required aria-label="PO document for ${esc(p.no)}" class="${inp} mf-file-in" accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.docx,.doc,.csv,.zip">${btn('type="submit"', files.length ? 'Add file' : 'Attach PO', 'mf-xs')}</form>` : '');
          const ships = shipsOf(p);
          const shipCell = (ships.length ? ships.map(x => `<span class="mf-chip mf-mono">${esc(x)}</span>`).join(' ') : '<span class="mf-muted">Not linked</span>')
            + (edit ? ` ${btn(`data-mf="po-ship" data-id="${esc(p.id)}"`, ships.length ? 'Change' : 'Link shipments', 'mf-xs')}` : '');
          return `<tr><td class="mf-mono"><strong>${esc(p.no)}</strong></td><td>${esc(fmtD(p.date || '')) || '<span class="mf-muted">Not yet</span>'}</td><td class="mf-num">${p.amount === null || p.amount === undefined ? '—' : formatUSD(p.amount)}</td>
            <td>${doc}</td><td>${shipCell}</td><td>${esc(p.note || '')}</td>
            <td>${chk ? pill(`Checked by ${chk.by || 'Planning'}, ${fmtD(chk.date)}`, 'ok') : pill('Not checked', 'warn')}</td><td class="mf-right">${edit ? btn(`data-mf="po-del" data-id="${esc(p.id)}"`, 'Remove', 'mf-danger') : ''}</td></tr>`;
        });
        const foot = list.length ? `<tfoot><tr><td>${plural(list.length, 'PO')}</td><td></td><td class="mf-num">${formatUSD(total)}</td><td colspan="5"></td></tr></tfoot>` : '';
        const old = !list.length && appState.poNo ? `<p class="mf-note">BD's PO from before: <strong>${esc(appState.poNo)}</strong>. Add it here to keep it with the others.</p>` : '';
        const known = knownShipments();
        const form = !edit ? readOnlyNote('Finance') : `<form class="mf-form" data-mf-form="po-add"><label>PO no. *<input name="no" required maxlength="60" class="${inp} mf-mono"></label><label>PO date<input name="date" type="date" class="${inp}"></label>
          <label>Amount (USD)<input name="amount" type="number" min="0" step="0.01" class="${inp}"></label><label>Shipments<input name="ships" list="mf-ship-dl" maxlength="400" placeholder="Booking or lorry refs, comma separated" class="${inp} mf-mono"></label><datalist id="mf-ship-dl">${known.map(k => `<option value="${esc(k.ref)}">${esc(k.what)}</option>`).join('')}</datalist>
          <label>Note<input name="note" maxlength="300" placeholder="For example: delivery 3, after delivery" class="${inp}"></label><div class="mf-form-go">${btn('type="submit"', 'Add PO', 'mf-primary')}</div></form>`;
        b.innerHTML = tbl(['PO no.', 'PO date', 'Amount', 'PO document', 'Shipments', 'Note', 'Planning check', ''], rows, foot) + old + form + shipmentView(list, known);
      }
      // The other way round: each shipment and the POs in it
      function shipmentView(list, known) {
        const refs = [...new Set(list.flatMap(shipsOf))];
        if (!refs.length) return '';
        const what = ref => { const k = known.find(x => x.ref === ref); return k ? esc(k.what) : '<span class="mf-muted">Not in Dispatch yet</span>'; };
        const rows = refs.map(ref => {
          const pos = list.filter(p => shipsOf(p).includes(ref));
          const shared = pos.filter(p => shipsOf(p).length > 1).map(p => p.no);
          const tag = pos.length > 1 ? pill(`${pos.length} POs in 1 shipment`, 'info') : shared.length ? pill(`${pos[0].no} is split over ${shipsOf(pos[0]).length} shipments`, 'info') : pill('1 PO, 1 shipment', 'ok');
          return `<tr><td class="mf-mono"><strong>${esc(ref)}</strong></td><td>${what(ref)}</td><td>${pos.map(p => `<span class="mf-chip mf-mono">${esc(p.no)}</span>`).join(' ')}</td><td>${tag}</td></tr>`;
        });
        const none = list.filter(p => !shipsOf(p).length).length;
        return `<h4 class="text-xs font-bold text-slate-700 mt-3">By shipment</h4>` + tbl(['Shipment', 'From Dispatch', 'POs in it', ''], rows) + (none ? `<p class="mf-note">${plural(none, 'PO')} not linked to a shipment yet.</p>` : '');
      }

      const CHECK_DEPTS = { BD: 'BD', PLANNING: 'Planning', DESIGN: 'Design & Shell Plan', PRODUCTION: 'Production', DISPATCH: 'Dispatch' };
      function renderChecks() {
        const b = body('mf-fin-checks');
        if (!b) return;
        const edit = may('FINANCE');
        const list = [...appState.crossChecks].sort((a, b) => String(b.date).localeCompare(String(a.date)));
        const latest = Object.keys(CHECK_DEPTS).map(d => { const c = list.find(x => x.dept === d); return `<span class="mf-chip">${esc(CHECK_DEPTS[d])}: ${c ? (c.result === 'MATCH' ? pill(`matches, ${fmtD(c.date)}`, 'ok') : pill(`does not match, ${fmtD(c.date)}`, 'bad')) : '<span class="mf-muted">not checked</span>'}</span>`; }).join('');
        const rows = list.map(c => `<tr><td>${esc(fmtD(c.date))}</td><td>${esc(c.payment || '')}</td><td>${esc(CHECK_DEPTS[c.dept] || c.dept)}</td><td>${c.result === 'MATCH' ? pill('Matches', 'ok') : pill('Does not match', 'bad')}</td><td>${esc(c.note || '')}</td><td>${esc(c.by || '')}</td><td class="mf-right">${edit ? btn(`data-mf="chk-del" data-id="${esc(c.id)}"`, 'Remove', 'mf-danger') : ''}</td></tr>`);
        const pays = (typeof termsList === 'function' ? termsList() : []).map(t => `${t.type} ${fmtNum(t.pct, 0)}%`);
        const form = !edit ? readOnlyNote('Finance') : `<form class="mf-form" data-mf-form="chk-add"><label>Payment *<input name="payment" list="mf-pay-dl" required maxlength="120" class="${inp}"></label><datalist id="mf-pay-dl">${pays.map(p => `<option value="${esc(p)}">`).join('')}</datalist>
          <label>Checked with<select name="dept" class="${inp}">${Object.entries(CHECK_DEPTS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
          <label>Result<select name="result" class="${inp}"><option value="MATCH">Figures match</option><option value="MISMATCH">Figures do not match</option></select></label>
          <label>Date<input name="date" type="date" value="${today()}" required class="${inp}"></label><label>Note<input name="note" maxlength="500" class="${inp}"></label><div class="mf-form-go">${btn('type="submit"', 'Record cross-check', 'mf-primary')}</div></form>`;
        b.innerHTML = `<div class="mf-chips">${latest}</div>` + tbl(['Date', 'Payment', 'Checked with', 'Result', 'Note', 'By', ''], rows) + form;
      }

      function renderPlanPOs() {
        const b = body('mf-plan-pos');
        if (!b) return;
        const edit = may('PLANNING');
        const rows = appState.purchaseOrders.map(p => { const chk = appState.poChecks[poKey(p.id)]; return `<tr><td class="mf-mono"><strong>${esc(p.no)}</strong></td><td>${esc(fmtD(p.date || ''))}</td><td class="mf-num">${p.amount === null || p.amount === undefined ? '—' : formatUSD(p.amount)}</td><td>${poFiles(p.id).map(fileLink).join('<br>') || '<span class="mf-muted">No document</span>'}</td><td>${shipsOf(p).map(x => `<span class="mf-chip mf-mono">${esc(x)}</span>`).join(' ') || '<span class="mf-muted">Not linked</span>'}</td><td>${esc(p.note || '')}</td>
          <td>${chk ? pill(`Checked by ${chk.by || 'Planning'}, ${fmtD(chk.date)}`, 'ok') : pill('Not checked', 'warn')}</td><td class="mf-right">${edit ? btn(`data-mf="po-check" data-id="${esc(p.id)}" data-on="${chk ? '0' : '1'}"`, chk ? 'Undo check' : 'Mark checked', chk ? '' : 'mf-primary') : ''}</td></tr>`; });
        b.innerHTML = `<p class="text-[11px] font-semibold text-slate-600">${esc(appState.projectName)}</p>` + tbl(['PO no.', 'PO date', 'Amount', 'PO document', 'Shipments', 'Note', 'Check', ''], rows) + (edit ? '' : readOnlyNote('Planning'));
      }

      // =====================================================================
      // CEO: every month has its own m², new formwork (MFE New) only
      // =====================================================================
      function renderCeoMonths() {
        const b = body('mf-ceo-months');
        if (!b) return;
        // Follows the CEO page's "View by" and its country / project filters
        const view = appState.ceoView || 'month';
        const rows = typeof ceoRows === 'function' ? ceoRows() : allMr11Rows();
        const groupOf = view === 'country' && typeof countryOf === 'function' ? countryOf : l => String(l.customerProject || l.key || '').trim();
        const lines = (typeof mr11Lines === 'function' ? mr11Lines(rows) : []).filter(l => /^MFE New$/i.test(String(l.product || '').trim()));
        const byGroup = {};
        lines.forEach(l => {
          const k = groupOf(l);
          const r = byGroup[k] || (byGroup[k] = { name: k, months: MONTH_KEYS.map(() => 0) });
          MONTH_KEYS.forEach((_, i) => { r.months[i] += Number((l.monthsM2 || [])[i]) || 0; });
        });
        const sumOf = r => r.months.reduce((x, y) => x + y, 0);
        const list = Object.values(byGroup).filter(r => sumOf(r) > 0).sort((a, b) => sumOf(b) - sumOf(a));
        const totals = MONTH_KEYS.map((_, i) => Math.round(list.reduce((a, r) => a + r.months[i], 0)));
        const grand = totals.reduce((a, v) => a + v, 0);
        // The bars: one per month, or one per project / country
        const barItems = view === 'month' ? totals.map((v, i) => ({ label: MONTH_LABELS[i], v })) : list.slice(0, 12).map(r => ({ label: r.name, v: Math.round(sumOf(r)) }));
        const peak = Math.max(1, ...barItems.map(x => x.v));
        const bars = `<div class="mf-ceo-bars">${barItems.map(x => `<div class="mf-ceo-bar" title="${esc(`${x.label}: ${fmtNum(x.v, 0)} m²`)}"><strong>${fmtNum(x.v, 0)}</strong><div class="mf-ceo-col"><span style="height:${Math.round(x.v / peak * 100)}%"></span></div><em>${esc(x.label.length > 16 ? `${x.label.slice(0, 15)}…` : x.label)}</em></div>`).join('')}</div>`;
        const cells = v => (v ? fmtNum(v, 0) : '<span class="mf-muted">—</span>');
        const head = view === 'country' ? 'Country' : 'Project';
        const trs = list.map(r => `<tr><td><strong>${esc(r.name)}</strong></td>${r.months.map(v => `<td class="mf-num">${cells(v)}</td>`).join('')}<td class="mf-num"><strong>${fmtNum(sumOf(r), 0)}</strong></td></tr>`);
        const foot = `<tfoot><tr><td>New formwork, all ${view === 'country' ? 'countries' : 'projects'}</td>${totals.map(v => `<td class="mf-num">${fmtNum(v, 0)}</td>`).join('')}<td class="mf-num">${fmtNum(grand, 0)}</td></tr></tfoot>`;
        const best = barItems.reduce((m, x) => (x.v > m.v ? x : m), { label: '—', v: 0 });
        const bestName = view === 'month' ? 'Busiest month' : view === 'country' ? 'Largest country' : 'Largest project';
        const filtered = appState.ceoCountry || appState.ceoProject;
        b.innerHTML = `<div class="mf-stats"><div class="mf-stat"><span>New formwork, ${MONTH_LABELS[0]} to ${MONTH_LABELS[MONTH_LABELS.length - 1]}</span><strong>${fmtNum(grand, 0)} m²</strong><em>${plural(list.length, view === 'country' ? 'country' : 'project', view === 'country' ? 'countries' : 'projects')}${filtered ? ' (filtered)' : ''}</em></div><div class="mf-stat"><span>${bestName}</span><strong>${esc(best.label)}</strong><em>${fmtNum(best.v, 0)} m²</em></div></div>`
          + bars + tbl([head, ...MONTH_LABELS.map(l => `<span class="mf-num">${l}</span>`), 'Total m²'], trs, foot)
          + '<p class="mf-note">A mockup for the CEO\'s feedback: the m² each month is the forecast keyed on the MR11 lines whose product is MFE New. It follows "View by" and the filters below.</p>';
      }
      // The CEO page redraws itself when its view or filters change: keep this card in step
      // It sits just under the CEO page's filter bar, so it is lifted out before the page redraws and put back after
      if (typeof window.renderCeo === 'function') window.renderCeo = (orig => function () {
        const cardEl = $m('mf-ceo-months'), root = $m('ceo-content');
        if (cardEl && root && root.contains(cardEl)) root.before(cardEl);
        const out = orig.apply(this, arguments);
        try {
          if (cardEl && root && root.firstElementChild) root.firstElementChild.after(cardEl);
          renderCeoMonths();
        } catch (err) { console.error('[meeting-features]', err); }
        return out;
      })(window.renderCeo);

      // =====================================================================
      // Design & Shell Plan
      // =====================================================================
      let DES_MONTHS = 3;
      try { DES_MONTHS = Number(localStorage.getItem('mf.desMonths')) === 1 ? 1 : 3; } catch {}
      const PRIORITY_ORDER = { High: 0, Medium: 1, Low: 2 };
      function renderDesignMaster() {
        const b = body('mf-des-master');
        if (!b) return;
        const start = Math.max(0, MONTH_KEYS.indexOf(today().slice(0, 7)));
        const idx = Array.from({ length: DES_MONTHS }, (_, i) => start + i).filter(i => i < MONTH_KEYS.length);
        const rows = allMr11Rows().filter(r => !isPast(r)).map(r => ({ r, p: r.priority || '' }));
        rows.sort((a, b) => (PRIORITY_ORDER[a.p] ?? 3) - (PRIORITY_ORDER[b.p] ?? 3) || String(a.r.customerProject).localeCompare(String(b.r.customerProject)));
        const sums = idx.map(i => rows.reduce((a, x) => a + n0((x.r.monthsM2 || [])[i]), 0));
        const tone = { High: 'bad', Medium: 'warn', Low: 'info' };
        const body2 = rows.map(({ r, p }) => {
          const open = r.isLive ? btn('data-mf="des-open-live"', 'Open card', 'mf-primary') : r._otherProject ? btn(`data-mf="des-open" data-id="${esc(r.key)}"`, 'Open card') : '<span class="mf-muted">Sample row</span>';
          return `<tr${r.isLive ? ' class="mf-hl"' : ''}><td>${p ? pill(p, tone[p]) : '<span class="mf-muted">Not set</span>'}</td><td><strong>${esc(r.customerProject)}</strong>${r.shortName ? ` <span class="mf-muted">${esc(r.shortName)}</span>` : ''}</td>
            <td>${esc(r.formworkSystem || '')}</td><td class="mf-num">${fmtNum(r.ncaQty, 0)}</td><td>${esc(r.shellStatus || '')}</td><td>${esc(r.designStatus || '')}</td>
            ${idx.map(i => `<td class="mf-num">${n0((r.monthsM2 || [])[i]) ? fmtNum((r.monthsM2 || [])[i], 0) : '—'}</td>`).join('')}<td class="mf-right">${open}</td></tr>`;
        });
        const foot = `<tfoot><tr><td colspan="6">Forecast total (Master Schedule)</td>${sums.map(s => `<td class="mf-num">${fmtNum(s, 0)}</td>`).join('')}<td></td></tr></tfoot>`;
        b.innerHTML = `<div class="mf-seg" role="group" aria-label="Summary period">${[[1, 'Next month'], [3, 'Next 3 months']].map(([n, l]) => `<button type="button" data-mf-desm="${n}" aria-pressed="${DES_MONTHS === n}">${l}</button>`).join('')}</div>`
          + tbl(['Priority (BD)', 'Project', 'Formwork', 'NCA m²', 'Shell Plan', 'Design', ...idx.map(i => `${esc(MONTH_LABELS[i])} m²`), ''], body2, foot);
      }

      function renderLevels() {
        const b = body('mf-des-levels');
        if (!b) return;
        const edit = may('SHELLPLAN', 'DESIGN');
        const groups = {};
        appState.levels.forEach(l => (groups[l.block] = groups[l.block] || []).push(l));
        const rows = Object.entries(groups).flatMap(([blk, ls]) => ls.map((l, k) => `<tr><td>${k === 0 ? `<strong>${esc(blk || '—')}</strong>` : ''}</td><td>${esc(l.level)}</td><td class="mf-num">${l.m2 === null || l.m2 === undefined ? '—' : fmtNum(l.m2)}</td><td class="mf-right">${edit ? btn(`data-mf="lvl-del" data-id="${esc(l.id)}"`, 'Remove', 'mf-danger') : ''}</td></tr>`)
          .concat(ls.length > 1 ? [`<tr class="mf-sub"><td></td><td>${plural(ls.length, 'level')}</td><td class="mf-num">${fmtNum(ls.reduce((a, l) => a + n0(l.m2), 0))}</td><td></td></tr>`] : []));
        const known = [...new Set([...(appState.blocks || []), ...appState.blockNca.map(x => x.block), ...appState.mr11Lines.flatMap(l => String(l.blocks || '').split(',').map(s => s.trim()))].filter(Boolean))];
        const form = !edit ? readOnlyNote('Design and Shell Plan') : `<form class="mf-form" data-mf-form="lvl-add"><label>Building / block *<input name="block" list="mf-lvl-dl" required maxlength="80" class="${inp}"></label><datalist id="mf-lvl-dl">${known.map(k => `<option value="${esc(k)}">`).join('')}</datalist>
          <label>Levels *<input name="level" required maxlength="200" placeholder="L1, or L1-L12 to add twelve" class="${inp}"></label><label>m² per level<input name="m2" type="number" min="0" step="0.01" class="${inp}"></label><div class="mf-form-go">${btn('type="submit"', 'Add levels', 'mf-primary')}</div></form>`;
        b.innerHTML = tbl(['Building / block', 'Level', 'm²', ''], rows) + form;
      }

      // =====================================================================
      // Dispatch: daily packaging output
      // =====================================================================
      function renderPack() {
        const b = body('mf-dis-pack');
        if (!b) return;
        const edit = may('DISPATCH');
        const byDay = {};
        appState.packLog.forEach(p => { const d = byDay[p.date] = byDay[p.date] || { m2: 0, packs: 0, n: 0 }; d.m2 += n0(p.m2); d.packs += n0(p.packs); d.n++; });
        const t = today();
        const back = k => { const d = new Date(`${t}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - k); return d.toISOString().slice(0, 10); };
        const week = Array.from({ length: 7 }, (_, k) => back(k));
        const weekM2 = week.reduce((a, d) => a + n0((byDay[d] || {}).m2), 0);
        const days = week.filter(d => byDay[d]).length;
        const best = Object.entries(byDay).sort((a, b) => b[1].m2 - a[1].m2)[0];
        const stat = (l, v, s = '') => `<div class="mf-stat"><span>${l}</span><strong>${v}</strong>${s ? `<em>${s}</em>` : ''}</div>`;
        const stats = `<div class="mf-stats">${stat('Packed today', `${fmtNum((byDay[t] || {}).m2 || 0, 0)} m²`, `${fmtNum((byDay[t] || {}).packs || 0, 0)} pcs`)}${stat('Last 7 days', `${fmtNum(weekM2, 0)} m²`)}${stat('Daily average (days packed)', `${fmtNum(days ? weekM2 / days : 0, 0)} m²`)}${stat('Best day', best ? `${fmtNum(best[1].m2, 0)} m²` : '—', best ? fmtD(best[0]) : '')}</div>`;
        const rows = [...appState.packLog].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 30).map(p => `<tr><td>${esc(fmtD(p.date))}</td><td class="mf-num">${fmtNum(p.m2)}</td><td class="mf-num">${p.packs === null || p.packs === undefined ? '—' : fmtNum(p.packs, 0)}</td><td>${esc(p.note || '')}</td><td>${esc(p.by || '')}</td><td class="mf-right">${edit ? btn(`data-mf="pack-del" data-id="${esc(p.id)}"`, 'Remove', 'mf-danger') : ''}</td></tr>`);
        const form = !edit ? readOnlyNote('Dispatch') : `<form class="mf-form" data-mf-form="pack-add"><label>Date<input name="date" type="date" value="${t}" required class="${inp}"></label><label>Packed m² *<input name="m2" type="number" min="0" step="0.01" required class="${inp}"></label>
          <label>Pieces (pcs)<input name="packs" type="number" min="0" step="1" class="${inp}"></label><label>Note<input name="note" maxlength="300" class="${inp}"></label><div class="mf-form-go">${btn('type="submit"', 'Add output', 'mf-primary')}</div></form>`;
        b.innerHTML = stats + tbl(['Date', 'Packed m²', 'Pieces (pcs)', 'Note', 'By', ''], rows) + form;
      }

      // =====================================================================
      // Site Status
      // =====================================================================
      const SITE_STATES = ['Waiting', 'On the way', 'Delivered', 'Late'];
      function renderSite() {
        const b = body('mf-site-status');
        if (!b) return;
        const edit = may('SITE', 'DISPATCH');
        const t = today();
        const projects = allMr11Rows();
        const list = [...appState.siteItems].sort((a, b) => String(a.needed).localeCompare(String(b.needed)));
        const rows = list.map(s => {
          const late = s.status !== 'Delivered' && s.needed < t;
          const days = typeof daysBetween === 'function' ? daysBetween(t, s.needed) : '';
          const when = s.status === 'Delivered' ? '' : late ? `<span class="mf-bad-t">${Math.abs(days)} day(s) late</span>` : days === 0 ? '<span class="mf-warn-t">Today</span>' : `<span class="mf-muted">in ${days} day(s)</span>`;
          return `<tr${late ? ' class="mf-late"' : ''}><td>${esc(s.customer || '')}</td><td><strong>${esc(s.name || '')}</strong></td><td>${esc(s.country || '')}</td><td>${esc(s.pic || '')}</td><td>${esc(s.item)}</td><td>${esc(fmtD(s.needed))}<br>${when}</td>
            <td>${edit ? `<select data-mf-site="${esc(s.id)}" class="${inp}" aria-label="Status of ${esc(s.item)}">${SITE_STATES.map(x => `<option ${x === s.status ? 'selected' : ''}>${x}</option>`).join('')}</select>` : esc(s.status)}</td><td>${esc(s.note || '')}</td>
            <td class="mf-right">${edit ? btn(`data-mf="site-del" data-id="${esc(s.id)}"`, 'Remove', 'mf-danger') : ''}</td></tr>`;
        });
        const form = !edit ? readOnlyNote('Site and Dispatch') : `<form class="mf-form" data-mf-form="site-add"><label>Project *<select name="project" required class="${inp}">${projects.map(r => `<option value="${esc(idOf(r))}">${esc(r.customerProject)}${r.shortName ? ` (${esc(r.shortName)})` : ''}</option>`).join('')}</select></label>
          <label>Item needed *<input name="what" required maxlength="200" placeholder="For example: Block A wall panels, L5" class="${inp}"></label><label>Date needed on site *<input name="needed" type="date" required value="${t}" class="${inp}"></label>
          <label>Status<select name="status" class="${inp}">${SITE_STATES.map(x => `<option>${x}</option>`).join('')}</select></label><label>Note<input name="note" maxlength="500" class="${inp}"></label><div class="mf-form-go">${btn('type="submit"', 'Add item', 'mf-primary')}</div></form>`;
        const lateN = list.filter(s => s.status !== 'Delivered' && s.needed < t).length;
        b.innerHTML = (lateN ? `<p class="mf-note mf-bad-t">${plural(lateN, 'item')} past the date needed and not delivered.</p>` : '') + tbl(['Customer &amp; project', 'Project', 'Country', 'PIC', 'Item', 'Date needed', 'Status', 'Note', ''], rows) + form;
        b._projects = projects;
      }

      // =====================================================================
      // Drawing, by page
      // =====================================================================
      const BY_TAB = {
        1: () => { renderBlocks(); renderPriceTypes(); setBody('mf-bd-breakdown', breakdownHtml()); markRequired(); },
        2: () => { renderPOs(); renderChecks(); },
        3: () => { renderDesignMaster(); renderLevels(); },
        5: () => { renderPlanProjects(); renderPlanOwn(); renderPlanPOs(); setBody('mf-plan-breakdown', breakdownHtml()); },
        7: () => { renderPack(); },
        15: () => { renderCeoMonths(); },
        8: () => { renderSite(); setBody('mf-site-breakdown', breakdownHtml()); }
      };
      function setBody(id, html) { const b = body(id); if (b) b.innerHTML = html; }
      function draw() {
        if (!appState.ready) return;
        try {
          renderViewbars();
          const f = BY_TAB[appState.activeTab];
          if (f) f();
        } catch (err) { console.error('[meeting-features]', err); }
      }
      // A form inside a card should not lose what someone is typing when another change redraws it
      const typingInside = () => { const a = document.activeElement; return a && a.closest && (a.closest('.mf-form') || (a.dataset && a.dataset.mfShort !== undefined)) && a.value; };
      window.refreshAll = (orig => function () { const out = orig.apply(this, arguments); if (!typingInside()) draw(); return out; })(window.refreshAll);
      window.switchTab = (orig => function () { const out = orig.apply(this, arguments); draw(); return out; })(window.switchTab);

      // =====================================================================
      // What the buttons and forms do
      // =====================================================================
      const change = (what, fn) => { fn(); logActivity(what); refreshAll(); };
      document.addEventListener('click', e => {
        const v = e.target.closest && e.target.closest('[data-mf-view]');
        if (v) { VIEW = v.dataset.mfView; try { localStorage.setItem('mf.view', VIEW); } catch {} refreshAll(); if (typeof renderMR11PipelineTab === 'function') renderMR11PipelineTab(); return; }
        const dm = e.target.closest && e.target.closest('[data-mf-desm]');
        if (dm) { DES_MONTHS = Number(dm.dataset.mfDesm) === 1 ? 1 : 3; try { localStorage.setItem('mf.desMonths', String(DES_MONTHS)); } catch {} renderDesignMaster(); return; }
        const el = e.target.closest && e.target.closest('[data-mf]');
        if (!el) return;
        const id = el.dataset.id, on = el.dataset.on === '1';
        switch (el.dataset.mf) {
          case 'release':
            if (!guard(['PLANNING'], 'release projects to Production')) return;
            return change(`${on ? 'Released' : 'Held back'} ${id} ${on ? 'to' : 'from'} Production`, () => { appState.planProduction = { ...appState.planProduction, [id]: { state: on ? 'released' : 'held', date: today(), by: byName() } }; });
          case 'past':
            if (!guard(['PLANNING'], 'move projects between ongoing and past')) return;
            return change(`Moved ${id} to ${on ? 'past' : 'ongoing'} projects`, () => { const next = { ...appState.planPast }; if (on) next[id] = { date: today(), by: byName() }; else delete next[id]; appState.planPast = next; });
          case 'plan-del': {
            if (!guard(['PLANNING'], 'remove Planning projects')) return;
            const p = appState.planningProjects.find(x => x.id === id);
            if (!p || !window.confirm(`Remove the Planning project ${p.name}?`)) return;
            return change(`Removed the Planning project ${p.name}`, () => { appState.planningProjects = appState.planningProjects.filter(x => x.id !== id); });
          }
          case 'po-check':
            if (!guard(['PLANNING'], 'check POs')) return;
            return change(`${on ? 'Checked' : 'Unchecked'} a PO of ${appState.projectName}`, () => { const next = { ...appState.poChecks }; if (on) next[poKey(id)] = { date: today(), by: byName() }; else delete next[poKey(id)]; appState.poChecks = next; });
          case 'po-del': {
            if (!guard(['FINANCE'], 'remove POs')) return;
            const p = appState.purchaseOrders.find(x => x.id === id);
            if (!p) return;
            const files = poFiles(id);
            if (!window.confirm(`Remove PO ${p.no}?${files.length ? ` Its ${plural(files.length, 'document')} ${files.length > 1 ? 'are' : 'is'} deleted too.` : ''}`)) return;
            files.forEach(f => fetch(`/api/files/${encodeURIComponent(f.id)}`, { method: 'DELETE', credentials: 'same-origin' }).catch(() => {}));
            return change(`Removed PO ${p.no}`, () => {
              appState.purchaseOrders = appState.purchaseOrders.filter(x => x.id !== id);
              if (files.length) appState.attachFiles = appState.attachFiles.filter(f => !files.includes(f));
            });
          }
          case 'po-ship': {
            if (!guard(['FINANCE'], 'link POs to shipments')) return;
            const p = appState.purchaseOrders.find(x => x.id === id);
            if (!p) return;
            const known = knownShipments().map(k => k.ref);
            return askModal({
              title: `Shipments for PO ${p.no}`,
              desc: `The shipments this PO goes in, comma separated. A PO can be split over several shipments, and one shipment can carry several POs.${known.length ? ` Known for this project: ${known.join(', ')}.` : ''} Type - to unlink them all.`,
              label: 'Shipment references', confirm: 'Save shipments', min: 0, value: shipsOf(p).join(', '),
              onOk: text => {
                const ships = cleanShips(text);
                change(`PO ${p.no}: ${ships.length ? `linked to ${ships.join(', ')}` : 'no shipments linked'}`, () => { appState.purchaseOrders = appState.purchaseOrders.map(x => (x.id === id ? { ...x, shipments: ships } : x)); });
              }
            });
          }
          case 'chk-del':
            if (!guard(['FINANCE'], 'remove cross-checks')) return;
            return change('Removed a cross-check', () => { appState.crossChecks = appState.crossChecks.filter(x => x.id !== id); });
          case 'blk-del': {
            if (!guard(['BD'], 'change blocks')) return;
            const x = appState.blockNca.find(y => y.id === id);
            return change(`Removed block ${x ? x.block : ''}`, () => { appState.blockNca = appState.blockNca.filter(y => y.id !== id); });
          }
          case 'lvl-del':
            if (!guard(['SHELLPLAN', 'DESIGN'], 'change building levels')) return;
            return change('Removed a building level', () => { appState.levels = appState.levels.filter(y => y.id !== id); });
          case 'pack-del':
            if (!guard(['DISPATCH'], 'change packaging output')) return;
            return change('Removed a packaging entry', () => { appState.packLog = appState.packLog.filter(y => y.id !== id); });
          case 'site-del':
            if (!guard(['SITE', 'DISPATCH'], 'change Site Status')) return;
            return change('Removed a Site Status item', () => { appState.siteItems = appState.siteItems.filter(y => y.id !== id); });
          case 'file-del': return removeFile(id);
          case 'des-open-live': { const w = $m('design-workspace-content'); if (w) { w.scrollIntoView({ behavior: 'smooth', block: 'start' }); } return; }
          case 'des-open': if (typeof window.mr11SwitchProject === 'function') window.mr11SwitchProject(id, { page: 3 }); return;
        }
      });
      document.addEventListener('change', e => {
        const el = e.target;
        if (el.dataset && el.dataset.mfBlk) {
          if (!guard(['BD'], 'change blocks')) { refreshAll(); return; }
          const f = el.dataset.f === 'actual' ? 'actual' : 'est';
          const v = el.value === '' ? null : Math.max(0, Math.round((parseFloat(el.value) || 0) * 100) / 100);
          const x = appState.blockNca.find(y => y.id === el.dataset.mfBlk);
          if (!x) return;
          return change(`Block ${x.block}: ${f === 'est' ? 'estimated' : 'actual'} NCA ${v === null ? 'cleared' : `set to ${fmtNum(v)} m²`}`, () => { appState.blockNca = appState.blockNca.map(y => (y.id === x.id ? { ...y, [f]: v } : y)); });
        }
        if (el.dataset && el.dataset.mfSite) {
          if (!guard(['SITE', 'DISPATCH'], 'change Site Status')) { refreshAll(); return; }
          const s = appState.siteItems.find(y => y.id === el.dataset.mfSite);
          if (!s || !SITE_STATES.includes(el.value)) return;
          return change(`Site Status: ${s.item} is now ${el.value}`, () => { appState.siteItems = appState.siteItems.map(y => (y.id === s.id ? { ...y, status: el.value } : y)); });
        }
        if (el.id === 'bd-country-name' || el.id === 'bd-pic-name') markRequired();
      });
      document.addEventListener('input', e => { if (e.target.id === 'bd-country-name' || e.target.id === 'bd-pic-name') markRequired(); });
      const num = v => (v === '' || v === undefined || v === null ? null : Math.max(0, Math.round((parseFloat(v) || 0) * 100) / 100));
      document.addEventListener('submit', e => {
        const form = e.target.closest && e.target.closest('[data-mf-form]');
        if (!form) return;
        e.preventDefault();
        const f = form.elements;
        const val = k => (f[k] ? String(f[k].value || '').trim() : '');
        switch (form.dataset.mfForm) {
          case 'file-add': return uploadFile(form);
          case 'blk-add':
            if (!guard(['BD'], 'change blocks')) return;
            if (appState.blockNca.some(x => x.block.toLowerCase() === val('block').toLowerCase())) return notify('That block is already listed.', 'error');
            return change(`Added block ${val('block')}`, () => { appState.blockNca = [...appState.blockNca, { id: uid('b'), block: val('block').slice(0, 80), est: num(val('est')), actual: null }]; });
          case 'po-add':
            if (!guard(['FINANCE'], 'add POs')) return;
            if (appState.purchaseOrders.some(p => p.no.toLowerCase() === val('no').toLowerCase())) return notify('That PO is already listed.', 'error');
            return change(`Added PO ${val('no')}`, () => { appState.purchaseOrders = [...appState.purchaseOrders, { id: uid('po'), no: val('no').slice(0, 60), date: val('date'), amount: num(val('amount')), note: val('note').slice(0, 300), shipments: cleanShips(val('ships')) }]; });
          case 'chk-add':
            if (!guard(['FINANCE'], 'record cross-checks')) return;
            return change(`Cross-check with ${CHECK_DEPTS[val('dept')]}: ${val('result') === 'MATCH' ? 'figures match' : 'figures do not match'}`, () => {
              appState.crossChecks = [...appState.crossChecks, { id: uid('cc'), payment: val('payment').slice(0, 120), dept: val('dept'), result: val('result') === 'MISMATCH' ? 'MISMATCH' : 'MATCH', date: val('date') || today(), note: val('note').slice(0, 500), by: byName() }];
            });
          case 'lvl-add': {
            if (!guard(['SHELLPLAN', 'DESIGN'], 'change building levels')) return;
            const block = val('block').slice(0, 80);
            const raw = val('level');
            // "L1-L12" adds twelve levels; anything else is one level, or a comma list
            const range = /^([A-Za-z]*)(\d+)\s*(?:-|to)\s*\1?(\d+)$/i.exec(raw);
            let names = range ? Array.from({ length: Math.min(200, Math.abs(Number(range[3]) - Number(range[2])) + 1) }, (_, k) => `${range[1]}${Math.min(Number(range[2]), Number(range[3])) + k}`) : raw.split(',').map(s => s.trim()).filter(Boolean);
            names = names.map(n => n.slice(0, 40)).filter(n => !appState.levels.some(l => l.block === block && l.level === n));
            if (!names.length) return notify('Those levels are already listed for that block.', 'error');
            const m2 = num(val('m2'));
            return change(`Added ${plural(names.length, 'level')} to ${block}`, () => { appState.levels = [...appState.levels, ...names.map(n => ({ id: uid('lv'), block, level: n, m2 }))]; });
          }
          case 'pack-add':
            if (!guard(['DISPATCH'], 'add packaging output')) return;
            return change(`Packaging output ${val('date')}: ${fmtNum(num(val('m2')))} m²`, () => {
              const packs = val('packs') === '' ? null : Math.max(0, Math.round(Number(val('packs')) || 0));
              appState.packLog = [...appState.packLog, { id: uid('pk'), date: val('date') || today(), m2: num(val('m2')) || 0, packs, note: val('note').slice(0, 300), by: byName() }];
            });
          case 'site-add': {
            if (!guard(['SITE', 'DISPATCH'], 'change Site Status')) return;
            const box = body('mf-site-status');
            const r = ((box && box._projects) || allMr11Rows()).find(x => idOf(x) === val('project'));
            if (!r) return notify('Choose a project.', 'error');
            return change(`Site Status: added ${val('what')} for ${r.customerProject}`, () => {
              appState.siteItems = [...appState.siteItems, { id: uid('si'), project: idOf(r).slice(0, 90), customer: String(r.customerProject || '').slice(0, 160), name: String(r.shortName || r.projectNo || '').slice(0, 160), country: String(r.country || '').slice(0, 60), pic: String(r.pic || '').slice(0, 120), item: val('what').slice(0, 200), needed: val('needed'), status: SITE_STATES.includes(val('status')) ? val('status') : 'Waiting', note: val('note').slice(0, 500) }];
            });
          }
          case 'plan-add': {
            if (!guard(['PLANNING'], 'create Planning projects')) return;
            const next = appState.planningProjects.reduce((a, p) => Math.max(a, Number(String(p.id).replace('PL-', '')) || 0), 0) + 1;
            const months = MONTH_KEYS.filter(k => f[`m_${k}`]).map(k => ({ month: k, m2: num(f[`m_${k}`].value) || 0 })).filter(m => m.m2 > 0);
            const short = val('shortName').toUpperCase();
            if (!/^[A-Z0-9]{0,5}$/.test(short)) { notify('A short name is up to 5 letters or numbers.', 'error'); return; }
            const usedBy = window.sfShortNameTaken ? sfShortNameTaken(short, null) : null;
            if (usedBy) { notify(`Short name ${short} is already used by ${usedBy}.`, 'error'); return; }
            return change(`Planning created the project ${val('name')}`, () => {
              appState.planningProjects = [...appState.planningProjects, { id: `PL-${next}`, name: val('name').slice(0, 160), customer: val('customer').slice(0, 160), shortName: short, country: val('country').slice(0, 60), pic: val('pic').slice(0, 120), formwork: val('formwork').slice(0, 80), product: val('product').slice(0, 80), m2: num(val('m2')) || 0, months, remarks: '' }];
            });
          }
        }
      });

      mount();
    })();
