    // =========================================================================
    // Guided Steps layout (design option C, chosen 9 Dec 2026): less on screen at once.
    //   - A white header and a slim dark icon rail for the tool pages (names show on hover)
    //   - The project on one line, and its steps (BD to Site) as one progress row, in place of the
    //     step cards, the project ribbon and the breadcrumb
    //   - On a department page: what is left before the next step can start, a small project
    //     summary, and "On this page" chips that open a section
    //   - The first time a department page opens, its sections start closed except the first
    // "Classic layout" in the header brings the old layout back; the choice is kept in this browser.
    // =========================================================================
    (function () {
      const LAYOUT_KEY = 'sf.layout';
      const $g = id => document.getElementById(id);
      const STEPS = [[1, 'BD'], [2, 'Finance'], [3, 'Design'], [5, 'Planning'], [4, 'Production'], [7, 'Dispatch'], [8, 'Site']];
      const STEP_INDEX = Object.fromEntries(STEPS.map(([t], i) => [t, i]));
      const TICK = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
      const nav = document.querySelector('.sf-nav .sf-wrap');
      const head = $g('sf-pagehead');
      if (!nav || !head) return;

      let guided = true;
      try { guided = localStorage.getItem(LAYOUT_KEY) !== 'classic'; } catch {}

      // ---- The pieces this layout adds ----
      const project = document.createElement('div');
      project.className = 'gd-project';
      const steps = document.createElement('div');
      steps.className = 'gd-steps';
      steps.setAttribute('role', 'list');
      steps.setAttribute('aria-label', 'Project steps');
      nav.prepend(steps);
      nav.prepend(project);
      // The project picker (project-picker.js) sits beside this line, so it is drawn in its own element
      const projectLine = document.createElement('div');
      projectLine.className = 'gd-project-line';
      project.appendChild(projectLine);
      const guide = document.createElement('section');
      guide.className = 'gd-guide';
      guide.setAttribute('aria-label', 'What is left on this page');
      head.after(guide);
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'sf-hbtn gd-toggle';
      const actions = document.querySelector('.sf-actions');
      if (actions) actions.prepend(toggle);

      const text = id => String(($g(id) && $g(id).textContent) || '').trim();
      const allowed = t => { const b = $g(`tab-btn-${t}`); return !!b && !b.classList.contains('hidden'); };
      // A step's gate conditions, as the step menu already counts them
      function progress(t) {
        const holes = [...(($g(`sf-ties-${t}`) || {}).children || [])];
        return { met: holes.filter(h => h.classList.contains('is-met')).length, total: holes.length };
      }

      function renderToggle() {
        toggle.innerHTML = guided ? '<span>Classic layout</span>' : '<span>Guided layout</span>';
        toggle.title = guided ? 'Go back to the classic layout' : 'Switch to the guided layout: steps on top, less on screen';
      }

      function renderProject() {
        const html = `<div class="gd-project-name"><strong>${esc(text('ctx-project') || 'Project')}</strong></div>
          <button type="button" class="gd-mr11${appState.activeTab === 9 ? ' is-on' : ''}" data-gd-tab="9"${appState.activeTab === 9 ? ' aria-current="page"' : ''}>Master Schedule</button>`;
        if (projectLine.innerHTML !== html) projectLine.innerHTML = html;
      }

      function renderSteps() {
        const html = STEPS.map(([t, name]) => {
          const p = progress(t);
          const share = p.total ? p.met / p.total : 0;
          const now = appState.activeTab === t;
          const done = p.total > 0 && p.met === p.total;
          const open = allowed(t);
          const tip = `${name}: ${p.total ? `${p.met} of ${p.total} checks done` : 'no checks'}${open ? '' : ' · your role cannot open this page'}`;
          return `<button type="button" role="listitem" class="gd-step${now ? ' is-now' : ''}${done ? ' is-done' : ''}" data-gd-tab="${t}"${now ? ' aria-current="step"' : ''}${open ? '' : ' aria-disabled="true"'} title="${esc(tip)}">
            <span class="gd-bar"><i style="width:${Math.round(share * 100)}%"></i></span><span class="gd-name">${done ? TICK : ''}${esc(name)}</span></button>`;
        }).join('');
        if (steps.innerHTML !== html) steps.innerHTML = html;
      }

      // ---- What is left on a department page ----
      function sections() {
        // Cards drawn after the page's last pass (POs ...) become foldable here too
        if (typeof enhanceCollapsibles === 'function') enhanceCollapsibles();
        const panel = $g(`step-panel-${appState.activeTab}`);
        // The Design card's pop-up (design-card.js) is not a section of the page
        return [...((panel && panel.querySelectorAll('.sf-collapsible')) || [])].filter(c => c.offsetParent !== null && c.dataset.sfKey && !c.closest('.sf-dc-overlay'));
      }
      function renderGuide() {
        const t = appState.activeTab;
        const i = STEP_INDEX[t];
        document.body.classList.toggle('gd-has-guide', guided && i !== undefined);
        if (!guided || i === undefined) { guide.hidden = true; return; }
        guide.hidden = false;
        const conds = [...head.querySelectorAll('.sf-cond')].map(c => {
          const copy = c.cloneNode(true);
          copy.querySelectorAll('.sr-only').forEach(s => s.remove());
          return { label: copy.textContent.trim(), met: c.dataset.met === 'true' };
        });
        const left = conds.filter(c => !c.met).length;
        const name = STEPS[i][1];
        const next = STEPS[i + 1] ? STEPS[i + 1][1] : null;
        const lead = !conds.length ? `${name}` : left === 0 ? `Everything is done for ${name}` : `${left === 1 ? 'One thing' : `${left} things`} left before ${next ? `${next} can start` : 'the project is complete'}`;
        const list = conds.length ? `<ul class="gd-check">${conds.map(c => `<li class="${c.met ? 'is-met' : 'is-todo'}"><span class="gd-tick" aria-hidden="true">${c.met ? TICK : ''}</span><span>${esc(c.label)}</span><span class="sr-only">${c.met ? ': done' : ': still to do'}</span></li>`).join('')}</ul>` : '';
        const facts = [['Contract value', text('ctx-contract')], ['Area', text('ctx-area')], ['Country / PIC', text('ctx-country-pic')], ['Product', text('ctx-product')]].filter(f => f[1]);
        const cards = sections();
        const chips = cards.length > 1 ? `<div class="gd-onpage"><span>On this page</span>${cards.map((c, n) => `<button type="button" data-gd-open="${n}" class="${c.classList.contains('sf-collapsed') ? '' : 'is-open'}">${esc(c.dataset.sfKey.split('|').slice(1).join('|'))}</button>`).join('')}</div>` : '';
        // A page with no checks to show (Site) gets the project's facts as one bar, its name first
        guide.classList.toggle('is-bar', !conds.length);
        if (!conds.length) {
          const bar = [['Project', text('ctx-project')], ...facts].filter(f => f[1]);
          const html = `<aside class="gd-facts gd-facts-bar" aria-label="Project">${bar.map(([k, v]) => `<div><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('')}</aside>${chips}`;
          if (guide.innerHTML !== html) guide.innerHTML = html;
          return;
        }
        const html = `<div class="gd-main"><p class="gd-lead">${esc(lead)}</p>${conds.length ? `<p class="gd-sub">${esc(name)} · ${conds.length - left} of ${conds.length} checks done</p>` : ''}${list}${chips}</div>
          <aside class="gd-facts"><h4>Project</h4>${facts.map(([k, v]) => `<div><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('')}</aside>`;
        if (guide.innerHTML !== html) guide.innerHTML = html;
      }

      // The first time a department page opens in this layout, only its first section is open
      function quietFirstVisit() {
        const t = appState.activeTab;
        if (!guided || STEP_INDEX[t] === undefined) return;
        const key = `gd.quiet.${t}`;
        try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch { return; }
        const cards = sections();
        if (cards.length < 2 || typeof toggleCollapsed !== 'function') return;
        cards.forEach((c, n) => { if (n > 0 && !c.classList.contains('sf-collapsed')) toggleCollapsed(c, true); });
      }

      // Names on hover for the icon rail
      function labelRail() {
        document.querySelectorAll('.sf-tools .sf-tool').forEach(b => {
          const name = ((b.querySelector('span:not(.sf-count)') || {}).textContent || '').trim();
          if (name && b.title !== name) { b.title = name; b.setAttribute('aria-label', name); }
        });
      }

      function render() {
        if (!appState.ready) return;
        renderToggle();
        document.body.classList.toggle('sf-guided', guided);
        if (!guided) { document.body.classList.remove('gd-has-guide'); guide.hidden = true; return; }
        labelRail();
        renderProject();
        renderSteps();
        renderGuide();
      }

      document.addEventListener('click', e => {
        const s = e.target.closest && e.target.closest('[data-gd-tab]');
        if (s) {
          if (s.getAttribute('aria-disabled') === 'true') { notify('Your role cannot open that page. Ask an administrator for the role.', 'info'); return; }
          switchTab(Number(s.dataset.gdTab));
          return;
        }
        const o = e.target.closest && e.target.closest('[data-gd-open]');
        if (o) {
          const card = sections()[Number(o.dataset.gdOpen)];
          if (!card) return;
          if (card.classList.contains('sf-collapsed') && typeof toggleCollapsed === 'function') toggleCollapsed(card, false);
          card.scrollIntoView({ behavior: 'smooth', block: 'start' });
          render();
        }
      });
      toggle.addEventListener('click', () => {
        guided = !guided;
        try { localStorage.setItem(LAYOUT_KEY, guided ? 'guided' : 'classic'); } catch {}
        render();
        if (typeof refreshAll === 'function') refreshAll();
      });

      document.body.classList.toggle('sf-guided', guided);
      window.refreshAll = (orig => function () { const out = orig.apply(this, arguments); render(); return out; })(window.refreshAll);
      window.switchTab = (orig => function () { const out = orig.apply(this, arguments); quietFirstVisit(); render(); return out; })(window.switchTab);
      // Opening or closing a section changes the chips
      document.addEventListener('click', e => { if (guided && e.target.closest && e.target.closest('.sf-collapse-btn, .sf-collapse-head')) setTimeout(render, 0); });
      render();
    })();
