
    // =========================================================================
    // MR11 LINES: as in Phase 1, every project has one MR11 line for each stream
    // with its blocks and formwork type (and product type). BD keeps the live
    // project's lines on the BD page; the sample projects carry sample lines.
    // A line's NCA m² is its own; the project's forecast, processed, produced,
    // shipped and sailed m² are split by each line's share of the m², because
    // departments report those per project. Each line also has its own selling
    // price and payment terms (blank means the project's); the project's contract
    // value, advance and payment milestones are the sum of its lines. Everything
    // else outside the MR11 ledger (alerts, gates, the CEO hub, reports) still
    // works per project.
    // =========================================================================
    const DEFAULT_LIVE_LINES = [
      { id: 'L1', stream: 'Stream 1', blocks: 'Block A', formwork: 'MIVAN/MONOLITIC FORMWORK', product: 'MFE New', m2: 450 },
      { id: 'L2', stream: 'Stream 2', blocks: 'Block B', formwork: 'MIVAN/MONOLITIC FORMWORK', product: 'MFE New', m2: 250 },
      { id: 'L3', stream: 'Stream 3', blocks: 'Central Core', formwork: 'QUICK DECK / LIGHTDECK', product: 'MFE New', m2: 150 }
    ];
    if (!Array.isArray(appState.mr11Lines)) appState.mr11Lines = DEFAULT_LIVE_LINES.map(l => ({ ...l }));
    // Sample lines for the sample projects; each set adds up to that project's NCA
    const REF_LINES = {
      'MY-26-0104': [
        { id: 'L1', stream: 'Stream 1', blocks: 'Block B1', formwork: 'MIVAN/MONOLITIC FORMWORK', product: 'MFE New', m2: 700 },
        { id: 'L2', stream: 'Stream 2', blocks: 'Block B2', formwork: 'MIVAN/MONOLITIC FORMWORK', product: 'MFE Used (Refurbished)', m2: 200, price: 118 },
        { id: 'L3', stream: 'Stream 3', blocks: 'Block B3', formwork: 'QUICK DECK / LIGHTDECK', product: 'MFE New', m2: 300, price: 132, terms: '30% Advance / 70% CAD' }
      ],
      'PH-26-0219': [
        { id: 'L1', stream: 'Stream 1', blocks: 'Core', formwork: 'QUICK DECK / LIGHTDECK', product: 'MFE Used (Refurbished)', m2: 600 },
        { id: 'L2', stream: 'Stream 2', blocks: 'Podium', formwork: 'ROBUST FORMWORK / ROBUSTFORM', product: 'MFE Used (Refurbished)', m2: 350, price: 126, terms: '30% Advance / 70% LC' }
      ],
      'SG-26-0305': [
        { id: 'L1', stream: 'Stream 1', blocks: 'Transfer', formwork: 'PREMIUM FORMWORK', product: 'Modification', m2: 420 },
        { id: 'L2', stream: 'Stream 2', blocks: 'Podium Deck', formwork: 'ADAPTER FORMWORK / ADAPTERFORM', product: 'Modification', m2: 200 }
      ],
      'IN-26-0412': [
        { id: 'L1', stream: 'Stream 1', blocks: 'Core', formwork: 'MIVAN/MONOLITIC FORMWORK', product: 'Re-Design Only (Non-physical Despatch)', m2: 300 }
      ]
    };
    const streamNumber = s => String(s ?? '').replace(/[^0-9.]/g, '') || '1';
    const fillOf = formwork => FORMWORK_FILL[formwork] || '';
    // A line's stream number is its own; a project row keeps the old rule
    window.rowStreamNo = (orig => r => (r && r._line ? streamNumber(r._line.stream) : orig(r)))(window.rowStreamNo);
    // Processed and sailed m² are project figures, so a line gets its share of the m².
    // The amount received is worked out per line further down, from the line's own terms.
    const shareOf = r => (r && r._share !== undefined ? r._share : 1);
    ['processedOf', 'sailedOf'].forEach(name => {
      const orig = window[name];
      if (typeof orig === 'function') window[name] = r => orig(r) * shareOf(r);
    });

    // ---- Streams and building types: one stream per tower; Design breaks each BD line down ----
    // BD's line m² is an estimate. Shell Plan gives each line its actual m² per stream, kept in
    // appState.streamPlan.split[lineId] = [{ id, stream, m2 }] (its own saved section, which only
    // Shell Plan and Design write). The first piece of a line keeps the line's id, so what departments
    // entered for the line stays with it. A line Shell Plan has not split yet counts at BD's estimate:
    // under the stream it was saved with (lines from before streams moved to Shell Plan), or none.
    if (!appState.streamPlan || typeof appState.streamPlan !== 'object') appState.streamPlan = { names: [], split: {} };
    if (!appState.streamPlan.split || typeof appState.streamPlan.split !== 'object') appState.streamPlan.split = {};
    if (!Array.isArray(appState.streamPlan.names)) appState.streamPlan.names = [];
    // Saved data may come back without parts of the plan, so read it through these
    const splitOf = () => ((appState.streamPlan && appState.streamPlan.split) || {});
    window.streamSplitOf = splitOf;
    // As in Phase 1 (Aiteswar, 18 Dec 2026): each tower / block is one stream. A tower keeps the stream
    // a line of it was saved with (lines from before), and a new tower takes the next free number, in
    // the order BD's lines name them. Design then breaks a line down into building types
    // (Typical floor, Floor 10-20 ...), each with its own m².
    const towerOf = l => String((l && l.blocks) || '').trim();
    function towerStreams() {
      const map = new Map(), used = new Set();
      const lines = appState.mr11Lines || [];
      lines.forEach(l => {
        const t = towerOf(l), n = parseInt(String(l.stream || '').replace(/\D/g, ''), 10);
        if (!map.has(t) && n > 0 && !used.has(n)) { map.set(t, n); used.add(n); }
      });
      let next = 1;
      lines.forEach(l => {
        const t = towerOf(l);
        if (map.has(t)) return;
        while (used.has(next)) next++;
        map.set(t, next); used.add(next);
      });
      return new Map([...map].map(([t, n]) => [t, `Stream ${n}`]));
    }
    window.towerStreams = towerStreams;
    const lineStream = l => towerStreams().get(towerOf(l)) || 'Stream 1';
    window.lineStream = lineStream;
    // A piece's building type; pieces from the old stream split kept their stream name, shown as the type until renamed
    const typeOf = pc => String(pc.type ?? pc.stream ?? '').slice(0, 80);
    function linePieces(l) {
      const own = splitOf()[l.id];
      const stream = lineStream(l);
      if (Array.isArray(own) && own.length) return own.map(pc => ({ id: String(pc.id), stream, type: typeOf(pc), m2: Number(pc.m2) || 0, split: true }));
      return [{ id: l.id, stream, type: '', m2: Number(l.m2) || 0, split: false }];
    }
    window.linePieces = linePieces;
    // A line's actual m²: Shell Plan's split when there is one, else BD's estimate
    function lineActual(l) { return linePieces(l).reduce((a, pc) => a + pc.m2, 0); }
    window.lineActual = lineActual;
    const isSplit = l => Array.isArray(splitOf()[l.id]) && splitOf()[l.id].length > 0;
    window.lineIsSplit = isSplit;
    // The live project's MR11 rows: one for each stream piece of each BD line. A piece carries its
    // BD line's price, props, terms and its share of the line's forecast.
    function livePieceLines() {
      return appState.mr11Lines.flatMap((l, i) => {
        const pieces = linePieces(l);
        const actual = pieces.reduce((a, pc) => a + pc.m2, 0);
        const forecast = lineForecast(l);
        return pieces.map((pc, k) => {
          const share = actual > 0 ? pc.m2 / actual : (k === 0 ? 1 : 0);
          const piece = { ...l, id: pc.id, bdId: l.id, _bdIndex: i, stream: pc.stream, buildingType: pc.type, m2: pc.m2, _split: pc.split, _m2Forecast: true };
          delete piece.months;
          piece.forecast = forecast.map(f => ({ month: f.month, value: f.value * share }));
          return piece;
        });
      });
    }
    window.livePieceLines = livePieceLines;
    function linesOf(p) {
      const defs = p.isLive ? livePieceLines() : REF_LINES[p.projectNo];
      return Array.isArray(defs) && defs.length ? defs : [{ id: 'L1', stream: `Stream ${p.stream || 1}`, blocks: '', formwork: p.formworkSystem, product: p.product, m2: p.ncaQty }];
    }
    // Phase 1 order: stream, then lines with no fill before filled ones, then fill, then black text first
    function lineOrder(a, b) {
      const s = parseFloat(streamNumber(a.stream)) - parseFloat(streamNumber(b.stream));
      if (s) return s;
      const fa = fillOf(a.formwork), fb = fillOf(b.formwork);
      if (!fa !== !fb) return fa ? 1 : -1;
      if (fa !== fb) return fa.localeCompare(fb);
      const ka = (PRODUCT_FONT[a.product] || '#000000') === '#000000', kb = (PRODUCT_FONT[b.product] || '#000000') === '#000000';
      return ka === kb ? 0 : ka ? -1 : 1;
    }
    function mr11Lines(projects) {
      const out = [];
      (projects || allMr11Rows()).forEach(row => {
        const p = withLineMoney(row);
        const lines = [...linesOf(p)].sort(lineOrder);
        const m2Sum = lines.reduce((a, l) => a + (Number(l.m2) || 0), 0);
        const total = m2Sum || 1;
        // Line values follow the NCA, also while the lines do not add up to it yet
        const scale = m2Sum > 0 ? (Number(p.ncaQty) || 0) / m2Sum : 0;
        const building = p.isLive ? appState.buildingName : String(p.buildingStream || '').split('/')[0].trim();
        lines.forEach((l, i) => {
          const share = (Number(l.m2) || 0) / total;
          const part = v => (Number(v) || 0) * share;
          const money = lineMoney(p, l);
          out.push({
            ...p,
            _line: l, _share: share, _lineIndex: i, _lineCount: lines.length,
            lineKey: `${p.key}~${l.id || i}`,
            buildingStream: [l.stream, l.blocks, l.buildingType].filter(Boolean).join(' / '),
            stream: streamNumber(l.stream),
            formworkSystem: l.formwork || p.formworkSystem,
            product: l.product || p.product,
            ncaQty: Number(l.m2) || 0,
            monthsM2: p.isLive || Array.isArray(l.forecast) || Array.isArray(l.months) ? lineMonths(l) : (p.monthsM2 || []).map(part),
            _forecast: p.isLive || Array.isArray(l.forecast) ? lineForecast(l) : undefined,
            totalForecastM2: part(p.totalForecastM2),
            designFinal: p.designFinal ? part(p.designFinal) : p.designFinal,
            producedM2: part(p.producedM2),
            shippedM2: part(p.shippedM2),
            pendingM2: part(p.pendingM2),
            basePrice: money.base,
            finalPrice: money.final,
            // A live line shows its own product type's LME and add-ons
            ...(money.pricing ? { propsAcc: money.props.rate, lmeType: money.pricing.lmeMode, lmeDate: money.pricing.lmeMode === 'Variable' ? '' : money.pricing.lmeDate, lme: money.pricing.lmeBase ?? 0, lmeAdj: money.pricing.lmeAdj, aluminium: money.pricing.aluminium, freightAdj: money.pricing.freight } : {}),
            paymentTerm: money.text,
            advancePct: money.advancePct,
            advStatus: /CLEARED/.test(p.advStatus) ? `CLEARED (${fmtNum(money.advancePct, 0)}%)` : p.advStatus,
            _terms: money.terms, _value: (Number(l.m2) || 0) * scale * money.final, _ownPrice: money.ownPrice, _ownTerms: money.ownTerms
          });
        });
      });
      return out;
    }
    // The live project's NCA: each line's actual m² (see lineActual)
    function liveLinesTotal() { return appState.mr11Lines.reduce((a, l) => a + lineActual(l), 0); }
    window.liveLinesTotal = liveLinesTotal;
    // BD's estimates, before Shell Plan's split
    window.liveEstimateTotal = () => appState.mr11Lines.reduce((a, l) => a + (Number(l.m2) || 0), 0);
    // Every place the project's NCA figures disagree. People enter these, so a mismatch is allowed:
    // it only raises a warning (Aiteswar, 11 Dec 2026)
    function ncaMismatches() {
      const out = [];
      const off = (a, b, tol) => Math.abs(a - b) > tol;
      const lines = liveLinesTotal();
      // A line's amount on the BD page follows Shell Plan's m², so a changed line is not a mismatch
      const last = typeof latestNca === 'function' ? latestNca() : null;
      if (last && off(Number(last.qty) || 0, lines, 0.005)) out.push(`The latest NCA version (v${esc(last.version)}) is ${fmtNum(last.qty)} m²; the MR11 lines add up to ${fmtNum(lines)} m².`);
      const blocks = appState.blockNca || [];
      const has = v => v !== null && v !== undefined && v !== '';
      const nca = Number(appState.ncaArea) || 0;
      if (blocks.length) {
        const est = blocks.reduce((a, x) => a + (Number(x.est) || 0), 0);
        if (off(est, nca, 0.5)) out.push(`The towers / blocks' estimates add up to ${fmtNum(est)} m²; the project NCA is ${fmtNum(nca)} m².`);
        if (blocks.every(x => has(x.actual))) {
          const act = blocks.reduce((a, x) => a + (Number(x.actual) || 0), 0);
          if (off(act, nca, 0.5)) out.push(`The towers / blocks' actual NCA adds up to ${fmtNum(act)} m²; the project NCA is ${fmtNum(nca)} m².`);
        }
      }
      return out;
    }
    window.ncaMismatches = ncaMismatches;
    // The warning box for those, or nothing when the figures agree
    window.ncaMismatchHtml = () => {
      const list = ncaMismatches();
      if (!list.length) return '';
      return `<div class="sf-nca-warn bg-amber-50 border border-amber-300 text-amber-900 rounded-xl p-4 flex items-start gap-3" role="status">
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5 shrink-0 text-amber-600" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
          <div><h3 class="text-sm font-bold">The NCA figures don't match</h3>
            <ul class="text-xs mt-1 space-y-0.5 list-disc pl-4">${list.map(m => `<li>${m}</li>`).join('')}</ul>
            <p class="text-xs mt-1">Work can go ahead. Check with BD and Shell Plan which figure is right.</p></div>
        </div>`;
    };

    // ---- Each line's own monthly forecast ----
    // A line keeps its forecast in l.forecast as [{ month: 'YYYY-MM', value: m² }]. The user picks
    // how many months and which calendar month each one is; they need not be in a row, but a
    // month can be used once per line. A line with no forecast of its own is spread evenly over
    // 3 months from this month on (the project forecast and its default months were removed on 18 Dec 2026). Lines saved with the older l.months
    // (m² per month from this month on) are read as the same months.
    const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    function monthKeyFrom(start, add) {
      const [y, m] = String(start).split('-').map(Number);
      const d = new Date(Date.UTC(y, m - 1 + add, 1));
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    }
    function monthLabel(key) { const [y, m] = String(key).split('-').map(Number); return `${MONTH_NAMES[m - 1] || '?'} ${y}`; }
    // The months the pickers offer: the forecast window's first month and the 23 after it
    function monthChoices(extra = []) {
      const start = (typeof MONTH_KEYS !== 'undefined' && MONTH_KEYS[0]) || monthKeyFrom(new Date().toISOString().slice(0, 7), 0);
      const all = Array.from({ length: 24 }, (_, k) => monthKeyFrom(start, k));
      return [...new Set([...all, ...extra.filter(k => /^\d{4}-\d{2}$/.test(k))])].sort();
    }
    function forecastCount() { return 3; }
    // The forecast is entered in % of the line: l.forecast = [{ month, pct }]. Its m² are worked out
    // from the line's actual m² (Shell Plan's split, else BD's estimate), so the forecast follows
    // Shell Plan's figures without being typed again. Forecasts saved in m² before this ({ month,
    // value }, or the older l.months) are read as shares of BD's estimate, so they keep their m².
    // A line with no forecast of its own is spread evenly over 3 months.
    const hasPct = l => Array.isArray(l && l.forecast) && l.forecast.some(f => f && f.pct !== undefined);
    function savedM2Forecast(l) {
      if (Array.isArray(l && l.forecast)) return l.forecast.map(f => ({ month: String(f.month), value: Number(f.value) || 0 }));
      const keys = monthChoices();
      const count = forecastCount();
      return l.months.slice(0, Math.max(count, 1)).map((v, k) => ({ month: keys[k], value: Number(v) || 0 })).slice(0, count);
    }
    function linePcts(l) {
      if (hasPct(l)) return l.forecast.map(f => ({ month: String(f.month), pct: Number(f.pct) || 0 }));
      if (Array.isArray(l && l.forecast) || Array.isArray(l && l.months)) {
        const fc = savedM2Forecast(l);
        const ref = (Number(l.m2) || 0) > 0 ? Number(l.m2) : fc.reduce((a, f) => a + f.value, 0);
        return fc.map(f => ({ month: f.month, pct: ref > 0 ? (f.value / ref) * 100 : 0 }));
      }
      const keys = monthChoices();
      const count = forecastCount();
      const share = Math.floor((100 / count) * 100) / 100;
      return Array.from({ length: count }, (_, k) => ({ month: keys[k], pct: k === count - 1 ? round2(100 - share * (count - 1)) : share }));
    }
    window.linePcts = linePcts;
    function lineForecast(l) {
      // A stream piece carries its m² already worked out (livePieceLines)
      if (l && l._m2Forecast) return l.forecast.map(f => ({ month: String(f.month), value: Number(f.value) || 0 }));
      const m2 = appState.mr11Lines.includes(l) ? lineActual(l) : Number(l && l.m2) || 0;
      if (!hasPct(l) && !Array.isArray(l && l.forecast) && !Array.isArray(l && l.months)) {
        // Even split: the last month takes what rounding leaves, so the months add up exactly
        const count = forecastCount();
        const keys = monthChoices();
        const share = Math.floor((m2 / count) * 100) / 100;
        return Array.from({ length: count }, (_, k) => ({ month: keys[k], value: k === count - 1 ? round2(m2 - share * (count - 1)) : share }));
      }
      return linePcts(l).map(p => ({ month: p.month, value: (p.pct / 100) * m2 }));
    }
    window.lineForecast = lineForecast;
    // The line's forecast on the fixed six-month window that the MR11 sheets and charts use
    function lineMonths(l) {
      const out = [0, 0, 0, 0, 0, 0];
      const keys = typeof MONTH_KEYS !== 'undefined' ? MONTH_KEYS : monthChoices().slice(0, 6);
      lineForecast(l).forEach(f => { const k = keys.indexOf(f.month); if (k >= 0) out[k] += f.value; });
      return out;
    }
    window.lineMonths = lineMonths;
    // ---- Each line's own selling price and payment terms ----
    // A line's selling price takes the place of the project's selling price. The project's
    // add-ons (props and accessories, LME, aluminium, freight) still go on top, so the line's
    // final price moves with the LME like the project's does. A line with no price or no
    // terms of its own uses the project's.
    const TERM_PRESETS = ['100% Advance', '50% Advance / 50% CAD', '30% Advance / 70% CAD', '20% Advance / 80% CAD', '10% Advance / 90% CAD', '30% Advance / 70% LC', '20% Advance / 80% TT'];
    const TERM_ORDER = ['Advance', 'CAD', 'LC', 'TT'];
    const round2 = n => Math.round(n * 100) / 100;
    function termType(word) {
      const w = String(word || '').trim();
      if (/^adv/i.test(w)) return 'Advance';
      if (/^(cad|lc|tt)$/i.test(w)) return w.toUpperCase();
      return w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : '';
    }
    // Reads "20% Adv / 80% CAD", "30% Advance / 70% LC" or "Advance 20%"; the same type twice is added up
    function parseTerms(text) {
      const byType = {};
      String(text || '').split(/[\/;+]/).forEach(part => {
        let m = part.match(/(\d+(?:\.\d+)?)\s*%\s*([A-Za-z]+)/), pct, word;
        if (m) { pct = m[1]; word = m[2]; } else if ((m = part.match(/([A-Za-z]+)\s*(\d+(?:\.\d+)?)\s*%/))) { pct = m[2]; word = m[1]; } else return;
        const type = termType(word);
        if (type) byType[type] = (byType[type] || 0) + parseFloat(pct);
      });
      return Object.entries(byType).map(([type, pct]) => ({ type, pct }));
    }
    const formatTerms = terms => terms.map(t => `${fmtNum(t.pct, t.pct % 1 ? 1 : 0)}% ${t.type}`).join(' / ');
    const termsTotalOf = terms => terms.reduce((a, t) => a + t.pct, 0);
    const advanceOf = terms => terms.filter(t => t.type === 'Advance').reduce((a, t) => a + t.pct, 0);
    const ownPrice = l => !!l && l.price !== undefined && l.price !== null && l.price !== '' && Number.isFinite(Number(l.price));
    const ownTerms = l => !!l && typeof l.terms === 'string' && l.terms.trim() !== '';
    const origTermsList = window.termsList;
    function projectTermsOf(p) {
      if (p.isLive) return origTermsList().map(t => ({ type: t.type, pct: t.pct }));
      return parseTerms(p._listTerm ?? p.paymentTerm);
    }
    // ---- Pricing by product type (live project) ----
    // LME type, contract LME, freeze adjustment, aluminium and freight are set for each product
    // type the lines use, in appState.typePricing[productType] (saved with the lines). A type
    // with nothing saved uses the project's values from before this change (appState.pricingDefaults),
    // so existing projects keep their prices until BD changes them.
    const LME_MODES = ['Variable', 'Fixed', 'Freeze'];
    // LME applies to new and refurbished (used) formwork only. Direct, Modification and Re-Design
    // lines have none: their LME stays blank and adds nothing (BD, 16 Dec 2026)
    const lmeApplies = type => /^MFE (New|Used)/i.test(String(type || '').trim());
    window.lmeApplies = lmeApplies;
    // The contract LME is set for each tower: appState.towerLme[tower] (USD/MT, saved with the lines).
    // A tower with none of its own uses the rate saved for the product type before this.
    if (!appState.towerLme || typeof appState.towerLme !== 'object' || Array.isArray(appState.towerLme)) appState.towerLme = {};
    const NO_TOWER = 'No tower set';
    const towersOf = l => { const t = String((l && l.blocks) || '').split(',').map(x => x.trim()).filter(Boolean); return t.length ? t : [NO_TOWER]; };
    const towerRate = (tower, fallback) => { const v = (appState.towerLme || {})[tower]; return v === undefined ? fallback : (Number.isFinite(v) ? v : null); };
    // A line over several towers uses the average of their rates; any tower without one leaves it open
    function lineLmeBase(l, fallback) {
      const rates = towersOf(l).map(t => towerRate(t, fallback));
      return rates.some(v => v === null || v === undefined) ? null : rates.reduce((a, v) => a + v, 0) / rates.length;
    }
    if (!appState.typePricing || typeof appState.typePricing !== 'object') appState.typePricing = {};
    function pricingDefaults() {
      const d = appState.pricingDefaults || {};
      return { lmeMode: LME_MODES.includes(d.lmeMode) ? d.lmeMode : 'Variable', lmeBase: Number.isFinite(d.lmeBase) ? d.lmeBase : null, freezeAdj: Number(d.freezeAdj) || 0, aluminium: Number(d.aluminium) || 0, freight: Number(d.freight) || 0 };
    }
    function typePricingOf(type) {
      const d = pricingDefaults();
      const s = (appState.typePricing || {})[type] || {};
      return {
        lmeMode: LME_MODES.includes(s.lmeMode) ? s.lmeMode : d.lmeMode,
        lmeBase: s.lmeBase === undefined ? d.lmeBase : (Number.isFinite(s.lmeBase) ? s.lmeBase : null),
        freezeAdj: Number.isFinite(s.freezeAdj) ? s.freezeAdj : d.freezeAdj,
        aluminium: Number.isFinite(s.aluminium) ? s.aluminium : d.aluminium,
        freight: Number.isFinite(s.freight) ? s.freight : d.freight,
        // The day the LME type was set to Fixed or Freeze, logged by the system (Aiteswar, 23 Dec 2026)
        lmeDate: /^\d{4}-\d{2}-\d{2}$/.test(s.lmeDate || '') ? s.lmeDate : '',
        own: !!(appState.typePricing || {})[type]
      };
    }
    // A product type's add-ons per m²: LME adjustment (Variable: (cash - contract) / 1000 x 21.5,
    // Fixed: 0, Freeze: the frozen figure), aluminium and freight
    function typeAddOns(type, line) {
      const t = typePricingOf(type);
      if (!lmeApplies(type)) return { ...t, lmeMode: '', lmeDate: '', lmeBase: null, lmeAdj: 0, total: t.aluminium + t.freight, hasRate: true };
      if (line) t.lmeBase = lineLmeBase(line, t.lmeBase);
      const cash = Number(appState.lmeCash?.value) || 0;
      const lmeAdj = t.lmeMode === 'Variable' ? (t.lmeBase === null ? 0 : ((cash - t.lmeBase) / 1000) * 21.5) : t.lmeMode === 'Freeze' ? t.freezeAdj : 0;
      return { ...t, lmeAdj, total: lmeAdj + t.aluminium + t.freight, hasRate: t.lmeMode !== 'Variable' || t.lmeBase !== null };
    }
    // Props, WPB, waler & accessories are per line: a tick box and a rate (USD/m²) added to that
    // line's final price. A line saved before this has no tick yet: it counts as ticked at the
    // project's old rate (kept in a hidden field), so its price does not change until BD sets it.
    function lineProps(l) {
      const legacy = !l || l.props === undefined;
      const legacyRate = Number((appState.pricingDefaults || {}).props) || 0;
      const on = legacy ? legacyRate > 0 : l.props === true;
      const rate = !on ? 0 : legacy ? legacyRate : (Number(l.propsRate) || 0);
      return { on, rate, legacy };
    }
    window.lineProps = lineProps;
    // Props, WPB, waler and accessories are ticked one by one (l.supply). A line saved before the split
    // that had the single tick counts as all four ticked. The line's props rate applies while any is ticked.
    const SUPPLY_ITEMS = [['props', 'Props'], ['wpb', 'WPB'], ['waler', 'Waler'], ['acc', 'Accessories']];
    function lineSupply(l) {
      const on = lineProps(l).on;
      const s = l && l.supply && typeof l.supply === 'object' ? l.supply : null;
      return Object.fromEntries(SUPPLY_ITEMS.map(([k]) => [k, s ? s[k] === true : on]));
    }
    window.lineSupply = lineSupply;
    window.SUPPLY_ITEMS = SUPPLY_ITEMS;
    // Selling prices are per line, in USD; there is no project selling price any more. A line saved
    // before this with no price of its own keeps the project's old price (kept in a hidden field), so
    // its price does not change. A new line, or one whose price was cleared (needsPrice), must have
    // its own: until then it has none and is flagged.
    function lineSelling(l) {
      if (ownPrice(l)) return { price: Number(l.price), legacy: false, missing: false };
      const legacy = Number(appState.legacyBasePrice) || 0;
      if (l && !l.needsPrice && legacy > 0) return { price: legacy, legacy: true, missing: false };
      return { price: 0, legacy: false, missing: true };
    }
    window.lineSelling = lineSelling;
    // The live lines with no selling price, by line number
    window.linesWithoutPrice = () => appState.mr11Lines.map((l, i) => (lineSelling(l).missing ? i + 1 : 0)).filter(Boolean);
    const lineAddOns = l => typeAddOns(l.product || appState.productType, l);
    // The product types the live lines use, in the order they first appear
    function liveProductTypes() { return [...new Set(appState.mr11Lines.map(l => String(l.product || appState.productType || '').trim()).filter(Boolean))]; }
    // The project's figures: each line's product type weighted by its m² (recalculateCommercial reads this)
    window.liveTypeMix = function () {
      const lines = appState.mr11Lines;
      const m2 = lines.reduce((a, l) => a + lineActual(l), 0);
      const types = liveProductTypes();
      if (!types.length) return null;
      // A line still waiting for its selling price counts as 0 in every figure, as it does in the
      // value of its own line, so the contract value is what the priced lines add up to
      const priced = l => !lineSelling(l).missing;
      const weigh = f => (m2 > 0 ? lines.reduce((a, l) => a + (priced(l) ? lineActual(l) * f(lineAddOns(l)) : 0), 0) / m2 : f(lineAddOns(lines[0])));
      // A product type's figures: its lines weighted by m², as each tower has its own contract LME
      const each = types.map(type => {
        const own = lines.filter(l => (l.product || appState.productType) === type);
        const m = own.reduce((a, l) => a + lineActual(l), 0);
        const adds = own.map(lineAddOns);
        const lmeAdj = m > 0 ? own.reduce((a, l, i) => a + lineActual(l) * adds[i].lmeAdj, 0) / m : adds[0].lmeAdj;
        const t = typeAddOns(type);
        return { ...t, lmeAdj, total: lmeAdj + t.aluminium + t.freight, hasRate: adds.every(x => x.hasRate) };
      });
      const withLme = lines.map(lineAddOns).filter(t => t.lmeMode);
      const modes = [...new Set(withLme.map(t => t.lmeMode))], bases = [...new Set(withLme.map(t => t.lmeBase))];
      const props = m2 > 0 ? lines.reduce((a, l) => a + (priced(l) ? lineActual(l) * lineProps(l).rate : 0), 0) / m2 : lineProps(lines[0]).rate;
      const base = m2 > 0 ? lines.reduce((a, l) => a + lineActual(l) * lineSelling(l).price, 0) / m2 : lineSelling(lines[0]).price;
      return {
        base, props, lmeAdj: weigh(t => t.lmeAdj), aluminium: weigh(t => t.aluminium), freight: weigh(t => t.freight),
        lmeMode: modes.length > 1 ? 'By product type' : (modes[0] || ''), lmeBase: bases.length === 1 ? (bases[0] ?? NaN) : NaN,
        // The final price per m² is shown for new formwork only (BD, 16 Dec 2026): priced MFE New lines by m²
        finalNew: (() => {
          const own = lines.filter(l => /^MFE New$/i.test(String(l.product || appState.productType || '').trim()) && !lineSelling(l).missing);
          const m = own.reduce((a, l) => a + lineActual(l), 0);
          return m > 0 ? own.reduce((a, l) => a + lineActual(l) * (lineSelling(l).price + lineProps(l).rate + lineAddOns(l).total), 0) / m : null;
        })(),
        hasRate: each.every(t => t.hasRate), byType: types.map((type, i) => ({ type, ...each[i] }))
      };
    };
    function lineMoney(p, l) {
      const listBase = Number(p._listBase ?? p.basePrice) || 0;
      const listFinal = Number(p._listFinal ?? p.finalPrice) || 0;
      // A live line's selling price is its own (see lineSelling); other projects' lines keep their project's
      const base = p.isLive ? lineSelling(l).price : (ownPrice(l) ? Number(l.price) : listBase);
      const terms = ownTerms(l) ? parseTerms(l.terms) : projectTermsOf(p);
      // A live line's final price: its selling price, its own props rate, and its product type's
      // add-ons. Other projects' lines keep their project's add-ons.
      const type = p.isLive ? lineAddOns(l) : null;
      const props = p.isLive ? lineProps(l) : null;
      // A live line still waiting for its selling price has no final price and adds nothing to the
      // value, rather than a value made of its props and add-ons alone (they could even be negative)
      const unpriced = p.isLive && lineSelling(l).missing;
      const final = unpriced ? 0 : type ? base + props.rate + type.total : listFinal + (base - listBase);
      return {
        base, final, terms, advancePct: advanceOf(terms),
        // Always written the same way ("20% Advance / 80% CAD"), so the Payment Term filter groups them
        text: terms.length ? formatTerms(terms) : (p._listTerm ?? p.paymentTerm),
        ownPrice: ownPrice(l), ownTerms: ownTerms(l),
        pricing: type, props
      };
    }
    // A project row keeps its own price and terms as the default for its lines, and shows
    // what its lines add up to: the m²-weighted price and the value-weighted advance
    function withLineMoney(p) {
      if (!p || p._listFinal !== undefined) return p;
      const q = { ...p, _listBase: p.basePrice, _listFinal: p.finalPrice, _listTerm: p.paymentTerm };
      const lines = linesOf(p);
      const m2 = lines.reduce((a, l) => a + (Number(l.m2) || 0), 0);
      if (!(m2 > 0) || !lines.some(l => ownPrice(l) || ownTerms(l))) return q;
      let value = 0, base = 0, adv = 0;
      lines.forEach(l => {
        const money = lineMoney(q, l), a = Number(l.m2) || 0;
        value += a * money.final; base += a * money.base; adv += a * money.final * money.advancePct;
      });
      q.finalPrice = value / m2;
      q.basePrice = base / m2;
      if (value) q.advancePct = adv / value;
      if (!p.isLive && lines.some(ownTerms)) q.paymentTerm = `By line: ${[...new Set(lines.map(l => lineMoney(q, l).text))].join(' · ')}`;
      q._linesPriced = true;
      return q;
    }
    window.allMr11Rows = (orig => () => orig().map(withLineMoney))(window.allMr11Rows);

    // The live project: its contract value and payment milestones come from its lines
    function liveMoney() {
      const p = { isLive: true, _listBase: appState.basePrice, _listFinal: appState.finalUnitRate };
      const m2 = liveLinesTotal();
      const scale = m2 > 0 ? appState.ncaArea / m2 : 0;
      const rows = appState.mr11Lines.map(l => { const money = lineMoney(p, l); return { l, money, value: lineActual(l) * scale * money.final }; });
      // Every line has its own selling price, so the lines always decide the value
      const priced = m2 > 0;
      const value = priced ? rows.reduce((a, x) => a + x.value, 0) : appState.ncaArea * appState.finalUnitRate;
      return { rows, value, rate: priced && appState.ncaArea ? value / appState.ncaArea : appState.finalUnitRate, priced, termed: m2 > 0 && appState.mr11Lines.some(ownTerms) };
    }
    // Milestones by type: each line adds its value times its own percentages. Types the project's
    // milestones do not have are added after them with a fixed number, so payments stay attached.
    window.termsList = function () {
      const live = liveMoney();
      appState.totalContractValue = live.value;
      const base = origTermsList();
      if (!live.termed) return base;
      const byType = {};
      live.rows.forEach(x => x.money.terms.forEach(t => { byType[t.type] = (byType[t.type] || 0) + x.value * t.pct / 100; }));
      const pctOfType = {};
      base.forEach(t => { pctOfType[t.type] = (pctOfType[t.type] || 0) + t.pct; });
      const pctOf = amount => (live.value ? amount / live.value * 100 : 0);
      const out = base.map(t => { const amount = round2((byType[t.type] || 0) * t.pct / pctOfType[t.type]); return { idx: t.idx, type: t.type, pct: pctOf(amount), amount }; }).filter(t => t.amount > 0);
      const rank = type => (TERM_ORDER.includes(type) ? TERM_ORDER.indexOf(type) : TERM_ORDER.length);
      const extra = Object.keys(byType).filter(type => !(type in pctOfType) && byType[type] > 0).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
      // Numbered after the project's milestones; the number only depends on the project's own types
      const spare = TERM_ORDER.filter(type => !(type in pctOfType));
      extra.forEach((type, n) => { const amount = round2(byType[type]); out.push({ idx: 3 + (spare.includes(type) ? spare.indexOf(type) : spare.length + n), type, pct: pctOf(amount), amount }); });
      return out;
    };
    function syncLiveContract() {
      const live = liveMoney();
      appState.totalContractValue = live.value;
      ['summary-total-contract', 'ctx-contract', 'fin-banner-total', 'fin-table-header-total'].forEach(id => { const el = $(id); if (el) el.textContent = formatUSD(live.value); });
      const rate = $('summary-unit-rate');
      const mix = window.liveTypeMix();
      if (rate) rate.textContent = mix && mix.finalNew !== null ? `${formatUSD(mix.finalNew)} / m²` : '-';
    }
    window.recalculateCommercial = (orig => function () {
      const out = orig.apply(this, arguments);
      syncLiveContract();
      renderTypePricing();
      return out;
    })(window.recalculateCommercial);
    // A live line receives its part of each milestone that has been paid, by its own terms
    function liveLineReceived(r) {
      const byType = {};
      termsList().forEach(t => {
        const got = window.payState(t).got;
        const e = byType[t.type] || (byType[t.type] = { amount: 0, got: 0 });
        e.amount += t.amount; e.got += got;
      });
      return (r._terms || []).reduce((a, t) => { const e = byType[t.type]; return a + (e && e.amount > 0 ? e.got * (r._value * t.pct / 100) / e.amount : 0); }, 0);
    }
    window.actualReceivedOf = (orig => r => (r && r.isLive && r._line ? liveLineReceived(r) : orig(r)))(window.actualReceivedOf);

    // ---- The BD page: the live project's MR11 lines ----
    // An m² that is not there yet reads "-", not 0
    const m2Text = v => ((Number(v) || 0) > 0 ? fmtNum(v) : '-');
    window.m2Text = m2Text;
    const isNewLine = l => /^MFE New$/i.test(String(l.product || '').trim());
    function renderBdLines() {
      // The contract value shown on the BD and Finance pages always comes from the lines
      syncLiveContract();
      const box = $('bd-lines');
      // Never redraw under someone who is typing in a line. A focused button (Add a line, Remove,
      // Spread...) is not typing: skipping the redraw then hid the change it had just made.
      // A field whose change was just applied (a month, the number of months, an m² figure) is not
      // being typed in any more: redraw at once so the change shows, and put the cursor back on it.
      const focused = document.activeElement;
      const applied = lineChangeSource;
      lineChangeSource = null;
      renderBdAdd();
      if (!box || (!applied && box.contains(focused) && focused.matches('input:not([type=checkbox]), select, textarea'))) return;
      // The line field that has the cursor now (the changed one, or the next one after Tab) gets it back
      // (Whenever the list is redrawn with the cursor in it, not only after the change made there:
      // another redraw can run first, and a tick box would lose the cursor)
      const keep = box.contains(focused) && focused.dataset.field ? { line: focused.closest('[data-line]')?.dataset.line, field: focused.dataset.field, m: focused.dataset.m, item: focused.dataset.item } : null;
      // Keep keyboard focus on the same button after the redraw (Remove's line is gone, so it has none)
      const refocus = box.contains(focused) && focused.dataset.lines !== 'remove' ? focused.dataset.lines : '';
      const editable = can('BD');
      const total = liveLinesTotal();
      const estimate = liveEstimateTotal();
      const splitCount = appState.mr11Lines.filter(isSplit).length;
      const opt = (values, current) => values.map(v => `<option value="${esc(v)}" ${v === current ? 'selected' : ''}>${esc(v)}</option>`).join('');
      const dis = editable ? '' : 'disabled';
      const live = liveMoney();
      const projectTerms = formatTerms(projectTermsOf({ isLive: true }));
      const lineValue = (l, money) => lineActual(l) * money.final;
      const valueTotal = live.rows.reduce((a, x) => a + lineValue(x.l, x.money), 0);
      const termsNote = money => {
        const sum = termsTotalOf(money.terms);
        if (Math.abs(sum - 100) >= 0.01) return `<span class="sf-line-n sf-lc-bad">Adds up to ${fmtNum(sum, 0)}%, not 100%</span>`;
        return `<span class="sf-line-n">${money.ownTerms ? 'Own terms' : 'Default terms'} · advance ${fmtNum(money.advancePct, 0)}%</span>`;
      };
      // A field's note (Shell Plan's check, the terms, a missing price) sits on its label row and wraps there
      const field = (label, html, cls = '', note = '') => `<label class="sf-lc-f ${cls}"><span class="sf-lc-lab"><span class="sf-line-k">${label}</span>${note}</span>${html}</label>`;
      const inp = 'w-full px-2 py-1.5 border border-slate-300 rounded-lg';
      box.innerHTML = `
        <div class="sf-lc-list">${live.rows.map(({ l, money }, i) => {
          const fc = lineForecast(l);
          const pcts = linePcts(l);
          const lineM2 = lineActual(l);
          const pSum = pcts.reduce((a, f) => a + f.pct, 0);
          const mOk = Math.abs(pSum - 100) < 0.05;
          const used = fc.map(f => f.month);
          const dupes = used.filter((m, k) => used.indexOf(m) !== k);
          const choices = monthChoices(used);
          const pr = lineProps(l);
          const su = lineSupply(l);
          const sp = lineSelling(l);
          const key = lineKey(l, i);
          // The three pop-ups: green once anything in them is set, amber while something needs fixing
          const pops = {
            supply: { label: 'MFE supplies', set: pr.on, warn: pr.on && !pr.legacy && !(pr.rate > 0),
              note: pr.on ? `${SUPPLY_ITEMS.filter(([k]) => su[k]).map(([, n]) => n).join(', ')} · ${formatUSD(pr.rate)} / m²` : 'Nothing supplied' },
            forecast: { label: 'Monthly forecast', set: Array.isArray(l.forecast) || Array.isArray(l.months), warn: !mOk || dupes.length > 0,
              note: !mOk ? `${fmtNum(pSum)}% of 100%` : dupes.length ? 'A month is picked twice' : Array.isArray(l.forecast) || Array.isArray(l.months) ? plural(fc.length, 'month') : 'Even split over 3 months' },
            comments: { label: 'Comments', set: !!String(l.label || '').trim(), warn: false, note: String(l.label || '').trim() || 'No comments' }
          };
          const popId = k => `bd-lc-pop-${i}-${k}`;
          const isOpen = k => !!linePop && linePop.key === key && linePop.kind === k;
          const pop = (k, inner) => `<div class="sf-lc-pop" id="${popId(k)}" data-pop="${k}" role="group" aria-label="${pops[k].label}, line ${i + 1}" ${isOpen(k) ? '' : 'hidden'}>
            <div class="sf-lc-pop-h"><strong>${pops[k].label}</strong><span class="sf-line-n">Line ${i + 1}</span><button type="button" data-pop-close class="sf-lc-pop-x" aria-label="Close ${pops[k].label}">×</button></div>
            ${inner}
          </div>`;
          return `<article data-line="${i}" data-key="${esc(key)}" class="sf-lc" aria-label="MR11 line ${i + 1}">
          <header class="sf-lc-h">
            <span class="sf-lc-no"><span class="sf-fill-dot" style="background:${fillOf(l.formwork) || 'transparent'}" title="MR11 fill colour"></span>Line ${i + 1}</span>
            <span class="sf-lc-sum">${[l.blocks, l.formwork].filter(Boolean).map(esc).join(' · ')} · <span style="color:${PRODUCT_FONT[l.product] || 'inherit'}">${esc(l.product)}</span></span>
            ${(() => { const pieces = linePieces(l); return `<span class="sf-lc-streams ${isSplit(l) ? 'text-slate-700' : 'text-slate-500'}"><span class="sf-line-k">${esc(lineStream(l))} (from the tower)</span> ${isSplit(l)
              ? pieces.map(pc => `<span class="sf-lc-piece">${esc(pc.type || 'Not named')}: ${fmtNum(pc.m2)} m²</span>`).join('<span aria-hidden="true"> · </span>')
              : 'Not broken down by building type yet: counts at the estimate'}</span>`; })()}
          </header>
          <div class="sf-lc-grid sf-lc-scope">
            ${field('Building / block', `<input data-field="blocks" list="bd-lines-blocks" value="${esc(l.blocks)}" class="${inp}" ${dis}>`)}
            ${field('Formwork type', `<select data-field="formwork" title="${esc(l.formwork)}" class="${inp}" ${dis}>${opt(Object.keys(FORMWORK_FILL), l.formwork)}</select>`)}
            ${field('Product type', `<select data-field="product" title="${esc(l.product)}" class="${inp}" style="color:${PRODUCT_FONT[l.product] || '#000000'}" ${dis}>${opt(Object.keys(PRODUCT_FONT), l.product)}</select>`)}
            ${isSplit(l)
              ? field('Actual m²', `<input type="text" value="${m2Text(lineActual(l))}" readonly class="${inp} text-right font-mono bg-slate-50" title="Shell Plan's amended m². It replaces the first amount">`, '',
                `<span class="sf-line-n">${Math.abs(lineActual(l) - (Number(l.m2) || 0)) < 0.005 ? 'Confirmed by Shell Plan' : `Amended by Shell Plan · was ${m2Text(l.m2)}`}</span>`)
              : field('Estimated m²', `<input data-field="m2" type="number" min="0" step="0.01" value="${Number(l.m2) > 0 ? Number(l.m2) : ''}" placeholder="-" class="${inp} text-right font-mono" ${dis}>`)}
          </div>
          <div class="sf-lc-grid sf-lc-money">
            ${field('Selling price (USD/m²)', `<input data-field="price" type="number" min="0" step="0.01" value="${sp.missing ? '' : round2(sp.price)}" placeholder="Enter price" aria-invalid="${sp.missing}" class="${inp} text-right font-mono${sp.missing ? ' sf-lc-need' : ''}" ${dis}>`, '',
              (t => (t ? `<span class="sf-line-n${sp.missing ? ' sf-lc-bad' : ''}">${t}</span>` : ''))(sp.missing ? 'Enter the price' : [sp.legacy ? '<span title="The project price from before">earlier price</span>' : '', isNewLine(l) ? `final ${formatUSD(money.final)}` : ''].filter(Boolean).join(' · ')))}
            ${field('Payment terms', `<input data-field="terms" list="bd-lines-terms" value="${money.ownTerms ? esc(l.terms) : ''}" placeholder="${esc(projectTerms)}" class="${inp}" ${dis}>`, 'sf-lc-wide', termsNote(money))}
            <div class="sf-lc-f"><span class="sf-line-k">Line value</span><span class="sf-line-v">${formatUSD(lineValue(l, money))}</span></div>
          </div>
          <div class="sf-lc-acts">
            <div class="sf-lc-pbs">${Object.entries(pops).map(([k, p]) => `<button type="button" data-pop-open="${k}" class="sf-lc-pb${p.warn ? ' is-warn' : p.set ? ' is-set' : ''}" aria-expanded="${isOpen(k)}" aria-controls="${popId(k)}" title="${esc(p.note)}">${p.label}<span class="sr-only">${p.warn ? ': needs fixing' : p.set ? ': set' : ''}</span></button>`).join('')}</div>
            ${editable ? `<div class="sf-lc-edit"><button type="button" data-lines="copy" class="sf-btn sf-btn-sm" aria-label="Copy line ${i + 1} to another tower">Copy to tower</button>${appState.mr11Lines.length > 1 ? `<button type="button" data-lines="remove" class="sf-btn sf-btn-sm" aria-label="Remove line ${i + 1}">Remove</button>` : ''}</div>` : ''}
            ${pop('supply', `<div class="sf-lc-props">
              <div class="sf-lc-supply" role="group" aria-label="What MFE supplies on line ${i + 1}">${SUPPLY_ITEMS.map(([k, label]) => `<label class="sf-lc-tick"><input type="checkbox" data-field="supply" data-item="${k}" ${su[k] ? 'checked' : ''} ${dis}><span>${label}</span></label>`).join('')}</div>
              ${pr.on ? `<label class="sf-lc-f sf-lc-props-rate"><span class="sf-line-k">Rate (USD/m²)</span><input data-field="propsRate" type="number" min="0" step="0.01" value="${round2(pr.rate)}" aria-label="Rate in USD per m² for line ${i + 1}" class="${inp} text-right font-mono" ${dis}>${pr.legacy ? '<span class="sf-line-n">The project\'s rate from before. Untick if MFE is not supplying them.</span>' : pr.rate > 0 ? '' : '<span class="sf-line-n sf-lc-bad">Enter the rate per m².</span>'}</label>` : '<span class="sf-line-n">Not supplied: nothing added to this line\'s price.</span>'}
            </div>`)}
            ${pop('forecast', `<div class="sf-lc-fc">
              <div class="sf-lc-fc-h">
                <label class="sf-lc-count"><span>Months</span><select data-field="fcCount" aria-label="Number of forecast months for line ${i + 1}" ${dis}>${Array.from({ length: 12 }, (_, k) => `<option value="${k + 1}" ${k + 1 === fc.length ? 'selected' : ''}>${k + 1}</option>`).join('')}</select></label>
                <span class="sf-line-n ${mOk ? '' : 'sf-lc-bad'}">${mOk ? `✓ 100% of the line's ${fmtNum(lineM2)} m²` : `⚠ ${fmtNum(pSum)}% of 100%`}${Array.isArray(l.forecast) || Array.isArray(l.months) ? '' : ' · even split'}</span>
              </div>
              <div class="sf-lc-slots">${fc.map((f, k) => `<div class="sf-lc-slot ${dupes.includes(f.month) ? 'sf-lc-dupe' : ''}" data-slot="${k}">
                <select data-field="fcMonth" data-m="${k}" aria-label="Month ${k + 1} of line ${i + 1}" ${dis}>${choices.map(c => `<option value="${c}" ${c === f.month ? 'selected' : ''} ${c !== f.month && used.includes(c) ? 'disabled' : ''}>${monthLabel(c)}</option>`).join('')}</select>
                <label class="sf-lc-pctin"><input data-field="fcPct" data-m="${k}" type="number" min="0" max="100" step="0.01" value="${round2(pcts[k] ? pcts[k].pct : 0)}" aria-label="% of the line in ${monthLabel(f.month)}, line ${i + 1}" ${dis}><span>%</span></label>
                <span class="sf-lc-pct" title="m² this month: the % of the line's actual m²">${fmtNum(f.value)} m²</span>
              </div>`).join('')}</div>
              ${dupes.length ? `<p class="sf-lc-bad text-[11px]">${[...new Set(dupes)].map(monthLabel).join(', ')} is picked more than once. Pick a different month.</p>` : ''}
            </div>`)}
            ${pop('comments', `<textarea data-field="label" maxlength="500" rows="3" class="${inp}" aria-label="Comments on line ${i + 1}" ${dis}>${esc(l.label || '')}</textarea>`)}
          </div>
        </article>`; }).join('')}</div>
        <div class="sf-lc-total"><span>Total of ${plural(appState.mr11Lines.length, 'line')} · estimated ${m2Text(estimate)} m² · ${splitCount} of ${appState.mr11Lines.length} split by Shell Plan · line value ${formatUSD(valueTotal)}${(m => (m && m.finalNew !== null ? ` · final price, new only ${formatUSD(m.finalNew)} / m²` : ''))(window.liveTypeMix())}</span><strong class="font-mono">Actual ${m2Text(total)} m²</strong></div>
        <datalist id="bd-lines-blocks">${appState.blocks.map(b => `<option value="${esc(b)}"></option>`).join('')}</datalist>
        <datalist id="bd-lines-terms">${TERM_PRESETS.map(t => `<option value="${esc(t)}"></option>`).join('')}</datalist>
        <div class="flex flex-wrap items-center gap-2">${editable ? '<button type="button" data-sf-save class="sf-btn sf-btn-sm sf-primary">Save</button><button type="button" data-lines="spread" class="sf-btn sf-btn-sm">Spread every line evenly</button>' : '<span class="text-[11px] text-slate-500">BD keeps these lines; you can view them.</span>'}
          <button type="button" class="sf-btn sf-btn-sm" onclick="switchTab(9)">See the lines in MR11</button></div>`;
      if (refocus) box.querySelector(`[data-lines="${refocus}"]`)?.focus();
      if (keep) {
        const back = box.querySelector(`[data-line="${keep.line}"] [data-field="${keep.field}"]${keep.m !== undefined ? `[data-m="${keep.m}"]` : ''}${keep.item !== undefined ? `[data-item="${keep.item}"]` : ''}`);
        if (back) back.focus({ preventScroll: true });
      }
    }
    // ---- The line pop-ups (MFE supplies, Monthly forecast, Comments) ----
    // One is open at a time. It is remembered by the line's id, so it stays open through the redraw
    // that follows every change made in it, and follows its line when a line above is removed.
    const lineKey = (l, i) => String((l && l.id) || `i${i}`);
    let linePop = null; // { key, kind }
    function setLinePop(next, focusBack) {
      const box = $('bd-lines');
      if (!box) return;
      // A change typed in the pop-up being closed is applied first (a hidden field would lose it)
      const open = box.querySelector('.sf-lc-pop:not([hidden])');
      if (open && open.contains(document.activeElement)) document.activeElement.blur();
      linePop = next;
      box.querySelectorAll('.sf-lc').forEach(card => {
        card.querySelectorAll('.sf-lc-pop').forEach(p => { p.hidden = !(next && next.key === card.dataset.key && next.kind === p.dataset.pop); });
        card.querySelectorAll('[data-pop-open]').forEach(b => b.setAttribute('aria-expanded', String(!!next && next.key === card.dataset.key && next.kind === b.dataset.popOpen)));
      });
      if (next) {
        const card = [...box.querySelectorAll('.sf-lc')].find(c => c.dataset.key === next.key);
        const p = card && card.querySelector(`.sf-lc-pop[data-pop="${next.kind}"]`);
        const first = p && p.querySelector('input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
        if (first) first.focus({ preventScroll: true });
      } else if (focusBack) focusBack.focus({ preventScroll: true });
    }
    document.addEventListener('click', e => {
      const t = e.target;
      if (!t.closest) return;
      const opener = t.closest('#bd-lines [data-pop-open]');
      if (opener) {
        const key = opener.closest('.sf-lc').dataset.key, kind = opener.dataset.popOpen;
        setLinePop(linePop && linePop.key === key && linePop.kind === kind ? null : { key, kind }, opener);
        return;
      }
      const closer = t.closest('#bd-lines [data-pop-close]');
      if (closer) { const card = closer.closest('.sf-lc'); setLinePop(null, card && card.querySelector(`[data-pop-open="${linePop ? linePop.kind : ''}"]`)); return; }
    });
    // A press anywhere outside the open pop-up closes it (on press, so parts of the page that keep
    // their clicks to themselves, like the step bar, close it too)
    document.addEventListener('pointerdown', e => {
      const t = e.target;
      if (!linePop || !t.closest || t.closest('.sf-lc-pop') || t.closest('#bd-lines [data-pop-open]')) return;
      setLinePop(null);
    }, true);
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || !linePop) return;
      const box = $('bd-lines');
      const open = box && box.querySelector('.sf-lc-pop:not([hidden])');
      if (!open) return;
      const back = open.closest('.sf-lc').querySelector(`[data-pop-open="${open.dataset.pop}"]`);
      setLinePop(null, back);
    });
    window.addEventListener('mr11:project', () => { linePop = null; });

    // ---- Add lines: a card of its own, beside the lines ----
    // On wide screens it sits in the right-hand column above the contract value while "Stream and
    // commercial details" is on screen; on narrow screens, just above the lines.
    function renderBdAdd() {
      const card = $('bd-add-card');
      if (!card) return;
      const editable = can('BD');
      card.dataset.can = editable ? '1' : '';
      placeBdAdd();
      if (!editable) { card.innerHTML = ''; applyBdSide(); return; }
      // Never redraw under someone typing in it
      const focused = document.activeElement;
      if (card.contains(focused) && focused.matches('input:not([type=checkbox]), select, textarea')) { applyBdSide(); return; }
      const refocus = card.contains(focused) ? (focused.dataset.lines || focused.dataset.bdFold || '') : '';
      const opt = (values, current) => values.map(v => `<option value="${esc(v)}" ${v === current ? 'selected' : ''}>${esc(v)}</option>`).join('');
      const inp = 'w-full px-2 py-1.5 border border-slate-300 rounded-lg';
      const total = liveLinesTotal();
      const estimate = liveEstimateTotal();
      const count = appState.mr11Lines.length;
      const splitCount = appState.mr11Lines.filter(isSplit).length;
      const known = knownTowers();
      const n = Math.max(1, addTowers().length) * addDraft.products.length;
      card.innerHTML = `<div class="sf-add-h">
          <button type="button" data-bd-fold="add" class="sf-collapse-btn" aria-expanded="true" aria-controls="bd-add-body" aria-label="Fold Add lines"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg></button>
          <h3 class="sf-bd-subtitle">Add lines</h3>${window.tip ? window.tip('Tick the towers and the product types. Each tower gets one line for each product type.') : ''}
        </div>
        <div id="bd-add-body" class="sf-fold"><div class="sf-fold-in sf-add-body">
          <dl class="sf-add-sum ${count && splitCount === count ? 'is-done' : ''}">
            <div><dt>Actual</dt><dd>${m2Text(total)} m²</dd></div>
            <div><dt>Estimated</dt><dd>${m2Text(estimate)} m²</dd></div>
            <div><dt>Split by Shell Plan</dt><dd>${splitCount} of ${plural(count, 'line')}</dd></div>
          </dl>
          ${known.length ? `<div class="sf-lc-add-types" role="group" aria-label="Towers / blocks">${known.map(t => `<label class="sf-lc-tick"><input type="checkbox" data-add="tower" value="${esc(t)}" ${addDraft.towers.includes(t) ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div>` : ''}
          <label class="sf-lc-f"><span class="sf-line-k">New towers / blocks (comma separated)</span><input data-add="blocks" maxlength="300" value="${esc(addDraft.blocks)}" placeholder="Tower A, Tower B" class="${inp}"></label>
          <label class="sf-lc-f"><span class="sf-line-k">Estimated m² for each line</span><input data-add="m2" type="number" min="0" step="0.01" value="${esc(addDraft.m2)}" placeholder="-" class="${inp} text-right font-mono"></label>
          <label class="sf-lc-f"><span class="sf-line-k">Formwork type</span><select data-add="formwork" class="${inp}">${opt(Object.keys(FORMWORK_FILL), addDraft.formwork || appState.formworkType)}</select></label>
          <label class="sf-lc-f"><span class="sf-line-k">Selling price (USD/m²)</span><input data-add="price" type="number" min="0" step="0.01" value="${esc(addDraft.price)}" placeholder="Later" class="${inp} text-right font-mono"></label>
          <div class="sf-lc-add-types" role="group" aria-label="Product types">${Object.keys(PRODUCT_FONT).map(p => `<label class="sf-lc-tick"><input type="checkbox" data-add="product" value="${esc(p)}" ${addDraft.products.includes(p) ? 'checked' : ''}><span style="color:${PRODUCT_FONT[p] || 'inherit'}">${esc(p)}</span></label>`).join('')}</div>
          <div><button type="button" data-lines="add" class="sf-btn sf-btn-sm sf-primary">${n ? `Add ${plural(n, 'line')}` : 'Add lines'}</button></div>
        </div></div>`;
      applyBdSide();
      if (refocus) card.querySelector(`[data-lines="${refocus}"], [data-bd-fold="${refocus}"]`)?.focus({ preventScroll: true });
    }
    // Wide screens: in the right-hand column. Narrow: just above the lines.
    const wideBd = window.matchMedia('(min-width: 1024px)');
    function placeBdAdd() {
      const card = $('bd-add-card'), stack = document.querySelector('.sf-bd-stack'), lines = $('bd-lines');
      if (!card || !stack || !lines) return;
      if (wideBd.matches) { if (card.parentElement !== stack) stack.prepend(card); }
      else if (card.nextElementSibling !== lines) lines.before(card);
    }
    // Which of the two is open: 'add' (contract value short) or 'contract' (Add lines folded)
    let bdSideOpen = 'add';
    let streamInView = false;
    function applyBdSide() {
      const card = $('bd-add-card'), stack = document.querySelector('.sf-bd-stack');
      if (!card || !stack) return;
      const stream = document.querySelector('#step-panel-1 .sf-bd-stream');
      const editable = !!card.dataset.can;
      const wide = wideBd.matches;
      // Beside the lines only while they are on screen; above them on narrow screens. It fades in.
      const shown = editable && (!wide || (streamInView && !(stream && stream.classList.contains('sf-collapsed'))));
      if (card.hidden && shown) { card.classList.remove('sf-appear'); void card.offsetWidth; card.classList.add('sf-appear'); }
      card.hidden = !shown;
      const both = shown && wide;
      const addOpen = !both || bdSideOpen === 'add';
      stack.classList.toggle('has-add', both);
      stack.classList.toggle('is-add-open', both && addOpen);
      card.classList.toggle('is-folded', both && !addOpen);
      // Folded parts slide shut (CSS) and leave the keyboard order
      const body = $('bd-add-body');
      if (body) { body.classList.toggle('is-shut', both && !addOpen); body.inert = both && !addOpen; }
      const addBtn = card.querySelector('[data-bd-fold="add"]');
      if (addBtn) { addBtn.hidden = !both; addBtn.setAttribute('aria-expanded', String(addOpen)); addBtn.setAttribute('aria-label', addOpen ? 'Fold Add lines (shows the full contract value)' : 'Open Add lines'); }
      const cvBtn = document.querySelector('[data-bd-fold="contract"]');
      if (cvBtn) { cvBtn.hidden = !both; cvBtn.setAttribute('aria-expanded', String(!(both && addOpen))); cvBtn.setAttribute('aria-label', both && addOpen ? 'Show the full contract value (folds Add lines)' : 'Show less of the contract value (opens Add lines)'); }
    }
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('[data-bd-fold]');
      if (!b) return;
      // Opening one folds the other
      if (b.dataset.bdFold === 'add') bdSideOpen = bdSideOpen === 'add' ? 'contract' : 'add';
      else bdSideOpen = bdSideOpen === 'contract' ? 'add' : 'contract';
      applyBdSide();
    });
    // The add card's header folds and opens it too
    document.addEventListener('click', e => {
      const h = e.target.closest && e.target.closest('#bd-add-card.is-folded .sf-add-h');
      if (h && !e.target.closest('button')) { bdSideOpen = 'add'; applyBdSide(); }
    });
    wideBd.addEventListener('change', () => { placeBdAdd(); applyBdSide(); });
    (function watchStream() {
      const stream = document.querySelector('#step-panel-1 .sf-bd-stream');
      if (!stream) return;
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(entries => { streamInView = entries.some(en => en.isIntersecting); applyBdSide(); }, { rootMargin: '-96px 0px 0px 0px' }).observe(stream);
      } else streamInView = true;
      // Folding the card hides Add lines with it
      new MutationObserver(applyBdSide).observe(stream, { attributes: true, attributeFilter: ['class'] });
    })();

    // The project's stream list, block list, formwork type and product type come from its lines.
    // The hidden fields in section 1 carry them on to Steps 2-7; the main formwork and product
    // type are those of the line with the most m².
    function syncProjectFromLines() {
      const lines = appState.mr11Lines;
      const uniq = list => [...new Set(list.map(v => String(v || '').trim()).filter(Boolean))];
      // Streams come from Shell Plan's split (and the streams older lines were saved with)
      const streams = uniq([...livePieceLines()].sort((a, b) => (parseFloat(streamNumber(a.stream)) || 0) - (parseFloat(streamNumber(b.stream)) || 0)).map(l => l.stream));
      const blocks = uniq(lines.flatMap(l => String(l.blocks || '').split(',')));
      const main = lines.reduce((m, l) => (!m || lineActual(l) > lineActual(m) ? l : m), null);
      let changed = false;
      const set = (id, value) => { const el = $(id); if (el && value && el.value !== value) { el.value = value; changed = true; } };
      set('bd-streams-input', streams.join(', '));
      set('bd-blocks-input', blocks.join(', '));
      if (main) { set('bd-formwork-type', main.formwork); set('bd-product-type', main.product); }
      if (changed) propagateBDData();
    }
    // What BD has picked in "Add lines" so far, kept across redraws
    const addDraft = { blocks: '', formwork: '', products: [], towers: [], m2: '', price: '' };
    // The towers the project already has, and the ones picked or typed for the new lines
    const knownTowers = () => [...new Set([...appState.mr11Lines.flatMap(l => String(l.blocks || '').split(',')), ...(appState.blockNca || []).map(b => b.block)].map(t => String(t || '').trim()).filter(Boolean))];
    const addTowers = () => [...new Set([...addDraft.towers.filter(t => knownTowers().includes(t)), ...addDraft.blocks.split(',').map(t => t.trim()).filter(Boolean)])];
    // The button says how many lines it will add
    function showAddCount() {
      const b = document.querySelector('#bd-add-card [data-lines="add"]');
      const n = Math.max(1, addTowers().length) * addDraft.products.length;
      if (b) b.textContent = n ? `Add ${plural(n, 'line')}` : 'Add lines';
    }
    document.addEventListener('change', e => {
      const el = e.target;
      if (!el.closest || !el.closest('#bd-add-card') || !el.dataset.add) return;
      if (el.dataset.add === 'product') addDraft.products = el.checked ? [...new Set([...addDraft.products, el.value])] : addDraft.products.filter(p => p !== el.value);
      else if (el.dataset.add === 'tower') addDraft.towers = el.checked ? [...new Set([...addDraft.towers, el.value])] : addDraft.towers.filter(t => t !== el.value);
      else addDraft[el.dataset.add] = el.value.trim();
      showAddCount();
    });
    // The line field whose change is being applied, so the redraw after it is not held back
    let lineChangeSource = null;
    let pendingLineField = null;
    window.addEventListener('mr11:project', () => { Object.assign(addDraft, { blocks: '', formwork: '', products: [], towers: [], m2: '', price: '' }); lineChangeSource = null; pendingLineField = null; });
    function changeBdLines(mutate, what) {
      lineChangeSource = pendingLineField;
      pendingLineField = null;
      if (!guard(['BD'], 'change MR11 lines')) { renderBdLines(); return; }
      mutate(appState.mr11Lines);
      logActivity(what);
      // A line not broken down yet counts at BD's estimate, so this can move the NCA
      if (typeof logNcaFromLines === 'function') logNcaFromLines(`BD: ${what}`);
      syncProjectFromLines();
      recalculateCommercial();
      refreshAll();
    }
    document.addEventListener('change', e => {
      const el = e.target;
      if (!el.closest || !el.closest('#bd-lines') || !el.dataset.field) return;
      // Remembered so the redraw after this change happens at once (see renderBdLines)
      pendingLineField = { line: el.closest('[data-line]')?.dataset.line, field: el.dataset.field, m: el.dataset.m };
      const i = Number(el.closest('[data-line]').dataset.line);
      const field = el.dataset.field;
      const before = appState.mr11Lines[i]?.[field];
      let value;
      if (field === 'fcCount' || field === 'fcMonth' || field === 'fcPct') {
        const line = appState.mr11Lines[i];
        // Kept as % of the line (see linePcts)
        const fc = linePcts(line).map(f => ({ month: f.month, pct: Math.round(f.pct * 10000) / 10000 }));
        const k = Number(el.dataset.m);
        let what;
        if (field === 'fcCount') {
          const n = Math.min(12, Math.max(1, parseInt(el.value, 10) || 1));
          if (n === fc.length) return;
          // Fewer months keeps the first ones; more months adds empty ones on the next free months
          if (n < fc.length) fc.length = n;
          else {
            const free = monthChoices(fc.map(f => f.month)).filter(m => !fc.some(f => f.month === m));
            const last = fc.length ? fc[fc.length - 1].month : '';
            const after = free.filter(m => m > last);
            const pick = [...after, ...free.filter(m => m <= last)];
            while (fc.length < n && pick.length) fc.push({ month: pick.shift(), pct: 0 });
          }
          what = `forecast set to ${plural(fc.length, 'month')}`;
        } else if (field === 'fcMonth') {
          const month = el.value;
          if (fc.some((f, j) => j !== k && f.month === month)) { notify(`${monthLabel(month)} is already in this line's forecast. Pick a different month.`, 'error'); el.value = fc[k].month; return; }
          if (fc[k].month === month) return;
          what = `forecast month ${k + 1} changed from ${monthLabel(fc[k].month)} to ${monthLabel(month)}`;
          fc[k].month = month;
        } else {
          const v = Math.min(100, Math.max(0, Math.round((parseFloat(el.value) || 0) * 100) / 100));
          if (round2(fc[k].pct) === v) return;
          what = `${monthLabel(fc[k].month)} forecast changed from ${fmtNum(fc[k].pct)}% to ${fmtNum(v)}%`;
          fc[k].pct = v;
        }
        changeBdLines(lines => { lines[i].forecast = fc; delete lines[i].months; }, `MR11 line ${i + 1}: ${what}`);
        return;
      }
      // Selling price: the line's own. Cleared, the line has no price (it does not fall back to a project price)
      if (field === 'price') {
        const sp = lineSelling(appState.mr11Lines[i]);
        const n = parseFloat(el.value);
        const price = Number.isFinite(n) ? Math.max(0, round2(n)) : null;
        if (price === null ? sp.missing : (!sp.legacy && !sp.missing && price === sp.price)) return;
        changeBdLines(lines => { if (price === null) { lines[i].price = null; lines[i].needsPrice = true; } else { lines[i].price = price; delete lines[i].needsPrice; } },
          `MR11 line ${i + 1}: selling price ${price === null ? 'cleared' : `set to ${fmtNum(price)} USD/m²`}${sp.missing ? '' : ` (was ${fmtNum(sp.price)})`}`);
        return;
      }
      // Props: the tick box asks for the rate (the cursor goes to it); the rate is the line's own
      // One of props, WPB, waler or accessories ticked or unticked: the line counts as supplied while any is
      if (field === 'supply') {
        const item = el.dataset.item;
        if (!SUPPLY_ITEMS.some(([k]) => k === item)) return;
        const cur = lineProps(appState.mr11Lines[i]);
        const next = { ...lineSupply(appState.mr11Lines[i]), [item]: el.checked };
        const any = Object.values(next).some(Boolean);
        const label = SUPPLY_ITEMS.find(([k]) => k === item)[1];
        changeBdLines(lines => { lines[i].supply = next; lines[i].props = any; lines[i].propsRate = any ? (cur.on ? cur.rate : 0) : 0; },
          `MR11 line ${i + 1}: ${label} ${el.checked ? 'supplied by MFE' : 'not supplied'}`);
        if (any && !cur.on) setTimeout(() => { const r = document.querySelector(`#bd-lines [data-line="${i}"] [data-field="propsRate"]`); if (r) { r.focus(); r.select(); } }, 0);
        return;
      }
      if (field === 'props' || field === 'propsRate') {
        const cur = lineProps(appState.mr11Lines[i]);
        if (field === 'props') {
          const on = el.checked;
          if (on === cur.on) return;
          changeBdLines(lines => { lines[i].props = on; lines[i].propsRate = on ? (cur.legacy ? cur.rate : 0) : 0; },
            `MR11 line ${i + 1}: props, WPB, waler & accessories ${on ? 'supplied by MFE' : 'not supplied'}`);
          if (on) setTimeout(() => { const r = document.querySelector(`#bd-lines [data-line="${i}"] [data-field="propsRate"]`); if (r) { r.focus(); r.select(); } }, 0);
          return;
        }
        const rate = Math.max(0, Math.round((parseFloat(el.value) || 0) * 100) / 100);
        if (!cur.legacy && rate === cur.rate) return;
        changeBdLines(lines => { lines[i].props = true; lines[i].propsRate = rate; }, `MR11 line ${i + 1}: props rate changed from ${fmtNum(cur.rate)} to ${fmtNum(rate)} USD/m²`);
        return;
      }
      if (field === 'm2') value = Math.max(0, parseFloat(el.value) || 0);
      else if (field === 'price') { const n = parseFloat(el.value); value = Number.isFinite(n) ? Math.max(0, Math.round(n * 100) / 100) : null; }
      else if (field === 'terms') {
        const text = el.value.trim();
        const parsed = parseTerms(text);
        if (text && !parsed.length) { notify('Write payment terms like "20% Advance / 80% CAD".', 'error'); el.value = ownTerms(appState.mr11Lines[i]) ? before : ''; return; }
        value = text ? formatTerms(parsed) : '';
        el.value = value;
        // Line 1's terms go to every other line too, except those BD has given different terms
        if (i === 0 && String(before ?? '') !== value) {
          const was = String(before ?? '').trim();
          const follows = l => !ownTerms(l) || (was && String(l.terms).trim() === was);
          const n = appState.mr11Lines.slice(1).filter(follows).length;
          changeBdLines(lines => lines.forEach((l, k) => { if (k === 0 || follows(l)) l.terms = value; }),
            `Payment terms set to ${value ? `"${value}"` : 'the default'} on line 1${n ? ` and ${plural(n, 'other line')}` : ''}`);
          if (n) notify(`Line 1's payment terms now apply to ${plural(n, 'other line')} too. You can still change any line.`, 'success');
          return;
        }
      } else value = el.value.trim();
      // The same building, formwork and product type can have more than one line (for example at a
      // different selling price): give them a label to tell them apart
      if (String(before ?? '') === String(value ?? '')) return;
      const name = { m2: 'estimated m²', price: 'selling price', terms: 'payment terms', label: 'comments' }[field] || field;
      const shown = v => (v === null || v === undefined || v === '' ? (field === 'terms' ? 'the default' : "the project's") : `"${v}"`);
      changeBdLines(lines => { if (field === 'm2' && !hasPct(lines[i]) && (Array.isArray(lines[i].forecast) || Array.isArray(lines[i].months))) { lines[i].forecast = linePcts(lines[i]).map(f => ({ month: f.month, pct: Math.round(f.pct * 10000) / 10000 })); delete lines[i].months; } lines[i][field] = value; }, `MR11 line ${i + 1}: ${name} changed from ${shown(before)} to ${shown(value)}`);
    });
    // Ids no line and no stream piece has used (removed lines' ids are not reused)
    function newLineIds(count) {
      const taken = new Set([...appState.mr11Lines.map(l => l.id), ...Object.values(splitOf()).flat().map(pc => pc && pc.id)]);
      let n = Math.max(0, ...appState.mr11Lines.map(l => Number(String(l.id).replace(/\D/g, '')) || 0));
      return Array.from({ length: count }, () => { do n++; while (taken.has(`L${n}`)); taken.add(`L${n}`); return `L${n}`; });
    }
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('#bd-lines [data-lines], #bd-add-card [data-lines]');
      if (b) pendingLineField = null;
      if (!b) return;
      const act = b.dataset.lines;
      if (act === 'add') {
        // One line for each ticked product type, on the chosen building and formwork type. Every
        // product type is offered under every formwork type. A new line needs its own selling price.
        const products = Object.keys(PRODUCT_FONT).filter(p => addDraft.products.includes(p));
        if (!products.length) { notify('Tick at least one product type to add lines for.', 'error'); return; }
        const formwork = addDraft.formwork || appState.formworkType;
        const towers = addTowers();
        const combos = (towers.length ? towers : ['']).flatMap(blocks => products.map(product => ({ blocks, product })));
        if (appState.mr11Lines.length + combos.length > 120) { notify('A project can have up to 120 lines.', 'error'); return; }
        const m2 = Math.max(0, round2(parseFloat(addDraft.m2) || 0));
        const price = parseFloat(addDraft.price);
        const priced = Number.isFinite(price) && price >= 0;
        const ids = newLineIds(combos.length);
        const first = appState.mr11Lines.length + 1;
        // New lines start with line 1's payment terms
        const terms = ownTerms(appState.mr11Lines[0]) ? appState.mr11Lines[0].terms : '';
        changeBdLines(lines => combos.forEach((c, k) => lines.push({ id: ids[k], blocks: c.blocks, formwork, product: c.product, m2, price: priced ? round2(price) : null, ...(priced ? {} : { needsPrice: true }), terms, props: false })),
          `Added MR11 line${combos.length === 1 ? ` ${first}` : `s ${first}–${first + combos.length - 1}`} (${[towers.join(', '), formwork].filter(Boolean).join(', ')}: ${products.join(', ')})`);
        Object.assign(addDraft, { products: [], towers: [], blocks: '', m2: '', price: '' });
        refreshAll();
      } else if (act === 'copy') {
        const i = Number(b.closest('[data-line]').dataset.line);
        const from = appState.mr11Lines[i];
        askModal({
          title: `Copy line ${i + 1} to another tower`, desc: 'The formwork, product, price, payment terms and forecast are copied. Type one or more towers, comma separated; each gets its own line.',
          label: 'Towers / blocks', confirm: 'Copy line', min: 1,
          onOk: text => {
            const towers = [...new Set(String(text).split(',').map(t => t.trim()).filter(Boolean))];
            if (!towers.length) return;
            if (appState.mr11Lines.length + towers.length > 120) { notify('A project can have up to 120 lines.', 'error'); return; }
            const ids = newLineIds(towers.length);
            changeBdLines(lines => towers.forEach((t, k) => { const { stream, ...rest } = JSON.parse(JSON.stringify(from)); lines.push({ ...rest, id: ids[k], blocks: t.slice(0, 300), m2: 0 }); }),
              `Copied MR11 line ${i + 1} to ${towers.join(', ')}`);
            notify(`${plural(towers.length, 'line')} added. Enter the m² for each.`, 'success');
          }
        });
      } else if (act === 'remove') {
        const i = Number(b.closest('[data-line]').dataset.line);
        changeBdLines(lines => lines.splice(i, 1), `Removed MR11 line ${i + 1}`);
      } else if (act === 'spread') {
        changeBdLines(lines => lines.forEach(l => { delete l.months; delete l.forecast; }), 'Spread every MR11 line evenly over the default months');

      }
    });

    // The towers whose lines need a contract LME: new or refurbished lines with Variable LME
    function lmeTowers() {
      const out = new Map();
      appState.mr11Lines.forEach(l => {
        const type = l.product || appState.productType;
        const t = typePricingOf(type);
        if (lmeApplies(type) && t.lmeMode === 'Variable') towersOf(l).forEach(tower => { if (!out.has(tower)) out.set(tower, { tower, fallback: t.lmeBase }); });
      });
      return [...out.values()];
    }
    document.addEventListener('change', e => {
      const el = e.target;
      if (!el.dataset || el.dataset.towerLme === undefined) return;
      if (!guard(['BD'], 'change the contract LME')) { el.blur(); renderTypePricing(); return; }
      const tower = el.dataset.towerLme, n = parseFloat(el.value);
      const before = (appState.towerLme || {})[tower];
      const value = Number.isFinite(n) && n >= 0 ? round2(n) : null;
      if (before === value) return;
      // A cleared rate is open again (null), not the old product type's rate
      appState.towerLme = { ...(appState.towerLme || {}), [tower]: value };
      logActivity(`Contract LME of ${tower} changed from ${before ?? 'none'} to ${value ?? 'none'} $/MT`);
      const next = document.activeElement && document.activeElement !== el && document.activeElement.dataset ? document.activeElement.dataset.towerLme : undefined;
      if (document.activeElement && document.activeElement.dataset && document.activeElement.dataset.towerLme !== undefined) document.activeElement.blur();
      recalculateCommercial();
      refreshAll();
      if (next !== undefined) document.querySelector(`#bd-type-pricing [data-tower-lme="${CSS.escape(next)}"]`)?.focus();
    });

    // ---- The BD price card: one block per product type the lines use ----
    function renderTypePricing() {
      const box = $('bd-type-pricing');
      // Never redraw under someone who is typing in a block
      if (!box || (box.contains(document.activeElement) && document.activeElement.matches('input, select, textarea'))) return;
      const mix = window.liveTypeMix();
      const editable = can('BD');
      const dis = editable ? '' : 'disabled';
      const ofType = type => appState.mr11Lines.filter(l => (l.product || appState.productType) === type);
      const m2Of = type => ofType(type).reduce((a, l) => a + lineActual(l), 0);
      const money = v => `${v >= 0 ? '+' : '-'}$${Math.abs(v).toFixed(3)}`;
      const num = (field, type, value, label, step) => `<label class="sf-tp-field"><span>${label}</span><input type="number" step="${step}" value="${value === null || value === undefined ? '' : esc(value)}" data-tp="${field}" data-type="${esc(type)}" ${dis} class="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-slate-800"></label>`;
      box.innerHTML = !mix ? '<p class="text-xs text-slate-500">Add an MR11 line to set its product type\'s LME, aluminium and freight.</p>' : `
        <div class="sf-tp-head"><span class="sf-bd-label">Contract LME by tower ($/MT)</span><span class="text-[11px] text-slate-500">New and refurbished formwork only.</span></div>
        ${lmeTowers().length ? `<div class="sf-tp-block"><div class="sf-tp-grid">${lmeTowers().map(t => { const set = (appState.towerLme || {})[t.tower]; return `<label class="sf-tp-field"><span>${esc(t.tower)}</span><input type="number" min="0" step="1" value="${Number.isFinite(set) ? set : ''}" placeholder="${set === undefined && t.fallback !== null ? esc(fmtNum(t.fallback, 0)) : 'Enter rate'}" data-tower-lme="${esc(t.tower)}" ${dis} class="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-slate-800"></label>`; }).join('')}</div><p class="sf-tp-sum">Grey = the rate saved before towers had their own. Each tower's lines use its own rate.</p></div>` : '<p class="text-xs text-slate-500">No new or refurbished line with Variable LME.</p>'}
        <div class="sf-tp-head"><span class="sf-bd-label">LME type, aluminium and freight by product type</span><span class="text-[11px] text-slate-500">Each line uses its product type's figures.</span></div>
        ${mix.byType.map(t => { const n = ofType(t.type).length; return `<div class="sf-tp-block" data-type-block="${esc(t.type)}">
          <div class="sf-tp-title"><strong>${esc(t.type)}</strong><span>${n} line${n === 1 ? '' : 's'} · ${fmtNum(m2Of(t.type))} m²${t.own ? '' : ' · project values until changed'}</span></div>
          <div class="sf-tp-grid">
            ${!lmeApplies(t.type) ? '<div class="sf-tp-field"><span>LME type</span><span class="text-xs text-slate-500 py-2">- (not for this product type)</span></div>' : `<label class="sf-tp-field"><span>LME type</span><select data-tp="lmeMode" data-type="${esc(t.type)}" ${dis} class="w-full px-2 py-2 bg-white border border-slate-300 rounded-lg font-semibold text-slate-800">${LME_MODES.map(m => `<option value="${m}" ${m === t.lmeMode ? 'selected' : ''}>${m === 'Fixed' ? 'Fixed ($0)' : m}</option>`).join('')}</select>${t.lmeMode !== 'Variable' && t.lmeDate ? `<span class="text-xs text-slate-500" data-keep-text>${t.lmeMode === 'Fixed' ? 'Fixed' : 'Frozen'} on ${esc(t.lmeDate)}</span>` : ''}</label>`}
            ${t.lmeMode === 'Freeze' ? num('freezeAdj', t.type, t.freezeAdj, 'Freeze adjustment ($/m²)', '0.01') : ''}
            ${num('aluminium', t.type, t.aluminium, 'Aluminium weight ($/m²)', '0.5')}
            ${num('freight', t.type, t.freight, 'Freight ($/m²)', '0.005')}
          </div>
          <p class="sf-tp-sum">${lmeApplies(t.type) ? `LME ${money(t.lmeAdj)} · ` : ''}aluminium ${money(t.aluminium)} · freight ${money(t.freight)} = <strong>${money(t.total)} / m²</strong> on top of each line's selling price${t.hasRate ? '' : ' · <span class="text-rose-700 font-semibold">fill in the contract LME of each tower</span>'}</p>
        </div>`; }).join('')}`;
    }
    window.renderTypePricing = renderTypePricing;
    // BD changes a product type's figure: from then on the type keeps its own full set
    document.addEventListener('change', e => {
      const el = e.target;
      if (!el.closest || !el.closest('#bd-type-pricing') || !el.dataset.tp) return;
      const type = el.dataset.type, field = el.dataset.tp;
      if (!guard(['BD'], 'change LME, aluminium or freight')) { el.blur(); renderTypePricing(); return; }
      const cur = typePricingOf(type);
      const set = { lmeMode: cur.lmeMode, lmeBase: cur.lmeBase, freezeAdj: cur.freezeAdj, aluminium: cur.aluminium, freight: cur.freight, lmeDate: cur.lmeDate };
      const before = set[field];
      const n = parseFloat(el.value);
      if (field === 'lmeMode') set.lmeMode = LME_MODES.includes(el.value) ? el.value : cur.lmeMode;
      else if (field === 'lmeBase') set.lmeBase = Number.isFinite(n) && n >= 0 ? round2(n) : null;
      else set[field] = Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
      el.blur();
      if (String(before ?? '') === String(set[field] ?? '')) { renderTypePricing(); return; }
      // Setting the LME to Fixed or Freeze logs today's date with it; back to Variable clears it
      if (field === 'lmeMode') set.lmeDate = set.lmeMode === 'Variable' ? '' : DEMO_TODAY;
      appState.typePricing = { ...appState.typePricing, [type]: set };
      const name = { lmeMode: 'LME type', lmeBase: 'contract LME', freezeAdj: 'freeze adjustment', aluminium: 'aluminium weight', freight: 'freight' }[field];
      logActivity(`${type}: ${name} changed from "${before ?? 'none'}" to "${set[field] ?? 'none'}"`);
      recalculateCommercial();
      refreshAll();
    });
