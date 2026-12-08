    // =========================================================================
    // SHORT NAMES: Planning sets each project's short name (7 Dec 2026 requirements). BD may still
    // change it on the BD page, so a manual fix never waits on the system; every change is logged
    // with who made it. They are kept in their own section (shortNames, one entry per project id)
    // that both BD and Planning may write, and every page reads them from there.
    // A project with no entry keeps the short name it had before (saved with BD's form or in its
    // MR11 summary), so existing short names stay. New projects start blank until someone sets one.
    // Planning-only projects keep theirs in Planning's own records (planningProjects).
    // =========================================================================
    (function () {
      const RULE = /^[A-Z0-9]{0,5}$/;
      const active = () => window.MR11_ACTIVE_PROJECT || 'P1';
      const map = () => {
        if (!appState.shortNames || typeof appState.shortNames !== 'object' || Array.isArray(appState.shortNames)) appState.shortNames = {};
        return appState.shortNames;
      };
      const has = id => Object.prototype.hasOwnProperty.call(map(), id);
      const projectId = r => (!r || r._planning ? null : r.isLive ? active() : String(r.key || ''));
      const clean = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
      const field = () => document.getElementById('bd-short-name');

      // A row (or MR11 line) with its project's short name from the section
      function withShort(r) {
        const id = projectId(r);
        return id && has(id) && r.shortName !== map()[id] ? { ...r, shortName: map()[id] } : r;
      }
      // Sample rows and other projects are also read straight from referenceMR11Projects
      function patchReferences() {
        (typeof referenceMR11Projects !== 'undefined' ? referenceMR11Projects : []).forEach(r => { if (r && has(String(r.key)) && !r._planning) r.shortName = map()[r.key]; });
      }
      window.allMr11Rows = (orig => function () { patchReferences(); return orig.apply(this, arguments).map(withShort); })(window.allMr11Rows);
      window.mr11Lines = (orig => function () { return orig.apply(this, arguments).map(withShort); })(window.mr11Lines);

      // The short name a project has now, and every short name the other projects use
      function current(id) {
        if (has(id)) return map()[id];
        const row = allMr11Rows().find(r => projectId(r) === id);
        return row ? String(row.shortName || '') : '';
      }
      function takenBy(name, exceptId) {
        if (!name) return null;
        const rows = allMr11Rows().filter(r => !r.deleted && projectId(r) && projectId(r) !== exceptId);
        const hit = rows.find(r => String(r.shortName || '').toUpperCase() === name);
        if (hit) return hit.customerProject.trim();
        const own = (appState.planningProjects || []).find(p => p.id !== exceptId && String(p.shortName || '').toUpperCase() === name);
        return own ? own.name : null;
      }
      window.sfShortNameTaken = takenBy;
      const who = () => {
        const roles = Array.isArray(appState.roles) && appState.roles.length ? appState.roles : [appState.role];
        const dept = roles.includes('PLANNING') ? 'Planning' : roles.includes('BD') ? 'BD' : (ROLES[appState.role] || appState.role);
        const name = appState.me && appState.me.name;
        return name ? `${dept} (${name})` : dept;
      };

      // Set a project's short name (id is the project id; Planning-only projects use their PL- id).
      // Returns false and says why when the name breaks a rule.
      window.setProjectShortName = function (id, value, projectName) {
        const v = clean(value);
        const planningOnly = /^PL-/.test(id);
        const before = planningOnly ? String(((appState.planningProjects || []).find(p => p.id === id) || {}).shortName || '') : current(id);
        if (v === before) return true;
        if (!RULE.test(v)) { notify('A short name is up to 5 letters or numbers.', 'error'); return false; }
        const other = takenBy(v, id);
        if (other) { notify(`Short name ${v} is already used by ${other}.`, 'error'); return false; }
        if (planningOnly) {
          if (!guard(['PLANNING'], 'set short names of Planning projects')) return false;
          appState.planningProjects = appState.planningProjects.map(p => (p.id === id ? { ...p, shortName: v } : p));
        } else {
          if (!guard(['PLANNING', 'BD'], 'set short names')) return false;
          appState.shortNames = { ...map(), [id]: v };
        }
        logActivity(`Short name of ${projectName || id} changed from ${before || 'blank'} to ${v || 'blank'} by ${who()}`);
        refreshAll();
        return true;
      };

      // The BD page: the field shows the short name from the section and saves BD's changes to it
      const f = field();
      if (f) {
        const label = f.closest('div')?.querySelector('label');
        if (label) label.textContent = 'Short name (set by Planning)';
        f.placeholder = 'Not set yet';
        f.addEventListener('change', () => {
          const ok = window.setProjectShortName(active(), f.value, appState.projectName);
          if (!ok) f.value = current(active());
          propagateBDData();
        });
      }
      window.refreshAll = (orig => function () {
        const el = field();
        if (el && has(active()) && document.activeElement !== el && el.value !== map()[active()]) el.value = map()[active()];
        return orig.apply(this, arguments);
      })(window.refreshAll);

      // The Projects card on the Planning page: one short name field per project
      document.addEventListener('change', e => {
        const el = e.target;
        if (!el.dataset || el.dataset.mfShort === undefined) return;
        const ok = window.setProjectShortName(el.dataset.mfShort, el.value, el.dataset.name);
        if (!ok) el.value = /^PL-/.test(el.dataset.mfShort) ? String(((appState.planningProjects || []).find(p => p.id === el.dataset.mfShort) || {}).shortName || '') : current(el.dataset.mfShort);
      });
      // The Planning table: click a short name to change it in place. Enter or leaving the field
      // saves it, Escape puts it back.
      document.addEventListener('click', e => {
        const b = e.target.closest && e.target.closest('[data-sn-edit]');
        if (!b || !can('PLANNING')) return;
        const id = b.dataset.snEdit;
        const input = document.createElement('input');
        input.type = 'text';
        input.maxLength = 5;
        input.value = current(id);
        input.placeholder = 'Not set';
        input.className = 'sf-dt-in sf-dt-sn-in';
        input.dataset.snInput = id;
        input.dataset.name = b.dataset.name || '';
        input.setAttribute('aria-label', `Short name of ${b.dataset.name || id}`);
        b.replaceWith(input);
        input.focus();
        input.select();
      });
      function finish(el, save) {
        if (!el.isConnected || el.dataset.snInput === undefined) return;
        const id = el.dataset.snInput;
        delete el.dataset.snInput;
        if (save) window.setProjectShortName(id, el.value, el.dataset.name);
        // Draw the sheet again: the new name, or the old one back
        refreshAll();
      }
      document.addEventListener('keydown', e => {
        const el = e.target;
        if (!el.dataset || el.dataset.snInput === undefined) return;
        if (e.key === 'Enter') { e.preventDefault(); finish(el, true); }
        else if (e.key === 'Escape') { e.preventDefault(); finish(el, false); }
      });
      document.addEventListener('focusout', e => {
        const el = e.target;
        if (el.dataset && el.dataset.snInput !== undefined) finish(el, true);
      });
      document.addEventListener('input', e => {
        const el = e.target;
        if (el.dataset && el.dataset.snInput !== undefined) { const v = clean(el.value); if (v !== el.value) el.value = v; return; }
        if (!el.dataset || el.dataset.mfShort === undefined) return;
        const v = clean(el.value);
        if (v !== el.value) el.value = v;
      });
    })();
