    // =========================================================================
    // Project picker on the BD and Finance pages (Aiteswar, 15 Dec 2026). These two work on one
    // project at a time and have no table, so the project is chosen here instead of going back to
    // the Master Schedule and pressing Edit. Choosing one saves this project and puts the other one
    // on the same page, without loading the site again (swapProject in hosted.js). It sits where the project's name is in the guided layout, and
    // above the page title in the classic one.
    // =========================================================================
    (function () {
      const PAGES = [1, 2];
      const head = $('sf-pagehead');
      if (!head) return;
      const activeId = () => window.MR11_ACTIVE_PROJECT || 'P1';
      const CHEVRON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

      const box = document.createElement('div');
      box.className = 'pp';
      box.hidden = true;
      box.innerHTML = `<button type="button" class="pp-btn" aria-haspopup="dialog" aria-expanded="false" aria-controls="pp-pop"><span class="pp-label">Project</span><strong></strong>${CHEVRON}</button>
        <div class="pp-pop" id="pp-pop" role="dialog" aria-label="Choose a project" hidden>
          <input type="search" class="pp-search" placeholder="Search name, number, short name or country" aria-label="Search projects" autocomplete="off">
          <div class="pp-list"></div>
        </div>`;
      const btn = box.querySelector('.pp-btn'), pop = box.querySelector('.pp-pop'), search = box.querySelector('.pp-search'), list = box.querySelector('.pp-list');
      let switching = false;

      // Every project with its own record: the open one first, then by name. Sample rows, lost projects
      // and Planning-only projects cannot be opened on these pages, so they are not listed.
      function projects() {
        const out = mr11RowsKeepLive().filter(r => r.isLive || r._otherProject).map(r => ({
          id: r.isLive ? activeId() : r.key, name: String(r.customerProject || '').trim(),
          facts: [lineNoOf(r), r.shortName, r.country].map(x => String(x || '').trim()).filter(Boolean)
        }));
        // A project that was added but has nothing saved yet is only on the project list
        (window.MR11_PROJECTS || []).forEach(p => {
          if (!out.some(x => x.id === p.id) && !(window.MR11_LOST || {})[p.id] && !(window.mr11ProjectAway && window.mr11ProjectAway(p.id))) out.push({ id: p.id, name: String(p.name || '').trim(), facts: [] });
        });
        return out.sort((a, b) => (b.id === activeId()) - (a.id === activeId()) || a.name.localeCompare(b.name, undefined, { numeric: true }));
      }
      function renderList() {
        const q = search.value.trim().toLowerCase();
        const shown = projects().filter(p => !q || [p.name, ...p.facts].some(x => x.toLowerCase().includes(q)));
        list.innerHTML = shown.map(p => `<button type="button" class="pp-item" data-pp-id="${esc(p.id)}"${p.id === activeId() ? ' aria-current="true"' : ''}><strong>${esc(p.name || p.id)}</strong><span>${esc(p.facts.join(' · '))}${p.id === activeId() ? `${p.facts.length ? ' · ' : ''}open now` : ''}</span></button>`).join('')
          || '<p class="pp-none">No project matches.</p>';
      }
      function setOpen(on) {
        if (on === !pop.hidden) return;
        pop.hidden = !on;
        btn.setAttribute('aria-expanded', String(on));
        if (on) { search.value = ''; renderList(); search.focus({ preventScroll: true }); }
      }

      function place() {
        // The single file holds one project, so there is nothing to choose there
        const show = !!appState.ready && PAGES.includes(appState.activeTab) && typeof window.mr11SwitchProject === 'function';
        const line = document.querySelector('.gd-project');
        const guided = !!line && document.body.classList.contains('sf-guided');
        if (guided) { if (box.parentNode !== line) line.prepend(box); } else if (box.nextSibling !== head) head.before(box);
        if (!show) setOpen(false);
        box.hidden = !show;
        document.body.classList.toggle('pp-on', show);
        if (!switching) btn.querySelector('strong').textContent = appState.projectName || 'Choose a project';
      }

      btn.addEventListener('click', () => setOpen(pop.hidden));
      search.addEventListener('input', renderList);
      list.addEventListener('click', async e => {
        const item = e.target.closest('[data-pp-id]');
        if (!item || switching) return;
        const id = item.dataset.ppId;
        setOpen(false);
        btn.focus({ preventScroll: true });
        if (id === activeId()) return;
        const main = document.querySelector('.sf-main');
        switching = true;
        btn.disabled = true;
        btn.setAttribute('aria-busy', 'true');
        // The page stays up, dimmed and not editable, until the other project is on it
        btn.querySelector('strong').textContent = item.querySelector('strong').textContent;
        if (main) main.inert = true;
        document.body.classList.add('pp-switching');
        // Let the dimming finish, so the figures change while they are faint
        await new Promise(done => setTimeout(done, 160));
        try { await window.mr11SwitchProject(id, { page: appState.activeTab, inPlace: true }); } finally {
          switching = false;
          btn.disabled = false;
          btn.removeAttribute('aria-busy');
          if (main) main.inert = false;
          document.body.classList.remove('pp-switching');
          place();
          btn.focus({ preventScroll: true });
        }
      });
      // Up and down move through the list, Enter in the search opens the only or first match, Escape closes
      pop.addEventListener('keydown', e => {
        const items = [...list.querySelectorAll('.pp-item')];
        const at = items.indexOf(document.activeElement);
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); btn.focus({ preventScroll: true }); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); (items[at + 1] || items[at])?.focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); (at > 0 ? items[at - 1] : search).focus(); }
        else if (e.key === 'Enter' && e.target === search && search.value.trim()) { e.preventDefault(); items[0]?.click(); }
      });
      document.addEventListener('click', e => { if (!pop.hidden && !box.contains(e.target)) setOpen(false); });
      box.addEventListener('focusout', e => { if (e.relatedTarget && !box.contains(e.relatedTarget)) setOpen(false); });

      window.refreshAll = (orig => function () { const out = orig.apply(this, arguments); place(); return out; })(window.refreshAll);
      window.switchTab = (orig => function () { const out = orig.apply(this, arguments); place(); return out; })(window.switchTab);
      place();
    })();
