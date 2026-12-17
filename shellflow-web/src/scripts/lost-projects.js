    // =========================================================================
    // Lost projects. BD (or an administrator) marks a project lost when it is cancelled or no
    // longer in play. Its figures leave every live view (MR11, CEO hub, alerts, reports,
    // timeline), but the project is kept and still opens. The Lost Projects page lists each one
    // with the status it had when it was lost, so management can see how much business was
    // lost and at which stage. Revive puts it back exactly as it was.
    //
    // Lost is not Deleted: Deleted rows are mistakes and duplicates and count nowhere.
    //
    // The records are saved with the project list (the "projects" section), keyed by project id:
    //   { before, date, remark, by, name, projectNo, ncaM2, value }
    // name, NCA m² and contract value are kept as they stood on the day it was lost.
    // =========================================================================
    (function () {
      const activeId = () => window.MR11_ACTIVE_PROJECT || 'P1';
      window.MR11_LOST = window.MR11_LOST || {};
      const lostOf = id => (id && window.MR11_LOST[id]) || null;
      // Which project an MR11 row belongs to: the open one, another project, or a sample row (never lost)
      const projectIdOf = r => (!r ? null : r.isLive ? activeId() : r._otherProject ? r.key : null);
      const isLostRow = r => !!lostOf(projectIdOf(r));
      window.mr11IsLost = isLostRow;
      window.mr11LiveIsLost = () => !!lostOf(activeId());

      // Every live view reads allMr11Rows(), so lost projects are left out there. The pages that
      // work on the open project itself (its department tables, its MR11 summary) read
      // mr11RowsKeepLive(), which keeps the open project's row even while it is lost.
      const withLost = window.allMr11Rows;
      window.mr11RowsWithLost = function () { return withLost.apply(this, arguments); };
      window.mr11RowsKeepLive = function () { return withLost.apply(this, arguments).filter(r => r.isLive || !isLostRow(r)); };
      window.allMr11Rows = function () { return withLost.apply(this, arguments).filter(r => !isLostRow(r)); };

      const byName = () => (appState.me && appState.me.name) || ROLES[appState.role];

      window.markProjectLost = function () {
        if (!guard(['BD'], 'mark a project as lost')) return;
        const id = activeId();
        if (lostOf(id)) return;
        const before = appState.projectStatus;
        askModal({
          title: 'Mark project as lost',
          desc: `${appState.projectName} (${before}) leaves MR11, the CEO hub, alerts and reports, and moves to Lost Projects. It is kept, and it can be revived later.`,
          label: 'Remark: why was it lost or cancelled?', confirm: 'Mark as Lost', min: 3,
          onOk: remark => {
            window.MR11_LOST = { ...window.MR11_LOST, [id]: {
              before, date: DEMO_TODAY, remark, by: byName(),
              name: appState.projectName, projectNo: appState.projectNo || '',
              ncaM2: Math.round((Number(appState.ncaArea) || 0) * 100) / 100,
              value: Math.round((Number(appState.totalContractValue) || 0) * 100) / 100
            } };
            logActivity(`Marked ${appState.projectName} as lost (was ${before}): ${remark}`);
            notify(`${appState.projectName} is marked as lost. It is on the Lost Projects page.`, 'success');
            refreshAll();
          }
        });
      };

      window.reviveProject = function (id) {
        if (!guard(['BD'], 'revive a lost project')) return;
        const rec = lostOf(id);
        if (!rec) return;
        const rest = { ...window.MR11_LOST };
        delete rest[id];
        window.MR11_LOST = rest;
        logActivity(`Revived ${rec.name} (back to ${rec.before}; it was lost on ${rec.date})`);
        notify(`${rec.name} is back in MR11 as ${rec.before}.`, 'success');
        refreshAll();
      };

      // Open a lost project: the open one goes to its BD page; another one is switched to (hosted only)
      window.openLostProject = function (id) {
        if (id === activeId()) { switchTab(tabAllowed(1) ? 1 : 9); return; }
        if (typeof window.mr11SwitchProject !== 'function') return;
        notify('Opening that project…', 'info');
        window.mr11SwitchProject(id, { page: tabAllowed(1) ? 1 : 9 });
      };

      // ---- BD page: the button under Status, and Status locked while the project is lost ----
      function renderBdLostSlot() {
        const slot = $('bd-lost-slot');
        const status = $('bd-status');
        if (!slot || !status) return;
        const rec = lostOf(activeId());
        if (rec) {
          if (!status.disabled) { status.disabled = true; status.dataset.lostLock = '1'; }
          slot.innerHTML = `<p class="sf-lost-note">Lost on ${esc(rec.date)} (was ${esc(rec.before)}).${can('BD') ? ` <button type="button" class="sf-link" onclick="reviveProject('${esc(activeId())}')">Revive</button>` : ''}</p>`;
        } else {
          if (status.dataset.lostLock) { status.disabled = false; delete status.dataset.lostLock; }
          slot.innerHTML = can('BD') ? '<button type="button" class="sf-btn sf-btn-sm sf-lost-btn" onclick="markProjectLost()">Mark as Lost</button>' : '';
        }
      }

      // ---- On every page while the open project is lost ----
      function renderLostBanner() {
        const el = $('lp-banner');
        if (!el) return;
        const rec = lostOf(activeId());
        el.hidden = !rec;
        if (!rec) { el.innerHTML = ''; return; }
        el.innerHTML = `<div><strong>This project is lost.</strong> ${esc(rec.name)} was marked lost on ${esc(rec.date)} by ${esc(rec.by)} (it was ${esc(rec.before)}). It is left out of MR11, the CEO hub, alerts and reports.</div>
          <div class="sf-lost-banner-actions"><button type="button" class="sf-btn sf-btn-sm" onclick="switchTab(20)">Lost Projects</button>${can('BD') ? `<button type="button" class="sf-btn sf-btn-sm sf-primary" onclick="reviveProject('${esc(activeId())}')">Revive</button>` : ''}</div>`;
      }

      // ---- The Lost Projects page ----
      const STAGES = ['Quoted', 'Identified', 'Confirmed', 'On Hold'];
      function renderLostProjects() {
        const root = $('lp-root');
        if (!root) return;
        const list = Object.entries(window.MR11_LOST || {}).map(([id, rec]) => ({ id, ...rec }))
          .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.name).localeCompare(String(b.name)));
        const m2 = list.reduce((a, r) => a + (Number(r.ncaM2) || 0), 0);
        const value = list.reduce((a, r) => a + (Number(r.value) || 0), 0);
        const stages = [...STAGES, ...new Set(list.map(r => r.before).filter(s => !STAGES.includes(s)))];
        const byStage = stages.map(s => {
          const rows = list.filter(r => r.before === s);
          return { s, n: rows.length, m2: rows.reduce((a, r) => a + (Number(r.ncaM2) || 0), 0), value: rows.reduce((a, r) => a + (Number(r.value) || 0), 0) };
        });
        const canOpen = id => id === activeId() || typeof window.mr11SwitchProject === 'function';
        root.innerHTML = `
          <dl class="sf-stats">
            <div class="sf-stat"><dt>Lost projects</dt><dd>${list.length}</dd></div>
            <div class="sf-stat"${list.length ? ' data-tone="high"' : ''}><dt>NCA m² lost</dt><dd>${fmtNum(m2)}</dd></div>
            <div class="sf-stat"${list.length ? ' data-tone="high"' : ''}><dt>Contract value lost</dt><dd>${formatUSD(value)}</dd></div>
          </dl>
          <div class="sf-slab">
            <div class="sf-slab-head"><h2>Lost at each stage</h2><span>The status each project had when it was lost</span></div>
            <div class="overflow-x-auto"><table class="sf-table sf-lost-table">
              <thead><tr><th scope="col">Status when lost</th><th scope="col" class="sf-num">Projects</th><th scope="col" class="sf-num">NCA m²</th><th scope="col" class="sf-num">Contract value</th></tr></thead>
              <tbody>${byStage.map(x => `<tr><td>${esc(x.s)}</td><td class="sf-num">${x.n}</td><td class="sf-num">${fmtNum(x.m2)}</td><td class="sf-num">${formatUSD(x.value)}</td></tr>`).join('')}</tbody>
            </table></div>
          </div>
          <div class="sf-slab">
            <div class="sf-slab-head"><h2>Lost projects</h2><span>NCA m² and contract value as they stood on the day each was lost</span></div>
            ${list.length ? `<div class="overflow-x-auto"><table class="sf-table sf-lost-table">
              <thead><tr><th scope="col">Project</th><th scope="col">Status when lost</th><th scope="col">Lost on</th><th scope="col">Marked by</th><th scope="col">Remark</th><th scope="col" class="sf-num">NCA m²</th><th scope="col" class="sf-num">Contract value</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
              <tbody>${list.map(r => `<tr>
                <td class="sf-lost-name"><strong>${esc(r.name)}</strong>${r.projectNo ? `<br><span class="text-[11px] text-slate-500">${esc(window.projectNoText ? projectNoText(r.projectNo) : r.projectNo)}</span>` : ''}${r.id === activeId() ? '<br><span class="text-[11px] text-slate-500">Open now</span>' : ''}</td>
                <td>${esc(r.before)}</td><td class="whitespace-nowrap">${esc(r.date)}</td><td>${esc(r.by)}</td><td class="sf-lost-remark">${esc(r.remark)}</td>
                <td class="sf-num">${fmtNum(Number(r.ncaM2) || 0)}</td><td class="sf-num">${formatUSD(Number(r.value) || 0)}</td>
                <td class="whitespace-nowrap"><div class="flex gap-1.5 justify-end">${canOpen(r.id) ? `<button type="button" class="sf-btn sf-btn-sm" onclick="openLostProject('${esc(r.id)}')">Open</button>` : ''}${can('BD') ? `<button type="button" class="sf-btn sf-btn-sm sf-primary" onclick="reviveProject('${esc(r.id)}')">Revive</button>` : ''}</div></td>
              </tr>`).join('')}</tbody>
            </table></div>` : '<p class="sf-empty">No project has been marked as lost. BD marks a project lost with Mark as Lost under Status on the Business Development page.</p>'}
          </div>`;
      }

      window.renderLostProjects = function () {
        renderBdLostSlot();
        renderLostBanner();
        if (appState.activeTab === 20) renderLostProjects();
      };
    })();
