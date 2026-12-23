    // =========================================================================
    // PRICE CURRENCIES (MR11 table, 23 Dec 2026): the final selling price in RM and in one more
    // currency. The other currency is picked in the table, once for each project, by BD or an
    // administrator, and is kept in its own section (priceCurrencies, one entry per project id).
    // Both follow the day's rate (European Central Bank); the contract itself stays in USD.
    // =========================================================================
    (function () {
      // USD and RM have columns of their own
      const CURRENCIES = { SGD: 'Singapore dollar', INR: 'Indian rupee', EUR: 'Euro', GBP: 'British pound', AUD: 'Australian dollar', NZD: 'New Zealand dollar', THB: 'Thai baht', IDR: 'Indonesian rupiah', PHP: 'Philippine peso', HKD: 'Hong Kong dollar', CNY: 'Chinese yuan', KRW: 'South Korean won', JPY: 'Japanese yen' };
      const active = () => window.MR11_ACTIVE_PROJECT || 'P1';
      const map = () => (appState.priceCurrencies && typeof appState.priceCurrencies === 'object' && !Array.isArray(appState.priceCurrencies) ? appState.priceCurrencies : {});
      const projectId = r => (r.isLive ? active() : String(r.key || ''));
      const mayPick = () => isAdmin() || (Array.isArray(appState.roles) && appState.roles.length ? appState.roles : [appState.role]).includes('BD');

      window.mr11CurrencyOf = r => (Object.prototype.hasOwnProperty.call(CURRENCIES, map()[projectId(r)]) ? map()[projectId(r)] : '');
      window.mr11CurrencyCell = r => {
        const now = window.mr11CurrencyOf(r);
        if (!mayPick()) return now || '—';
        const name = r.customerProject.trim();
        return `<select class="sf-cur" data-mr11-cur="${esc(projectId(r))}" data-name="${esc(name)}" aria-label="Other currency for ${esc(name)}"><option value="">Choose</option>${Object.entries(CURRENCIES).map(([c, n]) => `<option value="${c}" title="${n}"${c === now ? ' selected' : ''}>${c}</option>`).join('')}</select>`;
      };
      document.addEventListener('change', e => {
        const el = e.target;
        if (!el.dataset || el.dataset.mr11Cur === undefined) return;
        const id = el.dataset.mr11Cur, before = map()[id] || '';
        if (!guard(['BD'], 'choose the other currency')) { el.value = before; return; }
        const next = { ...map() };
        if (el.value) next[id] = el.value; else delete next[id];
        appState.priceCurrencies = next;
        logActivity(`Other currency of ${el.dataset.name} changed from ${before || 'none'} to ${el.value || 'none'}`);
        refreshAll();
      });
      // Ask for the day's rates when the MR11 page is drawn (at most every 30 minutes)
      window.renderMR11PipelineTab = (orig => function () { if (appState.activeTab === 9) window.sfLoadFx(); return orig.apply(this, arguments); })(window.renderMR11PipelineTab);
    })();
