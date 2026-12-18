    // =========================================================================
    // STREAMS AND BUILDING TYPES (Design), as in Phase 1 (Aiteswar, 18 Dec 2026)
    // Each tower / block on BD's lines is one stream (mr11-lines.js: lineStream). Design breaks a
    // line down by building type (Typical floor, Floor 10-20 ...) with the actual m² of each, kept in
    // appState.streamPlan.split[lineId] = [{ id, type, m2 }]. Those m² are the actual NCA: MR11,
    // Production and Dispatch show one row per building type, and every change to the total is logged
    // as an NCA revision. A line not broken down counts at BD's estimate, as one row.
    // =========================================================================
    (function () {
      const plan = () => {
        if (!appState.streamPlan || typeof appState.streamPlan !== 'object') appState.streamPlan = { names: [], split: {} };
        if (!appState.streamPlan.split || typeof appState.streamPlan.split !== 'object') appState.streamPlan.split = {};
        if (!Array.isArray(appState.streamPlan.names)) appState.streamPlan.names = [];
        return appState.streamPlan;
      };
      const num = s => parseFloat(String(s || '').replace(/[^0-9.]/g, '')) || 0;
      const r2 = n => Math.round(n * 100) / 100;
      const typeOf = pc => String(pc.type ?? pc.stream ?? '').slice(0, 80);
      // Pieces as they are saved now (older pieces carried a stream name, which becomes their type)
      const clean = pieces => pieces.map(pc => ({ id: pc.id, type: typeOf(pc), m2: r2(Number(pc.m2) || 0) }));
      // Building types to pick from: the ones Design already uses in the project and the usual ones
      // (Shell Plan's building parts are its own and are not offered here)
      function knownTypes() {
        const used = Object.values(plan().split).flat().map(typeOf);
        return [...new Set([...used, 'Typical floor', 'Podium', 'Roof'].map(t => String(t || '').trim()).filter(Boolean))];
      }
      // A piece id no line or piece uses yet (the first piece of a line keeps the line's id)
      function newPieceId(lineId) {
        const taken = new Set([...appState.mr11Lines.map(l => l.id), ...Object.values(plan().split).flat().map(pc => pc.id)]);
        let n = 2;
        while (taken.has(`${lineId}-${n}`)) n++;
        return `${lineId}-${n}`;
      }
      const lineName = i => `line ${i + 1}`;

      let applied = false;
      function render() {
        const box = $('sp-streams');
        if (!box) return;
        const focused = document.activeElement;
        const wasApplied = applied;
        applied = false;
        if (!wasApplied && box.contains(focused) && focused.matches('input, select')) return;
        const keep = wasApplied && box.contains(focused) && focused.dataset.sp ? { line: focused.closest('[data-sline]')?.dataset.sline, piece: focused.dataset.piece, sp: focused.dataset.sp } : null;
        const editable = can('DESIGN');
        const dis = editable ? '' : 'disabled';
        const estimate = liveEstimateTotal(), actual = liveLinesTotal();
        const splitCount = appState.mr11Lines.filter(lineIsSplit).length;
        const diffText = d => (Math.abs(d) < 0.005 ? 'same as BD\'s estimate' : `${d > 0 ? '+' : '−'}${fmtNum(Math.abs(d))} m² against BD's estimate`);
        // The lines of each stream (tower), in stream order
        const groups = new Map();
        appState.mr11Lines.forEach((l, i) => {
          const s = lineStream(l);
          if (!groups.has(s)) groups.set(s, { tower: String(l.blocks || '').trim(), lines: [] });
          groups.get(s).lines.push({ l, i });
        });
        const order = [...groups.keys()].sort((a, b) => num(a) - num(b));
        // One table: a heading row for each stream (tower), then its lines; a line Design broke down
        // has a row for each building type
        const lineRows = ({ l, i }) => {
          const pieces = linePieces(l);
          const est = Number(l.m2) || 0, act = lineActual(l);
          const lineCell = n => `<td class="dc-line" rowspan="${n}"><strong>Line ${i + 1}</strong><span>${esc(l.formwork || '')} · <span style="color:${PRODUCT_FONT[l.product] || 'inherit'}">${esc(l.product || '')}</span></span></td>`;
          const estCell = n => `<td class="dc-num" rowspan="${n}">${fmtNum(est)}</td>`;
          if (!lineIsSplit(l)) {
            return `<tr data-sline="${esc(l.id)}">${lineCell(1)}${estCell(1)}<td class="dc-muted">Whole line</td><td class="dc-num dc-muted">${fmtNum(est)}</td>
              <td class="dc-acts">${editable ? '<button type="button" data-sp-act="split" class="sf-btn sf-btn-sm">Break down</button>' : ''}</td></tr>`;
          }
          const off = Math.abs(act - est) >= 0.005;
          const rows = pieces.map((pc, k) => `<tr data-sline="${esc(l.id)}" data-piece-row="${k}">${k ? '' : lineCell(pieces.length + 1) + estCell(pieces.length + 1)}
              <td><input data-sp="type" data-piece="${k}" list="des-type-list" maxlength="80" value="${esc(pc.type)}" placeholder="For example: Floor 10-20" aria-label="Building type ${k + 1}, line ${i + 1}" class="dc-in ${pc.type ? '' : 'sf-lc-need'}" ${dis}></td>
              <td class="dc-num"><input data-sp="m2" data-piece="${k}" type="number" min="0" step="0.01" value="${r2(pc.m2)}" aria-label="Actual m² of ${esc(pc.type || 'building type ' + (k + 1))}, line ${i + 1}" class="dc-in dc-num" ${dis}></td>
              <td class="dc-acts">${editable && (k > 0 || pieces.length === 1) ? `<button type="button" data-sp-act="remove" data-piece="${k}" class="sf-link" aria-label="Remove ${esc(pc.type || 'this building type')} from line ${i + 1}">${pieces.length === 1 ? 'Undo' : 'Remove'}</button>` : ''}</td></tr>`).join('');
          return `${rows}<tr data-sline="${esc(l.id)}" class="dc-sub"><td>${editable ? '<button type="button" data-sp-act="add" class="sf-link">+ Add building type</button>' : ''}</td>
              <td class="dc-num ${off ? 'dc-warn' : 'dc-muted'}" title="${off ? esc(diffText(act - est)) : 'Same as BD\'s estimate'}">${fmtNum(act)}</td><td></td></tr>`;
        };
        box.innerHTML = `<header class="dc-sec-h">
            <h3>Building types ${tip('Each tower / block is one stream. Design breaks a line down by building type (Typical floor, Floor 10-20 ...) where it is made in parts. Those m² are the actual NCA, and MR11, Production and Dispatch show a row for each. A line not broken down counts at BD\'s estimate.')}</h3>
            <div class="dc-sec-meta"><span class="dc-chip">NCA <strong>${fmtNum(actual)} m²</strong></span><span class="dc-chip">${splitCount} of ${plural(appState.mr11Lines.length, 'line')} broken down</span>${Math.abs(actual - estimate) >= 0.005 ? `<span class="dc-chip is-warn">${esc(diffText(r2(actual - estimate)))}</span>` : ''}</div>
          </header>
          ${window.ncaMismatchHtml ? window.ncaMismatchHtml() : ''}
          <datalist id="des-type-list">${knownTypes().map(t => `<option value="${esc(t)}"></option>`).join('')}</datalist>
          ${order.length ? `<div class="overflow-x-auto"><table class="dc-table dc-bt"><thead><tr><th>Line</th><th class="dc-num">BD estimate m²</th><th>Building type</th><th class="dc-num">Actual m²</th><th></th></tr></thead>
            ${order.map(s => {
              const g = groups.get(s);
              const m2 = g.lines.reduce((a, x) => a + lineActual(x.l), 0);
              return `<tbody><tr class="dc-tgroup"><th colspan="3">${esc(s)} <span>${esc(g.tower || 'No tower / block')}</span></th><th class="dc-num">${fmtNum(m2)}</th><th></th></tr>${g.lines.map(lineRows).join('')}</tbody>`;
            }).join('')}</table></div>` : '<p class="dc-empty">BD has not added any lines yet.</p>'}`;
        if (keep) {
          const back = box.querySelector(`[data-sline="${keep.line}"] [data-sp="${keep.sp}"][data-piece="${keep.piece}"]`);
          if (back) back.focus({ preventScroll: true });
        }
      }
      window.renderStreamPlan = render;

      // Apply a change: log it, log the NCA if its total moved, and work everything out again
      function change(mutate, what) {
        if (!guard(['DESIGN'], 'break MR11 lines down by building type')) { render(); return; }
        mutate(plan());
        // Lines BD has removed take their breakdown with them
        const live = new Set(appState.mr11Lines.map(l => l.id));
        Object.keys(plan().split).forEach(id => { if (!live.has(id)) delete plan().split[id]; });
        applied = true;
        logActivity(`Design: ${what}`);
        logNcaFromLines(`Design: ${what}`);
        recalculateCommercial();
        refreshAll();
      }
      document.addEventListener('click', e => {
        const b = e.target.closest && e.target.closest('#sp-streams [data-sp-act]');
        if (!b) return;
        const act = b.dataset.spAct;
        const id = b.closest('[data-sline]')?.dataset.sline;
        const i = appState.mr11Lines.findIndex(l => l.id === id);
        if (i < 0) return;
        const l = appState.mr11Lines[i];
        const pieces = clean(plan().split[l.id] || []);
        if (act === 'split') {
          // The first building type keeps the line's id and BD's estimate
          const type = knownTypes()[0] || 'Typical floor';
          change(p => { p.split[l.id] = [{ id: l.id, type, m2: r2(Number(l.m2) || 0) }]; }, `broke ${lineName(i)} down by building type (${type}: ${fmtNum(Number(l.m2) || 0)} m²)`);
        } else if (act === 'add') {
          change(p => { p.split[l.id] = [...pieces, { id: newPieceId(l.id), type: '', m2: 0 }]; }, `added a building type to ${lineName(i)}`);
        } else if (act === 'remove') {
          const k = Number(b.dataset.piece);
          const pc = pieces[k];
          if (!pc) return;
          // The first building type holds what departments entered for the line, so it goes only on its own (undoing the breakdown)
          if (k === 0 && pieces.length > 1) { notify('The first building type of a line keeps what departments entered for it. Change its name or m² instead.', 'error'); return; }
          change(p => { const rest = pieces.filter((_, j) => j !== k); if (rest.length) p.split[l.id] = rest; else delete p.split[l.id]; },
            pieces.length === 1 ? `undid the building type breakdown of ${lineName(i)} (back to BD's estimate)` : `removed ${pc.type || 'a building type'} (${fmtNum(pc.m2)} m²) from ${lineName(i)}`);
        }
      });
      document.addEventListener('change', e => {
        const el = e.target;
        if (!el.closest || !el.closest('#sp-streams') || !el.dataset.sp) return;
        const id = el.closest('[data-sline]')?.dataset.sline;
        const i = appState.mr11Lines.findIndex(l => l.id === id);
        const pieces = clean(plan().split[id] || []);
        const k = Number(el.dataset.piece);
        if (i < 0 || !pieces[k]) return;
        const pc = pieces[k];
        if (el.dataset.sp === 'type') {
          const type = el.value.trim().slice(0, 80);
          if (type === pc.type) return;
          if (!type) { notify('Give the building type a name, for example Typical floor or Floor 10-20.', 'error'); el.value = pc.type; return; }
          if (pieces.some((x, j) => j !== k && x.type.toLowerCase() === type.toLowerCase())) { notify(`${lineName(i)[0].toUpperCase()}${lineName(i).slice(1)} already has ${type}. Change that one's m² instead.`, 'error'); el.value = pc.type; return; }
          change(p => { p.split[id] = pieces.map((x, j) => (j === k ? { ...x, type } : x)); }, `${lineName(i)}: ${pc.type || 'building type'} named ${type}`);
        } else {
          const m2 = Math.max(0, r2(parseFloat(el.value) || 0));
          if (m2 === r2(pc.m2)) return;
          change(p => { p.split[id] = pieces.map((x, j) => (j === k ? { ...x, m2 } : x)); }, `${lineName(i)} ${pc.type || 'building type'}: ${fmtNum(pc.m2)} to ${fmtNum(m2)} m²`);
        }
      });

      // The card sits at the top of the Shell Plan & Design page
      const host = $('design-workspace-content');
      if (host && !$('sp-streams')) {
        const card = document.createElement('section');
        card.id = 'sp-streams';
        card.className = 'dc-sec';
        host.prepend(card);
      }
      window.refreshAll = (orig => function () { const out = orig.apply(this, arguments); render(); return out; })(window.refreshAll);
      render();
    })();
