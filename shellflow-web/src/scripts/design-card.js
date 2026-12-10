    // =========================================================================
    // Design: a project's card opens as a pop-up from the master table (Aiteswar, 10 Dec 2026).
    // The card (stream and block, streams and actual NCA, 1. Shell Plan submission, 2. Design
    // release and 3. Accessories and holing) no longer shows on the page; "Open card" opens it.
    // It stays inside the Design page, so the page saves its fields as before.
    // Another project's card opens after switching to that project.
    // =========================================================================
    (function () {
      const $c = id => document.getElementById(id);
      const panel = $c('step-panel-3');
      const work = $c('design-workspace-content');
      const title = $c('des-proj-title');
      const context = title && title.closest('.rounded-xl');
      if (!panel || !work || !context) return;
      const OPEN_AFTER = 'mf.designCard';

      const modal = document.createElement('div');
      modal.id = 'design-card-modal';
      modal.className = 'sf-dc-overlay';
      modal.hidden = true;
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'dc-title');
      modal.innerHTML = `<div class="sf-dc-card">
          <div class="sf-dc-head"><h2 id="dc-title">Project card</h2><button type="button" class="sf-btn sf-btn-sm" data-dc-close>Close</button></div>
          <div class="sf-dc-body"></div></div>`;
      const bodyEl = modal.querySelector('.sf-dc-body');
      bodyEl.append(context, work);
      panel.append(modal);
      let back = null;

      // The card's own heading names the project it shows (it is filled in as the project loads)
      const setTitle = () => { $c('dc-title').textContent = `${(title.textContent || '').trim() || 'Project'}: card`; };
      function open() {
        setTitle();
        modal.hidden = false;
        document.body.classList.add('sf-dc-on');
        // Its sections open in full here, whatever was folded before
        if (typeof enhanceCollapsibles === 'function') enhanceCollapsibles();
        if (typeof toggleCollapsed === 'function') modal.querySelectorAll('.sf-collapsible.sf-collapsed').forEach(c => toggleCollapsed(c, false));
        bodyEl.scrollTop = 0;
        modal.querySelector('[data-dc-close]').focus();
      }
      function close() {
        if (modal.hidden) return;
        modal.hidden = true;
        document.body.classList.remove('sf-dc-on');
        if (back && document.contains(back)) back.focus();
        back = null;
        if (typeof refreshAll === 'function') refreshAll();
      }
      window.openDesignCard = open;
      window.refreshAll = (orig => function () { const out = orig.apply(this, arguments); if (!modal.hidden) setTitle(); return out; })(window.refreshAll);

      document.addEventListener('click', e => {
        const b = e.target.closest && e.target.closest('[data-dc-open]');
        if (b) {
          const id = b.dataset.dcOpen;
          if (id === 'LIVE') { back = b; open(); return; }
          // Another project: switch to it, then its card opens
          try { sessionStorage.setItem(OPEN_AFTER, id); } catch {}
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
        else {
          let want = null;
          try { want = sessionStorage.getItem(OPEN_AFTER); } catch {}
          if (want) {
            try { sessionStorage.removeItem(OPEN_AFTER); } catch {}
            if (want === (window.MR11_ACTIVE_PROJECT || 'P1')) setTimeout(open, 0);
          }
        }
        return out;
      })(window.switchTab);
    })();
