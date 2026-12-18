    // =========================================================================
    // Design: a project's card opens as a pop-up from the master table (Aiteswar, 10 Dec 2026).
    // The card (stream and block, streams and actual NCA, 1. Shell Plan submission, 2. Design
    // release and 3. Accessories and holing) no longer shows on the page; "Open card" opens it.
    // It stays inside the Design page, so the page saves its fields as before.
    // Another project's card opens after switching to that project. The page has to reload for that
    // (so nothing of one project is left in another), so the pop-up shows "Opening ..." from the click
    // until that project's card is loaded, and the reload happens behind it.
    // =========================================================================
    (function () {
      const $c = id => document.getElementById(id);
      const panel = $c('step-panel-3');
      const work = $c('design-workspace-content');
      const title = $c('des-proj-title');
      const context = title && title.closest('.rounded-xl');
      if (!panel || !work || !context) return;
      const OPEN_AFTER = 'mf.designCard';
      let pending = null;
      try { pending = JSON.parse(sessionStorage.getItem(OPEN_AFTER) || 'null'); } catch {}
      // The project this browser works on (hosted.js reads the same choice when it starts, after this)
      let activeNow = 'P1';
      try { activeNow = localStorage.getItem('mr11.project') || 'P1'; } catch {}
      window.addEventListener('mr11:project', e => { activeNow = e.detail.id; });
      if (pending && pending.id !== activeNow) pending = null;
      try { sessionStorage.removeItem(OPEN_AFTER); } catch {}

      const modal = document.createElement('div');
      modal.id = 'design-card-modal';
      modal.className = 'sf-dc-overlay';
      modal.hidden = true;
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'dc-title');
      modal.innerHTML = `<div class="sf-dc-card">
          <div class="sf-dc-head"><h2 id="dc-title">Project card</h2><button type="button" class="sf-btn sf-btn-sm" data-dc-close>Close</button></div>
          <div class="sf-dc-wait" hidden><span class="sf-dc-spin" aria-hidden="true"></span><span data-dc-wait></span></div>
          <div class="sf-dc-body"><div class="sf-dc-warn" role="alert" hidden></div></div></div>`;
      const bodyEl = modal.querySelector('.sf-dc-body');
      bodyEl.append(work);
      panel.append(modal);
      let back = null;

      // Compact card (Aiteswar, 18 Dec 2026): one part at a time under tabs, so each part fits on the
      // screen. The stream and block pickers did nothing here (each tower is one stream), so they stay
      // out of sight with the rest of the page's context bar.
      const head = modal.querySelector('.sf-dc-head');
      context.classList.add('sf-dc-ctx');
      context.hidden = true;
      head.insertBefore(context, head.querySelector('[data-dc-close]'));
      const tabBar = document.createElement('div');
      tabBar.className = 'sf-dc-tabs';
      tabBar.setAttribute('role', 'tablist');
      tabBar.setAttribute('aria-label', 'Parts of the card');
      head.after(tabBar);
      // The approval history (every project) gets a tab of its own, so the Shell Plan tab fits
      const hist = $c('approval-history') && $c('approval-history').parentElement;
      if (hist) {
        const box = document.createElement('section');
        box.className = 'dc-sec';
        box.innerHTML = `<header class="dc-sec-h"><h3>Approval history ${window.tip ? tip('Every approved shell plan revision. Pick a project to see only its own.') : ''}</h3><div class="dc-sec-meta"></div></header>`;
        const pick = $c('approval-project');
        if (pick) { pick.closest('.dc-grp-row')?.remove(); box.querySelector('.dc-sec-meta').append(pick); }
        box.append(hist);
        work.append(box);
      }
      const partOf = id => { const el = $c(id); return el && el.closest('#design-workspace-content > *'); };
      const valueOf = id => ($c(id) || {}).value || '';
      const PARTS = [
        { key: 'shell', label: '1. Shell Plan', el: () => partOf('sp-plans'), note: () => valueOf('sp-rev-select') },
        // Design and its building types are one tab (Aiteswar, 18 Dec 2026)
        { key: 'design', label: '2. Design & building types', el: () => [partOf('des-status'), partOf('sp-streams')], note: () => valueOf('des-status') },
        { key: 'items', label: '3. Accessories & holing', el: () => partOf('items-table') },
        { key: 'history', label: 'Approval history', el: () => partOf('approval-history') }
      ];
      const TAB_KEY = 'mf.designCardTab';
      let tab = 'shell';
      try { tab = sessionStorage.getItem(TAB_KEY) || tab; } catch {}
      function showTab() {
        const els = p => [].concat(p.el()).filter(Boolean);
        // The building types follow the design release on the page
        const des = partOf('des-status'), types = partOf('sp-streams');
        if (des && types && des.nextElementSibling !== types) des.after(types);
        if (tab === 'streams') tab = 'design';
        const parts = PARTS.filter(p => els(p).length);
        if (!parts.some(p => p.key === tab)) tab = parts.length ? parts[0].key : tab;
        parts.forEach(p => els(p).forEach(el => el.classList.toggle('sf-dc-off', p.key !== tab)));
        const html = parts.map(p => {
          const note = p.note ? p.note() : '';
          return `<button type="button" role="tab" id="dc-tab-${p.key}" data-dc-tab="${p.key}" aria-selected="${p.key === tab}" tabindex="${p.key === tab ? 0 : -1}" class="sf-dc-tab">${p.label}${note ? `<span>${esc(note)}</span>` : ''}</button>`;
        }).join('');
        if (tabBar.innerHTML !== html) tabBar.innerHTML = html;
      }
      function pickTab(key, focus) {
        tab = key;
        try { sessionStorage.setItem(TAB_KEY, key); } catch {}
        showTab();
        bodyEl.scrollTop = 0;
        if (focus) $c(`dc-tab-${key}`)?.focus();
      }
      tabBar.addEventListener('click', e => { const b = e.target.closest('[data-dc-tab]'); if (b) pickTab(b.dataset.dcTab); });
      // Left and right arrows move between the tabs
      tabBar.addEventListener('keydown', e => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const keys = [...tabBar.querySelectorAll('[data-dc-tab]')].map(b => b.dataset.dcTab);
        const i = keys.indexOf(tab);
        pickTab(keys.at((i + (e.key === 'ArrowRight' ? 1 : -1) + keys.length) % keys.length), true);
        e.preventDefault();
      });

      // The card's own heading names the project it shows (it is filled in as the project loads)
      const setTitle = () => { $c('dc-title').textContent = `${(title.textContent || '').trim() || 'Project'}: card`; };
      // The page's advance-payment warning is shown in the card too (a warning, not a lock)
      const warnEl = modal.querySelector('.sf-dc-warn');
      function setWarning() {
        const page = $c('design-payment-warning');
        const show = !!page && !page.classList.contains('hidden');
        warnEl.hidden = !show;
        if (show) {
          const copy = page.cloneNode(true);
          copy.removeAttribute('id');
          copy.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
          if (warnEl.innerHTML !== copy.innerHTML) warnEl.innerHTML = copy.innerHTML;
        }
      }
      const waitEl = modal.querySelector('.sf-dc-wait');
      // "Opening ...": the pop-up is up at once, the card fills it when its project is loaded
      function wait(name) {
        $c('dc-title').textContent = `${name}: card`;
        modal.querySelector('[data-dc-wait]').textContent = `Opening ${name}…`;
        waitEl.hidden = false;
        bodyEl.hidden = true;
        modal.hidden = false;
        document.body.classList.add('sf-dc-on');
      }
      function open() {
        waitEl.hidden = true;
        bodyEl.hidden = false;
        setTitle();
        setWarning();
        showTab();
        modal.hidden = false;
        document.body.classList.add('sf-dc-on');
        // Its sections open in full here, whatever was folded before
        if (typeof enhanceCollapsibles === 'function') enhanceCollapsibles();
        if (typeof toggleCollapsed === 'function') modal.querySelectorAll('.sf-collapsible.sf-collapsed').forEach(c => toggleCollapsed(c, false));
        bodyEl.scrollTop = 0;
        modal.querySelector('[data-dc-close]').focus();
      }
      function close() {
        if (modal.hidden || pending) return;
        modal.hidden = true;
        document.body.classList.remove('sf-dc-on');
        if (back && document.contains(back)) back.focus();
        back = null;
        if (typeof refreshAll === 'function') refreshAll();
      }
      window.openDesignCard = open;
      window.refreshAll = (orig => function () { const out = orig.apply(this, arguments); if (!modal.hidden && !bodyEl.hidden) { setTitle(); setWarning(); showTab(); } return out; })(window.refreshAll);

      document.addEventListener('click', e => {
        const b = e.target.closest && e.target.closest('[data-dc-open]');
        if (b) {
          const id = b.dataset.dcOpen;
          if (id === 'LIVE') { back = b; open(); return; }
          // Another project: switch to it, then its card opens
          const name = b.dataset.name || 'project';
          wait(name);
          try { sessionStorage.setItem(OPEN_AFTER, JSON.stringify({ id, name })); } catch {}
          if (typeof window.mr11SwitchProject === 'function') window.mr11SwitchProject(id, { page: 3 });
          return;
        }
        if (e.target.closest && e.target.closest('[data-dc-close]')) { close(); return; }
        if (e.target === modal) close();
      });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) close(); });
      // Leaving the Design page closes the card
      window.switchTab = (orig => function (n) {
        const out = orig.apply(this, arguments);
        if (n !== 3) close();
        return out;
      })(window.switchTab);

      // After the switch: "Opening ..." straight away, then the card once that project's details are in
      if (pending) {
        wait(pending.name);
        const started = Date.now();
        const tick = setInterval(() => {
          // Once the page shows (hosted.js), the pop-up takes over from the page-wide "Opening ..."
          if (document.documentElement.style.visibility === 'visible') document.documentElement.classList.remove('sf-dc-switching');
          const loaded = appState.activeTab === 3 && (title.textContent || '').trim() === pending.name;
          if (!loaded && Date.now() - started < 8000) return;
          clearInterval(tick);
          pending = null;
          document.documentElement.classList.remove('sf-dc-switching');
          if (appState.activeTab === 3) open(); else { modal.hidden = true; document.body.classList.remove('sf-dc-on'); }
        }, 50);
      }
    })();
