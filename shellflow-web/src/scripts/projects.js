    // =========================================================================
    // Many projects. Each project keeps its own data on the server; this page works on one of
    // them at a time (your own choice). The project you are on keeps a summary of its MR11
    // lines up to date, so everyone's MR11 lists every project. Edit on another project's line
    // switches to it and opens your department's page; Add project starts a new one and keeps
    // the others. (The single-file version holds one project.)
    // =========================================================================
    (function () {
      const ROLE_PAGE = { BD: 1, FINANCE: 2, SHELLPLAN: 3, DESIGN: 3, PLANNING: 5, PRODUCTION: 4, DISPATCH: 7, ADMIN: 1 };
      const active = () => window.MR11_ACTIVE_PROJECT || 'P1';
      const plain = o => JSON.parse(JSON.stringify(o));

      // The summary this project shares: its MR11 row and its lines, with the figures as they stand
      window.mr11Summary = function () {
        if (!appState.ready) return {};
        const live = mr11RowsKeepLive().find(r => r.isLive);
        if (!live) return {};
        const id = active();
        const lines = mr11Lines([live]).map(r => ({ ...plain(r), key: id, lineKey: `${id}~${r._line.id}`, isLive: false, _otherProject: true, _ownProcessed: processedOf(r) }));
        const project = { ...plain(live), key: id, isLive: false, _otherProject: true, deleted: false };
        return { name: live.customerProject.trim(), project, lines };
      };

      // Other projects join MR11 (and the CEO hub and alerts) like reference rows
      window.mr11InjectOthers = function () {
        for (let i = referenceMR11Projects.length - 1; i >= 0; i--) if (referenceMR11Projects[i]._otherProject) referenceMR11Projects.splice(i, 1);
        Object.entries(window.MR11_OTHERS || {}).forEach(([id, s]) => {
          if (!s || !s.project || id === active()) return;
          referenceMR11Projects.push({ ...s.project, key: id, isLive: false, _otherProject: true, _cachedLines: s.lines || [] });
        });
      };
      // The LME cash price is one system figure an administrator changes each day, but another
      // project's summary was worked out on the day someone last had it open. So its lines with
      // Variable LME are re-priced with today's cash price: the LME adjustment, final price and
      // value move by the difference. Other figures stay as that project saved them.
      const lmeAdjAt = (cash, base) => ((cash - base) / 1000) * 21.5;
      // Only new and refurbished lines have an LME; a saved summary from before that rule loses its own
      function withoutLme(l) {
        const adj = Number(l.lmeAdj) || 0, final = Number(l.finalPrice) || 0, value = Number(l._value) || 0;
        if (!l.lmeType && !adj && !Number(l.lme)) return l;
        return { ...l, lmeType: '', lme: 0, lmeAdj: 0, finalPrice: final - adj, _value: final > 0 ? value * (final - adj) / final : value };
      }
      function reprice(l, cash) {
        if (!lmeApplies(l.product)) return withoutLme(l);
        const base = Number(l.lme), adj = Number(l.lmeAdj);
        // No contract LME (saved as 0) or no figures: nothing to re-price
        if (l.lmeType !== 'Variable' || !(base > 0) || !Number.isFinite(adj)) return l;
        const delta = lmeAdjAt(cash, base) - adj;
        if (Math.abs(delta) < 1e-9) return l;
        const final = Number(l.finalPrice) || 0, value = Number(l._value) || 0;
        // A line with no final price (still waiting for its selling price) stays at 0
        if (!(final > 0)) return l;
        return { ...l, lmeAdj: adj + delta, finalPrice: final + delta, _value: final > 0 ? value * (final + delta) / final : value };
      }
      function repriceProject(r) {
        const cash = Number(appState.lmeCash?.value);
        if (!Number.isFinite(cash) || !Array.isArray(r._cachedLines) || !r._cachedLines.length) return r;
        const lines = r._cachedLines.map(l => reprice(l, cash));
        if (lines.every((l, i) => l === r._cachedLines[i])) return r;
        const before = r._cachedLines.reduce((a, l) => a + (Number(l._value) || 0), 0);
        const after = lines.reduce((a, l) => a + (Number(l._value) || 0), 0);
        const qty = Number(r.ncaQty) || 0;
        const out = { ...r, _cachedLines: lines };
        if (qty > 0) { const move = (after - before) / qty; out.finalPrice = (Number(r.finalPrice) || 0) + move; out.lmeAdj = (Number(r.lmeAdj) || 0) + move; }
        return out;
      }
      window.mr11RepriceOther = repriceProject;
      window.allMr11Rows = (orig => function () { return orig.apply(this, arguments).map(r => (r && r._otherProject ? repriceProject(r) : r)); })(window.allMr11Rows);
      // Their lines come from their summary, exactly as their own project worked them out (re-priced above)
      window.mr11Lines = (orig => function (projects) {
        const list = projects || allMr11Rows();
        const out = [];
        let batch = [];
        const flush = () => { if (batch.length) { out.push(...orig.call(this, batch)); batch = []; } };
        list.forEach(p => { if (p && p._cachedLines) { flush(); out.push(...p._cachedLines.map(l => ({ ...l }))); } else batch.push(p); });
        flush();
        return out;
      })(window.mr11Lines);

      // Lines are not merged: the same stream, formwork and product type can have more than one line
      // (for example at a different selling price), as the departments asked on 2 Dec 2026.

      // Edit on another project's line: switch to that project and open your department's page there
      function decorateOthers() {
        const others = new Set(Object.keys(window.MR11_OTHERS || {}));
        const page = ROLE_PAGE[appState.role];
        document.querySelectorAll('#mr11-master-tbody [data-mr11="open"][data-key]').forEach(btn => {
          const [id, line] = String(btn.dataset.key).split('~');
          if (!others.has(id) || id === active() || !page || typeof window.mr11SwitchProject !== 'function') return;
          const cell = btn.closest('tr')?.querySelector('td');
          if (!cell || cell.querySelector('[data-open-project]')) return;
          cell.insertAdjacentHTML('beforeend', `<br><button type="button" class="sf-edit-line" data-open-project="${esc(id)}" data-line="${esc(line)}" data-page="${page}" title="Switch to this project and open your page">Edit</button>`);
        });
      }
      window.renderMR11PipelineTab = (orig => function () { const out = orig.apply(this, arguments); decorateOthers(); return out; })(window.renderMR11PipelineTab);
      document.addEventListener('click', e => {
        const b = e.target.closest && e.target.closest('[data-open-project]');
        if (!b) return;
        e.stopPropagation();
        notify('Opening that project…', 'info');
        window.mr11SwitchProject(b.dataset.openProject, { page: Number(b.dataset.page), line: b.dataset.line });
      }, true);

      // Add project: a name and, if known, the contract NCA, then a clean start; the other projects are kept
      const dialog = document.createElement('div');
      dialog.id = 'project-modal';
      dialog.className = 'fixed inset-0 bg-slate-900/60 z-50 hidden items-center justify-center p-4';
      dialog.innerHTML = `<div class="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4" role="dialog" aria-modal="true" aria-labelledby="project-modal-title">
          <h2 id="project-modal-title" class="text-base font-bold text-slate-900">Add a project</h2>
          <p class="text-xs text-slate-500">Your other projects are kept.</p>
          <label class="block text-xs font-semibold text-slate-700">Project name<input id="pm-name" type="text" maxlength="120" class="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg" placeholder="e.g. Tower B Phase 1"></label>
          <label class="block text-xs font-semibold text-slate-700">Contract NCA m² <span class="font-normal text-slate-500">(optional)</span><input id="pm-nca" type="number" min="0" step="0.01" class="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg" placeholder="Leave blank if not known yet"></label>
          <p id="pm-error" class="text-xs text-rose-700"></p>
          <div class="flex justify-end gap-2"><button type="button" class="sf-btn" data-pm="cancel">Cancel</button><button type="button" class="sf-btn sf-primary" data-pm="create">Add project</button></div>
        </div>`;
      document.body.appendChild(dialog);
      const closeDialog = () => { dialog.classList.add('hidden'); dialog.classList.remove('flex'); };
      dialog.addEventListener('click', async e => {
        const act = e.target.closest('[data-pm]')?.dataset.pm;
        if (e.target === dialog || act === 'cancel') { closeDialog(); return; }
        if (act !== 'create') return;
        const name = $('pm-name').value.trim();
        const ncaText = $('pm-nca').value.trim();
        const nca = ncaText ? parseFloat(ncaText) : 0;
        if (!name) { $('pm-error').textContent = 'Give the project a name.'; return; }
        if (!(nca >= 0)) { $('pm-error').textContent = 'The contract NCA must be a number of m², or left blank.'; return; }
        const list = (window.MR11_PROJECTS || []).slice();
        if (!list.some(p => p.id === 'P1')) list.unshift({ id: 'P1', name: active() === 'P1' ? appState.projectName : 'Project 1', createdAt: '' });
        if (!list.some(p => p.id === active())) list.push({ id: active(), name: appState.projectName, createdAt: '' });
        const id = `P${Date.now().toString(36).toUpperCase()}`;
        list.push({ id, name, createdAt: DEMO_TODAY });
        window.MR11_PROJECTS = list;
        try { sessionStorage.setItem('mr11.newProject', JSON.stringify({ name, nca })); } catch {}
        logActivity(nca > 0 ? `Added project "${name}" (NCA ${fmtNum(nca)} m²)` : `Added project "${name}" (no NCA yet)`);
        closeDialog();
        await window.mr11SwitchProject(id, { page: 1 });
      });
      window.openProjectEntry = function () {
        if (!guard(['BD'], 'add a project')) return;
        if (typeof window.mr11SwitchProject !== 'function') { notify('Several projects need the hosted site; this single file holds one project.', 'info'); switchTab(1); return; }
        $('pm-name').value = ''; $('pm-nca').value = ''; $('pm-error').textContent = '';
        dialog.classList.remove('hidden'); dialog.classList.add('flex');
        setTimeout(() => $('pm-name').focus(), 50);
      };
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && !dialog.classList.contains('hidden')) closeDialog(); });
    })();
