    // =========================================================================
    // FINANCE: payments keyed in by hand, the invoice's FX rate, and the project's currency
    // (Saif, 16 Dec 2026)
    //   - Finance keys in each payment as it comes, also part of one. A payment line is cleared once
    //     what came in covers it (within the payment tolerance in Rules); until then it reads PARTIAL
    //   - Each project is invoiced in its country's currency: Malaysia MYR, India USD, Europe EUR and
    //     every other country USD. The contract itself stays in USD
    //   - Until a line is invoiced its amount in that currency follows the day's rate. Issuing the
    //     invoice fixes the rate and the amounts; only undoing the invoice opens them again
    // appState.payReceipts: [{ id, idx, amount (USD), local, currency, rate, date, note, by }]
    // appState.payInvoices: { idx: { currency, rate, usd, date, by } }
    // =========================================================================
    (function () {
      const EUROPE = /europe|\b(austria|belgium|bulgaria|croatia|cyprus|czech|denmark|estonia|finland|france|germany|greece|hungary|ireland|italy|latvia|lithuania|luxembourg|malta|netherlands|norway|poland|portugal|romania|slovakia|slovenia|spain|sweden|switzerland|united kingdom|england|scotland|wales|iceland|serbia|albania|ukraine|bosnia|montenegro|macedonia|moldova)\b|\((at|be|bg|hr|cy|cz|dk|ee|fi|fr|de|gr|hu|ie|it|lv|lt|lu|mt|nl|no|pl|pt|ro|sk|si|es|se|ch|uk|gb)\)/i;
      const currencyOf = country => (/malaysia|\(my\)/i.test(String(country || '')) ? 'MYR' : EUROPE.test(String(country || '')) ? 'EUR' : 'USD');
      window.projectCurrency = () => currencyOf(appState.countryName);
      const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
      const money = (v, cur) => (cur === 'USD' ? formatUSD(v) : `${cur} ${fmtNum(v)}`);
      const uid = () => `rc-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const me = () => ((appState.me && appState.me.name) || ROLES[appState.role] || '').slice(0, 120);
      const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
      const receipts = () => (Array.isArray(appState.payReceipts) ? appState.payReceipts : (appState.payReceipts = []));
      const invoices = () => (appState.payInvoices && typeof appState.payInvoices === 'object' && !Array.isArray(appState.payInvoices) ? appState.payInvoices : (appState.payInvoices = {}));

      // ---- The day's rate: how much of each currency 1 USD buys ----
      const FX = { rates: {}, date: '', asked: 0 };
      async function loadRates() {
        if (!window.SHELLFLOW_HOSTED || Date.now() - FX.asked < 30 * 60000) return;
        FX.asked = Date.now();
        try {
          const res = await fetch('/api/fx', { credentials: 'same-origin' });
          const data = res.ok ? await res.json() : {};
          if (data.rates && data.date) { FX.rates = data.rates; FX.date = data.date; if (appState.activeTab === 2) window.renderFinanceLines(); if (appState.activeTab === 9) { renderMarket(); renderMR11PipelineTab(); } }
        } catch { /* the page says there is no rate; Finance can type one */ }
      }
      const dayRate = cur => (cur === 'USD' ? 1 : Number(FX.rates[cur]) || null);
      // MR11's RM and other-currency prices use the same rates (price-currency.js)
      window.sfFxRate = dayRate;
      window.sfFxDate = () => FX.date;
      window.sfLoadFx = loadRates;
      // A line's currency and rate: the invoice's once issued, else the day's
      function fxOf(idx) {
        const inv = invoices()[idx];
        if (inv) return { cur: inv.currency, rate: inv.rate, fixed: true };
        const cur = window.projectCurrency();
        return { cur, rate: dayRate(cur), fixed: false };
      }

      const covers = (got, due) => got > 0 && got >= due * (1 - (Number(appState.rules.paymentMatchTolerancePct) || 0) / 100) - 0.01;
      // ---- What a payment line is worth and what has come in ----
      // Payments saved before 16 Dec 2026 have no receipts: the line is paid in full or not at all
      function payState(t) {
        const isAdvance = t.idx === advanceTerm().idx;
        const inv = invoices()[t.idx];
        const due = inv ? inv.usd : t.amount;
        const list = receipts().filter(r => r.idx === t.idx);
        const oldPaid = isAdvance ? appState.advanceCleared : !!appState.otherPaid[t.idx];
        const old = !list.length && oldPaid ? (isAdvance ? { amount: appState.advanceReceived ?? t.amount, date: appState.advanceDate } : { amount: appState.otherPaid[t.idx].amount, date: appState.otherPaid[t.idx].date }) : null;
        const got = r2(old ? old.amount : list.reduce((a, r) => a + r.amount, 0));
        const date = old ? old.date : list.map(r => r.date).sort().pop() || '';
        // A later line goes back to PARTIAL when BD raises the contract above what came in. A cleared advance
        // stays cleared, so work already released is not stopped; the page shows what is still to come
        const paid = oldPaid && (isAdvance || covers(got, due));
        return { isAdvance, inv, due, list, old, got, date, paid, left: covers(got, due) ? 0 : Math.max(0, r2(due - got)) };
      }
      window.payState = payState;
      // Design's warning and MR11 read the paid flags: keep them on what the receipts add up to
      function sync(idx) {
        const t = termsList().find(x => x.idx === idx);
        if (!t) return;
        const s = payState(t);
        const got = r2(s.list.reduce((a, r) => a + r.amount, 0));
        const date = s.list.map(r => r.date).sort().pop() || '';
        const ok = covers(got, s.due);
        if (s.isAdvance) Object.assign(appState, { advanceCleared: ok, advanceReceived: ok ? got : null, advanceDate: ok ? date : '' });
        else { const next = { ...appState.otherPaid }; if (ok) next[idx] = { amount: got, date }; else delete next[idx]; appState.otherPaid = next; }
        applyDesignWarning();
      }
      // Adds one payment in USD (the form here)
      window.addPayReceipt = function (idx, { amount, local, currency, rate, date, note }) {
        const t = termsList().find(x => x.idx === idx);
        if (!t) return null;
        const s = payState(t);
        const add = [];
        // An older payment with no receipt becomes one first, so the new one is added to it
        if (s.old && s.old.amount > 0) add.push({ id: uid(), idx, amount: r2(s.old.amount), local: r2(s.old.amount), currency: 'USD', rate: 1, date: isDay(s.old.date) ? s.old.date : DEMO_TODAY, note: 'Recorded before', by: '' });
        add.push({ id: uid(), idx, amount: r2(amount), local: r2(local ?? amount), currency: currency || 'USD', rate: rate || 1, date, note: String(note || '').slice(0, 300), by: me() });
        appState.payReceipts = [...receipts(), ...add];
        sync(idx);
        return payState(t);
      };

      // ---- The page ----
      const draft = { idx: '', amount: '', date: DEMO_TODAY, note: '' };
      window.addEventListener('mr11:project', () => Object.assign(draft, { idx: '', amount: '', date: DEMO_TODAY, note: '' }));
      const rateText = fx => (fx.cur === 'USD' ? '' : fx.rate ? `1 USD = ${fmtNum(fx.rate, 4)} ${fx.cur}` : `No ${fx.cur} rate yet`);
      window.renderFinanceLines = function () {
        const body = $('fin-lines-body');
        if (!body || (body.contains(document.activeElement) && document.activeElement.matches('input'))) return;
        if (appState.activeTab === 2) loadRates();
        const edit = can('FINANCE');
        const cur = window.projectCurrency();
        const rateNow = dayRate(cur);
        $('fin-currency').textContent = cur === 'USD' ? 'Invoiced in USD.' : rateNow
          ? `Invoiced in ${cur}. Latest rate: 1 USD = ${fmtNum(rateNow, 4)} ${cur} (European Central Bank, ${FX.date}). It keeps moving until the invoice is issued.`
          : `Invoiced in ${cur}. The latest rate could not be loaded; type the rate when you issue the invoice.`;
        $('fin-total-local').textContent = cur !== 'USD' && rateNow ? `≈ ${money(appState.totalContractValue * rateNow, cur)}` : '';
        body.innerHTML = termsList().map(t => {
          const s = payState(t), fx = fxOf(t.idx);
          const badge = s.paid ? pill('CLEARED', 'emerald') : s.got > 0 ? pill('PARTIAL', 'amber') : s.isAdvance ? pill('PAYMENT PENDING', 'rose') : pill('DUE PRE-SHIP', 'slate');
          const local = fx.cur !== 'USD' && fx.rate ? `<span class="block text-[11px] font-normal text-slate-500">${fx.fixed ? '' : '≈ '}${money(s.due * fx.rate, fx.cur)}</span>` : '';
          const moved = s.inv && Math.abs(s.inv.usd - t.amount) >= 0.01 ? `<span class="block text-[11px] font-normal text-amber-800">The contract now gives ${formatUSD(t.amount)}</span>` : '';
          const invoice = s.inv
            ? `<span class="font-semibold">Issued ${esc(s.inv.date)}</span>${fx.cur !== 'USD' ? `<span class="block text-[11px] text-slate-500">Final rate: ${rateText(fx)}</span>` : ''}${edit ? ` <button type="button" data-fin="uninvoice" data-idx="${t.idx}" class="sf-link">Undo</button>` : ''}`
            : `<span class="text-slate-500">${fx.cur === 'USD' ? 'Not issued' : 'Not issued, rate floating'}</span>${edit ? `<span class="flex flex-wrap items-center gap-1.5 mt-1">${fx.cur === 'USD' ? '' : `<input type="number" min="0" step="0.0001" data-fin-rate="${t.idx}" value="${fx.rate ? Number(fx.rate).toFixed(4) : ''}" placeholder="Rate" aria-label="Final rate for M${t.idx + 1}, ${fx.cur} for 1 USD" class="w-24 px-2 py-1 border border-slate-300 rounded font-mono">`}<button type="button" data-fin="invoice" data-idx="${t.idx}" class="sf-btn sf-btn-sm">Issue invoice</button></span>` : ''}`;
          return `<tr class="align-top">
            <td class="py-3 px-3 font-bold text-slate-900">M${t.idx + 1}: ${esc(t.type)}</td>
            <td class="py-3 px-3 font-mono font-bold text-sky-700">${fmtNum(t.pct, 1)}%</td>
            <td class="py-3 px-3 font-mono font-bold text-slate-900">${formatUSD(s.due)}${local}${moved}</td>
            <td class="py-3 px-3">${invoice}</td>
            <td class="py-3 px-3 font-mono font-bold ${s.got > 0 ? 'text-emerald-700' : 'text-slate-400'}">${s.got > 0 ? formatUSD(s.got) : '-'}${s.left > 0 && s.got > 0 ? `<span class="block text-[11px] font-normal text-amber-800">${formatUSD(s.left)} still to come</span>` : ''}</td>
            <td class="py-3 px-3 font-mono">${esc(s.date) || '—'}</td>
            <td class="py-3 px-3">${badge}</td>
          </tr>`;
        }).join('');
        renderEntry(edit);
      };
      function renderEntry(edit) {
        const box = $('fin-pay-entry');
        if (!box || (box.contains(document.activeElement) && document.activeElement.matches('input, select'))) return;
        const terms = termsList();
        const first = terms.find(t => !payState(t).paid) || terms[0];
        if (!terms.some(t => String(t.idx) === String(draft.idx))) draft.idx = first ? String(first.idx) : '';
        const fx = draft.idx === '' ? { cur: 'USD', rate: 1 } : fxOf(Number(draft.idx));
        const cur = fx.rate ? fx.cur : 'USD';
        const inp = 'mf-in';
        const nameOf = idx => { const t = terms.find(x => x.idx === idx); return t ? `M${t.idx + 1}: ${t.type}` : `M${idx + 1}`; };
        const list = [...receipts()].sort((a, b) => String(b.date).localeCompare(String(a.date)));
        box.innerHTML = `${edit && terms.length ? `<form data-fin-form class="mf-form">
            <label>Payment line<select data-fin-f="idx" class="${inp}">${terms.map(t => { const s = payState(t); return `<option value="${t.idx}" ${String(t.idx) === String(draft.idx) ? 'selected' : ''}>${esc(nameOf(t.idx))}${s.paid ? ' (cleared)' : ` (${formatUSD(s.left)} left)`}</option>`; }).join('')}</select></label>
            <label>Amount received (${cur}) *<input data-fin-f="amount" type="number" min="0.01" step="0.01" required value="${esc(draft.amount)}" placeholder="Part payment is fine" class="${inp}"></label>
            <label>Date received *<input data-fin-f="date" type="date" required max="${DEMO_TODAY}" value="${esc(draft.date)}" class="${inp}"></label>
            <label>Note or bank reference<input data-fin-f="note" maxlength="300" value="${esc(draft.note)}" class="${inp}"></label>
            <div class="mf-form-go"><button type="submit" class="mf-btn mf-primary">Add payment</button></div></form>` : ''}
          ${list.length ? table(['Date', 'Payment line', 'Received', 'In USD', 'Note', 'By', ''], list.map(r => [esc(r.date), esc(nameOf(r.idx)), `<span class="font-mono">${money(r.local, r.currency)}</span>`, `<span class="font-mono font-bold">${formatUSD(r.amount)}</span>${r.currency !== 'USD' ? `<span class="block text-[11px] text-slate-500">at ${fmtNum(r.rate, 4)}</span>` : ''}`, esc(r.note || ''), esc(r.by || ''), edit ? `<button type="button" data-fin="unpay" data-id="${esc(r.id)}" class="sf-link">Remove</button>` : ''])) : '<p class="text-xs text-slate-500">No payment keyed in yet.</p>'}`;
      }

      document.addEventListener('input', e => { const f = e.target.dataset && e.target.dataset.finF; if (f) draft[f] = e.target.value; });
      document.addEventListener('change', e => {
        if (!e.target.dataset || e.target.dataset.finF !== 'idx') return;
        draft.idx = e.target.value; e.target.blur(); renderEntry(can('FINANCE'));
      });
      document.addEventListener('submit', e => {
        if (!e.target.matches || !e.target.matches('[data-fin-form]')) return;
        e.preventDefault();
        if (!guard(['FINANCE'], 'key in payments')) return;
        const idx = Number(draft.idx), local = r2(parseFloat(draft.amount));
        if (!(local > 0)) { notify('Enter the amount received as a number above 0.', 'error'); return; }
        if (!isDay(draft.date) || draft.date > DEMO_TODAY) { notify('Pick a date that is not in the future.', 'error'); return; }
        const fx = fxOf(idx);
        const cur = fx.rate ? fx.cur : 'USD', rate = fx.rate || 1;
        const due = payState(termsList().find(x => x.idx === idx) || {}), usd = r2(local / rate);
        if (termsList().some(x => x.idx === idx) && usd > due.left && !covers(due.left, usd)
          && !window.confirm(`Please check this amount.\n\n${money(local, cur)}${cur === 'USD' ? '' : ` is ${formatUSD(usd)}`}, but only ${formatUSD(due.left)} is still to come on this payment line.\n\nAdd it anyway?`)) return;
        const s = window.addPayReceipt(idx, { amount: local / rate, local, currency: cur, rate, date: draft.date, note: draft.note });
        if (!s) return;
        logActivity(`Payment of ${money(local, cur)} keyed in for M${idx + 1}`);
        notify(s.paid ? 'Payment added. This payment line is cleared.' : `Payment added. ${formatUSD(s.left)} is still to come.`, 'success');
        Object.assign(draft, { idx: '', amount: '', note: '', date: DEMO_TODAY });
        if (document.activeElement) document.activeElement.blur();
        refreshAll();
      });
      document.addEventListener('click', e => {
        const b = e.target.closest && e.target.closest('[data-fin]');
        if (!b || !guard(['FINANCE'], 'change payments')) return;
        const act = b.dataset.fin, idx = Number(b.dataset.idx);
        if (act === 'invoice') {
          const t = termsList().find(x => x.idx === idx);
          if (!t) return;
          const cur = window.projectCurrency();
          const rate = cur === 'USD' ? 1 : Math.round((parseFloat(document.querySelector(`[data-fin-rate="${idx}"]`)?.value) || 0) * 10000) / 10000;
          if (!(rate > 0)) { notify(`Type the final rate first: how many ${cur} for 1 USD.`, 'error'); return; }
          if (!window.confirm(`Issue the invoice for M${idx + 1}: ${t.type}?\n\n${formatUSD(t.amount)}${cur === 'USD' ? '' : ` = ${money(t.amount * rate, cur)} at ${fmtNum(rate, 4)}`}\n\nThe amount${cur === 'USD' ? '' : ' and the rate'} will no longer change.`)) return;
          appState.payInvoices = { ...invoices(), [idx]: { currency: cur, rate, usd: r2(t.amount), date: DEMO_TODAY, by: me() } };
          logActivity(`Invoice issued for M${idx + 1} ${t.type}: ${formatUSD(t.amount)}${cur === 'USD' ? '' : ` at ${fmtNum(rate, 4)} ${cur}`}`);
        } else if (act === 'uninvoice') {
          if (!window.confirm(`Undo the invoice of M${idx + 1}? Its amount and rate will move again.`)) return;
          const next = { ...invoices() }; delete next[idx]; appState.payInvoices = next;
          logActivity(`Invoice of M${idx + 1} undone`);
        } else if (act === 'unpay') {
          const r = receipts().find(x => x.id === b.dataset.id);
          if (!r || !window.confirm(`Remove the payment of ${money(r.local, r.currency)} from ${r.date}?`)) return;
          appState.payReceipts = receipts().filter(x => x !== r);
          sync(r.idx);
          logActivity(`Removed a payment of ${money(r.local, r.currency)} from M${r.idx + 1}`);
        }
        refreshAll();
      });
    })();
