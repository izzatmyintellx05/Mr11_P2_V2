    // =========================================================================
    // STREAMS (Shell Plan): split each of BD's MR11 lines into streams
    // BD's line m² is an estimate. Shell Plan names the project's streams and gives each line its
    // actual m² in each stream (appState.streamPlan, see mr11-lines.js). Those m² are the actual
    // NCA: MR11, Production and Dispatch show one row per stream piece, and every change to the
    // total is logged as an NCA revision. A line not split yet counts at BD's estimate.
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
      // Every stream the project has: the ones Shell Plan named and the ones lines already use
      function streamNames() {
        const used = livePieceLines().map(p => p.stream);
        return [...new Set([...plan().names, ...used].map(n => String(n || '').trim()).filter(Boolean))].sort((a, b) => num(a) - num(b) || a.localeCompare(b));
      }
      const nextStreamName = () => `Stream ${Math.max(0, ...streamNames().map(num)) + 1}`;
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
        const names = streamNames();
        const estimate = liveEstimateTotal(), actual = liveLinesTotal();
        const diff = r2(actual - estimate);
        const splitCount = appState.mr11Lines.filter(lineIsSplit).length;
        const diffText = d => (Math.abs(d) < 0.005 ? 'same as BD\'s estimate' : `${d > 0 ? '+' : '−'}${fmtNum(Math.abs(d))} m² against BD's estimate`);
        box.innerHTML = `<div class="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div><h3 class="text-base font-bold text-slate-900">Streams and actual NCA</h3>
              <p class="text-xs text-slate-500">BD's line m² are estimates. Split each line into its streams: these m² are the actual NCA, and MR11, Production and Dispatch show one row per stream.</p></div>
            <span class="px-2.5 py-1 rounded-full text-xs font-bold ${splitCount === appState.mr11Lines.length ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-900 border border-amber-200'}">NCA ${fmtNum(actual)} m² · ${splitCount} of ${plural(appState.mr11Lines.length, 'line')} split</span>
          </div>
          ${window.ncaMismatchHtml ? window.ncaMismatchHtml() : ''}
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <span class="sf-line-k">Streams</span>
            ${names.length ? names.map(n => `<span class="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 font-semibold">${esc(n)}</span>`).join('') : '<span class="text-slate-500">None yet</span>'}
            ${editable ? `<button type="button" data-sp-act="name" class="sf-btn sf-btn-sm">Add ${esc(nextStreamName())}</button>` : ''}
          </div>
          <div class="sf-lc-list">${appState.mr11Lines.map((l, i) => {
            const split = lineIsSplit(l);
            const pieces = linePieces(l);
            const est = Number(l.m2) || 0, act = lineActual(l);
            const head = `<header class="sf-lc-h"><span class="sf-lc-no">Line ${i + 1}</span>
              <span class="sf-lc-sum">${esc([l.blocks, l.formwork].filter(Boolean).join(' · '))} · <span style="color:${PRODUCT_FONT[l.product] || 'inherit'}">${esc(l.product || '')}</span> · BD estimate ${fmtNum(est)} m²</span></header>`;
            if (!split) {
              return `<article class="sf-lc" data-sline="${esc(l.id)}" aria-label="MR11 line ${i + 1}">${head}
                <div class="flex flex-wrap items-center justify-between gap-2 text-xs"><span class="text-slate-600">Not split yet: counts at BD's estimate${l.stream ? ` under ${esc(l.stream)}` : ''}.</span>
                ${editable ? `<button type="button" data-sp-act="split" class="sf-btn sf-btn-sm sf-primary">Split into streams</button>` : ''}</div></article>`;
            }
            const rows = pieces.map((pc, k) => `<div class="flex flex-wrap items-center gap-2" data-piece-row="${k}">
                <select data-sp="stream" data-piece="${k}" aria-label="Stream of piece ${k + 1}, line ${i + 1}" class="px-2 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold" ${dis}>${[...new Set([...names, pc.stream])].map(n => `<option value="${esc(n)}" ${n === pc.stream ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
                <input data-sp="m2" data-piece="${k}" type="number" min="0" step="0.01" value="${r2(pc.m2)}" aria-label="Actual m² in ${esc(pc.stream)}, line ${i + 1}" class="w-32 px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono" ${dis}>
                <span class="text-slate-500">m²</span>
                ${editable && (k > 0 || pieces.length === 1) ? `<button type="button" data-sp-act="remove" data-piece="${k}" class="sf-btn sf-btn-sm" aria-label="Remove ${esc(pc.stream)} from line ${i + 1}">${pieces.length === 1 ? 'Undo split' : 'Remove'}</button>` : ''}
              </div>`).join('');
            return `<article class="sf-lc" data-sline="${esc(l.id)}" aria-label="MR11 line ${i + 1}">${head}
              <div class="space-y-2 text-xs">${rows}</div>
              <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                ${editable ? '<button type="button" data-sp-act="add" class="sf-btn sf-btn-sm">Add a stream to this line</button>' : '<span></span>'}
                <span class="font-semibold ${Math.abs(act - est) < 0.005 ? 'text-slate-600' : 'text-amber-800'}">Actual ${fmtNum(act)} m² · ${diffText(act - est)}</span>
              </div></article>`;
          }).join('')}</div>
          <p class="text-xs text-slate-600">Total actual ${fmtNum(actual)} m² · ${diffText(diff)}.</p>`;
        if (keep) {
          const back = box.querySelector(`[data-sline="${keep.line}"] [data-sp="${keep.sp}"][data-piece="${keep.piece}"]`);
          if (back) back.focus({ preventScroll: true });
        }
      }
      window.renderStreamPlan = render;

      // Apply a change: log it, log the NCA if its total moved, and work everything out again
      function change(mutate, what) {
        if (!guard(['SHELLPLAN', 'DESIGN'], 'split MR11 lines into streams')) { render(); return; }
        mutate(plan());
        // Lines BD has removed take their split with them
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
        if (act === 'name') { const name = nextStreamName(); change(p => { p.names = [...new Set([...p.names, name])]; }, `added ${name}`); return; }
        const id = b.closest('[data-sline]')?.dataset.sline;
        const i = appState.mr11Lines.findIndex(l => l.id === id);
        if (i < 0) return;
        const l = appState.mr11Lines[i];
        if (act === 'split') {
          // The first piece keeps the line's id, its stream (or the first stream) and BD's estimate
          const stream = String(l.stream || '').trim() || streamNames()[0] || 'Stream 1';
          change(p => { p.split[l.id] = [{ id: l.id, stream, m2: r2(Number(l.m2) || 0) }]; p.names = [...new Set([...p.names, stream])]; }, `split ${lineName(i)} into streams (${stream}: ${fmtNum(Number(l.m2) || 0)} m²)`);
        } else if (act === 'add') {
          const pieces = plan().split[l.id] || [];
          const free = streamNames().find(n => !pieces.some(pc => pc.stream === n)) || nextStreamName();
          change(p => { p.split[l.id] = [...pieces, { id: newPieceId(l.id), stream: free, m2: 0 }]; p.names = [...new Set([...p.names, free])]; }, `added ${free} to ${lineName(i)}`);
        } else if (act === 'remove') {
          const k = Number(b.dataset.piece);
          const pieces = plan().split[l.id] || [];
          const pc = pieces[k];
          if (!pc) return;
          // The first piece holds what departments entered for the line, so it goes only on its own (undoing the split)
          if (k === 0 && pieces.length > 1) { notify('The first stream of a line keeps what departments entered for it. Change its stream or m² instead.', 'error'); return; }
          change(p => { const rest = pieces.filter((_, j) => j !== k); if (rest.length) p.split[l.id] = rest; else delete p.split[l.id]; },
            pieces.length === 1 ? `undid the stream split of ${lineName(i)} (back to BD's estimate)` : `removed ${pc.stream} (${fmtNum(pc.m2)} m²) from ${lineName(i)}`);
        }
      });
      document.addEventListener('change', e => {
        const el = e.target;
        if (!el.closest || !el.closest('#sp-streams') || !el.dataset.sp) return;
        const id = el.closest('[data-sline]')?.dataset.sline;
        const i = appState.mr11Lines.findIndex(l => l.id === id);
        const pieces = plan().split[id];
        const k = Number(el.dataset.piece);
        if (i < 0 || !pieces || !pieces[k]) return;
        const pc = pieces[k];
        if (el.dataset.sp === 'stream') {
          const stream = el.value;
          if (stream === pc.stream) return;
          if (pieces.some((x, j) => j !== k && x.stream === stream)) { notify(`${lineName(i)[0].toUpperCase()}${lineName(i).slice(1)} already has ${stream}. Change that piece's m² instead.`, 'error'); el.value = pc.stream; return; }
          change(p => { p.split[id] = pieces.map((x, j) => (j === k ? { ...x, stream } : x)); }, `${lineName(i)}: ${pc.stream} changed to ${stream}`);
        } else {
          const m2 = Math.max(0, r2(parseFloat(el.value) || 0));
          if (m2 === r2(pc.m2)) return;
          change(p => { p.split[id] = pieces.map((x, j) => (j === k ? { ...x, m2 } : x)); }, `${lineName(i)} ${pc.stream}: ${fmtNum(pc.m2)} to ${fmtNum(m2)} m²`);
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
