
    // =========================================================================
    // CENTRAL APPLICATION STATE
    // =========================================================================
    // The prototype runs on a fixed demo clock so SLA timers and reminders always show the same story
    const DEMO_NOW = new Date(window.SHELLFLOW_NOW || '2026-11-18T09:00:00');
    const DEMO_TODAY = `${DEMO_NOW.getFullYear()}-${String(DEMO_NOW.getMonth() + 1).padStart(2, '0')}-${String(DEMO_NOW.getDate()).padStart(2, '0')}`;
    const ROLES = { ADMIN: 'Administrator', BD: 'BD', FINANCE: 'Finance', SHELLPLAN: 'Shell Plan', DESIGN: 'Design', PLANNING: 'Planning', PRODUCTION: 'Production', DISPATCH: 'Dispatch', SITE: 'Site', CEO: 'CEO' };
    const DEPT_KEYS = ['BD', 'FINANCE', 'SHELLPLAN', 'DESIGN', 'PLANNING', 'PRODUCTION', 'DISPATCH', 'SITE'];
    const MONTH_LABELS = ['Nov 26', 'Dec 26', 'Jan 27', 'Feb 27', 'Mar 27', 'Apr 27'];
    const MONTH_KEYS = ['2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04'];
    // Sample rates for the demo; the live system reads Bank Negara Malaysia rates
    const USD_RATES = { USD: 1, MYR: 4.2, SGD: 1.3, INR: 88 };
    // Product type shows as the row's font colour, formwork type as its fill colour
    const PRODUCT_FONT = { 'MFE New': '#000000', 'Re-Design Only (Non-physical Despatch)': '#0000FF', 'Modification': '#FF0000', 'Direct': '#7030A0', 'MFE Used (Refurbished)': '#00B050' };
    const FORMWORK_FILL = { 'PREMIUM FORMWORK': '#E4B8F0', 'MIVAN/MONOLITIC FORMWORK': '', 'QUICK DECK / LIGHTDECK': '#FFA500', 'ROBUST FORMWORK / ROBUSTFORM': '#F8CBAD', 'ADAPTER FORMWORK / ADAPTERFORM': '#9DC3E6', 'ECO FORMWORK / ECOFORM': '#92D050', 'VERTICAL FORMWORK / VERTIPRO': '#FFFF00' };
    const PANEL_STAGES = ['DESIGNED', 'PROCESSED', 'PRODUCED', 'DISPATCHED', 'DELIVERED'];
    const MR11_EDITABLE = ['country', 'pic', 'status', 'po', 'incoterms'];
    // Project status (BD, Project details). Older values map onto the new list.
    const PROJECT_STATUSES = ['Quoted', 'Identified', 'Confirmed', 'On Hold'];
    const OLD_STATUS = { 'contract issued': 'Confirmed', completed: 'Confirmed' };
    function projectStatusOf(v) {
      const t = String(v || '').trim();
      return PROJECT_STATUSES.find(s => s.toLowerCase() === t.toLowerCase()) || OLD_STATUS[t.toLowerCase()] || t;
    }
    window.projectStatusOf = projectStatusOf;
    const STATUS_BADGE = { Quoted: 'bg-sky-100 text-sky-800', Identified: 'bg-violet-100 text-violet-800', Confirmed: 'bg-emerald-100 text-emerald-800', 'On Hold': 'bg-amber-100 text-amber-900' };
    function statusBadge(v) {
      const cls = /Alert/.test(v) ? 'bg-rose-100 text-rose-800' : STATUS_BADGE[v] || 'bg-slate-100 text-slate-700';
      return `<span class="px-2 py-0.5 rounded text-[10px] font-bold ${cls}">${esc(v)}</span>`;
    }
    const MR11_FIELD_LABELS = { country: 'Countries', pic: 'PIC', status: 'Status', po: 'PO', nca: 'NCA no. (removed)', incoterms: 'Incoterms' };

    function buildPanels() {
      const list = [];
      for (let i = 1; i <= 43; i++) {
        const code = 'W-' + String(i).padStart(3, '0');
        const m2 = i <= 40 ? 20.125 : i <= 42 ? 18.5 : 8;
        const block = i <= 20 ? 'Block A' : i <= 40 ? 'Block B' : 'Central Core';
        const stage = i <= 22 ? 'DELIVERED' : i <= 42 ? 'PRODUCED' : 'PROCESSED';
        list.push({ code, type: 'Wall', m2, series: 'S' + (i <= 20 ? 1 : i <= 40 ? 2 : 3), block, stage, row: 'LIVE' });
      }
      return list;
    }

    const appState = {
      activeTab: 1,
      ready: false,
      role: 'ADMIN',
      projectName: 'Skyline Tower Phase 2',
      buildingName: 'Tower A - Podium & Core',
      countryName: 'Malaysia (MY)',
      picName: 'Alex Tan',
      projectNo: '260011',
      projectStatus: 'Confirmed',
      poNo: 'PO-SKY-2026-01',
      streams: ['Stream 1', 'Stream 2', 'Stream 3'],
      blocks: ['Block A', 'Block B', 'Central Core'],
      formworkType: 'MIVAN/MONOLITIC FORMWORK',
      productType: 'MFE New',
      ncaArea: 850,
      basePrice: 145.00,
      propsAcc: 12.00,
      aluminium: 0,
      lmeMode: 'Variable',
      lmeBase: 2600,
      lmeToday: 3190,
      // LME aluminium cash price (USD/MT): one figure for the whole system, keyed in by an administrator
      // each day (saved with the rules). prev is the figure before it, for the change shown.
      lmeCash: { value: 3190, prev: 3172, date: '2026-11-18', by: 'Sample figure' },
      surchargeM2: 6.545,
      lmeAdjM2: 12.685,
      finalUnitRate: 176.23,
      totalContractValue: 149795.50,
      advanceCleared: true,
      advanceReceived: null,
      advanceDate: '2026-10-20',
      otherPaid: {},
      // The payment terms the project had before terms were kept per MR11 line (18 Dec 2026). No longer
      // shown; a line with no terms of its own still uses them. Saved with BD's form as pt-pct-N / pt-type-N
      projectTermsRaw: { 'pt-pct-0': '20', 'pt-type-0': 'Advance', 'pt-pct-1': '80', 'pt-type-1': 'CAD', 'pt-pct-2': '', 'pt-type-2': 'LC' },
      // Payments Finance keys in and the invoices issued, by payment line (finance-pay.js)
      payReceipts: [],
      payInvoices: {},
      rules: {
        productionCapacity: 110000, designCapacity: 110000, complexWeight: 1.5, paymentMatchTolerancePct: 1,
        accessoriesSlaHours: 48, shellPlanClockDays: 14, designToProductionDays: 7, productionToSailingDays: 14, reminderLeadDays: 7,
        lorryCapacityM2: 450, weeklyReport: true, sampleProjects: false,
        reportRecipients: 'MR11 owner, department heads',
        importOpen: false,
        evidenceRequiredFor: ['PRODUCED', 'DISPATCHED', 'DELIVERED']
      },
      ncaVersions: [{ version: 1, ref: 'NCA-2026-001', date: '2026-10-15', qty: 850, reason: 'Original BD figure', status: 'APPROVED', decidedAt: '2026-10-15' }],
      nextId: 100,
      // Each stream and building type's own shell plan (shell-plans.js)
      shellPlans: [],
      shellRevisions: [{ rev: 0, status: 'Approved', date: '2026-11-01', remarks: 'Client frozen shell' }],
      items: [
        { id: 1, row: 'LIVE', kind: 'HOLING', name: 'Tie-rod & bracket holing', qtyReq: 120, qtyDone: 120, status: 'Completed', slaStart: '2026-11-13T08:00:00', completedAt: '2026-11-14T15:00:00' },
        { id: 2, row: 'LIVE', kind: 'ACCESSORY', name: 'Props, pins & wedges', qtyReq: 850, qtyDone: 850, status: 'Completed', slaStart: '2026-11-13T08:00:00', completedAt: '2026-11-14T15:00:00' },
        { id: 3, row: 'PH-26-0219', kind: 'HOLING', name: 'Tie-rod & bracket holing', qtyReq: 300, qtyDone: 120, status: 'Ongoing', slaStart: '2026-11-17T13:40:00', completedAt: null },
        { id: 4, row: 'SG-26-0305', kind: 'ACCESSORY', name: 'Props, pins & wedges', qtyReq: 620, qtyDone: 200, status: 'Ongoing', slaStart: '2026-11-16T06:00:00', completedAt: null }
      ],
      panels: buildPanels(),
      panelLog: [{ codes: 'W-001 to W-042', m2: 842, stage: 'PRODUCED', date: '2026-11-13', source: 'Web' }],
      planningSeries: [{ series: 'S1 to S3', building: 'Tower A', area: 850, processed: 850, date: '2026-11-10', pack: 'Pack', stock: 'New Stock', status: 'Released', reason: '' }],
      yardEvidence: [{ name: 'IMG_YARD_BAY4_PALLET_01.jpg', type: 'Photo' }],
      lorries: [{ id: 'LORRY-01', date: '2026-11-16', kind: 'Local', ref: 'WXY 4412', dest: 'Skyline site', cap: 450, row: 'LIVE', m2: 450, status: 'Departed' }],
      // The Containers page, across every project (dispatch-logs.js)
      containers: [],
      lorrySeq: 1,
      updates: [
        { kind: 'PRODUCED', row: 'Skyline Tower Phase 2', detail: '842 m² (W-001 to W-042)', sourceType: 'Photo', ref: 'IMG_BAY2_BATCH1.jpg', source: 'Mobile', who: 'Production', when: '2026-11-13 17:20' },
        { kind: 'NOTE', row: 'Ayala Park Terraces Phase 3', detail: 'Design revision expected next week', sourceType: '', ref: '', source: 'Web', who: 'Design', when: '2026-11-17 10:05' }
      ],
      reminders: [],
      doneReminders: [],
      alertDecisions: {},
      approvals: [],
      editMode: false,
      comments: { 'PH-26-0219': [{ who: 'Design', when: '2026-11-17 10:06', text: 'Waiting for the client to confirm the core shift.' }] },
      notes: [{ who: 'Production', when: '2026-11-16 08:30', text: 'Bay 2 is on planned maintenance on Friday morning.' }],
      activity: [
        { who: 'BD', when: '2026-10-15 09:00', what: 'Created NCA v1 at 850 m²' },
        { who: 'Finance', when: '2026-10-20 11:12', what: 'Confirmed advance of $29,959.10 from HSBC-WIRE-SKYLINE-ADV' }
      ],
      reports: [],
      mr11Filters: {},
      hiddenGroups: [],
      highlightDept: '',
      mr11Zoom: 100,
      deletedOpen: false,
      lastSync: '2026-11-18 08:00',
      sailedM2: 0,
      ceoRegion: '',
      // CEO page: every chart can be viewed by month, by project or by country, and filtered by both
      ceoView: (() => { try { return ['month', 'project', 'country'].includes(localStorage.getItem('ceo.view')) ? localStorage.getItem('ceo.view') : 'month'; } catch { return 'month'; } })(),
      ceoCountry: '',
      ceoProject: '',
      currentUserEmail: 'admin@mfeformwork.com',
      wbDept: 'BD',
      wbPart: 'LOCAL',
      wbView: 'SHEET',
      wbSheet: 0,
      wbZoom: 100,
      workbooks: {},
      ceoMonth: '',
      // The average-selling-price section's own status choice: null = every status, otherwise the statuses switched on
      aspStatuses: (() => { try { const raw = localStorage.getItem('ceo.aspStatuses'); if (raw === null) return ['Confirmed']; const v = JSON.parse(raw); return v === null || Array.isArray(v) ? v : ['Confirmed']; } catch { return ['Confirmed']; } })(),
      users: [
        { name: 'Main Administrator', email: 'admin@mfeformwork.com', roles: ['ADMIN'] },
        { name: 'CEO Demo User', email: 'ceo@mfeformwork.com', roles: ['CEO'] },
        { name: 'BD Demo User', email: 'bd@mfeformwork.com', roles: ['BD'] },
        { name: 'Finance Demo User', email: 'finance@mfeformwork.com', roles: ['FINANCE'] },
        { name: 'Shell Plan Demo User', email: 'shellplan@mfeformwork.com', roles: ['SHELLPLAN'] },
        { name: 'Design Demo User', email: 'design@mfeformwork.com', roles: ['DESIGN'] },
        { name: 'Planning Demo User', email: 'planning@mfeformwork.com', roles: ['PLANNING'] },
        { name: 'Production Demo User', email: 'production@mfeformwork.com', roles: ['PRODUCTION'] },
        { name: 'Dispatch Demo User', email: 'dispatch@mfeformwork.com', roles: ['DISPATCH'] },
        { name: 'Site Demo User', email: 'site@mfeformwork.com', roles: ['SITE'] }
      ]
    };

    // Reference MR11 Pipeline Rows for Realistic Multi-Row Aggregation
    const referenceMR11Projects = [
      {
        customerProject: ' Gamuda Cove — Plot 4 Towers',
        buildingStream: 'Tower B / Stream 1 / Block B1',
        projectNo: 'MY-26-0104',
        country: 'Malaysia (MY)',
        pic: 'Alex Tan',
        status: 'Confirmed',
        product: 'MFE New',
        po: 'PO-GAM-8821',
        ncaQty: 1200,
        paymentTerm: '20% Adv / 80% CAD',
        advStatus: 'CLEARED (20%)',
        shellDate: '2026-10-15',
        designDate: '2026-10-28',
        lme: 2600,
        incoterms: 'CIF',
        basePrice: 148.00,
        propsAcc: 10.00,
        lmeAdj: 9.50,
        freightAdj: 5.00,
        finalPrice: 172.50,
        monthsM2: [600, 600, 0, 0, 0, 0],
        formworkSystem: 'MIVAN/MONOLITIC FORMWORK',
        producedM2: 1200,
        shippedM2: 900,
        readinessState: 'Got Payment & Design, Can Produce'
      },
      {
        customerProject: 'Ayala Park Terraces Phase 3',
        buildingStream: 'North Wing / Stream 2 / Core',
        projectNo: 'PH-26-0219',
        country: 'Philippines (PH)',
        pic: 'lim.wk',
        status: 'Confirmed',
        product: 'MFE Used (Refurbished)',
        po: 'PO-AYA-4410',
        ncaQty: 950,
        paymentTerm: '30% Adv / 70% CAD',
        advStatus: 'CLEARED (30%)',
        shellDate: '2026-11-05',
        designDate: 'Pending Approval',
        lme: 2550,
        incoterms: 'FOB',
        basePrice: 112.00,
        propsAcc: 8.00,
        lmeAdj: 0.00,
        freightAdj: 4.00,
        finalPrice: 124.00,
        monthsM2: [0, 450, 500, 0, 0, 0],
        formworkSystem: 'QUICK DECK / LIGHTDECK',
        producedM2: 300,
        shippedM2: 0,
        readinessState: 'Got Payment, Waiting Design'
      },
      {
        customerProject: 'Marina View Residences',
        buildingStream: 'Podium / Stream 1 / Transfer',
        projectNo: 'SG-26-0305',
        country: 'Singapore (SG)',
        pic: 'Sarah Chen',
        status: 'Identified',
        product: 'Modification',
        po: 'Pending PO',
        ncaQty: 620,
        paymentTerm: '20% Adv / 80% CAD',
        advStatus: 'PENDING (Awaiting M1)',
        shellDate: '2026-10-20',
        designDate: '2026-11-02',
        lme: 2600,
        incoterms: 'CIF',
        basePrice: 165.00,
        propsAcc: 15.00,
        lmeAdj: 5.50,
        freightAdj: 3.50,
        finalPrice: 189.00,
        monthsM2: [0, 0, 310, 310, 0, 0],
        formworkSystem: 'PREMIUM FORMWORK',
        producedM2: 0,
        shippedM2: 0,
        readinessState: 'No Payment, Got Design'
      }
    ];
    referenceMR11Projects.push({
      customerProject: 'Hyderabad Greens Block 4',
      buildingStream: 'Block 4 / Stream 1 / Core',
      projectNo: 'IN-26-0412',
      country: 'India',
      pic: 'Priya Nair',
      status: 'Confirmed',
      product: 'Re-Design Only (Non-physical Despatch)',
      po: 'PO-HYD-2210',
      ncaQty: 300,
      paymentTerm: '100% Advance',
      advStatus: 'CLEARED (100%)',
      shellDate: '2026-10-30',
      designDate: '2026-11-10',
      lme: 2600,
      incoterms: 'FOB',
      basePrice: 40.00,
      propsAcc: 0,
      lmeAdj: 0,
      freightAdj: 0,
      finalPrice: 40.00,
      monthsM2: [150, 150, 0, 0, 0, 0],
      formworkSystem: 'MIVAN/MONOLITIC FORMWORK',
      producedM2: 0,
      shippedM2: 0,
      readinessState: 'Got Payment & Design, Can Produce'
    });
    const REF_EXTRAS = {
      'MY-26-0104': { designFinal: 1240, advancePct: 20, shellApproved: true, processedM2: 1240, shortName: 'GC4', stream: '1', location: 'Selangor', lmeType: 'Variable', shellStatus: 'Approved', designStatus: 'Completed', paymentDate: '2026-09-22', processedDate: '2026-10-20', producedDate: '2026-11-14', dispatchDate: '2026-11-12', etd: '', atd: '', seriesLedger: [{ series: 'S1', processed: 700, area: 700, date: '2026-10-05', closing: '2026-10-05 17:00' }, { series: 'S2', processed: 540, area: 540, date: '2026-10-20', closing: '' }], approvals: [{ status: 'Approved', revision: 1, approved: '2026-10-15', submitted: '2026-10-08', seen: '2026-10-15' }], monthStages: { '2026-11': { design: 0, processed: 0, produced: 400, dispatched: 300 } } },
      'PH-26-0219': { designFinal: null, advancePct: 30, shellApproved: true, processedM2: 600, shortName: 'AP3', stream: '2', location: 'Metro Manila', lmeType: 'Fixed', shellStatus: 'Reapprove', designStatus: 'Ongoing', paymentDate: '2026-10-06', processedDate: '2026-11-11', producedDate: '2026-11-16', dispatchDate: '', etd: '2026-12-08', atd: '', seriesLedger: [{ series: 'S1', processed: 600, area: 950, date: '2026-11-11', closing: '' }], approvals: [{ status: 'Approved', revision: 0, approved: '2026-10-20', submitted: '2026-10-12', seen: '2026-10-20' }, { status: 'Reapprove', revision: 1, approved: '', submitted: '2026-11-03', seen: '2026-11-05' }], monthStages: { '2026-11': { design: 0, processed: 300, produced: 300, dispatched: 0 } } },
      'IN-26-0412': { designFinal: 300, advancePct: 100, shellApproved: true, processedM2: 300, shortName: 'HG4', stream: '1', location: 'Telangana', lmeType: 'Fixed', shellStatus: 'Approved', designStatus: 'Completed', paymentDate: '2026-10-02', processedDate: '2026-11-12', producedDate: '', dispatchDate: '', etd: '', atd: '', seriesLedger: [{ series: 'S1', processed: 300, area: 300, date: '2026-11-12', closing: '2026-11-12 16:30' }], approvals: [{ status: 'Approved', revision: 0, approved: '2026-10-30', submitted: '2026-10-22', seen: '2026-10-30' }], monthStages: { '2026-11': { design: 300, processed: 300, produced: 0, dispatched: 0 } } },
      'SG-26-0305': { designFinal: 620, advancePct: 20, shellApproved: true, paymentOverdue: true, processedM2: 200, shortName: 'MV1', stream: '1', location: 'Singapore', lmeType: 'Variable', shellStatus: 'Approved', designStatus: 'Completed', paymentDate: '', processedDate: '2026-11-13', producedDate: '', dispatchDate: '', etd: '', atd: '', seriesLedger: [{ series: 'S1', processed: 200, area: 620, date: '2026-11-13', closing: '' }], approvals: [{ status: 'Approved', revision: 0, approved: '2026-10-20', submitted: '2026-10-14', seen: '2026-10-20' }], monthStages: { '2026-11': { design: 620, processed: 200, produced: 0, dispatched: 0 } } }
    };
    referenceMR11Projects.forEach(r => Object.assign(r, { key: r.projectNo }, REF_EXTRAS[r.projectNo]));

    // =========================================================================
    // CORE UTILITIES, PLANT CAPACITY & FINANCE GATE HELPERS
    // =========================================================================
    const $ = id => document.getElementById(id);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fmtNum = (n, d = 2) => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    const pill = (text, tone) => `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-${tone}-100 text-${tone}-800">${esc(text)}</span>`;
    const refreshIcons = () => { if (window.lucide) lucide.createIcons(); };
    const nowStamp = () => `${DEMO_TODAY} ${new Date().toTimeString().slice(0, 5)}`;
    const addDays = (dateStr, days) => { const d = new Date(dateStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
    const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);
    const nextWorkingDay = dateStr => { let d = addDays(dateStr, 1); while ([0, 6].includes(new Date(d + 'T00:00:00Z').getUTCDay())) d = addDays(d, 1); return d; };
    const table = (head, rows, empty) => rows.length
      ? `<table class="w-full text-xs text-left border-collapse"><thead class="bg-slate-50 text-slate-600"><tr>${head.map(h => `<th class="py-2 px-2.5 border border-slate-200 whitespace-nowrap">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td class="py-2 px-2.5 border border-slate-200">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`
      : `<p class="text-xs text-slate-400">${empty || 'Nothing to show.'}</p>`;

    function formatUSD(val) {
      const num = Number(val) || 0;
      return '$' + num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function notify(message, type = 'info') {
      const container = document.getElementById('toast-container');
      if (!container) return;
      const toast = document.createElement('div');
      const bg = type === 'error'
        ? 'bg-rose-600 text-white border-rose-700'
        : type === 'success'
        ? 'bg-emerald-600 text-white border-emerald-700'
        : 'bg-slate-900 text-white border-slate-700';

      toast.className = `pointer-events-auto px-4 py-3 rounded-xl border shadow-lg text-xs font-semibold flex items-center justify-between gap-3 ${bg}`;
      toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
      toast.title = 'Click to close';
      toast.textContent = message;
      container.appendChild(toast);
      // Fades out, then goes; errors stay a little longer so they can be read
      let gone = false;
      const leave = () => {
        if (gone) return;
        gone = true;
        toast.classList.add('sf-leaving');
        setTimeout(() => toast.remove(), 220);
      };
      toast.addEventListener('click', leave);
      setTimeout(leave, type === 'error' ? 5500 : 3500);
    }

    function downloadStandaloneHTML() {
      const htmlContent = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
      const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'shellflow_interactive_prototype.html';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify('Downloaded shellflow_interactive_prototype.html!', 'success');
    }

    function isAdmin() { return appState.role === 'ADMIN'; }
    function can(...roles) { return isAdmin() || roles.includes(appState.role); }
    function guard(roles, what) {
      if (can(...roles)) return true;
      const allowed = [...roles.filter(r => r !== 'ADMIN').map(r => ROLES[r]), 'Administrator'].join(' or ');
      notify(`${ROLES[appState.role]} cannot ${what}. Switch "Viewing as" to ${allowed}.`, 'error');
      return false;
    }
    // Which department and project a log entry belongs to, for the Department Log. The department is the
    // page the change was made on; the server only accepts it from someone in that department.
    const LOG_PAGES = { 1: 'BD', 2: 'FINANCE', 3: 'DESIGN', 4: 'PRODUCTION', 5: 'PLANNING', 7: 'DISPATCH', 8: 'SITE', 21: 'DISPATCH' };
    function logMeta(what, kind) {
      const tab = appState.activeTab;
      const field = (window.event && window.event.target && window.event.target.id) || '';
      const said = /^(Design|Production|Planning|Dispatch)\b[^:]{0,30}:/.exec(what);
      const dept = /^shell plan\b|^design: .*shell plan/i.test(what) || /^sp-/.test(field) ? 'SHELLPLAN'
        : said ? said[1].toUpperCase() : { PRODUCED: 'PRODUCTION', PROCESSED: 'PLANNING' }[kind] || LOG_PAGES[tab] || '';
      // A change that names a project belongs to that one; other work on a department page is on the open project
      const known = [appState.projectName, ...(window.MR11_PROJECTS || []).map(p => p.name)].map(n => String(n || '').trim()).filter(n => n.length > 2 && what.includes(n)).sort((a, b) => b.length - a.length);
      const elsewhere = /^(Added project|Deleted|Restored|Reopened|Completed|Revived|Marked|Planning created|Removed the Planning|Moved|Released|Held back|Containers|Site Status|Exported|Printed|Report|Short name|LME|Rule|Design:|Production:|Planning:|Dispatch:)/.test(what);
      const project = known[0] || (LOG_PAGES[tab] && !elsewhere ? appState.projectName : '');
      return { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, dept, project: String(project || '').slice(0, 200) };
    }
    function logActivity(what) { appState.activity.unshift({ ...logMeta(what), who: ROLES[appState.role], when: nowStamp(), what }); }
    function addUpdate(kind, row, detail, sourceType, ref, source) {
      appState.updates.unshift({ ...logMeta(`${kind}: ${detail}`, kind), kind, row, detail, sourceType, ref, source, who: ROLES[appState.role], when: nowStamp() });
    }
    function setRole(role) {
      appState.role = role;
      appState.highlightDept = DEPT_KEYS.includes(role) ? role : '';
      applyRoleNav();
      if (!tabAllowed(appState.activeTab)) switchTab((ROLE_TABS[role] || [9])[0]);
      notify(`Now viewing as ${ROLES[role]}`, 'info');
      refreshAll();
      renderRules();
    }

    // Reason / value modal shared by admin release, rejections and MR11 cell edits
    let reasonModalState = null;
    function askModal({ title, desc, label, confirm, min = 0, value = '', onOk }) {
      reasonModalState = { min, onOk };
      $('reason-title').textContent = title;
      $('reason-desc').textContent = desc;
      $('reason-label').textContent = label;
      $('reason-confirm').textContent = confirm;
      $('reason-input').value = value;
      $('reason-modal').classList.remove('hidden');
      $('reason-modal').classList.add('flex');
      $('reason-input').focus();
    }
    function closeReasonModal() {
      $('reason-modal').classList.add('hidden');
      $('reason-modal').classList.remove('flex');
    }
    function submitReasonModal() {
      const text = $('reason-input').value.trim();
      if (text.length < Math.max(1, reasonModalState.min)) {
        notify(`Please enter at least ${Math.max(1, reasonModalState.min)} characters.`, 'error');
        return;
      }
      closeReasonModal();
      reasonModalState.onOk(text);
    }

    // =========================================================================
    // PAYMENT TERMS & FINANCE LINES
    // =========================================================================
    function termsList() {
      const terms = [0, 1, 2]
        .map(i => ({ idx: i, pct: parseFloat(appState.projectTermsRaw[`pt-pct-${i}`]) || 0, type: appState.projectTermsRaw[`pt-type-${i}`] || 'Advance' }))
        .filter(t => t.pct > 0);
      let allocated = 0;
      terms.forEach((t, n) => {
        t.amount = n === terms.length - 1 && Math.abs(terms.reduce((a, x) => a + x.pct, 0) - 100) < 0.001
          ? Math.round((appState.totalContractValue - allocated) * 100) / 100
          : Math.round(appState.totalContractValue * t.pct) / 100;
        allocated += t.amount;
      });
      return terms;
    }
    function advanceTerm() {
      const terms = termsList();
      return terms.find(t => t.type === 'Advance') || terms[0] || { idx: 0, pct: 0, type: 'Advance', amount: 0 };
    }
    function renderFinance() {
      window.renderFinanceLines();
    }
    function applyDesignWarning() {
      $('design-payment-warning').classList.toggle('hidden', !!appState.advanceCleared);
      const adv = advanceTerm();
      $('design-stop-text').textContent = `The ${fmtNum(adv.pct, 0)}% advance payment`;
      const headerPill = $('header-finance-pill');
      headerPill.textContent = appState.advanceCleared ? `CLEARED (${fmtNum(adv.pct, 0)}%)` : 'PENDING (AWAITING ADVANCE)';
      headerPill.dataset.state = appState.advanceCleared ? 'ok' : 'hold';
      const finTopPill = $('fin-top-pill');
      finTopPill.textContent = appState.advanceCleared ? 'Advance Cleared' : 'Awaiting Advance';
      finTopPill.className = `px-3 py-1 rounded-full text-xs font-bold shrink-0 ${appState.advanceCleared ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`;
    }

    // =========================================================================
    // NCA VERSIONING & CHANGE GATE
    // =========================================================================
    // The NCA is the sum of the MR11 lines: each line's actual m² from Shell Plan's stream split, or
    // BD's estimate until Shell Plan has split it (mr11-lines.js). There is no separate NCA to type in.
    // Every change to that total is logged here as a revision, by whoever made it. Changes by the same
    // person within 10 minutes update their newest revision instead of adding one per keystroke.
    // Revisions rejected under the old approval process never count.
    const NCA_EDIT_MS = 10 * 60 * 1000;
    const ncaCounts = v => v.status !== 'REJECTED';
    function latestNca() { return [...appState.ncaVersions].reverse().find(ncaCounts); }
    function ncaEditable(v) { return ncaCounts(v) && Number.isFinite(v.savedAt) && Date.now() - v.savedAt < NCA_EDIT_MS; }
    // After the NCA changes, everything that follows it is worked out again
    function ncaChanged() {
      recalculateCommercial();
      refreshAll();
    }
    // Log the lines' total as the NCA when it has moved. reason says what changed it
    function logNcaFromLines(reason) {
      if (typeof window.liveLinesTotal !== 'function') return;
      const qty = Math.round(window.liveLinesTotal() * 100) / 100;
      if (!(qty > 0)) return;
      const last = latestNca();
      if (last && Math.abs(last.qty - qty) < 0.005) return;
      const by = ROLES[appState.role];
      const newest = appState.ncaVersions[appState.ncaVersions.length - 1];
      if (newest && newest === last && newest.auto && newest.by === by && ncaEditable(newest)) {
        Object.assign(newest, { qty, date: DEMO_TODAY, reason });
      } else {
        const version = Math.max(0, ...appState.ncaVersions.map(v => v.version)) + 1;
        appState.ncaVersions.push({ version, ref: `NCA-REV-${version}`, date: DEMO_TODAY, qty, reason, status: 'APPROVED', decidedAt: DEMO_TODAY, savedAt: Date.now(), by, auto: true });
      }
      logActivity(`NCA now ${fmtNum(qty)} m² (${reason})`);
    }
    window.logNcaFromLines = logNcaFromLines;
    function renderNca() {
      let prev = null;
      const rows = appState.ncaVersions.map(v => {
        const counts = ncaCounts(v);
        const delta = prev === null || !counts ? '—' : `${v.qty - prev >= 0 ? '+' : ''}${fmtNum(v.qty - prev)} m²`;
        if (counts) prev = v.qty;
        const reason = counts ? esc(v.reason) : `<span class="line-through text-slate-400">${esc(v.reason)}</span> <span class="text-[11px] text-rose-700">rejected${v.rejectReason ? `: ${esc(v.rejectReason)}` : ''}</span>`;
        return [`v${v.version}`, esc(v.date), `<span class="font-mono font-bold${counts ? '' : ' line-through text-slate-400'}">${fmtNum(v.qty)}</span>`, delta, reason, esc(v.by || '')];
      });
      $('nca-history').innerHTML = table(['Version', 'Date', 'Qty (m²)', 'Change', 'Reason', 'By'], [...rows].reverse());
      const cur = latestNca();
      $('bd-nca-pill').textContent = cur ? `NCA v${cur.version} · ${fmtNum(cur.qty)} m²` : 'No NCA yet';
    }

    // =========================================================================
    // TAB NAVIGATION
    // =========================================================================
    // Panel ids keep their original numbers (5 is gone); the step bar shows the visible step numbers
    function switchTab(stepNum) {
      if (!tabAllowed(stepNum)) {
        notify(`${ROLES[appState.role]} does not have access to that page. Ask an administrator for the role.`, 'error');
        return;
      }
      appState.activeTab = stepNum;
      for (let i = 1; i <= 22; i++) {
        const panel = document.getElementById(`step-panel-${i}`);
        const btn = document.getElementById(`tab-btn-${i}`);
        if (!panel) continue;
        const on = i === stepNum;
        panel.classList.toggle('hidden', !on);
        if (!btn) continue;
        btn.classList.toggle('step-btn-active', on);
        btn.classList.toggle('step-btn-inactive', !on);
        if (on) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
      }
      refreshAll();
      if (stepNum === 14) renderRules();
      refreshIcons();
      window.scrollTo(0, 0);
    }

    // =========================================================================
    // STEP 1: PROPAGATE BD CONTEXT TO ALL SUBSEQUENT TABS
    // =========================================================================
    function propagateBDData() {
      appState.projectName = document.getElementById('bd-project-name').value || 'Unnamed Project';
      appState.buildingName = document.getElementById('bd-building-name').value.trim();
      appState.countryName = document.getElementById('bd-country-name')?.value.trim() || '';
      appState.picName = document.getElementById('bd-pic-name')?.value.trim() || '';
      appState.formworkType = document.getElementById('bd-formwork-type').value;
      appState.productType = document.getElementById('bd-product-type').value;
      appState.projectNo = $('bd-project-no').value.trim();
      appState.projectStatus = projectStatusOf($('bd-status').value);
      appState.poNo = $('bd-po-no').value.trim();
      // Identified shows the Identified date; Quoted, Confirmed and On Hold show the NCA date
      const identified = appState.projectStatus === 'Identified';
      $('bd-nca-date-wrap').classList.toggle('hidden', identified);
      $('bd-identified-date-wrap').classList.toggle('hidden', !identified);

      // A project number like 260011 is project 26001, stream 1
      const code = appState.projectNo;
      const streamNo = /^\d{6,7}$/.test(code) ? parseInt(code.slice(5), 10) : 0;
      $('bd-project-no-hint').textContent = streamNo ? `Project ${code.slice(0, 5)}, Stream ${streamNo} (filled in automatically)` : 'Use 6 or 7 digits so the stream fills in, for example 260011';

      const rawStreams = document.getElementById('bd-streams-input').value;
      const rawBlocks = document.getElementById('bd-blocks-input').value;
      appState.streams = rawStreams.split(',').map(s => s.trim()).filter(Boolean);
      // One stream per tower / block on BD's lines (18 Dec 2026)
      if (typeof window.towerStreams === 'function' && (appState.mr11Lines || []).length) appState.streams = [...new Set(window.towerStreams().values())].sort((x, y) => parseFloat(x.replace(/\D/g, '')) - parseFloat(y.replace(/\D/g, '')));
      appState.blocks = rawBlocks.split(',').map(b => b.trim()).filter(Boolean);
      if (appState.streams.length === 0) appState.streams = ['Stream 1'];
      if (appState.blocks.length === 0) appState.blocks = ['Block A'];

      const fill = FORMWORK_FILL[appState.formworkType];
      $('bd-colour-hint').innerHTML = `In MR11 this row shows <strong style="color:${PRODUCT_FONT[appState.productType]}">${esc(appState.productType)}</strong> as its font colour and ${fill ? `<span class="px-1.5 rounded" style="background:${fill}">${esc(appState.formworkType)}</span>` : esc(appState.formworkType) + ' (no fill)'} as its fill colour.`;

      // Update Global Header Context Ribbon
      document.getElementById('ctx-project').textContent = appState.projectName;
      const bEl = document.getElementById('ctx-building'); if (bEl) bEl.textContent = appState.buildingName;
      const cpEl = document.getElementById('ctx-country-pic');
      if (cpEl) cpEl.textContent = `${appState.countryName} / ${appState.picName}`;
      document.getElementById('ctx-streams').textContent = appState.streams.join(', ');
      document.getElementById('ctx-blocks').textContent = appState.blocks.join(', ');
      document.getElementById('ctx-formwork').textContent = appState.formworkType;
      document.getElementById('ctx-product').textContent = appState.productType;

      // Update Step 2 Finance labels

      // Update Step 3, 4, 6, 7 Project Titles
      document.getElementById('des-proj-title').textContent = appState.projectName;
      document.getElementById('des-bldg-title').textContent = appState.buildingName;
      document.getElementById('pwa-prod-proj-tag').textContent = appState.projectName;

      // Populate all downstream Stream & Block dropdown selectors
      const streamSelectIds = ['des-stream-select', 'prod-stream-select'];
      streamSelectIds.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        const currentVal = el.value;
        el.innerHTML = appState.streams.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
        if (appState.streams.includes(currentVal)) el.value = currentVal;
      });

      const blockSelectIds = ['des-block-select', 'prod-block-select'];
      blockSelectIds.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        const currentVal = el.value;
        el.innerHTML = appState.blocks.map(b => `<option value="${esc(b)}">${esc(b)}</option>`).join('');
        if (appState.blocks.includes(currentVal)) el.value = currentVal;
      });

      refreshAll();
    }

    // =========================================================================
    // STEP 1 & 2: DYNAMIC COMMERCIAL PRICING & PLANT CAPACITY CHECK
    // =========================================================================
    function recalculateCommercial() {
      // The NCA is the total of the MR11 lines (Shell Plan's actuals, else BD's estimates); a project
      // with no lines yet keeps its last logged NCA
      const linesM2 = typeof window.liveLinesTotal === 'function' && (appState.mr11Lines || []).length ? window.liveLinesTotal() : 0;
      const area = (linesM2 > 0 ? Math.round(linesM2 * 100) / 100 : (latestNca()?.qty || 0));
      $('bd-nca-area').value = area;
      // Selling prices are per MR11 line, in USD (mr11-lines.js). The hidden project price is the one
      // saved before that (in its old currency, converted at the sample rate), and lines saved with no
      // price of their own keep it.
      const priceInput = Math.max(0, parseFloat(document.getElementById('bd-base-price').value) || 0);
      const currency = $('bd-price-currency').value;
      appState.legacyBasePrice = priceInput / (USD_RATES[currency] || 1);
      let basePrice = appState.legacyBasePrice;
      // LME type, contract LME, aluminium and freight are set per product type, and props per line
      // (mr11-lines.js). These hidden project fields hold the values saved before that, and are the
      // starting values for product types and lines that have none of their own yet.
      const defaults = {
        props: Math.max(0, parseFloat(document.getElementById('bd-props-acc')?.value) || 0),
        lmeMode: document.getElementById('bd-lme-mode').value,
        lmeBase: parseFloat(document.getElementById('bd-lme-base').value),
        freezeAdj: parseFloat($('bd-freeze-adj').value) || 0,
        aluminium: parseFloat($('bd-aluminium').value) || 0,
        freight: parseFloat(document.getElementById('bd-surcharge-m2').value) || 0
      };
      appState.pricingDefaults = defaults;
      // The LME cash price is the system figure an administrator keys in each day
      const lmeToday = Number(appState.lmeCash?.value) || 0;
      appState.lmeToday = lmeToday;
      // The project's figures are the lines' product types weighted by m²
      const mix = typeof window.liveTypeMix === 'function' ? window.liveTypeMix() : null;
      let lmeAdj = 0;
      if (defaults.lmeMode === 'Variable' && !isNaN(defaults.lmeBase)) lmeAdj = ((lmeToday - defaults.lmeBase) / 1000) * 21.5;
      else if (defaults.lmeMode === 'Freeze') lmeAdj = defaults.freezeAdj;
      let propsAcc = defaults.props, aluminium = defaults.aluminium, surcharge = defaults.freight, lmeMode = defaults.lmeMode, lmeBase = defaults.lmeBase, hasRate = !isNaN(defaults.lmeBase);
      if (mix) ({ base: basePrice, props: propsAcc, lmeAdj, aluminium, freight: surcharge, lmeMode, lmeBase, hasRate } = mix);

      const finalUnitRate = basePrice + propsAcc + lmeAdj + aluminium + surcharge;
      const totalContract = area * finalUnitRate;

      appState.ncaArea = area;
      appState.basePrice = basePrice;
      appState.propsAcc = propsAcc;
      appState.aluminium = aluminium;
      appState.lmeMode = lmeMode;
      appState.lmeBase = isNaN(lmeBase) ? 0 : lmeBase;
      appState.lmeHasRate = hasRate;
      appState.surchargeM2 = surcharge;
      appState.lmeAdjM2 = lmeAdj;
      appState.finalUnitRate = finalUnitRate;
      appState.totalContractValue = totalContract;

      // Update Step 1 Summary
      document.getElementById('summary-area').textContent = area > 0 ? area.toFixed(2) + ' m²' : '-';
      document.getElementById('summary-base').textContent = formatUSD(basePrice) + ' / m²';
      const propsEl = document.getElementById('summary-props');
      if (propsEl) propsEl.textContent = '+' + formatUSD(propsAcc) + ' / m²';
      document.getElementById('summary-lme').textContent = (lmeAdj >= 0 ? '+$' : '-$') + Math.abs(lmeAdj).toFixed(3) + ' / m²';
      $('summary-aluminium').textContent = (aluminium >= 0 ? '+$' : '-$') + Math.abs(aluminium).toFixed(3) + ' / m²';
      document.getElementById('summary-surcharge').textContent = '+$' + surcharge.toFixed(3) + ' / m²';
      // New formwork only: no new line, no final price per m² (BD, 16 Dec 2026)
      const finalNew = mix ? mix.finalNew : finalUnitRate;
      document.getElementById('summary-unit-rate').textContent = finalNew === null ? '-' : formatUSD(finalNew) + ' / m²';
      document.getElementById('summary-total-contract').textContent = formatUSD(totalContract);
      renderLmeCashView();
      if ($('market-cards') && !$('market-cards').contains(document.activeElement)) renderMarket();
      renderRulesLme();

      const terms = termsList();
      $('summary-terms-preview').innerHTML = terms.map(t => `<div class="flex justify-between"><span>M${t.idx + 1} ${esc(t.type)} (${fmtNum(t.pct, 0)}%):</span><strong class="text-white font-mono">${formatUSD(t.amount)}</strong></div>`).join('');

      // Update Global Header
      document.getElementById('ctx-area').textContent = area > 0 ? area.toFixed(2) + ' m²' : '-';
      document.getElementById('ctx-contract').textContent = formatUSD(totalContract);

      // Update Step 2 Finance Totals
      document.getElementById('fin-banner-total').textContent = formatUSD(totalContract);
      document.getElementById('fin-table-header-total').textContent = formatUSD(totalContract);
      applyDesignWarning();

      recalculateDCF();
      updateShellPlanCard();
    }
    function renderBdWarnings() {
      const w = [];
      if (!appState.lmeHasRate) w.push('A tower has Variable LME with no contract LME rate. Fill it in under Contract LME by tower.');
      const unpriced = typeof window.linesWithoutPrice === 'function' ? window.linesWithoutPrice() : [];
      if (unpriced.length) w.push(`${unpriced.length === 1 ? 'Line' : 'Lines'} ${unpriced.join(', ')} ${unpriced.length === 1 ? 'has' : 'have'} no selling price. Enter it on the line.`);
      const termsTotal = termsList().reduce((a, t) => a + t.pct, 0);
      if (Math.abs(termsTotal - 100) >= 0.001) w.push(`Payment terms total ${fmtNum(termsTotal, 0)}%. They must total 100%.`);
      if ($('bd-nca-date').value && $('bd-po-date').value && $('bd-nca-date').value < $('bd-po-date').value) w.push('NCA date is before the PO date.');
      $('bd-warnings').innerHTML = w.map(t => `<div class="px-2.5 py-1.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-semibold">⚠ ${esc(t)}</div>`).join('');
    }
    // =========================================================================
    // STEP 3: SHELL PLAN & DESIGN DATE LOGIC + DCF CALCULATOR
    // =========================================================================
    // Counts Monday to Friday, including both end dates
    function calcBusinessDays(startStr, endStr) {
      if (!startStr || !endStr) return 0;
      const total = daysBetween(startStr, endStr);
      if (isNaN(total)) return 0;
      if (total < 0) return total;
      let days = 0;
      for (let i = 0; i <= total; i++) {
        if (![0, 6].includes(new Date(addDays(startStr, i) + 'T00:00:00Z').getUTCDay())) days++;
      }
      return days;
    }

    function setDateBanner(bannerId, textId, ok, html) {
      $(bannerId).className = `dc-check ${ok ? 'is-ok' : 'is-bad'}`;
      $(textId).innerHTML = html;
    }

    function validateShellPlanSchedule() {
      const s = $('sp-start-date').value, sub = $('sp-sub-date').value, e = $('sp-est-date').value, a = $('sp-act-date').value;
      const status = $('sp-rev-select').value;
      if (s && e && e < s) {
        setDateBanner('sp-validation-banner', 'sp-validation-text', false, '<strong>Refused:</strong> the est. completion date is before the start date.');
      } else if (a && sub && a < sub) {
        setDateBanner('sp-validation-banner', 'sp-validation-text', false, '<strong>Refused:</strong> the approved date must be on or after the submission date.');
      } else if (/^(Approved|Reapprove)$/.test(status) && !a) {
        setDateBanner('sp-validation-banner', 'sp-validation-text', false, '<strong>Refused:</strong> an approved status needs an approved date.');
      } else {
        setDateBanner('sp-validation-banner', 'sp-validation-text', true, s && (a || e) ? `Dates valid · ${calcBusinessDays(s, a || e)} business days from start` : 'No dates yet: start with the start date');
      }
      const clock = appState.rules.shellPlanClockDays;
      const used = daysBetween(s, a || DEMO_TODAY);
      $('sp-clock-pill').textContent = s ? `Shell-plan clock: ${used} of ${clock} days${a ? ' (approved)' : ''}` : 'Shell-plan clock: not started';
      // Green once approved in time, amber while the clock runs, red when it has run out
      $('sp-clock-pill').dataset.state = used > clock ? 'late' : a ? 'ok' : 'running';
      refreshAll();
    }
    // The whole project's revisions from before each stream and building type had its own
    function renderShellHistory() {
      $('sp-history').innerHTML = appState.shellRevisions.map(r => `<div class="dc-log-row"><span><strong>Whole project, rev ${esc(window.revLetter(r.rev))}</strong> ${esc(r.status)}${r.remarks ? ` · ${esc(r.remarks)}` : ''}</span><span class="dc-mono">${esc(r.date)}</span></div>`).join('');
    }

    function updateShellPlanCard() {
      document.getElementById('sp-load-output').textContent = `${fmtNum(appState.ncaArea)} m²`;
    }

    function designDatesValid() {
      const s = $('des-start-date').value, e = $('des-est-date').value, a = $('des-act-date').value;
      if (s && e && e < s) return false;
      if (s && a && a < s) return false;
      return true;
    }
    function designIsComplete() { return $('des-status').value === 'Completed' && !!$('des-act-date').value && designDatesValid(); }

    // Est. completion is a date or TBC (Phase 1: "should be date or tbc"); TBC empties the date
    function syncDesignEstimate() {
      const tbc = $('des-est-tbc') && $('des-est-tbc').value === 'TBC', est = $('des-est-date');
      if (tbc && est.value) est.value = '';
      est.readOnly = tbc;
      est.classList.toggle('dc-tbc', tbc);
      est.title = tbc ? 'TBC: pick Date to enter one' : '';
    }
    // Design duration by day (Phase 1, worked out): start to actual completion, or to the estimate until then
    function showDesignDuration() {
      const box = $('des-duration');
      if (!box) return;
      const s = $('des-start-date').value, a = $('des-act-date').value, e = $('des-est-date').value;
      const end = a || e;
      box.textContent = s && end && end >= s ? `${daysBetween(s, end)} days${a ? '' : ' (est.)'}` : (s && $('des-est-tbc').value === 'TBC' ? 'TBC' : '-');
    }
    // Holing and accessories (Phase 1): completion on or after the start, and a Completed status needs its date
    function checkItemsDates() {
      [['holing', 'Holing'], ['acc', 'Accessories']].forEach(([k, name]) => {
        const box = $(`des-${k}-check`);
        if (!box) return;
        const st = $(`des-${k}-status`).value, s = $(`des-${k}-start`).value, d = $(`des-${k}-date`).value;
        let ok = true, html;
        if (s && d && d < s) { ok = false; html = `<strong>Check:</strong> the ${name.toLowerCase()} completion is before its start.`; }
        else if (st === 'Completed' && !d) { ok = false; html = `<strong>Check:</strong> ${name} is Completed but has no completion date.`; }
        else if (d && st && st !== 'Completed') { ok = false; html = `<strong>Check:</strong> ${name} has a completion date but its status is ${esc(st)}.`; }
        else html = s && d ? `${name} took <strong>${daysBetween(s, d)} days</strong>` : (st ? `${name}: ${esc(st)}` : `No ${name.toLowerCase()} status yet`);
        box.className = `dc-check ${ok ? 'is-ok' : 'is-bad'}`;
        box.querySelector('span').innerHTML = html;
      });
    }
    function validateItemsSchedule() { checkItemsDates(); refreshAll(); }

    function validateDesignSchedule() {
      syncDesignEstimate();
      showDesignDuration();
      checkItemsDates();
      const s = $('des-start-date').value, e = $('des-est-date').value, a = $('des-act-date').value;
      if (!designDatesValid()) {
        setDateBanner('des-validation-banner', 'des-validation-text', false, '<strong>Refused:</strong> completion must be on or after the start date.');
      } else if ($('des-status').value === 'Completed' && !a) {
        setDateBanner('des-validation-banner', 'des-validation-text', false, '<strong>Refused:</strong> a completion date is needed before the status can be Completed.');
      } else {
        setDateBanner('des-validation-banner', 'des-validation-text', true, s && (a || e) ? `Dates valid · design takes <strong>${calcBusinessDays(s, a || e)} business days</strong>` : 'No dates yet: start with the start date');
      }
      refreshAll();
    }

    function designWeight() { return $('des-dcf-multiplier').value === 'Complex' ? appState.rules.complexWeight : 1; }
    function recalculateDCF() {
      const mult = designWeight();
      const weighted = Math.round(appState.ncaArea * mult * 10) / 10;
      document.getElementById('des-dcf-output').textContent = `${weighted.toLocaleString()} m² (×${mult})`;
      $('des-cap-label').textContent = appState.rules.designCapacity.toLocaleString();
      refreshAll();
    }

    // Accessories & holing items, one SLA clock per item
    function itemDone(i) { return i.status === 'Completed' || (i.qtyReq > 0 && i.qtyDone >= i.qtyReq); }
    function slaOf(i) {
      const hours = appState.rules.accessoriesSlaHours;
      const start = new Date(i.slaStart);
      const end = itemDone(i) && i.completedAt ? new Date(i.completedAt) : DEMO_NOW;
      const used = (end - start) / 3600000;
      return { hours, used, left: hours - used, over: used > hours };
    }
    const hhmm = h => `${Math.floor(Math.abs(h))}h ${String(Math.round((Math.abs(h) % 1) * 60)).padStart(2, '0')}m`;
    function addItem() {
      if (!guard(['DESIGN', 'PRODUCTION'], 'add accessories and holing items')) return;
      const name = $('item-name').value.trim();
      const qty = parseFloat($('item-qty').value);
      if (!name || !(qty > 0)) { notify('Enter an item name and a required quantity above 0.', 'error'); return; }
      appState.items.push({ id: ++appState.nextId, row: $('item-row').value, kind: $('item-kind').value, name, qtyReq: qty, qtyDone: 0, status: 'Ongoing', slaStart: DEMO_NOW.toISOString(), completedAt: null });
      $('item-name').value = ''; $('item-qty').value = '';
      logActivity(`Added ${name} on ${rowLabel($('item-row').value)}`);
      refreshAll();
    }
    function updateItemDone(id, value) {
      const i = appState.items.find(x => x.id === id);
      i.qtyDone = Math.max(0, parseFloat(value) || 0);
      if (i.qtyDone >= i.qtyReq) { i.status = 'Completed'; i.completedAt = i.completedAt || DEMO_NOW.toISOString(); }
      else { i.status = 'Ongoing'; i.completedAt = null; }
      logActivity(`${i.name} on ${rowLabel(i.row)}: ${i.qtyDone} of ${i.qtyReq} done`);
      refreshAll();
    }
    function renderItems() {
      $('items-sla-pill').textContent = `SLA ${appState.rules.accessoriesSlaHours}h`;
      $('items-table').innerHTML = table(['MR11 Row', 'Kind', 'Item', 'Qty Done / Required', 'Status', 'SLA Clock'], appState.items.map(i => {
        const s = slaOf(i);
        const clock = itemDone(i)
          ? pill(s.over ? `DONE, ${hhmm(s.left)} OVER` : `DONE IN ${hhmm(s.used)}`, s.over ? 'amber' : 'emerald')
          : pill(s.over ? `${hhmm(s.left)} OVER` : `${hhmm(s.left)} LEFT`, s.over ? 'rose' : 'emerald');
        return [esc(rowLabel(i.row)), i.kind === 'HOLING' ? 'Holing' : 'Accessory', esc(i.name),
          `<input type="number" min="0" value="${i.qtyDone}" onchange="updateItemDone(${i.id}, this.value)" aria-label="Quantity done" class="w-20 px-1.5 py-0.5 border border-slate-300 rounded font-mono"> / <span class="font-mono">${i.qtyReq}</span>`,
          esc(itemDone(i) ? 'Completed' : i.status), clock];
      }));
    }

    // Design-load and plant capacity by month
    const DESIGN_BASE = [82000, 74000, 61000, 52000, 40000, 30000];
    const PLANT_BASE = [74200, 71000, 66000, 58000, 47000, 36000];
    function capacityByMonth() {
      const months = forecastInputs();
      const start = $('des-start-date').value, end = $('des-act-date').value || $('des-est-date').value;
      const span = start && end && end >= start ? daysBetween(start, end) + 1 : 0;
      return MONTH_KEYS.map((key, i) => {
        let days = 0;
        for (let d = 0; d < span; d++) if (addDays(start, d).startsWith(key)) days++;
        const design = DESIGN_BASE[i] + (span ? appState.ncaArea * designWeight() * days / span : 0);
        const plant = PLANT_BASE[i] + (months[i] || 0);
        return { label: MONTH_LABELS[i], key, design, plant, designPct: design / appState.rules.designCapacity * 100, plantPct: plant / appState.rules.productionCapacity * 100 };
      });
    }
    // =========================================================================
    // STEP 4: PANEL REGISTER, DAILY ACTUALS & PLANNING SERIES
    // =========================================================================
    function expandCodes(text) {
      const codes = [];
      text.split(',').map(t => t.trim()).filter(Boolean).forEach(token => {
        const m = /^([A-Za-z-]*)(\d+)\s+to\s+[A-Za-z-]*(\d+)$/i.exec(token);
        if (!m) { codes.push(token.toUpperCase()); return; }
        for (let n = parseInt(m[2], 10); n <= parseInt(m[3], 10); n++) codes.push((m[1] + String(n).padStart(m[2].length, '0')).toUpperCase());
      });
      return codes;
    }
    function panelM2AtOrPast(stage) {
      const from = PANEL_STAGES.indexOf(stage);
      return appState.panels.filter(p => PANEL_STAGES.indexOf(p.stage) >= from).reduce((a, p) => a + p.m2, 0);
    }
    function recordPanelActuals({ codesText, stage, date, sourceType, evidence, reason, source }) {
      if (!guard(['PRODUCTION', 'PLANNING', 'DISPATCH'], 'record panel actuals')) return false;
      if (!date || date > DEMO_TODAY) { notify('The date must be a real date and not in the future.', 'error'); return false; }
      const codes = expandCodes(codesText);
      if (!codes.length) { notify('Enter at least one panel code.', 'error'); return false; }
      const unknown = codes.filter(c => !appState.panels.some(p => p.code === c));
      if (unknown.length) { notify(`Refused: unknown panel code(s) ${unknown.join(', ')}. They are not in the Panel Register.`, 'error'); return false; }
      if (appState.rules.evidenceRequiredFor.includes(stage) && !evidence.trim()) { notify(`No evidence, no change: ${stage} updates need a source.`, 'error'); return false; }
      const panels = appState.panels.filter(p => codes.includes(p.code));
      const behind = panels.filter(p => PANEL_STAGES.indexOf(p.stage) >= PANEL_STAGES.indexOf(stage));
      if (behind.length) { notify(`Refused: ${behind.map(p => p.code).join(', ')} already reached ${behind[0].stage}.`, 'error'); return false; }
      panels.forEach(p => { p.stage = stage; });
      const m2 = panels.reduce((a, p) => a + p.m2, 0);
      appState.panelLog.unshift({ codes: codesText, m2, stage, date, source, reason });
      addUpdate(stage, appState.projectName, `${fmtNum(m2)} m² (${codesText})${reason ? `; ${reason}` : ''}`, sourceType, evidence, source);
      refreshAll();
      notify(`Saved ${fmtNum(m2)} m² for ${codesText}: now ${stage}`, 'success');
      return true;
    }
    function logFactoryBatch() {
      recordPanelActuals({ codesText: $('prod-serial-input').value, stage: $('prod-state-select').value, date: $('prod-date').value, sourceType: $('prod-source').value, evidence: $('prod-evidence').value, reason: $('prod-reason').value.trim(), source: 'Web' });
    }
    function renderPanels() {
      // Planning's register shows the stages up to Produced only (Aiteswar, 8 Dec 2026)
      const stages = PANEL_STAGES.slice(0, PANEL_STAGES.indexOf('PRODUCED') + 1);
      const blocks = [...new Set(appState.panels.map(p => p.block))];
      const rows = blocks.map(b => [esc(b), ...stages.map(s => {
        const m2 = appState.panels.filter(p => p.block === b && p.stage === s).reduce((a, p) => a + p.m2, 0);
        return `<span class="font-mono ${m2 ? 'font-bold' : 'text-slate-300'}">${fmtNum(m2, 1)}</span>`;
      })]);
      $('panel-rollup').innerHTML = table(['Tower / Block (m²)', ...stages], rows);
      $('prod-log-list').innerHTML = appState.panelLog.slice(0, 5).map(l => `<div class="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"><div><span class="font-mono font-bold text-slate-900">${esc(l.codes)}</span><span class="text-slate-500 ml-2">• ${fmtNum(l.m2, 1)} m² • ${esc(l.stage)} • ${esc(l.date)}</span></div>${pill(l.source, 'sky')}</div>`).join('');
      $('planning-table').innerHTML = table(['Series', 'Building', 'Area m²', 'Processed m²', 'Date', 'Pack', 'Stock', 'Order Status', 'Reason'],
        appState.planningSeries.map(s => [esc(s.series), esc(s.building), fmtNum(s.area), fmtNum(s.processed), esc(s.date), esc(s.pack), esc(s.stock), esc(s.status), esc(s.reason)]));
    }
    function addPlanningSeries() {
      if (!guard(['PLANNING'], 'save series')) return;
      const area = parseFloat($('ps-area').value), processed = parseFloat($('ps-processed').value);
      if (!$('ps-series').value.trim() || isNaN(area) || isNaN(processed)) { notify('Series, area and processed m² are required, and must be numbers.', 'error'); return; }
      if (processed < area && !$('ps-reason').value.trim()) { notify('A reason is required when an amount is not processed.', 'error'); return; }
      appState.planningSeries.unshift({ series: $('ps-series').value.trim(), building: $('ps-building').value.trim(), area, processed, date: $('ps-date').value, pack: $('ps-pack').value, stock: $('ps-stock').value, status: $('ps-status').value.trim(), reason: $('ps-reason').value.trim() });
      addUpdate('PROCESSED', appState.projectName, `${processed} m² in series ${$('ps-series').value.trim()}`, '', '', 'Web');
      ['ps-series', 'ps-building', 'ps-area', 'ps-processed', 'ps-status', 'ps-reason'].forEach(id => { $(id).value = ''; });
      notify('Series saved', 'success');
      refreshAll();
    }

    // =========================================================================
    // STEP 4: YARD EVIDENCE
    // =========================================================================
    function addEvidenceFiles(input) {
      const files = [...input.files];
      const bad = files.filter(f => !(f.type.startsWith('image/') || f.type === 'application/pdf') || f.size > 5 * 1024 * 1024);
      if (bad.length) notify(`Refused ${bad.map(f => f.name).join(', ')}: photos or PDF only, up to 5 MB each.`, 'error');
      files.filter(f => !bad.includes(f)).forEach(f => {
        if (appState.yardEvidence.length >= 5) { notify('At most 5 files can be attached.', 'error'); return; }
        appState.yardEvidence.push({ name: f.name, type: f.type === 'application/pdf' ? 'PDF' : 'Photo' });
      });
      input.value = '';
      renderYardEvidence();
    }
    function removeEvidence(index) { appState.yardEvidence.splice(index, 1); renderYardEvidence(); }
    function renderYardEvidence() {
      const hasAny = appState.yardEvidence.length > 0 || !!$('yard-ref').value.trim();
      $('yard-photo-badge').textContent = hasAny ? 'Attached' : 'Missing';
      $('yard-photo-badge').className = `px-2 py-0.5 rounded text-[10px] font-bold ${hasAny ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`;
      $('yard-evidence-list').innerHTML = appState.yardEvidence.map((e, i) => `<div class="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200"><span class="font-mono text-slate-700">${esc(e.name)} (${esc(e.type)})</span><button onclick="removeEvidence(${i})" class="text-rose-600 font-bold hover:underline">Remove</button></div>`).join('');
    }
    function markYardReady() {
      if (!appState.yardEvidence.length && !$('yard-ref').value.trim()) { notify('No evidence, no change: attach a file or give a reference first.', 'error'); return; }
      addUpdate('NOTE', appState.projectName, 'Yard entry marked ready', $('yard-source').value, $('yard-ref').value.trim() || appState.yardEvidence[0].name, 'Web');
      notify('Yard entry marked ready with evidence.', 'success');
      refreshAll();
    }

    // =========================================================================
    // DISPATCH: ROW NAMES, STOCK WAITING AND THE MONTHLY FORECAST
    // (The readiness gate, 4-way check, shipping form, ETD log and site receiving were removed on 18 Dec 2026)
    // =========================================================================
    function rowLabel(key) {
      if (key === 'LIVE') return appState.projectName;
      return referenceMR11Projects.find(r => r.key === key)?.customerProject.trim() || key;
    }
    function stockWaiting(r) { return Math.max(0, r.producedM2 - r.shippedM2); }
    // The open project's forecast on the six-month window: its MR11 lines' months added up
    function forecastInputs() {
      const months = [0, 0, 0, 0, 0, 0];
      if (typeof window.lineMonths === 'function') (appState.mr11Lines || []).forEach(l => window.lineMonths(l).forEach((v, i) => { months[i] += v; }));
      return months;
    }
    function forecastByMonthAllRows() {
      const rows = allMr11Rows().filter(r => !/Re-Design Only/.test(r.product));
      return MONTH_KEYS.map((_, i) => rows.reduce((a, r) => a + (r.monthsM2[i] || 0), 0));
    }
    function forecastNext8Weeks() {
      const byMonth = forecastByMonthAllRows();
      let total = 0;
      for (let d = 0; d < 56; d++) {
        const day = addDays(DEMO_TODAY, d);
        const i = MONTH_KEYS.indexOf(day.slice(0, 7));
        if (i < 0) continue;
        const [y, m] = day.split('-').map(Number);
        total += byMonth[i] / new Date(y, m, 0).getDate();
      }
      return total;
    }
    // =========================================================================
    // STEP 8: LIVE MR11 PIPELINE BUILDER & SHEETJS (.XLSX) MULTI-SHEET EXPORT
    // =========================================================================
    // A project's produced and shipped m² are what its MR11 lines hold in the Production and Dispatch
    // sheets (typed, Viacron upload or the mobile app)
    function lineSheetTotal(key, field) {
      return Object.values(appState[key] || {}).reduce((a, e) => a + (Number(e && e[field]) || 0), 0);
    }
    function getLiveRow1Record() {
      const monthsM2 = forecastInputs();
      const totalForecastM2 = monthsM2.reduce((a, b) => a + b, 0);

      const prodM2 = Math.round(lineSheetTotal('lineProduction', 'producedM2') * 100) / 100;
      const shipM2 = Math.round(lineSheetTotal('lineDispatch', 'shippedM2') * 100) / 100;
      const pendingM2 = Math.max(0, appState.ncaArea - shipM2);

      const spDate = document.getElementById('sp-act-date')?.value || document.getElementById('sp-due-date')?.value || document.getElementById('sp-est-date')?.value || '';
      const desDate = document.getElementById('des-act-date')?.value || document.getElementById('des-est-date')?.value || '';
      const incoterms = (document.getElementById('bd-incoterms')?.value || 'CIF').replace('Incoterms: ', '');

      const designValid = designIsComplete();
      const paymentValid = appState.advanceCleared;

      let readinessState = 'Got Payment & Design, Can Produce';
      if (paymentValid && !designValid) readinessState = 'Got Payment, Waiting Design';
      else if (!paymentValid && designValid) readinessState = 'No Payment, Got Design';
      else if (!paymentValid && !designValid) readinessState = 'Waiting Both Payment & Design';

      const adv = advanceTerm();
      return {
        key: 'LIVE',
        isLive: true,
        customerProject: appState.projectName,
        buildingStream: `${appState.buildingName} (${appState.streams[0] || 'S1'} / ${appState.blocks[0] || 'B1'})`,
        projectNo: appState.projectNo,
        country: appState.countryName,
        pic: appState.picName,
        status: appState.projectStatus,
        product: appState.productType,
        // Finance keeps the POs now (several per project); a project with none yet shows its old BD PO
        po: (appState.purchaseOrders || []).length ? appState.purchaseOrders.map(p => p.no).join(', ') : appState.poNo,
        priority: ($('bd-priority') || {}).value || '',
        ncaQty: appState.ncaArea,
        // Date of the newest NCA revision that counts (the original NCA when there are no revisions)
        ncaRevDate: latestNca()?.date || '',
        // Phase 1's PO, NCA and shell plan columns
        poDate: (appState.purchaseOrders || []).length ? [...new Set(appState.purchaseOrders.map(p => p.date).filter(Boolean))].join(', ') : (appState.poNo ? $('bd-po-date').value : ''),
        ncaDate: appState.projectStatus === 'Identified' ? '' : $('bd-nca-date').value,
        ncaOriginal: Number(appState.ncaVersions.find(ncaCounts)?.qty) || 0,
        ncaRemarks: latestNca()?.reason || '',
        shellApproved: $('sp-act-date').value,
        designFinal: parseFloat($('des-final-m2').value) || null,
        shortName: $('bd-short-name').value.trim(),
        location: $('bd-location').value.trim(),
        lmeType: appState.lmeMode,
        shellStatus: $('sp-rev-select').value,
        designStatus: $('des-status').value,
        paymentDate: appState.advanceCleared ? appState.advanceDate : '',
        processedDate: [...appState.planningSeries].map(x => x.date).sort().pop() || '',
        producedDate: [...appState.panelLog].filter(l => l.stage === 'PRODUCED').map(l => l.date).sort().pop() || '',
        dispatchDate: appState.lorries.filter(l => l.row === 'LIVE' && l.status === 'Departed').map(l => l.date).sort().pop() || '',
        etd: '',
        atd: '',
        paymentTerm: termsList().map(t => `${t.type} ${fmtNum(t.pct, 0)}%: ${formatUSD(t.amount)}`).join(' / '),
        advStatus: appState.advanceCleared ? `CLEARED (${fmtNum(adv.pct, 0)}%)` : 'PENDING (Awaiting Advance)',
        advancePct: adv.pct,
        shellDate: spDate,
        designDate: designValid ? desDate : 'DATE/GATE HOLD',
        lme: appState.lmeBase,
        incoterms: incoterms,
        basePrice: appState.basePrice,
        propsAcc: appState.propsAcc,
        lmeAdj: appState.lmeAdjM2,
        freightAdj: appState.surchargeM2,
        aluminium: appState.aluminium,
        finalPrice: appState.finalUnitRate,
        monthsM2: monthsM2,
        totalForecastM2: totalForecastM2,
        formworkSystem: appState.formworkType,
        producedM2: prodM2,
        shippedM2: shipM2,
        pendingM2: pendingM2,
        readinessState: readinessState
      };
    }

    function applyMr11Edits(row) {
      const r = { ...row, _pending: {} };
      appState.approvals.filter(a => a.row === r.key && a.type === 'EDIT').forEach(a => {
        if (a.status === 'PENDING') r._pending[a.field] = a.value;
        if (a.status === 'APPROVED') {
          // A later change by the department makes the edit lapse, and the department's value shows
          if (String(row[a.field]) !== String(a.base)) { a.status = 'LAPSED'; return; }
          r[a.field] = a.value;
        }
      });
      return r;
    }
    function allMr11Rows() {
      const track = (id, key, field) => Object.values(typeof window.mr11TrackOf === 'function' ? (window.mr11TrackOf(id, key) || {}) : {}).reduce((a, e) => a + (Number(e && e[field]) || 0), 0);
      const refs = referenceMR11Projects.filter(r => !r.deleted).map(r => {
        const producedM2 = Math.max(Number(r.producedM2) || 0, track(r.key, 'lineProduction', 'producedM2'));
        const shippedM2 = Math.max(Number(r.shippedM2) || 0, track(r.key, 'lineDispatch', 'shippedM2'));
        return { ...r, isLive: false, producedM2, shippedM2, totalForecastM2: r.monthsM2.reduce((a, b) => a + b, 0), pendingM2: Math.max(0, r.ncaQty - shippedM2) };
      });
      return [getLiveRow1Record(), ...refs].map(applyMr11Edits);
    }

    function renderMR11PipelineTab() {
      const tbody = document.getElementById('mr11-master-tbody');
      if (!tbody) return;

      const allRows = allMr11Rows();
      const liveRow = allRows[0];

      // Update active readiness badge
      const pillEl = document.getElementById('mr11-active-readiness-pill');
      if (pillEl) {
        pillEl.textContent = liveRow.readinessState;
        pillEl.className = liveRow.readinessState === 'Got Payment & Design, Can Produce'
          ? 'px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800'
          : 'px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800';
      }

      renderMr11Table(allRows);

      // Render 4-State Production Readiness Matrix
      const statesList = [
        'Got Payment & Design, Can Produce',
        'Got Payment, Waiting Design',
        'No Payment, Got Design',
        'Waiting Both Payment & Design'
      ];
      const matrixBody = document.getElementById('mr11-readiness-matrix-body');
      if (matrixBody) {
        matrixBody.innerHTML = statesList.map(st => {
          const matching = allRows.filter(r => r.readinessState === st);
          const sumM2 = matching.reduce((acc, r) => acc + r.ncaQty, 0);
          const sumUSD = matching.reduce((acc, r) => acc + (r.ncaQty * r.finalPrice), 0);
          const isRow1Here = liveRow.readinessState === st;
          return `
            <tr class="${isRow1Here ? 'bg-emerald-50 font-bold text-slate-900' : 'text-slate-600'}">
              <td class="py-2 px-3 border border-slate-200 font-sans">${st}</td>
              <td class="py-2 px-3 text-right border border-slate-200">${sumM2.toFixed(2)} m²</td>
              <td class="py-2 px-3 text-right border border-slate-200 text-emerald-700">${formatUSD(sumUSD)}</td>
              <td class="py-2 px-3 text-center border border-slate-200">${isRow1Here ? '✓ ACTIVE ROW 1' : '—'}</td>
            </tr>
          `;
        }).join('');
      }

      // Render Product Type Subtotals
      const productCategories = [
        'MFE New',
        'MFE Used (Refurbished)',
        'Re-Design Only (Non-physical Despatch)',
        'Direct',
        'Modification'
      ];
      const prodBody = document.getElementById('mr11-product-summary-body');
      let grandUSD = 0;
      if (prodBody) {
        prodBody.innerHTML = productCategories.map(cat => {
          const matching = allRows.filter(r => r.product === cat);
          const sumM2 = matching.reduce((acc, r) => acc + r.ncaQty, 0);
          const sumUSD = matching.reduce((acc, r) => acc + (r.ncaQty * r.finalPrice), 0);
          const sumShip = matching.reduce((acc, r) => acc + r.shippedM2, 0);
          grandUSD += sumUSD;
          const isCurrent = liveRow.product === cat;
          return `
            <tr class="${isCurrent ? 'bg-sky-50 font-bold text-slate-900' : 'text-slate-600'}">
              <td class="py-2 px-3 border border-slate-200 font-sans">${cat} ${isCurrent ? '(Includes Row 1)' : ''}</td>
              <td class="py-2 px-3 text-right border border-slate-200">${sumM2.toFixed(2)} m²</td>
              <td class="py-2 px-3 text-right border border-slate-200 text-emerald-700">${formatUSD(sumUSD)}</td>
              <td class="py-2 px-3 text-right border border-slate-200">${sumShip.toFixed(2)} m²</td>
            </tr>
          `;
        }).join('');
      }
      const grandBadge = document.getElementById('mr11-grand-total-badge');
      if (grandBadge) grandBadge.textContent = 'Pipeline Total: ' + formatUSD(grandUSD);
    }

    // MR11 edits, row deletes, comments and the team notes board
    function toggleEditMode() {
      appState.editMode = !appState.editMode;
      $('mr11-edit-btn').textContent = `Editing: ${appState.editMode ? 'on' : 'off'}`;
      if (appState.editMode) notify(isAdmin() ? 'Click an outlined cell. Your edits apply at once and are logged.' : 'Click an outlined cell. Your change goes for approval.', 'info');
      renderMR11PipelineTab();
    }
    function startCellEdit(key, field) {
      const row = allMr11Rows().find(r => r.key === key);
      askModal({
        title: `Edit ${MR11_FIELD_LABELS[field]}`, desc: isAdmin() ? 'As an administrator your edit applies at once and is logged.' : 'Your change waits for an administrator. The cell shows it as waiting.',
        label: `${rowLabel(key)}: new value`, confirm: isAdmin() ? 'Apply Edit' : 'Send for Approval', value: row[field],
        onOk: value => {
          // Status takes one of the four project statuses
          if (field === 'status') {
            const s = PROJECT_STATUSES.find(x => x.toLowerCase() === String(value).trim().toLowerCase());
            if (!s) { notify(`Status must be ${PROJECT_STATUSES.join(', ')}.`, 'error'); return; }
            value = s;
          }
          const raw = key === 'LIVE' ? getLiveRow1Record() : referenceMR11Projects.find(r => r.key === key);
          if (isAdmin()) appState.approvals.filter(a => a.row === key && a.field === field && a.status === 'APPROVED').forEach(a => { a.status = 'REPLACED'; });
          const entry = { id: ++appState.nextId, type: 'EDIT', row: key, field, value, base: raw[field], before: row[field], by: ROLES[appState.role], when: nowStamp(), status: isAdmin() ? 'APPROVED' : 'PENDING' };
          appState.approvals.unshift(entry);
          logActivity(`${isAdmin() ? 'Edited' : 'Requested edit of'} ${MR11_FIELD_LABELS[field]} on ${rowLabel(key)}: "${entry.before}" to "${value}"`);
          refreshAll();
        }
      });
    }
    function requestRowDelete(key) {
      askModal({
        title: 'Delete MR11 Row', desc: `Deleting ${rowLabel(key)} also deletes it from the BD online entry. ${isAdmin() ? 'It applies at once and can be undone.' : 'It waits for an administrator.'}`,
        label: 'Reason', confirm: isAdmin() ? 'Delete Row' : 'Send for Approval', min: 3,
        onOk: reason => {
          const entry = { id: ++appState.nextId, type: 'DELETE', row: key, reason, by: ROLES[appState.role], when: nowStamp(), status: isAdmin() ? 'APPROVED' : 'PENDING' };
          appState.approvals.unshift(entry);
          if (isAdmin()) referenceMR11Projects.find(r => r.key === key).deleted = true;
          logActivity(`${isAdmin() ? 'Deleted' : 'Requested delete of'} ${rowLabel(key)}: ${reason}`);
          refreshAll();
        }
      });
    }
    function decideApproval(id, approve) {
      if (!guard(['ADMIN'], 'decide approvals')) return;
      const a = appState.approvals.find(x => x.id === id);
      if (approve) {
        appState.approvals.filter(x => x !== a && x.type === 'EDIT' && x.row === a.row && x.field === a.field && x.status === 'APPROVED').forEach(x => { x.status = 'REPLACED'; });
        a.status = 'APPROVED';
        if (a.type === 'DELETE') referenceMR11Projects.find(r => r.key === a.row).deleted = true;
        logActivity(`Approved ${a.type === 'DELETE' ? 'delete of' : 'edit on'} ${rowLabel(a.row)} from ${a.by}`);
        refreshAll();
        return;
      }
      askModal({
        title: 'Reject Change', desc: 'A rejection needs a reason, and the person who asked sees it.', label: 'Reason', confirm: 'Reject', min: 3,
        onOk: reason => {
          a.status = 'REJECTED'; a.rejectReason = reason;
          logActivity(`Rejected change on ${rowLabel(a.row)}: ${reason}`);
          refreshAll();
        }
      });
    }
    function undoApproval(id) {
      if (!guard(['ADMIN'], 'undo approved changes')) return;
      const a = appState.approvals.find(x => x.id === id);
      a.status = 'UNDONE';
      if (a.type === 'DELETE') referenceMR11Projects.find(r => r.key === a.row).deleted = false;
      logActivity(`Undid ${a.type === 'DELETE' ? 'delete of' : 'edit on'} ${rowLabel(a.row)}`);
      refreshAll();
    }
    function renderApprovals() {
      const tone = { PENDING: 'amber', APPROVED: 'emerald', REJECTED: 'rose', UNDONE: 'slate', LAPSED: 'slate', REPLACED: 'slate' };
      $('approvals-list').innerHTML = appState.approvals.length ? appState.approvals.map(a => {
        const what = a.type === 'DELETE' ? `Delete row: ${esc(a.reason)}` : `${MR11_FIELD_LABELS[a.field]}: "${esc(a.before)}" to "${esc(a.value)}"`;
        const buttons = a.status === 'PENDING'
          ? `<button onclick="decideApproval(${a.id}, true)" class="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-bold">Approve</button><button onclick="decideApproval(${a.id}, false)" class="px-2.5 py-1 rounded border border-rose-300 text-rose-700 text-[11px] font-semibold">Reject</button>`
          : a.status === 'APPROVED' ? `<button onclick="undoApproval(${a.id})" class="px-2.5 py-1 rounded border border-slate-300 text-slate-700 text-[11px] font-semibold">Undo</button>` : '';
        return `<div class="p-3 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div><strong>${esc(rowLabel(a.row))}</strong> • ${what}<div class="text-[11px] text-slate-500">${esc(a.by)} • ${esc(a.when)}${a.rejectReason ? ` • Rejected: ${esc(a.rejectReason)}` : ''}${a.status === 'LAPSED' ? ' • The department changed this value, so the edit lapsed' : ''}</div></div>
          <div class="flex items-center gap-1.5">${pill(a.status, tone[a.status])}${buttons}</div>
        </div>`;
      }).join('') : '<p class="text-slate-400">No changes waiting. Turn on "Editing" in Master Schedule as a non-admin to send one.</p>';
      $('updates-list').innerHTML = appState.updates.map(u => `<div class="p-2.5 rounded-lg border border-slate-200 flex justify-between gap-2">
        <div><strong>${esc(u.kind)}</strong> • ${esc(u.row)}: ${esc(u.detail)}<div class="text-[11px] text-slate-500">${esc(u.who)} • ${esc(u.when)} • ${u.ref ? `Source: ${esc(u.sourceType)} ${esc(u.ref)}` : '<span class="text-amber-700 font-semibold">No source</span>'}</div></div>
        <div>${pill(u.source, u.source === 'Mobile' ? 'sky' : 'slate')}</div>
      </div>`).join('');
      $('activity-list').innerHTML = appState.activity.slice(0, 60).map(x => `<div class="p-2.5 rounded-lg border border-slate-200"><div>${esc(x.what)}</div><div class="text-[11px] text-slate-500">${esc(x.who)} • ${esc(x.when)}</div></div>`).join('');
    }
    let commentRowKey = null;
    function openComments(key) {
      commentRowKey = key;
      $('comment-title').textContent = `Comments: ${rowLabel(key)}`;
      renderCommentList();
      $('comment-modal').classList.remove('hidden');
      $('comment-modal').classList.add('flex');
    }
    function closeComments() {
      $('comment-modal').classList.add('hidden');
      $('comment-modal').classList.remove('flex');
    }
    function renderCommentList() {
      const list = appState.comments[commentRowKey] || [];
      $('comment-list').innerHTML = list.length ? list.map(c => `<div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200"><div>${esc(c.text)}</div><div class="text-[11px] text-slate-500">${esc(c.who)} • ${esc(c.when)}</div></div>`).join('') : '<p class="text-slate-400">No comments yet.</p>';
    }
    function addComment() {
      const text = $('comment-input').value.trim();
      if (!text) return;
      (appState.comments[commentRowKey] = appState.comments[commentRowKey] || []).push({ who: ROLES[appState.role], when: nowStamp(), text });
      $('comment-input').value = '';
      renderCommentList();
      renderMR11PipelineTab();
    }
    function addTeamNote() {
      const text = $('note-input').value.trim();
      if (!text) return;
      appState.notes.unshift({ who: ROLES[appState.role], when: nowStamp(), text });
      $('note-input').value = '';
      renderNotes();
    }
    function renderNotes() {
      $('notes-list').innerHTML = appState.notes.map(n => `<div class="p-2.5 rounded-lg bg-slate-50 border border-slate-200"><div>${esc(n.text)}</div><div class="text-[11px] text-slate-500">${esc(n.who)} • ${esc(n.when)}</div></div>`).join('');
    }

    // Excel shows a figure that has no format yet as 1,000 or 1,000.50
    function withCommas(ws) {
      Object.keys(ws).forEach(k => { const c = ws[k]; if (k[0] !== '!' && c.t === 'n' && !c.z) c.z = Number.isInteger(c.v) ? '#,##0' : '#,##0.00'; });
    }
    function exportMR11Workbook() {
      if (typeof XLSX === 'undefined') {
        notify('SheetJS library is still loading. Please try again in a moment.', 'error');
        return;
      }

      const allRows = allMr11Rows();
      const liveRow = allRows[0];

      const wb = XLSX.utils.book_new();

      // SHEET 1: MR11 2026 Master Sheet
      const mr11Data = [
        ['SALES PIPELINE & ORDER BOOK (MR11) — GENERATED LIVE FROM SHELLFLOW'],
        ['Export Timestamp:', new Date().toISOString(), 'Active Project:', liveRow.customerProject, 'Contract Value:', liveRow.ncaQty * liveRow.finalPrice],
        []
      ];
      // The same columns as the table on the page (Phase 1's), with the Payment terms heading over its nine
      const cols = mr11Columns(), top = mr11Data.length;
      const lines = typeof mr11Lines === 'function' ? mr11Lines(allRows) : allRows;
      mr11Data.push(cols.map((c, i) => (c.under ? (cols[i - 1]?.under === c.under ? '' : c.under) : c.key)), cols.map(c => (c.under ? c.head : '')));
      lines.forEach(r => mr11Data.push(cols.map(c => ledgerCellValue(c, r, lines))));

      const wsMR11 = XLSX.utils.aoa_to_sheet(mr11Data);
      const first = cols.findIndex(c => c.under), last = cols.length - 1 - [...cols].reverse().findIndex(c => c.under);
      wsMR11['!merges'] = [{ s: { r: top, c: first }, e: { r: top, c: last } }, ...cols.flatMap((c, i) => (c.under ? [] : [{ s: { r: top, c: i }, e: { r: top + 1, c: i } }]))];
      formatLedgerNumbers(wsMR11, cols, top + 2);
      wsMR11['!cols'] = cols.map(c => ({ wch: Math.min(40, Math.max(10, c.key.length + 2)) }));
      withCommas(wsMR11);
      XLSX.utils.book_append_sheet(wb, wsMR11, 'MR11 2026');

      // SHEET 2: Summary & Gate Matrix
      const summaryAOA = [
        ['MR11 SUMMARY & 4-STATE PRODUCTION READINESS MATRIX'],
        [],
        ['Readiness State', 'Total Area (m²)', 'Total Value (USD)'],
        ...[
          'Got Payment & Design, Can Produce',
          'Got Payment, Waiting Design',
          'No Payment, Got Design',
          'Waiting Both Payment & Design'
        ].map(st => {
          const m = allRows.filter(r => r.readinessState === st);
          return [
            st,
            m.reduce((a, r) => a + r.ncaQty, 0),
            Number(m.reduce((a, r) => a + (r.ncaQty * r.finalPrice), 0).toFixed(2))
          ];
        }),
        [],
        ['Product Category Breakdown', 'Total Area (m²)', 'Total Value (USD)', 'Shipped Area (m²)'],
        ...[
          'MFE New',
          'MFE Used (Refurbished)',
          'Re-Design Only (Non-physical Despatch)',
          'Direct',
          'Modification'
        ].map(cat => {
          const m = allRows.filter(r => r.product === cat);
          return [
            cat,
            m.reduce((a, r) => a + r.ncaQty, 0),
            Number(m.reduce((a, r) => a + (r.ncaQty * r.finalPrice), 0).toFixed(2)),
            m.reduce((a, r) => a + r.shippedM2, 0)
          ];
        })
      ];
      const wsSummary = XLSX.utils.aoa_to_sheet(summaryAOA);
      withCommas(wsSummary);
      XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary & Gate Matrix');

      // SHEET 3: 8-Tab Operational Audit Trail
      const auditAOA = [
        ['SHELLFLOW WORKFLOW OPERATIONAL AUDIT LOG'],
        ['Step', 'Department', 'Key Metric / Field', 'Live Value', 'Guardrail Status'],
        ['Step 1', 'Business Development', 'Project / Building / Streams / Blocks', `${appState.projectName} — ${appState.buildingName} (${appState.streams.join(', ')})`, 'Propagated to Steps 2–8'],
        ['Step 1', 'Business Development', 'Formwork & Product Type', `${appState.formworkType} | ${appState.productType}`, 'Validated'],
        ['Step 1', 'Business Development', 'Total Contract Value', formatUSD(appState.totalContractValue), `${appState.ncaArea} m² × ${formatUSD(appState.finalUnitRate)}/m²`],
        ['Step 2', 'Finance', 'Payment Terms', liveRow.paymentTerm, appState.advanceCleared ? 'ADVANCE CLEARED' : 'AWAITING ADVANCE'],
        ['Step 3', 'Shellplan & Design', 'Shell Plan & Design Completion', `Shell: ${liveRow.shellDate} | Design: ${liveRow.designDate}`, `Dates checked; ${designWeight()}x DCF Weight`],
        ['Step 5', 'Production', 'Manufactured Area Logged', `${liveRow.producedM2.toFixed(2)} m²`, 'Panel Register & Evidence'],
        ['Step 6', 'Dispatch', 'Shipped Area', `${liveRow.shippedM2.toFixed(2)} m²`, 'Dispatch sheet'],
        ['Step 6', 'Dispatch', `Lorries (${appState.rules.lorryCapacityM2} m²/lorry)`, `${Math.ceil(forecastNext8Weeks() / appState.rules.lorryCapacityM2)} needed, next 8 weeks`, 'Monthly forecast']
      ];
      const wsAudit = XLSX.utils.aoa_to_sheet(auditAOA);
      XLSX.utils.book_append_sheet(wb, wsAudit, 'Workflow Audit');

      writeWithGlow(wb, 'MR11_Master_Schedule_Live.xlsx', ledgerGlowCells(cols, lines, top + 2));
      notify('Downloaded MR11_Master_Schedule_Live.xlsx with 3 sheets!', 'success');
    }

    // =========================================================================
    // REMINDERS & ALERTING ENGINE
    // =========================================================================
    function allReminders() {
      const lead = appState.rules.reminderLeadDays;
      const list = [];
      const add = (id, title, date, dept, leadDays = lead) => {
        if (!date || appState.doneReminders.includes(id)) return;
        const left = daysBetween(DEMO_TODAY, date);
        list.push({ id, title, date, dept, left, state: left < 0 ? 'OVERDUE' : left <= leadDays ? 'SOON' : 'LATER' });
      };
      const rules = appState.rules;
      if (!$('sp-act-date').value && $('sp-start-date').value) add('auto-shell', `Shell plan not approved: ${appState.projectName}`, addDays($('sp-start-date').value, rules.shellPlanClockDays), 'SHELLPLAN');
      if (designIsComplete() && !(lineSheetTotal('lineProduction', 'producedM2') > 0)) add('auto-d2p', `Design complete, production not started: ${appState.projectName}`, addDays($('des-act-date').value, rules.designToProductionDays), 'PRODUCTION');
      if (!$('des-act-date').value && $('des-est-date').value) add('auto-design', `Design completion due: ${appState.projectName}`, $('des-est-date').value, 'DESIGN');
      allMr11Rows().forEach(r => {
        if (r.producedM2 > r.shippedM2 && r.producedM2 > 0) {
          const from = r.isLive ? '2026-11-13' : '2026-11-02';
          add(`auto-sail-${r.key}`, `Manufactured stock waiting to sail: ${r.customerProject.trim()}`, addDays(from, rules.productionToSailingDays), 'DISPATCH');
        }
      });
      appState.items.filter(i => !itemDone(i)).forEach(i => {
        const end = new Date(new Date(i.slaStart).getTime() + rules.accessoriesSlaHours * 3600000);
        add(`auto-sla-${i.id}`, `SLA window ends: ${i.name} on ${rowLabel(i.row)}`, end.toISOString().slice(0, 10), i.kind === 'HOLING' ? 'PRODUCTION' : 'DESIGN');
      });
      appState.reminders.forEach(c => add(c.id, c.title, c.date, c.dept));
      return list.sort((a, b) => a.date.localeCompare(b.date));
    }
    function addReminder() {
      const title = $('rem-title').value.trim();
      if (!title || !$('rem-date').value) { notify('Enter a reminder and a date.', 'error'); return; }
      appState.reminders.push({ id: `own-${++appState.nextId}`, title, date: $('rem-date').value, dept: $('rem-dept').value });
      logActivity(`Added a reminder for ${ROLES[$('rem-dept').value]}: ${title} (${$('rem-date').value})`);
      $('rem-title').value = '';
      refreshAll();
    }
    function doneReminder(id) {
      const r = allReminders().find(x => x.id === id);
      appState.doneReminders.push(id);
      if (r) logActivity(`Reminder done: ${r.title}`);
      refreshAll();
    }
    function renderReminders() {
      const filter = $('reminder-filter').value;
      const tone = { OVERDUE: 'rose', SOON: 'amber', LATER: 'slate' };
      const list = allReminders().filter(r => !filter || r.dept === filter);
      $('reminders-list').innerHTML = list.length ? list.map(r => `<div class="p-3 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div><strong>${esc(r.title)}</strong><div class="text-[11px] text-slate-500">${ROLES[r.dept]} • Due ${esc(r.date)} (${r.left < 0 ? `${-r.left} day(s) over` : `in ${r.left} day(s)`})</div></div>
        <div class="flex items-center gap-1.5">${pill(r.state, tone[r.state])}<button onclick="doneReminder('${r.id}')" class="px-2.5 py-1 rounded border border-slate-300 text-slate-700 text-[11px] font-semibold">Done</button></div>
      </div>`).join('') : '<p class="text-slate-400">No reminders for this department.</p>';
    }

    function computeAlerts() {
      const alerts = [];
      const rules = appState.rules;
      // depts: department codes; null means the departments in server/alert-rules.js (ALERT_RULES)
      const add = (rule, severity, key, depts, message, tab) => alerts.push({ id: `${rule}:${key}`, rule, severity, depts: depts || ALERT_RULES[rule].depts, message, tab });
      const labelToCode = label => Object.keys(ROLES).find(k => ROLES[k] === label);
      const rows = allMr11Rows();

      capacityByMonth().forEach(m => {
        if (m.plantPct > 100) add('PRODUCTION_OVER_CAPACITY', 'HIGH', m.key, null, `${m.label}: ${fmtNum(m.plant, 0)} m² against ${fmtNum(rules.productionCapacity, 0)} m² plant capacity`, 3);
        if (m.designPct > 100) add('DESIGN_OVER_CAPACITY', 'MEDIUM', m.key, null, `${m.label}: ${fmtNum(m.design, 0)} weighted m² against ${fmtNum(rules.designCapacity, 0)} capacity`, 3);
      });
      allReminders().forEach(r => {
        if (r.state === 'OVERDUE') add('REMINDER_OVERDUE', 'MEDIUM', r.id, reminderDepts(r.dept), `${r.title} (due ${r.date})`, 10);
        if (r.state === 'SOON') add('REMINDER_SOON', 'LOW', r.id, reminderDepts(r.dept), `${r.title} (due ${r.date})`, 10);
      });
      rows.forEach(r => {
        const label = r.customerProject.trim();
        if (!/CLEARED/.test(r.advStatus) && stockWaiting(r) > 0) add('PAYMENT_HOLD', 'MEDIUM', r.key, null, `${label}: ${fmtNum(stockWaiting(r))} m² manufactured, waiting on the advance`, 2);
        if (r.paymentOverdue) add('PAYMENT_OVERDUE', 'HIGH', r.key, null, `${label}: the advance is overdue`, 2);
        // Design final differing from the NCA is normal, so it raises no alert
      });
      const liveShipped = rows[0].shippedM2;
      if (liveShipped > 0 && !$('sp-act-date').value) add('DISPATCH_BEFORE_SHELLPLAN', 'HIGH', 'LIVE', null, `${appState.projectName} was dispatched with no shell-plan approval date`, 3);
      appState.items.filter(i => !itemDone(i) && slaOf(i).over).forEach(i => add('ACCESSORY_SLA', 'HIGH', i.id, null, `${i.name} on ${rowLabel(i.row)} is ${hhmm(slaOf(i).left)} past its ${rules.accessoriesSlaHours}h SLA`, 3));
      appState.ncaVersions.forEach(v => {
        if (ncaCounts(v) && v.version > 1 && daysBetween(v.decidedAt || v.date, DEMO_TODAY) <= 14) add('NCA_CHANGED', 'HIGH', v.version, null, `NCA v${v.version} saved at ${fmtNum(v.qty)} m². Check your plans.`, 1);
      });
      if (lmeCashStale()) add('LME_STALE', 'MEDIUM', `${appState.lmeCash?.date || 'none'}-${DEMO_TODAY}`, null, `LME cash price was last set on ${appState.lmeCash?.date || 'no date'}. The automatic reading has not updated it today: an administrator can key in today's price on the Master Schedule, beside Ongoing / Past / All.`, 9);
      if (!appState.lmeHasRate) add('LME_NO_RATE', 'MEDIUM', 'LIVE', null, `${appState.projectName}: a tower has Variable LME with no contract LME rate`, 1);
      appState.updates.forEach((u, i) => {
        if (!u.ref && u.kind !== 'NOTE' && u.kind !== 'PROCESSED') add('EVIDENCE_MISSING', 'LOW', `${u.when}-${i}`, labelToCode(u.who) ? reminderDepts(labelToCode(u.who)) : [], `${u.kind} update on ${u.row} has no source`, 11);
        if (u.urgent) add('URGENT_INPUT', 'HIGH', `${u.when}-${i}`, null, `Urgent ${u.kind} update on ${u.row}: ${u.detail}`, 11);
      });
      // Resolved is shared by everyone; seen is each person's own (appState.mySeen)
      const seen = appState.mySeen || [];
      return alerts.map(a => {
        const depts = a.depts.length && a.severity === 'HIGH' ? [...a.depts, 'CEO'] : a.depts.slice();
        const decision = appState.alertDecisions[a.id] === 'RESOLVED' ? 'RESOLVED' : seen.includes(a.id) ? 'SEEN' : 'OPEN';
        return { ...a, depts, dept: depts.length ? depts.map(d => (d === 'CEO' ? 'Management' : ROLES[d] || d)).join(', ') : 'Administrators', decision, forMe: alertForMe(a.rule, depts) };
      });
    }
    // A reminder or update for Design also goes to Shell Plan, as before
    function reminderDepts(code) { return code === 'DESIGN' ? ['DESIGN', 'SHELLPLAN'] : code && code !== 'ADMIN' ? [code] : []; }
    // Full admins get every alert. Everyone else gets the alerts of their departments,
    // except the kinds a head (or an admin) switched off for them
    function alertForMe(rule, depts) {
      const roles = myRoles();
      if (roles.includes('ADMIN')) return true;
      const off = (appState.me && appState.me.alertsOff) || [];
      return !off.includes(rule) && depts.some(d => roles.includes(d));
    }
    function decideAlert(id, decision) {
      const seen = appState.mySeen = (appState.mySeen || []).filter(x => x !== id);
      if (decision === 'SEEN') {
        // Only for this person, so it is not logged or shared
        seen.unshift(id);
        if (typeof saveAlertSeen === 'function') saveAlertSeen(id, true);
        refreshAll();
        return;
      }
      if (decision === 'OPEN') {
        delete appState.alertDecisions[id];
        if (typeof saveAlertSeen === 'function') saveAlertSeen(id, false);
      } else appState.alertDecisions[id] = decision;
      logActivity(`Alert ${id} marked ${decision.toLowerCase()}`);
      refreshAll();
    }
    function renderAlerts() {
      const sev = $('alert-filter-sev').value, state = $('alert-filter-state').value;
      const order = { HIGH: 0, MEDIUM: 1, LOW: 2 };
      const tone = { HIGH: 'rose', MEDIUM: 'amber', LOW: 'slate' };
      const all = computeAlerts().filter(a => a.forMe).sort((a, b) => order[a.severity] - order[b.severity]);
      const list = all.filter(a => (!sev || a.severity === sev) && (state === 'ALL' || (state === 'RESOLVED' ? a.decision === 'RESOLVED' : a.decision !== 'RESOLVED')));
      $('alerts-list').innerHTML = list.length ? list.map(a => `<div class="p-3 rounded-lg border border-${tone[a.severity]}-200 bg-${tone[a.severity]}-50/40 flex flex-wrap items-center justify-between gap-2">
        <div><div class="flex items-center gap-1.5">${pill(a.severity, tone[a.severity])}<code class="font-mono font-bold text-slate-800">${a.rule}</code>${a.decision === 'SEEN' ? pill('SEEN', 'slate') : ''}</div>
          <div class="mt-1">${esc(a.message)}</div><div class="text-[11px] text-slate-500">For: ${esc(a.dept)}</div></div>
        <div class="flex items-center gap-1.5">
          <button onclick="switchTab(${a.tab})" class="px-2.5 py-1 rounded border border-slate-300 text-slate-700 text-[11px] font-semibold">Open</button>
          ${a.decision === 'OPEN' ? `<button onclick="decideAlert('${esc(a.id)}', 'SEEN')" class="px-2.5 py-1 rounded border border-slate-300 text-slate-700 text-[11px] font-semibold">Seen</button>` : ''}
          ${a.decision !== 'RESOLVED' ? `<button onclick="decideAlert('${esc(a.id)}', 'RESOLVED')" class="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-bold">Resolve</button>` : `<button onclick="decideAlert('${esc(a.id)}', 'OPEN')" class="px-2.5 py-1 rounded border border-slate-300 text-slate-700 text-[11px] font-semibold">Reopen</button>`}
        </div>
      </div>`).join('') : '<p class="text-slate-400">No alerts here. An alert clears itself when its cause is fixed.</p>';
      const open = all.filter(a => a.decision !== 'RESOLVED');
      const high = open.filter(a => a.severity === 'HIGH').length;
      $('header-alert-count').textContent = open.length;
      $('header-alert-btn').dataset.state = high ? 'high' : '';
      $('header-alert-btn').setAttribute('aria-label', `Open alerts: ${open.length} open, ${high} high`);
      $('header-alert-btn').title = `${open.length} open alerts, ${high} high`;
    }

    // =========================================================================
    // AUTOMATED REPORTING
    // =========================================================================
    function reportSheets() {
      const rows = allMr11Rows();
      const alerts = computeAlerts().filter(a => a.decision !== 'RESOLVED');
      const totalM2 = rows.reduce((a, r) => a + r.ncaQty, 0);
      const statuses = [...new Set(rows.map(r => r.status))];
      return {
        Summary: [['MR11 Weekly Report', DEMO_TODAY], [], ['Rows', rows.length], ['Total NCA m²', totalM2], ['Open alerts', alerts.length], ['Recipients', appState.rules.reportRecipients]],
        Pipeline: [['Status', 'Rows', 'm²'], ...statuses.map(s => { const m = rows.filter(r => r.status === s); return [s, m.length, m.reduce((a, r) => a + r.ncaQty, 0)]; })],
        Alerts: [['Level', 'Rule', 'For', 'Message'], ...alerts.map(a => [a.severity, a.rule, a.dept, a.message])],
        'Lorry Forecast': [['Month', 'Forecast m²', 'Lorries Needed'], ...MONTH_KEYS.map((key, i) => [MONTH_LABELS[i], forecastByMonthAllRows()[i], Math.ceil(forecastByMonthAllRows()[i] / appState.rules.lorryCapacityM2)])],
        'Design Capacity': [['Month', 'Design Load (Weighted m²)', 'Design Capacity', 'Active Plant m²', 'Plant Capacity'], ...capacityByMonth().map(m => [m.label, Math.round(m.design), appState.rules.designCapacity, Math.round(m.plant), appState.rules.productionCapacity])]
      };
    }
    function generateReport(trigger, date) {
      appState.reports.unshift({ id: ++appState.nextId, date: date || DEMO_TODAY, trigger, sheets: reportSheets() });
      logActivity(`Report generated (${trigger})`);
      if (appState.ready) { notify('Report saved. It would go to the recipients through the report webhook.', 'success'); refreshAll(); }
    }
    function downloadReport(id) {
      if (typeof XLSX === 'undefined') { notify('SheetJS library is still loading. Please try again in a moment.', 'error'); return; }
      const report = appState.reports.find(r => r.id === id);
      const wb = XLSX.utils.book_new();
      Object.entries(report.sheets).forEach(([name, aoa]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), name));
      XLSX.writeFile(wb, `MR11_Weekly_Report_${report.date}.xlsx`);
    }
    function renderReports() {
      const rows = allMr11Rows();
      const kpi = (label, value, tone) => `<div class="p-3.5 rounded-xl bg-${tone}-50 border border-${tone}-200"><span class="text-${tone}-700 font-semibold block">${label}</span><span class="text-lg font-extrabold font-mono text-slate-900">${value}</span></div>`;
      $('report-kpis').innerHTML = kpi('Pipeline m²', fmtNum(rows.reduce((a, r) => a + r.ncaQty, 0), 0), 'sky')
        + kpi('Lorries Needed, 8 Weeks', Math.ceil(forecastNext8Weeks() / appState.rules.lorryCapacityM2), 'indigo');
      $('reports-list').innerHTML = appState.reports.map(r => `<div class="p-3 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div><strong>Weekly Report, ${esc(r.date)}</strong><div class="text-[11px] text-slate-500">${esc(r.trigger)} • ${Object.keys(r.sheets).length} sheets • To: ${esc(appState.rules.reportRecipients)}</div></div>
        <button onclick="downloadReport(${r.id})" class="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold">Download Excel</button>
      </div>`).join('');
    }

    // =========================================================================
    // RULES (ADMIN)
    // =========================================================================
    const RULE_FIELDS = [
      ['productionCapacity', 'Plant capacity (m²/month, unweighted)', 'number'],
      ['designCapacity', 'Design capacity (weighted m²/month)', 'number', true],
      ['complexWeight', 'Complex DCF weight', 'number', true],
      ['paymentMatchTolerancePct', 'Payment match tolerance (%)', 'number', true],
      ['accessoriesSlaHours', 'Accessories & holing SLA (hours)', 'number', true],
      ['shellPlanClockDays', 'Shell plan clock (days to approval)', 'number', true],
      ['designToProductionDays', 'Design to production clock (days)', 'number', true],
      ['productionToSailingDays', 'Production to sailing clock (days)', 'number', true],
      ['reminderLeadDays', 'Reminder lead time (days)', 'number'],
      ['lorryCapacityM2', 'Lorry capacity (m²)', 'number', true],
      ['reportRecipients', 'Weekly report recipients', 'text']
    ];
    const RULE_SWITCHES = [
      ['weeklyReport', 'Save the weekly report every Monday'],
      ['sampleProjects', 'Show the four sample projects beside the BD project (for demonstrations)'],
      ['importOpen', 'Open the one-time go-live workbook import', true]
    ];
    function renderRules() {
      renderRulesLme();
      const admin = isAdmin();
      const disabled = admin ? '' : 'disabled';
      const confirmTag = '<span class="ml-1 text-[10px] font-bold text-amber-700">to confirm</span>';
      const fields = RULE_FIELDS.map(([key, label, type, open]) => `<div>
        <label for="rule-${key}" class="block font-semibold text-slate-700 mb-1">${label}${open ? confirmTag : ''}</label>
        <input id="rule-${key}" type="${type}" value="${esc(appState.rules[key])}" ${disabled} onchange="saveRule('${key}', this.value)" class="w-full px-3 py-2 border border-slate-300 rounded-lg ${type === 'number' ? 'font-mono' : ''} disabled:bg-slate-100">
      </div>`).join('');
      const switches = RULE_SWITCHES.map(([key, label, open]) => `<label class="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200"><input type="checkbox" ${appState.rules[key] ? 'checked' : ''} ${disabled} onchange="saveRule('${key}', this.checked)"><span>${label}${open ? confirmTag : ''}</span></label>`).join('');
      const kinds = ['SITE', 'PROCESSED', 'PRODUCED', 'DISPATCHED', 'DELIVERED'];
      const evidence = kinds.map(k => `<label class="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200"><input type="checkbox" ${appState.rules.evidenceRequiredFor.includes(k) ? 'checked' : ''} ${disabled} onchange="saveEvidenceRule('${k}', this.checked)"><span>${k}</span></label>`).join('');
      $('rules-form').innerHTML = `${fields}
        <div class="sm:col-span-2 lg:col-span-3 space-y-2 pt-2"><h3 class="text-xs font-bold uppercase text-slate-500">Switches</h3><div class="grid grid-cols-1 sm:grid-cols-2 gap-2">${switches}</div></div>
        <div class="sm:col-span-2 lg:col-span-3 space-y-2"><h3 class="text-xs font-bold uppercase text-slate-500">No Evidence, No Change Applies To</h3><div class="grid grid-cols-2 sm:grid-cols-5 gap-2">${evidence}</div></div>
        ${admin ? '' : '<p class="sm:col-span-2 lg:col-span-3 text-amber-700 font-semibold">Only administrators can change the rules.</p>'}`;
    }
    function afterRuleChange() {
      recalculateCommercial();
      validateShellPlanSchedule();
      applyDesignWarning();
      renderRules();
      refreshAll();
    }
    function saveRule(key, value) {
      if (!guard(['ADMIN'], 'change the rules')) return;
      const isText = typeof appState.rules[key] === 'string', isFlag = typeof appState.rules[key] === 'boolean';
      const parsed = isText || isFlag ? value : parseFloat(value);
      if (!isText && !isFlag && !(parsed > 0)) { notify('Enter a number above 0.', 'error'); renderRules(); return; }
      logActivity(`Rule ${key} changed from ${appState.rules[key]} to ${parsed}`);
      appState.rules[key] = parsed;
      afterRuleChange();
    }
    function saveEvidenceRule(kind, on) {
      if (!guard(['ADMIN'], 'change the rules')) return;
      const list = appState.rules.evidenceRequiredFor;
      if (on && !list.includes(kind)) list.push(kind);
      if (!on) list.splice(list.indexOf(kind), 1);
      logActivity(`Evidence rule for ${kind} turned ${on ? 'on' : 'off'}`);
      afterRuleChange();
    }

    // =========================================================================
    // PHASE 1: MR11 TOOLS (SEARCH, FILTERS, COLUMN GROUPS, HIGHLIGHT, ZOOM, SYNC)
    // =========================================================================
    // Page settings are remembered on this computer; the page still works if storage is blocked
    function loadPref(key, fallback) {
      try { const stored = localStorage.getItem(key); return stored !== null ? JSON.parse(stored) : fallback; } catch { return fallback; }
    }
    function savePref(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
    }
    // The columns, their names and their order are those of the Phase 1 master table (user, 23 Dec 2026)
    const MR11_GROUPS = {
      id: { label: 'PROJECT', short: 'Project', depts: ['BD'], locked: true },
      project: { label: 'BD: PROJECT DETAILS', short: 'BD: project details', depts: ['BD'] },
      terms: { label: 'BD: PAYMENT TERMS', short: 'BD: payment terms', depts: ['BD'] },
      pricing: { label: 'BD: PRICING & LME', short: 'BD: pricing & LME', depts: ['BD'] },
      finance: { label: 'FINANCE', short: 'Finance', depts: ['FINANCE'] },
      shell: { label: 'SHELL PLAN', short: 'Shell Plan', depts: ['SHELLPLAN'] },
      design: { label: 'DESIGN', short: 'Design', depts: ['DESIGN'] },
      planning: { label: 'PLANNING', short: 'Planning', depts: ['PLANNING'] },
      production: { label: 'PRODUCTION', short: 'Production', depts: ['PRODUCTION'] },
      dispatch: { label: 'DISPATCH', short: 'Dispatch', depts: ['DISPATCH'] },
      months: { label: 'MONTHLY ACTUAL / FORECAST', short: 'Monthly actual / forecast', depts: ['BD'] }
    };
    // Column groups hidden on this computer before the table had these groups are dropped
    const mr11GroupKeys = list => (Array.isArray(list) ? list : []).filter(k => MR11_GROUPS[k] && !MR11_GROUPS[k].locked);
    // Dark green: completed and the date has passed. Yellow: completed, date ahead. Red: not completed.
    function completionDateClass(value) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'font-bold text-rose-600';
      return value <= DEMO_TODAY ? 'font-bold text-green-800' : 'font-bold text-yellow-600';
    }
    function mr11EditCell(r, field, inner, cls = '') {
      const editable = appState.editMode && MR11_EDITABLE.includes(field);
      const pending = r._pending[field];
      return `<td class="${cls} ${pending !== undefined ? 'bg-amber-200' : ''} ${editable ? 'cursor-pointer outline outline-1 outline-amber-400' : ''}"
        ${editable ? `onclick="startCellEdit('${r.key}', '${field}')"` : ''} ${pending !== undefined ? `title="Waiting for approval: ${esc(pending)}"` : ''}>${inner}${pending !== undefined ? ' <span class="text-[9px] font-bold">(waiting)</span>' : ''}</td>`;
    }
    function actualReceivedOf(r) {
      if (r.isLive) return termsList().reduce((a, t) => a + window.payState(t).got, 0);
      return /CLEARED/.test(r.advStatus) ? r.ncaQty * r.finalPrice * (r.advancePct || 0) / 100 : 0;
    }
    // Phase 1 shows Customer and Project Name apart. BD types one name here, so it is only taken apart when it is
    // written as in the MR11 Excel: "COUNTRY - Customer - Project". Any other name stays whole, with no customer
    function mr11NameParts(r) {
      const name = String(r.customerProject || '').trim();
      const plain = t => String(t || '').replace(/\(.*?\)/g, '').trim().toLowerCase();
      const parts = name.split(/\s+-\s+/);
      if (parts.length < 2 || !plain(r.country) || plain(parts[0]) !== plain(r.country)) return { customer: '', project: name };
      return parts.length > 2 ? { customer: parts[1], project: parts.slice(2).join(' - ') } : { customer: '', project: parts[1] };
    }
    // Phase 1's two years of months. An ended month is ACTUAL (m² dispatched, from Dispatch's sheet); this month and
    // later are F'CAST (BD's forecast)
    const MR11_YEARS = [2026, 2027];
    const MR11_MONTHS = MR11_YEARS.flatMap(y => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((m, i) => ({ year: y, key: `${y}-${String(i + 1).padStart(2, '0')}`, label: `${m}-${String(y).slice(2)}` })));
    const mr11Ended = key => key < DEMO_TODAY.slice(0, 7);
    // A line's m² for all 24 months, worked out once for each drawn line
    const mr11MonthCache = new WeakMap();
    function mr11MonthsOf(r) {
      if (!mr11MonthCache.has(r)) mr11MonthCache.set(r, Object.fromEntries(MR11_MONTHS.map(({ key }) => [key, mr11Ended(key) ? (typeof window.sfLineMonth === 'function' ? window.sfLineMonth(r, 'dispatched', key) : 0) : lineForecastIn(r, key)])));
      return mr11MonthCache.get(r);
    }
    const mr11YearM2 = (r, year) => MR11_MONTHS.reduce((a, m) => a + (m.year === year ? mr11MonthsOf(r)[m.key] : 0), 0);
    const mr11AllM2 = r => MR11_YEARS.reduce((a, y) => a + mr11YearM2(r, y), 0);
    // The line's payment terms in Phase 1's three places; a fourth term is added into the last one
    function mr11TermsOf(r) {
      const list = (Array.isArray(r._terms) && r._terms.length ? r._terms : typeof parseTerms === 'function' ? parseTerms(r.paymentTerm) : []).filter(t => Number(t.pct) > 0);
      const value = Number(r._value ?? (Number(r.ncaQty) || 0) * (Number(r.finalPrice) || 0)) || 0;
      const terms = list.length > 3 ? [...list.slice(0, 2), { type: list.slice(2).map(t => t.type).join(' + '), pct: list.slice(2).reduce((a, t) => a + Number(t.pct), 0) }] : list;
      return terms.map(t => ({ type: t.type, pct: Number(t.pct), amount: value * Number(t.pct) / 100 }));
    }
    // The date the shell plan was approved; an expected date is not shown as one
    function mr11ShellApproved(r) {
      if (r.shellApproved !== undefined) return r.shellApproved;
      return /^approved/i.test(String(r.shellStatus || '').trim()) ? r.shellDate : '';
    }
    function mr11Columns() {
      const td = (inner, cls = '') => `<td class="${cls}">${inner}</td>`;
      // key names the column (sorting, export, notes); under: the shared heading above it (Payment terms)
      const col = (group, key, cell, more = {}) => ({ group, key, head: esc(key), cell, ...more });
      const text = v => esc(v) || '—';
      const m2 = (v, cls = 'text-right') => td(Math.abs(Number(v) || 0) >= 0.005 ? fmtNum(Number(v), 2) : '—', cls);
      const usd = v => td(formatUSD(Number(v) || 0), 'text-right');
      const priceIn = (r, cur) => {
        const rate = cur ? window.sfFxRate(cur) : null, isNew = /^MFE New$/i.test(String(r.product || '').trim());
        if (!cur || !isNew || !(Number(r.finalPrice) > 0)) return td('—', 'text-right');
        return rate ? `<td class="text-right font-bold" title="${cur} per m². 1 USD = ${fmtNum(rate, 4)} ${cur} (European Central Bank, ${esc(window.sfFxDate())})">${fmtNum(r.finalPrice * rate, 2)}</td>` : `<td class="text-right" title="There is no ${cur} exchange rate right now">—</td>`;
      };
      const physical = (r, value) => (/Re-Design Only/.test(r.product) ? '-' : value);
      const date = v => (v ? `<span class="px-1 rounded bg-white ${completionDateClass(v)}">${esc(v)}</span>` : '—');
      const term = (n, name, label, show) => col('terms', `Payment terms - ${name}`, r => { const t = mr11TermsOf(r)[n]; return td(t ? show(t) : '—', label === 'Type' ? '' : 'text-right'); }, { under: 'Payment terms', head: label });
      const pct = t => `${fmtNum(t.pct, t.pct % 1 ? 1 : 0)}%`, amount = t => formatUSD(t.amount), type = t => esc(t.type);
      const month = m => col('months', `${m.label} (m2)`, r => {
        const v = mr11MonthsOf(r)[m.key], ended = mr11Ended(m.key);
        const tip = ended ? ` title="Dispatched in ${m.label}. BD's forecast was ${fmtNum(lineForecastIn(r, m.key))} m²."` : '';
        return `<td class="text-right"${tip}>${Math.abs(v) >= 0.005 ? fmtNum(v, 2) : '—'}</td>`;
      }, { head: `${m.label} (m2)<span class="block text-[9px] font-normal">${mr11Ended(m.key) ? 'ACTUAL' : "F'CAST"}</span>` });
      const year = y => [...MR11_MONTHS.filter(m => m.year === y).map(month), col('months', `Total ${y} (m2)`, r => m2(mr11YearM2(r, y), 'text-right font-bold'))];
      return [
        col('id', '#', (r, n) => {
          const count = (appState.comments[r.key] || []).length;
          const del = appState.editMode && !r.isLive ? `<button onclick="requestRowDelete('${r.key}')" class="ml-1 text-rose-700 font-bold" title="Delete this row">✕</button>` : '';
          return td(`${r.isLive ? '1 (LIVE)' : n + 1} <button onclick="openComments('${r.key}')" title="Comments on this row" aria-label="Comments on this row${count ? `: ${count}` : ''}" class="inline-flex items-center gap-0.5 align-middle"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z"/></svg>${count || ''}</button>${del}`, `text-center font-bold ${r.isLive ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-900'}`);
        }),
        col('id', 'Customer', r => td(text(mr11NameParts(r).customer))),
        col('id', 'Project Name', r => td(esc(mr11NameParts(r).project), 'font-bold')),
        col('id', 'Project No', r => td(text(lineNoOf(r)))),
        col('id', 'Short Name', r => td(text(r.shortName))),
        col('id', 'Stream', r => td(text(rowStreamNo(r)), 'text-center')),
        col('project', 'Building Name', r => td(text(r._line ? [r._line.blocks, r._line.buildingType].filter(Boolean).join(' / ') : r.buildingStream))),
        col('project', 'Countries', r => mr11EditCell(r, 'country', text(r.country))),
        col('project', 'Location', r => td(text(r.location))),
        col('project', 'PIC', r => mr11EditCell(r, 'pic', text(r.pic))),
        col('project', 'Status', r => mr11EditCell(r, 'status', statusBadge(r.status))),
        col('project', 'Products type', r => td(text(r.product), 'font-bold')),
        col('project', 'Formwork type', r => td(text(r.formworkSystem), 'font-bold')),
        col('project', 'Remarks', r => td(text(r.bdRemarks))),
        col('project', 'PO', r => mr11EditCell(r, 'po', text(r.po))),
        col('project', 'PO date', r => td(text(r.poDate))),
        col('project', 'NCA', r => td(r.ncaDate ? 'Issued' : '—')),
        col('project', 'NCA date', r => td(text(r.ncaDate))),
        // The project's first NCA, shared out over its lines. A project not opened since this column came in has no
        // first NCA saved yet and shows the one it has
        col('project', 'Original NCA Qty (m2)', r => m2(r.ncaOriginal ? r.ncaOriginal * (r._share ?? 1) : r.ncaQty, 'text-right font-bold')),
        col('project', 'NCA Remarks', r => td(text(r.ncaRemarks))),
        term(0, 'Percentage', 'Percentage', pct),
        term(0, 'Amount', 'Amount', amount),
        term(0, 'Type', 'Type', type),
        term(1, 'Balance Percentage', 'Balance Percentage', pct),
        term(1, 'Amount 2', 'Amount', amount),
        term(1, 'Type 2', 'Type', type),
        term(2, 'Balance Percentage 2', 'Balance Percentage', pct),
        term(2, 'Amount 3', 'Amount', amount),
        term(2, 'Type 3', 'Type', type),
        col('pricing', 'Selling Price (USD)', r => usd(r.basePrice)),
        col('pricing', 'LME', r => td(text(r.lmeType))),
        // The day the LME was set to Fixed or Freeze, logged when BD changes it (Aiteswar, 23 Dec 2026)
        col('pricing', 'LME Fixed / Frozen Date', r => td(r.lmeType === 'Fixed' || r.lmeType === 'Freeze' ? text(r.lmeDate) : '—')),
        col('pricing', 'LME Rate (USD)', r => td(Number(r.lme) > 0 ? `$${fmtNum(r.lme, 0)}` : '—', 'text-right')),
        col('pricing', 'Incoterms', r => mr11EditCell(r, 'incoterms', text(r.incoterms), 'text-center')),
        col('pricing', 'Props, WPB, Waler, Acc (USD)', r => usd(r.propsAcc)),
        col('pricing', 'Aluminium Weight Adjusted (USD)', r => td(`$${fmtNum(Number(r.aluminium) || 0, 3)}`, 'text-right')),
        col('pricing', 'LME Adjusted (USD)', r => td(`$${fmtNum(Number(r.lmeAdj) || 0, 3)}`, 'text-right')),
        col('pricing', 'Freight Adjusted (USD)', r => td(`$${fmtNum(Number(r.freightAdj) || 0, 3)}`, 'text-right')),
        col('pricing', 'Final Selling Price (USD)', r => td(/^MFE New$/i.test(String(r.product || '').trim()) ? formatUSD(r.finalPrice) : '—', 'text-right font-bold')),
        // The same price in ringgit, and in one more currency picked for the project (price-currency.js)
        col('pricing', 'Final Selling Price (RM)', r => priceIn(r, 'MYR')),
        col('pricing', 'Other Currency (Type)', r => td(window.mr11CurrencyCell(r), 'text-center'), { plain: r => td(text(window.mr11CurrencyOf(r))) }),
        col('pricing', 'Final Selling Price (Other Currency)', r => priceIn(r, window.mr11CurrencyOf(r))),
        col('finance', 'Advance Received / Payment Status', r => td(`<span class="px-2 py-0.5 rounded text-[10px] font-bold ${r.advStatus.includes('CLEARED') ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}">${esc(r.advStatus)}</span>`)),
        col('finance', 'Actual Received', r => usd(actualReceivedOf(r))),
        col('finance', 'Payment Date', r => td(text(r.paymentDate))),
        col('shell', 'Shell Plan Status - Pending Consultant Drawings', r => td(text(r.shellStatus))),
        col('shell', 'Shell Plan Approved Date', r => td(date(mr11ShellApproved(r)))),
        col('design', 'Formwork Design Status', r => td(text(r.designStatus))),
        col('design', 'Actual Formwork Order Completion Date', r => td(date(r.designDate))),
        col('design', 'Total Quantity Ordered (m2)', r => m2(r.designFinal)),
        col('planning', 'Total Processed (m2)', r => m2(processedOf(r), 'text-right font-bold')),
        col('planning', 'Processed Date', r => td(text(r.processedDate))),
        col('production', 'Total Produced (m2)', r => physical(r, '') === '-' ? td('-', 'text-right') : m2(r.producedM2, 'text-right font-bold')),
        col('production', 'Produced Date', r => td(physical(r, text(r.producedDate)))),
        col('dispatch', 'Total Dispatch (m2)', r => physical(r, '') === '-' ? td('-', 'text-right') : m2(r.shippedM2, 'text-right font-bold')),
        col('dispatch', 'Dispatch Date', r => td(physical(r, text(r.dispatchDate)))),
        col('dispatch', 'Formwork Quantity Sailed (m2)', r => physical(r, '') === '-' ? td('-', 'text-right') : m2(sailedOf(r))),
        col('dispatch', 'ETD/ATD', r => td(physical(r, text(r.etd ? `ETD ${r.etd}` : r.dispatchDate ? `Delivered: ${r.dispatchDate}` : '')))),
        ...MR11_YEARS.flatMap(year),
        // What Design ordered less both years' months, as Phase 1 works it out
        col('months', 'Unutilized (m2)', r => m2(r.designFinal ? r.designFinal - mr11AllM2(r) : 0, 'text-right font-bold'))
      ];
    }
    // Figures Phase 1's table has no column for. They are in the project's details panel instead
    function mr11MoreFigures(r) {
      const total = mr11AllM2(r), gap = total - r.ncaQty;
      return [
        ['NCA Qty now', `${fmtNum(r.ncaQty)} m²`], ['Latest NCA revision', r.ncaRevDate || '—'],
        ['Shell plan date (approved or expected)', r.shellDate || '—'],
        ['Months total less the NCA', Math.abs(gap) < 0.05 ? 'OK, they match' : `${fmtNum(gap)} m²`],
        ['Pending delivery', /Re-Design Only/.test(r.product) ? '-' : `${fmtNum(r.pendingM2)} m²`],
        ...MR11_YEARS.map(y => [`${y} value (USD)`, formatUSD(mr11YearM2(r, y) * (Number(r.finalPrice) || 0))]),
        ['Total value of the months (USD)', formatUSD(total * (Number(r.finalPrice) || 0))]
      ];
    }
    const MR11_FILTERS = [['customerProject', 'Project'], ['country', 'Country'], ['location', 'State'], ['pic', 'PIC'], ['status', 'Status'], ['product', 'Product Type'], ['formworkSystem', 'Formwork Type'], ['_stream', 'Stream'], ['shellStatus', 'Shell Plan Status'], ['_design', 'Design Status'], ['_payment', 'Payment Status'], ['paymentTerm', 'Payment Term'], ['lmeType', 'LME Type'], ['_dispatch', 'Dispatch Stage']];
    function mr11FilterValue(r, field) {
      if (field === '_stream') return `Stream ${rowStreamNo(r)}`;
      if (field === '_payment') return /CLEARED/.test(r.advStatus) ? 'Advance Received' : 'Awaiting Advance';
      if (field === '_design') return r.designStatus || 'Not Completed';
      if (field === '_dispatch') return r.shippedM2 <= 0 ? 'Not Dispatched' : r.shippedM2 < r.ncaQty ? 'Partly Dispatched' : 'Fully Dispatched';
      return String(r[field] ?? '(blank)').trim();
    }
    function mr11ShownRows(allRows) {
      const term = $('mr11-search').value.trim().toLowerCase();
      return allRows.filter(r => {
        if (term && ![r.customerProject, r.projectNo, lineNoOf(r), r.buildingStream].some(v => String(v).toLowerCase().includes(term))) return false;
        return Object.entries(appState.mr11Filters).every(([field, value]) => !value || mr11FilterValue(r, field) === value);
      });
    }
    function renderMr11Table(allRows) {
      const shown = mr11ShownRows(allRows);
      const cols = mr11Columns().filter(c => !appState.hiddenGroups.includes(c.group));
      const lit = group => appState.highlightDept && MR11_GROUPS[group].depts.includes(appState.highlightDept);
      const groupRow = [];
      cols.forEach(c => {
        const last = groupRow[groupRow.length - 1];
        if (last && last.group === c.group) last.span++; else groupRow.push({ group: c.group, span: 1 });
      });
      $('mr11-head').innerHTML = `<tr class="sf-mr11-groups">${groupRow.map(g => `<th colspan="${g.span}" class="${lit(g.group) ? 'hl-col' : ''}">${esc(MR11_GROUPS[g.group].label)}</th>`).join('')}</tr>
        <tr class="sf-mr11-cols">${cols.map(c => `<th class="${lit(c.group) ? 'hl-col' : ''}">${c.head}</th>`).join('')}</tr>`;
      if ($('mr11-count')) $('mr11-count').textContent = shown.length === allRows.length ? `${allRows.length} contracts` : `${shown.length} of ${allRows.length} contracts`;
      $('mr11-master-tbody').innerHTML = shown.map(r => {
        const fill = FORMWORK_FILL[r.formworkSystem];
        const rowBg = r.isLive ? `${fill ? '' : 'bg-sky-50/90'} font-semibold` : `${fill ? '' : 'bg-white'}`;
        const position = allRows.indexOf(r);
        const cells = cols.map(c => {
          const html = c.cell(r, position);
          return lit(c.group) ? html.replace('<td class="', '<td class="hl-col ') : html;
        }).join('');
        return `<tr class="${rowBg} hover:brightness-95 transition" style="color:${PRODUCT_FONT[r.product] || '#000000'};${fill ? `background:${fill};` : ''}">${cells}</tr>`;
      }).join('') || `<tr><td colspan="${cols.length}" class="text-center text-slate-500 py-4">No rows match the search and filters.</td></tr>`;
      renderMr11Tools(allRows, shown);
    }
    function renderMr11Tools(allRows, shown) {
      const label = 'text-[10px] font-bold uppercase text-slate-500';
      const active = Object.values(appState.mr11Filters).filter(Boolean).length;
      $('mr11-filters').innerHTML = `<span class="${label}">Filters</span>` + MR11_FILTERS.map(([field, name]) => {
        const counts = {};
        allRows.forEach(r => { const v = mr11FilterValue(r, field); counts[v] = (counts[v] || 0) + 1; });
        const selected = appState.mr11Filters[field] || '';
        return `<select onchange="setMr11Filter('${field}', this.value)" aria-label="${name}" class="px-2 py-1 bg-white border ${selected ? 'border-indigo-500 font-bold' : 'border-slate-300'} rounded-lg max-w-[170px]"><option value="">${name}</option>${Object.keys(counts).sort().map(v => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(v)} (${counts[v]})</option>`).join('')}</select>`;
      }).join('') + `<button onclick="clearMr11Filters()" class="px-2 py-1 rounded-lg border border-slate-300 bg-white font-semibold ${active ? '' : 'opacity-50'}">Clear All Filters</button><span class="text-[11px] text-slate-500">Showing ${shown.length} of ${allRows.length} rows</span>`;
      const groups = Object.entries(MR11_GROUPS).filter(([, g]) => !g.locked).map(([key, g]) => `<label class="flex items-center gap-1 cursor-pointer"><input type="checkbox" ${appState.hiddenGroups.includes(key) ? '' : 'checked'} onchange="toggleMr11Group('${key}', this.checked)"><span>${esc(g.short)}</span></label>`).join('');
      const deptOptions = DEPT_KEYS.map(k => `<option value="${k}" ${appState.highlightDept === k ? 'selected' : ''}>${ROLES[k]}</option>`).join('');
      $('mr11-groups').innerHTML = `<span class="${label}">Columns</span>${groups}<span class="${label} ml-2">Highlight</span><select onchange="setMr11Highlight(this.value)" aria-label="Highlight department" class="px-2 py-1 bg-white border border-slate-300 rounded-lg"><option value="">None</option>${deptOptions}</select>`;
      $('mr11-zoom-label').textContent = `${appState.mr11Zoom}%`;
      $('mr11-table-wrap').style.zoom = `${appState.mr11Zoom}%`;
      $('mr11-sync-label').textContent = `Last rebuilt ${appState.lastSync}`;
      const deleted = referenceMR11Projects.filter(r => r.deleted);
      $('mr11-deleted-btn').textContent = `Deleted Rows (${deleted.length})`;
      $('mr11-deleted-btn').classList.toggle('hidden', !isAdmin());
      $('mr11-deleted').classList.toggle('hidden', !appState.deletedOpen || !isAdmin());
      $('mr11-deleted').innerHTML = deleted.length ? deleted.map(r => {
        const entry = appState.approvals.find(a => a.type === 'DELETE' && a.row === r.key && a.status === 'APPROVED');
        return `<div class="p-2 rounded bg-white border border-slate-200 flex items-center justify-between gap-2"><span><strong>${esc(r.customerProject)}</strong> • ${esc(r.buildingStream)}${entry ? ` • Deleted by ${esc(entry.by)}, ${esc(entry.when)}` : ''}</span>${entry ? `<button onclick="undoApproval(${entry.id})" class="px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-bold">Restore</button>` : ''}</div>`;
      }).join('') : '<p class="text-slate-400">No rows have been deleted.</p>';
    }
    function setMr11Filter(field, value) { appState.mr11Filters[field] = value; renderMR11PipelineTab(); }
    function clearMr11Filters() { appState.mr11Filters = {}; $('mr11-search').value = ''; renderMR11PipelineTab(); }
    function toggleMr11Group(key, on) {
      appState.hiddenGroups = on ? appState.hiddenGroups.filter(k => k !== key) : [...appState.hiddenGroups, key];
      savePref('mr11.hiddenGroups', appState.hiddenGroups);
      renderMR11PipelineTab();
    }
    function setMr11Highlight(dept) { appState.highlightDept = dept; renderMR11PipelineTab(); }
    function setMr11Zoom(step) {
      appState.mr11Zoom = step === 0 ? 100 : Math.min(135, Math.max(20, appState.mr11Zoom + step));
      savePref('mr11.zoom', appState.mr11Zoom);
      renderMR11PipelineTab();
    }
    function toggleMr11Fullscreen() {
      if (document.fullscreenElement) { document.exitFullscreen(); return; }
      const card = $('mr11-card');
      if (card.requestFullscreen) card.requestFullscreen().catch(() => notify('Full screen is not available in this browser window.', 'error'));
      else notify('Full screen is not available in this browser window.', 'error');
    }
    function syncMr11() {
      appState.lastSync = nowStamp();
      logActivity('MR11 rebuilt from every department\'s latest entries (Sync)');
      notify('MR11 rebuilt from every department\'s latest entries.', 'success');
      refreshAll();
    }
    function toggleDeletedRows() { appState.deletedOpen = !appState.deletedOpen; renderMR11PipelineTab(); }

    // Market cards: the day's exchange rates, and the LME cash price (the system figure below)
    function renderMarket() {
      // The day's rates, the same ones the RM and other-currency prices use; the single-file version has sample ones
      const day = window.sfFxDate();
      const shown = day ? ['MYR', 'EUR', 'SGD', 'INR'].map(c => [c, window.sfFxRate(c)]).filter(([, v]) => v) : Object.entries(USD_RATES).filter(([c]) => c !== 'USD');
      const badge = day ? '' : '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">SAMPLE</span>';
      $('market-cards').innerHTML = `
        <div class="bg-white rounded-xl border border-slate-200 shadow-xs p-4 space-y-2 text-xs">
          <div class="flex items-center justify-between"><h3 class="text-sm font-bold text-slate-900">Exchange Rates (1 USD)</h3>${badge}</div>
          <div class="flex flex-wrap gap-2">${shown.map(([c, v]) => `<div class="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200"><span class="text-slate-500">${c}</span> <strong class="font-mono">${fmtNum(v, 4)}</strong></div>`).join('')}</div>
          <p class="text-[11px] text-slate-500">${day ? `European Central Bank, ${esc(day)}. The RM and other-currency prices use these.` : 'No exchange rates yet, so these are sample figures.'}</p>
        </div>`;
    }
    // LME cash price: one system figure, read automatically from the LME official prices (server/lme.js).
    // An administrator can override it by typing over the figure, and put the LME price back with the
    // revert button. The same strip shows beside Ongoing / Past / All on the Master Schedule and on the
    // Rules (Admin) page; prefix keeps the ids apart.
    function lmeCashAbout(lme) {
      return lme.auto
      ? `The LME official aluminium cash price for ${lme.date}, read automatically from Westmetall's table of LME prices${lme.checked ? ` (last checked ${lme.checked})` : ''}. If the reading stops working, an administrator can key the price in. Every project's Variable LME uses it.`
      : `Typed in by ${lme.by || 'an administrator'} on ${lme.date || 'an unknown day'}, over the LME price${lme.basis ? ` of ${lme.basis}` : ''}. It stays until the LME publishes a newer price, or an administrator puts the LME price back with the revert button. Every project's Variable LME uses it.`;
    }
    // Up to date when it is today's, or when today's automatic reading confirmed it is still the
    // latest (the LME settles in the London afternoon, so a Malaysian morning has the day before's)
    function lmeCashStale() { const l = appState.lmeCash; return !l?.date || (l.date < DEMO_TODAY && l.checked !== DEMO_TODAY); }
    // The server reads the LME official price (server/lme.js) when a page asks, at most hourly; a new
    // price comes back with the page's usual check for changes. Hosted only, once signed in.
    var lmeAskedAt = 0; // var: a page may draw before this line has run
    // Asks the server; the rules section it sends back is taken in at once (hosted.js sfTakeSection)
    async function askLme(body) {
      const res = await fetch('/api/lme/refresh', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.rules && typeof window.sfTakeSection === 'function') window.sfTakeSection('rules', data.rules);
      return { ok: res.ok, data };
    }
    function refreshLmeCash() {
      if (!window.SHELLFLOW_HOSTED || !appState.me || Date.now() - lmeAskedAt < 30 * 60000) return;
      lmeAskedAt = Date.now();
      askLme().catch(() => {});
    }
    // The revert button's icon (an arrow turning back), drawn here so it needs no icon redraw
    const LME_REVERT_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>';
    // The strip: the figure for everyone. An administrator types over the figure to override it
    // (Enter or Update), and the revert button puts the LME price back
    // What an administrator has typed but not yet updated, by strip: the strip can redraw (the box
    // losing focus redraws the page), and the typed price must survive it
    var lmeDrafts = {}; // var: a page may draw before this line has run
    window.lmeDraft = (prefix, el) => { lmeDrafts[prefix] = el.value; el.classList.toggle('is-draft', el.value !== String(appState.lmeCash?.value ?? '')); };
    window.lmeDraftKey = (prefix, e) => {
      if (e.key === 'Enter') { e.preventDefault(); saveLmeCash(prefix); }
      if (e.key === 'Escape') { delete lmeDrafts[prefix]; e.target.value = appState.lmeCash?.value ?? ''; e.target.classList.remove('is-draft'); }
    };
    function lmeCashBar(prefix = 'mr11-lme') {
      const lme = appState.lmeCash || {};
      const cash = Number(lme.value) || 0;
      const change = cash - (Number(lme.prev) || cash);
      const admin = isAdmin();
      const shown = Number.isFinite(lme.value) ? String(lme.value) : '';
      const typed = lmeDrafts[prefix];
      const value = typed ?? shown;
      // Pressing a button must not take focus from the box first: that would redraw the strip
      // under the pointer, and the click would be lost
      const keep = 'onpointerdown="event.preventDefault()" onmousedown="event.preventDefault()"';
      const cashChip = admin
        ? `<label class="sf-lmebar-chip sf-lmebar-cash"><span>Cash</span><input id="${prefix}-input" type="number" min="1" step="0.5" inputmode="decimal" class="${typed !== undefined && typed !== shown ? 'is-draft' : ''}" value="${esc(value)}" aria-label="LME cash price, USD per tonne: type a price to override it, then Update (Esc cancels)" title="Type a price to override the LME price, then press Update or Enter. Esc cancels." onfocus="this.select()" onmouseup="event.preventDefault()" oninput="lmeDraft('${prefix}', this)" onkeydown="lmeDraftKey('${prefix}', event)" onchange="event.stopPropagation()"></label>`
        : `<span class="sf-lmebar-chip"><span>Cash</span> <strong>${Number.isFinite(lme.value) ? fmtNum(cash, 0) : '—'}</strong></span>`;
      const src = !lme.date ? '' : lme.auto ? `LME ${esc(lme.date)}` : `Override, set ${esc(lme.date)}`;
      return `<span class="sf-lmebar-title">LME Aluminium cash (USD/MT)${tip(lmeCashAbout(lme), 'LME cash price')}</span>
        ${cashChip}
        ${Number.isFinite(lme.prev) ? `<span class="sf-lmebar-chip"><span>Change</span> <strong class="${change >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${change >= 0 ? '+' : ''}${fmtNum(change, 0)}</strong></span>` : ''}
        ${src ? `<span class="sf-lmebar-src${lme.auto ? '' : ' is-override'}">${src}</span>` : ''}
        ${lmeCashStale() ? '<span class="sf-lme-stale">Not updated today</span>' : ''}
        ${admin ? `<span class="sf-lmebar-edit">
          <button type="button" ${keep} onclick="saveLmeCash('${prefix}')" class="sf-btn sf-btn-sm sf-primary">Update</button>
          <button type="button" ${keep} onclick="revertLmeCash()" class="sf-btn sf-btn-sm sf-lmebar-revert" ${lme.auto ? 'disabled title="This is already the LME price"' : 'title="Put the LME price back"'} aria-label="Put the LME price back">${LME_REVERT_ICON}</button>
        </span>` : ''}`;
    }
    window.renderLmeBar = function () {
      refreshLmeCash();
      const box = $('mr11-lme-bar');
      if (!box || box.contains(document.activeElement) && document.activeElement.matches('input')) return;
      box.innerHTML = lmeCashBar('mr11-lme');
    };
    // The Rules (Admin) page shows the same strip
    function renderRulesLme() {
      refreshLmeCash();
      const box = $('rules-lme');
      if (!box || box.contains(document.activeElement) && document.activeElement.matches('input')) return;
      box.innerHTML = `<div class="sf-lmebar">${lmeCashBar('rules-lme')}</div>`;
    }
    // An administrator's override: today's date, and the day of the LME price it replaces, so the
    // next newer LME price takes over again (server/lme.js)
    function saveLmeCash(prefix = 'mr11-lme') {
      if (!guard(['ADMIN'], 'set the LME cash price')) return;
      const value = Math.round((parseFloat($(`${prefix}-input`).value) || 0) * 100) / 100;
      if (!(value > 0) || value > 100000) { notify('Enter the LME cash price in USD per metric tonne, for example 2650.', 'error'); return; }
      Object.keys(lmeDrafts).forEach(k => delete lmeDrafts[k]);
      const old = appState.lmeCash || {};
      if (value === Number(old.value)) { document.activeElement?.blur?.(); window.renderLmeBar(); renderRulesLme(); notify('That is already the LME cash price.', 'info'); return; }
      const basis = old.auto ? old.date : old.basis;
      appState.lmeCash = { value, prev: Number.isFinite(old.value) ? old.value : null, date: DEMO_TODAY, by: (appState.me && appState.me.name) || ROLES[appState.role], ...(basis ? { basis } : {}) };
      logActivity(`LME cash price overridden: ${fmtNum(value)} USD/MT${Number.isFinite(old.value) ? ` (was ${fmtNum(old.value)})` : ''}`);
      document.activeElement?.blur?.();
      recalculateCommercial();
      renderMarket();
      renderRulesLme();
      window.renderLmeBar();
      notify(`LME cash price updated to ${fmtNum(value)} USD/MT. Variable LME prices now use it.`, 'success');
      refreshAll();
    }
    // The revert button: the server puts the LME price back, and the page loads it straight away
    async function revertLmeCash() {
      if (!guard(['ADMIN'], 'put the LME price back')) return;
      if (!window.SHELLFLOW_HOSTED) { notify('The LME price is read on the hosted site only.', 'error'); return; }
      Object.keys(lmeDrafts).forEach(k => delete lmeDrafts[k]);
      document.activeElement?.blur?.();
      try {
        const { ok, data } = await askLme({ revert: true });
        if (!ok) { notify(data.error || 'The LME price could not be put back.', 'error'); return; }
        logActivity(`LME cash price put back to the LME price of ${data.date}`);
        notify('The LME price is back.', 'success');
      } catch { notify('The LME price could not be put back. Please check the connection.', 'error'); }
    }
    // The BD card shows the figure read-only, with when it was set
    function renderLmeCashView() {
      refreshLmeCash();
      const el = $('bd-lme-cash-view');
      if (!el) return;
      const lme = appState.lmeCash || {};
      el.innerHTML = `<strong class="font-mono">${Number.isFinite(lme.value) ? fmtNum(lme.value) : '—'}</strong> <span class="text-slate-500">set ${esc(lme.date || 'never')}</span>${lmeCashStale() ? ' <span class="sf-lme-stale">not updated today</span>' : ''}`;
      el.title = lmeCashAbout(lme);
    }

    // =========================================================================
    // PHASE 1: PLANNING / PRODUCTION SERIES & MONTHLY DISPATCH HISTORY
    // =========================================================================
    function renderSeriesHistory() {
      const seriesNames = [...new Set(appState.panels.map(p => p.series).filter(Boolean))].sort();
      $('production-series').innerHTML = `<h4 class="text-xs font-bold text-slate-700 uppercase mb-2">Production Series</h4>` + table(['Series', 'Panels', 'Total m²', 'Manufactured m²', 'Still to Manufacture m²'], seriesNames.map(s => {
        const list = appState.panels.filter(p => p.series === s);
        const total = list.reduce((a, p) => a + p.m2, 0);
        const produced = list.filter(p => PANEL_STAGES.indexOf(p.stage) >= PANEL_STAGES.indexOf('PRODUCED')).reduce((a, p) => a + p.m2, 0);
        return [esc(s), list.length, `<span class="font-mono">${fmtNum(total)}</span>`, `<span class="font-mono font-bold">${fmtNum(produced)}</span>`, `<span class="font-mono">${fmtNum(total - produced)}</span>`];
      }));
    }
    // A project's m² in one month, from its lines in the department sheets (dept-tables.js sfLineMonth): 'dispatched',
    // 'manufactured', 'processed' or 'sailed' (the Overseas sheet's sailed days). Used by the CEO hub's monthly figures (22 Dec 2026)
    function sheetMonth(r, what, key) {
      if (typeof window.sfLineMonth !== 'function' || typeof mr11Lines !== 'function') return 0;
      return ceoLinesOf(r).reduce((a, l) => a + window.sfLineMonth(l, what, key), 0);
    }
    // Dispatched in a month: what Dispatch keyed in for it; a month figure saved with the project counts only where the sheet has none
    function dispatchedInMonth(r, key) {
      return sheetMonth(r, 'dispatched', key) || (r.monthStages && r.monthStages[key]?.dispatched) || 0;
    }

    // =========================================================================
    // PHASE 1: VALIDATION FLAGS & PRODUCTION-RELEASE FLAG
    // =========================================================================
    function validationIssues(r) {
      const issues = [];
      if (/pending/i.test(r.po) || !r.po) issues.push('PO number is missing');
      if (!r.designFinal) issues.push('Design final quantity is missing');
      if (!/^\d{4}-/.test(r.designDate)) issues.push('Design completion date is missing');
      if (Math.abs(r.totalForecastM2 - r.ncaQty) >= 0.05) issues.push(`Monthly forecast differs from NCA by ${fmtNum(r.totalForecastM2 - r.ncaQty)} m²`);
      if (r.isLive && Math.abs(termsList().reduce((a, t) => a + t.pct, 0) - 100) >= 0.001) issues.push('Payment terms do not total 100%');
      if (r.isLive && !appState.lmeHasRate) issues.push('A product type has Variable LME with no contract LME rate');
      return issues;
    }
    function renderValidation() {
      const flagged = allMr11Rows().map(r => ({ r, issues: validationIssues(r) })).filter(x => x.issues.length);
      $('validation-list').innerHTML = flagged.length
        ? flagged.map(x => `<div class="p-3 rounded-lg border border-amber-200 bg-amber-50/50 flex flex-wrap items-center justify-between gap-2"><div><strong>${esc(x.r.customerProject.trim())}</strong><div class="text-[11px] text-slate-600">${x.issues.map(esc).join(' • ')}</div></div>${pill('FLAGGED', 'amber')}</div>`).join('')
        : '<p class="text-slate-400">No rows are flagged. Every row passes validation.</p>';
    }

    // =========================================================================
    // PHASE 1: CEO EXECUTIVE HUB
    // =========================================================================
    const CEO_REGIONS = { MALAYSIA: 'Malaysia', INDIA: 'India', ROW: 'Rest of World' };
    const DEPT_LAST_ENTRY = { BD: '2026-11-17', FINANCE: '2026-11-16', SHELLPLAN: '2026-11-14', DESIGN: '2026-11-17', PLANNING: '2026-11-13', PRODUCTION: '2026-11-13', DISPATCH: '2026-11-16', SITE: '2026-11-16' };
    function regionOf(r) {
      const text = String(r.country || r.customerProject).toLowerCase();
      if (text.includes('malaysia')) return 'MALAYSIA';
      if (text.includes('india')) return 'INDIA';
      return 'ROW';
    }
    function processedOf(r) { return r.isLive ? appState.planningSeries.reduce((a, s) => a + s.processed, 0) : (r.processedM2 || 0); }
    function sailedOf(r) { return r.isLive ? appState.sailedM2 : (r.sailedM2 || 0); }
    // A row's country, without the code in brackets: "Malaysia (MY)" -> "Malaysia"
    function countryOf(r) { return String(r.country || '').replace(/\s*\([A-Za-z]{2,3}\)\s*$/, '').trim() || 'Country not set'; }
    function projectOf(r) { return String(r.customerProject || r.key || '').trim() || 'Unnamed project'; }
    function ceoRows() {
      return allMr11Rows().filter(r => (!appState.ceoCountry || countryOf(r) === appState.ceoCountry) && (!appState.ceoProject || r.key === appState.ceoProject));
    }
    function stageTotals(rows) {
      return { Design: rows.reduce((a, r) => a + (r.designFinal || 0), 0), Processed: rows.reduce((a, r) => a + processedOf(r), 0), Manufactured: rows.reduce((a, r) => a + r.producedM2, 0), Dispatched: rows.reduce((a, r) => a + r.shippedM2, 0), Sailed: rows.reduce((a, r) => a + rowSailed(r), 0) };
    }
    // A project's sailed m²: its lines' figures on the Overseas Dispatch sheet (dept-tables.js sfStock), else the project's own
    function rowSailed(r) { return window.sfStock ? ceoLinesOf(r).reduce((a, l) => a + window.sfStock.lineSailed(l), 0) : sailedOf(r); }
    // A project's m² in one month at each stage. Processed, manufactured and dispatched come from the department sheets
    // (Planning's month figure, Production's and Dispatch's day columns); the older records (Planning series, panel log,
    // month figures saved with the project) count only where the sheets have nothing for that month
    function monthStage(r, key) {
      const old = !r.isLive
        ? { design: r.monthStages?.[key]?.design || 0, processed: r.monthStages?.[key]?.processed || 0, produced: r.monthStages?.[key]?.produced || 0 }
        : {
          design: ($('des-act-date').value || '').startsWith(key) ? (r.designFinal || 0) : 0,
          processed: appState.planningSeries.filter(s => (s.date || '').startsWith(key)).reduce((a, s) => a + s.processed, 0),
          produced: appState.panelLog.filter(l => l.stage === 'PRODUCED' && (l.date || '').startsWith(key)).reduce((a, l) => a + l.m2, 0)
        };
      return { design: old.design, processed: sheetMonth(r, 'processed', key) || old.processed, produced: sheetMonth(r, 'manufactured', key) || old.produced, dispatched: dispatchedInMonth(r, key), sailed: sheetMonth(r, 'sailed', key) };
    }
    // Actual against forecast, new formwork only (MFE New lines), as the CEO asked (stakeholder meeting, 21 Dec 2026).
    // The forecast is BD's monthly m². The actual is the m² Dispatch keyed in for that month, as the Excel MR11's
    // ACTUAL months are dispatched m². A month still to come has no actual; the current month's is so far (partial)
    const isMfeNew = l => /^MFE New$/i.test(String(l.product || '').trim());
    const lineDispatched = (l, key) => (typeof window.sfLineMonth === 'function' ? window.sfLineMonth(l, 'dispatched', key) : 0);
    // The CEO hub's months (22 Dec 2026), worked out from today: the 3 months before this one (actual), this month and
    // the 4 after it (forecast). The rest of the site keeps its fixed six months (MONTH_KEYS)
    const CEO_BACK = 3, CEO_AHEAD = 4;
    const CEO_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    function ceoMonths() {
      const [y, m] = DEMO_TODAY.slice(0, 7).split('-').map(Number);
      const keys = [], labels = [];
      for (let k = -CEO_BACK; k <= CEO_AHEAD; k++) {
        const d = new Date(y, m - 1 + k, 1);
        keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
        labels.push(`${CEO_MON[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`);
      }
      return { keys, labels, now: keys[CEO_BACK] };
    }
    // A line's forecast m² for any month: from its own forecast by month where it has one (_forecast); a summary saved
    // without one only carries the fixed six months
    function lineForecastIn(l, key) {
      if (Array.isArray(l && l._forecast)) return l._forecast.reduce((a, f) => a + (f && f.month === key ? Number(f.value) || 0 : 0), 0);
      const i = MONTH_KEYS.indexOf(key);
      return i >= 0 ? Number(((l && l.monthsM2) || [])[i]) || 0 : 0;
    }
    // A project's lines, worked out once per drawing of the CEO page
    let ceoLineCache = new WeakMap();
    function ceoLinesOf(r) {
      if (!ceoLineCache.has(r)) ceoLineCache.set(r, typeof mr11Lines === 'function' ? mr11Lines([r]) : [r]);
      return ceoLineCache.get(r);
    }
    function rowForecastIn(r, key) { return ceoLinesOf(r).reduce((a, l) => a + lineForecastIn(l, key), 0); }
    function ceoSeries(rows) {
      const lines = (typeof mr11Lines === 'function' ? mr11Lines(rows) : rows).filter(isMfeNew);
      const { keys, labels, now } = ceoMonths();
      return keys.map((key, i) => ({
        label: labels[i], key, partial: key === now,
        forecast: lines.reduce((a, l) => a + lineForecastIn(l, key), 0),
        actual: key <= now ? lines.reduce((a, l) => a + lineDispatched(l, key), 0) : null
      }));
    }
    // Average selling price per m², worked out as the Excel MR11 does: MFE New lines only, each month weighted by
    // that month's m² (ended months: m² dispatched; this month and later: BD's forecast). "USD/m²" = selling price +
    // LME adjustment + aluminium (Excel's "USD per M2"); "with acc." = the final selling price, which adds props/WPB/
    // waler/acc. and freight (Excel's "USD per M2 w acc"). Lines with no price yet are left out and counted
    const corePrice = l => (Number(l.basePrice) || 0) + (Number(l.lmeAdj) || 0) + (Number(l.aluminium) || 0);
    function ceoAsp(rows) {
      const { keys, labels, now } = ceoMonths();
      const all = (typeof mr11Lines === 'function' ? mr11Lines(rows) : rows).filter(isMfeNew);
      const lines = all.filter(l => Number(l.basePrice) > 0);
      const m2In = (l, key) => (key < now ? lineDispatched(l, key) : lineForecastIn(l, key));
      const add = (list, months) => {
        const s = { m2: 0, usd: 0, acc: 0 };
        list.forEach(l => months.forEach(key => { const q = m2In(l, key); if (q > 0) { s.m2 += q; s.usd += q * corePrice(l); s.acc += q * (Number(l.finalPrice) || 0); } }));
        return s;
      };
      const contractM2 = lines.reduce((a, l) => a + (Number(l.ncaQty) || 0), 0);
      return {
        months: keys.map((key, i) => ({ key, label: labels[i], basis: key < now ? 'Actual' : 'Forecast', ...add(lines, [key]) })),
        period: add(lines, keys),
        byCountry: months => [...new Set(lines.map(countryOf))].map(c => ({ label: c, ...add(lines.filter(l => countryOf(l) === c), months) })).filter(x => x.m2 > 0).sort((a, b) => b.m2 - a.m2),
        contract: {
          core: contractM2 ? lines.reduce((a, l) => a + (Number(l.ncaQty) || 0) * corePrice(l), 0) / contractM2 : 0,
          acc: contractM2 ? lines.reduce((a, l) => a + (Number(l.ncaQty) || 0) * (Number(l.finalPrice) || 0), 0) / contractM2 : 0
        },
        unpriced: all.filter(l => !(Number(l.basePrice) > 0) && Number(l.ncaQty) > 0).length
      };
    }
    // Charts speak the same materials: verdigris for what happened, formwork steel (dashed) for the forecast, ochre for the third series
    const CHART_SERIES = { blue: '#2F6B5E', orange: '#3A3D40', aqua: '#A86A12' };
    const CHART_INK = { primary: '#1C1C1A', secondary: '#55534E', muted: '#625F5A', grid: '#DDDAD3' };
    function ceoChart(series) {
      const W = 760, H = 250, L = 52, R = 72, T = 30, B = 30;
      const max = Math.max(100, ...series.map(s => Math.max(s.actual || 0, s.forecast || 0)));
      const x = i => L + i * (W - L - R) / (series.length - 1);
      const y = v => T + (H - T - B) * (1 - v / max);
      const line = key => series.map((s, i) => (s[key] === null ? null : `${x(i)},${y(s[key])}`)).filter(Boolean).join(' ');
      // The current month carries the "Today" line (its actual is so far); none when today is outside the months shown
      const nowIdx = series.findIndex(s => s.partial);
      const todayX = nowIdx >= 0 ? x(nowIdx) : null;
      const band = (W - L - R) / (series.length - 1);
      const ticks = [0, max / 2, max].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${CHART_INK.grid}"/><text x="${L - 6}" y="${y(v) + 3}" text-anchor="end" font-size="10" fill="${CHART_INK.muted}">${fmtNum(v, 0)}</text>`).join('');
      const labels = series.map((s, i) => { const on = s.key && s.key === appState.ceoMonth; return `<text x="${x(i)}" y="${H - 10}" text-anchor="middle" font-size="10" fill="${on ? CHART_INK.primary : CHART_INK.muted}" font-weight="${on ? '700' : '400'}">${s.label}</text>`; }).join('');
      const points = series.map((s, i) => `${s.actual !== null ? `<circle cx="${x(i)}" cy="${y(s.actual)}" r="4" fill="${CHART_SERIES.blue}" stroke="#ffffff" stroke-width="2"/>` : ''}<circle cx="${x(i)}" cy="${y(s.forecast)}" r="4" fill="#ffffff" stroke="${CHART_SERIES.orange}" stroke-width="2"/>`).join('');
      const hits = series.map((s, i) => {
        const tip = `${s.label}\nActual (dispatched): ${s.actual === null ? 'month not started' : fmtNum(s.actual, 0) + ' m²' + (s.partial ? ' so far' : '')}\nForecast (BD): ${fmtNum(s.forecast, 0)} m²`;
        return `<rect x="${x(i) - band / 2}" y="${T}" width="${band}" height="${H - T - B}" fill="transparent" data-tip="${esc(tip)}" data-cx="${x(i)}" ${s.key ? `onclick="ceoPickMonth('${s.key}')" style="cursor:pointer"` : ''}/>`;
      }).join('');
      const lastActual = [...series].reverse().find(s => s.actual !== null);
      const lastActualIndex = lastActual ? series.indexOf(lastActual) : -1;
      const last = series[series.length - 1];
      const legend = `<circle cx="${L + 4}" cy="11" r="4" fill="${CHART_SERIES.blue}"/><text x="${L + 13}" y="14" font-size="10" fill="${CHART_INK.secondary}">Actual dispatched</text><line x1="${L + 112}" x2="${L + 132}" y1="11" y2="11" stroke="${CHART_SERIES.orange}" stroke-width="2" stroke-dasharray="6 4"/><text x="${L + 137}" y="14" font-size="10" fill="${CHART_INK.secondary}">Forecast</text>`;
      return `<svg viewBox="0 0 ${W} ${H}" class="w-full" role="img" aria-label="Monthly square metres, actual against forecast">${ticks}${legend}
        ${todayX === null ? '' : `<line x1="${todayX}" x2="${todayX}" y1="${T - 4}" y2="${H - B}" stroke="${CHART_INK.muted}" stroke-dasharray="3 3"/><text x="${todayX + 4}" y="${T + 6}" font-size="10" font-weight="700" fill="${CHART_INK.secondary}">Today</text>`}
        <polyline points="${line('forecast')}" fill="none" stroke="${CHART_SERIES.orange}" stroke-width="2" stroke-dasharray="6 4"/>
        <polyline points="${line('actual')}" fill="none" stroke="${CHART_SERIES.blue}" stroke-width="2"/>${points}${labels}
        ${lastActual ? `<text x="${x(lastActualIndex)}" y="${y(lastActual.actual) - 10}" text-anchor="middle" font-size="10" font-weight="700" fill="${CHART_INK.primary}">${fmtNum(lastActual.actual, 0)}</text>` : ''}
        <text x="${x(series.length - 1) + 8}" y="${y(last.forecast) + 3}" font-size="10" fill="${CHART_INK.secondary}">Forecast</text>
        <line class="chart-cross" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="${CHART_INK.secondary}" visibility="hidden"/>${hits}</svg>`;
    }
    // Horizontal bars for one measure: one hue, rounded end at the value, direct value labels in ink
    function ceoBars(items, unit) {
      const W = 520, rowH = 30, L = 168, R = 92;
      const max = Math.max(1, ...items.map(i => i.value));
      const H = items.length * rowH + 4;
      const rows = items.map((it, n) => {
        const w = Math.max(it.value > 0 ? 3 : 0, (W - L - R) * it.value / max);
        const y = n * rowH + 7;
        const value = unit === 'USD' ? formatUSD(it.value) : `${fmtNum(it.value, 0)} m²`;
        const name = it.label.length > 26 ? `${it.label.slice(0, 25)}…` : it.label;
        return `<g data-tip="${esc(`${it.label}\n${value}`)}"><rect x="0" y="${y - 7}" width="${W}" height="${rowH}" fill="transparent"/>
          <text x="${L - 8}" y="${y + 10}" text-anchor="end" font-size="11" fill="${CHART_INK.secondary}">${esc(name)}</text>
          <rect x="${L}" y="${y}" width="${w}" height="14" rx="4" fill="${CHART_SERIES.blue}"/>
          <text x="${L + w + 6}" y="${y + 11}" font-size="11" font-weight="700" fill="${CHART_INK.primary}">${value}</text></g>`;
      }).join('');
      return `<svg viewBox="0 0 ${W} ${H}" class="w-full" role="img" aria-label="${unit === 'USD' ? 'Outstanding amount for each row' : 'Square metres at each stage'}">${rows}</svg>`;
    }
    function wireChartTips() {
      if (window.chartTip) return;
      const tip = document.createElement('div');
      tip.className = 'fixed z-50 hidden pointer-events-none px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-medium whitespace-pre-line shadow-lg';
      document.body.appendChild(tip);
      window.chartTip = tip;
      document.addEventListener('pointermove', e => {
        const el = e.target.closest?.('[data-tip]');
        document.querySelectorAll('.chart-cross').forEach(c => c.setAttribute('visibility', 'hidden'));
        if (!el) { tip.classList.add('hidden'); return; }
        tip.textContent = el.dataset.tip;
        tip.classList.remove('hidden');
        const box = tip.getBoundingClientRect();
        tip.style.left = `${Math.min(window.innerWidth - box.width - 8, e.clientX + 14)}px`;
        tip.style.top = `${Math.max(8, e.clientY - box.height - 10)}px`;
        if (el.dataset.cx) {
          const cross = el.ownerSVGElement?.querySelector('.chart-cross');
          if (cross) { cross.setAttribute('x1', el.dataset.cx); cross.setAttribute('x2', el.dataset.cx); cross.setAttribute('visibility', 'visible'); }
        }
      });
    }
    function ceoRegionChart() {
      const W = 760, H = 230, L = 52, R = 16, T = 30, B = 28;
      const colours = { MALAYSIA: CHART_SERIES.blue, INDIA: CHART_SERIES.orange, ROW: CHART_SERIES.aqua };
      const rows = allMr11Rows();
      const regions = Object.keys(CEO_REGIONS);
      const values = MONTH_KEYS.map((_, i) => regions.map(g => rows.filter(r => regionOf(r) === g).reduce((a, r) => a + (r.monthsM2[i] || 0), 0)));
      const max = Math.max(100, ...values.map(v => v.reduce((a, b) => a + b, 0)));
      const band = (W - L - R) / MONTH_KEYS.length;
      const scale = v => (H - T - B) * v / max;
      const barW = Math.min(44, band * 0.5);
      const bars = values.map((v, i) => {
        const bx = L + i * band + (band - barW) / 2;
        let top = H - B;
        const present = v.map((m, g) => ({ m, g })).filter(x => x.m > 0);
        const total = v.reduce((a, b) => a + b, 0);
        const parts = present.map((p, n) => {
          const h = Math.max(2, scale(p.m) - (n < present.length - 1 ? 2 : 0));
          top -= h;
          const y = top;
          top -= n < present.length - 1 ? 2 : 0;
          const name = regions[p.g];
          const isTop = n === present.length - 1;
          const shape = isTop
            ? `<path d="M${bx},${y + h} V${y + Math.min(4, h)} Q${bx},${y} ${bx + Math.min(4, h)},${y} H${bx + barW - Math.min(4, h)} Q${bx + barW},${y} ${bx + barW},${y + Math.min(4, h)} V${y + h} Z" fill="${colours[name]}"/>`
            : `<rect x="${bx}" y="${y}" width="${barW}" height="${h}" fill="${colours[name]}"/>`;
          return `<g data-tip="${esc(`${MONTH_LABELS[i]}, ${CEO_REGIONS[name]}\n${fmtNum(p.m, 0)} m² of ${fmtNum(total, 0)} m²`)}">${shape}</g>`;
        }).join('');
        return `${parts}${total ? `<text x="${bx + barW / 2}" y="${top - 5}" text-anchor="middle" font-size="10" font-weight="700" fill="${CHART_INK.primary}">${fmtNum(total, 0)}</text>` : ''}<text x="${bx + barW / 2}" y="${H - 9}" text-anchor="middle" font-size="10" fill="${CHART_INK.muted}">${MONTH_LABELS[i]}</text>`;
      }).join('');
      const ticks = [0, max / 2, max].map(v => `<line x1="${L}" x2="${W - R}" y1="${H - B - scale(v)}" y2="${H - B - scale(v)}" stroke="${CHART_INK.grid}"/><text x="${L - 6}" y="${H - B - scale(v) + 3}" text-anchor="end" font-size="10" fill="${CHART_INK.muted}">${fmtNum(v, 0)}</text>`).join('');
      const legend = regions.map((g, i) => `<rect x="${L + i * 100}" y="5" width="10" height="10" rx="2" fill="${colours[g]}"/><text x="${L + 14 + i * 100}" y="14" font-size="10" fill="${CHART_INK.secondary}">${CEO_REGIONS[g]}</text>`).join('');
      return `<svg viewBox="0 0 ${W} ${H}" class="w-full" role="img" aria-label="Monthly square metres stacked by region">${ticks}${bars}${legend}</svg>`;
    }

    // ---- Charts that follow "View by" (month, project or country) ----
    // Categorical colours in a fixed order (checked for colour-blind separation); "Other" is grey.
    // Colour follows the entity: a stage, month or country keeps its colour whatever the filter.
    const CEO_CAT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17'];
    const CEO_OTHER = '#9a9a9a';
    const CEO_VIEWS = { month: 'Months', project: 'Projects', country: 'Countries' };
    function ceoLegend(names, colours) {
      return `<div class="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">${names.map((n, i) => `<span class="inline-flex items-center gap-1.5"><span class="inline-block w-2.5 h-2.5 rounded-sm" style="background:${colours[i]}"></span>${esc(n)}</span>`).join('')}</div>`;
    }
    // The groups for the chosen view: each has a label and the rows (and month) it covers
    function ceoGroups(rows) {
      const view = appState.ceoView;
      if (view === 'month') { const cm = ceoMonths(); return cm.keys.map((key, i) => ({ label: cm.labels[i], rows, month: key, mi: i })); }
      const by = view === 'country' ? countryOf : projectOf;
      const map = new Map();
      rows.forEach(r => { const k = by(r); if (!map.has(k)) map.set(k, []); map.get(k).push(r); });
      return [...map.entries()].map(([label, list]) => ({ label, rows: list }));
    }
    // New formwork (MFE New lines) forecast m² for some rows, one month ('YYYY-MM') or every month the CEO hub shows
    function newFormworkM2(rows, key) {
      const lines = (typeof mr11Lines === 'function' ? mr11Lines(rows) : rows).filter(isMfeNew);
      const months = key ? [key] : ceoMonths().keys;
      return lines.reduce((a, l) => a + months.reduce((x, k) => x + lineForecastIn(l, k), 0), 0);
    }
    // Horizontal bars, one row per group, one thin bar per series (grouped): for measures that do not add up
    function ceoGroupedH(groups, names, colours) {
      const W = 760, L = 170, R = 80, barH = 9, gap = 2, pad = 12;
      const rowH = names.length * (barH + gap) + pad;
      const H = groups.length * rowH + 6;
      const max = Math.max(1, ...groups.flatMap(g => g.values));
      const rows = groups.map((g, n) => {
        const y0 = n * rowH + pad / 2;
        const label = g.label.length > 26 ? `${g.label.slice(0, 25)}…` : g.label;
        const bars = g.values.map((v, k) => {
          const w = Math.max(v > 0 ? 3 : 0, (W - L - R) * v / max);
          const y = y0 + k * (barH + gap);
          return `<g data-tip="${esc(`${g.label}, ${names[k]}\n${v === null ? 'no figure per month yet' : `${fmtNum(v, 0)} m²`}`)}"><rect x="${L}" y="${y - 1}" width="${W - L}" height="${barH + 2}" fill="transparent"/><rect x="${L}" y="${y}" width="${w}" height="${barH}" rx="3" fill="${colours[k]}"/>${v > 0 ? `<text x="${L + w + 5}" y="${y + barH - 1}" font-size="9" fill="${CHART_INK.secondary}">${fmtNum(v, 0)}</text>` : ''}</g>`;
        }).join('');
        return `<text x="${L - 8}" y="${y0 + (rowH - pad) / 2 + 4}" text-anchor="end" font-size="11" font-weight="600" fill="${CHART_INK.primary}">${esc(label)}</text>${bars}${n ? `<line x1="0" x2="${W}" y1="${n * rowH}" y2="${n * rowH}" stroke="${CHART_INK.grid}"/>` : ''}`;
      }).join('');
      return `<svg viewBox="0 0 ${W} ${H}" class="w-full" role="img" aria-label="Square metres at each stage, by ${CEO_VIEWS[appState.ceoView].toLowerCase()}">${rows}</svg>`;
    }
    // Horizontal stacked bars, one row per group: for parts that add up to a total (2px gaps between parts)
    function ceoStackedH(groups, names, colours) {
      const W = 760, L = 170, R = 70, barH = 16, rowH = 30;
      const H = groups.length * rowH + 4;
      const totals = groups.map(g => g.values.reduce((a, b) => a + b, 0));
      const max = Math.max(1, ...totals);
      const rows = groups.map((g, n) => {
        const y = n * rowH + 7;
        let x = L;
        const present = g.values.map((v, k) => ({ v, k })).filter(p => p.v > 0);
        const parts = present.map((p, i) => {
          const w = Math.max(2, (W - L - R) * p.v / max - (i < present.length - 1 ? 2 : 0));
          const out = `<g data-tip="${esc(`${g.label}, ${names[p.k]}\n${fmtNum(p.v, 0)} m² of ${fmtNum(totals[n], 0)} m²`)}"><rect x="${x}" y="${y}" width="${w}" height="${barH}" rx="${i === present.length - 1 ? 3 : 0}" fill="${colours[p.k]}"/></g>`;
          x += w + 2;
          return out;
        }).join('');
        const label = g.label.length > 26 ? `${g.label.slice(0, 25)}…` : g.label;
        return `<text x="${L - 8}" y="${y + 12}" text-anchor="end" font-size="11" fill="${CHART_INK.secondary}">${esc(label)}</text>${parts}<text x="${x + 4}" y="${y + 12}" font-size="11" font-weight="700" fill="${CHART_INK.primary}">${fmtNum(totals[n], 0)}</text>`;
      }).join('');
      return `<svg viewBox="0 0 ${W} ${H}" class="w-full" role="img" aria-label="Monthly square metres, by ${CEO_VIEWS[appState.ceoView].toLowerCase()}">${rows}</svg>`;
    }
    // Keeps the first five series and folds the rest into "Other", so no colour is ever made up
    function foldSeries(names, groups) {
      if (names.length <= CEO_CAT.length) return { names, groups, colours: names.map((_, i) => CEO_CAT[i]) };
      const keep = CEO_CAT.length - 1;
      return {
        names: [...names.slice(0, keep), 'Other'],
        groups: groups.map(g => ({ ...g, values: [...g.values.slice(0, keep), g.values.slice(keep).reduce((a, b) => a + b, 0)] })),
        colours: [...CEO_CAT.slice(0, keep), CEO_OTHER]
      };
    }
    function setCeoView(value) { appState.ceoView = CEO_VIEWS[value] ? value : 'month'; try { localStorage.setItem('ceo.view', appState.ceoView); } catch {} renderCeo(); }
    function setCeoCountry(value) { appState.ceoCountry = value; renderCeo(); }
    function setCeoProject(value) { appState.ceoProject = value; renderCeo(); }
    function ceoDataTable(head, rows) {
      return `<details class="text-xs"><summary class="cursor-pointer text-slate-500 font-semibold">View as a table</summary><div class="overflow-x-auto pt-2">${table(head, rows)}</div></details>`;
    }
    function ceoPickMonth(key) { appState.ceoMonth = appState.ceoMonth === key ? '' : key; renderCeo(); }
    function setCeoRegion(value) { appState.ceoRegion = value; renderCeo(); }
    function setCeoMonth(value) { appState.ceoMonth = value; renderCeo(); }
    // 'ALL' switches every status on; a status button switches that one on or off
    function toggleAspStatus(value) {
      const on = appState.aspStatuses;
      if (value === 'ALL') appState.aspStatuses = null;
      else if (on === null) appState.aspStatuses = [value];
      else appState.aspStatuses = on.includes(value) ? on.filter(s => s !== value) : [...on, value];
      try { localStorage.setItem('ceo.aspStatuses', JSON.stringify(appState.aspStatuses)); } catch {}
      renderCeo();
    }
    function renderCeo() {
      const root = $('ceo-content');
      if (!can('CEO')) {
        root.innerHTML = '<div class="p-6 rounded-xl bg-white border border-slate-200 text-sm text-slate-600">The CEO Executive Hub opens for the CEO and administrators. Switch "Viewing as" to try it.</div>';
        return;
      }
      ceoLineCache = new WeakMap();
      const rows = ceoRows();
      const series = ceoSeries(rows);
      // The months shown follow today (ceoMonths); a month picked earlier that has dropped out is let go
      const { keys: KEYS, labels: LABELS } = ceoMonths();
      const month = KEYS.includes(appState.ceoMonth) ? appState.ceoMonth : '';
      const monthIdx = KEYS.indexOf(month);
      let stages;
      let stageNote = 'Totals for the rows that match the filters.';
      if (month) {
        const sum = f => rows.reduce((a, r) => a + monthStage(r, month)[f], 0);
        stages = { 'Forecast (BD)': rows.reduce((a, r) => a + rowForecastIn(r, month), 0), Design: sum('design'), Processed: sum('processed'), Manufactured: sum('produced'), 'Dispatched (actual)': sum('dispatched'), Sailed: sum('sailed') };
        const redesign = rows.filter(r => /Re-Design Only/.test(r.product)).reduce((a, r) => a + rowForecastIn(r, month), 0);
        stageNote = `Pipeline for ${LABELS[monthIdx]}. Re-Design Only rows, shown apart: ${fmtNum(redesign, 0)} m². Sailed counts the sailed days Dispatch keyed in for the month.`;
      } else {
        stages = stageTotals(rows);
      }
      // Where the stock is now (dept-tables.js sfStock): manufactured but not dispatched is in the warehouse; an overseas
      // line dispatched but not sailed is at the port. Today's figures, whatever month is picked
      const stockLines = window.sfStock ? rows.flatMap(ceoLinesOf) : [];
      const stockNow = { warehouse: stockLines.reduce((a, l) => a + window.sfStock.inWarehouse(l), 0), port: stockLines.reduce((a, l) => a + window.sfStock.atPort(l), 0) };
      const asp = ceoAsp(rows);
      // The price section has its own status filter, separate from the rest of the dashboard
      const aspOn = appState.aspStatuses;
      const aspRows = aspOn === null ? rows : rows.filter(r => aspOn.includes(String(r.status || '').trim()));
      const aspSec = ceoAsp(aspRows);
      const aspPicker = `<div class="flex flex-wrap items-center gap-2 text-[11px]"><span class="font-semibold text-slate-600">Count projects that are:</span><div class="sf-seg" role="group" aria-label="Project statuses counted in this section">${['ALL', ...PROJECT_STATUSES].map(s => { const pressed = s === 'ALL' ? aspOn === null : aspOn !== null && aspOn.includes(s); return `<button type="button" onclick="toggleAspStatus('${s}')" aria-pressed="${pressed}" class="${pressed ? 'bg-slate-900 text-white' : ''}">${s === 'ALL' ? 'All' : esc(s)}</button>`; }).join('')}</div><span class="text-slate-500">This choice applies to this section only.</span></div>`;
      const perM2 = s => (s.m2 > 0 ? s.usd / s.m2 : null), perM2Acc = s => (s.m2 > 0 ? s.acc / s.m2 : null);
      const usdOr = v => (v === null ? '—' : formatUSD(v)), myrOr = v => (v === null ? '—' : `MYR ${fmtNum(v * USD_RATES.MYR)}`);
      // Forecast accuracy counts the months that have ended (not the current one, still under way)
      const ended = series.filter(s => s.actual !== null && !s.partial && s.forecast > 0);
      const accuracy = ended.length ? Math.max(0, 100 - ended.reduce((a, s) => a + Math.abs(s.actual - s.forecast), 0) / ended.reduce((a, s) => a + s.forecast, 0) * 100) : null;
      const card = (label, val, unit = 'm²') => `<div class="p-4 rounded-xl bg-white border border-slate-200 shadow-xs"><span class="text-xs font-semibold text-slate-500 block">${label}</span><span class="text-xl font-extrabold font-mono text-slate-900">${fmtNum(val, 0)}</span> <span class="text-[11px] text-slate-500">${unit}</span></div>`;
      const view = appState.ceoView, viewName = CEO_VIEWS[view];
      const groups = ceoGroups(rows);
      // Each group's stages: a month uses that month's figures; a project or country its totals (or the picked month's)
      // A month's sailed m² comes from the Overseas sheet's sailed days; projects and countries show their totals
      const STAGES = ['Forecast', 'Design', 'Processed', 'Manufactured', 'Dispatched', 'Sailed'];
      const stagesOf = g => {
        const key = g.month || month;
        if (key) {
          const sum = f => g.rows.reduce((a, r) => a + monthStage(r, key)[f], 0);
          return [g.rows.reduce((a, r) => a + rowForecastIn(r, key), 0), sum('design'), sum('processed'), sum('produced'), sum('dispatched'), sum('sailed')];
        }
        const t = stageTotals(g.rows);
        return [g.rows.reduce((a, r) => a + KEYS.reduce((x, k) => x + rowForecastIn(r, k), 0), 0), t.Design, t.Processed, t.Manufactured, t.Dispatched, t.Sailed];
      };
      const stageGroups = groups.map(g => ({ label: g.label, values: stagesOf(g) }));
      const stageColours = STAGES.map((_, i) => CEO_CAT[i]);
      // Monthly m² stacked: months stacked by country, or projects and countries stacked by month
      let stack;
      if (view === 'month') {
        const countries = [...new Set(rows.map(countryOf))].sort((a, b) => rows.filter(r => countryOf(r) === b).reduce((x, r) => x + r.ncaQty, 0) - rows.filter(r => countryOf(r) === a).reduce((x, r) => x + r.ncaQty, 0));
        stack = foldSeries(countries, groups.map(g => ({ label: g.label, values: countries.map(c => rows.filter(r => countryOf(r) === c).reduce((a, r) => a + rowForecastIn(r, g.month), 0)) })));
      } else {
        stack = { names: LABELS, colours: LABELS.map((_, i) => CEO_CAT[i] || CEO_OTHER), groups: groups.map(g => ({ label: g.label, values: KEYS.map(k => g.rows.reduce((a, r) => a + rowForecastIn(r, k), 0)) })) };
      }
      // New formwork forecast for each project or country (the month view keeps the actual-vs-forecast line)
      const nfItems = groups.map(g => ({ label: g.label, value: newFormworkM2(g.rows, month) })).sort((a, b) => b.value - a.value);
      const byGroup = groups.map(g => {
        const v = stagesOf(g);
        return [esc(g.label), g.rows.length, ...v.map(x => (x === null ? '—' : `<span class="font-mono">${fmtNum(x, 0)}</span>`))];
      });
      const countries = [...new Set(allMr11Rows().map(countryOf))].sort();
      const projectsList = allMr11Rows().filter(r => !appState.ceoCountry || countryOf(r) === appState.ceoCountry);
      const latency = DEPT_KEYS.map(k => {
        const mine = appState.updates.concat(appState.activity).some(u => u.who === ROLES[k] && (u.when || '').startsWith(DEMO_TODAY));
        const last = mine ? DEMO_TODAY : DEPT_LAST_ENTRY[k];
        const days = daysBetween(last, DEMO_TODAY);
        return [ROLES[k], esc(last), `<span class="font-mono ${days > 3 ? 'text-amber-700 font-bold' : ''}">${days} day(s)</span>`];
      });
      root.innerHTML = `
        <div class="bg-white rounded-xl border border-slate-200 shadow-xs p-4 flex flex-wrap items-center justify-between gap-3">
          <div><h2 class="text-base font-bold text-slate-900">CEO Executive Intelligence Overview</h2><p class="text-xs text-slate-500">From the latest MR11.</p></div>
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <div class="inline-flex rounded-lg border border-slate-300 overflow-hidden" role="group" aria-label="View the charts by">${Object.entries(CEO_VIEWS).map(([k, n]) => `<button type="button" onclick="setCeoView('${k}')" aria-pressed="${view === k}" class="px-3 py-1.5 font-semibold ${view === k ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}">By ${n.toLowerCase()}</button>`).join('')}</div>
            <select onchange="setCeoCountry(this.value)" aria-label="Country" class="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold"><option value="">All countries</option>${countries.map(c => `<option value="${esc(c)}" ${appState.ceoCountry === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
            <select onchange="setCeoProject(this.value)" aria-label="Project" class="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold max-w-[220px]"><option value="">All projects</option>${projectsList.map(r => `<option value="${esc(r.key)}" ${appState.ceoProject === r.key ? 'selected' : ''}>${esc(projectOf(r))}</option>`).join('')}</select>
            <select onchange="setCeoMonth(this.value)" aria-label="Month" class="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold"><option value="">All months</option>${KEYS.map((k, i) => `<option value="${k}" ${month === k ? 'selected' : ''}>${LABELS[i]}</option>`).join('')}</select>
            <button onclick="appState.ceoCountry = ''; appState.ceoProject = ''; appState.ceoMonth = ''; renderCeo()" class="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold">Clear</button>
            <button onclick="syncMr11()" class="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white font-bold">Refresh Data</button>
          </div>
        </div>
        <div><div class="sf-ceo-cards">${card('Projects', rows.length, 'rows')}${Object.entries(stages).map(([k, v]) => card(k, v)).join('')}</div><p class="text-[11px] text-slate-500 mt-1.5">${esc(stageNote)}</p>
          <div class="sf-ceo-cards mt-3">${card('In warehouse now', stockNow.warehouse)}${card('At port now', stockNow.port)}</div><p class="text-[11px] text-slate-500 mt-1.5">Stock today, whatever month is picked. In warehouse = manufactured minus dispatched. At port = overseas lines dispatched minus sailed. The Dispatch page has the day-by-day movement.</p></div>
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div class="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-2">
            ${view === 'month' ? `<h3 class="text-sm font-bold text-slate-900">Monthly m² · Actual vs Forecast <span class="text-[11px] font-semibold text-slate-500">(new formwork only)</span></h3>
            <p class="text-[11px] text-slate-500">Actual = m² dispatched in the month (the Dispatch sheet), as in the Excel MR11. Forecast = BD's monthly forecast. This month's actual is so far. Click a month to see its pipeline.</p>
            ${ceoChart(series)}
            <div class="overflow-x-auto">${table(['Month', 'Status', 'Actual (dispatched) m²', 'Forecast (BD) m²', 'Difference m²', 'Difference %'], series.map(x => {
              const diff = x.actual === null ? null : x.actual - x.forecast;
              return [esc(x.label), x.actual === null ? 'To come' : x.partial ? 'This month, so far' : 'Ended', x.actual === null ? '—' : `<span class="font-mono font-bold">${fmtNum(x.actual, 0)}</span>`, `<span class="font-mono">${fmtNum(x.forecast, 0)}</span>`,
                diff === null ? '—' : `<span class="font-mono ${diff < 0 ? 'text-amber-700' : ''}">${diff > 0 ? '+' : ''}${fmtNum(diff, 0)}</span>`, diff === null || !x.forecast ? '—' : `<span class="font-mono">${diff > 0 ? '+' : ''}${fmtNum(diff / x.forecast * 100, 1)}%</span>`];
            }))}</div>`
            : `<h3 class="text-sm font-bold text-slate-900">Forecast m² by ${view} <span class="text-[11px] font-semibold text-slate-500">(new formwork only)</span></h3>
            <p class="text-[11px] text-slate-500">${esc(month ? `Forecast for ${LABELS[monthIdx]}.` : `Forecast from ${LABELS[0]} to ${LABELS[LABELS.length - 1]}.`)} Largest first.</p>
            ${nfItems.length ? ceoBars(nfItems, 'm2') : '<p class="text-xs text-slate-500">No rows match the filters.</p>'}
            ${ceoDataTable([view === 'country' ? 'Country' : 'Project', 'New formwork m²'], nfItems.map(x => [esc(x.label), fmtNum(x.value, 0)]))}`}
          </div>
          <div class="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-2.5 text-xs">
            <h3 class="text-sm font-bold text-slate-900">Pricing &amp; Readiness</h3>
            ${[['Average selling price, MFE New contracts (USD/m²)', formatUSD(asp.contract.core)], ['Same, with acc. (USD/m²)', formatUSD(asp.contract.acc)], ['Average selling price (MYR/m²)', `MYR ${fmtNum(asp.contract.core * USD_RATES.MYR)}`], ['USD to MYR', fmtNum(USD_RATES.MYR)], ['LME cash (USD/MT)', fmtNum(appState.lmeToday, 0)], ['Forecast accuracy, ended months', accuracy === null ? 'n/a' : `${fmtNum(accuracy, 1)}%`]].map(([k, v]) => `<div class="flex justify-between gap-2 border-b border-slate-100 pb-1.5"><span class="text-slate-500">${k}</span><strong class="font-mono text-right">${v}</strong></div>`).join('')}
          </div>
        </div>
        <div class="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-2">
          <h3 class="text-sm font-bold text-slate-900">Average selling price per month <span class="text-[11px] font-semibold text-slate-500">(MFE New, USD per m²)</span></h3>
          ${aspPicker}
          <p class="text-[11px] text-slate-500">Worked out as in the Excel MR11: each month's price weighted by that month's m². Ended months use the m² dispatched (Actual); this month and later use BD's forecast. USD/m² = selling price + LME adjustment + aluminium. With acc. = the final selling price, which adds props, WPB, waler &amp; accessories and freight.${aspSec.unpriced ? ` ${aspSec.unpriced} MFE New line${aspSec.unpriced === 1 ? '' : 's'} with no price yet ${aspSec.unpriced === 1 ? 'is' : 'are'} left out.` : ''}</p>
          ${aspSec.months.some(m => m.m2 > 0) ? `<div class="max-w-2xl">${ceoBars(aspSec.months.filter(m => m.m2 > 0).map(m => ({ label: `${m.label} (${m.basis.toLowerCase()})`, value: m.usd / m.m2 })), 'USD')}</div>` : `<p class="text-xs text-slate-500">${aspOn !== null && !aspOn.length ? 'No status is switched on. Pick at least one above.' : 'No priced MFE New m² in these months.'}</p>`}
          <div class="overflow-x-auto">${table(['Month', 'Basis', 'm²', 'Value (USD)', 'USD/m²', 'USD/m² with acc.', 'MYR/m²'], [
            ...aspSec.months.map(m => [esc(m.label), m.basis, `<span class="font-mono">${fmtNum(m.m2, 0)}</span>`, `<span class="font-mono">${formatUSD(m.usd)}</span>`, `<strong class="font-mono">${usdOr(perM2(m))}</strong>`, `<span class="font-mono">${usdOr(perM2Acc(m))}</span>`, `<span class="font-mono">${myrOr(perM2(m))}</span>`]),
            [`<strong>${esc(LABELS[0])} to ${esc(LABELS[LABELS.length - 1])}</strong>`, '', `<strong class="font-mono">${fmtNum(aspSec.period.m2, 0)}</strong>`, `<strong class="font-mono">${formatUSD(aspSec.period.usd)}</strong>`, `<strong class="font-mono">${usdOr(perM2(aspSec.period))}</strong>`, `<strong class="font-mono">${usdOr(perM2Acc(aspSec.period))}</strong>`, `<strong class="font-mono">${myrOr(perM2(aspSec.period))}</strong>`]
          ])}</div>
          <h4 class="text-xs font-bold text-slate-700 pt-2">By country, ${esc(month ? LABELS[monthIdx] : `${LABELS[0]} to ${LABELS[LABELS.length - 1]}`)}</h4>
          ${(list => (list.length ? `<div class="overflow-x-auto">${table(['Country', 'm²', 'USD/m²', 'USD/m² with acc.', 'MYR/m²'], list.map(c => [esc(c.label), `<span class="font-mono">${fmtNum(c.m2, 0)}</span>`, `<strong class="font-mono">${usdOr(perM2(c))}</strong>`, `<span class="font-mono">${usdOr(perM2Acc(c))}</span>`, `<span class="font-mono">${myrOr(perM2(c))}</span>`]))}</div>` : '<p class="text-xs text-slate-500">No priced MFE New m² for this choice.</p>'))(aspSec.byCountry(month ? [month] : KEYS))}
        </div>
        <div class="grid grid-cols-1 gap-6">
          <div class="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-2">
            <h3 class="text-sm font-bold text-slate-900">Production Pipeline (m²) by ${view}</h3>
            <p class="text-[11px] text-slate-500">${esc(view === 'month' ? 'How far each month has moved through each stage.' : month ? `How far ${LABELS[monthIdx]} has moved through each stage, for each ${view}.` : `How far the work has moved through each stage, for each ${view}.`)}</p>
            ${ceoLegend(STAGES, stageColours)}
            ${stageGroups.length ? ceoGroupedH(stageGroups, STAGES, stageColours) : '<p class="text-xs text-slate-500">No rows match the filters.</p>'}
            ${ceoDataTable([({ month: 'Month', project: 'Project', country: 'Country' })[view], ...STAGES], stageGroups.map(g => [esc(g.label), ...g.values.map(v => (v === null ? '—' : fmtNum(v, 0)))]))}
          </div>
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div class="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-2">
            <h3 class="text-sm font-bold text-slate-900">Total m² by ${view}</h3>
            <p class="text-[11px] text-slate-500">Forecast, design, processed, manufactured, dispatched and sailed for each ${view}.</p>
            <div class="overflow-x-auto">${table([({ month: 'Month', project: 'Project', country: 'Country' })[view], 'Rows', ...STAGES], byGroup)}</div>
          </div>
          <div class="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-2">
            <h3 class="text-sm font-bold text-slate-900">KPI Baseline: Data Latency</h3>
            <div class="overflow-x-auto">${table(['Department', 'Last Entry', 'Age'], latency)}</div>
          </div>
        </div>
        <div class="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-2">
          <h3 class="text-sm font-bold text-slate-900">${view === 'month' ? 'Monthly m² by country' : `Monthly m² by ${view}`}</h3>
          <p class="text-[11px] text-slate-500">${view === 'month' ? 'Entered monthly values, each month split by country.' : `Entered monthly values for each ${view}, split by month.`}</p>
          ${ceoLegend(stack.names, stack.colours)}
          ${stack.groups.length ? ceoStackedH(stack.groups, stack.names, stack.colours) : '<p class="text-xs text-slate-500">No rows match the filters.</p>'}
          ${ceoDataTable([({ month: 'Month', project: 'Project', country: 'Country' })[view], ...stack.names, 'Total'], stack.groups.map(g => [esc(g.label), ...g.values.map(v => fmtNum(v, 0)), fmtNum(g.values.reduce((a, b) => a + b, 0), 0)]))}
        </div>
        <div class="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-2">
          <h3 class="text-sm font-bold text-slate-900">MR11 Raw Data</h3>
          <div class="overflow-x-auto">${table(['MR11 Row', 'Country', 'Status', 'NCA m²', 'Final Price', 'Manufactured m²', 'Shipped m²', 'Advance'], rows.map(r => [esc(r.customerProject.trim()), esc(countryOf(r)), esc(r.status), `<span class="font-mono">${fmtNum(r.ncaQty)}</span>`, `<span class="font-mono">${formatUSD(r.finalPrice)}</span>`, `<span class="font-mono">${fmtNum(r.producedM2)}</span>`, `<span class="font-mono">${fmtNum(r.shippedM2)}</span>`, esc(r.advStatus)]))}</div>
        </div>`;
    }

    // =========================================================================
    // PHASE 1: ADMIN PERMISSIONS
    // =========================================================================
    const MAIN_ADMIN = 'admin@mfeformwork.com';
    // No CEO preset: as in the built system, the CEO role is added by IT in the database
    const ADMIN_PRESETS = { ADMIN: 'System Administrator', BD: 'Business Development', FINANCE: 'Finance', SHELLPLAN: 'Shell Plan', DESIGN: 'Design', PLANNING: 'Planning', PRODUCTION: 'Production', DISPATCH: 'Dispatch' };
    function presetOf(roles) {
      if (roles.includes('CEO')) return 'CEO';
      if (roles.includes('ADMIN')) return 'ADMIN';
      return roles.length === 1 && ADMIN_PRESETS[roles[0]] ? roles[0] : 'CUSTOM';
    }
    function renderAdminUsers() {
      const root = $('admin-users');
      if (!isAdmin()) {
        root.innerHTML = '<p class="text-sm text-slate-600">Administrators only.</p>';
        $('admin-form').classList.add('hidden');
        return;
      }
      $('admin-form').classList.remove('hidden');
      const presetOptions = Object.entries(ADMIN_PRESETS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
      $('admin-new-dept').innerHTML = $('admin-new-dept').innerHTML || presetOptions;
      root.innerHTML = table(['User Account', 'Primary Role (Auto-Config)', 'Global MR11', ...DEPT_KEYS.map(k => ROLES[k]), 'State', 'Action'], appState.users.map(u => {
        const protectedUser = u.email === MAIN_ADMIN;
        const current = presetOf(u.roles);
        const presetCell = current === 'CEO'
          ? '<span class="font-semibold">CEO (set by IT)</span>'
          : `<select onchange="setUserPreset('${esc(u.email)}', this.value)" ${protectedUser ? 'disabled' : ''} aria-label="Primary role for ${esc(u.name)}" class="px-2 py-1 bg-white border border-slate-300 rounded-lg font-semibold disabled:bg-slate-100">${Object.entries(ADMIN_PRESETS).map(([k, v]) => `<option value="${k}" ${current === k ? 'selected' : ''}>${v}</option>`).join('')}<option value="CUSTOM" ${current === 'CUSTOM' ? 'selected' : ''} disabled>Custom Permissions</option></select>`;
        const deptCells = DEPT_KEYS.map(k => {
          const on = u.roles.includes('ADMIN') || u.roles.includes(k);
          return `<button onclick="toggleUserDept('${esc(u.email)}', '${k}')" ${protectedUser || u.roles.includes('ADMIN') ? 'disabled' : ''} class="px-2 py-0.5 rounded text-[10px] font-bold ${on ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}">${on ? 'Enabled' : 'Hidden'}</button>`;
        });
        const action = protectedUser ? pill('Protected System Account', 'amber') : `<button onclick="deleteUser('${esc(u.email)}')" class="px-2 py-1 rounded border border-rose-300 text-rose-700 text-[11px] font-semibold whitespace-nowrap">Delete User Account</button>`;
        return [`<strong>${esc(u.name)}</strong><div class="text-[11px] text-slate-500">${esc(u.email)}</div>`, presetCell, pill('Enabled', 'emerald'), ...deptCells, pill('ACTIVE', 'emerald'), action];
      }));
    }
    function createUser() {
      if (!guard(['ADMIN'], 'create users')) return;
      const name = $('admin-new-name').value.trim(), email = $('admin-new-email').value.trim().toLowerCase();
      if (!name) { notify('Enter the person\'s full name.', 'error'); return; }
      if (!/^[^@\s'"<>]+@[^@\s'"<>]+\.[^@\s'"<>]+$/.test(email)) { notify('Enter a valid corporate email address.', 'error'); return; }
      if (appState.users.some(u => u.email === email)) { notify('That email address already has an account.', 'error'); return; }
      const temporary = $('admin-new-password').value;
      if (temporary.length < 8) { notify('The temporary password needs at least 8 characters.', 'error'); return; }
      appState.users.push({ name, email, roles: [$('admin-new-dept').value], password: temporary, usingDefault: true });
      $('admin-new-name').value = ''; $('admin-new-email').value = ''; $('admin-new-password').value = '';
      logActivity(`Created user ${email} as ${ADMIN_PRESETS[appState.users[appState.users.length - 1].roles[0]]}`);
      notify(`Account created for ${name}. They change the starting password when they first sign in.`, 'success');
      renderAdminUsers();
      renderApprovals();
    }
    function setUserPreset(email, preset) {
      if (!guard(['ADMIN'], 'change roles')) return;
      const u = appState.users.find(x => x.email === email);
      u.roles = [preset];
      logActivity(`Changed ${email} to ${ADMIN_PRESETS[preset]}`);
      notify('Saved. It takes full effect the next time this person signs in.', 'info');
      renderAdminUsers();
      renderApprovals();
    }
    function toggleUserDept(email, dept) {
      if (!guard(['ADMIN'], 'change roles')) return;
      const u = appState.users.find(x => x.email === email);
      u.roles = u.roles.includes(dept) ? u.roles.filter(r => r !== dept) : [...u.roles, dept];
      logActivity(`${u.roles.includes(dept) ? 'Enabled' : 'Hid'} ${ROLES[dept]} for ${email}`);
      renderAdminUsers();
      renderApprovals();
    }
    function deleteUser(email) {
      if (!guard(['ADMIN'], 'delete users')) return;
      if (email === MAIN_ADMIN) { notify('The main administrator account cannot be deleted.', 'error'); return; }
      askModal({
        title: 'Delete User Account', desc: `This removes ${email} and cannot be undone. Type the email address to confirm.`, label: 'Email address', confirm: 'Delete User', min: 3,
        onOk: typed => {
          if (typed.toLowerCase() !== email) { notify('The email address did not match, so nothing was deleted.', 'error'); return; }
          appState.users = appState.users.filter(u => u.email !== email);
          logActivity(`Deleted user ${email}`);
          notify('User deleted.', 'success');
          renderAdminUsers();
          renderApprovals();
        }
      });
    }

    // =========================================================================
    // PHASE 1: DEPARTMENT WORKBOOK VIEWER, PLANNING LEDGER & PRODUCTION REGISTRY
    // =========================================================================
    const WORKBOOK_DEPTS = { BD: 'Business Development', FINANCE: 'Finance', DESIGN: 'Shell Plan & Design', PLANNING: 'Planning', PRODUCTION: 'Production', DISPATCH: 'Dispatch' };
    const ENTRY_STEP = { BD: 'Step 1', FINANCE: 'Step 2', DESIGN: 'Step 3', PLANNING: 'Step 4', PRODUCTION: 'Step 5', DISPATCH: 'Step 6' };
    function allowedWorkbookDepts() {
      if (appState.role === 'ADMIN') return Object.keys(WORKBOOK_DEPTS);
      if (appState.role === 'SHELLPLAN') return ['DESIGN'];
      return Object.keys(WORKBOOK_DEPTS).filter(k => k === appState.role);
    }
    const columnLetter = n => { let s = ''; n += 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
    // A line's own project number: the project's first five digits and the line's stream
    function lineNoOf(r) { return typeof window.mr11LineNo === 'function' ? window.mr11LineNo(r) : r.projectNo; }
    function rowStreamNo(r) { return r.isLive ? (/^\d{6,7}$/.test(r.projectNo) ? String(parseInt(r.projectNo.slice(5), 10)) : '1') : r.stream; }
    function buildDeptSheet(dept, part) {
      // One row per MR11 line, each with its own figures
      const rows = typeof mr11Lines === 'function' ? mr11Lines(allMr11Rows()) : allMr11Rows();
      const defs = {
        BD: [['Customer & Project Name', r => r.customerProject.trim()], ['Project No', lineNoOf], ['Project Shortname', r => r.shortName], ['Stream', rowStreamNo], ['Countries', r => r.country], ['State', r => r.location], ['PIC', r => r.pic], ['Status', r => r.status], ['Product Type', r => r.product], ['Formwork Type', r => r.formworkSystem]],
        FINANCE: [['Customer & Project Name', r => r.customerProject.trim()], ['Project No', lineNoOf], ['Stream', rowStreamNo], ['Payment Term', r => r.paymentTerm], ['Payment Status', r => r.advStatus], ['Actual Received', r => formatUSD(r.actualReceived)], ['Payment Date', r => r.paymentDate || '']],
        DESIGN: [['Project No', lineNoOf], ['Project Name', r => r.customerProject.trim()], ['Stream', rowStreamNo], ['Shell Plan Status - Pending Consultant Drawings', r => r.shellStatus], ['Shell Plan Approved Date', r => r.shellDate], ['Formwork Design Status', r => r.designStatus], ['Actual Formwork Order Completion Date', r => r.designDate], ['Total Quantity Ordered m2', r => r.designFinal ?? '']],
        PLANNING: [['Contract No.', lineNoOf], ['Project Shortname', r => r.shortName], ['Project Name', r => r.customerProject.trim()], ['Stream', rowStreamNo], ['Cumulative Processed (Project)', r => processedOf(r)], ['Processed Date', r => r.processedDate || '']],
        PRODUCTION: [['Contract No.', lineNoOf], ['Project Shortname', r => r.shortName], ['Stream', rowStreamNo], ['Cumulative Manufactured (Project, m²)', r => r.producedM2], ['Latest Day With Output', r => r.producedDate || '']],
        DISPATCH: part === 'OVERSEAS'
          ? [['Project Name', r => r.customerProject.trim()], ['Stream', rowStreamNo], ['ETD', r => r.etd || ''], ['ATD', r => r.atd || ''], ['Formwork Quantity Sailed (m²)', r => sailedOf(r)]]
          : [['Project Name', r => r.customerProject.trim()], ['Stream', rowStreamNo], ['Delivered', r => r.dispatchDate || ''], ['Cumulative Dispatched (Project)', r => r.shippedM2]]
      };
      const list = dept === 'DISPATCH' ? rows.filter(r => (regionOf(r) === 'MALAYSIA') === (part !== 'OVERSEAS')) : rows;
      const def = defs[dept];
      return {
        name: 'Sheet1', merges: [],
        rows: [def.map(d => d[0]), ...list.map(r => def.map(d => d[1](r)))],
        style: [{ fill: '#00FFFF', font: '#000000', bold: true }, ...list.map(r => ({ fill: FORMWORK_FILL[r.formworkSystem] || '', font: PRODUCT_FONT[r.product] || '#000000' }))]
      };
    }
    const workbookKey = () => (appState.wbDept === 'DISPATCH' ? `DISPATCH-${appState.wbPart}` : appState.wbDept);
    function renderWorkbook() {
      const root = $('wb-content');
      const allowed = allowedWorkbookDepts();
      if (!allowed.length) {
        root.innerHTML = '<div class="p-6 rounded-xl bg-white border border-slate-200 text-sm text-slate-600">No department tabs assigned. Ask an administrator to give you your department\'s role.</div>';
        return;
      }
      if (!allowed.includes(appState.wbDept)) { appState.wbDept = allowed[0]; appState.wbView = 'SHEET'; }
      const dept = appState.wbDept;
      const uploaded = appState.workbooks[workbookKey()];
      const hasLedger = dept === 'PLANNING' || dept === 'PRODUCTION';
      if (!hasLedger) appState.wbView = 'SHEET';
      const uploadLabel = dept === 'DISPATCH' ? `Upload ${appState.wbPart === 'OVERSEAS' ? 'Overseas' : 'Local'}` : hasLedger ? 'Upload &amp; Sync' : 'Upload &amp; Deploy';
      const btn = (active, onclick, label) => `<button onclick="${onclick}" class="px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${active ? 'bg-slate-900 text-white border-slate-900' : 'bg-white border-slate-300 text-slate-700'}">${label}</button>`;
      let body;
      if (appState.wbView === 'LEDGER') {
        body = dept === 'PLANNING' ? renderSeriesLedger() : renderProductionRegistry();
      } else {
        const sheets = uploaded ? uploaded.sheets : [buildDeptSheet(dept, appState.wbPart)];
        const index = Math.min(appState.wbSheet, sheets.length - 1);
        const tabs = sheets.map((s, i) => `<button onclick="appState.wbSheet = ${i}; renderWorkbook()" class="px-3 py-1 rounded border text-xs font-semibold ${i === index ? 'bg-white border-slate-300 text-sky-700' : 'border-transparent text-slate-500'}">${esc(s.name)}</button>`).join('');
        body = `<div class="overflow-auto custom-scrollbar max-h-[560px] border border-slate-300 rounded-t-lg" style="zoom:${appState.wbZoom}%">${renderSheetGrid(sheets[index])}</div>
          <div class="flex items-center gap-2 px-3 py-2 bg-slate-50 border border-t-0 border-slate-300 rounded-b-lg text-[10px] font-bold uppercase text-slate-500">Sheets: ${tabs}</div>`;
      }
      const ledgerLabel = dept === 'PLANNING' ? 'Series Ledger' : 'Production Series';
      root.innerHTML = `<div id="wb-card" class="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div class="flex items-center gap-2"><h2 class="text-sm font-extrabold tracking-wider uppercase text-slate-900">${esc(WORKBOOK_DEPTS[dept])}</h2>${pill('ONLINE', 'emerald')}</div>
            <p class="text-[11px] text-slate-500">Active ledger: <span class="font-mono text-slate-800">${esc(uploaded ? uploaded.file : `online entry, ${ENTRY_STEP[dept]}`)}</span> • Verified by ${esc(uploaded ? uploaded.by : ROLES[appState.role])}</p>
          </div>
          <div class="flex flex-wrap items-center gap-1.5 text-xs">
            ${allowed.length > 1 ? `<select onchange="setWorkbookDept(this.value)" aria-label="Department" class="px-2 py-1.5 bg-white border border-slate-300 rounded-lg font-semibold">${allowed.map(k => `<option value="${k}" ${k === dept ? 'selected' : ''}>${esc(WORKBOOK_DEPTS[k])}</option>`).join('')}</select>` : ''}
            ${dept === 'DISPATCH' ? btn(appState.wbPart === 'LOCAL', "setWorkbookPart('LOCAL')", 'Local') + btn(appState.wbPart === 'OVERSEAS', "setWorkbookPart('OVERSEAS')", 'Overseas') : ''}
            ${hasLedger ? btn(appState.wbView === 'SHEET', "setWorkbookView('SHEET')", 'Active Sheet') + btn(appState.wbView === 'LEDGER', "setWorkbookView('LEDGER')", ledgerLabel) : ''}
            <button onclick="setWorkbookZoom(-15)" aria-label="Zoom out" class="px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-bold">−</button>
            <button onclick="setWorkbookZoom(0)" title="Reset zoom" class="px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-mono">${appState.wbZoom}%</button>
            <button onclick="setWorkbookZoom(15)" aria-label="Zoom in" class="px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-bold">+</button>
            <button onclick="toggleWorkbookFullscreen()" class="px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold">Full Screen</button>
            <button onclick="startWorkbookUpload()" id="wb-upload-btn" class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold">${uploadLabel}</button>
          </div>
        </div>
        ${appState.rules.importOpen ? '<p class="text-[11px] font-semibold text-amber-800 p-2 rounded bg-amber-50 border border-amber-200">The one-time go-live import is open. After it closes, uploads are refused and departments enter online.</p>' : ''}
        ${body}
      </div>`;
    }
    function renderSheetGrid(sheet) {
      const rows = sheet.rows.slice(0, 5000);
      const width = Math.min(200, rows.reduce((a, r) => Math.max(a, r.length), 0));
      const merges = sheet.merges || [];
      const covered = new Set();
      const start = {};
      merges.forEach(m => {
        start[`${m.s.r}_${m.s.c}`] = m;
        for (let r = m.s.r; r <= m.e.r; r++) for (let c = m.s.c; c <= m.e.c; c++) if (r !== m.s.r || c !== m.s.c) covered.add(`${r}_${c}`);
      });
      const head = `<tr><th class="sticky top-0 bg-slate-200 border border-slate-300 px-2 py-1 text-[11px] text-slate-600">#</th>${Array.from({ length: width }, (_, c) => `<th class="sticky top-0 bg-slate-200 border border-slate-300 px-2 py-1 text-[11px] text-slate-600">${columnLetter(c)}</th>`).join('')}</tr>`;
      const body = rows.map((row, r) => {
        const st = sheet.style?.[r] || {};
        const cells = Array.from({ length: width }, (_, c) => {
          if (covered.has(`${r}_${c}`)) return '';
          const m = start[`${r}_${c}`];
          const span = m ? ` rowspan="${m.e.r - m.s.r + 1}" colspan="${m.e.c - m.s.c + 1}"` : '';
          return `<td${span} class="border border-slate-200 px-2 py-1 whitespace-nowrap ${st.bold ? 'font-bold' : ''}" style="${st.fill ? `background:${st.fill};` : ''}${st.font ? `color:${st.font};` : ''}">${esc(row[c] ?? '')}</td>`;
        }).join('');
        return `<tr><td class="bg-slate-100 border border-slate-200 px-2 py-1 text-center text-[10px] font-mono text-slate-500">${r + 1}</td>${cells}</tr>`;
      }).join('');
      return `<table class="text-xs border-collapse bg-white">${head}${body}</table>`;
    }
    function setWorkbookDept(dept) { appState.wbDept = dept; appState.wbView = 'SHEET'; appState.wbSheet = 0; renderWorkbook(); }
    function setWorkbookPart(part) { appState.wbPart = part; appState.wbSheet = 0; renderWorkbook(); }
    function setWorkbookView(view) { appState.wbView = view; renderWorkbook(); }
    function setWorkbookZoom(step) { appState.wbZoom = step === 0 ? 100 : Math.min(135, Math.max(20, appState.wbZoom + step)); renderWorkbook(); }
    function toggleWorkbookFullscreen() {
      if (document.fullscreenElement) { document.exitFullscreen(); return; }
      const card = $('wb-card');
      if (card.requestFullscreen) card.requestFullscreen().catch(() => notify('Full screen is not available in this browser window.', 'error'));
    }
    // Phase 2 retires uploads: only the one-time go-live import can still load a workbook
    function startWorkbookUpload() {
      if (!appState.rules.importOpen) {
        notify(`Excel uploads are retired. ${WORKBOOK_DEPTS[appState.wbDept]} enters online in ${ENTRY_STEP[appState.wbDept]}. An administrator can open the one-time go-live import in Rules.`, 'error');
        return;
      }
      $('wb-file').click();
    }
    function handleWorkbookFile(input) {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      if (!/\.xlsx$/i.test(file.name)) { notify('Only .xlsx workbooks can be imported.', 'error'); return; }
      if (file.size > 25 * 1024 * 1024) { notify('The file is over the 25 MB limit.', 'error'); return; }
      if (typeof XLSX === 'undefined') { notify('SheetJS library is still loading. Please try again in a moment.', 'error'); return; }
      const key = workbookKey();
      const uploadBtn = $('wb-upload-btn');
      if (uploadBtn) uploadBtn.textContent = 'Deploying...';
      file.arrayBuffer().then(buffer => {
        const wb = XLSX.read(buffer, { type: 'array' });
        const sheets = wb.SheetNames.map(name => {
          const ws = wb.Sheets[name];
          return { name, merges: ws['!merges'] || [], rows: XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false }) };
        });
        appState.workbooks[key] = { file: file.name, by: ROLES[appState.role], sheets };
        appState.wbSheet = 0;
        logActivity(`Imported workbook ${file.name} for ${key}`);
        notify(`${file.name} imported with ${sheets.length} sheet(s). This viewer shows its values; the file stays on this computer.`, 'success');
        renderWorkbook();
      }).catch(() => {
        notify('That file could not be read. Your previous data is still active.', 'error');
        renderWorkbook();
      });
    }
    function renderSeriesLedger() {
      const rows = allMr11Rows();
      const swatch = hex => `<span class="inline-flex items-center gap-1.5"><span class="w-3 h-3 rounded-full inline-block" style="background:${hex}"></span><span class="font-mono text-[10px] text-slate-500">${hex}</span></span>`;
      const entries = [];
      rows.forEach(r => (r.isLive ? appState.planningSeries : (r.seriesLedger || [])).forEach(s => entries.push({ r, s })));
      return `<div class="space-y-2"><div><h3 class="text-[11px] font-bold tracking-wider uppercase text-slate-500">Planning Sequence Ledger</h3><p class="text-xs text-slate-500">${entries.length} series phases, kept as history for the cumulative processed figure.</p></div>
        <div class="overflow-x-auto">${table(['Contract No.', 'Shortcode', 'Customer &amp; Project Name', 'Stream', 'Signature Color', 'Series', 'Processed (m²)', 'Target Volume (m²)', 'Closing Timestamp', 'Recorded Date'], entries.map(({ r, s }) => [
          esc(r.projectNo), esc(r.shortName), `<span style="color:${PRODUCT_FONT[r.product]}">${esc(r.customerProject.trim())}</span>`, `Stream ${esc(rowStreamNo(r))}`, swatch(PRODUCT_FONT[r.product] || '#000000'), esc(s.series), `<span class="font-mono font-bold">${fmtNum(s.processed)}</span>`, `<span class="font-mono">${fmtNum(s.area)}</span>`, esc(s.closing || '—'), esc(s.date)
        ]))}</div></div>`;
    }
    function renderProductionRegistry() {
      const rows = [];
      [...new Set(appState.panels.map(p => p.series).filter(Boolean))].sort().forEach(series => {
        const list = appState.panels.filter(p => p.series === series && PANEL_STAGES.indexOf(p.stage) >= PANEL_STAGES.indexOf('PRODUCED'));
        rows.push({ contract: appState.projectNo, short: $('bd-short-name').value, project: appState.projectName, stream: rowStreamNo(mr11RowsKeepLive()[0]), hex: PRODUCT_FONT[appState.productType], series, produced: list.reduce((a, p) => a + p.m2, 0), updated: appState.panelLog[0]?.date || '' });
      });
      referenceMR11Projects.filter(r => !r.deleted && r.producedM2 > 0).forEach(r => rows.push({ contract: r.projectNo, short: r.shortName, project: r.customerProject.trim(), stream: r.stream, hex: PRODUCT_FONT[r.product], series: 'S1', produced: r.producedM2, updated: r.producedDate }));
      return `<div class="space-y-2"><div><h3 class="text-[11px] font-bold tracking-wider uppercase text-slate-500">Production Series Registry</h3><p class="text-xs text-slate-500">Monthly files reset, but earlier months are kept here.</p></div>
        <div class="overflow-x-auto">${table(['Contract No.', 'Shortcode', 'Customer &amp; Project Name', 'Stream', 'Signature Color', 'Series', 'Manufactured (m²)', 'Updated'], rows.map(x => [esc(x.contract), esc(x.short), `<span style="color:${x.hex}">${esc(x.project)}</span>`, `Stream ${esc(x.stream)}`, `<span class="w-3 h-3 rounded-full inline-block" style="background:${x.hex}"></span>`, esc(x.series), `<span class="font-mono font-bold">${fmtNum(x.produced)}</span>`, esc(x.updated)]), 'No production series recorded yet.')}</div></div>`;
    }

    // Shell Plan approval history, newest first, with a project picker
    function renderApprovalHistory() {
      const own = (appState.shellPlans || []).flatMap(p => p.revs.filter(x => x.status === 'Approved').map(x => ({ project: appState.projectName, no: appState.projectNo, stream: 'Whole project', type: p.type, status: x.status, revision: x.rev, approved: x.date, submitted: $('sp-sub-date').value, seen: x.date })));
      const live = appState.shellRevisions.filter(x => /^(Approved|Reapprove)$/.test(x.status)).map(x => ({ project: appState.projectName, no: appState.projectNo, stream: rowStreamNo(mr11RowsKeepLive()[0]), status: x.status, revision: window.revLetter(x.rev), approved: x.status === 'Approved' ? x.date : '', submitted: $('sp-sub-date').value, seen: x.date }));
      const samples = referenceMR11Projects.filter(r => !r.deleted).flatMap(r => (r.approvals || []).map(a => ({ project: r.customerProject.trim(), no: r.projectNo, stream: r.stream, ...a })));
      const all = [...own, ...live, ...samples].sort((a, b) => String(b.seen).localeCompare(String(a.seen)));
      const picker = $('approval-project');
      const current = picker.value;
      picker.innerHTML = `<option value="">All projects</option>${[...new Set(all.map(a => a.project))].map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('')}`;
      picker.value = current;
      $('approval-history').innerHTML = table(['Project', 'Project No', 'Stream', 'Building type', 'Status', 'Revision', 'Approved', 'Submitted', 'First Seen'], all.filter(a => !picker.value || a.project === picker.value).map(a => [esc(a.project), esc(window.projectNoText(a.no)), esc(a.stream), esc(a.type || '—'), pill(a.status, a.status === 'Approved' ? 'emerald' : 'amber'), `Rev ${esc(a.revision)}`, esc(a.approved) || '—', esc(a.submitted) || '—', esc(a.seen)]));
    }

    // =========================================================================
    // PHASE 1: PAGES BY ROLE, SIGN-IN, SIGN-OUT & CHANGE PASSWORD
    // =========================================================================
    const COMMON_TABS = [9, 10, 11, 12, 13, 18, 19, 20, 22];
    const ROLE_TABS = { BD: [1, 17], FINANCE: [2, 17], SHELLPLAN: [3, 17], DESIGN: [3, 17], PLANNING: [5, 17], PRODUCTION: [4, 17], DISPATCH: [7, 8, 17, 21], SITE: [8], CEO: [15] };
    function tabAllowed(tab, role = appState.role) { return role === 'ADMIN' || COMMON_TABS.includes(tab) || (ROLE_TABS[role] || []).includes(tab); }
    function applyRoleNav() {
      const admin = isAdmin();
      document.querySelectorAll('[id^="tab-btn-"]').forEach(btn => {
        btn.classList.toggle('hidden', !tabAllowed(Number(btn.id.replace('tab-btn-', ''))));
      });
      document.querySelectorAll('#step-bar .lucide-chevron-right').forEach(el => el.classList.toggle('hidden', !admin));
      document.querySelectorAll('#step-bar .step-divider').forEach(el => el.classList.toggle('hidden', !admin));
    }
    const PROTOTYPE_PASSWORD = /*@if hosted*/''/*@else*/'demo1234'/*@endif*/;
    function currentUser() { return appState.users.find(u => u.email === appState.currentUserEmail); }
    function renderUserChip() {
      const u = currentUser();
      $('header-user').textContent = u ? u.name : '';
      const key = $('header-key-btn');
      const flagged = u && u.usingDefault;
      key.dataset.state = flagged ? 'warn' : '';
      key.title = flagged ? 'You are using the default password. Change it.' : 'Change password';
    }
    function signOut() {
      appState.currentUserEmail = '';
      $('signin-email').value = '';
      $('signin-password').value = '';
      $('signin-error').textContent = '';
      $('signin-screen').classList.remove('hidden');
      $('signin-screen').classList.add('flex');
      $('signin-email').focus();
    }
    function performLogin() {
      const email = $('signin-email').value.trim().toLowerCase();
      const password = $('signin-password').value;
      const error = $('signin-error');
      if (!email || !password) { error.textContent = 'Enter your email and password.'; return; }
      const user = appState.users.find(u => u.email === email);
      if (!user) { error.textContent = 'No account found for this email'; return; }
      if (user.password !== password) {
        error.textContent = 'Wrong password';
        $('signin-password').value = '';
        $('signin-password').focus();
        return;
      }
      appState.currentUserEmail = email;
      $('signin-screen').classList.add('hidden');
      $('signin-screen').classList.remove('flex');
      $('role-select').value = user.roles[0];
      setRole(user.roles[0]);
      logActivity(`${user.name} signed in`);
      if (user.usingDefault) notify('You are using the default password. Please change it with the key icon.', 'info');
      renderUserChip();
      // Signing in opens the MR11 Master Schedule first
      if (tabAllowed(9)) switchTab(9);
    }
    function openPasswordModal() {
      ['pw-current', 'pw-new', 'pw-confirm'].forEach(id => { $(id).value = ''; });
      $('pw-error').textContent = '';
      $('password-modal').classList.remove('hidden');
      $('password-modal').classList.add('flex');
      $('pw-current').focus();
    }
    function closePasswordModal() {
      $('password-modal').classList.add('hidden');
      $('password-modal').classList.remove('flex');
    }
    function submitPasswordChange() {
      const u = currentUser();
      const current = $('pw-current').value, next = $('pw-new').value, confirmValue = $('pw-confirm').value;
      const error = $('pw-error');
      if (current !== u.password) { error.textContent = 'Your current password is not correct.'; return; }
      if (next.length < 8) { error.textContent = 'Your new password needs at least 8 characters.'; return; }
      if (next !== confirmValue) { error.textContent = 'The two new passwords do not match.'; return; }
      if (next === current || next === PROTOTYPE_PASSWORD) { error.textContent = 'It cannot be the same as your current password or the default one.'; return; }
      u.password = next;
      u.usingDefault = false;
      logActivity(`${u.name} changed their password`);
      closePasswordModal();
      renderUserChip();
      notify('Password changed. Use your new password the next time you sign in.', 'success');
    }

    // =========================================================================
    // SHARED REFRESH & START-UP
    // =========================================================================
    function fillRowSelects() {
      const rows = allMr11Rows();
      ['item-row'].forEach(id => {
        const el = $(id);
        const current = el.value;
        el.innerHTML = rows.map(r => `<option value="${r.key}">${esc(r.customerProject.trim())}</option>`).join('');
        if (rows.some(r => r.key === current)) el.value = current;
      });
    }
    function refreshAll() {
      if (!appState.ready) return;
      fillRowSelects();
      renderBdWarnings();
      renderNca();
      renderFinance();
      renderShellHistory();
      renderApprovalHistory();
      renderItems();
      renderPanels();
      renderSeriesHistory();
      renderYardEvidence();
      renderMarket();
      // The two heaviest views are drawn only while their page is open; switchTab draws them on arrival
      if (appState.activeTab === 9) renderMR11PipelineTab();
      renderNotes();
      renderReminders();
      renderAlerts();
      renderApprovals();
      renderValidation();
      renderReports();
      if (appState.activeTab === 15) renderCeo();
      renderAdminUsers();
      renderWorkbook();
      renderUserChip();
      applyRoleNav();
      if (typeof renderFeatures === 'function') renderFeatures();
      refreshIcons();
    }
    // Every saved change to an online form is logged with who changed what, and the old and new values
    function watchFormChanges() {
      document.addEventListener('focusin', e => { if (e.target.matches?.('input, select, textarea')) e.target.dataset.prev = e.target.value; });
      document.addEventListener('change', e => {
        const el = e.target;
        if (!el.id || el.type === 'file' || el.type === 'checkbox' || !el.closest('.step-panel') || el.closest('#step-panel-14') || el.closest('#step-panel-10') || el.closest('#step-panel-13') || el.closest('#step-panel-15') || el.closest('#step-panel-16') || el.closest('#step-panel-17') || el.closest('#step-panel-18') || el.closest('#step-panel-19') || el.closest('#step-panel-20') || el.closest('#step-panel-22')) return;
        // Search boxes, filters and pickers only change what is on screen, so they are not logged
        if (!/^(bd|pt|sp|des)-/.test(el.id) && /search|filter|zoom|density|picker|project$|-sel$/i.test(el.id)) return;
        if (el.dataset.prev === undefined || el.dataset.prev === el.value) return;
        const label = el.closest('div')?.querySelector('label')?.textContent?.trim() || el.getAttribute('aria-label') || el.placeholder || el.id;
        logActivity(`${label.replace(/\s*\*$/, '')}: "${el.dataset.prev}" to "${el.value}"`);
        el.dataset.prev = el.value;
        refreshAll();
      });
    }

    function resetAllDemoData() {
      try { localStorage.removeItem('mr11.zoom'); localStorage.removeItem('mr11.hiddenGroups'); } catch {}
      location.reload();
    }

    // Initialize on load
    function pinMenuOnly() {
      const header = document.querySelector('header');
      const bar = document.getElementById('step-bar');
      if (!header || !bar) return;
      const menu = [...header.children].find(c => c.contains(bar)) || bar;
      header.style.top = `${-Math.round(menu.getBoundingClientRect().top - header.getBoundingClientRect().top)}px`;
    }
    window.addEventListener('DOMContentLoaded', () => {
      pinMenuOnly();
      if (window.ResizeObserver) new ResizeObserver(pinMenuOnly).observe(document.querySelector('header'));
      window.addEventListener('resize', pinMenuOnly);
    });
    window.addEventListener('DOMContentLoaded', () => {
      $('role-select').innerHTML = Object.entries(ROLES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
      const deptOptions = DEPT_KEYS.map(k => `<option value="${k}">${ROLES[k]}</option>`).join('');
      $('reminder-filter').innerHTML = `<option value="">All departments</option>${deptOptions}`;
      $('rem-dept').innerHTML = deptOptions;
      propagateBDData();
      recalculateCommercial();
      validateShellPlanSchedule();
      validateDesignSchedule();
      appState.lorrySeq = 1;
      appState.users.forEach(u => Object.assign(u, { password: PROTOTYPE_PASSWORD, usingDefault: true }));
      appState.hiddenGroups = mr11GroupKeys(loadPref('mr11.hiddenGroups', []));
      appState.mr11Zoom = loadPref('mr11.zoom', 100);
      generateReport('Automatic, Monday', '2026-11-16');
      appState.activity.shift();
      appState.ready = true;
      renderRules();
      refreshAll();
      watchFormChanges();
      wireChartTips();
      refreshIcons();
    });
  