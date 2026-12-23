    // =========================================================================
    // Containers, on the Dispatch page under the sheet (23 Dec 2026; it had a page of its own before, opened
    // from a Containers button: that page was deleted). Kept by Dispatch. Each container belongs to one MR11 line
    // and moves the stock (dispatch-stock.js):
    //   Left the warehouse (a date): its m² is dispatched on that day in the line's Dispatch sheet.
    //   Sailed, ATD (overseas only): its m² sails on that day.
    // Overseas goods always go by container, so the Overseas sheet's day columns come only from here. For local
    // projects a container is one way of sending goods: its m² is added to what is typed for lorries and the rest.
    // The card follows the sheet's Local / Overseas switch. Containers are saved in the "containers" section
    // (hosted.js SECTION_KEYS). Containers added before 23 Dec have no line or dates and move nothing.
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
      // The lines a container can go on: the projects with their own record, in the sheet's Local / Overseas view
      const lines = () => (S() ? S().allLines().filter(l => l._line && S().modeOf(l) === mode()) : []);
      const lineOf = c => (S() && c.line ? S().allLines().find(l => S().projIdOf(l) === c.project && S().lineIdOf(l) === c.line) : null);
      const overseas = c => c.mode === 'Overseas';
      // Where a container is: still in the warehouse, at the port, sailed (overseas) or sent to site (local)
      const statusOf = c => (!c.line ? 'No line' : !c.sent ? 'In warehouse' : !overseas(c) ? 'Dispatched' : c.atd ? 'Sailed' : 'At port');
      const PILL = { 'In warehouse': 'ct-wh', 'At port': 'ct-port', Sailed: 'ct-sail', Dispatched: 'ct-sail', 'No line': 'ct-none' };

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
        const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])];
        const jobs = [];
        if (before && before.line) fields.forEach(f => { const d = (b[f] || 0) - (a[f] || 0); if (d && (!after || after.line === before.line)) jobs.push([before, f, d]); });
        // A container moved to another line takes its m² off the old one and puts it on the new one
        if (after && before && after.line !== before.line) { jobs.length = 0; Object.entries(a).forEach(([f, v]) => jobs.push([before, f, -v])); Object.entries(b).forEach(([f, v]) => jobs.push([after, f, v])); }
        if (!before && after) Object.entries(b).forEach(([f, v]) => jobs.push([after, f, v]));
        for (const [c, f, d] of jobs) {
          const l = lineOf(c);
          if (!l) { notify(`${c.name}'s line was not found, so the Dispatch sheet was not changed.`, 'error'); continue; }
          // One at a time, so each adds to the figure the last one left
          await S().post(l, f, d);
        }
      }

      const tbl = (heads, rows, empty) => `<div class="overflow-x-auto"><table class="mf-table ct-table"><thead><tr>${heads.map(h => `<th class="${/m²$/.test(h) ? 'mf-num' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${heads.length}" class="mf-empty">${empty}</td></tr>`}</tbody></table></div>`;
      const btn = (attrs, text, kind = '') => `<button ${/\btype=/.test(attrs) ? '' : 'type="button" '}${attrs} class="mf-btn ${kind}">${text}</button>`;
      const stat = (l, v, s = '') => `<div class="mf-stat"><span>${l}</span><strong>${v}</strong>${s ? `<em>${s}</em>` : ''}</div>`;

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
        const m = mode(), over = m === 'Overseas';
        const edit = may('DISPATCH');
        const list = appState.containers.filter(c => (c.mode || 'Overseas') === m)
          .sort((a, b) => String(b.sent || '9').localeCompare(String(a.sent || '9')) || String(a.booking).localeCompare(String(b.booking)) || String(a.container || '').localeCompare(String(b.container || '')));
        const m2Where = st => list.filter(c => statusOf(c) === st).reduce((a, c) => a + n0(c.m2), 0);
        const dateIn = (c, f, label, off) => (edit && !off ? `<input type="date" class="mf-in ct-date" value="${esc(c[f] || '')}" data-ct-f="${f}" data-id="${esc(c.id)}" aria-label="${label}, ${esc(c.container || c.size)}">` : (c[f] ? esc(fmtD(c[f])) : '—'));
        const rows = list.map(c => {
          const st = statusOf(c);
          return `<tr><td><strong>${esc(c.name || c.project)}</strong>${c.lineName ? `<div class="mf-muted">${esc(c.lineName)}</div>` : ''}</td>
            <td class="mf-mono">${esc(c.container || '—')}</td><td>${esc(c.size)}</td><td class="mf-num">${c.m2 === null || c.m2 === undefined ? '—' : fmtNum(c.m2)}</td>
            ${over || list.some(x => x.booking) ? `<td class="mf-mono">${esc(c.booking || '—')}</td>` : ''}
            ${over ? `<td>${esc(c.vessel || '')}</td><td>${esc(c.pod || '')}</td><td>${c.etd ? esc(fmtD(c.etd)) : '—'}</td>` : ''}
            <td>${dateIn(c, 'sent', 'Left the warehouse', !c.line)}</td>
            ${over ? `<td>${dateIn(c, 'atd', 'Sailed (ATD)', !c.line || !c.sent)}</td>` : ''}
            <td><span class="ct-pill ${PILL[st]}">${st}</span></td><td>${esc(c.note || '')}</td><td>${esc(c.by || '')}</td>
            <td class="mf-right">${edit ? btn(`data-dl="ct-del" data-id="${esc(c.id)}"`, 'Remove', 'mf-danger') : ''}</td></tr>`;
        });
        const heads = ['Project · line', 'Container no.', 'Size', 'm²', ...(over || list.some(x => x.booking) ? ['Freight booking'] : []), ...(over ? ['Vessel', 'POD', 'ETD'] : []), 'Left the warehouse', ...(over ? ['Sailed (ATD)'] : []), 'Where', 'Note', 'By', ''];
        // Lines grouped by project for the form
        const byProject = new Map();
        lines().forEach(l => { const k = S().projIdOf(l); if (!byProject.has(k)) byProject.set(k, { name: String(l.customerProject || '').trim(), live: !!l.isLive, lines: [] }); byProject.get(k).lines.push(l); });
        const opts = [...byProject.entries()].map(([k, p]) => `<optgroup label="${esc(p.name)}${p.live ? ' (open)' : ''}">${p.lines.map(l => `<option value="${esc(k)}|${esc(S().lineIdOf(l))}">${esc(p.name)} · ${esc(lineName(l))}</option>`).join('')}</optgroup>`).join('');
        const known = [...new Set(appState.containers.map(c => c.booking).filter(Boolean))];
        const form = !edit ? '<p class="mf-note">Read only: Dispatch keeps the containers.</p>'
          : !byProject.size ? `<p class="mf-note">No ${m.toLowerCase()} project line to put a container on yet.</p>`
          : `<form class="mf-form" data-dl-form="ct-add">
          <label>Project · line *<select name="line" required class="mf-in">${opts}</select></label>
          <label>Container no.<input name="container" maxlength="40" class="mf-in mf-mono"></label>
          <label>Size *<select name="size" required class="mf-in">${SIZES.map(s => `<option${s === '40ft' ? ' selected' : ''}>${s}</option>`).join('')}</select></label>
          <label>m² *<input name="m2" type="number" min="0.01" step="0.01" required class="mf-in"></label>
          <label>Freight booking ref${over ? ' *' : ''}<input name="booking" ${over ? 'required' : ''} maxlength="80" list="ct-bookings" class="mf-in mf-mono"></label>
          ${over ? `<label>Feeder / mother vessel<input name="vessel" maxlength="120" class="mf-in"></label>
          <label>POD<input name="pod" maxlength="120" class="mf-in"></label>
          <label>ETD<input name="etd" type="date" class="mf-in"></label>` : ''}
          <label>Left the warehouse<input name="sent" type="date" class="mf-in"></label>
          ${over ? '<label>Sailed (ATD)<input name="atd" type="date" class="mf-in"></label>' : ''}
          <label>Note<input name="note" maxlength="300" class="mf-in"></label>
          <div class="mf-form-go">${btn('type="submit"', 'Add container', 'mf-primary')}</div>
          <datalist id="ct-bookings">${known.map(b => `<option value="${esc(b)}"></option>`).join('')}</datalist></form>`;
        const how = over
          ? "Overseas goods always go by container, so the Overseas sheet's dispatched and sailed days come from here: a container's m² is dispatched on the day it left the warehouse and sails on its ATD."
          : "For local projects a container is one way of sending goods. Its m² is added to the Local sheet on the day it left the warehouse; type lorries and other transport straight into the sheet.";
        box.innerHTML = `<div class="flex flex-wrap items-start justify-between gap-2"><div><h3 class="text-sm font-bold text-slate-900">${m} containers${window.tip ? tip('Each container is on one MR11 line. Leave "Left the warehouse" blank while it is still being loaded: it counts as stock in the warehouse until then.') : ''}</h3>
            <p class="text-xs text-slate-500">${how}</p></div></div>
          <div class="mf-stats">${stat('Containers', fmtNum(list.length, 0), `${list.filter(c => c.size === '40ft').length} × 40ft · ${list.filter(c => c.size === '20ft').length} × 20ft`)}${stat('Loading, in warehouse', `${fmtNum(m2Where('In warehouse'), 0)} m²`)}${over ? `${stat('At port', `${fmtNum(m2Where('At port'), 0)} m²`)}${stat('Sailed', `${fmtNum(m2Where('Sailed'), 0)} m²`)}` : stat('Dispatched', `${fmtNum(m2Where('Dispatched'), 0)} m²`)}</div>
          ${tbl(heads, rows, `No ${m.toLowerCase()} container yet.`)}
          ${list.some(c => !c.line) ? '<p class="mf-note ds-warn" data-keep-text>A container marked "No line" was added before containers were linked to lines. It moves nothing on the sheet: remove it and add it again on its line.</p>' : ''}
          ${form}`;
      }

      // ---- Drawing ----
      function draw() {
        if (!appState.ready || appState.activeTab !== 7) return;
        try { mount(); render(); } catch (err) { console.error('[dispatch-logs]', err); }
      }
      const typingInside = () => { const a = document.activeElement; return a && a.closest && a.closest('[data-dl-form]') && a.value; };
      window.refreshAll = (orig => function () { const out = orig.apply(this, arguments); if (!typingInside()) draw(); return out; })(window.refreshAll);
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
        // The Local / Overseas switch on the Dispatch sheet (dept-tables.js redraws the sheet first)
        if (e.target.closest && e.target.closest('[data-dt-mode]')) { draw(); return; }
        const el = e.target.closest && e.target.closest('[data-dl]');
        if (!el || el.dataset.dl !== 'ct-del') return;
        if (!guard(['DISPATCH'], 'remove containers')) return;
        const c = appState.containers.find(x => x.id === el.dataset.id);
        if (!c || !window.confirm(`Remove container ${c.container || c.size}${c.booking ? ` on ${c.booking}` : ''}?${c.sent ? ' Its m² comes off the Dispatch sheet.' : ''}`)) return;
        change(`Containers: removed ${c.container || c.size} (${c.name})`, c, null, () => { appState.containers = appState.containers.filter(x => x.id !== c.id); });
      });
      // A date typed in the list: left the warehouse, or sailed
      document.addEventListener('change', e => {
        const el = e.target.closest && e.target.closest('[data-ct-f]');
        if (!el) return;
        if (!guard(['DISPATCH'], 'change containers')) { refreshAll(); return; }
        const c = appState.containers.find(x => x.id === el.dataset.id);
        const f = el.dataset.ctF;
        if (!c || !['sent', 'atd'].includes(f)) return;
        const v = isDate(el.value) ? el.value : '';
        const next = { ...c, [f]: v };
        // A container cannot sail before it leaves the warehouse; clearing "left" clears the sailing too
        if (f === 'sent' && !v) next.atd = '';
        if (next.atd && next.sent && next.atd < next.sent) { notify('A container sails after it leaves the warehouse: check the dates.', 'error'); refreshAll(); return; }
        change(`Containers: ${c.container || c.size} (${c.name}) ${f === 'sent' ? 'left the warehouse' : 'sailed'} ${v || 'cleared'}`, c, next, () => { appState.containers = appState.containers.map(x => (x.id === c.id ? next : x)); });
      });
      document.addEventListener('submit', e => {
        const form = e.target.closest && e.target.closest('[data-dl-form]');
        if (!form || form.dataset.dlForm !== 'ct-add') return;
        e.preventDefault();
        if (!guard(['DISPATCH'], 'add containers')) return;
        const f = form.elements;
        const val = k => (f[k] ? String(f[k].value || '').trim() : '');
        const [proj, lineId] = val('line').split('|');
        const l = lines().find(x => S().projIdOf(x) === proj && S().lineIdOf(x) === lineId);
        if (!l) { notify('Pick the project and line.', 'error'); return; }
        const m = S().modeOf(l);
        const m2 = Math.round((parseFloat(val('m2')) || 0) * 100) / 100;
        if (!(m2 > 0)) { notify("Enter the container's m².", 'error'); return; }
        if (m === 'Overseas' && !val('booking')) { notify('Enter the freight booking reference.', 'error'); return; }
        const sent = isDate(val('sent')) ? val('sent') : '';
        const atd = m === 'Overseas' && sent && isDate(val('atd')) ? val('atd') : '';
        if (atd && atd < sent) { notify('A container sails after it leaves the warehouse: check the dates.', 'error'); return; }
        const name = String(l.customerProject || '').trim();
        const c = { id: uid('ct'), project: proj.slice(0, 90), name: name.slice(0, 160), line: lineId.slice(0, 60), lineName: lineName(l).slice(0, 160), mode: m,
          booking: val('booking').slice(0, 80), container: val('container').slice(0, 40), size: SIZES.includes(val('size')) ? val('size') : '40ft', m2,
          vessel: val('vessel').slice(0, 120), pod: val('pod').slice(0, 120), etd: isDate(val('etd')) ? val('etd') : '', sent, atd, note: val('note').slice(0, 300), by: byName().slice(0, 120) };
        form.reset();
        change(`Containers: added ${c.container || c.size} to ${c.name}, ${c.lineName}`, null, c, () => { appState.containers = [...appState.containers, c]; });
      });

      draw();
    })();
