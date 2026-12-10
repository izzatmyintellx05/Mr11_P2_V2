    // =========================================================================
    // MOBILE APP (10 Dec 2026): a simpler phone version of the site, for keying in
    // details and for approvals. It is the same page with the same sign-in, data and
    // rules: every form here calls the website's own save function, so an entry from
    // the phone is checked and logged exactly like one typed on the website.
    // Opens by itself on a phone; ?app=1 (the home-screen icon) always opens it, and
    // "Full website" / "Mobile app" switch between the two (kept per browser).
    // =========================================================================
    (function () {
      const PREF = 'sf.mobile';
      const ui = { tab: 'home', form: null, mounted: false };
      const H = v => esc(String(v ?? ''));
      const ic = (n, cls = '') => `<i data-lucide="${n}" class="${cls}" aria-hidden="true"></i>`;
      const has = (...roles) => myRoles().includes('ADMIN') || roles.some(r => myRoles().includes(r));

      // ---------------- When the app shows ----------------
      if (new URLSearchParams(location.search).has('app')) localStorage.setItem(PREF, 'app');
      function wanted() {
        const pref = localStorage.getItem(PREF);
        if (pref) return pref === 'app';
        return matchMedia('(max-width: 767px)').matches || matchMedia('(display-mode: standalone)').matches;
      }
      function signedIn() {
        const s = document.getElementById('signin-screen');
        return !!appState.me && (!s || s.classList.contains('hidden'));
      }
      function setMode(mode) {
        localStorage.setItem(PREF, mode);
        if (mode === 'app') { ui.tab = 'home'; ui.form = null; }
        sync();
        if (mode === 'web') window.scrollTo(0, 0);
      }
      window.openMobileApp = () => setMode('app');

      // ---------------- What needs the person ----------------
      function work() {
        const w = myWork(computeAlerts());
        const admin = myRoles().includes('ADMIN');
        const bank = has('FINANCE') ? appState.bankLines.filter(l => l.status === 'OPEN') : [];
        const approvals = admin ? appState.approvals.filter(a => a.status === 'PENDING') : [];
        const alerts = w.mine.filter(a => a.decision !== 'RESOLVED');
        return { approvals, bank, due: w.due, waiting: w.waiting, alerts, toDecide: approvals.length + bank.length + w.due.filter(r => r.state === 'OVERDUE').length };
      }

      // ---------------- The things to key in ----------------
      const lineLabel = r => `${r.shortName || r.customerProject.trim()} · Line ${(r._lineIndex || 0) + 1}${r.buildingStream ? ` · ${r.buildingStream}` : r.stream ? ` · Stream ${r.stream}` : ''}`;
      const prodLines = () => (window.sfProductionSheet ? sfProductionSheet.lines().filter(r => sfProductionSheet.shown(r)) : []);
      const projects = () => allMr11Rows().filter(r => !r.deleted);
      const field = (label, inner, hint) => `<label class="ma-field"><span>${label}</span>${inner}${hint ? `<small>${hint}</small>` : ''}</label>`;
      const select = (name, opts, value) => `<select name="${name}" class="ma-in">${opts.map(([v, t]) => `<option value="${H(v)}"${String(v) === String(value) ? ' selected' : ''}>${H(t)}</option>`).join('')}</select>`;
      const input = (name, type = 'text', extra = '') => `<input name="${name}" type="${type}" class="ma-in" ${extra}>`;
      const photo = name => `<input name="${name}" type="file" accept="image/*" capture="environment" class="ma-file">`;
      const num = v => parseFloat(String(v || '').replace(/,/g, ''));
      const fileName = f => (f && f.name) || '';

      const FORMS = [
        {
          id: 'production', icon: 'factory', title: "Today's production", hint: 'm² produced on a line', roles: ['PRODUCTION'],
          render() {
            const ls = prodLines();
            if (!ls.length) return '<p class="ma-empty">No released lines to record production on yet.</p>';
            return field('Line', select('line', ls.map((r, i) => [i, lineLabel(r)])))
              + field('Date', input('date', 'date', `value="${DEMO_TODAY}" max="${DEMO_TODAY}"`))
              + field('Produced (m²)', input('m2', 'number', 'inputmode="decimal" step="0.01" min="0" required'), 'Replaces what that day already has for this line.')
              + '<p class="ma-note" data-ma-day></p>';
          },
          save(f) {
            const r = prodLines()[Number(f.get('line'))];
            const date = f.get('date'), m2 = num(f.get('m2'));
            if (!r) return notify('Pick a line.', 'error');
            if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > DEMO_TODAY) return notify('Pick a date up to today.', 'error');
            if (!(m2 >= 0)) return notify('Enter the m² as a number.', 'error');
            sfProductionSheet.setDay(r, `d${date.replace(/-/g, '')}`, m2);
            addUpdate('PRODUCED', r.customerProject.trim(), `${fmtNum(m2)} m² on ${fmtDate(date)} (${lineLabel(r)})`, 'Typed', '', 'Mobile');
            refreshAll();
            return `Production saved: ${fmtNum(m2)} m² on ${fmtDate(date)}.`;
          }
        },
        {
          id: 'panels', icon: 'boxes', title: 'Panel actuals', hint: 'Panel codes made today', roles: ['PRODUCTION', 'PLANNING', 'DISPATCH'],
          render() {
            return field('Panel codes', input('codes', 'text', 'placeholder="W-041 to W-045" autocapitalize="characters" required'), 'A range or a list, as on the website.')
              + field('Date', input('date', 'date', `value="${DEMO_TODAY}" max="${DEMO_TODAY}"`))
              + field('Photo', photo('photo'), 'Optional.');
          },
          save(f) {
            const ok = recordPanelActuals({ codesText: f.get('codes'), stage: 'PRODUCED', date: f.get('date'), sourceType: 'Photo', evidence: fileName(f.get('photo')), reason: '', source: 'Mobile' });
            return ok ? 'Panel actuals saved.' : false;
          }
        },
        {
          id: 'lorry', icon: 'truck', title: 'Lorry out', hint: 'Log a lorry that left', roles: ['DISPATCH'],
          render() {
            return field('Project', select('row', projects().map(r => [r.key, r.customerProject.trim()])))
              + field('Local or outstation', select('kind', [['Local', 'Local'], ['Outstation', 'Outstation']]))
              + field('Date out', input('date', 'date', `value="${DEMO_TODAY}" max="${DEMO_TODAY}"`))
              + field('Load (m²)', input('m2', 'number', 'inputmode="decimal" step="0.01" min="0" required'))
              + field('Lorry no.', input('ref', 'text', 'maxlength="80" autocapitalize="characters"'))
              + field('Going to', input('dest', 'text', 'maxlength="200" placeholder="Site, if not the project"'));
          },
          save(f) {
            const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
            const before = appState.lorries.length;
            set('lorry-row', f.get('row')); set('lorry-kind', f.get('kind')); set('lorry-date', f.get('date'));
            set('lorry-m2', f.get('m2')); set('lorry-ref', f.get('ref')); set('lorry-dest', f.get('dest'));
            logLorry();
            return appState.lorries.length > before ? 'Lorry logged.' : false;
          }
        },
        {
          id: 'site', icon: 'hard-hat', title: 'Site progress', hint: 'm² installed, with a photo', roles: ['SITE', 'DISPATCH'],
          render() {
            return field('Tower / block', select('block', (appState.blocks || []).map(b => [b, b])))
              + field('Installed (m²)', input('m2', 'number', 'inputmode="decimal" step="0.01" min="0" required'))
              + field('Photo', photo('photo'))
              + field('Or a reference', input('ref', 'text', 'placeholder="Delivery order, WhatsApp, etc."'), 'A photo or a reference is needed.')
              + field('Note', input('note', 'text', 'maxlength="200"'));
          },
          save(f) {
            const m2 = num(f.get('m2'));
            if (!(m2 > 0)) return notify('Enter the m² as a number above 0.', 'error');
            const evidence = fileName(f.get('photo')) || String(f.get('ref') || '').trim();
            const ok = recordSiteProgress({ m2, where: f.get('block'), note: String(f.get('note') || ''), evidence, source: 'Mobile', lorry: '' });
            return ok ? 'Site progress saved.' : false;
          }
        },
        {
          id: 'payment', icon: 'wallet', title: 'Payment landed', hint: 'Tell Finance a payment came in', roles: ['FINANCE', 'BD'],
          render() {
            return field('Project', select('row', projects().map(r => [r.key, r.customerProject.trim()])))
              + field('Amount (USD)', input('amount', 'number', 'inputmode="decimal" step="0.01" min="0" required'))
              + field('Reference', input('ref', 'text', 'placeholder="TT number or bank advice" maxlength="80"'));
          },
          save(f) {
            const amount = num(f.get('amount'));
            if (!(amount > 0)) return notify('Enter the amount as a number above 0.', 'error');
            const row = projects().find(r => r.key === f.get('row'));
            if (!row) return notify('Pick a project.', 'error');
            const ref = String(f.get('ref') || '').trim();
            addBankLine({ date: DEMO_TODAY, ref: ref || 'MOBILE-REPORT', amount, desc: `${row.customerProject.trim().toUpperCase()} ${row.projectNo}`, source: 'Mobile' });
            appState.updates.unshift({ kind: 'PAYMENT', row: row.customerProject.trim(), detail: `${formatUSD(amount)} reported from the field`, sourceType: 'Document Link', ref, source: 'Mobile', who: ROLES[appState.role], when: nowStamp(), urgent: true });
            refreshAll();
            return 'Sent to Finance to confirm.';
          }
        },
        {
          id: 'green', icon: 'traffic-cone', title: 'Green to load?', hint: 'Check a project before loading', roles: ['DISPATCH', 'PRODUCTION', 'SITE'], check: true,
          render() {
            const key = ui.greenRow || (projects()[0] || {}).key;
            const g = key ? gateFor(key) : null;
            if (!g) return '<p class="ma-empty">No projects yet.</p>';
            const state = g.green ? ['ok', 'Green: OK to load'] : g.released ? ['ok', 'Released by an administrator'] : ['bad', 'Not green: check before loading'];
            return field('Project', select('row', projects().map(r => [r.key, r.customerProject.trim()]), key).replace('<select', '<select data-ma-green'))
              + `<div class="ma-verdict is-${state[0]}">${ic(state[0] === 'ok' ? 'circle-check' : 'circle-x')}${state[1]}</div>`
              + `<ul class="ma-checks">${g.checks.map(c => `<li class="${c.pass ? 'is-ok' : 'is-bad'}">${ic(c.pass ? 'check' : 'x')}<span>${H(c.name)}</span></li>`).join('')}</ul>`;
          }
        }
      ];
      const myForms = () => FORMS.filter(f => has(...f.roles));

      // ---------------- Screens ----------------
      function card({ tone, title, meta, body, actions }) {
        return `<article class="ma-card${tone ? ` is-${tone}` : ''}"><div class="ma-card-head"><strong>${H(title)}</strong>${meta ? `<small>${H(meta)}</small>` : ''}</div>${body || ''}
          ${actions && actions.length ? `<div class="ma-card-do">${actions.map(([label, act, id, primary]) => `<button type="button" class="ma-btn${primary ? ' is-primary' : ''}" data-ma-act="${act}" data-id="${H(id)}">${H(label)}</button>`).join('')}</div>` : ''}</article>`;
      }
      const section = (title, items, empty) => `<section class="ma-sec"><h2>${H(title)}${items.length ? ` <span>${items.length}</span>` : ''}</h2>${items.length ? items.join('') : `<p class="ma-empty">${H(empty)}</p>`}</section>`;
      function tiles(forms) {
        return `<div class="ma-tiles">${forms.map(f => `<button type="button" class="ma-tile" data-ma-form="${f.id}"><span class="ma-tile-ic">${ic(f.icon)}</span><strong>${H(f.title)}</strong><small>${H(f.hint)}</small></button>`).join('')}</div>`;
      }

      function homeScreen(w) {
        const me = appState.me || {};
        const hour = new Date().getHours();
        const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
        const forms = myForms();
        const recent = (appState.updates || []).filter(u => u.source === 'Mobile').slice(0, 4);
        return `<div class="ma-hello"><small>${H(fmtDate(DEMO_TODAY))}</small><h1>${hello}${me.name ? `, ${H(String(me.name).split(' ')[0])}` : ''}</h1><p>${H(myRoles().map(r => ROLES[r]).join(', '))}</p></div>
          <div class="ma-stats">
            <button type="button" class="ma-stat${w.toDecide ? ' is-hot' : ''}" data-ma-go="approve"><b>${w.toDecide}</b><span>To approve</span></button>
            <button type="button" class="ma-stat" data-ma-go="alerts"><b>${w.alerts.length}</b><span>Alerts</span></button>
            <button type="button" class="ma-stat" data-ma-go="approve"><b>${w.due.length}</b><span>Dates due</span></button>
          </div>
          ${forms.length ? `<section class="ma-sec"><h2>Key in</h2>${tiles(forms)}</section>` : ''}
          ${recent.length ? section('Recent phone entries', recent.map(u => card({ title: `${u.row}`, meta: `${u.when}`, body: `<p>${H(u.detail)}</p>` })), '') : ''}`;
      }
      function keyScreen() {
        const forms = myForms();
        if (!ui.form) return forms.length ? `<p class="ma-lead">What do you want to key in?</p>${tiles(forms)}` : '<p class="ma-empty">Your role has nothing to key in on the phone. Approvals and alerts are in the tabs below.</p>';
        const f = FORMS.find(x => x.id === ui.form);
        return `<button type="button" class="ma-back" data-ma-form="">${ic('chevron-left')}Key in</button>
          <form class="ma-form" data-ma-save="${f.id}" novalidate><h1>${H(f.title)}</h1>${f.render()}
          ${f.check ? '' : `<button type="submit" class="ma-btn is-primary is-big">${ic('check')}Save</button>`}</form>`;
      }
      function approveScreen(w) {
        const approvals = w.approvals.map(a => card({
          tone: 'decide', title: `${rowLabel(a.row)}`,
          meta: `Asked by ${a.by} · ${a.when}`,
          body: `<p>${a.type === 'DELETE' ? 'Delete this row' : `${H(MR11_FIELD_LABELS[a.field] || a.field)}: <s>${H(a.before)}</s> → <b>${H(a.value)}</b>`}</p>${a.reason ? `<p class="ma-quote">${H(a.reason)}</p>` : ''}`,
          actions: [['Reject', 'reject', a.id], ['Approve', 'approve', a.id, true]]
        }));
        const bank = w.bank.map(l => {
          const m = scoreBankLine(l);
          return card({
            tone: 'decide', title: `${formatUSD(l.amount)} received`,
            meta: `${l.ref || l.id} · ${fmtDate(l.date) || 'no date'} · ${l.source || 'Bank'}`,
            body: m.target ? `<p>Looks like <b>${H(m.target.label)}</b> · ${m.score}% match${m.score < 60 ? ': check before confirming' : ''}</p>` : '<p>No payment line matches it yet. Match it on the website.</p>',
            actions: m.target ? [['Not ours', 'notours', l.id], ['Confirm', 'confirm', l.id, true]] : [['Not ours', 'notours', l.id]]
          });
        });
        const due = w.due.map(r => card({
          tone: r.state === 'OVERDUE' ? 'bad' : 'warn', title: r.title,
          meta: `${ROLES[r.dept] || r.dept} · ${r.left < 0 ? `${plural(-r.left, 'day')} overdue` : r.left === 0 ? 'due today' : `due in ${plural(r.left, 'day')}`}`,
          actions: [['Mark done', 'done', r.id, true]]
        }));
        const waiting = w.waiting.map(a => card({ title: `${rowLabel(a.row)}: ${a.type === 'DELETE' ? 'delete row' : MR11_FIELD_LABELS[a.field] || a.field}`, meta: `Sent ${a.when} · waiting for an administrator` }));
        const empty = !approvals.length && !bank.length && !due.length && !waiting.length;
        return empty ? `<div class="ma-clear">${ic('circle-check-big')}<h1>All clear</h1><p>Nothing is waiting on you.</p></div>`
          : (myRoles().includes('ADMIN') ? section('Changes to approve', approvals, 'No changes waiting.') : '')
          + (has('FINANCE') ? section('Payments to confirm', bank, 'No bank lines waiting.') : '')
          + section('Dates due', due, 'No dates due in the next few days.')
          + (waiting.length ? section('Sent by you, waiting', waiting, '') : '');
      }
      function alertsScreen(w) {
        const order = { HIGH: 0, MEDIUM: 1, LOW: 2 };
        const items = w.alerts.slice().sort((a, b) => order[a.severity] - order[b.severity]).slice(0, 50).map(a => card({
          tone: a.severity === 'HIGH' ? 'bad' : a.severity === 'MEDIUM' ? 'warn' : '',
          title: a.message, meta: `${a.severity.toLowerCase()} · ${a.dept}${a.decision === 'SEEN' ? ' · seen' : ''}`,
          actions: [...(a.decision === 'OPEN' ? [['Seen', 'seen', a.id]] : []), ['Resolve', 'resolve', a.id, true]]
        }));
        return items.length ? section('Open alerts', items, '') : `<div class="ma-clear">${ic('bell-off')}<h1>No alerts</h1><p>Alerts clear themselves when their cause is fixed.</p></div>`;
      }
      function moreScreen() {
        const me = appState.me || {};
        return `<div class="ma-me"><span class="ma-avatar">${H(String(me.name || '?').split(' ').map(s => s[0]).join('').slice(0, 2).toUpperCase())}</span><div><strong>${H(me.name || '')}</strong><small>${H(myRoles().map(r => ROLES[r]).join(', '))}</small></div></div>
          <div class="ma-list">
            <button type="button" data-ma-act="web">${ic('monitor')}<span>Open the full website<small>Every page, table and report</small></span>${ic('chevron-right')}</button>
            <button type="button" data-ma-act="password">${ic('key-round')}<span>Change password</span>${ic('chevron-right')}</button>
            <button type="button" data-ma-act="signout">${ic('log-out')}<span>Sign out</span>${ic('chevron-right')}</button>
          </div>
          <p class="ma-note">Keep it on your phone: open your browser's menu and choose <b>Add to Home Screen</b> (Safari: Share → Add to Home Screen). It opens straight into this app.</p>`;
      }

      const TABS = [['home', 'house', 'Home'], ['key', 'square-pen', 'Key in'], ['approve', 'clipboard-check', 'Approve'], ['alerts', 'bell', 'Alerts'], ['more', 'menu', 'More']];
      const TITLES = { home: 'MR11', key: 'Key in', approve: 'Approve', alerts: 'Alerts', more: 'More' };
      function render() {
        const root = document.getElementById('mapp');
        if (!root) return;
        const w = work();
        const screens = { home: homeScreen, key: keyScreen, approve: approveScreen, alerts: alertsScreen, more: moreScreen };
        root.querySelector('.ma-title').textContent = TITLES[ui.tab];
        root.querySelector('.ma-main').innerHTML = screens[ui.tab](w);
        badges(w);
        root.querySelectorAll('.ma-nav button').forEach(b => b.setAttribute('aria-current', b.dataset.maGo === ui.tab ? 'page' : 'false'));
        dayNote();
        refreshIcons();
      }
      function badges(w) {
        const set = (tab, n) => { const b = document.querySelector(`#mapp .ma-nav [data-ma-go="${tab}"] .ma-badge`); if (b) { b.textContent = n > 99 ? '99+' : n; b.hidden = !n; } };
        set('approve', w.toDecide);
        set('alerts', w.alerts.filter(a => a.decision === 'OPEN' && a.severity !== 'LOW').length);
      }
      function go(tab) { ui.tab = tab; ui.form = null; render(); document.querySelector('#mapp .ma-main').scrollTop = 0; }

      // The production form says what the picked day already holds
      function dayNote() {
        const note = document.querySelector('#mapp [data-ma-day]');
        if (!note) return;
        const form = note.closest('form');
        const r = prodLines()[Number(form.elements.line.value)];
        const date = form.elements.date.value;
        const had = r && /^\d{4}-\d{2}-\d{2}$/.test(date) ? sfProductionSheet.dayOf(r, `d${date.replace(/-/g, '')}`) : undefined;
        note.textContent = had !== undefined ? `This line already has ${fmtNum(Number(had))} m² on ${fmtDate(date)}.` : 'Nothing keyed for this line on that day yet.';
      }

      // ---------------- Mount and events ----------------
      function mount() {
        if (ui.mounted) return;
        ui.mounted = true;
        const root = document.createElement('div');
        root.id = 'mapp';
        root.hidden = true;
        root.innerHTML = `<div class="ma-shell" role="application" aria-label="MR11 mobile app">
            <header class="ma-top"><img src="data:," alt="" class="ma-logo" hidden><span class="ma-brand">MR11</span><strong class="ma-title">MR11</strong>
              <button type="button" class="ma-top-btn" data-ma-act="web" title="Open the full website" aria-label="Open the full website">${ic('monitor')}</button></header>
            <main class="ma-main"></main>
            <nav class="ma-nav" aria-label="App">${TABS.map(([id, icon, label]) => `<button type="button" data-ma-go="${id}">${ic(icon)}<span>${label}</span>${id === 'approve' || id === 'alerts' ? '<b class="ma-badge" hidden></b>' : ''}</button>`).join('')}</nav>
          </div>`;
        document.body.appendChild(root);
        // On a phone-size screen the website's header has a way back to the app
        const actions = document.querySelector('.sf-actions');
        if (actions) {
          const back = document.createElement('button');
          back.type = 'button';
          back.className = 'sf-hbtn ma-open';
          back.title = 'Open the mobile app';
          back.setAttribute('aria-label', 'Open the mobile app');
          back.innerHTML = `${ic('smartphone', 'w-4 h-4')}<span>App</span>`;
          back.addEventListener('click', () => setMode('app'));
          actions.prepend(back);
        }
        const logo = document.querySelector('header img');
        if (logo) { const img = root.querySelector('.ma-logo'); img.src = logo.src; img.hidden = false; root.querySelector('.ma-brand').hidden = true; }

        root.addEventListener('click', e => {
          const goBtn = e.target.closest('[data-ma-go]');
          if (goBtn) { go(goBtn.dataset.maGo); return; }
          const formBtn = e.target.closest('[data-ma-form]');
          if (formBtn) { ui.tab = 'key'; ui.form = formBtn.dataset.maForm || null; render(); root.querySelector('.ma-main').scrollTop = 0; return; }
          const act = e.target.closest('[data-ma-act]');
          if (!act) return;
          const id = act.dataset.id;
          const n = Number(id);
          switch (act.dataset.maAct) {
            case 'approve': decideApproval(n, true); break;
            case 'reject': decideApproval(n, false); break;
            case 'confirm': confirmBankLine(n); break;
            case 'notours': rejectBankLine(n); break;
            case 'done': doneReminder(id); break;
            case 'seen': decideAlert(id, 'SEEN'); break;
            case 'resolve': decideAlert(id, 'RESOLVED'); break;
            case 'web': setMode('web'); return;
            case 'password': openPasswordModal(); return;
            case 'signout': signOut(); return;
          }
          render();
        });
        root.addEventListener('change', e => {
          if (e.target.matches('[data-ma-green]')) { ui.greenRow = e.target.value; render(); return; }
          if (e.target.closest('form [data-ma-day]') || e.target.closest('form')?.querySelector('[data-ma-day]')) dayNote();
        });
        root.addEventListener('submit', e => {
          const form = e.target.closest('[data-ma-save]');
          if (!form) return;
          e.preventDefault();
          const f = FORMS.find(x => x.id === form.dataset.maSave);
          const btn = form.querySelector('[type="submit"]');
          if (btn) btn.disabled = true;
          let done = false;
          try { done = f.save(new FormData(form)); } finally { if (btn) btn.disabled = false; }
          if (typeof done === 'string') { notify(done, 'success'); ui.form = null; ui.tab = 'home'; render(); }
        });
      }

      function sync() {
        mount();
        const on = signedIn() && wanted();
        const root = document.getElementById('mapp');
        const was = !root.hidden;
        root.hidden = !on;
        document.body.classList.toggle('ma-on', on);
        if (!on) return;
        // Typing in a form is never wiped by a background refresh; the badges still move
        if (was && ui.tab === 'key' && ui.form) { badges(work()); return; }
        render();
      }
      window.mobileAppSync = sync;

      // The website's own Mobile App page opens the app
      function placeEntry() {
        const panel = document.getElementById('step-panel-13');
        if (!panel || panel.querySelector('.ma-entry')) return;
        const box = document.createElement('div');
        box.className = 'ma-entry';
        box.innerHTML = `<div><h2>MR11 mobile app</h2><p>A simpler version of this site for the phone: key in production, lorries, site progress and payments, and approve changes, payments and due dates. It opens by itself on a phone. On a computer you can try it here.</p></div>
          <button type="button" class="ma-btn is-primary" onclick="openMobileApp()">${ic('smartphone')}Open the mobile app</button>`;
        panel.prepend(box);
      }

      const baseRefresh = window.refreshAll;
      window.refreshAll = function () { const out = baseRefresh.apply(this, arguments); try { placeEntry(); sync(); } catch (err) { console.error(err); } return out; };
      const baseSwitch = window.switchTab;
      window.switchTab = function () { const out = baseSwitch.apply(this, arguments); try { placeEntry(); sync(); } catch (err) { console.error(err); } return out; };
      window.addEventListener('resize', () => { if (!localStorage.getItem(PREF)) sync(); });
    })();
