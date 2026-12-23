    // =========================================================================
    // Stock and movement (stakeholder meeting, 21 Dec 2026): each day, the daily and the running figures for
    // manufactured, dispatched and sailed, and where the stock is: in the warehouse (manufactured, not dispatched)
    // or at the port (an overseas line dispatched, not sailed). A local line goes from the warehouse straight
    // to site. Worked out from the Production and Dispatch sheets (dept-tables.js sfStock); nothing is typed here.
    // MFE has not confirmed these definitions yet: built so they can be changed.
    // The card sits under the Dispatch sheet and follows the sheet's month and the header's project scope.
    // =========================================================================
    (function () {
      const $s = id => document.getElementById(id);
      const n0 = v => Number(v) || 0;
      const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const view = { open: true };
      try { view.open = localStorage.getItem('sf.stockOpen') !== '0'; } catch {}

      function mount() {
        const sheet = $s('lt-lineDispatch');
        if (!sheet || $s('ds-stock')) return;
        const box = document.createElement('div');
        box.id = 'ds-stock';
        box.className = 'bg-white rounded-xl border border-slate-200 shadow-xs p-6 space-y-3';
        // Under the Containers card when it is there (dispatch-logs.js), else under the sheet
        ($s('dl-containers') || sheet).after(box);
      }
      const month = () => (window.sfDeptTables && window.sfDeptTables.view.month) || new Date().toISOString().slice(0, 7);
      // A date as yyyymmdd; a month figure with no day (dm202612) counts as the month's day 00, before its first day
      const isoOf = k => `${k.slice(0, 4)}-${k.slice(4, 6)}-${k.slice(6, 8)}`;

      // Every dated movement of one line: [{ kind, at: 'yyyymmdd', m2 }]
      function movesOf(l) {
        const S = window.sfStock;
        const out = [];
        Object.entries(S.entryOf(l, 'lineProduction')).forEach(([k, v]) => { if (/^d\d{8}$/.test(k) && n0(v)) out.push({ kind: 'made', at: k.slice(1), m2: n0(v) }); });
        Object.entries(S.entryOf(l, 'lineDispatch')).forEach(([k, v]) => {
          if (!n0(v)) return;
          if (/^d\d{8}$/.test(k)) out.push({ kind: 'sent', at: k.slice(1), m2: n0(v) });
          else if (/^dm\d{6}$/.test(k)) out.push({ kind: 'sent', at: `${k.slice(2)}00`, m2: n0(v) });
          else if (/^s\d{8}$/.test(k)) out.push({ kind: 'sailed', at: k.slice(1), m2: n0(v) });
        });
        return out;
      }

      function figures() {
        const S = window.sfStock;
        const lines = S.lines();
        const ym = month().replace('-', '');
        const [y, m] = month().split('-').map(Number);
        const count = new Date(y, m, 0).getDate();
        // Today by the same clock as the sheet's month (dept-tables.js thisMonth), so its days and these agree
        const t = new Date();
        const today = `${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, '0')}${String(t.getDate()).padStart(2, '0')}`;
        // The days shown: the whole month once it has ended, up to today in this month, none in a month still to come
        const last = `${ym}${String(count).padStart(2, '0')}` <= today ? count : ym === today.slice(0, 6) ? Number(today.slice(6)) : 0;
        const days = [`${ym}00`, ...Array.from({ length: last }, (_, i) => `${ym}${String(i + 1).padStart(2, '0')}`)];
        // Today's stock, then stepped back: the stock at the end of a day is today's less what moved after it
        const now = { warehouse: 0, port: 0 };
        const moves = [];
        lines.forEach(l => {
          now.warehouse += S.inWarehouse(l);
          now.port += S.atPort(l);
          const overseas = S.modeOf(l) === 'Overseas';
          movesOf(l).forEach(x => moves.push({ ...x, overseas }));
        });
        const after = (at, fn) => moves.filter(x => x.at > at && fn(x)).reduce((a, x) => a + x.m2, 0);
        const on = (at, kind) => moves.filter(x => x.at === at && x.kind === kind).reduce((a, x) => a + x.m2, 0);
        const run = { made: 0, sent: 0, sailed: 0 };
        const rows = days.map(at => {
          const d = { at, made: on(at, 'made'), sent: on(at, 'sent'), sailed: on(at, 'sailed') };
          Object.keys(run).forEach(k => { run[k] += d[k]; d[`${k}Run`] = run[k]; });
          // Warehouse goes up with manufactured and down with dispatched; port up with overseas dispatched, down with sailed
          d.warehouse = now.warehouse - after(at, x => x.kind === 'made') + after(at, x => x.kind === 'sent');
          d.port = now.port - after(at, x => x.kind === 'sent' && x.overseas) + after(at, x => x.kind === 'sailed');
          return d;
        }).filter(d => !d.at.endsWith('00') || d.sent);
        // Each project's stock today
        const byProject = new Map();
        lines.forEach(l => {
          const k = l.isLive ? 'LIVE' : l.key;
          const p = byProject.get(k) || { name: String(l.customerProject || '').trim(), made: 0, sent: 0, sailed: 0, warehouse: 0, port: 0, overseas: false };
          p.made += n0(l.producedM2);
          p.sent += n0(l.shippedM2);
          if (S.modeOf(l) === 'Overseas') { p.sailed += S.lineSailed(l); p.overseas = true; }
          p.warehouse += S.inWarehouse(l);
          p.port += S.atPort(l);
          byProject.set(k, p);
        });
        return { rows, now, last, projects: [...byProject.values()].filter(p => p.made || p.sent || p.sailed).sort((a, b) => (b.warehouse + b.port) - (a.warehouse + a.port)) };
      }

      const f = v => (Math.abs(v) < 0.005 ? '<span class="mf-muted">0</span>' : `<span class="${v < 0 ? 'ds-neg' : ''}">${fmtNum(v)}</span>`);
      const dayLabel = at => (at.endsWith('00') ? 'Month figure (no day)' : `${Number(at.slice(6))}-${MON[Number(at.slice(4, 6)) - 1]}-${at.slice(0, 4)}`);

      function render() {
        const box = $s('ds-stock');
        if (!box || !window.sfStock) return;
        const F = figures();
        const [y, m] = month().split('-').map(Number);
        const monthName = `${MON[m - 1]} ${y}`;
        const stat = (l, v, s) => `<div class="mf-stat"><span>${l}</span><strong class="${v < 0 ? 'ds-neg' : ''}">${fmtNum(v)} m²</strong><em>${s}</em></div>`;
        const neg = F.now.warehouse < 0 || F.now.port < 0 || F.rows.some(d => d.warehouse < -0.005 || d.port < -0.005) || F.projects.some(p => p.warehouse < -0.005 || p.port < -0.005);
        const th = (t, cls = '') => `<th class="${cls}">${t}</th>`;
        const dayTable = !F.rows.length ? `<p class="mf-note">${F.last ? `Nothing was manufactured, dispatched or sailed in ${monthName}.` : `${monthName} has not started yet.`}</p>`
          : `<div class="overflow-x-auto ds-wrap"><table class="mf-table ds-table"><thead>
              <tr>${th('', 'ds-day')}<th colspan="2" class="ds-g">Manufactured</th><th colspan="2" class="ds-g">Dispatched (left the warehouse)</th><th colspan="2" class="ds-g">Sailed (left the port)</th><th colspan="2" class="ds-g ds-stockh">Stock at end of day</th></tr>
              <tr>${th('Day', 'ds-day')}${['Day', 'Month to date', 'Day', 'Month to date', 'Day', 'Month to date'].map(t => th(t, 'mf-num')).join('')}${th('In warehouse', 'mf-num ds-stockh')}${th('At port', 'mf-num ds-stockh')}</tr></thead>
            <tbody>${F.rows.map(d => `<tr${d.at.endsWith('00') ? ' class="mf-sub"' : ''}><td class="ds-day">${dayLabel(d.at)}</td>${[d.made, d.madeRun, d.sent, d.sentRun, d.sailed, d.sailedRun].map((v, i) => `<td class="mf-num${i % 2 ? ' ds-run' : ''}">${f(v)}</td>`).join('')}<td class="mf-num ds-stockc">${f(d.warehouse)}</td><td class="mf-num ds-stockc">${f(d.port)}</td></tr>`).join('')}</tbody></table></div>`;
        const projTable = !F.projects.length ? '' : `<div class="overflow-x-auto"><table class="mf-table"><thead><tr>${th('Project')}${['Manufactured', 'Dispatched', 'Sailed', 'In warehouse', 'At port'].map(t => th(`${t} (m²)`, 'mf-num')).join('')}</tr></thead>
            <tbody>${F.projects.map(p => `<tr><td>${esc(p.name)}</td><td class="mf-num">${f(p.made)}</td><td class="mf-num">${f(p.sent)}</td><td class="mf-num">${p.overseas ? f(p.sailed) : '<span class="mf-muted">Local</span>'}</td><td class="mf-num">${f(p.warehouse)}</td><td class="mf-num">${p.overseas ? f(p.port) : '<span class="mf-muted">—</span>'}</td></tr>`).join('')}</tbody>
            <tfoot><tr><td>Total</td>${['made', 'sent', 'sailed', 'warehouse', 'port'].map(k => `<td class="mf-num">${fmtNum(F.projects.reduce((a, p) => a + p[k], 0))}</td>`).join('')}</tr></tfoot></table></div>`;
        box.innerHTML = `<div class="flex flex-wrap items-start justify-between gap-3">
            <div><h3 class="text-sm font-bold text-slate-900">Stock &amp; movement${window.tip ? tip('Worked out from the Production sheet (manufactured) and the Dispatch sheets (dispatched, and sailed on the Overseas sheet). In warehouse = manufactured minus dispatched. At port = overseas lines dispatched minus sailed; local lines go straight to site. Follows the month picked on the sheet above and the projects in the header.') : ''}</h3>
            <p class="text-xs text-slate-500">${monthName}: what was manufactured, dispatched and sailed each day, and where the stock is.</p></div>
            <button type="button" class="sf-btn sf-btn-sm" data-ds-toggle aria-expanded="${view.open}">${view.open ? 'Hide days' : 'Show days'}</button></div>
          <div class="mf-stats">${stat('In warehouse now', F.now.warehouse, 'Manufactured, not dispatched')}${stat('At port now', F.now.port, 'Dispatched overseas, not sailed')}${stat(`Sailed in ${monthName}`, F.rows.reduce((a, d) => a + d.sailed, 0), 'From the sailed days')}</div>
          ${neg ? '<p class="mf-note ds-warn" data-keep-text>A minus figure means more is entered at a later stage than at the one before it (for example more dispatched than manufactured). Check that line on the Production and Dispatch sheets.</p>' : ''}
          ${view.open ? dayTable : ''}
          ${projTable ? `<h4 class="text-xs font-bold text-slate-700 uppercase pt-1">By project, today</h4>${projTable}` : ''}`;
        if (typeof refreshIcons === 'function') refreshIcons();
      }

      function draw() {
        if (!appState.ready || appState.activeTab !== 7) return;
        try { mount(); render(); } catch (err) { console.error('[dispatch-stock]', err); }
      }
      window.refreshAll = (orig => function () { const out = orig.apply(this, arguments); draw(); return out; })(window.refreshAll);
      window.switchTab = (orig => function () { const out = orig.apply(this, arguments); draw(); return out; })(window.switchTab);
      // The sheet's month picker and its switches redraw only the sheet, so this card follows them here
      document.addEventListener('change', e => { if (e.target.closest && e.target.closest('[data-dt-month]')) draw(); });
      // Leaving a sheet cell redraws the sheet's totals; the card follows
      document.addEventListener('focusout', e => { if (e.target.closest && e.target.closest('#lt-lineDispatch, #lt-lineProduction')) setTimeout(draw, 0); });
      document.addEventListener('click', e => {
        const t = e.target.closest && e.target.closest('[data-ds-toggle]');
        if (!t) return;
        view.open = !view.open;
        try { localStorage.setItem('sf.stockOpen', view.open ? '1' : '0'); } catch {}
        render();
      });
      mount();
      draw();
    })();
