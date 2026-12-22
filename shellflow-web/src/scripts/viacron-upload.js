    // =========================================================================
    // Viacron upload (Production page). Production downloads the day's "Total Production
    // Breakdown" CSV from Viacron and uploads it here. Each row is one piece: project, unit_ref,
    // width, code, length, quantity, area, source. Everything in the file counts as produced.
    //  - The unit_ref starts with the project's short name (before the first "-"); that is how a
    //    row finds its MR11 project. Short names that match no project are shown in a warning, and
    //    the uploader picks the project for them (or leaves them out).
    //  - The rest of the unit_ref starts with the stream: S1 = Stream 1, S2 = Stream 2 (assumed,
    //    from Rashid's example "S1C-DA = Direct Used for Stream 1"). A project with one line takes
    //    everything; anything that does not match a line is asked about too.
    //  - The m² go into that day's column of the Production sheet, the same way typing does, so the
    //    cumulative and the latest produced date move with them (dept-tables.js figurePatch).
    //    Uploading the same day again replaces that day's figures, so nothing counts twice.
    // =========================================================================
    (function () {
      const SOURCES = [['MAKE', 'Make New'], ['NSTOCK', 'N.Stock'], ['USTOCK', 'U.Stock'], ['SPEC', 'Spec']];
      const SKIP = '__skip';
      const sheet = () => window.sfProductionSheet;
      const round2 = n => Math.round(n * 100) / 100;
      let state = null;

      // ---- Reading the CSV (quoted fields may hold commas) ----
      function parseCsv(text) {
        const rows = [];
        let row = [], cell = '', quoted = false;
        for (let i = 0; i < text.length; i++) {
          const ch = text[i];
          if (quoted) {
            if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
            else if (ch === '"') quoted = false;
            else cell += ch;
          } else if (ch === '"') quoted = true;
          else if (ch === ',') { row.push(cell); cell = ''; }
          else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && text[i + 1] === '\n') i++;
            row.push(cell); cell = '';
            if (row.some(c => c.trim())) rows.push(row);
            row = [];
          } else cell += ch;
        }
        row.push(cell);
        if (row.some(c => c.trim())) rows.push(row);
        return rows;
      }
      function readFile(name, text) {
        const rows = parseCsv(text.replace(/^﻿/, ''));
        const head = (rows.shift() || []).map(h => h.trim().toLowerCase());
        const col = k => head.indexOf(k);
        const need = ['project', 'unit_ref', 'quantity', 'area', 'source'];
        const missing = need.filter(k => col(k) < 0);
        if (missing.length) throw new Error(`This is not a Viacron production file: it is missing the ${missing.join(', ')} column${missing.length === 1 ? '' : 's'}.`);
        // Short name -> { names, units: { rest -> { m2, pcs, by } } }
        const groups = {};
        let pieces = 0, total = 0;
        rows.forEach(r => {
          const ref = String(r[col('unit_ref')] || '').trim().toUpperCase();
          if (!ref) return;
          const dash = ref.indexOf('-');
          const short = dash < 0 ? ref : ref.slice(0, dash);
          const rest = dash < 0 ? '' : ref.slice(dash + 1);
          const m2 = Number(r[col('area')]) || 0;
          const pcs = Number(r[col('quantity')]) || 0;
          const src = String(r[col('source')] || '').trim().toUpperCase();
          const g = groups[short] = groups[short] || { names: new Set(), units: {} };
          g.names.add(String(r[col('project')] || '').trim());
          const u = g.units[rest] = g.units[rest] || { m2: 0, pcs: 0, by: {} };
          u.m2 += m2; u.pcs += pcs; u.by[src] = (u.by[src] || 0) + m2;
          pieces += pcs; total += m2;
        });
        if (!Object.keys(groups).length) throw new Error('The file has no rows to upload.');
        return { name, groups, pieces, total };
      }
      // Total_Production_Breakdown_20261204_081346.csv is exported the morning after: suggest the day before
      function suggestDate(name) {
        const m = /(\d{4})(\d{2})(\d{2})_\d{6}/.exec(name || '');
        const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date();
        d.setDate(d.getDate() - 1);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      }
      const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

      // ---- MR11's projects and lines ----
      function projects() {
        const list = {};
        sheet().lines().forEach(r => {
          const k = sheet().projOf(r);
          const p = list[k] = list[k] || { key: k, name: r.customerProject.trim(), short: String(r.shortName || '').trim().toUpperCase(), lines: [] };
          p.lines.push(r);
        });
        return Object.values(list);
      }
      const streamNo = text => { const m = /(\d+)/.exec(String(text || '')); return m ? +m[1] : null; };
      const lineLabel = r => [r._line.stream, r._line.blocks, r._line.formwork].filter(Boolean).join(' · ') || 'Line';
      // A Viacron stream that needs a line choice, e.g. "ARTEK S1"
      const groupName = x => `${x.short} ${x.stream || '(no stream number)'}`;
      // The line a unit goes to: the only line, or the one whose stream number matches S<n>
      function autoLine(p, rest) {
        if (p.lines.length === 1) return p.lines[0];
        const m = /^S(\d+)/.exec(rest);
        if (!m) return null;
        const hits = p.lines.filter(r => streamNo(r._line.stream) === +m[1]);
        return hits.length === 1 ? hits[0] : null;
      }

      // ---- Choices remembered from earlier uploads (saved section viacronMap; Production keeps it) ----
      // projects: Viacron short name -> MR11 project id or "Don't import"; lines: "SHORT|unit" -> line id.
      // A short name that matches a project directly always wins, so fixing the names takes over.
      const SHORT_KEY = /^[A-Z0-9]{1,20}$/, LINE_KEY = /^[A-Z0-9]{1,20}\|[A-Z0-9 ._/-]{0,60}$/;
      function memory() {
        const m = appState.viacronMap;
        const ok = m && typeof m === 'object' && !Array.isArray(m);
        return { projects: { ...((ok && m.projects) || {}) }, lines: { ...((ok && m.lines) || {}) } };
      }
      // Saved against the project's own id, the same whichever project is open when uploading
      const activeId = () => window.MR11_ACTIVE_PROJECT || 'P1';
      const idOf = key => (key === 'LIVE' ? activeId() : key);
      const keyOf = id => (id === activeId() ? 'LIVE' : id);

      // ---- Working out where everything goes, with the uploader's choices ----
      function plan() {
        const list = projects();
        const mem = memory();
        const byShort = {};
        list.forEach(p => { if (p.short) byShort[p.short] = p; });
        const unknown = [], perLine = new Map();
        // Units that match no single line are asked about once per project and stream (ARTEK S1),
        // not once per unit; units with no stream number are one group per project
        const groups = new Map();
        Object.entries(state.file.groups).sort().forEach(([short, g]) => {
          let p = byShort[short];
          if (!p) {
            // An earlier upload's choice counts while its project still exists
            const was = mem.projects[short];
            const earlier = was === SKIP ? SKIP : was && list.some(x => x.key === keyOf(was)) ? keyOf(was) : undefined;
            const pick = state.projectFor[short] !== undefined ? state.projectFor[short] : earlier;
            unknown.push({ short, g, pick, earlier });
            if (!pick || pick === SKIP) return;
            p = list.find(x => x.key === pick);
            if (!p) return;
          }
          Object.entries(g.units).forEach(([rest, u]) => {
            let line = autoLine(p, rest);
            if (!line) {
              const sn = /^S(\d+)/.exec(rest);
              const stream = sn ? `S${sn[1]}` : '';
              const id = `${short}|${stream || '-'}`;
              let grp = groups.get(id);
              if (!grp) {
                const was = mem.lines[id];
                const earlier = was === SKIP ? SKIP : was && p.lines.some(r => sheet().lineOf(r) === was) ? was : undefined;
                grp = { id, short, stream, units: [], m2: 0, p, earlier, pick: state.lineFor[id] !== undefined ? state.lineFor[id] : earlier };
                groups.set(id, grp);
              }
              grp.units.push(rest); grp.m2 += u.m2;
              const pick = grp.pick;
              if (!pick || pick === SKIP) return;
              line = p.lines.find(r => sheet().lineOf(r) === pick);
              if (!line) return;
            }
            const k = `${p.key}|${sheet().lineOf(line)}`;
            const e = perLine.get(k) || { p, line, m2: 0, pcs: 0, by: {}, shorts: new Set() };
            e.m2 += u.m2; e.pcs += u.pcs; e.shorts.add(short);
            Object.entries(u.by).forEach(([s, v]) => { e.by[s] = (e.by[s] || 0) + v; });
            perLine.set(k, e);
          });
        });
        const unmatched = [...groups.values()];
        const open = unknown.filter(x => !x.pick).length + unmatched.filter(x => !x.pick).length;
        return { list, unknown, unmatched, lines: [...perLine.values()], open };
      }

      // ---- The dialog ----
      function box() {
        let el = document.getElementById('viacron-modal');
        if (el) return el;
        el = document.createElement('div');
        el.id = 'viacron-modal';
        el.className = 'fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 hidden items-center justify-center p-4';
        el.setAttribute('role', 'dialog');
        el.setAttribute('aria-modal', 'true');
        el.setAttribute('aria-labelledby', 'vc-title');
        document.body.appendChild(el);
        return el;
      }
      function close() {
        const el = box();
        el.classList.add('hidden'); el.classList.remove('flex');
        el.innerHTML = '';
        state = null;
      }
      const opt = (v, label, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;
      function draw() {
        const el = box();
        const pl = plan();
        const f = `d${state.date.replace(/-/g, '')}`;
        const changes = pl.lines.map(e => {
          const before = Number(sheet().dayOf(e.line, f)) || 0;
          return { ...e, before, after: round2(e.m2) };
        });
        const total = changes.reduce((a, c) => a + c.after, 0);
        const future = state.date > todayIso();
        const sorted = pl.list.slice().sort((a, b) => a.name.localeCompare(b.name));
        const projOpts = cur => sorted.map(p => opt(p.key, `${p.name}${p.short ? ` (${p.short})` : ' (no short name yet)'}`, cur)).join('');
        // Rows of the two kinds of choice, used by both boxes
        const projRows = rows => `<table class="sf-vc-table mt-2"><thead><tr><th>Short name in Viacron</th><th>Viacron project</th><th class="text-right">Pieces</th><th class="text-right">m²</th><th>Put it in</th></tr></thead><tbody>
            ${rows.map(x => {
              const units = Object.values(x.g.units);
              return `<tr><td class="font-mono font-bold">${esc(x.short)}</td><td>${esc([...x.g.names].join(', '))}</td><td class="text-right">${fmtNum(units.reduce((a, u) => a + u.pcs, 0), 0)}</td><td class="text-right">${fmtNum(units.reduce((a, u) => a + u.m2, 0))}</td>
                <td><select data-vc-project="${esc(x.short)}" aria-label="Project for ${esc(x.short)}" class="sf-vc-sel ${x.pick ? '' : 'is-open'}"><option value="">Choose…</option>${opt(SKIP, "Don't import", x.pick)}${projOpts(x.pick)}</select></td></tr>`;
            }).join('')}</tbody></table>`;
        const lineRows = rows => `<table class="sf-vc-table mt-2"><thead><tr><th>Viacron stream</th><th>Units</th><th>Project</th><th class="text-right">m²</th><th>Put it on</th></tr></thead><tbody>
            ${rows.map(x => `<tr><td class="font-mono font-bold">${esc(groupName(x))}</td><td title="${esc(x.units.map(u => `${x.short}-${u}`).join(', '))}">${x.units.length} unit${x.units.length === 1 ? '' : 's'}</td><td>${esc(x.p.name)}</td><td class="text-right">${fmtNum(x.m2)}</td>
              <td><select data-vc-line="${esc(x.id)}" aria-label="Line for ${esc(groupName(x))}" class="sf-vc-sel ${x.pick ? '' : 'is-open'}"><option value="">Choose…</option>${opt(SKIP, "Don't import", x.pick)}${x.p.lines.map(r => opt(sheet().lineOf(r), lineLabel(r), x.pick)).join('')}</select></td></tr>`).join('')}</tbody></table>`;
        // New this time: they need a choice before saving
        const askP = pl.unknown.filter(x => !x.earlier), askL = pl.unmatched.filter(x => !x.earlier);
        const openP = askP.filter(x => !x.pick).length;
        const warn = (askP.length || askL.length) ? `
          <div class="sf-vc-warn" role="alert">
            <p class="font-bold">Some rows need you to choose where they go</p>
            ${askP.length ? `<p class="mt-1">These short names do not match any project on MR11. Pick the project each one belongs to, or leave it out. Your choice is remembered for the next uploads, but please also get the short names fixed so they match.</p>
            ${openP > 1 ? `<p class="mt-2">Viacron also lists projects MR11 does not track. Once you have picked the ones that belong to MR11, <button type="button" data-vc-skip-rest class="sf-vc-link">leave out the other ${openP}</button>.</p>` : ''}
            ${projRows(askP)}` : ''}
            ${askL.length ? `<p class="mt-3">These streams do not match one line of their project (S1 = Stream 1, S2 = Stream 2…). Pick the line for each, or leave it out.</p>${lineRows(askL)}` : ''}
          </div>` : '';
        // Matched by an earlier upload's choice: no choice needed, but the names still do not match
        const knownP = pl.unknown.filter(x => x.earlier), knownL = pl.unmatched.filter(x => x.earlier);
        const putP = knownP.filter(x => x.earlier !== SKIP), outP = knownP.filter(x => x.earlier === SKIP);
        const putL = knownL.filter(x => x.earlier !== SKIP), outL = knownL.filter(x => x.earlier === SKIP);
        const known = knownP.length || knownL.length ? `
          <div class="sf-vc-known" role="status">
            <p class="font-bold">${putP.length ? `${putP.length} short name${putP.length === 1 ? '' : 's'} in Viacron still ${putP.length === 1 ? 'does' : 'do'} not match MR11` : 'Matched by earlier choices'}</p>
            ${putP.length ? `<p class="mt-1">They were put where someone chose on an earlier upload. Please get the short names fixed so they match (in Viacron, or ask Planning to change the one on MR11). Change a choice here if it was wrong.</p>${projRows(putP)}` : ''}
            ${putL.length ? `<p class="mt-3">Streams put on a line chosen on an earlier upload:</p>${lineRows(putL)}` : ''}
            ${outP.length || outL.length ? `<details class="mt-3" data-vc-out ${state.outOpen ? 'open' : ''}><summary class="cursor-pointer font-semibold">${[outP.length ? `${outP.length} Viacron project${outP.length === 1 ? '' : 's'}` : '', outL.length ? `${outL.length} stream${outL.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ')} left out by earlier choices</summary>
              ${outP.length ? projRows(outP) : ''}${outL.length ? lineRows(outL) : ''}</details>` : ''}
          </div>` : '';
        const preview = changes.length ? `<table class="sf-vc-table"><thead><tr><th>Project</th><th>Line</th>${SOURCES.map(([, l]) => `<th class="text-right">${l}</th>`).join('')}<th class="text-right">Manufactured m² that day</th></tr></thead><tbody>
          ${changes.sort((a, b) => a.p.name.localeCompare(b.p.name)).map(c => `<tr>
            <td><span class="font-semibold">${esc(c.p.name)}</span>${sheet().shown(c.line) ? '' : '<span class="sf-vc-note">Not released to Production yet</span>'}</td>
            <td>${esc(lineLabel(c.line))}</td>
            ${SOURCES.map(([k]) => `<td class="text-right font-mono">${c.by[k] ? fmtNum(c.by[k]) : ''}</td>`).join('')}
            <td class="text-right font-mono font-bold">${c.before && c.before !== c.after ? `<span class="sf-vc-old">${fmtNum(c.before)}</span> → ` : ''}${fmtNum(c.after)}</td></tr>`).join('')}
          </tbody><tfoot><tr><td colspan="${2 + SOURCES.length}">Total</td><td class="text-right font-mono font-bold">${fmtNum(total)}</td></tr></tfoot></table>`
          : '<p class="text-slate-500">Nothing to put in yet.</p>';
        el.innerHTML = `<div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full sf-vc-card p-6 space-y-4 text-xs">
          <div class="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 id="vc-title" class="font-bold text-sm text-slate-900">Upload Viacron file</h2>
            <button type="button" data-vc-close class="text-slate-400 hover:text-slate-600" aria-label="Close">✕</button>
          </div>
          <div class="flex flex-wrap items-end gap-4">
            <div><span class="block text-slate-500">File</span><span class="font-mono font-semibold">${esc(state.file.name)}</span></div>
            <div><span class="block text-slate-500">In the file</span><span class="font-semibold">${fmtNum(state.file.pieces, 0)} pieces · ${fmtNum(state.file.total)} m² · ${Object.keys(state.file.groups).length} short names</span></div>
            <label class="block"><span class="block text-slate-500">Manufactured on</span><input type="date" data-vc-date value="${esc(state.date)}" max="${todayIso()}" class="sf-vc-sel"></label>
          </div>
          ${future ? '<p class="sf-vc-err" role="alert">The date cannot be in the future.</p>' : ''}
          ${warn}
          ${known}
          <div><p class="font-bold text-slate-900 mb-1">What will be saved (the ${esc(state.date)} column of the Production sheet)</p>
            <p class="text-slate-500 mb-2">Where a day already has a figure it is replaced (old → new). Cumulative Manufactured moves by the difference.</p>
            <div class="sf-vc-scroll">${preview}</div></div>
          <div class="flex flex-wrap items-center justify-end gap-2 pt-2">
            ${pl.open ? `<span class="text-amber-700 font-semibold mr-auto">${pl.open} choice${pl.open === 1 ? '' : 's'} left to make</span>` : ''}
            <button type="button" data-vc-close class="px-3 py-2 rounded-lg border border-slate-300 font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>
            <button type="button" data-vc-save ${pl.open || future || !changes.length || state.saving ? 'disabled' : ''} class="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold disabled:opacity-40">${state.saving ? 'Saving…' : `Save ${changes.length} line${changes.length === 1 ? '' : 's'}`}</button>
          </div></div>`;
        el.classList.remove('hidden'); el.classList.add('flex');
      }

      async function saveAll() {
        if (!guard(['PRODUCTION'], 'upload the Viacron file')) return;
        const pl = plan();
        if (pl.open || state.date > todayIso()) return;
        const f = `d${state.date.replace(/-/g, '')}`;
        state.saving = true; draw();
        let saved = 0, failed = 0, total = 0;
        for (const e of pl.lines) {
          const after = round2(e.m2);
          const before = Number(sheet().dayOf(e.line, f)) || 0;
          if (before === after) { saved++; total += after; continue; }
          if (await sheet().setDay(e.line, f, after)) { saved++; total += after; } else failed++;
        }
        const name = appState.me && appState.me.name;
        const by = `${ROLES[appState.role] || appState.role}${name ? ` (${name})` : ''}`;
        const date = state.date;
        const left = pl.unknown.filter(x => x.pick === SKIP).map(x => x.short);
        logActivity(`Production: Viacron file ${state.file.name} uploaded for ${date} by ${by}: ${fmtNum(total)} m² on ${saved} line${saved === 1 ? '' : 's'}${left.length ? `; left out ${left.join(', ')}` : ''}`);
        // Remember this upload's choices, so the next upload puts these short names and units there again
        const mem = memory();
        const remembered = [];
        pl.unknown.forEach(x => {
          const v = x.pick === SKIP ? SKIP : idOf(x.pick);
          if (!SHORT_KEY.test(x.short) || mem.projects[x.short] === v) return;
          mem.projects[x.short] = v;
          remembered.push(v === SKIP ? `${x.short} left out` : `${x.short} → ${(pl.list.find(p => p.key === x.pick) || {}).name || v}`);
        });
        pl.unmatched.forEach(x => {
          if (!LINE_KEY.test(x.id) || mem.lines[x.id] === x.pick) return;
          mem.lines[x.id] = x.pick;
          remembered.push(x.pick === SKIP ? `${groupName(x)} left out` : `${groupName(x)} → ${lineLabel(x.p.lines.find(r => sheet().lineOf(r) === x.pick))}`);
        });
        if (remembered.length) {
          appState.viacronMap = mem;
          logActivity(`Production: Viacron choices remembered for the next uploads by ${by}: ${remembered.length > 8 ? `${remembered.slice(0, 8).join('; ')} and ${remembered.length - 8} more` : remembered.join('; ')}`);
        }
        // The names that still do not match get their own warning, every upload, until they are fixed
        const stillWrong = pl.unknown.filter(x => x.earlier && x.earlier !== SKIP && x.pick && x.pick !== SKIP).map(x => x.short);
        close();
        refreshAll();
        if (failed) notify(`${saved} line${saved === 1 ? '' : 's'} saved, ${failed} could not be saved. Upload the file again to retry them.`, 'error');
        else notify(`Viacron upload saved: ${fmtNum(total)} m² on ${saved} line${saved === 1 ? '' : 's'} for ${date}.`, 'success');
        if (stillWrong.length) notify(`Short name${stillWrong.length === 1 ? '' : 's'} ${stillWrong.join(', ')} in Viacron still ${stillWrong.length === 1 ? 'does' : 'do'} not match MR11. ${stillWrong.length === 1 ? 'It was' : 'They were'} matched by an earlier choice; please get ${stillWrong.length === 1 ? 'it' : 'them'} fixed.`, 'info');
      }

      // ---- Wiring ----
      const picker = document.createElement('input');
      picker.type = 'file';
      picker.accept = '.csv,text/csv';
      picker.hidden = true;
      picker.setAttribute('aria-hidden', 'true');
      document.body.appendChild(picker);
      picker.addEventListener('change', async () => {
        const file = picker.files && picker.files[0];
        picker.value = '';
        if (!file) return;
        if (!/\.csv$/i.test(file.name)) { notify('Upload the Viacron file as a .csv file.', 'error'); return; }
        try {
          const parsed = readFile(file.name, await file.text());
          state = { file: parsed, date: suggestDate(file.name), projectFor: {}, lineFor: {} };
          draw();
          const first = box().querySelector('select.is-open, [data-vc-date]');
          if (first) first.focus();
        } catch (err) { notify(err.message || 'That file could not be read.', 'error'); }
      });
      document.addEventListener('click', e => {
        if (e.target.closest('[data-viacron-upload]')) {
          if (guard(['PRODUCTION'], 'upload the Viacron file')) picker.click();
          return;
        }
        if (!state) return;
        if (e.target.closest('[data-vc-close]') || e.target.id === 'viacron-modal') { if (!state.saving) close(); return; }
        if (e.target.closest('[data-vc-save]')) saveAll();
        if (e.target.closest('[data-vc-skip-rest]')) {
          plan().unknown.filter(x => !x.pick).forEach(x => { state.projectFor[x.short] = SKIP; });
          draw();
          box().querySelector('[data-vc-save]:not([disabled]), select.is-open')?.focus();
        }
      });
      document.addEventListener('change', e => {
        if (!state) return;
        const el = e.target;
        if (el.dataset.vcProject !== undefined) { state.projectFor[el.dataset.vcProject] = el.value; draw(); box().querySelector(`[data-vc-project="${CSS.escape(el.dataset.vcProject)}"]`)?.focus(); }
        else if (el.dataset.vcLine !== undefined) { state.lineFor[el.dataset.vcLine] = el.value; draw(); box().querySelector(`[data-vc-line="${CSS.escape(el.dataset.vcLine)}"]`)?.focus(); }
        else if (el.dataset.vcDate !== undefined && el.value) { state.date = el.value; draw(); box().querySelector('[data-vc-date]')?.focus(); }
      });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && state && !state.saving) close(); });
      // Keep the "left out by earlier choices" fold open across redraws
      document.addEventListener('toggle', e => { if (state && e.target.matches && e.target.matches('[data-vc-out]')) state.outOpen = e.target.open; }, true);
    })();
