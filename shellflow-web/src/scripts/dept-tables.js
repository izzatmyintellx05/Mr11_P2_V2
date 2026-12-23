    // =========================================================================
    // Planning, Production and Dispatch work as one sheet each, with the columns of the
    // department workbooks (planning.xlsx, production.xlsx, dispatchlocal.xlsx, dispatchoversea.xlsx):
    // every project's MR11 lines, typed into straight away. Each change saves to that
    // project's own record, and MR11 reads it from there. Logistics has two sheets, Local
    // projects and Overseas projects. The forms for the project you are on are folded below.
    // =========================================================================
    (function () {
      const COUNTRY_LOCAL = /malaysia|^my$/i;
      const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const num = v => (v === null || v === undefined || v === '' ? '' : fmtNum(v));
      const n0 = v => Number(v) || 0;
      const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
      const view = { month: thisMonth(), q: { planning: '', lineProduction: '', lineDispatch: '' }, mode: 'Local' };
      // Dispatch shows Local, Overseas or All (both sheets, one under the other). The switch sits in the page's
      // Ongoing / Past / All bar (dispatch-logs.js puts it there, 23 Dec 2026)
      const MODES = ['Local', 'Overseas', 'All'];
      try { const m = localStorage.getItem('sf.dispatchMode'); view.mode = MODES.includes(m) ? m : 'Local'; } catch {}
      // Overseas sheet: which day columns are typed into, dispatched (left the warehouse) or sailed (left the port)
      view.days = 'dispatched';
      try { view.days = localStorage.getItem('sf.dispatchDays') === 'sailed' ? 'sailed' : 'dispatched'; } catch {}
      view.desMonths = 3;
      try { view.desMonths = Number(localStorage.getItem('mf.desMonths')) === 1 ? 1 : 3; } catch {}
      // The days of the month shown, as field names d20261201 ..
      const daysOf = month => {
        const [y, m] = month.split('-').map(Number);
        const count = new Date(y, m, 0).getDate();
        return Array.from({ length: count }, (_, i) => ({ f: `d${y}${String(m).padStart(2, '0')}${String(i + 1).padStart(2, '0')}`, label: `${i + 1}-${MON[m - 1]}-${y}`, iso: `${month}-${String(i + 1).padStart(2, '0')}` }));
      };
      // The five months up to the one shown, as field names np202608 ..
      const monthsBack = (month, count) => {
        const [y, m] = month.split('-').map(Number);
        return Array.from({ length: count }, (_, i) => { const d = new Date(y, m - 1 - (count - 1 - i), 1); return { ym: `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`, mon: d.getMonth() === 8 ? 'Sept' : MON[d.getMonth()] }; });
      };

      // ---- Whose figure is it: the project you are on keeps its own; the others come from the server ----
      const lineIdOf = r => r._line && r._line.id;
      function ownOf(r, key, f) {
        const id = lineIdOf(r);
        if (!id) return undefined;
        const store = r.isLive ? appState[key] : (typeof window.mr11TrackOf === 'function' ? window.mr11TrackOf(r.key, key) : {});
        const v = store?.[id]?.[f];
        return v === undefined || v === null || v === '' ? undefined : v;
      }
      const entryOf = (r, key) => (r.isLive ? appState[key] : (typeof window.mr11TrackOf === 'function' ? window.mr11TrackOf(r.key, key) : {}))?.[lineIdOf(r)] || {};
      const modeOf = r => ownOf(r, 'lineDispatch', 'shipMode') || (COUNTRY_LOCAL.test(String(r.country || '').trim()) ? 'Local' : 'Overseas');
      const monthSum = (r, key, month) => { const e = entryOf(r, key); return daysOf(month).reduce((a, d) => a + n0(e[d.f]), 0); };
      // Sailed day columns are s20261201 .., beside dispatched's d20261201 .. (stakeholder meeting, 21 Dec 2026)
      const sailField = f => `s${f.slice(1)}`;
      const sailedMonth = (r, month) => { const e = entryOf(r, 'lineDispatch'); return daysOf(month).reduce((a, d) => a + n0(e[sailField(d.f)]), 0); };
      // Dispatched in a month: its day columns plus a month figure typed before the Overseas sheet had day columns
      const dispatchedMonth = (r, month) => monthSum(r, 'lineDispatch', month) + n0(entryOf(r, 'lineDispatch')[`dm${month.replace('-', '')}`]);
      // One MR11 line's m² in one month, from the sheets (CEO hub, 22 Dec 2026): dispatched = Dispatch's day columns
      // plus a figure typed for the whole month (Overseas); manufactured = Production's day columns; processed =
      // Planning's month figure. Works for every project's lines, not only the one open
      window.sfLineMonth = (r, what, month) => {
        if (!r || !r._line || !(r.isLive || r._otherProject) || !/^\d{4}-\d{2}$/.test(month || '')) return 0;
        const ym = month.replace('-', '');
        if (what === 'processed') return n0(entryOf(r, 'lineProduction')[`pm${ym}`]);
        if (what === 'sailed') return sailedMonth(r, month);
        const key = what === 'dispatched' ? 'lineDispatch' : what === 'manufactured' ? 'lineProduction' : '';
        if (!key) return 0;
        return monthSum(r, key, month) + (key === 'lineDispatch' ? n0(entryOf(r, key)[`dm${ym}`]) : 0);
      };
      const ETD_FIELDS = ['etd7', 'etd6', 'etd5', 'etd4', 'etd3', 'etd2', 'etd1', 'etaPol', 'etd'];

      // ---- Every line carries its own figures, also another project's edited from here ----
      function overlay(r) {
        if (!r || !r._line || !(r.isLive || r._otherProject)) return r;
        const o = (k, f) => ownOf(r, k, f);
        const x = { ...r };
        if (o('lineProduction', 'processedM2') !== undefined) x._ownProcessed = o('lineProduction', 'processedM2');
        if (o('lineProduction', 'processedDate') !== undefined) x.processedDate = o('lineProduction', 'processedDate');
        if (o('lineProduction', 'producedM2') !== undefined) x.producedM2 = o('lineProduction', 'producedM2');
        if (o('lineProduction', 'producedDate') !== undefined) x.producedDate = o('lineProduction', 'producedDate');
        if (o('lineDispatch', 'shippedM2') !== undefined) { x.shippedM2 = o('lineDispatch', 'shippedM2'); x.pendingM2 = Math.max(0, (x.ncaQty || 0) - x.shippedM2); }
        if (o('lineDispatch', 'dispatchDate') !== undefined) x.dispatchDate = o('lineDispatch', 'dispatchDate');
        const etd = ETD_FIELDS.map(f => o('lineDispatch', f)).find(v => v !== undefined);
        if (etd !== undefined) x.etd = etd;
        if (o('lineDispatch', 'atd') !== undefined) x.atd = o('lineDispatch', 'atd');
        if (o('lineDispatch', 'sailedM2') !== undefined) x._ownSailed = o('lineDispatch', 'sailedM2');
        if (o('lineDispatch', 'incoterms') !== undefined) x.incoterms = o('lineDispatch', 'incoterms');
        return x;
      }
      window.mr11Lines = (orig => function () { return orig.apply(this, arguments).map(overlay); })(window.mr11Lines);
      window.sailedOf = (orig => r => (r && r._ownSailed !== undefined ? r._ownSailed : orig(r)))(window.sailedOf);
      // One line's sailed m²: its own figure, else its share of the project's
      const lineSailed = r => (r._ownSailed !== undefined ? n0(r._ownSailed) : n0(sailedOf(r)) * (r._line ? n0(r._share ?? 1) : 1));

      // ---- Where the stock is (stakeholder meeting, 21 Dec 2026): manufactured goods wait in the warehouse until
      // dispatched; an overseas line's dispatched goods wait at the port until they sail. A local line goes from the
      // warehouse straight to site, so it is never at the port. A minus figure means the sheets disagree ----
      const inWarehouse = r => Math.round((n0(r.producedM2) - n0(r.shippedM2)) * 100) / 100;
      const atPort = r => (modeOf(r) === 'Overseas' ? Math.round((n0(r.shippedM2) - lineSailed(r)) * 100) / 100 : 0);

      // ---- The workbook columns ----
      // type: show (worked out), number, date, text, select; first: only on a project's first line
      // everyLine: show the short name on every line, not only a project's first (Production asked for
      // this; Planning shows it the same way)
      // shortEdit: Planning changes the short name right in the sheet, like any other cell. It is one
      // name for the whole project, so short-names.js saves it (not this sheet's own save)
      function identity(key, remarks, everyLine = false, shortEdit = false) {
        const other = key === 'lineProduction' ? null : 'lineProduction';
        return [
          { label: 'Project Shortname', type: 'show', text: true, first: !everyLine, stick: true, shortEdit, value: r => r.shortName || '' },
          { label: 'Project Name', type: 'show', text: true, first: true, wide: true, value: r => r.customerProject.trim() },
          { label: 'Stream', type: 'show', text: true, value: r => [r._line.stream, r._line.buildingType].filter(Boolean).join(' · ') },
          { label: 'Building Name', type: 'show', text: true, value: r => r._line.blocks || '' },
          { f: 'bType', label: 'Building Type', type: 'text', def: r => (other ? ownOf(r, other, 'bType') : '') || r._bType || '' },
          { f: 'track', label: 'Output Tracking', type: 'select', options: ['Normal', 'Spec', 'Refurbished'], def: r => (other ? ownOf(r, other, 'track') : '') || '' },
          { label: 'Product type', type: 'show', text: true, value: r => r._line.product || r.product || '' },
          { label: 'Formwork Type', type: 'show', text: true, value: r => r._line.formwork || r.formworkSystem || '' },
          { label: 'Total Area (m²)', key: 'Total Area m2', type: 'show', value: r => r.ncaQty, sum: true },
          typeof remarks === 'object' ? remarks : { f: key === 'lineProduction' ? 'prodRemarks' : 'dispRemarks', label: 'Remarks', type: 'text' }
        ];
      }
      function productionCols() {
        const days = daysOf(view.month);
        const back = monthsBack(view.month, 5);
        return [...identity('lineProduction', undefined, true),
          { label: 'Grand Total (m²)', key: 'Grand Total M2', type: 'show', value: r => r.ncaQty, sum: true },
          { f: 'producedM2', label: 'Cumulative Manufactured (Project, m²)', type: 'number', def: r => r.producedM2, sum: true },
          { label: 'Current Manufactured (Month, m²)', key: 'Current Produced (Month)', type: 'show', value: r => monthSum(r, 'lineProduction', view.month), sum: true },
          ...days.map(d => ({ f: d.f, label: d.label, type: 'number', day: true, sum: true })),
          ...back.map(b => ({ f: `np${b.ym}`, label: `(${b.mon}) Not Manufactured (m²)`, type: 'number', sum: true })),
          { label: 'Total Not Manufactured (m²)', key: 'Total not Produced', type: 'show', value: r => back.reduce((a, b) => a + n0(ownOf(r, 'lineProduction', `np${b.ym}`)), 0), sum: true },
          { f: 'npReason', label: 'Reason (Not Manufactured)', type: 'text' }
        ];
      }
      const modeCol = { f: 'shipMode', label: 'Local / Overseas', type: 'select', options: ['Local', 'Overseas'], def: r => modeOf(r) };
      function localCols() {
        return [...identity('lineDispatch'),
          { label: 'Manufactured Total (m²)', key: 'Produced Total M2', type: 'show', value: r => r.producedM2, sum: true },
          warehouseCol,
          { f: 'shippedM2', label: 'Cumulative Dispatched (Project, m²)', type: 'number', def: r => r.shippedM2, sum: true },
          { label: 'Dispatched Previous Months (m²)', key: 'Dispatched Previous Months', type: 'show', value: r => Math.max(0, n0(r.shippedM2) - monthSum(r, 'lineDispatch', view.month)), sum: true },
          { label: 'Current Dispatched (Month, m²)', key: 'Current Dispatched (Month)', type: 'show', value: r => monthSum(r, 'lineDispatch', view.month), sum: true },
          ...daysOf(view.month).map(d => ({ f: d.f, label: d.label, type: 'number', day: true, sum: true })),
          modeCol];
      }
      // A line's containers (dispatch-logs.js keeps them in appState.containers, linked by project and line)
      const projIdOf = r => (r.isLive ? (window.MR11_ACTIVE_PROJECT || 'P1') : String(r.key || ''));
      const ctrOf = r => (appState.containers || []).filter(c => c.line && c.project === projIdOf(r) && c.line === lineIdOf(r));
      const ctrCount = (r, size) => { const list = ctrOf(r); return list.length ? list.filter(c => c.size === size).length : n0(ownOf(r, 'lineDispatch', size === '40ft' ? 'ctr40' : 'ctr20')); };
      const warehouseCol = { label: 'In Warehouse (m²)', key: 'In Warehouse', type: 'show', value: inWarehouse, sum: true };
      // Overseas lines are dispatched and sailed by the day. One set of day columns shows at a time (the
      // Dispatched / Sailed switch), each beside its own totals. A month figure typed before the day columns
      // came (dm202612 ..) still counts in the month and the cumulative
      function overseasCols() {
        const days = daysOf(view.month);
        // Overseas goods always go by container, so these days are filled from the Containers card (dispatch-logs.js) and not typed
        const dayCols = kind => (view.days !== kind ? [] : days.map(d => ({ f: kind === 'sailed' ? sailField(d.f) : d.f, label: d.label, type: 'number', day: true, sday: kind === 'sailed', oday: true, can: () => false, sum: true })));
        return [...identity('lineDispatch'),
          { label: 'Grand Total (m²)', key: 'Grand Total M2', type: 'show', value: r => r.ncaQty, sum: true },
          { label: 'Manufactured Total (m²)', key: 'Produced Total M2', type: 'show', value: r => r.producedM2, sum: true },
          warehouseCol,
          { f: 'shippedM2', label: 'Cumulative Dispatched (Project, m²)', type: 'number', def: r => r.shippedM2, sum: true },
          { label: 'Dispatched Previous Months (m²)', key: 'Dispatched Previous Months', type: 'show', value: r => Math.max(0, n0(r.shippedM2) - dispatchedMonth(r, view.month)), sum: true },
          { label: 'Current Dispatched (Month, m²)', key: 'Current Dispatched (Month)', type: 'show', value: r => dispatchedMonth(r, view.month), sum: true },
          ...dayCols('dispatched'),
          { label: 'At Port (m²)', key: 'At Port', type: 'show', value: atPort, sum: true },
          { f: 'scpValue', label: 'SCP Value MYR', type: 'number', sum: true },
          { f: 'pod', label: 'POD', type: 'text', def: r => ctrOf(r).map(c => c.pod).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ') },
          { f: 'portPct', label: 'Delivery to Port (%)', type: 'number' },
          { f: 'etaPol', label: 'ETA POL', type: 'date' },
          ...['', ' 2', ' 3', ' 4', ' 5', ' 6', ' 7'].map((s, i) => ({ f: `etd${i + 1}`, label: `Rev${s} ETD`, type: 'date' })),
          { f: 'atd', label: 'ATD', type: 'date', def: r => (/^\d{4}-/.test(r.atd || '') ? r.atd : '') },
          { f: 'sailedM2', label: 'Formwork Quantity Sailed (m²)', type: 'number', def: r => lineSailed(r), sum: true },
          { label: 'Current Sailed (Month, m²)', key: 'Current Sailed (Month)', type: 'show', value: r => sailedMonth(r, view.month), sum: true },
          ...dayCols('sailed'),
          { f: 'scpSailed', label: 'SCP Value Sailed MYR', type: 'number', sum: true },
          { f: 'incoterms', label: 'Incoterms', type: 'text', def: r => r.incoterms || '' },
          // Counted from the line's containers; a count typed before the Containers card was linked still shows where there are none
          { label: '40ft/ctr', key: 'ctr40', type: 'show', value: r => ctrCount(r, '40ft'), sum: true },
          { label: '20ft/ctr', key: 'ctr20', type: 'show', value: r => ctrCount(r, '20ft'), sum: true },
          { f: 'vessel', label: 'Feeder Vessel / Mother Vessel', type: 'text', def: r => ctrOf(r).map(c => c.vessel).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ') },
          { f: 'totalCost', label: 'Total Cost', type: 'number', sum: true },
          { label: 'Cost per m²', key: 'Per M2', type: 'show', value: r => { const s = lineSailed(r); const c = n0(ownOf(r, 'lineDispatch', 'totalCost')); return s > 0 && c > 0 ? c / s : ''; } },
          modeCol];
      }
      // planning.xlsx: processed m² by month, pack / stock split, order status and not-processed months
      const ORDER_STATUS = ["Haven't Start", 'Pending', 'On Hold', 'Completed'];
      const OUTSTANDING = [['osNew', 'N.Stock'], ['osUsed', 'U.Stock'], ['osSpec', 'Spec'], ['osMakeNew', 'Make New']];
      // Design keys these in on its card and BD the PIC (Rashid, 16 Dec 2026). What Planning typed here
      // before still shows while Design has entered nothing
      const fromDesign = (label, id, old) => ({ label, type: 'show', text: true, value: r => formValue(r, id) || (old && ownOf(r, 'lineProduction', old)) || '' });
      function planningCols() {
        const back = monthsBack(view.month, 5);
        const pm = `pm${view.month.replace('-', '')}`;
        return [
          { label: 'Project No.', type: 'show', text: true, value: r => (window.mr11LineNo ? mr11LineNo(r) : r.projectNo) || '' },
          ...identity('lineProduction', fromDesign('Remarks (from Design)', 'des-remarks', 'planRemarks'), true, true),
          { f: 'designQty', label: 'Design Quantity Ordered (m²)', type: 'number', def: r => r.designFinal || r.ncaQty, sum: true },
          { f: 'processedM2', label: 'Cumulative Processed (Project, m²)', type: 'number', def: r => processedOf(r), sum: true },
          { f: pm, label: 'Current Processed (Month, m²)', type: 'number', sum: true },
          { f: 'pack', label: 'Pack', group: 'Dispatch', type: 'number', sum: true },
          { f: 'notPack', label: 'Not Pack', group: 'Dispatch', type: 'number', sum: true },
          ...OUTSTANDING.map(([f, label]) => ({ f, label, group: 'Outstanding (Integer)', type: 'number', int: true, sum: true })),
          { label: 'Total Outstanding (Integer)', type: 'show', value: r => OUTSTANDING.reduce((a, [f]) => a + n0(ownOf(r, 'lineProduction', f)), 0), sum: true },
          { f: 'closingDate', label: 'Closing Date', type: 'date' },
          { f: 'orderStatus', label: "Order Status (Haven't Start, Pending, On Hold, Completed)", type: 'select', options: ORDER_STATUS },
          { label: 'PIC (from BD)', type: 'show', text: true, value: r => r.pic || '' },
          fromDesign('Accessories (from Design)', 'des-acc-remarks', 'accRemarks'),
          fromDesign('Holing (from Design)', 'des-holing-remarks', 'holeRemarks'),
          fromDesign('Holing completed (from Design)', 'des-holing-date'),
          ...back.map(b => ({ f: `nproc${b.ym}`, label: `(${b.mon}) Not Processed (cumulative, m²)`, type: 'number', sum: true })),
          { label: 'Total Not Processed (m²)', key: 'Total Not Processed', type: 'show', value: r => back.reduce((a, b) => a + n0(ownOf(r, 'lineProduction', `nproc${b.ym}`)), 0), sum: true },
          { f: 'nprocReason', label: 'Reason (Not Processed)', type: 'text' }
        ];
      }
      // ---- Design & Shell Plan master table: one row per project, typed into like the other sheets ----
      // (Aiteswar, 10 Dec 2026). Shell Plan and Design status save to that project's own Design form,
      // the same fields as its card; "Open card" opens the rest of the card as a pop-up (design-card.js).
      const PRIORITY_ORDER = { High: 0, Medium: 1, Low: 2 };
      const DESIGN_STATUS = ['To Start', 'Ongoing', 'Completed', 'On Hold'];
      const shellOptions = () => [...((($('sp-rev-select') || {}).options) || [])].map(o => o.value);
      const designMonths = () => {
        const start = Math.max(0, MONTH_KEYS.indexOf(DEMO_TODAY.slice(0, 7)));
        return Array.from({ length: view.desMonths }, (_, i) => start + i).filter(i => i < MONTH_KEYS.length);
      };
      function designRows() {
        const past = window.mfIsPast || (() => false);
        return allMr11Rows().filter(r => !past(r))
          .sort((a, b) => (PRIORITY_ORDER[a.priority] ?? 3) - (PRIORITY_ORDER[b.priority] ?? 3) || String(a.customerProject).localeCompare(String(b.customerProject)));
      }
      // A project's Design form: the open one is on the page, another one's comes from the server
      const designForm = r => (r.isLive ? null : (typeof window.mr11DesignOf === 'function' ? window.mr11DesignOf(r.key) : {}));
      const formValue = (r, id) => (r.isLive ? (($(id) || {}).value || '') : (designForm(r)[id] || ''));
      // Only the projects with their own record can be changed here (the sample rows cannot)
      const designEditable = r => !!(r.isLive || r._otherProject);
      function designCols() {
        return [
          { label: 'Priority (BD)', type: 'show', text: true, filter: true, value: r => r.priority || 'Not set' },
          { label: 'Project', type: 'show', stick: true, wide: true, html: r => `<strong>${esc(r.customerProject.trim())}</strong>${r.shortName ? ` <span class="sf-dt-muted">${esc(r.shortName)}</span>` : ''}`, text: true, value: r => r.customerProject.trim() },
          { label: 'Formwork', type: 'show', text: true, value: r => r.formworkSystem || '' },
          { label: 'NCA m²', type: 'show', value: r => r.ncaQty, sum: true },
          { f: 'sp-rev-select', label: 'Shell Plan', type: 'select', options: shellOptions, get: r => r.shellStatus || '', can: designEditable },
          { f: 'sp-due-date', label: 'To be approved on', type: 'date', get: r => formValue(r, 'sp-due-date'), can: designEditable },
          { f: 'sp-act-date', label: 'Approved on', type: 'date', get: r => formValue(r, 'sp-act-date'), can: designEditable },
          { f: 'sp-ho-date', label: 'Model shared to head office', type: 'date', get: r => formValue(r, 'sp-ho-date'), can: designEditable },
          { f: 'des-status', label: 'Design', type: 'select', options: DESIGN_STATUS, get: r => r.designStatus || '', can: designEditable },
          { f: 'des-holing-status', label: 'Holing', type: 'select', options: ['Not Completed', 'Completed'], get: r => formValue(r, 'des-holing-status'), can: designEditable },
          { f: 'des-holing-date', label: 'Holing completed', type: 'date', get: r => formValue(r, 'des-holing-date'), can: designEditable },
          { f: 'des-acc-status', label: 'Accessories', type: 'select', options: ['To Start', 'Ongoing', 'Completed', 'On Hold'], get: r => formValue(r, 'des-acc-status'), can: designEditable },
          { f: 'des-acc-date', label: 'Accessories completed', type: 'date', get: r => formValue(r, 'des-acc-date'), can: designEditable },
          ...designMonths().map(i => ({ label: `${MONTH_LABELS[i]} m²`, type: 'show', value: r => n0((r.monthsM2 || [])[i]) || '', sum: true })),
          // Every project's button looks the same (Aiteswar, 10 Dec 2026)
          { label: '', type: 'show', html: r => (r.isLive || r._otherProject ? `<button type="button" class="sf-btn sf-btn-sm" data-dc-open="${r.isLive ? 'LIVE' : esc(r.key)}" data-name="${esc(r.customerProject.trim())}">Open card</button>`
            : '<span class="sf-dt-muted">Sample row</span>') }
        ];
      }
      // Changing a status here is checked like the card checks it, then saved to that project
      async function saveDesignCell(r, f, value) {
        const values = { [f]: value || '' };
        // Once a project has shell plans per stream and building type, its status comes from them
        if (['sp-rev-select', 'sp-act-date', 'sp-due-date'].includes(f) && Number(formValue(r, 'sp-plan-count')) > 0) {
          notify(`${r.customerProject.trim()}'s approval follows its shell plans. Open its card to approve a stream.`, 'error');
          return false;
        }
        if (f === 'sp-rev-select' && /^(Approved|Reapprove)$/.test(value || '') && !formValue(r, 'sp-act-date')) {
          notify(`An approved status needs an Approved Date. Open ${r.customerProject.trim()}'s card to add it.`, 'error');
          return false;
        }
        if (f === 'des-status' && value === 'Completed' && !formValue(r, 'des-act-date')) {
          notify(`A completion date is needed before the design can be Completed. Open ${r.customerProject.trim()}'s card to add it.`, 'error');
          return false;
        }
        logActivity(`Design: ${r.customerProject.trim()} ${{ 'sp-rev-select': 'Shell Plan', 'sp-due-date': 'Shell Plan to be approved on', 'sp-act-date': 'Shell Plan approved on', 'sp-ho-date': 'model shared to head office', 'des-holing-date': 'holing completed', 'des-holing-status': 'Holing', 'des-acc-status': 'Accessories', 'des-acc-date': 'accessories completed', 'des-status': 'Design' }[f] || f} set to ${value || 'blank'}`);
        if (r.isLive) {
          const el = $(f);
          if (!el) return false;
          el.value = value || '';
          // The card's own check runs, and the page saves the form as usual
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        }
        return typeof window.mr11SaveOtherDesign === 'function' ? window.mr11SaveOtherDesign(r.key, values) : false;
      }

      const TABLES = {
        design: { key: 'design', page: 3, roles: ['SHELLPLAN', 'DESIGN'], title: 'Design & Shell Plan master table', cols: designCols, rows: designRows, save: saveDesignCell, own: true, fold: false, noMonth: true,
          note: 'Every project, highest priority first, with the forecast from the Master Schedule.',
          tools: () => `<div class="sf-seg" role="group" aria-label="Summary period">${[[1, 'Next month'], [3, 'Next 3 months']].map(([n, l]) => `<button type="button" data-dt-desm="${n}" aria-pressed="${view.desMonths === n}">${l}</button>`).join('')}</div>` },
        planning: { key: 'lineProduction', page: 5, roles: ['PLANNING'], title: 'Planning', cols: planningCols, own: true, more: 'More: panel register, series ledger' },
        lineProduction: { key: 'lineProduction', page: 4, roles: ['PRODUCTION'], title: 'Production', cols: productionCols, more: 'More: panels and yard photos' },
        lineDispatch: { key: 'lineDispatch', page: 7, roles: ['DISPATCH'], title: 'Dispatch', modes: true, cols: () => (view.mode === 'Overseas' ? overseasCols() : localCols()),
          tools: () => (view.mode !== 'Overseas' ? '' : `<div class="sf-seg" role="group" aria-label="Day columns to type into">${[['dispatched', 'Dispatched by day'], ['sailed', 'Sailed by day']].map(([k, l]) => `<button type="button" data-dt-days="${k}" aria-pressed="${view.days === k}">${l}</button>`).join('')}</div>`) }
      };

      // ---- The sheet ----
      const allLines = () => mr11Lines(mr11RowsKeepLive().filter(r => r.isLive || r._otherProject)).filter(r => !window.sfInScope || window.sfInScope(r));
      const valueOf = (t, c, r) => (c.type === 'show' ? c.value(r) : (ownOf(r, t.key, c.f) ?? (c.def ? c.def(r) : '')));
      function cell(t, c, r, editable, first) {
        const cls = [c.stick ? 'sf-dt-stick' : '', c.wide ? 'sf-dt-wide' : ''].filter(Boolean).join(' ');
        if (c.type === 'show') {
          if (c.first && !first) return `<td class="${cls}"></td>`;
          if (c.html) return `<td class="sf-dt-txt ${cls}">${c.html(r)}</td>`;
          const v = c.value(r);
          if (c.shortEdit && can('PLANNING')) {
            const pid = r.isLive ? (window.MR11_ACTIVE_PROJECT || 'P1') : r.key;
            return `<td class="${cls} sf-dt-snc"><input type="text" maxlength="5" value="${esc(v)}" placeholder="Not set" data-dt="${t.id}" data-f="shortName" data-sn="${esc(pid)}" data-name="${esc(r.customerProject.trim())}" aria-label="Project Shortname, ${esc(r.customerProject.trim())}" class="sf-dt-in sf-dt-sn"></td>`;
          }
          return c.text ? `<td class="sf-dt-txt ${cls}" title="${esc(v)}">${esc(v)}</td>` : `<td class="sf-dt-num ${cls}">${num(v)}</td>`;
        }
        const own = c.get ? (c.get(r) || undefined) : ownOf(r, t.key, c.f);
        const def = c.def ? c.def(r) : '';
        const live = r.isLive;
        const line = r._line ? lineIdOf(r) : '';
        const ok = editable && (!c.can || c.can(r));
        const attrs = `data-dt="${t.id}" data-proj="${esc(live ? 'LIVE' : r.key)}" ${line ? (live ? `data-id="${esc(line)}"` : `data-oid="${esc(line)}"`) : ''} data-line="${esc(line)}" data-f="${c.f}" data-type="${c.type}" aria-label="${esc(c.label)}, ${esc(r.customerProject.trim())} ${esc(r._line?.stream || '')} ${esc(r._line?.blocks || '')}" ${ok ? '' : 'disabled'}`;
        if (c.type === 'select') {
          const cur = own !== undefined ? own : (def || '');
          const opts = [...(typeof c.options === 'function' ? c.options() : c.options)];
          if (cur && !opts.includes(cur)) opts.push(cur);
          return `<td><select ${attrs} class="sf-dt-in">${cur ? '' : '<option value="">—</option>'}${opts.map(o => `<option ${o === cur ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></td>`;
        }
        const value = own !== undefined ? own : '';
        if (c.type === 'text') return `<td><input type="text" maxlength="40" ${c.suggest ? `list="sf-dl-${t.id}-${c.f}"` : ''} value="${esc(value)}" placeholder="${esc(def || '')}" ${attrs} class="sf-dt-in sf-dt-text"></td>`;
        const place = c.type === 'number' ? num(def) : (def || '');
        return `<td><input type="${c.type}" ${c.type === 'number' ? (c.int ? 'min="0" step="1" inputmode="numeric" data-int="1"' : 'min="0" step="0.01" inputmode="decimal"') : ''} value="${esc(value)}" placeholder="${esc(place)}" ${attrs} class="sf-dt-in ${c.type === 'number' ? 'sf-dt-numin' : ''} ${c.day ? 'sf-dt-day' : ''}"></td>`;
      }
      function render(t, box) {
        if (view.autoMonth !== false && view.month !== thisMonth()) view.month = thisMonth();
        // All: the Local sheet, then the Overseas one; their columns differ, so they stay two tables
        if (t.modes && view.mode === 'All' && !t.sub) {
          box.innerHTML = '<div data-dt-sub="Local" class="space-y-3"></div><div data-dt-sub="Overseas" class="space-y-3 sf-dt-sub2"></div>';
          ['Local', 'Overseas'].forEach(m => { view.mode = m; try { render({ ...t, sub: m }, box.querySelector(`[data-dt-sub="${m}"]`)); } finally { view.mode = 'All'; } });
          return true;
        }
        const editable = can(...t.roles);
        const q = (view.q[t.id] || '').trim().toLowerCase();
        let rows = t.rows ? t.rows() : allLines();
        if (t.modes) rows = rows.filter(r => modeOf(r) === view.mode);
        // A project shows in Production only after Planning releases it (meeting-features.js)
        if (t.id === 'lineProduction' && typeof window.mfReleased === 'function') rows = rows.filter(window.mfReleased);
        const before = rows.length;
        if (q) rows = rows.filter(r => [r.customerProject, r.projectNo, r.shortName, r.country, r.formworkSystem, r._line?.stream, r._line?.blocks, r._line?.formwork].some(x => String(x ?? '').toLowerCase().includes(q)));
        // The tools drawer (dept-tools.js) filters, sorts and hides columns; typing in a cell still saves the same way
        const tools = window.sfDtTools;
        let cols = t.cols();
        if (tools) ({ rows, cols } = tools.shape(t, rows, cols, (c, r) => (c.get ? c.get(r) : valueOf(t, c, r)), before));
        const sorted = !!(tools && tools.sorted(t.id));
        // Each heading carries its definition as a "!" tip (column-info.js)
        const label = c => { const h = tools ? tools.head(t.id, c) : esc(c.label); return window.colInfo ? withColTip(h, colInfo(t.id, c)) : h; };
        const projects = new Set(rows.map(r => (r.isLive ? 'LIVE' : r.key)));
        const sum = (c, list) => list.reduce((a, r) => a + n0(valueOf(t, c, r)), 0);
        const thCls = c => [c.stick ? 'sf-dt-stick' : '', c.type === 'number' || (c.type === 'show' && !c.text) ? 'text-right' : '', c.day ? 'sf-dt-dayh' : ''].join(' ');
        const grouped = cols.some(c => c.group);
        // A workbook with grouped columns (Dispatch over Pack / Not Pack) gets its two header rows
        const head = !grouped ? `<tr>${cols.map(c => `<th class="${thCls(c)}">${label(c)}</th>`).join('')}</tr>`
          : `<tr>${cols.map((c, i) => (!c.group ? `<th rowspan="2" class="${thCls(c)}">${label(c)}</th>` : cols[i - 1]?.group === c.group ? '' : `<th colspan="${cols.filter(x => x.group === c.group).length}" class="sf-dt-grouph">${esc(c.group)}</th>`)).join('')}</tr>`
            + `<tr>${cols.filter(c => c.group).map(c => `<th class="${thCls(c)}">${label(c)}</th>`).join('')}</tr>`;
        let lastProject = null;
        const body = rows.map(r => {
          const k = r.isLive ? 'LIVE' : r.key;
          // Sorted, a project's lines can be apart, so every line shows its project
          const first = sorted || k !== lastProject;
          lastProject = k;
          return `<tr class="sf-dt-row ${first ? 'sf-dt-first' : ''}">${cols.map(c => cell(t, c, r, editable, first)).join('')}</tr>`;
        }).join('');
        const foot = rows.length ? `<tr class="sf-dt-total">${cols.map((c, i) => (i === 0 ? `<td class="sf-dt-stick">Total</td>` : `<td class="sf-dt-num">${c.sum ? fmtNum(sum(c, rows)) : ''}</td>`)).join('')}</tr>` : '';
        const keep = document.activeElement && box.contains(document.activeElement) && document.activeElement.matches('[data-dt-q]');
        const title = t.modes ? `${view.mode} projects` : t.title;
        box.innerHTML = `<div class="flex flex-wrap items-center justify-between gap-3">
            <div><h3 class="text-sm font-bold text-slate-900">${esc(title)}${window.tip ? tip([t.note, t.rows ? '' : 'Grey figures are estimates.'].filter(Boolean).join(' ')) : ''}</h3><p class="text-xs text-slate-500" data-keep-text>${projects.size} ${projects.size === 1 ? 'project' : 'projects'}${t.rows ? '' : ` · ${plural(rows.length, 'line')}`}${editable ? '' : ' · View only'}</p></div>
            <div class="flex flex-wrap items-center gap-2">
              ${t.tools ? t.tools() : ''}
              ${t.noMonth ? '' : `<label class="sf-dt-month">Month <input type="month" data-dt-month value="${esc(view.month)}"></label>`}
              ${t.id === 'lineProduction' ? window.sfProductionSheet.button() : ''}
              ${tools ? tools.button(t.id) : ''}</div></div>
          <div class="sf-dt-wrap"${tools ? tools.wrapStyle(t.id) : ''}><table class="sf-dt${grouped ? ' sf-dt-2h' : ''}${tools ? tools.tableClass(t.id) : ''}"><thead>${head}</thead><tbody>${body || `<tr><td colspan="${cols.length}" class="text-slate-500 sf-dt-txt">No ${t.modes ? view.mode.toLowerCase() + ' ' : ''}project${q || tools?.narrowed(t.id) ? ' matches' : ' yet'}.</td></tr>`}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ''}</table></div>${cols.filter(c => c.suggest).map(c => `<datalist id="sf-dl-${t.id}-${c.f}">${c.suggest().map(o => `<option value="${esc(o)}"></option>`).join('')}</datalist>`).join('')}`;
        if (keep) { const s = box.querySelector('[data-dt-q]'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
        tools?.after(t.id);
        return true;
      }
      // Line tracking draws this sheet in place of the one-project tracker on these two pages
      window.renderAllProjectTable = (t, box) => (TABLES[t.key] ? render({ id: t.key, ...TABLES[t.key] }, box) : false);
      const redraw = id => { const box = $(`lt-${id}`); if (box && TABLES[id]) render({ id, ...TABLES[id] }, box); };
      // For the tools drawer (dept-tools.js)
      // The Local / Overseas / All switch, for the bar at the top of the Dispatch page
      const modeBar = () => {
        const lines = allLines();
        // Projects, like Ongoing / Past beside it (a project with local and overseas lines counts in both)
        const n = m => new Set(lines.filter(r => modeOf(r) === m).map(r => (r.isLive ? 'LIVE' : r.key))).size;
        return `<div class="mf-seg" role="group" aria-label="Local or overseas projects" data-dt-modebar>${MODES.map(m => `<button type="button" data-dt-mode="${m}" aria-pressed="${view.mode === m}">${m}${m === 'All' ? '' : ` (${n(m)})`}</button>`).join('')}</div>`;
      };
      window.sfDeptTables = { tables: TABLES, view, redraw, modeBar };
      // For the stock and movement card (dispatch-stock.js)
      window.sfStock = { lines: () => allLines(), entryOf, modeOf, lineSailed, inWarehouse, atPort,
        // For the Containers card (dispatch-logs.js): every line that can be changed, whatever the header's scope
        allLines: () => mr11Lines(mr11RowsKeepLive().filter(r => r.isLive || r._otherProject)), projIdOf, lineIdOf,
        // Add (or take away) m² on one day of a line's Dispatch sheet, as typing it would: the cumulative and the
        // dates move with it. f is d20261201 (dispatched) or s20261201 (sailed)
        post: async (r, f, delta) => {
          if (!delta || !/^[ds]\d{8}$/.test(f)) return true;
          const v = Math.max(0, Math.round((n0(ownOf(r, 'lineDispatch', f)) + delta) * 100) / 100);
          return save(r.isLive ? 'LIVE' : r.key, 'lineDispatch', lineIdOf(r), figurePatch(r, 'lineDispatch', f, v || null), true);
        } };

      // The old dispatch-readiness step (6) was removed on 18 Dec 2026; a link to it opens Dispatch
      window.switchTab = (orig => n => orig(n === 6 ? 7 : n))(window.switchTab);

      // ---- The page: the sheet first, the one-project forms folded underneath ----
      Object.entries(TABLES).forEach(([id, t]) => {
        const panel = $(`step-panel-${t.page}`);
        if (panel && t.own && !$(`lt-${id}`)) {
          const made = document.createElement('div');
          made.id = `lt-${id}`;
          made.className = 'bg-white rounded-xl border border-slate-200 shadow-xs p-6 space-y-3';
          panel.prepend(made);
        }
        const box = $(`lt-${id}`);
        if (!panel || !box) return;
        box.classList.add('sf-dt-card');
        if (t.fold === false) {
          // Design: the sheet sits under the advance-payment warning, the page's other cards stay as they are
          const banner = $('design-payment-warning');
          if (banner) banner.after(box);
          return;
        }
        const rest = [...panel.children].filter(el => el !== box && !el.matches('.sf-stepguide'));
        // Dispatch has no one-project forms left to fold away (18 Dec 2026)
        if (!t.more) { panel.prepend(box); return; }
        const more = document.createElement('details');
        more.className = 'sf-dt-more';
        more.innerHTML = `<summary>${esc(t.more)} (<span data-dt-proj></span>)</summary>`;
        rest.forEach(el => more.appendChild(el));
        panel.append(box, more);
      });

      // ---- Saving a change: daily and monthly figures also move the running total ----
      async function save(proj, key, line, patch, quiet) {
        if (proj === 'LIVE') {
          const store = appState[key] = { ...(appState[key] || {}) };
          const entry = { ...(store[line] || {}) };
          Object.entries(patch).forEach(([f, v]) => { if (v === null) delete entry[f]; else entry[f] = v; });
          store[line] = entry;
          if (!quiet) refreshAll();
          return true;
        }
        if (typeof window.mr11SaveOtherTrack !== 'function') return false;
        const ok = await window.mr11SaveOtherTrack(proj, key, line, patch);
        if (!quiet) refreshAll();
        return ok !== false;
      }
      // A day's or a month's figure adds to the cumulative total (and a day sets the latest date)
      function figurePatch(row, key, f, value) {
        const patch = { [f]: value };
        if (/^(d\d{8}|dm\d{6}|pm\d{6}|s\d{8})$/.test(f)) {
          const total = f.startsWith('pm') ? 'processedM2' : f[0] === 's' ? 'sailedM2' : key === 'lineProduction' ? 'producedM2' : 'shippedM2';
          const before = n0(ownOf(row, key, f));
          const base = ownOf(row, key, total) ?? (total === 'processedM2' ? n0(processedOf(row)) : total === 'sailedM2' ? lineSailed(row) : n0(row[total]));
          patch[total] = Math.max(0, Math.round((base + n0(value) - before) * 100) / 100);
          if (f[0] === 'd' && f[1] !== 'm') {
            const entry = { ...entryOf(row, key), [f]: value };
            const latest = Object.keys(entry).filter(k => /^d\d{8}$/.test(k) && n0(entry[k]) > 0).sort().pop();
            patch[key === 'lineProduction' ? 'producedDate' : 'dispatchDate'] = latest ? `${latest.slice(1, 5)}-${latest.slice(5, 7)}-${latest.slice(7, 9)}` : null;
          }
          // A sailed day is the line's actual departure (ATD): the latest day with m² sailed (a typed ATD stays when there is none)
          if (f[0] === 's') {
            const entry = { ...entryOf(row, key), [f]: value };
            const latest = Object.keys(entry).filter(k => /^s\d{8}$/.test(k) && n0(entry[k]) > 0).sort().pop();
            if (latest) patch.atd = `${latest.slice(1, 5)}-${latest.slice(5, 7)}-${latest.slice(7, 9)}`;
          }
        }
        return patch;
      }
      // A figure that cannot be right is asked about before it is saved: more than the line's area,
      // more dispatched than made, or a day that has not come yet
      const TOTAL_WORD = { processedM2: 'processed', producedM2: 'manufactured', shippedM2: 'dispatched' };
      window.sfFigureOk = function (row, f, value, patch) {
        const total = Object.keys(TOTAL_WORD).find(k => typeof patch[k] === 'number');
        const m2 = v => `${fmtNum(v, Number.isInteger(v) ? 0 : 2)} m²`;
        const odd = [];
        if (total) {
          const now = n0(total === 'processedM2' ? processedOf(row) : row[total]), next = patch[total], area = n0(row.ncaQty), made = n0(row.producedM2);
          if (next > now && area > 0 && next > area) odd.push(`That makes ${m2(next)} ${TOTAL_WORD[total]} in total, but this line is only ${m2(area)}.`);
          if (total === 'shippedM2' && next > now && next > made) odd.push(`That makes ${m2(next)} dispatched in total, but only ${m2(made)} is recorded as manufactured.`);
        }
        const day = /^d(\d{4})(\d{2})(\d{2})$/.exec(f);
        if (day && n0(value) > 0 && day.slice(1).join('-') > DEMO_TODAY) odd.push(`${fmtDate(day.slice(1).join('-'))} has not come yet.`);
        return !odd.length || window.confirm(`Please check this figure.\n\n${odd.join('\n')}\n\nSave it anyway?`);
      };
      // The Viacron upload (viacron-upload.js) fills Production's day columns the same way typing
      // does, so the cumulative and the latest produced date move with it
      window.sfProductionSheet = {
        lines: () => allLines(),
        projOf: r => (r.isLive ? 'LIVE' : r.key),
        lineOf: r => lineIdOf(r),
        dayOf: (r, f) => ownOf(r, 'lineProduction', f),
        shown: r => typeof window.mfReleased !== 'function' || window.mfReleased(r),
        setDay: (r, f, value) => save(r.isLive ? 'LIVE' : r.key, 'lineProduction', lineIdOf(r), figurePatch(r, 'lineProduction', f, value), true),
        // Asks first when the figure looks wrong; true when it can be saved
        checkDay: (r, f, value) => window.sfFigureOk(r, f, value, figurePatch(r, 'lineProduction', f, value)),
        // The upload button sits in the Production sheet's header
        button: () => (can('PRODUCTION') ? '<button type="button" class="sf-btn sf-btn-sm sf-btn-steel" data-viacron-upload>Upload Viacron file</button>' : '')
      };
      document.addEventListener('change', async e => {
        const el = e.target;
        if (!el.dataset || !el.dataset.dt) return;
        // The short name is saved by short-names.js
        if (el.dataset.sn !== undefined) return;
        const t = TABLES[el.dataset.dt];
        if (!t || !guard(t.roles, 'change these figures')) { refreshAll(); return; }
        const key = t.key;
        const { proj, line, f, type } = el.dataset;
        let value;
        if (type === 'number') { const n = parseFloat(el.value); value = Number.isFinite(n) ? Math.max(0, el.dataset.int ? Math.round(n) : Math.round(n * 100) / 100) : null; }
        else value = el.value.trim().slice(0, 40) || null;
        const row = (t.rows ? t.rows() : allLines()).find(r => (r.isLive ? 'LIVE' : r.key) === proj && (t.rows || lineIdOf(r) === line));
        if (!row) return;
        if (t.save) {
          el.classList.add('is-saving');
          await t.save(row, f, value);
          el.classList.remove('is-saving');
          refreshAll();
          return;
        }
        const patch = figurePatch(row, key, f, value);
        if (type === 'number' && !window.sfFigureOk(row, f, value, patch)) { el.value = ownOf(row, key, f) ?? ''; return; }
        const label = t.cols().find(c => c.f === f)?.label || f;
        logActivity(`${t.title}: ${row.customerProject.trim()}, ${[row._line.stream, row._line.blocks].filter(Boolean).join(' ')} ${label} ${value === null ? 'cleared' : `set to ${value}`}`);
        el.classList.add('is-saving');
        await save(proj, key, line, patch);
        el.classList.remove('is-saving');
      });
      // Enter goes down a row, as in a spreadsheet
      document.addEventListener('keydown', e => {
        const el = e.target;
        if (e.key !== 'Enter' || !el.dataset || !el.dataset.dt || el.tagName === 'SELECT') return;
        e.preventDefault();
        const pick = `[data-dt="${el.dataset.dt}"][data-f="${el.dataset.f}"]:not([disabled])`;
        const at = [...document.querySelectorAll(pick)].indexOf(el) + (e.shiftKey ? -1 : 1);
        el.blur();
        // The sheet may have been drawn again on blur, so find the cell afresh
        setTimeout(() => { const next = document.querySelectorAll(pick)[at]; if (next && at >= 0) { next.focus(); next.select?.(); } }, 0);
      });
      // Leaving the sheet brings its totals up to date
      document.addEventListener('focusout', e => {
        const box = e.target.closest && e.target.closest('.sf-dt-card');
        if (!box || !e.target.dataset.dt) return;
        setTimeout(() => { if (!box.contains(document.activeElement)) redraw(box.id.replace(/^lt-/, '')); }, 0);
      });
      document.addEventListener('input', e => {
        const s = e.target.closest && e.target.closest('[data-dt-q]');
        if (!s) return;
        view.q[s.dataset.dtQ] = s.value;
        redraw(s.dataset.dtQ);
      });
      document.addEventListener('change', e => {
        const m = e.target.closest && e.target.closest('[data-dt-month]');
        if (!m || !/^\d{4}-\d{2}$/.test(m.value)) return;
        view.month = m.value;
        view.autoMonth = m.value === thisMonth();
        Object.keys(TABLES).forEach(redraw);
      });
      // The sheet follows the calendar: when a new month starts, its dates replace the old ones
      setInterval(() => {
        if (view.autoMonth !== false && view.month !== thisMonth()) { view.month = thisMonth(); Object.keys(TABLES).forEach(redraw); }
      }, 60000);
      document.addEventListener('click', e => {
        const m = e.target.closest && e.target.closest('[data-dt-mode]');
        if (m) {
          view.mode = MODES.includes(m.dataset.dtMode) ? m.dataset.dtMode : 'Local';
          try { localStorage.setItem('sf.dispatchMode', view.mode); } catch {}
          redraw('lineDispatch');
          return;
        }
        const dk = e.target.closest && e.target.closest('[data-dt-days]');
        if (dk) {
          view.days = dk.dataset.dtDays === 'sailed' ? 'sailed' : 'dispatched';
          try { localStorage.setItem('sf.dispatchDays', view.days); } catch {}
          redraw('lineDispatch');
          return;
        }
        const dm = e.target.closest && e.target.closest('[data-dt-desm]');
        if (dm) {
          view.desMonths = Number(dm.dataset.dtDesm) === 1 ? 1 : 3;
          try { localStorage.setItem('mf.desMonths', String(view.desMonths)); } catch {}
          redraw('design');
          return;
        }
        const fb = e.target.closest && e.target.closest('[data-dt-full]');
        if (fb) {
          const box = $(`lt-${fb.dataset.dtFull}`);
          if (document.fullscreenElement) document.exitFullscreen?.();
          else box?.requestFullscreen?.().catch(() => notify('This browser would not open full screen.', 'error'));
        }
      });
      document.addEventListener('fullscreenchange', () => {
        document.querySelectorAll('[data-dt-full]').forEach(b => { b.textContent = document.fullscreenElement && document.fullscreenElement.contains(b) ? 'Exit full screen' : 'Full screen'; });
      });
      window.refreshAll = (orig => function () {
        const out = orig.apply(this, arguments);
        document.querySelectorAll('[data-dt-proj]').forEach(s => { s.textContent = appState.projectName || ''; });
        if (appState.ready) Object.entries(TABLES).forEach(([id, t]) => { if (t.own && appState.activeTab === t.page) redraw(id); });
        return out;
      })(window.refreshAll);
    })();
