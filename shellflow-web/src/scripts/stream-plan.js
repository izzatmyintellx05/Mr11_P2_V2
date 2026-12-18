    // =========================================================================
    // STREAMS AND BUILDING TYPES (Shell Plan), as in Phase 1 (Aiteswar, 18 Dec 2026)
    // Each tower / block on BD's lines is one stream (mr11-lines.js: lineStream). Shell Plan breaks a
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
      // Building types to pick from: the ones the project already uses, its shell plans' types and the usual ones
      function knownTypes() {
        const used = Object.values(plan().split).flat().map(typeOf);
        const plans = (appState.shellPlans || []).map(p => p.type);
        return [...new Set([...used, ...plans, 'Typical floor', 'Podium', 'Roof'].map(t => String(t || '').trim()).filter(Boolean))];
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
        const editable = can('SHELLPLAN', 'DESIGN');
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
        const lineHtml = ({ l, i }) => {
          const pieces = linePieces(l);
          const est = Number(l.m2) || 0, act = lineActual(l);
          const head = `<header class="sf-lc-h"><span class="sf-lc-no">Line ${i + 1}</span>
            <span class="sf-lc-sum">${esc(l.formwork || '')} · <span style="color:${PRODUCT_FONT[l.product] || 'inherit'}">${esc(l.product || '')}</span> · BD estimate ${fmtNum(est)} m²</span></header>`;
          if (!lineIsSplit(l)) {
            return `<article class="sf-lc" data-sline="${esc(l.id)}" aria-label="MR11 line ${i + 1}">${head}
              <div class="flex flex-wrap items-center justify-between gap-2 text-xs"><span class="text-slate-600">One row at BD's estimate.</span>
              ${editable ? '<button type="button" data-sp-act="split" class="sf-btn sf-btn-sm sf-primary">Break down by building type</button>' : ''}</div></article>`;
          }
          const rows = pieces.map((pc, k) => `<div class="flex flex-wrap items-center gap-2" data-piece-row="${k}">
              <input data-sp="type" data-piece="${k}" list="sp-type-list" maxlength="80" value="${esc(pc.type)}" placeholder="Building type, for example Floor 10-20" aria-label="Building type ${k + 1}, line ${i + 1}" class="w-64 px-2 py-1.5 border border-slate-300 rounded-lg ${pc.type ? '' : 'sf-lc-need'}" ${dis}>
              <input data-sp="m2" data-piece="${k}" type="number" min="0" step="0.01" value="${r2(pc.m2)}" aria-label="Actual m² of ${esc(pc.type || 'building type ' + (k + 1))}, line ${i + 1}" class="w-32 px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono" ${dis}>
              <span class="text-slate-500">m²</span>
              ${editable && (k > 0 || pieces.length === 1) ? `<button type="button" data-sp-act="remove" data-piece="${k}" class="sf-btn sf-btn-sm" aria-label="Remove ${esc(pc.type || 'this building type')} from line ${i + 1}">${pieces.length === 1 ? 'Undo breakdown' : 'Remove'}</button>` : ''}
            </div>`).join('');
          return `<article class="sf-lc" data-sline="${esc(l.id)}" aria-label="MR11 line ${i + 1}">${head}
            <div class="space-y-2 text-xs">${rows}</div>
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              ${editable ? '<button type="button" data-sp-act="add" class="sf-btn sf-btn-sm">Add a building type</button>' : '<span></span>'}
              <span class="font-semibold ${Math.abs(act - est) < 0.005 ? 'text-slate-600' : 'text-amber-800'}">Actual ${fmtNum(act)} m² · ${diffText(act - est)}</span>
            </div></article>`;
        };
        box.innerHTML = `<div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div><h3 class="text-base font-bold text-slate-900">Streams and building types</h3>
              <p class="text-xs text-slate-500">Each tower / block is one stream. Break a line down by building type (Typical floor, Floor 10-20 ...) where it is made in parts: those m² are the actual NCA, and MR11, Production and Dispatch show one row per building type.</p></div>
            <span class="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-50 text-slate-700 border border-slate-200">NCA ${fmtNum(actual)} m² · ${splitCount} of ${plural(appState.mr11Lines.length, 'line')} broken down</span>
          </div>
          ${window.ncaMismatchHtml ? window.ncaMismatchHtml() : ''}
          <datalist id="sp-type-list">${knownTypes().map(t => `<option value="${esc(t)}"></option>`).join('')}</datalist>
          ${order.map(s => {
            const g = groups.get(s);
            const m2 = g.lines.reduce((a, x) => a + lineActual(x.l), 0);
            return `<section class="sf-sp-stream" aria-label="${esc(s)}"><h4 class="sf-sp-stream-h"><span>${esc(s)}</span> ${esc(g.tower || 'No tower / block')}<span class="sf-sp-stream-m2">${fmtNum(m2)} m²</span></h4>
              <div class="sf-lc-list">${g.lines.map(lineHtml).join('')}</div></section>`;
          }).join('') || '<p class="text-xs text-slate-500">BD has not added any lines yet.</p>'}
          <p class="text-xs text-slate-600">Total actual ${fmtNum(actual)} m² · ${diffText(r2(actual - estimate))}.</p>`;
        if (keep) {
          const back = box.querySelector(`[data-sline="${keep.line}"] [data-sp="${keep.sp}"][data-piece="${keep.piece}"]`);
          if (back) back.focus({ preventScroll: true });
        }
      }
      window.renderStreamPlan = render;

      // Apply a change: log it, log the NCA if its total moved, and work everything out again
      function change(mutate, what) {
        if (!guard(['SHELLPLAN', 'DESIGN'], 'break MR11 lines down by building type')) { render(); return; }
        mutate(plan());
        // Lines BD has removed take their breakdown with them
        const live = new Set(appState.mr11Lines.map(l => l.id));
        Object.keys(plan().split).forEach(id => { if (!live.has(id)) delete plan().split[id]; });
        applied = true;
        logActivity(`Shell Plan: ${what}`);
        logNcaFromLines(`Shell Plan: ${what}`);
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
        const card = document.createElement('div');
        card.id = 'sp-streams';
        card.className = 'bg-white rounded-xl border border-slate-200 shadow-xs p-6 space-y-4';
        host.prepend(card);
      }
      window.refreshAll = (orig => function () { const out = orig.apply(this, arguments); render(); return out; })(window.refreshAll);
      render();
    })();
