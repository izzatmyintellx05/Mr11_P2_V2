    // =========================================================================
    // DEPARTMENT LOG (page 22): every logged change, by department, by date, or
    // for the whole month. The hosted site reads the permanent record on the
    // server (/api/log); the single file shows the entries it holds itself.
    // =========================================================================
    (function () {
      const root = $('log-root');
      if (!root) return;
      const PAGE = 22;
      const SHOW = 300;
      const names = { ...ROLES, '': 'Not recorded' };
      const S = { view: 'dept', dept: 'ALL', date: DEMO_TODAY, month: DEMO_TODAY.slice(0, 7), q: '', limit: SHOW };
      // What was last loaded: one month at a time
      let data = { month: '', entries: [], more: false, first: '', error: '', loading: false };
      let asked = 0;

      const monthName = m => `${MONTH_SHORT[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
      const lastDay = m => new Date(Number(m.slice(0, 4)), Number(m.slice(5)), 0).getDate();
      const stepMonth = (m, by) => { const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + by, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
      const weekday = d => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short' });
      const dayName = d => `${weekday(d)} ${fmtDate(d)}`;

      // ---- Reading the log ----
      function ownEntries() {
        const back = Object.fromEntries(Object.entries(ROLES).map(([k, v]) => [v, k]));
        return appState.activity.map(e => ({ day: e.when.slice(0, 10), time: e.when.slice(11, 16), dept: e.dept || back[e.who] || '', who: e.who, project: e.project || '', what: e.what }));
      }
      async function load() {
        const month = S.month, turn = ++asked;
        const from = `${month}-01`, to = `${month}-${String(lastDay(month)).padStart(2, '0')}`;
        data = { ...data, loading: true, error: '' };
        if (data.month !== month) draw();
        try {
          let got;
          if (typeof window.mr11ReadLog === 'function') got = await window.mr11ReadLog(from, to);
          else { const all = ownEntries(); got = { entries: all.filter(e => e.day >= from && e.day <= to), more: false, first: all.reduce((a, e) => (!a || e.day < a ? e.day : a), '') }; }
          if (turn !== asked) return;
          data = { month, entries: got.entries, more: got.more, first: got.first, error: '', loading: false };
        } catch (err) {
          if (turn !== asked) return;
          data = { month, entries: [], more: false, first: data.first, error: err.message || 'The log could not be read.', loading: false };
        }
        draw();
      }

      // ---- What is on screen ----
      function searched() {
        const q = S.q.trim().toLowerCase();
        return q ? data.entries.filter(e => `${e.who} ${e.project} ${e.what} ${names[e.dept] || e.dept}`.toLowerCase().includes(q)) : data.entries;
      }
      // Every department always has a place; the last ones only when they have entries
      const deptsIn = list => [...DEPT_KEYS, ...['CEO', 'ADMIN', ''].filter(k => list.some(e => e.dept === k))];
      const onView = list => (S.view === 'dept' ? list.filter(e => S.dept === 'ALL' || e.dept === S.dept) : S.view === 'date' ? list.filter(e => e.day === S.date) : list);
      function groups(list, key, order) {
        const m = new Map();
        list.forEach(e => { if (!m.has(e[key])) m.set(e[key], []); m.get(e[key]).push(e); });
        return order ? order.filter(k => m.has(k)).map(k => [k, m.get(k)]) : [...m];
      }
      function table(list, grouped, title, withDept) {
        const shown = list.slice(0, S.limit), full = new Map(groups(list, grouped).map(([k, v]) => [k, v.length]));
        const order = grouped === 'dept' ? deptsIn(list) : null;
        const rows = groups(grouped === 'dept' ? order.flatMap(k => list.filter(e => e.dept === k)).slice(0, S.limit) : shown, grouped, order).map(([k, es]) => `
          <tbody><tr class="lg-group"><th scope="rowgroup" colspan="${withDept ? 5 : 4}">${esc(title(k))}<span>${plural(full.get(k), 'change')}</span></th></tr>
          ${es.map(e => `<tr><td class="lg-time">${esc(e.time)}</td>${withDept ? `<td class="whitespace-nowrap">${esc(names[e.dept] || e.dept)}</td>` : ''}<td class="lg-who">${esc(e.who)}</td><td class="lg-project">${esc(e.project) || '<span class="lg-none">–</span>'}</td><td class="lg-what">${esc(e.what)}</td></tr>`).join('')}</tbody>`).join('');
        return `<div class="overflow-x-auto"><table class="sf-table lg-table">
            <thead><tr><th scope="col">Time</th>${withDept ? '<th scope="col">Department</th>' : ''}<th scope="col">Person</th><th scope="col">Project</th><th scope="col">What changed</th></tr></thead>${rows}</table></div>
          ${list.length > S.limit ? `<div class="lg-more"><button type="button" class="sf-btn sf-btn-sm" data-lg-more>Show ${fmtNum(Math.min(SHOW, list.length - S.limit), 0)} more of ${fmtNum(list.length, 0)}</button></div>` : ''}`;
      }
      const none = text => `<p class="sf-empty">${esc(text)}</p>`;
      const nothing = S2 => (S.q.trim() ? `Nothing in the log matches "${S.q.trim()}" ${S2}.` : `No changes were logged ${S2}.`);

      function deptView(list) {
        const chip = (k, label, n) => `<button type="button" class="lg-dept" data-lg-dept="${k}" aria-pressed="${S.dept === k}">${esc(label)} <span>${fmtNum(n, 0)}</span></button>`;
        const chips = `<div class="lg-depts" role="group" aria-label="Department">${chip('ALL', 'All departments', list.length)}${deptsIn(list).map(k => chip(k, names[k], list.filter(e => e.dept === k).length)).join('')}</div>`;
        const mine = onView(list);
        const label = S.dept === 'ALL' ? 'All departments' : names[S.dept];
        return `${chips}<div class="sf-slab"><div class="sf-slab-head"><h2>${esc(label)}, ${esc(monthName(S.month))}</h2><span>${plural(mine.length, 'change')}</span></div>
          ${mine.length ? table(mine, 'day', dayName, S.dept === 'ALL') : none(nothing(`${S.dept === 'ALL' ? '' : `for ${label} `}in ${monthName(S.month)}`))}</div>`;
      }
      function dateView(list) {
        const mine = onView(list);
        return `<div class="sf-slab"><div class="sf-slab-head"><h2>${esc(dayName(S.date))}</h2><span>${plural(mine.length, 'change')}</span></div>
          ${mine.length ? table(mine, 'dept', k => names[k] || k, false) : none(nothing(`on ${dayName(S.date)}`))}</div>`;
      }
      // The whole month: one row per day with changes, one column per department
      function monthView(list) {
        const cols = deptsIn(list), days = groups(list, 'day');
        const count = (es, k) => es.reduce((n, e) => n + (e.dept === k ? 1 : 0), 0);
        const cell = (n, attrs, label) => `<td class="sf-num">${n ? `<button type="button" class="lg-cell" ${attrs} aria-label="${esc(label)}">${fmtNum(n, 0)}</button>` : '<span class="lg-none">–</span>'}</td>`;
        return `<div class="sf-slab"><div class="sf-slab-head"><h2>All departments, ${esc(monthName(S.month))}</h2><span>Number of changes. Click a number to read them</span></div>
          ${list.length ? `<div class="overflow-x-auto"><table class="sf-table lg-month">
            <thead><tr><th scope="col">Date</th>${cols.map(k => `<th scope="col" class="sf-num">${esc(names[k])}</th>`).join('')}<th scope="col" class="sf-num">Total</th></tr></thead>
            <tbody><tr class="lg-total"><th scope="row">Whole month</th>${cols.map(k => cell(count(list, k), `data-lg-dept="${k}"`, `${names[k]}, ${monthName(S.month)}: ${plural(count(list, k), 'change')}`)).join('')}${cell(list.length, 'data-lg-dept="ALL"', `All departments, ${monthName(S.month)}: ${plural(list.length, 'change')}`)}</tr>
            ${days.map(([d, es]) => `<tr><th scope="row">${esc(dayName(d))}</th>${cols.map(k => cell(count(es, k), `data-lg-day="${d}"`, `${names[k]}, ${dayName(d)}: ${plural(count(es, k), 'change')}`)).join('')}${cell(es.length, `data-lg-day="${d}"`, `${dayName(d)}: ${plural(es.length, 'change')}`)}</tr>`).join('')}</tbody>
          </table></div>` : none(nothing(`in ${monthName(S.month)}`))}</div>`;
      }

      root.innerHTML = `<div class="lg-bar">
          <div class="sf-seg" role="group" aria-label="View the log">
            <button type="button" data-lg-view="dept">By department</button><button type="button" data-lg-view="date">By date</button><button type="button" data-lg-view="month">Whole month</button>
          </div>
          <div class="lg-when"><button type="button" class="sf-btn sf-btn-sm" data-lg-step="-1">←</button><input type="month" id="lg-month" aria-label="Month"><input type="date" id="lg-date" aria-label="Date"><button type="button" class="sf-btn sf-btn-sm" data-lg-step="1">→</button></div>
          <input type="search" id="lg-search" class="lg-search" placeholder="Search person, project or change" aria-label="Search the log" autocomplete="off">
          <button type="button" class="sf-btn sf-btn-sm" data-lg-export>Export to Excel</button>
        </div><p class="lg-note" id="lg-note" role="status"></p><div id="lg-body" class="space-y-4"></div>`;

      function draw() {
        if (appState.activeTab !== PAGE) return;
        const byDate = S.view === 'date', unit = byDate ? 'day' : 'month';
        root.querySelectorAll('[data-lg-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lgView === S.view)));
        const m = $('lg-month'), d = $('lg-date');
        m.hidden = byDate; d.hidden = !byDate;
        m.max = DEMO_TODAY.slice(0, 7); d.max = DEMO_TODAY;
        if (m.value !== S.month) m.value = S.month;
        if (d.value !== S.date) d.value = S.date;
        root.querySelectorAll('[data-lg-step]').forEach(b => {
          const next = b.dataset.lgStep === '1';
          b.setAttribute('aria-label', `${next ? 'Next' : 'Previous'} ${unit}`);
          b.disabled = next && (byDate ? S.date >= DEMO_TODAY : S.month >= DEMO_TODAY.slice(0, 7));
        });
        $('lg-note').textContent = [data.first ? `The log starts on ${fmtDate(data.first)}.` : '', data.more ? 'This month has more changes than fit here, so only the newest 20,000 are listed.' : ''].filter(Boolean).join(' ');
        const body = $('lg-body');
        const ready = data.month === S.month && !data.error;
        root.querySelector('[data-lg-export]').disabled = !ready || !onView(searched()).length;
        if (data.month !== S.month) { body.innerHTML = '<div class="sf-slab"><p class="sf-empty">Loading the log…</p></div>'; return; }
        if (data.error) { body.innerHTML = `<div class="sf-slab"><p class="sf-empty">${esc(data.error)} <button type="button" class="sf-btn sf-btn-sm" data-lg-retry>Try again</button></p></div>`; return; }
        const list = searched();
        body.innerHTML = S.view === 'dept' ? deptView(list) : byDate ? dateView(list) : monthView(list);
      }
      function go(patch) {
        Object.assign(S, patch, { limit: SHOW });
        if (S.view === 'date') S.month = S.date.slice(0, 7);
        if (data.month !== S.month) load(); else draw();
      }

      // ---- Export: the changes on screen, and the month's count per day and department ----
      function exportLog() {
        const list = searched(), rows = onView(list);
        const write = () => {
          const wb = XLSX.utils.book_new();
          const add = (name, aoa, widths) => { const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = widths.map(wch => ({ wch })); XLSX.utils.book_append_sheet(wb, ws, name); };
          add('Log', [['Date', 'Time', 'Department', 'Person', 'Project', 'What changed'], ...rows.map(e => [e.day, e.time, names[e.dept] || e.dept, e.who, e.project, e.what])], [12, 8, 16, 24, 30, 90]);
          if (S.view === 'month') {
            const cols = deptsIn(list), line = es => [...cols.map(k => es.filter(e => e.dept === k).length), es.length];
            add('By day', [['Date', ...cols.map(k => names[k]), 'Total'], ...groups(list, 'day').map(([d, es]) => [d, ...line(es)]), ['Whole month', ...line(list)]], [14, ...cols.map(() => 13), 10]);
          }
          const part = S.view === 'date' ? S.date : `${S.month}${S.view === 'dept' && S.dept !== 'ALL' ? `_${names[S.dept].replace(/\s+/g, '_')}` : ''}`;
          XLSX.writeFile(wb, `MR11_Log_${part}.xlsx`);
          notify(`Exported ${plural(rows.length, 'change')}.`, 'success');
        };
        if (window.XLSX) { write(); return; }
        if (typeof loadXLSX !== 'function') { notify('The Excel tools could not load.', 'error'); return; }
        loadXLSX().then(write).catch(err => notify(err.message, 'error'));
      }

      root.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        const d = b.dataset;
        if (d.lgView) {
          // Moving to the date view from an older month opens that month's newest day with changes
          const date = d.lgView === 'date' && S.date.slice(0, 7) !== S.month ? (data.month === S.month && data.entries[0]?.day) || `${S.month}-01` : S.date;
          go({ view: d.lgView, date });
        } else if (d.lgStep) go(S.view === 'date' ? { date: addDays(S.date, Number(d.lgStep)) } : { month: stepMonth(S.month, Number(d.lgStep)) });
        else if (d.lgDept !== undefined) go({ view: 'dept', dept: d.lgDept });
        else if (d.lgDay) go({ view: 'date', date: d.lgDay });
        else if (d.lgMore !== undefined) { S.limit += SHOW; draw(); }
        else if (d.lgRetry !== undefined) load();
        else if (d.lgExport !== undefined) exportLog();
      });
      root.addEventListener('change', e => {
        if (e.target.id === 'lg-month') { const v = e.target.value; if (/^\d{4}-\d{2}$/.test(v) && v <= DEMO_TODAY.slice(0, 7)) go({ month: v }); else draw(); }
        if (e.target.id === 'lg-date') { const v = e.target.value; if (isDate(v) && v <= DEMO_TODAY) go({ date: v }); else draw(); }
      });
      root.addEventListener('input', e => { if (e.target.id === 'lg-search') { S.q = e.target.value; S.limit = SHOW; draw(); } });

      // Read again on opening the page, and when a new change arrives while it is open
      let seen = '';
      const newest = () => JSON.stringify([appState.activity[0], appState.updates[0]]);
      window.switchTab = (orig => function (tab) { const out = orig.apply(this, arguments); if (appState.activeTab === PAGE && tab === PAGE) { seen = newest(); load(); } return out; })(window.switchTab);
      window.refreshAll = (orig => function () { const out = orig.apply(this, arguments); if (appState.ready && appState.activeTab === PAGE && seen !== newest()) { seen = newest(); load(); } return out; })(window.refreshAll);
      if (typeof window.addEventListener === 'function') window.addEventListener('DOMContentLoaded', () => { if (appState.activeTab === PAGE) load(); });
    })();
