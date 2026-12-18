    // =========================================================================
    // SHELL PLANS: the whole project's shell plan, kept per building part, each approved on its own
    // (Saif, 16 Dec 2026)
    //   - Revisions (Aiteswar, 18 Dec 2026). A revision keeps its letter while its status moves on:
    //     Pending Consultant Drawings, Submitted, Approved are all revision A.
    //     Not approved: the status goes back to To Be Submitted; submitting again starts the next
    //     letter (A -> B -> C), and the rejected revision is kept as Not Approved.
    //     Changes after approval add a second letter (B -> BA -> BB ...); a rejected BA resubmitted is BB.
    //     Re-approval keeps the letter. An approved or rejected revision is frozen; the server checks it
    //   - "To Be Approved" carries the date the approval is expected
    //   - The project's Shell Plan status and approved date follow these plans once there is one
    // appState.shellPlans: [{ id, stream, type, revs: [{ rev, status, date, remarks, by }] }]
    //   The shell plan is for the whole project, not broken down by stream or tower (Aiteswar, 18 Dec 2026):
    //   new parts keep stream '' (the whole project); a stream on an older part is no longer shown
    //   date is the approved date once approved, the expected approval date before that
    // =========================================================================
    (function () {
      const STATUS = ['To Be Submitted', 'Pending Consultant Drawings', 'Submitted', 'To Be Approved', 'Approved'];
      const SENT = ['Submitted', 'To Be Approved'];
      // The next revision: after approval a second letter (B -> BA, BA -> BB); after a rejection the
      // next letter (A -> B), or the next second letter for a two-letter revision (BA -> BB)
      const step = c => (c === 'Z' ? 'Z' : String.fromCharCode(c.charCodeAt(0) + 1));
      const nextRev = (rev, afterApproval) => (rev.length === 1 ? (afterApproval ? `${rev}A` : step(rev)) : rev.slice(0, -1) + step(rev.slice(-1)));
      const plans = () => (Array.isArray(appState.shellPlans) ? appState.shellPlans : (appState.shellPlans = []));
      const uid = () => `sp-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
      const me = () => ((appState.me && appState.me.name) || ROLES[appState.role] || '').slice(0, 120);
      // 0 is A, 25 is Z, 26 is AA
      const letter = n => (n < 26 ? String.fromCharCode(65 + n) : letter(Math.floor(n / 26) - 1) + letter(n % 26));
      window.revLetter = n => (Number.isInteger(n) && n >= 0 ? letter(n) : String(n ?? ''));
      const last = p => p.revs[p.revs.length - 1];
      const nameOf = p => p.type || 'Shell plan';
      const sorted = () => [...plans()].sort((a, b) => String(a.type).localeCompare(String(b.type)));

      // What the plans say about the whole project
      function overall() {
        const list = plans();
        if (!list.length) return null;
        const now = list.map(p => last(p).status);
        const approved = now.filter(s => s === 'Approved').length;
        const status = approved === list.length ? 'Approved' : approved || list.some(p => p.revs.some(r => r.status === 'Approved')) ? 'Partly Approved'
          : now.includes('To Be Approved') ? 'To Be Approved' : now.includes('Submitted') ? 'Submitted' : now.includes('Pending Consultant Drawings') ? 'Pending Consultant Drawings' : 'To Be Submitted';
        const each = list.map(p => p.revs.filter(r => r.status === 'Approved').map(r => r.date).sort().pop() || '');
        const due = list.map(last).filter(r => r.status === 'To Be Approved' && r.date).map(r => r.date).sort().pop() || '';
        return { status, approvedOn: each.every(Boolean) ? each.sort().pop() : '', due };
      }
      // The project's own fields (master table, MR11, the dispatch checks) follow the plans
      function follow() {
        const o = overall();
        const set = (id, v) => { const el = $(id); if (el && el.value !== v) el.value = v; };
        set('sp-plan-count', plans().length ? String(plans().length) : '');
        if (!o) return;
        set('sp-rev-select', o.status); set('sp-act-date', o.approvedOn); set('sp-due-date', o.due);
      }
      // The project's shell plans, whatever the stream: the shell plan covers the whole project
      window.shellPlansFor = () => sorted();
      window.mr11Lines = (orig => function () {
        return orig.apply(this, arguments).map(r => {
          if (!r || !r.isLive || !r._line) return r;
          // MR11 notes only Design's breakdown (Aiteswar, 18 Dec 2026). Shell Plan's own building parts
          // are not the same as Design's, so a stream's shell plans count for the stream as a whole
          return r._line.buildingType ? { ...r, _bType: r._line.buildingType } : r;
        });
      })(window.mr11Lines);

      const statusPill = s => pill(s, s === 'Approved' ? 'emerald' : s === 'To Be Approved' ? 'amber' : 'slate');
      window.shellStatusPill = statusPill;
      const draft = { type: '' };
      window.addEventListener('mr11:project', () => Object.assign(draft, { type: '' }));
      function render() {
        // A status picked for the whole project gives way once plans are kept per building part
        const has = plans().length > 0, edit = can('SHELLPLAN', 'DESIGN');
        ['sp-rev-select', 'sp-act-date', 'sp-due-date'].forEach(id => { const el = $(id); if (el) el.disabled = !edit || has; });
        const note = $('sp-follow-note');
        if (note) note.hidden = !has;
        const box = $('sp-plans');
        if (!box || (box.contains(document.activeElement) && document.activeElement.matches('input, select'))) return;
        const inp = 'dc-in';
        const dis = edit ? '' : 'disabled';
        const rows = sorted().map(p => {
          const r = last(p), done = r.status === 'Approved';
          const history = p.revs.map(x => `<span class="dc-rev${x === r ? ' is-now' : ''}${x.status === 'Approved' ? ' is-frozen' : ''}${x.status === 'Not Approved' ? ' is-rejected' : ''}" title="${x.status === 'Approved' ? `Approved ${esc(x.date)}, frozen` : esc(x.status)}">${esc(x.rev)}</span>`).join('');
          const next = nextRev(r.rev, true);
          return `<tr class="align-top" data-plan="${esc(p.id)}">
            <td class="font-semibold">${esc(p.type || '—')}</td><td class="whitespace-nowrap">${history}</td>
            <td>${done ? statusPill('Approved') : `<select data-plan-f="status" aria-label="Status of ${esc(nameOf(p))}, revision ${esc(r.rev)}" class="${inp} font-semibold" ${dis}>${STATUS.map(s => `<option ${s === r.status ? 'selected' : ''}>${s}</option>`).join('')}</select>`}</td>
            <td>${done ? `<span class="dc-mono">${esc(r.date)}</span>` : `<input type="date" data-plan-f="date" value="${esc(r.date || '')}" aria-label="Date of approval of ${esc(nameOf(p))}" class="${inp}" ${dis}>`}</td>
            <td>${done ? esc(r.remarks || '') : `<input type="text" maxlength="500" data-plan-f="remarks" value="${esc(r.remarks || '')}" aria-label="Remarks on ${esc(nameOf(p))}" class="${inp}" ${dis}>`}</td>
            <td class="dc-acts">${!edit ? '' : done ? `<button type="button" data-plan-act="next" class="sf-btn sf-btn-sm" title="Changes after approval start revision ${next}">Changes made: rev ${next}</button>`
              : p.revs.some(x => x.status === 'Approved' || x.status === 'Not Approved') ? '' : '<button type="button" data-plan-act="remove" class="sf-link">Remove</button>'}</td></tr>`;
        });
        const types = [...new Set(plans().map(p => p.type).filter(Boolean))];
        box.innerHTML = `${rows.length ? `<div class="overflow-x-auto"><table class="dc-table"><thead><tr>${['Building part', 'Revisions', 'Status', 'Approval date', 'Remarks', ''].map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
            : '<p class="dc-empty">No shell plan yet.</p>'}
          ${edit ? `<form data-plan-form class="dc-fields dc-add dc-inline-add">
            <div class="dc-f"><label for="sp-new-type">Add a building part</label><input id="sp-new-type" data-plan-d="type" list="sp-type-list" maxlength="80" required value="${esc(draft.type)}" placeholder="For example: Typical floor"><datalist id="sp-type-list">${types.map(t => `<option value="${esc(t)}">`).join('')}</datalist></div>
            <div class="dc-f dc-go"><button type="submit" class="sf-btn">Add shell plan</button></div></form>` : ''}`;
      }
      window.renderShellPlans = render;

      function change(p, revs, what) {
        appState.shellPlans = plans().map(x => (x.id === p.id ? { ...x, revs } : x));
        logActivity(`Shell Plan ${nameOf(p)}: ${what}`);
        done();
      }
      function done() {
        follow();
        if (document.activeElement && document.activeElement.closest && document.activeElement.closest('#sp-plans')) document.activeElement.blur();
        validateShellPlanSchedule();
      }
      const mayPlan = () => guard(['SHELLPLAN', 'DESIGN'], 'change shell plans');
      document.addEventListener('input', e => { const f = e.target.dataset && e.target.dataset.planD; if (f) draft[f] = e.target.value; });
      document.addEventListener('submit', e => {
        if (!e.target.matches || !e.target.matches('[data-plan-form]')) return;
        e.preventDefault();
        if (!mayPlan()) return;
        const type = draft.type.trim().slice(0, 80);
        if (!type) { notify('Enter the building type.', 'error'); return; }
        if (plans().some(p => p.type.toLowerCase() === type.toLowerCase())) { notify(`The shell plan already has ${type}.`, 'error'); return; }
        const p = { id: uid(), stream: '', type, revs: [{ rev: 'A', status: 'Pending Consultant Drawings', date: '', remarks: '', by: me() }] };
        appState.shellPlans = [...plans(), p];
        logActivity(`Shell Plan ${nameOf(p)} added at revision A`);
        draft.type = '';
        done();
      });
      document.addEventListener('change', e => {
        const el = e.target;
        if (el.dataset && el.dataset.planD) { draft[el.dataset.planD] = el.value; return; }
        if (!el.dataset || !el.dataset.planF) return;
        const p = plans().find(x => x.id === el.closest('[data-plan]')?.dataset.plan);
        if (!p || !mayPlan()) { render(); return; }
        const r = last(p);
        if (r.status === 'Approved') { notify(`Revision ${r.rev} is approved and frozen.`, 'error'); refreshAll(); return; }
        const f = el.dataset.planF, v = f === 'remarks' ? el.value.trim().slice(0, 500) : el.value;
        const before = p.revs.slice(0, -1);
        if (f === 'status' && v === 'Approved') {
          // Approved keeps the letter, with the date of approval (today unless an earlier date is set)
          const date = isDay(r.date) && r.date <= DEMO_TODAY ? r.date : DEMO_TODAY;
          if (!window.confirm(`Approve revision ${r.rev} of ${nameOf(p)}, dated ${date}?\n\nRevision ${r.rev} is then frozen. Changes after approval start revision ${nextRev(r.rev, true)}.`)) { render(); return; }
          change(p, [...before, { ...r, status: 'Approved', date, by: me() }], `revision ${r.rev} approved ${date}`);
          notify(`Revision ${r.rev} of ${nameOf(p)} is approved.`, 'success');
          return;
        }
        if (f === 'status' && SENT.includes(v) && r.sent && r.status === 'To Be Submitted') {
          // Not approved and sent back: submitting again is the next revision; the rejected one is kept
          const rev = nextRev(r.rev, false);
          change(p, [...before, { ...r, status: 'Not Approved', by: me() }, { rev, status: v, sent: true, date: '', remarks: '', by: me() }], `revision ${r.rev} not approved; resubmitted as revision ${rev}`);
          notify(`Resubmitted as revision ${rev}.`, 'success');
          return;
        }
        const next = { ...r, [f]: v, by: me() };
        if (f === 'status' && SENT.includes(v)) next.sent = true;
        change(p, [...before, next], `revision ${r.rev} ${f === 'date' ? `date ${v || 'cleared'}` : f === 'status' ? `set to ${v}` : 'remarks changed'}`);
      });
      document.addEventListener('click', e => {
        const b = e.target.closest && e.target.closest('[data-plan-act]');
        if (!b || !mayPlan()) return;
        const p = plans().find(x => x.id === b.closest('[data-plan]')?.dataset.plan);
        if (!p) return;
        const r = last(p);
        if (b.dataset.planAct === 'next') {
          if (r.status !== 'Approved') return;
          const rev = nextRev(r.rev, true);
          change(p, [...p.revs, { rev, status: 'To Be Submitted', date: '', remarks: 'Changes after approval', by: me() }], `revision ${rev} started; ${r.rev} stays as approved`);
        } else if (b.dataset.planAct === 'remove') {
          if (!window.confirm(`Remove the shell plan ${nameOf(p)}?`)) return;
          appState.shellPlans = plans().filter(x => x !== p);
          logActivity(`Shell Plan ${nameOf(p)} removed`);
          done();
        }
      });
      window.refreshAll = (orig => function () { const out = orig.apply(this, arguments); if (appState.activeTab === 3) render(); return out; })(window.refreshAll);
    })();
