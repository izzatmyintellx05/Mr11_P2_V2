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
      bodyEl.append(context, work);
      panel.append(modal);
      let back = null;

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
      window.refreshAll = (orig => function () { const out = orig.apply(this, arguments); if (!modal.hidden && !bodyEl.hidden) { setTitle(); setWarning(); } return out; })(window.refreshAll);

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
