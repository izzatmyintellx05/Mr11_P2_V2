    // =========================================================================
    // Dispatch follow-up (4 Dec 2026, from Dispatch's comments and the team):
    //   Local and outstation lorries: a log of the lorries that went out, kept on the Dispatch page
    //     under the Local projects sheet. It replaces booking lorries ahead (app.js logLorry).
    //   Containers: a page of its own, across every project, each container linked to its
    //     shipment's freight booking reference. Dispatch keeps it until MFE says which team does.
    //     It opens from the Containers button on the Dispatch page (no menu entry).
    // The fields are the ones the site already had (sizes, vessel, POD, ETD, m²) until Dispatch
    // sends its own format. Containers are saved in the "containers" section (hosted.js SECTION_KEYS).
    // =========================================================================
    (function () {
      const $d = id => document.getElementById(id);
      const activeId = () => window.MR11_ACTIVE_PROJECT || 'P1';
      const idOf = r => (!r ? '' : r.isLive ? activeId() : String(r.key || ''));
      const byName = () => (appState.me && appState.me.name) || ROLES[appState.role] || '';
      const uid = p => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const myRoles = () => (Array.isArray(appState.roles) && appState.roles.length ? appState.roles : [appState.role]);
      const may = (...roles) => myRoles().includes('ADMIN') || roles.some(r => myRoles().includes(r));
      const n0 = v => Number(v) || 0;
      const fmtD = v => (typeof fmtDate === 'function' ? fmtDate(v) : v);
      const SIZES = ['20ft', '40ft'];
      if (!Array.isArray(appState.containers)) appState.containers = [];

      const tbl = (heads, rows) => `<div class="overflow-x-auto"><table class="mf-table"><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${heads.length}" class="mf-empty">No container yet.</td></tr>`}</tbody></table></div>`;
      const btn = (attrs, text, kind = '') => `<button ${/\btype=/.test(attrs) ? '' : 'type="button" '}${attrs} class="mf-btn ${kind}">${text}</button>`;
      const tag = (text, tone) => `<span class="mf-pill mf-${tone}">${esc(text)}</span>`;
      const stat = (l, v, s = '') => `<div class="mf-stat"><span>${l}</span><strong>${v}</strong>${s ? `<em>${s}</em>` : ''}</div>`;
      const projects = () => allMr11Rows().map(r => ({ id: idOf(r), name: String(r.customerProject || '').trim(), live: !!r.isLive })).filter(p => p.id);
      const projectName = c => (projects().find(p => p.id === c.project) || {}).name || c.name || c.project;
      // The freight booking Dispatch saved for the open project (readiness check 5)
      const liveBooking = () => String(appState.freightRef || '').trim();

      // ---- Dispatch page: the lorry log under the Local sheet, a pointer to Containers under Overseas ----
      function mount() {
        const sheet = $d('lt-lineDispatch'), log = $d('lorry-log');
        if (!sheet || !log || $d('dl-lorries')) return;
        const card = document.createElement('div');
        card.id = 'dl-lorries';
        card.className = 'bg-white rounded-xl border border-slate-200 shadow-xs p-6 space-y-3';
        card.appendChild(log);
        const over = document.createElement('div');
        over.id = 'dl-overseas';
        over.className = 'bg-white rounded-xl border border-slate-200 shadow-xs p-6 space-y-3';
        sheet.after(card, over);
        const date = $d('lorry-date');
        if (date) date.value = DEMO_TODAY;
      }
      const dispatchMode = () => {
        const on = document.querySelector('#lt-lineDispatch [data-dt-mode][aria-pressed="true"]');
        if (on) return on.dataset.dtMode;
        try { return localStorage.getItem('sf.dispatchMode') === 'Overseas' ? 'Overseas' : 'Local'; } catch { return 'Local'; }
      };
      // The Containers button beside Ongoing / Past / All (meeting-features.js draws that bar first)
      function placeContainersButton() {
        const bar = document.querySelector('#step-panel-7 [data-mf-viewbar]');
        if (!bar || bar.querySelector('[data-dl-open]')) return;
        bar.insertAdjacentHTML('beforeend', '<button type="button" class="sf-btn sf-btn-sm sf-dl-open" data-dl-open><i data-lucide="container"></i><span>Containers</span></button>');
        if (typeof refreshIcons === 'function') refreshIcons();
      }
      function renderDispatch() {
        placeContainersButton();
        const card = $d('dl-lorries'), over = $d('dl-overseas');
        if (!card || !over) return;
        const overseas = dispatchMode() === 'Overseas';
        card.hidden = overseas;
        over.hidden = !overseas;
        if (!overseas) return;
        const ref = liveBooking();
        const mine = appState.containers.filter(c => c.project === activeId());
        const onRef = ref ? mine.filter(c => c.booking === ref) : [];
        over.innerHTML = `<div class="flex flex-wrap items-start justify-between gap-3">
            <div><h3 class="text-sm font-bold text-slate-900">Containers</h3>
            <p class="text-xs text-slate-500">Overseas shipments go by container. The Containers page lists every container, linked to its freight booking.</p></div>
            <button type="button" class="sf-btn sf-btn-sm" data-dl-open>Open Containers</button></div>
          <p class="text-xs text-slate-700">${esc(appState.projectName || '')}: ${plural(mine.length, 'container')}${ref ? `, ${onRef.length} on freight booking <span class="font-mono font-bold">${esc(ref)}</span>` : '. No freight booking saved yet (readiness check 5).'}</p>`;
      }

      // ---- The Containers page ----
      function renderContainers() {
        const root = $d('ct-root');
        if (!root) return;
        const edit = may('DISPATCH');
        const list = [...appState.containers].sort((a, b) => String(a.booking).localeCompare(String(b.booking)) || String(a.etd || '').localeCompare(String(b.etd || '')) || String(a.container || '').localeCompare(String(b.container || '')));
        const count = s => list.filter(c => c.size === s).length;
        const bookings = [...new Set(list.map(c => c.booking))];
        const ref = liveBooking();
        // Each booking's link to the shipment: the open project's own freight booking, or not
        const linkOf = c => {
          if (c.project !== activeId()) return '';
          if (!ref) return tag('No freight booking saved on Dispatch', 'warn');
          return c.booking === ref ? tag('Matches Dispatch', 'ok') : tag(`Dispatch has ${ref}`, 'warn');
        };
        const rows = list.map(c => `<tr><td class="mf-mono"><strong>${esc(c.booking)}</strong><br>${linkOf(c)}</td><td>${esc(projectName(c))}${c.project === activeId() ? ' <span class="mf-muted">(open)</span>' : ''}</td>
          <td class="mf-mono">${esc(c.container || '—')}</td><td>${esc(c.size)}</td><td class="mf-num">${c.m2 === null || c.m2 === undefined ? '—' : fmtNum(c.m2)}</td>
          <td>${esc(c.vessel || '')}</td><td>${esc(c.pod || '')}</td><td>${c.etd ? esc(fmtD(c.etd)) : '—'}</td><td>${esc(c.note || '')}</td><td>${esc(c.by || '')}</td>
          <td class="mf-right">${edit ? btn(`data-dl="ct-del" data-id="${esc(c.id)}"`, 'Remove', 'mf-danger') : ''}</td></tr>`);
        const ps = projects();
        const known = [...new Set([ref, ...bookings].filter(Boolean))];
        const form = !edit ? '<p class="mf-note">Read only: Dispatch keeps this.</p>' : `<form class="mf-form" data-dl-form="ct-add">
          <label>Project *<select name="project" required class="mf-in">${ps.map(p => `<option value="${esc(p.id)}" ${p.live ? 'selected' : ''}>${esc(p.name)}${p.live ? ' (open)' : ''}</option>`).join('')}</select></label>
          <label>Freight booking ref *<input name="booking" required maxlength="80" list="ct-bookings" value="${esc(ref)}" class="mf-in mf-mono"></label>
          <label>Container no.<input name="container" maxlength="40" class="mf-in mf-mono"></label>
          <label>Size *<select name="size" required class="mf-in">${SIZES.map(s => `<option>${s}</option>`).join('')}</select></label>
          <label>m²<input name="m2" type="number" min="0" step="0.01" class="mf-in"></label>
          <label>Feeder / mother vessel<input name="vessel" maxlength="120" class="mf-in"></label>
          <label>POD<input name="pod" maxlength="120" class="mf-in"></label>
          <label>ETD<input name="etd" type="date" class="mf-in"></label>
          <label>Note<input name="note" maxlength="300" class="mf-in"></label>
          <div class="mf-form-go">${btn('type="submit"', 'Add container', 'mf-primary')}</div>
          <datalist id="ct-bookings">${known.map(b => `<option value="${esc(b)}"></option>`).join('')}</datalist></form>`;
        root.innerHTML = `<div class="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-3 mf-card">
            <div class="flex flex-wrap items-start justify-between gap-2"><div><h2 class="text-sm font-bold text-slate-900">Containers</h2>
            <p class="text-[11px] text-slate-500 mt-0.5">Every container across projects, each linked to its shipment's freight booking reference. Kept by Dispatch, and opened from the Containers button on the Dispatch page.</p></div><span class="mf-new">New</span></div>
            <div class="mf-stats">${stat('Containers', fmtNum(list.length, 0))}${stat('40ft', fmtNum(count('40ft'), 0))}${stat('20ft', fmtNum(count('20ft'), 0))}${stat('Freight bookings', fmtNum(bookings.length, 0))}${stat('m² loaded', fmtNum(list.reduce((a, c) => a + n0(c.m2), 0), 0))}</div>
            ${tbl(['Freight booking', 'Project', 'Container no.', 'Size', 'm²', 'Vessel', 'POD', 'ETD', 'Note', 'By', ''], rows)}
            ${form}</div>`;
      }

      // ---- Drawing ----
      function draw() {
        if (!appState.ready) return;
        try {
          if (appState.activeTab === 7) renderDispatch();
          if (appState.activeTab === 21) renderContainers();
        } catch (err) { console.error('[dispatch-logs]', err); }
      }
      const typingInside = () => { const a = document.activeElement; return a && a.closest && a.closest('[data-dl-form]') && a.value; };
      window.refreshAll = (orig => function () { const out = orig.apply(this, arguments); if (!typingInside()) draw(); return out; })(window.refreshAll);
      window.switchTab = (orig => function () { const out = orig.apply(this, arguments); draw(); return out; })(window.switchTab);

      // ---- What the buttons and forms do ----
      const change = (what, fn) => { fn(); logActivity(what); refreshAll(); };
      document.addEventListener('click', e => {
        // The Local / Overseas switch on the Dispatch sheet (dept-tables.js redraws the sheet first)
        if (e.target.closest && e.target.closest('[data-dt-mode]')) { renderDispatch(); return; }
        if (e.target.closest && e.target.closest('[data-dl-open]')) { switchTab(21); return; }
        const el = e.target.closest && e.target.closest('[data-dl]');
        if (!el) return;
        if (el.dataset.dl === 'ct-del') {
          if (!guard(['DISPATCH'], 'remove containers')) return;
          const c = appState.containers.find(x => x.id === el.dataset.id);
          if (!c || !window.confirm(`Remove container ${c.container || c.size} on ${c.booking}?`)) return;
          change(`Containers: removed ${c.container || c.size} from ${c.booking}`, () => { appState.containers = appState.containers.filter(x => x.id !== c.id); });
        }
      });
      document.addEventListener('submit', e => {
        const form = e.target.closest && e.target.closest('[data-dl-form]');
        if (!form) return;
        e.preventDefault();
        const f = form.elements;
        const val = k => (f[k] ? String(f[k].value || '').trim() : '');
        if (form.dataset.dlForm !== 'ct-add' || !guard(['DISPATCH'], 'add containers')) return;
        const p = projects().find(x => x.id === val('project'));
        if (!p) { notify('Pick the project.', 'error'); return; }
        if (!val('booking')) { notify('Enter the freight booking reference.', 'error'); return; }
        const size = SIZES.includes(val('size')) ? val('size') : '40ft';
        const m2 = val('m2') === '' ? null : Math.max(0, Math.round((parseFloat(val('m2')) || 0) * 100) / 100);
        const etd = /^\d{4}-\d{2}-\d{2}$/.test(val('etd')) ? val('etd') : '';
        const c = { id: uid('ct'), project: p.id.slice(0, 90), name: p.name.slice(0, 160), booking: val('booking').slice(0, 80), container: val('container').slice(0, 40), size, m2,
          vessel: val('vessel').slice(0, 120), pod: val('pod').slice(0, 120), etd, note: val('note').slice(0, 300), by: byName().slice(0, 120) };
        form.reset();
        change(`Containers: added ${c.container || c.size} to ${c.booking} for ${c.name}`, () => { appState.containers = [...appState.containers, c]; });
      });

      mount();
      draw();
    })();
