    // =========================================================================
    // Completed projects and the recycle bin (Aiteswar, 18 Dec 2026). Administrators only.
    //   - Complete (on a project's row in the MR11 master table) moves the project to the Completed
    //     projects table; Reopen brings it back
    //   - Delete moves it to the Recycle bin; Restore brings it back, Delete permanently removes it
    //     and its data for good (the server's own step: POST /api/projects/:id/purge)
    // Both leave MR11 and every live view, like a lost project. The records are kept with the
    // project list (the "projects" section) as deleted / completed, keyed by project id:
    //   { date, by, name, projectNo, ncaM2, value }   (name and figures as they stood that day)
    // =========================================================================
    (function () {
      const activeId = () => window.MR11_ACTIVE_PROJECT || 'P1';
      window.MR11_BIN = window.MR11_BIN || {};
      window.MR11_DONE = window.MR11_DONE || {};
      window.MR11_PURGED = window.MR11_PURGED || [];
      const binned = id => !!(id && window.MR11_BIN[id]);
      const done = id => !!(id && window.MR11_DONE[id]);
      const purged = id => !!(id && (window.MR11_PURGED || []).includes(id));
      const projectIdOf = r => (!r ? null : r.isLive ? activeId() : r._otherProject ? r.key : null);
      const away = r => { const id = projectIdOf(r); return binned(id) || done(id) || purged(id); };

      // Every live view reads allMr11Rows(); the open project's own pages read mr11RowsKeepLive()
      const all = window.allMr11Rows, keepLive = window.mr11RowsKeepLive;
      window.allMr11Rows = function () { return all.apply(this, arguments).filter(r => !away(r)); };
      window.mr11RowsKeepLive = function () { return keepLive.apply(this, arguments).filter(r => r.isLive || !away(r)); };
      window.mr11ProjectAway = id => binned(id) || done(id) || purged(id);

      const byName = () => (appState.me && appState.me.name) || ROLES[appState.role];
      const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
      // The project's name and figures today, kept with its record
      function recordOf(id) {
        if (id === activeId()) return { name: String(appState.projectName || id).trim(), projectNo: String(appState.projectNo || ''), ncaM2: round2(appState.ncaArea), value: round2(appState.totalContractValue) };
        const r = all().find(x => x._otherProject && x.key === id);
        const listed = (window.MR11_PROJECTS || []).find(p => p.id === id) || {};
        const value = r && Array.isArray(r._cachedLines) ? r._cachedLines.reduce((a, l) => a + (Number(l._value) || 0), 0) : 0;
        return { name: String((r && r.customerProject) || listed.name || id).trim().slice(0, 160), projectNo: String((r && r.projectNo) || '').slice(0, 40), ncaM2: round2(r && r.ncaQty), value: round2(value) };
      }
      const stamp = id => ({ ...recordOf(id), date: DEMO_TODAY, by: byName() });
      const without = (o, id) => { const out = { ...o }; delete out[id]; return out; };

      window.completeProject = function (id) {
        if (!guard(['ADMIN'], 'complete a project')) return;
        const rec = recordOf(id);
        if (!window.confirm(`Mark ${rec.name} as completed?\n\nIt leaves MR11 and moves to the Completed projects table. It can be reopened later.`)) return;
        window.MR11_DONE = { ...window.MR11_DONE, [id]: stamp(id) };
        logActivity(`Completed ${rec.name}`);
        notify(`${rec.name} is completed. It is in Completed projects.`, 'success');
        refreshAll();
      };
      window.reopenProject = function (id) {
        if (!guard(['ADMIN'], 'reopen a completed project')) return;
        const rec = window.MR11_DONE[id];
        if (!rec) return;
        window.MR11_DONE = without(window.MR11_DONE, id);
        logActivity(`Reopened ${rec.name} (completed on ${rec.date})`);
        notify(`${rec.name} is back in MR11.`, 'success');
        refreshAll();
      };
      window.deleteProject = function (id) {
        if (!guard(['ADMIN'], 'delete a project')) return;
        const rec = recordOf(id);
        if (!window.confirm(`Delete ${rec.name}?\n\nIt leaves MR11 and moves to the Recycle bin, where it can be restored or deleted permanently.`)) return;
        window.MR11_DONE = without(window.MR11_DONE, id);
        window.MR11_BIN = { ...window.MR11_BIN, [id]: stamp(id) };
        logActivity(`Deleted ${rec.name} (moved to the Recycle bin)`);
        notify(`${rec.name} is in the Recycle bin.`, 'success');
        refreshAll();
      };
      window.restoreProject = function (id) {
        if (!guard(['ADMIN'], 'restore a project')) return;
        const rec = window.MR11_BIN[id];
        if (!rec) return;
        window.MR11_BIN = without(window.MR11_BIN, id);
        logActivity(`Restored ${rec.name} from the Recycle bin`);
        notify(`${rec.name} is back in MR11.`, 'success');
        refreshAll();
      };
      window.purgeProject = async function (id) {
        if (!guard(['ADMIN'], 'delete a project permanently')) return;
        const rec = window.MR11_BIN[id];
        if (!rec) return;
        if (typeof window.mr11PurgeProject !== 'function') { notify('Deleting permanently needs the hosted site.', 'error'); return; }
        if (id === activeId()) { notify('Open another project first: the project that is open now cannot be deleted permanently.', 'error'); return; }
        if (!window.confirm(`Delete ${rec.name} permanently?\n\nIts data and documents are removed for good. This cannot be undone.`)) return;
        logActivity(`Deleted ${rec.name} permanently`);
        if (await window.mr11PurgeProject(id)) { notify(`${rec.name} is deleted permanently.`, 'success'); refreshAll(); }
      };
      window.openStoredProject = function (id) {
        if (id === activeId()) { switchTab(1); return; }
        if (typeof window.mr11SwitchProject !== 'function') return;
        notify('Opening that project…', 'info');
        window.mr11SwitchProject(id, { page: tabAllowed(1) ? 1 : 9 });
      };

      // ---- The MR11 master table: Complete and Delete on each project's first row ----
      function decorateRows() {
        if (!isAdmin()) return;
        const others = new Set(Object.keys(window.MR11_OTHERS || {}));
        const seenIds = new Set();
        document.querySelectorAll('#mr11-master-tbody tr[data-row]').forEach(tr => {
          const key = String(tr.dataset.row).split('~')[0];
          const id = key === 'LIVE' ? activeId() : others.has(key) ? key : null;
          if (!id || seenIds.has(id)) return;
          seenIds.add(id);
          const cell = tr.querySelector('td');
          if (!cell || cell.querySelector('.sf-pj-acts')) return;
          cell.insertAdjacentHTML('beforeend', `<div class="sf-pj-acts"><button type="button" class="sf-pj-btn is-done" data-pj="complete" data-id="${esc(id)}" title="Move this project to Completed projects">Complete</button><button type="button" class="sf-pj-btn is-del" data-pj="delete" data-id="${esc(id)}" title="Move this project to the Recycle bin">Delete</button></div>`);
        });
      }

      // ---- Completed projects and Recycle bin: two buttons in the MR11 card's title row (by Add project),
      // each opening its table above the MR11 table ----
      let OPEN = null;
      function ensureBar() {
        const head = document.querySelector('#mr11-card .sf-ledger-title')?.parentElement;
        if (!head || $('mr11-done-btn')) return;
        head.insertAdjacentHTML('beforeend', `<button type="button" class="sf-btn sf-btn-sm" id="mr11-done-btn" data-pj="show" data-view="done" aria-expanded="false" aria-controls="mr11-pj-panel"></button><button type="button" class="sf-btn sf-btn-sm" id="mr11-bin-btn" data-pj="show" data-view="bin" aria-expanded="false" aria-controls="mr11-pj-panel"></button>`);
        // Below the card's whole title row, so it is as wide as the table
        (head.parentElement || head).insertAdjacentHTML('afterend', '<section id="mr11-pj-panel" class="sf-pj-panel" hidden></section>');
      }
      const money = v => (typeof formatUSD === 'function' ? formatUSD(Number(v) || 0) : fmtNum(Number(v) || 0));
      function table(view) {
        const admin = isAdmin();
        const src = view === 'bin' ? window.MR11_BIN : window.MR11_DONE;
        const list = Object.entries(src || {}).map(([id, r]) => ({ id, ...r })).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.name).localeCompare(String(b.name)));
        const title = view === 'bin' ? 'Recycle bin' : 'Completed projects';
        const when = view === 'bin' ? 'Deleted on' : 'Completed on';
        const tipText = view === 'bin' ? 'Deleted projects are kept here. Restore puts one back in MR11; Delete permanently removes it and its data for good.' : 'Completed projects are kept here, out of MR11 and the live views. Reopen puts one back.';
        const acts = r => {
          const open = typeof window.mr11SwitchProject === 'function' || r.id === activeId();
          if (view === 'bin') return admin ? `<button type="button" class="sf-btn sf-btn-sm" data-pj="restore" data-id="${esc(r.id)}">Restore</button><button type="button" class="sf-btn sf-btn-sm sf-pj-danger" data-pj="purge" data-id="${esc(r.id)}">Delete permanently</button>` : '';
          return `${open ? `<button type="button" class="sf-btn sf-btn-sm" data-pj="open" data-id="${esc(r.id)}">Open</button>` : ''}${admin ? `<button type="button" class="sf-btn sf-btn-sm" data-pj="reopen" data-id="${esc(r.id)}">Reopen</button>` : ''}`;
        };
        return `<header class="sf-pj-head"><h3>${title}${window.tip ? tip(tipText) : ''}</h3><button type="button" class="sf-link" data-pj="show" data-view="${view}">Close</button></header>
          ${list.length ? `<div class="overflow-x-auto"><table class="sf-pj-table"><thead><tr><th>Project</th><th>Project no.</th><th class="sf-num">NCA m²</th><th class="sf-num">Contract value</th><th>${when}</th><th>By</th><th><span class="sr-only">Actions</span></th></tr></thead>
            <tbody>${list.map(r => `<tr><td><strong>${esc(r.name)}</strong>${r.id === activeId() ? ' <span class="sf-pj-now">Open now</span>' : ''}</td><td>${esc(r.projectNo ? (window.projectNoText ? projectNoText(r.projectNo) : r.projectNo) : '—')}</td>
              <td class="sf-num">${fmtNum(Number(r.ncaM2) || 0)}</td><td class="sf-num">${money(r.value)}</td><td class="whitespace-nowrap">${esc(r.date)}</td><td>${esc(r.by)}</td><td class="sf-pj-cell-acts">${acts(r)}</td></tr>`).join('')}</tbody></table></div>`
            : `<p class="sf-pj-empty">${view === 'bin' ? 'The recycle bin is empty.' : 'No project is completed yet.'}</p>`}`;
      }
      function renderBar() {
        ensureBar();
        const doneBtn = $('mr11-done-btn'), binBtn = $('mr11-bin-btn'), panel = $('mr11-pj-panel');
        if (!doneBtn || !binBtn || !panel) return;
        if (OPEN === 'bin' && !isAdmin()) OPEN = null;
        doneBtn.textContent = `Completed (${Object.keys(window.MR11_DONE || {}).length})`;
        binBtn.textContent = `Recycle bin (${Object.keys(window.MR11_BIN || {}).length})`;
        binBtn.hidden = !isAdmin();
        doneBtn.setAttribute('aria-expanded', String(OPEN === 'done'));
        binBtn.setAttribute('aria-expanded', String(OPEN === 'bin'));
        panel.hidden = !OPEN;
        panel.innerHTML = OPEN ? table(OPEN) : '';
      }

      window.renderMR11PipelineTab = (orig => function () { const out = orig.apply(this, arguments); decorateRows(); renderBar(); return out; })(window.renderMR11PipelineTab);

      document.addEventListener('click', e => {
        const b = e.target.closest && e.target.closest('[data-pj]');
        if (!b) return;
        e.preventDefault();
        e.stopPropagation();
        const id = b.dataset.id;
        switch (b.dataset.pj) {
          case 'show': OPEN = OPEN === b.dataset.view ? null : b.dataset.view; renderBar(); return;
          case 'complete': return window.completeProject(id);
          case 'delete': return window.deleteProject(id);
          case 'reopen': return window.reopenProject(id);
          case 'restore': return window.restoreProject(id);
          case 'purge': return window.purgeProject(id);
          case 'open': return window.openStoredProject(id);
        }
      }, true);
    })();
