    // =========================================================================
    // Tools for the department tables (Design, Planning, Production, Dispatch), the same drawer
    // as the Master Schedule's (Aiteswar, 15 Dec 2026): search, zoom, freeze the project column,
    // compact rows, sort by a column, show or hide columns, filters, saved views, export, copy,
    // print and full screen. Each table keeps its own settings in this browser. The tools only
    // change what is shown: typing in a cell saves exactly as before (dept-tables.js).
    // =========================================================================
    (function () {
      const api = window.sfDeptTables;
      if (!api) return;
      const ICON = LEDGER_ICONS;
      const BLANK = '(blank)';
      const ZOOM_MIN = 20, ZOOM_MAX = 135;
      const S = {};
      function st(id) {
        if (!S[id]) {
          S[id] = {
            zoom: loadPref(`dt.${id}.zoom`, 100),
            freeze: loadPref(`dt.${id}.freeze`, true),
            compact: loadPref(`dt.${id}.compact`, false),
            hidden: loadPref(`dt.${id}.hidden`, []),
            sort: loadPref(`dt.${id}.sort`, null),
            filters: {},
            openFilter: null,
            all: [], shown: [], cols: [], shownCols: [], defs: [], val: () => ''
          };
        }
        return S[id];
      }
      const sections = loadPref('dt.sections', { cols: false, filters: true });
      const save = (id, k) => savePref(`dt.${id}.${k}`, st(id)[k]);

      // ---- Columns: every day of the month hides and shows together ----
      const hideKey = c => (c.day ? 'day' : c.f || c.key || c.label);
      const hideLabel = c => (c.day ? 'Days of the month' : c.group ? `${c.group}: ${c.label}` : c.label);
      const sortKey = c => c.f || c.key || c.label;
      const shortLabel = l => String(l).replace(/\s*\(.*\)\s*$/, '').trim() || l;

      // ---- Filters: country, formwork and product, plus the table's dropdown columns ----
      function filterDefs(cols, val) {
        const base = [
          ['country', 'Country', r => String(r.country || '').trim()],
          ['formwork', 'Formwork type', r => r._line?.formwork || r.formworkSystem || ''],
          ['product', 'Product type', r => r._line?.product || r.product || '']
        ];
        const extra = cols.filter(c => (c.type === 'select' || c.suggest || c.filter) && c.f !== 'shipMode')
          .map(c => [`col:${sortKey(c)}`, shortLabel(c.label), r => String(val(c, r) ?? '').trim()]);
        return [...base, ...extra];
      }
      const pick = (s, get, r) => get(r) || BLANK;
      const activeFilters = s => Object.values(s.filters).filter(v => v && v.length).length;

      // Numbers sort as numbers, words as words; empty cells always go last
      function compare(a, b) {
        const na = typeof a === 'number' ? a : (/^-?\d+(\.\d+)?$/.test(String(a)) ? parseFloat(a) : null);
        const nb = typeof b === 'number' ? b : (/^-?\d+(\.\d+)?$/.test(String(b)) ? parseFloat(b) : null);
        if (na !== null && nb !== null) return na - nb;
        return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
      }
      const empty = v => v === '' || v === null || v === undefined;

      // ---- Called by dept-tables.js while it draws a table ----
      const tools = {
        shape(t, rows, cols, val, total) {
          const s = st(t.id);
          s.all = rows; s.cols = cols; s.val = val; s.total = total ?? rows.length;
          s.defs = filterDefs(cols, val);
          let out = rows.filter(r => s.defs.every(([k, , get]) => { const sel = s.filters[k]; return !sel || !sel.length || sel.includes(pick(s, get, r)); }));
          const by = s.sort && cols.find(c => sortKey(c) === s.sort.key);
          if (by) {
            const dir = s.sort.dir === 'desc' ? -1 : 1;
            out = out.map((r, i) => [r, i, val(by, r)]).sort((a, b) => {
              if (empty(a[2]) || empty(b[2])) return empty(a[2]) - empty(b[2]) || a[1] - b[1];
              return compare(a[2], b[2]) * dir || a[1] - b[1];
            }).map(x => x[0]);
          }
          const shownCols = cols.filter(c => c.stick || !s.hidden.includes(hideKey(c)));
          s.shown = out; s.shownCols = shownCols;
          return { rows: out, cols: shownCols };
        },
        sorted: id => { const s = st(id); return !!(s.sort && s.cols.some(c => sortKey(c) === s.sort.key)); },
        narrowed: id => activeFilters(st(id)) > 0,
        head(id, c) {
          if (!c.label) return '';
          const s = st(id);
          const on = s.sort && s.sort.key === sortKey(c);
          const icon = on ? (s.sort.dir === 'asc' ? ICON.up : ICON.down) : ICON.both;
          return `<button type="button" class="sf-th-btn${on ? ' is-sorted' : ''}" data-dts="${esc(sortKey(c))}" data-dt-id="${id}" title="Sort by ${esc(c.label)}" aria-label="Sort by ${esc(c.label)}${on ? (s.sort.dir === 'asc' ? ', now lowest first' : ', now highest first') : ''}"><span>${esc(c.label)}</span><span class="sf-sort">${icon}</span></button>`;
        },
        tableClass: id => { const s = st(id); return `${s.freeze ? '' : ' is-unfrozen'}${s.compact ? ' is-compact' : ''}`; },
        wrapStyle: id => { const z = st(id).zoom; return z === 100 ? '' : ` style="zoom:${z}%"`; },
        button: id => `<button type="button" class="sf-btn sf-btn-sm" data-dtools="toggle" data-dt-tools-btn aria-controls="dt-side" aria-pressed="${open}">Tools${activeFilters(st(id)) ? ` <span class="sf-dt-count">${activeFilters(st(id))}</span>` : ''}</button>`,
        after(id) { if (built === id && !side.hidden) renderPanel(id); }
      };
      window.sfDtTools = tools;

      // ---- The drawer: one, on the right edge, showing the tools of the table on screen ----
      const side = document.createElement('aside');
      side.id = 'dt-side';
      side.className = 'sf-mr11-side sf-dt-side';
      side.hidden = true;
      side.setAttribute('aria-label', 'Table tools');
      document.body.appendChild(side);
      let open = loadPref('dt.toolsOpen', false);
      let built = null;

      function current() {
        const signin = $('signin-screen');
        if (signin && !signin.classList.contains('hidden')) return null;
        return Object.keys(api.tables).find(id => api.tables[id].page === appState.activeTab && $(`lt-${id}`) && !$(`step-panel-${appState.activeTab}`)?.classList.contains('hidden')) || null;
      }
      function build(id) {
        const t = api.tables[id], s = st(id);
        side.innerHTML = `<button type="button" class="sf-rtools-tab" data-dtools="toggle" aria-controls="dt-side" aria-label="Show or hide the table tools"><span>Tools</span></button>
          <div class="sf-rtools-body">
            <div class="sf-side-top"><span>${esc(t.title.replace(/ master table$/, ''))} tools</span><button type="button" class="sf-pp-close" data-dtools="toggle" aria-label="Hide the tools" title="Hide tools">${ICON.x}</button></div>
            <div class="sf-ledger-tools text-xs space-y-2.5"><div class="sf-ledger-bar">
              <div class="sf-ledger-search"><input type="search" data-dt-q="${id}" value="${esc(api.view.q[id] || '')}" placeholder="Search project, number, short name, stream or building" aria-label="Search the ${esc(t.title)} table" autocomplete="off"></div>
              <div class="sf-seg" role="group" aria-label="Zoom">
                <button type="button" data-dtools="zoom" data-step="-5" aria-label="Zoom out">−</button>
                <button type="button" data-dtools="zoom" data-step="0" data-dt-zoom title="Back to 100%">${s.zoom}%</button>
                <button type="button" data-dtools="zoom" data-step="5" aria-label="Zoom in">+</button>
              </div>
              <button type="button" class="sf-btn sf-btn-sm" data-dtools="freeze" aria-pressed="${s.freeze}" title="Keep the project name on screen while scrolling sideways">Freeze project</button>
              <button type="button" class="sf-btn sf-btn-sm" data-dtools="compact" aria-pressed="${s.compact}" title="Fit more rows on screen">Compact rows</button>
              <details class="sf-menu"><summary class="sf-btn sf-btn-sm">Saved views</summary><div class="sf-menu-pop" data-dt-views></div></details>
              <details class="sf-menu"><summary class="sf-btn sf-btn-sm">Export &amp; print</summary><div class="sf-menu-pop">
                <button type="button" data-dtools="export">Export this view (.xlsx)</button>
                <button type="button" data-dtools="copy">Copy this view for Excel</button>
                <button type="button" data-dtools="print">Print this view (A4 landscape)</button>
              </div></details>
              <button type="button" class="sf-btn sf-btn-sm" data-dt-full="${id}">Full screen</button>
            </div></div>
            <div class="sf-dt-side-panel" data-dt-panel></div>
          </div>`;
        built = id;
        renderPanel(id);
      }

      // The parts that change as the table changes: what is shown, columns, filters, saved views
      function renderPanel(id) {
        const box = side.querySelector('[data-dt-panel]');
        if (!box) return;
        const s = st(id);
        const z = side.querySelector('[data-dt-zoom]');
        if (z) z.textContent = `${s.zoom}%`;
        side.querySelector('[data-dtools="freeze"]')?.setAttribute('aria-pressed', String(s.freeze));
        side.querySelector('[data-dtools="compact"]')?.setAttribute('aria-pressed', String(s.compact));
        const section = (sid, title, badge, body, action = '') => {
          const isOpen = sections[sid] !== false;
          return `<section class="sf-pp-sec"><div class="sf-pp-head"><button type="button" class="sf-pp-toggle" data-dtools="section" data-id="${sid}" aria-expanded="${isOpen}"><span class="sf-pp-chev">${ICON.chevron}</span><span class="sf-pp-title">${title}</span>${badge}</button>${action}</div>${isOpen ? `<div class="sf-pp-body">${body}</div>` : ''}</section>`;
        };
        const check = (attrs, on, text, count = '') => `<button type="button" class="sf-pp-value" role="checkbox" aria-checked="${on}" ${attrs}><span class="sf-pp-box">${on ? ICON.check : ''}</span><span class="sf-pp-text">${esc(text)}</span>${count !== '' ? `<em>${count}</em>` : ''}</button>`;

        // Columns
        const seen = new Map();
        s.cols.forEach(c => { if (!c.stick && c.label && !seen.has(hideKey(c))) seen.set(hideKey(c), hideLabel(c)); });
        const hiddenNow = [...seen.keys()].filter(k => s.hidden.includes(k)).length;
        const colsBody = `<div class="sf-pp-row"><span class="sf-pp-label">${seen.size - hiddenNow} of ${seen.size} shown</span><span><button type="button" class="sf-pp-link" data-dtools="cols" data-to="all">Show all</button><button type="button" class="sf-pp-link" data-dtools="cols" data-to="none">Hide all</button></span></div>
          <ul class="sf-dt-pp-list">${[...seen].map(([k, l]) => `<li>${check(`data-dtools="col" data-key="${esc(k)}"`, !s.hidden.includes(k), l)}</li>`).join('')}</ul>
          <p class="sf-pp-note">The project column always shows.</p>`;

        // Filters, with how many lines have each value
        const active = activeFilters(s);
        const filtersBody = s.defs.map(([k, label, get]) => {
          const counts = {};
          s.all.forEach(r => { const v = pick(s, get, r); counts[v] = (counts[v] || 0) + 1; });
          const values = Object.keys(counts).sort((a, b) => (a === BLANK) - (b === BLANK) || a.localeCompare(b));
          if (values.length < 2 && !(s.filters[k] || []).length) return '';
          const sel = s.filters[k] || [];
          const isOpen = s.openFilter === k;
          return `<div class="sf-pp-filter${isOpen ? ' is-open' : ''}"><button type="button" class="sf-pp-ftoggle" data-dtools="fopen" data-key="${esc(k)}" aria-expanded="${isOpen}"><span class="sf-pp-chev">${ICON.chevron}</span><span>${esc(label)}</span>${sel.length ? `<em class="sf-pp-badge">${sel.length}</em>` : ''}</button>
            ${isOpen ? `<ul class="sf-dt-pp-list">${values.map(v => `<li>${check(`data-dtools="fv" data-key="${esc(k)}" data-value="${esc(v)}"`, sel.includes(v), v, counts[v])}</li>`).join('')}</ul>` : ''}</div>`;
        }).join('') || '<p class="sf-pp-note">Nothing to filter by in this table yet.</p>';

        const lines = s.total ?? s.all.length, shownLines = s.shown.length;
        const changed = active || s.sort || s.hidden.length || (api.view.q[id] || '').trim();
        box.innerHTML = `<div class="sf-dt-side-sum"><span><b>Showing ${shownLines} of ${plural(lines, 'line')}</b>${s.sort ? ` · sorted by ${esc(shortLabel((s.cols.find(c => sortKey(c) === s.sort.key) || {}).label || s.sort.key))}` : ''}</span>${changed ? '<button type="button" class="sf-btn sf-btn-sm" data-dtools="reset">Clear all</button>' : ''}</div>
          ${section('filters', 'Filters', active ? `<em class="sf-pp-badge">${active}</em>` : '', filtersBody, active ? '<button type="button" class="sf-pp-link is-danger" data-dtools="fclear">Clear</button>' : '')}
          ${section('cols', 'Columns', hiddenNow ? `<em class="sf-pp-badge">${hiddenNow} hidden</em>` : '', colsBody)}`;
        renderViews(id);
        document.querySelectorAll('[data-dt-tools-btn]').forEach(b => b.setAttribute('aria-pressed', String(open)));
      }

      // ---- Saved views: per table, in this browser ----
      const readViews = id => loadPref(`dt.${id}.views`, []);
      const viewState = id => { const s = st(id); return { q: api.view.q[id] || '', filters: JSON.parse(JSON.stringify(s.filters)), hidden: [...s.hidden], sort: s.sort, freeze: s.freeze, compact: s.compact, zoom: s.zoom }; };
      function applyView(id, v) {
        const s = st(id);
        api.view.q[id] = v.q || '';
        s.filters = v.filters || {};
        s.hidden = v.hidden || [];
        s.sort = v.sort || null;
        s.freeze = v.freeze !== false;
        s.compact = !!v.compact;
        s.zoom = Number(v.zoom) || 100;
        ['hidden', 'sort', 'freeze', 'compact', 'zoom'].forEach(k => save(id, k));
        const q = side.querySelector('[data-dt-q]');
        if (q) q.value = api.view.q[id];
        api.redraw(id);
      }
      function renderViews(id) {
        const box = side.querySelector('[data-dt-views]');
        if (!box) return;
        const views = readViews(id);
        box.innerHTML = `${views.length ? views.map((v, i) => `<div class="sf-menu-row"><button type="button" data-dtools="view-apply" data-index="${i}">${esc(v.name)}</button><button type="button" class="sf-menu-del" data-dtools="view-delete" data-index="${i}" aria-label="Delete the view ${esc(v.name)}">${ICON.x}</button></div>`).join('') : '<p class="sf-menu-note">No saved views yet.</p>'}
          <button type="button" data-dtools="view-save">Save the current view…</button>
          <button type="button" data-dtools="reset">Back to the full table</button>`;
      }

      // ---- Export, copy and print exactly what is on screen ----
      function grid(id) {
        const s = st(id);
        const cols = s.shownCols.filter(c => c.label);
        const head = cols.map(c => (c.group ? `${c.group} ${c.label}` : c.label));
        const body = s.shown.map(r => cols.map(c => { const v = s.val(c, r); return empty(v) ? '' : v; }));
        const totals = cols.map((c, i) => (i === 0 ? 'Total' : c.sum ? s.shown.reduce((a, r) => a + (Number(s.val(c, r)) || 0), 0) : ''));
        return { head, body, totals, count: s.shown.length, title: api.tables[id].modes ? `${api.tables[id].title} (${api.view.mode})` : api.tables[id].title };
      }
      function exportView(id) {
        const go = () => {
          const { head, body, totals, count, title } = grid(id);
          const ws = XLSX.utils.aoa_to_sheet([head, ...body, totals]);
          ws['!cols'] = head.map(h => ({ wch: Math.min(40, Math.max(10, String(h).length + 2)) }));
          const wb = XLSX.utils.book_new();
          XLSX.utils.book_append_sheet(wb, ws, title.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
          XLSX.writeFile(wb, `${title.replace(/[^A-Za-z0-9]+/g, '_')}_view_${DEMO_TODAY}.xlsx`);
          logActivity(`Exported the ${title} view (${plural(count, 'line')})`);
          notify(`Exported ${plural(count, 'line')} with the columns on screen.`, 'success');
        };
        if (window.XLSX) { go(); return; }
        if (typeof loadXLSX !== 'function') { notify('The Excel tools could not load.', 'error'); return; }
        const slow = setTimeout(() => notify('Loading the Excel tools…', 'info'), 400);
        loadXLSX().then(go).catch(err => notify(err.message, 'error')).finally(() => clearTimeout(slow));
      }
      function copyView(id) {
        const { head, body, count } = grid(id);
        const tsv = [head, ...body].map(row => row.map(v => String(v).replace(/[\t\n]/g, ' ')).join('\t')).join('\n');
        const done = () => notify(`Copied ${plural(count, 'line')}. Paste into Excel.`, 'success');
        const fallback = () => { const ta = document.createElement('textarea'); ta.value = tsv; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch { notify('Copy is not available in this browser window.', 'error'); } ta.remove(); };
        if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(tsv).then(done, fallback); else fallback();
      }
      // Printing goes through a page of its own, so the site around the table never prints
      function printView(id) {
        const { head, body, totals, count, title } = grid(id);
        const cell = v => (typeof v === 'number' ? `<td class="n">${esc(fmtNum(v))}</td>` : `<td>${esc(v)}</td>`);
        const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
          @page { size: A4 landscape; margin: 10mm; } body { font: 8.5px Arial, sans-serif; color: #111; margin: 0; }
          h1 { font-size: 13px; margin: 0 0 2px; } p { margin: 0 0 8px; color: #555; }
          table { border-collapse: collapse; width: 100%; } th, td { border: 1px solid #bbb; padding: 2px 4px; text-align: left; vertical-align: top; }
          th { background: #eee; } td.n { text-align: right; white-space: nowrap; } tfoot td { font-weight: bold; background: #f4f4f4; }
          thead { display: table-header-group; } tr { break-inside: avoid; }</style></head><body>
          <h1>${esc(title)}</h1><p>${plural(count, 'line')} · printed ${esc(DEMO_TODAY)}</p>
          <table><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map(cell).join('')}</tr>`).join('')}</tbody><tfoot><tr>${totals.map(cell).join('')}</tr></tfoot></table></body></html>`;
        const frame = document.createElement('iframe');
        frame.setAttribute('aria-hidden', 'true');
        frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
        frame.onload = () => { frame.contentWindow.focus(); frame.contentWindow.print(); setTimeout(() => frame.remove(), 1000); };
        frame.srcdoc = html;
        document.body.appendChild(frame);
      }

      // ---- Where the drawer sits: on a department table's page, inside the table in full screen ----
      function place() {
        const id = current();
        const full = document.fullscreenElement;
        const card = id ? $(`lt-${id}`) : null;
        const inFull = !!(card && full === card);
        if (id && built !== id) build(id);
        const home = inFull ? card : document.body;
        if (side.parentNode !== home) home.appendChild(side);
        side.hidden = !id || (!!full && !inFull);
        side.classList.toggle('is-shut', !open);
        document.body.classList.toggle('sf-dtools-open', !side.hidden && open && !inFull);
        document.querySelectorAll('.sf-dt-card').forEach(c => c.classList.toggle('sf-has-tools', c === card && inFull && open));
        side.querySelectorAll('[data-dtools="toggle"]').forEach(b => b.setAttribute('aria-expanded', String(open)));
        document.querySelectorAll('[data-dt-tools-btn]').forEach(b => b.setAttribute('aria-pressed', String(open)));
      }

      document.addEventListener('click', e => {
        const sortBtn = e.target.closest && e.target.closest('[data-dts]');
        if (sortBtn) {
          const id = sortBtn.dataset.dtId, s = st(id), key = sortBtn.dataset.dts;
          // Lowest first, then highest first, then back to the table's own order
          s.sort = !s.sort || s.sort.key !== key ? { key, dir: 'asc' } : s.sort.dir === 'asc' ? { key, dir: 'desc' } : null;
          save(id, 'sort');
          api.redraw(id);
          document.querySelector(`#lt-${CSS.escape(id)} [data-dts="${CSS.escape(key)}"]`)?.focus();
          return;
        }
        const t = e.target.closest && e.target.closest('[data-dtools]');
        if (!t) return;
        const act = t.dataset.dtools;
        if (act === 'toggle') {
          open = !open;
          savePref('dt.toolsOpen', open);
          place();
          if (open) setTimeout(() => side.querySelector('[data-dt-q]')?.focus({ preventScroll: true }), 230);
          return;
        }
        const id = built;
        if (!id) return;
        const s = st(id);
        const menu = t.closest('details');
        if (menu && t.tagName !== 'SUMMARY') menu.removeAttribute('open');
        const redraw = () => api.redraw(id);
        switch (act) {
          case 'zoom': { const step = Number(t.dataset.step); s.zoom = step === 0 ? 100 : Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, s.zoom + step)); save(id, 'zoom'); redraw(); break; }
          case 'freeze': s.freeze = !s.freeze; save(id, 'freeze'); redraw(); break;
          case 'compact': s.compact = !s.compact; save(id, 'compact'); redraw(); break;
          case 'section': sections[t.dataset.id] = sections[t.dataset.id] === false; savePref('dt.sections', sections); renderPanel(id); break;
          case 'col': { const k = t.dataset.key; s.hidden = s.hidden.includes(k) ? s.hidden.filter(x => x !== k) : [...s.hidden, k]; save(id, 'hidden'); redraw(); break; }
          case 'cols': s.hidden = t.dataset.to === 'none' ? [...new Set(s.cols.filter(c => !c.stick && c.label).map(hideKey))] : []; save(id, 'hidden'); redraw(); break;
          case 'fopen': s.openFilter = s.openFilter === t.dataset.key ? null : t.dataset.key; renderPanel(id); break;
          case 'fv': { const k = t.dataset.key, v = t.dataset.value, sel = s.filters[k] || []; s.filters[k] = sel.includes(v) ? sel.filter(x => x !== v) : [...sel, v]; s.openFilter = k; redraw(); break; }
          case 'fclear': s.filters = {}; redraw(); break;
          case 'reset': applyView(id, { freeze: s.freeze, compact: s.compact, zoom: s.zoom }); break;
          case 'view-save':
            askModal({ title: 'Save this view', desc: 'Saves the search, filters, sort, columns, row spacing and zoom of this table under a name, in this browser.', label: 'View name', confirm: 'Save view', min: 2,
              onOk: name => { const views = readViews(id).filter(v => v.name !== name.trim()); views.push({ name: name.trim(), state: viewState(id) }); savePref(`dt.${id}.views`, views); renderViews(id); notify(`Saved the view "${name.trim()}".`, 'success'); } });
            break;
          case 'view-apply': { const v = readViews(id)[Number(t.dataset.index)]; if (v) { applyView(id, v.state); notify(`Showing the view "${v.name}".`, 'info'); } break; }
          case 'view-delete': { const views = readViews(id); const v = views.splice(Number(t.dataset.index), 1)[0]; savePref(`dt.${id}.views`, views); renderViews(id); if (v) notify(`Deleted the view "${v.name}".`, 'info'); break; }
          case 'export': exportView(id); break;
          case 'copy': copyView(id); break;
          case 'print': printView(id); break;
          default: break;
        }
      });

      document.addEventListener('fullscreenchange', place);
      const signin = $('signin-screen');
      if (signin) new MutationObserver(place).observe(signin, { attributes: true, attributeFilter: ['class'] });
      window.switchTab = (orig => function () { const out = orig.apply(this, arguments); place(); return out; })(window.switchTab);
      window.refreshAll = (orig => function () { const out = orig.apply(this, arguments); place(); return out; })(window.refreshAll);
      place();
    })();
