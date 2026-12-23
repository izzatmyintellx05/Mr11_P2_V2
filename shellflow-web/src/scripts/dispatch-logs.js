    // =========================================================================
    // Containers, on the Dispatch page under the sheet (23 Dec 2026; it had a page of its own before, opened
    // from a Containers button: that page was deleted). Kept by Dispatch. Each container belongs to one MR11 line
    // and moves the stock (dispatch-stock.js):
    //   Left the warehouse (a date): its m² is dispatched on that day in the line's Dispatch sheet.
    //   Overseas: it goes by sea. Freight booking, vessel, POD, ETD; sailed (ATD): its m² sails on that day.
    //   Local: it never boards a ship; it goes by road on a haulier's prime mover to the site. Delivery order
    //     (DO) no., haulier, prime mover no., delivery site; delivered to site (a date). Nothing sails.
    // Overseas goods always go by container, so the Overseas sheet's day columns come only from here. For local
    // projects a container is one way of sending goods: its m² is added to what is typed for lorries and the rest.
    // The card follows the page's Local / Overseas / All switch, which this file puts in the Ongoing / Past / All
    // bar (dept-tables.js draws it). Containers are saved in the "containers" section (hosted.js SECTION_KEYS).
    // Containers added before 23 Dec have no line or dates and move nothing.
    // =========================================================================
    (function () {
      const $d = id => document.getElementById(id);
      const byName = () => (appState.me && appState.me.name) || ROLES[appState.role] || '';
      const uid = p => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const myRoles = () => (Array.isArray(appState.roles) && appState.roles.length ? appState.roles : [appState.role]);
      const may = (...roles) => myRoles().includes('ADMIN') || roles.some(r => myRoles().includes(r));
      const n0 = v => Number(v) || 0;
      const fmtD = v => (typeof fmtDate === 'function' ? fmtDate(v) : v);
      const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
      const SIZES = ['20ft', '40ft'];
      if (!Array.isArray(appState.containers)) appState.containers = [];

      const S = () => window.sfStock;
      const mode = () => (window.sfDeptTables && window.sfDeptTables.view.mode) || 'Local';
      const lineName = l => [l._line.stream, l._line.blocks, l._line.formwork].filter(Boolean).join(' · ');
      // The lines a container can go on: the projects with their own record, in the page's Local / Overseas view
      const lines = () => (S() ? S().allLines().filter(l => l._line && (mode() === 'All' || S().modeOf(l) === mode())) : []);
      const lineOf = c => (S() && c.line ? S().allLines().find(l => S().projIdOf(l) === c.project && S().lineIdOf(l) === c.line) : null);
      // Containers from before 23 Dec carry no mode: they were all overseas
      const overseas = c => c.mode !== 'Local';
      const modeOfC = c => (overseas(c) ? 'Overseas' : 'Local');
      // Where a container is. Overseas: in the warehouse, at the port, sailed. Local: in the warehouse, on the way, delivered
      const statusOf = c => (!c.line ? 'No line' : !c.sent ? 'In warehouse' : overseas(c) ? (c.atd ? 'Sailed' : 'At port') : (c.delivered ? 'Delivered' : 'On the way'));
      const PILL = { 'In warehouse': 'ct-wh', 'At port': 'ct-port', 'On the way': 'ct-port', Sailed: 'ct-sail', Delivered: 'ct-sail', 'No line': 'ct-none' };

      // What a container adds to its line's Dispatch sheet: { d20261204: m², s20261210: m² }
      function postsOf(c) {
        const out = {};
        if (!c || !c.line || !(n0(c.m2) > 0)) return out;
        if (isDate(c.sent)) out[`d${c.sent.replace(/-/g, '')}`] = n0(c.m2);
        if (overseas(c) && isDate(c.sent) && isDate(c.atd)) out[`s${c.atd.replace(/-/g, '')}`] = n0(c.m2);
        return out;
      }
      // A container changed from before to after (either may be null): move the difference on the sheet
      async function repost(before, after) {
        const a = postsOf(before), b = postsOf(after);
        const jobs = [];
        if (before && after && after.line !== before.line) {
          // Moved to another line: its m² comes off the old one and goes on the new one
          Object.entries(a).forEach(([f, v]) => jobs.push([before, f, -v]));
          Object.entries(b).forEach(([f, v]) => jobs.push([after, f, v]));
        } else {
          const c = before || after;
          [...new Set([...Object.keys(a), ...Object.keys(b)])].forEach(f => { const d = (b[f] || 0) - (a[f] || 0); if (d) jobs.push([c, f, d]); });
        }
        for (const [c, f, d] of jobs) {
          const l = lineOf(c);
          if (!l) { notify(`${c.name}'s line was not found, so the Dispatch sheet was not changed.`, 'error'); continue; }
          // One at a time, so each adds to the figure the last one left
          await S().post(l, f, d);
        }
      }

      const btn = (attrs, text, kind = '') => `<button ${/\btype=/.test(attrs) ? '' : 'type="button" '}${attrs} class="mf-btn ${kind}">${text}</button>`;
      const stat = (l, v, s = '') => `<div class="mf-stat"><span>${l}</span><strong>${v}</strong>${s ? `<em>${s}</em>` : ''}</div>`;
      const muted = t => (t ? `<div class="mf-muted">${t}</div>` : '');

      // ---- The Local / Overseas / All switch, beside Ongoing / Past / All (meeting-features.js draws that bar) ----
      function placeModeBar() {
        const bar = document.querySelector('#step-panel-7 [data-mf-viewbar]');
        if (!bar || !window.sfDeptTables || !window.sfDeptTables.modeBar) return;
        const html = window.sfDeptTables.modeBar();
        const had = bar.querySelector('[data-dt-modebar]');
        if (had) had.outerHTML = html; else bar.insertAdjacentHTML('beforeend', html);
      }

      function mount() {
        const sheet = $d('lt-lineDispatch');
        if (!sheet || $d('dl-containers')) return;
        const box = document.createElement('div');
        box.id = 'dl-containers';
        box.className = 'bg-white rounded-xl border border-slate-200 shadow-xs p-6 space-y-3';
        sheet.after(box);
      }

      function render() {
        const box = $d('dl-containers');
        if (!box) return;
        const m = mode(), all = m === 'All';
        const edit = may('DISPATCH');
        const list = appState.containers.filter(c => all || modeOfC(c) === m)
          .sort((a, b) => String(b.sent || '9').localeCompare(String(a.sent || '9')) || String(a.booking).localeCompare(String(b.booking)) || String(a.container || '').localeCompare(String(b.container || '')));
        const m2Where = (...st) => list.filter(c => st.includes(statusOf(c))).reduce((a, c) => a + n0(c.m2), 0);
        const dateIn = (c, f, label, off) => (edit && !off ? `<input type="date" class="mf-in ct-date" value="${esc(c[f] || '')}" min="${f === 'sent' ? '' : esc(c.sent || '')}" data-ct-f="${f}" data-id="${esc(c.id)}" aria-label="${label}, ${esc(c.container || c.size)}">` : (c[f] ? esc(fmtD(c[f])) : '—'));
        // One set of columns for both kinds; each row fills them its own way (sea or road)
        const H = {
          ref: m === 'Overseas' ? 'Freight booking' : m === 'Local' ? 'DO no.' : 'Booking / DO no.',
          by: m === 'Overseas' ? 'Vessel · ETD' : m === 'Local' ? 'Haulier · prime mover' : 'Vessel / haulier',
          to: m === 'Overseas' ? 'POD' : m === 'Local' ? 'Delivery site' : 'POD / site',
          end: m === 'Overseas' ? 'Sailed (ATD)' : m === 'Local' ? 'Delivered to site' : 'Sailed / delivered'
        };
        const rows = list.map(c => {
          const st = statusOf(c), sea = overseas(c);
          const by = sea ? `${esc(c.vessel || '—')}${muted(c.etd ? `ETD ${esc(fmtD(c.etd))}` : '')}` : `${esc(c.haulier || '—')}${muted(c.truck ? `<span class="mf-mono">${esc(c.truck)}</span>` : '')}`;
          const end = sea ? dateIn(c, 'atd', 'Sailed (ATD)', !c.line || !c.sent) : dateIn(c, 'delivered', 'Delivered to site', !c.line || !c.sent);
          return `<tr><td><strong>${esc(c.name || c.project)}</strong>${muted(esc(c.lineName || ''))}${all ? muted(sea ? 'Overseas' : 'Local') : ''}</td>
            <td class="mf-mono">${esc(c.container || '—')}</td><td>${esc(c.size)}</td><td class="mf-num">${c.m2 === null || c.m2 === undefined ? '—' : fmtNum(c.m2)}</td>
            <td class="mf-mono">${esc(c.booking || '—')}</td><td>${by}</td><td>${esc((sea ? c.pod : c.dest) || '—')}</td>
            <td>${dateIn(c, 'sent', 'Left the warehouse', !c.line)}</td><td>${end}</td>
            <td><span class="ct-pill ${PILL[st]}">${st}</span></td><td>${esc(c.note || '')}</td><td>${esc(c.by || '')}</td>
            <td class="mf-right">${edit ? btn(`data-dl="ct-del" data-id="${esc(c.id)}"`, 'Remove', 'mf-danger') : ''}</td></tr>`;
        });
        const heads = ['Project · line', 'Container no.', 'Size', 'm²', H.ref, H.by, H.to, 'Left the warehouse', H.end, 'Where', 'Note', 'By', ''];
        const table = `<div class="overflow-x-auto"><table class="mf-table ct-table"><thead><tr>${heads.map(h => `<th class="${h === 'm²' ? 'mf-num' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${heads.length}" class="mf-empty">No ${all ? '' : `${m.toLowerCase()} `}container yet.</td></tr>`}</tbody></table></div>`;

        // The form: lines grouped by project; the fields follow the picked line's kind (sea or road)
        const byProject = new Map();
        lines().forEach(l => { const k = S().projIdOf(l); if (!byProject.has(k)) byProject.set(k, { name: String(l.customerProject || '').trim(), live: !!l.isLive, lines: [] }); byProject.get(k).lines.push(l); });
        const opts = [...byProject.entries()].map(([k, p]) => `<optgroup label="${esc(p.name)}${p.live ? ' (open)' : ''}">${p.lines.map(l => `<option value="${esc(k)}|${esc(S().lineIdOf(l))}" data-mode="${S().modeOf(l)}" data-site="${esc(p.name)}">${esc(p.name)} · ${esc(lineName(l))}${all ? ` (${S().modeOf(l)})` : ''}</option>`).join('')}</optgroup>`).join('');
        const known = [...new Set(appState.containers.filter(c => overseas(c)).map(c => c.booking).filter(Boolean))];
        const sea = (html) => `<span data-ct-only="Overseas">${html}</span>`;
        const road = (html) => `<span data-ct-only="Local">${html}</span>`;
        const form = !edit ? '<p class="mf-note">Read only: Dispatch keeps the containers.</p>'
          : !byProject.size ? `<p class="mf-note">No ${all ? '' : `${m.toLowerCase()} `}project line to put a container on yet.</p>`
          : `<form class="mf-form" data-dl-form="ct-add">
          <label>Project · line *<select name="line" required class="mf-in" data-ct-line>${opts}</select></label>
          <label>Container no.<input name="container" maxlength="40" class="mf-in mf-mono"></label>
          <label>Size *<select name="size" required class="mf-in">${SIZES.map(s => `<option${s === '40ft' ? ' selected' : ''}>${s}</option>`).join('')}</select></label>
          <label>m² *<input name="m2" type="number" min="0.01" step="0.01" required class="mf-in"></label>
          ${sea(`<label>Freight booking ref *<input name="booking" maxlength="80" list="ct-bookings" class="mf-in mf-mono"></label>
          <label>Feeder / mother vessel<input name="vessel" maxlength="120" class="mf-in"></label>
          <label>POD<input name="pod" maxlength="120" class="mf-in"></label>
          <label>ETD<input name="etd" type="date" class="mf-in"></label>`)}
          ${road(`<label>DO no.<input name="do" maxlength="80" class="mf-in mf-mono"></label>
          <label>Haulier<input name="haulier" maxlength="120" class="mf-in"></label>
          <label>Prime mover no.<input name="truck" maxlength="40" class="mf-in mf-mono"></label>
          <label>Delivery site<input name="dest" maxlength="160" class="mf-in"></label>`)}
          <label>Left the warehouse<input name="sent" type="date" class="mf-in"></label>
          ${sea('<label>Sailed (ATD)<input name="atd" type="date" class="mf-in"></label>')}
          ${road('<label>Delivered to site<input name="delivered" type="date" class="mf-in"></label>')}
          <label>Note<input name="note" maxlength="300" class="mf-in"></label>
          <div class="mf-form-go">${btn('type="submit"', 'Add container', 'mf-primary')}</div>
          <datalist id="ct-bookings">${known.map(b => `<option value="${esc(b)}"></option>`).join('')}</datalist></form>`;
        const how = m === 'Overseas'
          ? "Overseas goods always go by container, by sea. The Overseas sheet's dispatched and sailed days come from here: a container's m² is dispatched on the day it left the warehouse and sails on its ATD."
          : m === 'Local'
            ? "For local projects a container is one way of sending goods: by road on a haulier's prime mover, straight to site, never on a ship. Its m² is added to the Local sheet on the day it left the warehouse; type lorries and other transport straight into the sheet."
            : "Every container. Overseas ones go by sea (booking, vessel, POD, ATD) and fill the Overseas sheet's days; local ones go by road to site (DO, haulier, prime mover, delivered date) and add to the Local sheet's days.";
        const tiles = [stat('Containers', fmtNum(list.length, 0), `${list.filter(c => c.size === '40ft').length} × 40ft · ${list.filter(c => c.size === '20ft').length} × 20ft`), stat('Loading, in warehouse', `${fmtNum(m2Where('In warehouse'), 0)} m²`)];
        if (m !== 'Local') tiles.push(stat('At port', `${fmtNum(m2Where('At port'), 0)} m²`), stat('Sailed', `${fmtNum(m2Where('Sailed'), 0)} m²`));
        if (m !== 'Overseas') tiles.push(stat('On the way to site', `${fmtNum(m2Where('On the way'), 0)} m²`), stat('Delivered to site', `${fmtNum(m2Where('Delivered'), 0)} m²`));
        box.innerHTML = `<div class="flex flex-wrap items-start justify-between gap-2"><div><h3 class="text-sm font-bold text-slate-900">${all ? 'Containers' : `${m} containers`}${window.tip ? tip('Each container is on one MR11 line. Leave "Left the warehouse" blank while it is still being loaded: it counts as stock in the warehouse until then.') : ''}</h3>
            <p class="text-xs text-slate-500">${how}</p></div></div>
          <div class="mf-stats">${tiles.join('')}</div>
          ${table}
          ${list.some(c => !c.line) ? '<p class="mf-note ds-warn" data-keep-text>A container marked "No line" was added before containers were linked to lines. It moves nothing on the sheet: remove it and add it again on its line.</p>' : ''}
          ${form}`;
        syncForm(box.querySelector('[data-dl-form="ct-add"]'));
      }
      // Show the sea or the road fields for the picked line; a freight booking is needed only at sea
      function syncForm(form) {
        if (!form) return;
        const opt = form.elements.line && form.elements.line.selectedOptions[0];
        const m = (opt && opt.dataset.mode) || 'Local';
        form.querySelectorAll('[data-ct-only]').forEach(s => {
          const on = s.dataset.ctOnly === m;
          s.hidden = !on;
          s.querySelectorAll('input').forEach(i => { i.disabled = !on; });
        });
        if (form.elements.booking) form.elements.booking.required = m === 'Overseas';
        if (form.elements.dest && opt) form.elements.dest.placeholder = opt.dataset.site || '';
      }

      // ---- Drawing ----
      function draw() {
        if (!appState.ready || appState.activeTab !== 7) return;
        try { placeModeBar(); mount(); render(); } catch (err) { console.error('[dispatch-logs]', err); }
      }
      const typingInside = () => { const a = document.activeElement; return a && a.closest && a.closest('[data-dl-form]') && a.value; };
      window.refreshAll = (orig => function () { const out = orig.apply(this, arguments); if (!typingInside()) draw(); else placeModeBar(); return out; })(window.refreshAll);
      window.switchTab = (orig => function () { const out = orig.apply(this, arguments); draw(); return out; })(window.switchTab);

      // ---- What the buttons and forms do ----
      let busy = false;
      async function change(what, before, after, apply) {
        if (busy) { notify('Saving the last change. Try again in a moment.', 'error'); return; }
        busy = true;
        try {
          apply();
          logActivity(what);
          refreshAll();
          await repost(before, after);
        } finally { busy = false; refreshAll(); }
      }
      document.addEventListener('click', e => {
        // The Local / Overseas / All switch (dept-tables.js redraws the sheet first)
        if (e.target.closest && e.target.closest('[data-dt-mode]')) { draw(); return; }
        const el = e.target.closest && e.target.closest('[data-dl]');
        if (!el || el.dataset.dl !== 'ct-del') return;
        if (!guard(['DISPATCH'], 'remove containers')) return;
        const c = appState.containers.find(x => x.id === el.dataset.id);
        if (!c || !window.confirm(`Remove container ${c.container || c.size}${c.booking ? ` (${c.booking})` : ''}?${c.sent ? ' Its m² comes off the Dispatch sheet.' : ''}`)) return;
        change(`Containers: removed ${c.container || c.size} (${c.name})`, c, null, () => { appState.containers = appState.containers.filter(x => x.id !== c.id); });
      });
      document.addEventListener('change', e => {
        const pick = e.target.closest && e.target.closest('[data-ct-line]');
        if (pick) { syncForm(pick.form); return; }
        // A date typed in the list: left the warehouse, sailed (overseas) or delivered to site (local)
        const el = e.target.closest && e.target.closest('[data-ct-f]');
        if (!el) return;
        if (!guard(['DISPATCH'], 'change containers')) { refreshAll(); return; }
        const c = appState.containers.find(x => x.id === el.dataset.id);
        const f = el.dataset.ctF;
        if (!c || !['sent', 'atd', 'delivered'].includes(f)) return;
        const v = isDate(el.value) ? el.value : '';
        const next = { ...c, [f]: v };
        // A container sails or reaches site after it leaves the warehouse; clearing "left" clears the rest
        if (f === 'sent' && !v) { next.atd = ''; next.delivered = ''; }
        const end = next.atd || next.delivered;
        if (end && next.sent && end < next.sent) { notify(`A container ${overseas(c) ? 'sails' : 'reaches site'} after it leaves the warehouse: check the dates.`, 'error'); refreshAll(); return; }
        const what = { sent: 'left the warehouse', atd: 'sailed', delivered: 'delivered to site' }[f];
        change(`Containers: ${c.container || c.size} (${c.name}) ${what} ${v || 'cleared'}`, c, next, () => { appState.containers = appState.containers.map(x => (x.id === c.id ? next : x)); });
      });
      document.addEventListener('submit', e => {
        const form = e.target.closest && e.target.closest('[data-dl-form]');
        if (!form || form.dataset.dlForm !== 'ct-add') return;
        e.preventDefault();
        if (!guard(['DISPATCH'], 'add containers')) return;
        const f = form.elements;
        const val = k => (f[k] && !f[k].disabled ? String(f[k].value || '').trim() : '');
        const [proj, lineId] = val('line').split('|');
        const l = lines().find(x => S().projIdOf(x) === proj && S().lineIdOf(x) === lineId);
        if (!l) { notify('Pick the project and line.', 'error'); return; }
        const m = S().modeOf(l), sea = m === 'Overseas';
        const m2 = Math.round((parseFloat(val('m2')) || 0) * 100) / 100;
        if (!(m2 > 0)) { notify("Enter the container's m².", 'error'); return; }
        if (sea && !val('booking')) { notify('Enter the freight booking reference.', 'error'); return; }
        const sent = isDate(val('sent')) ? val('sent') : '';
        const atd = sea && sent && isDate(val('atd')) ? val('atd') : '';
        const delivered = !sea && sent && isDate(val('delivered')) ? val('delivered') : '';
        if ((atd || delivered) && (atd || delivered) < sent) { notify(`A container ${sea ? 'sails' : 'reaches site'} after it leaves the warehouse: check the dates.`, 'error'); return; }
        const name = String(l.customerProject || '').trim();
        const c = { id: uid('ct'), project: proj.slice(0, 90), name: name.slice(0, 160), line: lineId.slice(0, 60), lineName: lineName(l).slice(0, 160), mode: m,
          booking: (sea ? val('booking') : val('do')).slice(0, 80), container: val('container').slice(0, 40), size: SIZES.includes(val('size')) ? val('size') : '40ft', m2,
          vessel: val('vessel').slice(0, 120), pod: val('pod').slice(0, 120), etd: isDate(val('etd')) ? val('etd') : '',
          haulier: val('haulier').slice(0, 120), truck: val('truck').slice(0, 40), dest: (val('dest') || (sea ? '' : name)).slice(0, 160),
          sent, atd, delivered, note: val('note').slice(0, 300), by: byName().slice(0, 120) };
        form.reset();
        change(`Containers: added ${c.container || c.size} to ${c.name}, ${c.lineName}`, null, c, () => { appState.containers = [...appState.containers, c]; });
      });

      draw();
    })();
