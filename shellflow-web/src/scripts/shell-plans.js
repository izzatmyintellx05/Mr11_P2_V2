    // =========================================================================
    // SHELL PLANS: each stream and building type has its own shell plan and is approved on its own
    // (Saif, 16 Dec 2026)
    //   - Revisions are letters: A, B, C ... Approving a letter freezes it for good; the server refuses
    //     any later change to it. A customer change after that starts the next letter
    //   - "To Be Approved" carries the date the approval is expected
    //   - The project's Shell Plan status and approved date follow these plans once there is one
    // appState.shellPlans: [{ id, stream ('' = all streams), type, revs: [{ rev, status, date, remarks, by }] }]
    //   date is the approved date once approved, the expected approval date before that
    // =========================================================================
    (function () {
      const OPEN_STATUS = ['Pending Consultant Drawings', 'Submitted', 'To Be Approved'];
      const plans = () => (Array.isArray(appState.shellPlans) ? appState.shellPlans : (appState.shellPlans = []));
      const uid = () => `sp-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
      const me = () => ((appState.me && appState.me.name) || ROLES[appState.role] || '').slice(0, 120);
      // 0 is A, 25 is Z, 26 is AA
      const letter = n => (n < 26 ? String.fromCharCode(65 + n) : letter(Math.floor(n / 26) - 1) + letter(n % 26));
      window.revLetter = n => (Number.isInteger(n) && n >= 0 ? letter(n) : String(n ?? ''));
      const last = p => p.revs[p.revs.length - 1];
      const nameOf = p => [p.stream || 'All streams', p.type].filter(Boolean).join(' · ');
      const numOf = s => parseFloat(String(s || '').replace(/[^0-9.]/g, '')) || 0;
      const sorted = () => [...plans()].sort((a, b) => numOf(a.stream) - numOf(b.stream) || String(a.stream).localeCompare(String(b.stream)) || String(a.type).localeCompare(String(b.type)));
      function streamNames() {
        const named = ((appState.streamPlan || {}).names) || [];
        const used = window.livePieceLines ? livePieceLines().map(l => l.stream) : [];
        return [...new Set([...named, ...used, ...plans().map(p => p.stream)].map(s => String(s || '').trim()).filter(Boolean))].sort((a, b) => numOf(a) - numOf(b) || a.localeCompare(b));
      }

      // What the plans say about the whole project
      function overall() {
        const list = plans();
        if (!list.length) return null;
        const now = list.map(p => last(p).status);
        const approved = now.filter(s => s === 'Approved').length;
        const status = approved === list.length ? 'Approved' : approved || list.some(p => p.revs.some(r => r.status === 'Approved')) ? 'Partly Approved'
          : now.includes('To Be Approved') ? 'To Be Approved' : now.includes('Submitted') ? 'Submitted' : 'Pending Consultant Drawings';
        const each = list.map(p => p.revs.filter(r => r.status === 'Approved').map(r => r.date).sort().pop() || '');
        const due = list.map(last).filter(r => r.status === 'To Be Approved' && r.date).map(r => r.date).sort().pop() || '';
        return { status, approvedOn: each.every(Boolean) ? each.sort().pop() : '', due };
      }
      // The project's own fields (master table, MR11, the dispatch checks) follow the plans
      function follow() {
        const o = overall();
        const set = (id, v) => { const el = $(id); if (el && el.value !== v) el.value = v; };
        set('sp-plan-count', plans().length ? String(plans().length) : '');
        if (!o) return;
        set('sp-rev-select', o.status); set('sp-act-date', o.approvedOn); set('sp-due-date', o.due);
      }
      // What a stream's shell plans say: for Site, Planning, Production and Dispatch
      window.shellPlansFor = stream => {
        const own = sorted().filter(p => p.stream === String(stream || '').trim());
        return own.length ? own : sorted().filter(p => !p.stream);
      };
      window.mr11Lines = (orig => function () {
        return orig.apply(this, arguments).map(r => {
          if (!r || !r.isLive || !r._line) return r;
          // A line Shell Plan broke down is one building type
          if (r._line.buildingType) return { ...r, _bType: r._line.buildingType };
          const types = [...new Set(window.shellPlansFor(r._line.stream).map(p => p.type).filter(Boolean))].join(', ');
          return types ? { ...r, _bType: types } : r;
        });
      })(window.mr11Lines);

      const statusPill = s => pill(s, s === 'Approved' ? 'emerald' : s === 'To Be Approved' ? 'amber' : 'slate');
      window.shellStatusPill = statusPill;
      const draft = { stream: '', type: '' };
      window.addEventListener('mr11:project', () => Object.assign(draft, { stream: '', type: '' }));
      function render() {
        // A status picked for the whole project gives way once plans are kept per stream and building type
        const has = plans().length > 0, edit = can('SHELLPLAN', 'DESIGN');
        ['sp-rev-select', 'sp-act-date', 'sp-due-date'].forEach(id => { const el = $(id); if (el) el.disabled = !edit || has; });
        const note = $('sp-follow-note');
        if (note) note.hidden = !has;
        const box = $('sp-plans');
        if (!box || (box.contains(document.activeElement) && document.activeElement.matches('input, select'))) return;
        const inp = 'w-full min-w-[120px] px-2 py-1.5 bg-white border border-slate-300 rounded-lg';
        const dis = edit ? '' : 'disabled';
        const rows = sorted().map(p => {
          const r = last(p), done = r.status === 'Approved';
          const history = p.revs.map(x => `<span class="block ${x === r ? 'font-bold' : 'text-slate-500'}">${esc(x.rev)}${x.status === 'Approved' ? ` <span class="font-normal text-emerald-700">approved ${esc(x.date)}, frozen</span>` : ''}</span>`).join('');
          const next = letter(p.revs.length);
          return `<tr class="align-top" data-plan="${esc(p.id)}">
            <td class="font-bold">${esc(p.stream || 'All streams')}</td><td>${esc(p.type || '—')}</td><td>${history}</td>
            <td>${done ? statusPill('Approved') : `<select data-plan-f="status" aria-label="Status of ${esc(nameOf(p))}" class="${inp} font-semibold" ${dis}>${OPEN_STATUS.map(s => `<option ${s === r.status ? 'selected' : ''}>${s}</option>`).join('')}</select>`}</td>
            <td>${done ? `<span class="font-mono">${esc(r.date)}</span>` : `<input type="date" data-plan-f="date" value="${esc(r.date || '')}" aria-label="Date of approval of ${esc(nameOf(p))}" class="${inp}" ${dis}>`}</td>
            <td>${done ? esc(r.remarks || '') : `<input type="text" maxlength="500" data-plan-f="remarks" value="${esc(r.remarks || '')}" aria-label="Remarks on ${esc(nameOf(p))}" class="${inp}" ${dis}>`}</td>
            <td class="whitespace-nowrap">${!edit ? '' : done ? `<button type="button" data-plan-act="next" class="sf-btn sf-btn-sm">Customer change: start ${next}</button>`
              : `<button type="button" data-plan-act="approve" class="sf-btn sf-btn-sm sf-primary">Approve ${esc(r.rev)}</button>${p.revs.some(x => x.status === 'Approved') ? '' : ' <button type="button" data-plan-act="remove" class="sf-link">Remove</button>'}`}</td></tr>`;
        });
        const types = [...new Set(plans().map(p => p.type).filter(Boolean))];
        box.innerHTML = `${edit ? `<form data-plan-form class="mf-form">
            <label>Stream<select data-plan-d="stream" class="mf-in"><option value="">All streams</option>${streamNames().map(s => `<option value="${esc(s)}" ${s === draft.stream ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
            <label>Building type *<input data-plan-d="type" list="sp-type-list" maxlength="80" required value="${esc(draft.type)}" placeholder="For example: Typical floor" class="mf-in"></label><datalist id="sp-type-list">${types.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
            <div class="mf-form-go"><button type="submit" class="mf-btn mf-primary">Add shell plan</button></div></form>` : ''}
          ${rows.length ? `<div class="overflow-x-auto"><table class="w-full text-xs border-collapse sf-table"><thead><tr>${['Stream', 'Building type', 'Revision', 'Status', 'Date of approval', 'Remarks', ''].map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
            : '<p class="text-xs text-slate-500">No shell plan added yet. Add one for each stream and building type to approve them separately.</p>'}`;
      }
      window.renderShellPlans = render;

      function change(p, revs, what) {
        appState.shellPlans = plans().map(x => (x.id === p.id ? { ...x, revs } : x));
        logActivity(`Shell Plan ${nameOf(p)}: ${what}`);
        done();
      }
      function done() {
        follow();
        if (document.activeElement && document.activeElement.closest && document.activeElement.closest('#sp-plans')) document.activeElement.blur();
        validateShellPlanSchedule();
      }
      const mayPlan = () => guard(['SHELLPLAN', 'DESIGN'], 'change shell plans');
      document.addEventListener('input', e => { const f = e.target.dataset && e.target.dataset.planD; if (f) draft[f] = e.target.value; });
      document.addEventListener('submit', e => {
        if (!e.target.matches || !e.target.matches('[data-plan-form]')) return;
        e.preventDefault();
        if (!mayPlan()) return;
        const type = draft.type.trim().slice(0, 80), stream = draft.stream;
        if (!type) { notify('Enter the building type.', 'error'); return; }
        if (plans().some(p => p.stream === stream && p.type.toLowerCase() === type.toLowerCase())) { notify(`${stream || 'All streams'} already has ${type}.`, 'error'); return; }
        const p = { id: uid(), stream, type, revs: [{ rev: 'A', status: 'Pending Consultant Drawings', date: '', remarks: '', by: me() }] };
        appState.shellPlans = [...plans(), p];
        logActivity(`Shell Plan ${nameOf(p)} added at revision A`);
        draft.type = '';
        done();
      });
      document.addEventListener('change', e => {
        const el = e.target;
        if (el.dataset && el.dataset.planD) { draft[el.dataset.planD] = el.value; return; }
        if (!el.dataset || !el.dataset.planF) return;
        const p = plans().find(x => x.id === el.closest('[data-plan]')?.dataset.plan);
        if (!p || !mayPlan()) { render(); return; }
        const r = last(p);
        if (r.status === 'Approved') { notify(`Revision ${r.rev} is approved and frozen.`, 'error'); refreshAll(); return; }
        const f = el.dataset.planF, v = f === 'remarks' ? el.value.trim().slice(0, 500) : el.value;
        change(p, [...p.revs.slice(0, -1), { ...r, [f]: v, by: me() }], `revision ${r.rev} ${f === 'date' ? `date of approval ${v || 'cleared'}` : f === 'status' ? `set to ${v}` : 'remarks changed'}`);
      });
      document.addEventListener('click', e => {
        const b = e.target.closest && e.target.closest('[data-plan-act]');
        if (!b || !mayPlan()) return;
        const p = plans().find(x => x.id === b.closest('[data-plan]')?.dataset.plan);
        if (!p) return;
        const r = last(p);
        if (b.dataset.planAct === 'approve') {
          if (r.date > DEMO_TODAY && !window.confirm(`The date of approval, ${r.date}, is in the future. Approve today (${DEMO_TODAY}) instead?`)) return;
          const date = isDay(r.date) && r.date <= DEMO_TODAY ? r.date : DEMO_TODAY;
          if (!window.confirm(`Approve revision ${r.rev} of ${nameOf(p)}, dated ${date}?\n\nRevision ${r.rev} is then frozen for good. A later customer change gets the next letter.`)) return;
          change(p, [...p.revs.slice(0, -1), { ...r, status: 'Approved', date, by: me() }], `revision ${r.rev} approved ${date}`);
          notify(`Revision ${r.rev} of ${nameOf(p)} is approved and frozen.`, 'success');
        } else if (b.dataset.planAct === 'next') {
          const rev = letter(p.revs.length);
          change(p, [...p.revs, { rev, status: 'Pending Consultant Drawings', date: '', remarks: 'Customer change', by: me() }], `revision ${rev} started; ${r.rev} stays as approved`);
        } else if (b.dataset.planAct === 'remove') {
          if (!window.confirm(`Remove the shell plan ${nameOf(p)}?`)) return;
          appState.shellPlans = plans().filter(x => x !== p);
          logActivity(`Shell Plan ${nameOf(p)} removed`);
          done();
        }
      });
      // ---- Site page: the same figures, read only ----
      function renderSiteShell() {
        const box = $('site-shell');
        if (!box) return;
        const m2 = {}, blocks = {};
        (window.livePieceLines ? livePieceLines() : []).forEach(l => {
          const s = String(l.stream || '').trim();
          m2[s] = (m2[s] || 0) + (Number(l.m2) || 0);
          String(l.blocks || '').split(',').map(b => b.trim()).filter(Boolean).forEach(b => (blocks[s] = blocks[s] || new Set()).add(b));
        });
        const streams = streamNames();
        const row = (stream, p, i = 0) => {
          const ok = p && [...p.revs].reverse().find(r => r.status === 'Approved'), now = p && last(p);
          return [`<strong>${esc(stream || (streams.length ? 'Not split yet' : 'All streams'))}</strong>`, esc([...(blocks[stream] || [])].join(', ')) || '—', p ? esc(p.type) : '—', ok ? `${esc(ok.rev)} <span class="text-slate-500">${esc(ok.date)}</span>` : '—',
            now ? `${statusPill(now.status)}${now !== ok ? ` <span class="text-slate-500">revision ${esc(now.rev)}${now.date ? `, ${esc(now.date)}` : ''}</span>` : ''}` : '—', i ? '' : m2[stream] > 0 ? fmtNum(m2[stream]) : '-'];
        };
        const rows = (streams.length ? [...streams, ...(m2[''] > 0 ? [''] : [])] : ['']).flatMap(s => { const own = window.shellPlansFor(s); return own.length ? own.map((p, i) => row(s, p, i)) : [row(s, null)]; });
        const ho = ($('sp-ho-date') || {}).value;
        const levels = (appState.levels || []).length;
        box.innerHTML = `<p>Project status: ${statusPill($('sp-rev-select').value)}${$('sp-act-date').value ? ` approved ${esc($('sp-act-date').value)}` : ''}${ho ? ` · model shared to head office ${esc(ho)}` : ''}${levels ? ` · ${plural(levels, 'building level')}` : ''}</p>
          <div class="overflow-x-auto">${table(['Stream', 'Tower / block', 'Building type', 'Approved revision', 'Latest status', 'm²'], rows)}</div>`;
        // The receiving form offers the streams and towers Shell Plan and BD really have
        const fill = (id, list) => { const el = $(id); if (!el || !list.length || document.activeElement === el) return; const was = el.value; el.innerHTML = list.map(v => `<option>${esc(v)}</option>`).join(''); if (list.includes(was)) el.value = was; };
        fill('site-stream-select', streams);
        fill('site-block-select', [...new Set(Object.values(blocks).flatMap(b => [...b]))]);
      }
      window.refreshAll = (orig => function () { const out = orig.apply(this, arguments); if (appState.activeTab === 3) render(); if (appState.activeTab === 8) renderSiteShell(); return out; })(window.refreshAll);
    })();
