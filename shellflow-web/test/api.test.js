// Runs the server for real on a spare port and checks the access rules from the outside.
// Uses a temporary file store, or PostgreSQL when TEST_DATABASE_URL is set.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createApp } = require('../server/app');
const { FileStore, PgStore } = require('../server/store');
const { parseWestmetall, mergeLme } = require('../server/lme');

const ADMIN_PASSWORD = crypto.randomBytes(12).toString('base64url');
const ADMIN_NEW = crypto.randomBytes(12).toString('base64url');
const TEMP = crypto.randomBytes(12).toString('base64url');
const USER_NEW = crypto.randomBytes(12).toString('base64url');
let server, base, dir, store;

class Client {
  constructor() { this.cookie = ''; }
  async call(method, url, body, headers = {}) {
    const res = await fetch(base + url, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(this.cookie ? { Cookie: this.cookie } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const set = res.headers.get('set-cookie');
    if (set) { this.rawCookie = set; const value = set.split(';')[0]; this.cookie = value.endsWith('=') ? '' : value; }
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data, headers: res.headers };
  }
}
const admin = new Client();
// Records emails instead of sending them; mode 'off' acts like a preview or a site with no SMTP
const CRON_SECRET = crypto.randomBytes(24).toString('hex');
const sentMail = [];
const fakeMailer = { mode: 'on', why: '', allowOnly: [], async send(m) { if (this.mode === 'off') return 'off'; if (this.allowOnly.length && !this.allowOnly.includes(m.to)) return 'skipped'; sentMail.push(m); return 'sent'; } };

async function signedInUser(email, roles) {
  const created = await admin.call('POST', '/api/users', { name: `Test ${email}`, email, password: TEMP, roles });
  assert.strictEqual(created.status, 201);
  const c = new Client();
  assert.strictEqual((await c.call('POST', '/api/login', { email, password: TEMP })).status, 200);
  assert.strictEqual((await c.call('POST', '/api/change-password', { current: TEMP, next: USER_NEW })).status, 200);
  c.id = created.data.user.id;
  return c;
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shellflow-test-'));
  store = process.env.TEST_DATABASE_URL ? new PgStore(process.env.TEST_DATABASE_URL) : new FileStore(dir);
  if (process.env.TEST_DATABASE_URL) {
    await store.init();
    await store.pool.query('TRUNCATE sf_users, sf_sections, sf_files, sf_alerts, sf_alert_mail, sf_log, sf_ended_sessions');
  }
  const app = createApp({ store, loginLimit: 1000, reportLimit: 1000, mailer: fakeMailer, fxSource: async () => ({ base: 'USD', date: '2026-12-16', rates: { MYR: 4.1, EUR: 0.86 } }), lmeSource: async () => ({ cash: 2780, prev: 2895, date: '2026-12-22' }), env: { JWT_SECRET: crypto.randomBytes(32).toString('hex'), ADMIN_EMAIL: 'owner@example.com', ADMIN_PASSWORD, CRON_SECRET } });
  await app.locals.ready();
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise(resolve => server.close(resolve));
  if (store.close) await store.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('nothing is readable without signing in', async () => {
  const c = new Client();
  for (const url of ['/api/me', '/api/state', '/api/state/versions', '/api/users']) {
    assert.strictEqual((await c.call('GET', url)).status, 401, url);
  }
  assert.strictEqual((await c.call('PUT', '/api/state', { changes: {} })).status, 401);
});

test('sign-in errors do not say whether an email exists', async () => {
  const c = new Client();
  const unknown = await c.call('POST', '/api/login', { email: 'nobody@example.com', password: 'whatever123' });
  const wrong = await c.call('POST', '/api/login', { email: 'owner@example.com', password: 'whatever123' });
  assert.strictEqual(unknown.status, 401);
  assert.strictEqual(wrong.status, 401);
  assert.strictEqual(unknown.data.error, wrong.data.error);
});

test('the first admin must change the password before doing anything else', async () => {
  const res = await admin.call('POST', '/api/login', { email: 'owner@example.com', password: ADMIN_PASSWORD });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.data.user.mustChangePassword, true);
  assert.ok(!('passwordHash' in res.data.user));
  assert.match(admin.rawCookie, /HttpOnly/i);
  assert.match(admin.rawCookie, /SameSite=Lax/i);
  const blocked = await admin.call('GET', '/api/users');
  assert.strictEqual(blocked.status, 403);
  assert.strictEqual(blocked.data.code, 'PASSWORD_CHANGE_REQUIRED');
  assert.strictEqual((await admin.call('POST', '/api/change-password', { current: 'wrong-password', next: ADMIN_NEW })).status, 400);
  assert.strictEqual((await admin.call('POST', '/api/change-password', { current: ADMIN_PASSWORD, next: 'short' })).status, 400);
  assert.strictEqual((await admin.call('POST', '/api/change-password', { current: ADMIN_PASSWORD, next: ADMIN_PASSWORD })).status, 400);
  assert.strictEqual((await admin.call('POST', '/api/change-password', { current: ADMIN_PASSWORD, next: ADMIN_NEW })).status, 200);
  assert.strictEqual((await admin.call('GET', '/api/users')).status, 200);
});

test('only an admin can see or change access', async () => {
  const bd = await signedInUser('bd.access@example.com', ['BD']);
  assert.strictEqual((await bd.call('GET', '/api/users')).status, 403);
  assert.strictEqual((await bd.call('POST', '/api/users', { name: 'X', email: 'x@example.com', password: TEMP, roles: ['ADMIN'] })).status, 403);
  assert.strictEqual((await bd.call('PATCH', `/api/users/${bd.id}`, { roles: ['ADMIN'] })).status, 403);
  assert.strictEqual((await bd.call('DELETE', `/api/users/${bd.id}`)).status, 403);
  const list = await admin.call('GET', '/api/users');
  assert.ok(list.data.users.every(u => !('passwordHash' in u)));
});

test('the admin can give the CEO role, and bad input is refused', async () => {
  assert.strictEqual((await admin.call('POST', '/api/users', { name: 'Bad', email: 'not-an-email', password: TEMP, roles: ['BD'] })).status, 400);
  assert.strictEqual((await admin.call('POST', '/api/users', { name: 'Bad', email: 'bad@example.com', password: 'short', roles: ['BD'] })).status, 400);
  assert.strictEqual((await admin.call('POST', '/api/users', { name: 'Bad', email: 'bad@example.com', password: TEMP, roles: ['OWNER'] })).status, 400);
  const ceo = await admin.call('POST', '/api/users', { name: 'The CEO', email: 'ceo.test@example.com', password: TEMP, roles: ['CEO'] });
  assert.strictEqual(ceo.status, 201);
  assert.strictEqual((await admin.call('POST', '/api/users', { name: 'Twin', email: 'ceo.test@example.com', password: TEMP, roles: ['BD'] })).status, 409);
});

test('role changes, suspension and deletion apply at once', async () => {
  const u = await signedInUser('moves@example.com', ['BD']);
  const nca = { nca: { baseVersion: 0, data: { ncaVersions: [{ version: 1, date: '2026-10-15', qty: 850, status: 'APPROVED', savedAt: Date.now() }] } } };
  assert.deepStrictEqual((await u.call('PUT', '/api/state', { changes: nca })).data.saved, ['nca']);
  await admin.call('PATCH', `/api/users/${u.id}`, { roles: ['FINANCE'] });
  const after = await u.call('PUT', '/api/state', { changes: { nca: { baseVersion: 1, data: nca.nca.data } } });
  assert.deepStrictEqual(after.data.denied, ['nca']);
  await admin.call('PATCH', `/api/users/${u.id}`, { active: false });
  assert.strictEqual((await u.call('GET', '/api/me')).status, 401);
  const relog = new Client();
  assert.strictEqual((await relog.call('POST', '/api/login', { email: 'moves@example.com', password: USER_NEW })).status, 403);
  await admin.call('PATCH', `/api/users/${u.id}`, { active: true });
  assert.strictEqual((await relog.call('POST', '/api/login', { email: 'moves@example.com', password: USER_NEW })).status, 200);
  await admin.call('DELETE', `/api/users/${u.id}`);
  assert.strictEqual((await relog.call('GET', '/api/me')).status, 401);
  await store.clearSections();
});

test('heads of department: several departments each, a free-text role, and only their own departments\' people', async () => {
  // Administrators set the role (a job title) and who heads which department; bad values are refused
  assert.strictEqual((await admin.call('POST', '/api/users', { name: 'Bad', email: 'bad.head@example.com', password: TEMP, roles: ['DESIGN'], headOf: ['FINANCE'] })).status, 400);
  assert.strictEqual((await admin.call('POST', '/api/users', { name: 'Bad', email: 'bad.head@example.com', password: TEMP, roles: ['ADMIN'], headOf: ['ADMIN'] })).status, 400);
  assert.strictEqual((await admin.call('POST', '/api/users', { name: 'Bad', email: 'bad.head@example.com', password: TEMP, roles: ['DESIGN'], title: 'x'.repeat(81) })).status, 400);
  const rashid = await signedInUser('rashid.head@example.com', ['PRODUCTION']);
  const prod = await signedInUser('member.prod@example.com', ['PRODUCTION']);
  const disp = await signedInUser('member.disp@example.com', ['DISPATCH']);
  const fin = await signedInUser('member.fin@example.com', ['FINANCE']);
  // Not a head yet
  assert.strictEqual((await rashid.call('GET', '/api/department/users')).status, 403);
  // Heading a department needs being in it
  assert.strictEqual((await admin.call('PATCH', `/api/users/${rashid.id}`, { headOf: ['DISPATCH'] })).status, 400);
  assert.strictEqual((await admin.call('PATCH', `/api/users/${rashid.id}`, { headOf: ['PRODUCTION', 'PRODUCTION'] })).status, 400);
  const made = await admin.call('PATCH', `/api/users/${rashid.id}`, { roles: ['PRODUCTION', 'DISPATCH'], headOf: ['PRODUCTION', 'DISPATCH'], title: '  Head of Stock / Warehouse ' });
  assert.strictEqual(made.status, 200);
  assert.strictEqual(made.data.user.title, 'Head of Stock / Warehouse');
  assert.deepStrictEqual(made.data.user.headOf, ['PRODUCTION', 'DISPATCH']);
  // A department can have more than one head
  assert.strictEqual((await admin.call('PATCH', `/api/users/${prod.id}`, { headOf: ['PRODUCTION'] })).status, 200);
  // The head sees the people of each department they head, and nobody else
  const list = await rashid.call('GET', '/api/department/users');
  assert.strictEqual(list.status, 200);
  const emails = code => list.data.departments.find(d => d.code === code).users.map(u => u.email).sort();
  assert.deepStrictEqual(list.data.departments.map(d => d.code), ['PRODUCTION', 'DISPATCH']);
  assert.deepStrictEqual(emails('PRODUCTION'), ['member.prod@example.com', 'rashid.head@example.com']);
  assert.deepStrictEqual(emails('DISPATCH'), ['member.disp@example.com', 'rashid.head@example.com']);
  assert.ok(!JSON.stringify(list.data).includes('member.fin@example.com'));
  assert.ok(!JSON.stringify(list.data).includes('passwordHash'));
  // ...and still cannot manage accounts
  assert.strictEqual((await rashid.call('GET', '/api/users')).status, 403);
  assert.strictEqual((await rashid.call('PATCH', `/api/users/${disp.id}`, { roles: ['FINANCE'] })).status, 403);
  assert.strictEqual((await rashid.call('PATCH', `/api/users/${rashid.id}`, { roles: ['ADMIN'] })).status, 403);
  // A plain member is not a head
  assert.strictEqual((await disp.call('GET', '/api/department/users')).status, 403);
  // Leaving a department ends heading it, at once
  const left = await admin.call('PATCH', `/api/users/${rashid.id}`, { roles: ['PRODUCTION'] });
  assert.deepStrictEqual(left.data.user.headOf, ['PRODUCTION']);
  assert.deepStrictEqual((await rashid.call('GET', '/api/department/users')).data.departments.map(d => d.code), ['PRODUCTION']);
  await admin.call('PATCH', `/api/users/${rashid.id}`, { headOf: [] });
  assert.strictEqual((await rashid.call('GET', '/api/department/users')).status, 403);
  for (const c of [rashid, prod, disp, fin]) await admin.call('DELETE', `/api/users/${c.id}`);
});

test('alerts: heads switch them per person for their own departments only, and seen is each person\'s own', async () => {
  const head = await signedInUser('alert.head@example.com', ['DISPATCH', 'FINANCE']);
  const both = await signedInUser('alert.both@example.com', ['DISPATCH', 'PLANNING']);
  const other = await signedInUser('alert.other@example.com', ['BD']);
  await admin.call('PATCH', `/api/users/${head.id}`, { headOf: ['DISPATCH'] });
  const set = (who, id, off) => who.call('PUT', `/api/department/users/${id}/alerts`, { off });
  // Members and people outside the departments they head are refused
  assert.strictEqual((await set(both, head.id, ['ACCESSORY_SLA'])).status, 403);
  assert.strictEqual((await set(head, other.id, ['LME_NO_RATE'])).status, 403);
  // Only known kinds of alert, each once
  assert.strictEqual((await set(head, both.id, ['NOT_A_RULE'])).status, 400);
  assert.strictEqual((await set(head, both.id, ['ACCESSORY_SLA', 'ACCESSORY_SLA'])).status, 400);
  // A Dispatch alert can be switched off; a Planning-only alert cannot (they head Dispatch, not Planning)
  const done = await set(head, both.id, ['ACCESSORY_SLA']);
  assert.strictEqual(done.status, 200);
  assert.deepStrictEqual(done.data.user.alertsOff, ['ACCESSORY_SLA']);
  assert.strictEqual((await set(head, both.id, ['ACCESSORY_SLA', 'PRODUCTION_OVER_CAPACITY'])).status, 403);
  // An admin switched off a Planning alert: the head keeps it when changing their own departments' alerts
  assert.strictEqual((await set(admin, both.id, ['ACCESSORY_SLA', 'PRODUCTION_OVER_CAPACITY'])).status, 200);
  assert.strictEqual((await set(head, both.id, ['PRODUCTION_OVER_CAPACITY'])).status, 200);
  assert.deepStrictEqual((await both.call('GET', '/api/me')).data.user.alertsOff, ['PRODUCTION_OVER_CAPACITY']);
  // Seen belongs to the person who marked it
  assert.strictEqual((await both.call('POST', '/api/me/alerts-seen', { id: '<script>', seen: true })).status, 400);
  const seen = await both.call('POST', '/api/me/alerts-seen', { id: 'ACCESSORY_SLA:L-1', seen: true });
  assert.deepStrictEqual(seen.data.alertsSeen, ['ACCESSORY_SLA:L-1']);
  assert.deepStrictEqual((await both.call('GET', '/api/me')).data.user.alertsSeen, ['ACCESSORY_SLA:L-1']);
  assert.deepStrictEqual((await head.call('GET', '/api/me')).data.user.alertsSeen, []);
  assert.deepStrictEqual((await both.call('POST', '/api/me/alerts-seen', { id: 'ACCESSORY_SLA:L-1', seen: false })).data.alertsSeen, []);
  // Other people's seen lists are not handed out
  const list = await head.call('GET', '/api/department/users');
  assert.ok(!JSON.stringify(list.data).includes('alertsSeen'));
  for (const c of [head, both, other]) await admin.call('DELETE', `/api/users/${c.id}`);
});

test('alert emails: a new high alert goes once to the people it is for; the rest wait for the daily summary', async () => {
  const disp = await signedInUser('mail.disp@example.com', ['DISPATCH']);
  const fin = await signedInUser('mail.fin@example.com', ['FINANCE']);
  const ceo = await signedInUser('mail.ceo@example.com', ['CEO']);
  const quiet = await signedInUser('mail.quiet@example.com', ['DISPATCH']);
  await admin.call('PUT', `/api/department/users/${quiet.id}/alerts`, { off: ['ACCESSORY_SLA'] });
  const report = (who, alerts, project = 'MAILTEST') => who.call('POST', '/api/alerts/report', { project, projectName: 'Mail Test Tower', alerts });
  const gate = { id: 'ACCESSORY_SLA:L-9', rule: 'ACCESSORY_SLA', severity: 'HIGH', message: 'L-9 is booked on a row that is no longer green' };
  const late = { id: 'NCA_CHANGED:L-8', rule: 'NCA_CHANGED', severity: 'MEDIUM', message: 'L-8 was due and has not left' };
  // Only this test's people (earlier tests leave a few accounts behind)
  const to = () => sentMail.map(m => m.to).filter(e => e.startsWith('mail.') || e === 'owner@example.com').sort();
  // Refused: unknown kinds, ids that do not match their kind, a bad project, signed-out callers
  assert.strictEqual((await report(fin, [{ ...gate, rule: 'NOT_A_RULE' }])).status, 400);
  assert.strictEqual((await report(fin, [{ ...gate, id: 'PAYMENT_OVERDUE:x' }])).status, 400);
  assert.strictEqual((await report(fin, [gate], '../x')).status, 400);
  assert.strictEqual((await new Client().call('POST', '/api/alerts/report', { project: 'MAILTEST', alerts: [gate] })).status, 401);
  // Off (a preview): nothing is sent or stored, so the live site still sends it later
  fakeMailer.mode = 'off';
  await report(fin, [gate, late]);
  fakeMailer.mode = 'on';
  assert.strictEqual(sentMail.length, 0);
  // Reported by anyone's page: Dispatch, Management and the admin get the high one, the medium one waits
  const first = await report(fin, [gate, late]);
  assert.strictEqual(first.status, 200);
  assert.deepStrictEqual(to(), ['mail.ceo@example.com', 'mail.disp@example.com', 'owner@example.com']);
  assert.match(sentMail[0].subject, /High alert: .*Mail Test Tower/);
  assert.ok(sentMail.every(m => m.html.includes('L-9 is booked')));
  // Reported again: nobody is emailed twice
  sentMail.length = 0;
  await report(disp, [gate, late]);
  assert.strictEqual(sentMail.length, 0);
  // A page cannot raise a kind to high, or send a message as HTML
  await report(fin, [gate, late, { id: 'PAYMENT_HOLD:x', rule: 'PAYMENT_HOLD', severity: 'HIGH', message: '<b>pay</b>' }]);
  assert.strictEqual(sentMail.length, 0);
  // The daily summary: only with the cron secret; each person's open alerts, minus what they marked seen
  assert.strictEqual((await new Client().call('GET', '/api/cron/digest')).status, 401);
  assert.strictEqual((await new Client().call('GET', '/api/cron/digest', undefined, { Authorization: 'Bearer wrong' })).status, 401);
  await disp.call('POST', '/api/me/alerts-seen', { id: 'NCA_CHANGED:L-8', seen: true });
  const cron = () => new Client().call('GET', '/api/cron/digest', undefined, { Authorization: `Bearer ${CRON_SECRET}` });
  assert.strictEqual((await cron()).status, 200);
  const byTo = e => sentMail.find(m => m.to === e);
  assert.ok(byTo('mail.disp@example.com').text.includes('L-9') && !byTo('mail.disp@example.com').text.includes('L-8'));
  assert.ok(byTo('mail.quiet@example.com').text.includes('L-8') && !byTo('mail.quiet@example.com').text.includes('L-9'));
  assert.ok(byTo('mail.fin@example.com').html.includes('&lt;b&gt;pay&lt;/b&gt;'));
  assert.ok(!byTo('mail.ceo@example.com').text.includes('L-8'));
  // Once a day only
  const count = sentMail.length;
  await cron();
  assert.strictEqual(sentMail.length, count);
  // A resolved alert drops off the open list
  sentMail.length = 0;
  await report(fin, []);
  assert.ok(!(await store.listOpenAlerts()).some(a => a.project === 'MAILTEST'));
  // The allow-list: people not on it are skipped and recorded, so removing the list sends no backlog
  fakeMailer.allowOnly = ['mail.disp@example.com'];
  await report(fin, [{ ...gate, id: 'ACCESSORY_SLA:L-10' }]);
  assert.deepStrictEqual(to(), ['mail.disp@example.com']);
  fakeMailer.allowOnly = [];
  await report(fin, [{ ...gate, id: 'ACCESSORY_SLA:L-10' }]);
  assert.deepStrictEqual(to(), ['mail.disp@example.com']);
  await report(fin, []);
  sentMail.length = 0;
  for (const c of [disp, fin, ceo, quiet]) await admin.call('DELETE', `/api/users/${c.id}`);
});

test('a password reset signs the person out and forces a new password', async () => {
  const u = await signedInUser('reset@example.com', ['BD']);
  await admin.call('PATCH', `/api/users/${u.id}`, { password: TEMP });
  assert.strictEqual((await u.call('GET', '/api/me')).status, 401);
  const c = new Client();
  const login = await c.call('POST', '/api/login', { email: 'reset@example.com', password: TEMP });
  assert.strictEqual(login.data.user.mustChangePassword, true);
  assert.strictEqual((await c.call('GET', '/api/state')).status, 403);
});

test('the main admin cannot be locked out', async () => {
  const me = (await admin.call('GET', '/api/me')).data.user;
  assert.strictEqual((await admin.call('PATCH', `/api/users/${me.id}`, { roles: ['BD'] })).status, 400);
  assert.strictEqual((await admin.call('PATCH', `/api/users/${me.id}`, { active: false })).status, 400);
  assert.strictEqual((await admin.call('DELETE', `/api/users/${me.id}`)).status, 400);
  const second = await signedInUser('second.admin@example.com', ['ADMIN']);
  assert.strictEqual((await second.call('DELETE', `/api/users/${me.id}`)).status, 400);
  assert.strictEqual((await second.call('PATCH', `/api/users/${me.id}`, { roles: ['BD'] })).status, 400);
  assert.strictEqual((await second.call('PATCH', `/api/users/${second.id}`, { roles: ['BD'] })).status, 400);
});

test('each department can only save its own data', async () => {
  const fin = await signedInUser('fin@example.com', ['FINANCE']);
  const res = await fin.call('PUT', '/api/state', { changes: {
    finance: { baseVersion: 0, data: { advanceCleared: true } },
    rules: { baseVersion: 0, data: { rules: { lorryCapacityM2: 1 } } },
    form_bd: { baseVersion: 0, data: { values: { 'bd-project-name': 'Hacked' } } },
    made_up: { baseVersion: 0, data: {} }
  } });
  assert.deepStrictEqual(res.data.saved, ['finance']);
  assert.deepStrictEqual(res.data.denied.sort(), ['form_bd', 'made_up', 'rules']);
  const state = await fin.call('GET', '/api/state');
  assert.ok(!state.data.sections.rules);
  assert.strictEqual(state.data.sections.finance.data.advanceCleared, true);
  await store.clearSections();
});

test('approvals cannot be faked by a non-admin', async () => {
  const bd = await signedInUser('bd.fake@example.com', ['BD']);
  // NCA revisions need no approval (see the NCA revisions test); a new one cannot wait for one
  const pending = await bd.call('PUT', '/api/state', { changes: { nca: { baseVersion: 0, data: { ncaVersions: [{ version: 1, date: '2026-10-15', qty: 999, status: 'PENDING', savedAt: Date.now() }] } } } });
  assert.match(pending.data.invalid[0].error, /counts as soon as it is saved/);

  const apr = await bd.call('PUT', '/api/state', { changes: { approvals: { baseVersion: 0, data: { approvals: [{ id: 1, type: 'EDIT', row: 'LIVE', field: 'pic', value: 'X', status: 'APPROVED' }] } } } });
  assert.deepStrictEqual(apr.data.saved, []);
  const bank = await bd.call('PUT', '/api/state', { changes: { bankLines: { baseVersion: 0, data: { bankLines: [{ id: 1, date: '2026-11-01', amount: 5, status: 'CONFIRMED', source: 'Mobile' }] } } } });
  assert.deepStrictEqual(bank.data.saved, []);
  const mobile = await bd.call('PUT', '/api/state', { changes: { bankLines: { baseVersion: 0, data: { bankLines: [{ id: 1, date: '2026-11-01', amount: 5, status: 'OPEN', source: 'Mobile' }] } } } });
  assert.deepStrictEqual(mobile.data.saved, ['bankLines']);
  await store.clearSections();
});

test('departments can keep adding their own entries after the first save', async () => {
  const bd = await signedInUser('bd.more@example.com', ['BD']);
  const first = { version: 1, date: '2026-10-15', qty: 850, status: 'APPROVED', savedAt: Date.now(), ref: 'A', reason: 'First' };
  const second = { version: 2, date: '2026-10-16', qty: 900, status: 'APPROVED', savedAt: Date.now(), ref: 'B', reason: 'Second' };
  assert.deepStrictEqual((await bd.call('PUT', '/api/state', { changes: { nca: { baseVersion: 0, data: { ncaVersions: [first] } } } })).data.saved, ['nca']);
  assert.deepStrictEqual((await bd.call('PUT', '/api/state', { changes: { nca: { baseVersion: 1, data: { ncaVersions: [first, second] } } } })).data.saved, ['nca']);

  const edit = { id: 1, type: 'EDIT', row: 'LIVE', field: 'pic', value: 'X', base: 'Y', before: 'Y', by: 'BD', when: 't', status: 'PENDING' };
  assert.deepStrictEqual((await bd.call('PUT', '/api/state', { changes: { approvals: { baseVersion: 0, data: { approvals: [edit] } } } })).data.saved, ['approvals']);
  assert.deepStrictEqual((await bd.call('PUT', '/api/state', { changes: { approvals: { baseVersion: 1, data: { approvals: [{ ...edit, id: 2, field: 'po' }, edit] } } } })).data.saved, ['approvals']);

  const line = { id: 1, date: '2026-11-01', ref: 'R1', amount: 5, desc: 'D', source: 'Mobile', status: 'OPEN' };
  assert.deepStrictEqual((await bd.call('PUT', '/api/state', { changes: { bankLines: { baseVersion: 0, data: { bankLines: [line] } } } })).data.saved, ['bankLines']);
  assert.deepStrictEqual((await bd.call('PUT', '/api/state', { changes: { bankLines: { baseVersion: 1, data: { bankLines: [{ ...line, id: 2 }, line] } } } })).data.saved, ['bankLines']);
  await store.clearSections();
});

test('harmful stored values are refused', async () => {
  const dispatch = await signedInUser('dis@example.com', ['DISPATCH']);
  const evil = "x');alert(1);//";
  const lorry = { id: evil, row: 'LIVE', date: '2026-11-19', m2: 5, cap: 450, status: 'Planned' };
  const res = await dispatch.call('PUT', '/api/state', { changes: { logistics: { baseVersion: 0, data: { lorries: [lorry] } } } });
  assert.deepStrictEqual(res.data.saved, []);
  assert.strictEqual(res.data.invalid.length, 1);
  const row = await dispatch.call('PUT', '/api/state', { changes: { logistics: { baseVersion: 0, data: { lorries: [{ ...lorry, id: 'LORRY-02', row: evil }] } } } });
  assert.deepStrictEqual(row.data.saved, []);
  const number = await dispatch.call('PUT', '/api/state', { changes: { referenceRows: { baseVersion: 0, data: { rows: { 'MY-26-0104': { shippedM2: 'lots', advStatus: 'x', readinessState: 'y' } } } } } });
  assert.deepStrictEqual(number.data.saved, []);
  const reminders = await dispatch.call('PUT', '/api/state', { changes: { reminders: { baseVersion: 0, data: { reminders: [{ id: evil, date: '2026-11-19', dept: 'BD', title: 'x' }] } } } });
  assert.deepStrictEqual(reminders.data.saved, []);
  assert.strictEqual((await dispatch.call('PUT', '/api/state', { changes: { logistics: null } })).data.invalid.length, 1);
});

test('two people editing the same data: the second is told, nothing is overwritten', async () => {
  const a = await signedInUser('des.a@example.com', ['DESIGN']);
  const b = await signedInUser('des.b@example.com', ['DESIGN']);
  assert.deepStrictEqual((await a.call('PUT', '/api/state', { changes: { items: { baseVersion: 0, data: { items: [] } } } })).data.saved, ['items']);
  const res = await b.call('PUT', '/api/state', { changes: { items: { baseVersion: 0, data: { items: [{ id: 2, row: 'LIVE', kind: 'HOLING', name: 'late', qtyReq: 1, qtyDone: 0, status: 'Ongoing' }] } } } });
  assert.deepStrictEqual(res.data.conflicts, ['items']);
  assert.deepStrictEqual(res.data.sections.items.data.items, []);
  await store.clearSections();
});

test('logs combine everyone\'s entries and record the real author', async () => {
  const a = await signedInUser('log.a@example.com', ['BD']);
  const b = await signedInUser('log.b@example.com', ['FINANCE']);
  await a.call('PUT', '/api/state', { changes: { activity: { data: { activity: [{ who: 'Someone Else', when: 't1', what: 'A did this' }] } } } });
  const res = await b.call('PUT', '/api/state', { changes: { activity: { data: { activity: [{ who: 'Forged', when: 't2', what: 'B did this' }] } } } });
  const entries = res.data.sections.activity.data.activity;
  assert.strictEqual(entries.length, 2);
  assert.strictEqual(entries.find(e => e.what === 'A did this').who, 'Test log.a@example.com');
  assert.strictEqual(entries.find(e => e.what === 'B did this').who, 'Test log.b@example.com');
  await a.call('PUT', '/api/state', { changes: { activity: { data: { activity: [{ who: 'x', when: 't1', what: 'A did this' }] } } } });
  assert.strictEqual((await a.call('GET', '/api/state')).data.sections.activity.data.activity.length, 2);
  const comment = await a.call('PUT', '/api/state', { changes: { comments: { data: { comments: { LIVE: [{ who: 'Forged', when: 't', text: 'hello' }] } } } } });
  assert.strictEqual(comment.data.sections.comments.data.comments.LIVE[0].who, 'Test log.a@example.com');
  await store.clearSections();
});

test('the department log keeps every change by department and day, and cannot be forged or edited', async () => {
  const bd = await signedInUser('dl.bd@example.com', ['BD']);
  const fin = await signedInUser('dl.fin@example.com', ['FINANCE']);
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const put = (c, activity) => c.call('PUT', '/api/state', { changes: { activity: { data: { activity } } } });
  const read = async c => (await c.call('GET', `/api/log?from=${today}&to=${today}`)).data.entries.filter(e => /^DL /.test(e.what));
  await put(bd, [{ id: 'dl2', who: 'Forged', when: '2020-01-01 00:00', dept: 'BD', project: 'Tower X', what: 'DL second' }, { id: 'dl1', who: 'Forged', when: '2020-01-01 00:00', dept: 'BD', project: 'Tower X', what: 'DL first' }]);
  // Sent again, it is still kept once; a department the person is not in becomes their own
  await put(bd, [{ id: 'dl1', who: 'x', when: '2020-01-01 00:00', dept: 'BD', project: 'Tower X', what: 'DL first' }]);
  await put(fin, [{ id: 'dl3', who: 'x', when: 'y', dept: 'BD', what: 'DL finance' }]);
  await put(admin, [{ id: 'dl4', who: 'x', when: 'y', dept: 'DISPATCH', what: 'DL admin on Dispatch' }, { id: 'dl5', who: 'x', when: 'y', dept: '', what: 'DL admin elsewhere' }]);
  let rows = await read(fin);
  assert.deepStrictEqual(rows.map(e => [e.what, e.dept]), [['DL admin on Dispatch', 'DISPATCH'], ['DL admin elsewhere', 'ADMIN'], ['DL finance', 'FINANCE'], ['DL second', 'BD'], ['DL first', 'BD']]);
  const first = rows.find(e => e.what === 'DL first');
  assert.strictEqual(first.who, 'Test dl.bd@example.com');
  assert.strictEqual(first.day, today);
  assert.strictEqual(first.project, 'Tower X');
  // An evidence entry is in the log too
  await fin.call('PUT', '/api/state', { changes: { updates: { data: { updates: [{ id: 'dl6', kind: 'NOTE', row: 'Tower Y', detail: 'checked', sourceType: 'Email', ref: 'E-1', source: 'Web', who: 'x', when: 'y' }] } } } });
  const all = (await fin.call('GET', `/api/log?from=${today}&to=${today}`)).data;
  assert.ok(all.entries.some(e => e.what === 'Note: checked (source: Email E-1)' && e.project === 'Tower Y'));
  assert.ok(all.first && all.first <= today);
  // The page's list keeps 500 entries, the log keeps all of them, also after the shared data is cleared
  await put(bd, Array.from({ length: 520 }, (_, i) => ({ id: `bulk${i}`, who: 'x', when: 'y', dept: 'BD', what: `DL bulk ${i}` })));
  assert.strictEqual((await bd.call('GET', '/api/state')).data.sections.activity.data.activity.length, 500);
  await store.clearSections();
  rows = await read(bd);
  assert.strictEqual(rows.filter(e => /^DL bulk/.test(e.what)).length, 520);
  // Only for people who are signed in, only for a real period, and read only
  assert.strictEqual((await new Client().call('GET', `/api/log?from=${today}&to=${today}`)).status, 401);
  for (const q of ['', '?from=2026-13-01&to=2026-13-02', '?from=2026-12-02&to=2026-12-01', '?from=2020-01-01&to=2026-12-01']) assert.strictEqual((await bd.call('GET', `/api/log${q}`)).status, 400);
  assert.strictEqual((await admin.call('DELETE', '/api/log')).status, 404);
});

test('entries from before the department log are brought in once, with only the departments that are certain', async () => {
  const old = fs.mkdtempSync(path.join(os.tmpdir(), 'shellflow-oldlog-'));
  const s = new FileStore(old);
  await s.createUser({ id: '1', name: 'Bea', email: 'b@example.com', roles: ['BD'] });
  await s.createUser({ id: '2', name: 'Two Hats', email: 't@example.com', roles: ['BD', 'FINANCE'] });
  await s.updateSections(() => ({ changes: { activity: { activity: [
    { who: 'Two Hats', when: '2026-12-02 10:00', what: 'Something' }, { who: 'Two Hats', when: '2026-12-01 23:30', what: 'Production: line 1 set to 5' },
    { who: 'Bea', when: '2026-11-30 09:00', what: 'Added project "A"' }, { who: 'Bea', when: 'no date', what: 'Skipped' }] } }, result: null }));
  const { importOld } = require('../server/change-log');
  await importOld(s);
  await importOld(s);
  const { rows, first } = await s.listLog('2026-11-01', '2026-12-31', 100);
  assert.deepStrictEqual(rows.map(r => [r.day, r.time, r.dept]), [['2026-12-02', '10:00', ''], ['2026-12-01', '23:30', 'PRODUCTION'], ['2026-11-30', '09:00', 'BD']]);
  assert.strictEqual(first, '2026-11-30');
  fs.rmSync(old, { recursive: true, force: true });
});

test('repeated wrong passwords lock the account for a while', async () => {
  await signedInUser('lock@example.com', ['BD']);
  const c = new Client();
  for (let i = 0; i < 10; i++) assert.strictEqual((await c.call('POST', '/api/login', { email: 'lock@example.com', password: 'wrong-password' })).status, 401);
  const locked = await c.call('POST', '/api/login', { email: 'lock@example.com', password: USER_NEW });
  assert.strictEqual(locked.status, 429);
});

test('requests from other sites are refused', async () => {
  assert.strictEqual((await admin.call('PUT', '/api/state', { changes: {} }, { Origin: 'https://evil.example' })).status, 403);
  const form = await fetch(`${base}/api/logout`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: admin.cookie }, body: 'a=1' });
  assert.strictEqual(form.status, 415);
});

test('only an admin can reset the shared data', async () => {
  const bd = await signedInUser('bd.reset@example.com', ['BD']);
  assert.strictEqual((await bd.call('DELETE', '/api/state')).status, 403);
  assert.strictEqual((await admin.call('DELETE', '/api/state')).status, 200);
});

test('security headers are sent, and the health check reveals nothing', async () => {
  const res = await fetch(`${base}/health`);
  assert.deepStrictEqual(await res.json(), { status: 'ok' });
  assert.ok(res.headers.get('content-security-policy').includes("frame-ancestors 'none'"));
  assert.strictEqual(res.headers.get('x-content-type-options'), 'nosniff');
  assert.strictEqual(res.headers.get('x-powered-by'), null);
});

test('MR11 line tracking: each department keeps its own figures per line, and nobody else can', async () => {
  const production = await signedInUser('production.lines@example.com', ['PRODUCTION']);
  const finance = await signedInUser('finance.track@example.com', ['FINANCE']);
  const base = ((await production.call('GET', '/api/state/versions')).data.versions || {}).lineProduction || 0;
  const data = { lineProduction: { L1: { processedM2: 450, producedM2: 450, producedDate: '2026-11-14' }, L2: { producedM2: null } } };
  assert.deepStrictEqual((await finance.call('PUT', '/api/state', { changes: { lineProduction: { baseVersion: base, data } } })).data.denied, ['lineProduction']);
  assert.deepStrictEqual((await production.call('PUT', '/api/state', { changes: { lineProduction: { baseVersion: base, data } } })).data.saved, ['lineProduction']);
  for (const wrong of [{ 'L1': { producedM2: -1 } }, { 'bad id!': { producedM2: 1 } }, { L1: { producedM2: 'x'.repeat(41) } }]) {
    const res = await production.call('PUT', '/api/state', { changes: { lineProduction: { baseVersion: base + 1, data: { lineProduction: wrong } } } });
    assert.ok((res.data.invalid || []).some(x => x.section === 'lineProduction'), JSON.stringify(wrong));
  }
  const state = await production.call('GET', '/api/state');
  assert.strictEqual(state.data.sections.lineProduction.data.lineProduction.L1.producedM2, 450);
});

test('projects: each project keeps its own data, with the same department rules', async () => {
  const bd = await signedInUser('bd.projects@example.com', ['BD']);
  const finance = await signedInUser('finance.projects@example.com', ['FINANCE']);
  // BD adds a project to the list and saves its lines; Finance cannot do either
  const list = { projects: [{ id: 'P1', name: 'First', createdAt: '' }, { id: 'P2', name: 'Second', createdAt: '2026-11-18' }] };
  assert.deepStrictEqual((await finance.call('PUT', '/api/state', { changes: { projects: { baseVersion: 0, data: list } } })).data.denied, ['projects']);
  assert.deepStrictEqual((await bd.call('PUT', '/api/state', { changes: { projects: { baseVersion: 0, data: list } } })).data.saved, ['projects']);
  const lines = { mr11Lines: [{ id: 'L1', stream: 'Stream 1', blocks: 'Tower B', formwork: 'MIVAN/MONOLITIC FORMWORK', product: 'MFE New', m2: 1200 }] };
  assert.deepStrictEqual((await finance.call('PUT', '/api/state', { changes: { 'lines@P2': { baseVersion: 0, data: lines } } })).data.denied, ['lines@P2']);
  assert.deepStrictEqual((await bd.call('PUT', '/api/state', { changes: { 'lines@P2': { baseVersion: 0, data: lines } } })).data.saved, ['lines@P2']);
  // A new project's first NCA comes with the project; a later revision counts as soon as BD saves it
  const nca = { ncaVersions: [{ version: 1, ref: 'NCA v1', date: '2026-11-18', qty: 1200, reason: 'Start', status: 'APPROVED' }] };
  assert.deepStrictEqual((await bd.call('PUT', '/api/state', { changes: { 'nca@P2': { baseVersion: 0, data: nca } } })).data.saved, ['nca@P2']);
  const more = { ncaVersions: [...nca.ncaVersions, { version: 2, ref: 'NCA v2', date: '2026-11-18', qty: 1300, reason: 'More', status: 'APPROVED', savedAt: Date.now() }] };
  assert.deepStrictEqual((await bd.call('PUT', '/api/state', { changes: { 'nca@P2': { baseVersion: 1, data: more } } })).data.saved, ['nca@P2']);
  // Finance keeps its own figures for that project; unknown sections are refused
  assert.deepStrictEqual((await finance.call('PUT', '/api/state', { changes: { 'lineFinance@P2': { baseVersion: 0, data: { lineFinance: { L1: { advancePaid: true } } } } } })).data.saved, ['lineFinance@P2']);
  assert.deepStrictEqual((await bd.call('PUT', '/api/state', { changes: { 'nonsense@P2': { baseVersion: 0, data: {} } } })).data.denied, ['nonsense@P2']);
  // The first project's own sections are untouched
  const state = await bd.call('GET', '/api/state');
  assert.strictEqual(state.data.sections['lines@P2'].data.mr11Lines[0].m2, 1200);
  assert.notStrictEqual((state.data.sections.lines?.data?.mr11Lines || [])[0]?.m2, 1200);
});

test('the page goes out compressed, and its scripts need no eval and no style or icon CDN', async () => {
  const res = await fetch(`${base}/`, { headers: { 'accept-encoding': 'gzip' } });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.headers.get('content-encoding'), 'gzip');
  const csp = res.headers.get('content-security-policy');
  assert.ok(!csp.includes("'unsafe-eval'"), csp);
  assert.ok(!csp.includes('cdn.tailwindcss.com') && !csp.includes('unpkg.com'), csp);
  const page = await res.text();
  assert.ok(!page.includes('cdn.tailwindcss.com') && !page.includes('unpkg.com/lucide'), 'the page still loads a CDN script');
});

test('on Vercel with a database, the session key comes from the database secret', async () => {
  const url = 'postgres://user:pass@example.invalid:6543/db';
  assert.doesNotThrow(() => createApp({ store, env: { NODE_ENV: 'production', VERCEL: '1', DATABASE_URL: url } }));
  assert.throws(() => createApp({ store, env: { NODE_ENV: 'production' } }), /JWT_SECRET must be set/);
});

test('production refuses to start without a real secret or first admin', async () => {
  assert.throws(() => createApp({ store, env: { NODE_ENV: 'production' } }), /JWT_SECRET must be set/);
  assert.throws(() => createApp({ store, env: { JWT_SECRET: 'too-short' } }), /at least 32/);
  assert.throws(() => createApp({ store, env: { VERCEL: '1', JWT_SECRET: crypto.randomBytes(32).toString('hex') } , }) && createApp({ env: { VERCEL: '1', JWT_SECRET: crypto.randomBytes(32).toString('hex') } }), /DATABASE_URL must be set/);
});

// Starts a second, separate server with its own settings and store
async function startOther(env) {
  const own = fs.mkdtempSync(path.join(os.tmpdir(), 'shellflow-other-'));
  const app = createApp({ store: new FileStore(own), loginLimit: 1000, env: { JWT_SECRET: crypto.randomBytes(32).toString('hex'), ADMIN_EMAIL: 'main@example.com', ADMIN_PASSWORD: crypto.randomBytes(12).toString('base64url'), ...env } });
  await app.locals.ready();
  const srv = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const url = `http://127.0.0.1:${srv.address().port}`;
  return { url, close: async () => { await new Promise(r => srv.close(r)); fs.rmSync(own, { recursive: true, force: true }); } };
}
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('demo quick login is off unless switched on, and never in production', async () => {
  assert.strictEqual((await new Client().call('POST', '/api/demo-login', {})).status, 404);
  assert.doesNotMatch(await (await fetch(`${base}/config.js`)).text(), /SHELLFLOW_DEMO_LOGIN/);

  const prod = await startOther({ NODE_ENV: 'production', DEMO_QUICK_LOGIN: 'true' });
  try {
    assert.strictEqual((await post(`${prod.url}/api/demo-login`, {})).status, 404);
    assert.doesNotMatch(await (await fetch(`${prod.url}/config.js`)).text(), /SHELLFLOW_DEMO_LOGIN/);
  } finally { await prod.close(); }

  const demo = await startOther({ DEMO_QUICK_LOGIN: 'true' });
  try {
    assert.match(await (await fetch(`${demo.url}/config.js`)).text(), /SHELLFLOW_DEMO_LOGIN = true/);
    const res = await post(`${demo.url}/api/demo-login`, {});
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.strictEqual(data.user.email, 'main@example.com');
    assert.deepStrictEqual(data.user.roles, ['ADMIN']);
    assert.ok(!('passwordHash' in data.user));
    assert.match(res.headers.get('set-cookie') || '', /HttpOnly/i);
    // Each department has its own quick login, with that one role
    const fin = await (await post(`${demo.url}/api/demo-login`, { role: 'FINANCE' })).json();
    assert.deepStrictEqual(fin.user.roles, ['FINANCE']);
    assert.strictEqual((await post(`${demo.url}/api/demo-login`, { role: 'NOBODY' })).status, 400);
  } finally { await demo.close(); }

  // A live demonstration can open quick login to everyone until a date, even in production
  const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const live = await startOther({ NODE_ENV: 'production', DEMO_QUICK_LOGIN_PUBLIC_UNTIL: day(7) });
  try {
    assert.match(await (await fetch(`${live.url}/config.js`)).text(), /SHELLFLOW_DEMO_LOGIN = true/);
    const res = await post(`${live.url}/api/demo-login`, { role: 'DESIGN' });
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual((await res.json()).user.roles, ['DESIGN']);
  } finally { await live.close(); }
  for (const until of [day(-1), day(90)]) {
    const off = await startOther({ NODE_ENV: 'production', DEMO_QUICK_LOGIN_PUBLIC_UNTIL: until });
    try {
      assert.strictEqual((await post(`${off.url}/api/demo-login`, {})).status, 404, until);
      assert.doesNotMatch(await (await fetch(`${off.url}/config.js`)).text(), /SHELLFLOW_DEMO_LOGIN/);
    } finally { await off.close(); }
  }
});

test('NCA revisions: count when saved, can be fixed for 10 minutes, then are locked', async () => {
  const bd = await signedInUser('bd.nca@example.com', ['BD']);
  const finance = await signedInUser('finance.nca@example.com', ['FINANCE']);
  const key = 'nca@PNCA1';
  const put = (c, ncaVersions) => c.call('GET', '/api/state/versions').then(v => c.call('PUT', '/api/state', { changes: { [key]: { baseVersion: v.data.versions[key] || 0, data: { ncaVersions } } } }));
  const saved = res => assert.deepStrictEqual(res.data.saved, [key], JSON.stringify(res.data));
  const refused = (res, why) => assert.ok((res.data.invalid || []).some(x => x.section === key && why.test(x.error)), JSON.stringify(res.data));
  const MIN = 60 * 1000;
  const v1 = { version: 1, ref: 'NCA v1', date: '2026-11-18', qty: 1000, reason: 'Contract NCA', status: 'APPROVED' };
  const v2 = { version: 2, ref: 'NCA-REV-2', date: '2026-11-20', qty: 1200, reason: 'Client added a block', status: 'APPROVED', savedAt: Date.now(), by: 'BD' };
  saved(await put(bd, [v1]));
  // Only BD (and administrators) keep NCA revisions
  assert.deepStrictEqual((await put(finance, [v1, v2])).data.denied, [key]);
  // A new revision counts at once; one waiting for approval is refused
  refused(await put(bd, [v1, { ...v2, status: 'PENDING' }]), /counts as soon as it is saved/);
  refused(await put(bd, [v1, { ...v2, savedAt: Date.now() + 30 * MIN }]), /clock/);
  saved(await put(bd, [v1, v2]));
  // Within 10 minutes: its reference, date, quantity and reason can be fixed, nothing else
  const fixed = { ...v2, qty: 1250, reason: 'Client added a block (typo fixed)' };
  saved(await put(bd, [v1, fixed]));
  refused(await put(bd, [v1, { ...fixed, savedAt: Date.now() + MIN }]), /Only the reference, date, quantity and reason/);
  // Revisions saved before this change have no save time, so they are locked
  refused(await put(bd, [{ ...v1, qty: 1 }, fixed]), /locked/);
  // Only the newest can be deleted
  const v3 = { ...v2, version: 3, ref: 'NCA-REV-3', qty: 1300, savedAt: Date.now() };
  saved(await put(bd, [v1, fixed, v3]));
  refused(await put(bd, [v1, v3]), /Only the newest/);
  saved(await put(bd, [v1, fixed]));
  // After 10 minutes the revision is locked: no edit, no delete; a new revision is the way
  const old = { ...v2, version: 3, ref: 'NCA-REV-3', savedAt: Date.now() - 12 * MIN };
  saved(await put(bd, [v1, fixed, old]));
  refused(await put(bd, [v1, fixed, { ...old, qty: 5 }]), /locked/);
  refused(await put(bd, [v1, fixed]), /locked/);
  saved(await put(bd, [v1, fixed, old, { ...v2, version: 4, ref: 'NCA-REV-4', qty: 1400, savedAt: Date.now() }]));
  const state = await bd.call('GET', '/api/state');
  assert.deepStrictEqual(state.data.sections[key].data.ncaVersions.map(v => [v.version, v.qty]), [[1, 1000], [2, 1250], [3, 1200], [4, 1400]]);
});

test('LME cash price: only administrators key it in, and a bad price is refused', async () => {
  const bd = await signedInUser('bd.lme@example.com', ['BD']);
  const boss = await signedInUser('admin.lme@example.com', ['ADMIN']);
  const put = (c, data) => c.call('GET', '/api/state/versions').then(v => c.call('PUT', '/api/state', { changes: { rules: { baseVersion: v.data.versions.rules || 0, data } } }));
  const good = { value: 2650.5, prev: 2600, date: '2026-12-02', by: 'Test admin' };
  // BD and every other department can read it but not change it
  assert.deepStrictEqual((await put(bd, { lmeCash: good })).data.denied, ['rules']);
  assert.deepStrictEqual((await put(boss, { lmeCash: good })).data.saved, ['rules']);
  for (const wrong of [{ value: 0 }, { value: -5 }, { value: '2650' }, { date: '02/12/2026' }, { date: undefined }, { prev: 'x' }]) {
    const res = await put(boss, { lmeCash: { ...good, ...wrong } });
    assert.ok((res.data.invalid || []).some(x => x.section === 'rules'), JSON.stringify(wrong));
  }
  const state = await bd.call('GET', '/api/state');
  assert.deepStrictEqual(state.data.sections.rules.data.lmeCash, good);
  await store.clearSections();
});

test('LME cash price read automatically: the table is parsed, and a price keyed in for the same day or later stays', async () => {
  const html = '<table><tr><th>date</th><th>cash</th><th>3-month</th></tr><tr><td>22. December 2026</td><td>2,780.00</td><td>2,695.50</td><td>1</td></tr>'
    + '<tr><td>21. December 2026</td><td>2,895.00</td><td>2,702.00</td><td>1</td></tr></table>';
  assert.deepStrictEqual(parseWestmetall(html), { cash: 2780, prev: 2895, date: '2026-12-22' });
  assert.throws(() => parseWestmetall('<html>maintenance</html>'), /no LME/);
  const read = { cash: 2780, prev: 2895, date: '2026-12-22' };
  const keyed = { value: 2800, prev: 2780, date: '2026-12-23', by: 'Test admin' };
  // Newer than what is stored: replaced, marked as read automatically
  assert.deepStrictEqual(mergeLme({ value: 2600, date: '2026-12-02', by: 'Test admin' }, read, '2026-12-23'), { value: 2780, prev: 2895, date: '2026-12-22', by: 'LME official price (Westmetall)', auto: true, checked: '2026-12-23' });
  assert.strictEqual(mergeLme(undefined, read, '2026-12-23').value, 2780);
  // An administrator's price for a later day stays; only the check is noted, once a day
  assert.deepStrictEqual(mergeLme(keyed, read, '2026-12-23'), { ...keyed, checked: '2026-12-23' });
  assert.strictEqual(mergeLme({ ...keyed, checked: '2026-12-23' }, read, '2026-12-23'), null);
  assert.strictEqual(mergeLme(keyed, { cash: 0, date: '2026-12-22' }, '2026-12-23'), null);
  // An override (typed over the LME price of 22 Dec) stays against that day's reading, and gives way to a newer one
  const over = { value: 2750, prev: 2780, date: '2026-12-23', by: 'Test admin', basis: '2026-12-22' };
  assert.deepStrictEqual(mergeLme(over, read, '2026-12-23'), { ...over, checked: '2026-12-23' });
  assert.strictEqual(mergeLme(over, { cash: 2790, prev: 2780, date: '2026-12-23' }, '2026-12-24').value, 2790);

  const bd = await signedInUser('bd.lmeauto@example.com', ['BD']);
  const boss = await signedInUser('admin.lmeauto@example.com', ['ADMIN']);
  const put = (c, data) => c.call('GET', '/api/state/versions').then(v => c.call('PUT', '/api/state', { changes: { rules: { baseVersion: v.data.versions.rules || 0, data } } }));
  const stored = async () => (await bd.call('GET', '/api/state')).data.sections.rules.data.lmeCash;
  assert.strictEqual((await new Client().call('POST', '/api/lme/refresh', {})).status, 401);
  // An older keyed-in price is replaced by the reading, for everyone; any signed-in page may ask
  assert.deepStrictEqual((await put(boss, { lmeCash: { value: 2600, date: '2026-12-02', by: 'Test admin' } })).data.saved, ['rules']);
  const first = await bd.call('POST', '/api/lme/refresh', {});
  assert.strictEqual(first.status, 200);
  assert.strictEqual(first.data.changed, true);
  const now = await stored();
  assert.deepStrictEqual([now.value, now.prev, now.date, now.auto], [2780, 2895, '2026-12-22', true]);
  assert.match(now.checked, /^\d{4}-\d{2}-\d{2}$/);
  assert.strictEqual((await bd.call('POST', '/api/lme/refresh', {})).data.changed, false);
  // The automatic price can be saved back unchanged with the rules, and an administrator can still key one in
  assert.deepStrictEqual((await put(boss, { lmeCash: now })).data.saved, ['rules']);
  assert.ok(((await put(boss, { lmeCash: { ...now, auto: 'yes' } })).data.invalid || []).some(x => x.section === 'rules'));
  assert.ok(((await put(boss, { lmeCash: { ...now, checked: 'today' } })).data.invalid || []).some(x => x.section === 'rules'));
  assert.deepStrictEqual((await put(boss, { lmeCash: { value: 2810, prev: 2780, date: '2099-01-01', by: 'Test admin' } })).data.saved, ['rules']);
  await boss.call('POST', '/api/lme/refresh', {});
  const kept = await stored();
  assert.deepStrictEqual([kept.value, kept.by, kept.auto], [2810, 'Test admin', undefined]);
  // Revert puts the LME price back; only an administrator may
  assert.ok(((await put(boss, { lmeCash: { ...kept, basis: '22/12/2026' } })).data.invalid || []).some(x => x.section === 'rules'));
  assert.strictEqual((await bd.call('POST', '/api/lme/refresh', { revert: true })).status, 403);
  assert.strictEqual((await stored()).value, 2810);
  const back = await boss.call('POST', '/api/lme/refresh', { revert: true });
  assert.deepStrictEqual([back.status, back.data.changed], [200, true]);
  const reverted = await stored();
  assert.deepStrictEqual([reverted.value, reverted.auto, reverted.date], [2780, true, '2026-12-22']);
  await store.clearSections();
});

test('pricing by product type and props per line: saved with the lines by BD, and bad figures are refused', async () => {
  const bd = await signedInUser('bd.types@example.com', ['BD']);
  const design = await signedInUser('design.types@example.com', ['DESIGN']);
  const key = 'lines@PTYPE1';
  const put = (c, data) => c.call('GET', '/api/state/versions').then(v => c.call('PUT', '/api/state', { changes: { [key]: { baseVersion: v.data.versions[key] || 0, data } } }));
  const mr11Lines = [{ id: 'L1', stream: 'Stream 1', blocks: '', formwork: 'MIVAN/MONOLITIC FORMWORK', product: 'MFE New', m2: 600, props: true, propsRate: 12.5 }, { id: 'L2', stream: 'Stream 2', blocks: '', formwork: 'MIVAN/MONOLITIC FORMWORK', product: 'MFE Used (Refurbished)', m2: 400, props: false, propsRate: 0, price: null, needsPrice: true }];
  const typePricing = {
    'MFE New': { lmeMode: 'Variable', lmeBase: 2600, freezeAdj: 0, aluminium: 1.5, freight: 6.545 },
    'MFE Used (Refurbished)': { lmeMode: 'Fixed', lmeBase: null, freezeAdj: 0, aluminium: 0, freight: 4, lmeDate: '2026-12-23' }
  };
  assert.deepStrictEqual((await put(design, { mr11Lines, typePricing })).data.denied, [key]);
  assert.deepStrictEqual((await put(bd, { mr11Lines, typePricing })).data.saved, [key]);
  for (const wrong of [{ lmeMode: 'Floating' }, { lmeBase: -1 }, { aluminium: '1.5' }, { freight: undefined }, { freezeAdj: 1e9 }, { lmeDate: '23/12/2026' }, { lmeDate: 20261223 }]) {
    const res = await put(bd, { mr11Lines, typePricing: { ...typePricing, 'MFE New': { ...typePricing['MFE New'], ...wrong } } });
    assert.ok((res.data.invalid || []).some(x => x.section === key), JSON.stringify(wrong));
  }
  assert.ok(((await put(bd, { mr11Lines, typePricing: [] })).data.invalid || []).some(x => x.section === key));
  // Each line's props: supplied or not, and a rate from 0 up
  for (const wrong of [{ props: 'yes' }, { propsRate: -1 }, { propsRate: '12' }, { needsPrice: 'yes' }]) {
    const res = await put(bd, { mr11Lines: [{ ...mr11Lines[0], ...wrong }, mr11Lines[1]], typePricing });
    assert.ok((res.data.invalid || []).some(x => x.section === key), JSON.stringify(wrong));
  }
  const state = await bd.call('GET', '/api/state');
  assert.deepStrictEqual(state.data.sections[key].data.typePricing, typePricing);
  assert.deepStrictEqual(state.data.sections[key].data.mr11Lines.map(l => [l.props, l.propsRate]), [[true, 12.5], [false, 0]]);
});

test('MR11 lines: only BD and administrators may change them, and bad lines are refused', async () => {
  const bd = await signedInUser('bd.lines@example.com', ['BD']);
  const finance = await signedInUser('finance.lines@example.com', ['FINANCE']);
  const versions = (await bd.call('GET', '/api/state/versions')).data.versions || {};
  const base = versions.lines || 0;
  const good = { mr11Lines: [{ id: 'L1', stream: 'Stream 1', blocks: 'Block A', formwork: 'MIVAN/MONOLITIC FORMWORK', product: 'MFE New', m2: 600, price: null, terms: '' }, { id: 'L2', stream: 'Stream 2', blocks: 'Core', formwork: 'QUICK DECK / LIGHTDECK', product: 'MFE New', m2: 250, price: 132.5, terms: '30% Advance / 70% CAD' }] };
  assert.deepStrictEqual((await finance.call('PUT', '/api/state', { changes: { lines: { baseVersion: base, data: good } } })).data.denied, ['lines']);
  assert.deepStrictEqual((await bd.call('PUT', '/api/state', { changes: { lines: { baseVersion: base, data: good } } })).data.saved, ['lines']);
  const bad = await bd.call('PUT', '/api/state', { changes: { lines: { baseVersion: base + 1, data: { mr11Lines: [{ id: 'L1', stream: 'Stream 1', m2: -5 }] } } } });
  assert.ok((bad.data.invalid || []).some(x => x.section === 'lines'), JSON.stringify(bad.data));
  // A line's own price must be a number from 0 up, and its terms short text
  for (const wrong of [{ price: -1 }, { price: '150' }, { terms: 'x'.repeat(81) }]) {
    const res = await bd.call('PUT', '/api/state', { changes: { lines: { baseVersion: base + 1, data: { mr11Lines: [{ ...good.mr11Lines[1], ...wrong }] } } } });
    assert.ok((res.data.invalid || []).some(x => x.section === 'lines'), JSON.stringify(wrong));
  }
  const state = await bd.call('GET', '/api/state');
  assert.strictEqual(state.data.sections.lines.data.mr11Lines.length, 2);
  assert.strictEqual(state.data.sections.lines.data.mr11Lines[1].price, 132.5);
  assert.strictEqual(state.data.sections.lines.data.mr11Lines[1].terms, '30% Advance / 70% CAD');
});

test('Lost projects: BD and administrators may mark and revive them, and bad records are refused', async () => {
  const bd = await signedInUser('bd.lost@example.com', ['BD']);
  const boss = await signedInUser('admin.lost@example.com', ['ADMIN']);
  const design = await signedInUser('design.lost@example.com', ['DESIGN']);
  const projects = [{ id: 'P1', name: 'Skyline Tower Phase 2', createdAt: '' }, { id: 'PX1', name: 'Harbour Point', createdAt: '2026-11-20' }];
  const lostRec = { before: 'Confirmed', date: '2026-11-30', remark: 'Client chose another supplier', by: 'BD demo', name: 'Harbour Point', projectNo: '260012', ncaM2: 1200, value: 211476 };
  const put = (c, data) => c.call('GET', '/api/state/versions').then(v => c.call('PUT', '/api/state', { changes: { projects: { baseVersion: v.data.versions.projects || 0, data } } }));
  // Other departments cannot mark a project lost
  assert.deepStrictEqual((await put(design, { projects, lost: { PX1: lostRec } })).data.denied, ['projects']);
  // BD marks it lost
  assert.deepStrictEqual((await put(bd, { projects, lost: { PX1: lostRec } })).data.saved, ['projects']);
  let state = await bd.call('GET', '/api/state');
  assert.deepStrictEqual(state.data.sections.projects.data.lost.PX1, lostRec);
  // Bad records are refused: unknown status, no remark, bad date, negative figures, a bad id
  for (const [id, wrong] of [['PX1', { before: 'Lost' }], ['PX1', { remark: '  ' }], ['PX1', { date: '30/11/2026' }], ['PX1', { ncaM2: -1 }], ['PX1', { value: '211476' }], ['bad id!', {}]]) {
    const res = await put(bd, { projects, lost: { [id]: { ...lostRec, ...wrong } } });
    assert.ok((res.data.invalid || []).some(x => x.section === 'projects'), JSON.stringify(wrong));
  }
  assert.ok(((await put(bd, { projects, lost: [lostRec] })).data.invalid || []).some(x => x.section === 'projects'));
  // An administrator revives it: the record goes, the project list stays
  assert.deepStrictEqual((await put(boss, { projects, lost: {} })).data.saved, ['projects']);
  state = await bd.call('GET', '/api/state');
  assert.deepStrictEqual(state.data.sections.projects.data.lost, {});
  assert.strictEqual(state.data.sections.projects.data.projects.length, 2);
});

test('Completed projects and the recycle bin: administrators only, and deleting for good removes the project', async () => {
  const bd = await signedInUser('bd.bin@example.com', ['BD']);
  const boss = await signedInUser('admin.bin@example.com', ['ADMIN']);
  const projects = [{ id: 'P1', name: 'Skyline Tower Phase 2', createdAt: '' }, { id: 'PB1', name: 'Bay View', createdAt: '2026-12-01' }, { id: 'PB2', name: 'Hill Crest', createdAt: '2026-12-02' }];
  const rec = { date: '2026-12-18', by: 'Admin', name: 'Bay View', projectNo: '260020', ncaM2: 800, value: 120000 };
  const put = (c, data) => c.call('GET', '/api/state/versions').then(v => c.call('PUT', '/api/state', { changes: { projects: { baseVersion: v.data.versions.projects || 0, data } } }));
  assert.deepStrictEqual((await put(bd, { projects, lost: {} })).data.saved, ['projects']);
  // BD keeps the project list but cannot delete or complete a project
  assert.ok(((await put(bd, { projects, lost: {}, deleted: { PB1: rec } })).data.invalid || []).some(x => x.section === 'projects'));
  assert.ok(((await put(bd, { projects, lost: {}, completed: { PB1: rec } })).data.invalid || []).some(x => x.section === 'projects'));
  // An administrator completes one and deletes another; bad records are refused
  assert.deepStrictEqual((await put(boss, { projects, lost: {}, completed: { PB2: { ...rec, name: 'Hill Crest' } }, deleted: { PB1: rec } })).data.saved, ['projects']);
  for (const wrong of [{ date: '18/12/2026' }, { ncaM2: -1 }, { value: '1' }]) {
    assert.ok(((await put(boss, { projects, lost: {}, deleted: { PB1: { ...rec, ...wrong } } })).data.invalid || []).some(x => x.section === 'projects'), JSON.stringify(wrong));
  }
  assert.ok(((await put(boss, { projects, lost: {}, deleted: { PB1: rec }, completed: { PB1: rec } })).data.invalid || []).some(x => x.section === 'projects'));
  // BD's later saves keep the administrator's lists as they are
  let data = (await bd.call('GET', '/api/state')).data.sections.projects.data;
  assert.deepStrictEqual((await put(bd, data)).data.saved, ['projects']);
  // The project's own data, to be removed when it is deleted for good
  assert.deepStrictEqual((await boss.call('PUT', '/api/state', { changes: { 'form_bd@PB1': { baseVersion: 0, data: { values: { 'bd-project-name': 'Bay View' } } } } })).data.saved, ['form_bd@PB1']);
  // Only an administrator deletes for good, and only a project in the recycle bin
  assert.strictEqual((await bd.call('POST', '/api/projects/PB1/purge', {})).status, 403);
  assert.strictEqual((await boss.call('POST', '/api/projects/PB2/purge', {})).status, 400);
  const res = await boss.call('POST', '/api/projects/PB1/purge', {});
  assert.strictEqual(res.status, 200);
  const state = (await boss.call('GET', '/api/state')).data.sections;
  assert.strictEqual(state['form_bd@PB1'], undefined);
  data = state.projects.data;
  assert.deepStrictEqual(data.purged, ['PB1']);
  assert.deepStrictEqual(data.deleted, {});
  assert.ok(!data.projects.some(p => p.id === 'PB1'));
  assert.ok(data.completed.PB2);
  // Nobody changes the deleted-for-good list by saving
  assert.ok(((await put(boss, { ...data, purged: [] })).data.invalid || []).some(x => x.section === 'projects'));
});

test('Streams: only Design and administrators break MR11 lines down, and bad breakdowns are refused', async () => {
  const sp = await signedInUser('design.streams@example.com', ['DESIGN']);
  const shell = await signedInUser('shellplan.streams@example.com', ['SHELLPLAN']);
  const bd = await signedInUser('bd.streams@example.com', ['BD']);
  const versions = (await sp.call('GET', '/api/state/versions')).data.versions || {};
  const base = versions.streams || 0;
  const good = { streamPlan: { names: ['Stream 1', 'Stream 2'], split: { L1: [{ id: 'L1', stream: 'Stream 1', m2: 300 }, { id: 'L1-2', stream: 'Stream 2', m2: 200 }] } } };
  assert.deepStrictEqual((await bd.call('PUT', '/api/state', { changes: { streams: { baseVersion: base, data: good } } })).data.denied, ['streams']);
  assert.deepStrictEqual((await shell.call('PUT', '/api/state', { changes: { streams: { baseVersion: base, data: good } } })).data.denied, ['streams']);
  assert.deepStrictEqual((await sp.call('PUT', '/api/state', { changes: { streams: { baseVersion: base, data: good } } })).data.saved, ['streams']);
  const piece = good.streamPlan.split.L1[1];
  for (const wrong of [{ m2: -1 }, { m2: '200' }, { stream: '' }, { id: 'L1' }, { id: 'bad id!' }]) {
    const data = { streamPlan: { names: [], split: { L1: [good.streamPlan.split.L1[0], { ...piece, ...wrong }] } } };
    const res = await sp.call('PUT', '/api/state', { changes: { streams: { baseVersion: base + 1, data } } });
    assert.ok((res.data.invalid || []).some(x => x.section === 'streams'), JSON.stringify(wrong));
  }
  const state = await sp.call('GET', '/api/state');
  assert.strictEqual(state.data.sections.streams.data.streamPlan.split.L1[1].m2, 200);
  // Since 18 Dec 2026 a piece is a building type of the line (the stream comes from its tower)
  const typed = { streamPlan: { names: [], split: { L1: [{ id: 'L1', type: 'Typical floor', m2: 300 }, { id: 'L1-2', type: 'Floor 10-20', m2: 150 }] } } };
  assert.deepStrictEqual((await sp.call('PUT', '/api/state', { changes: { streams: { baseVersion: base + 1, data: typed } } })).data.saved, ['streams']);
  for (const wrong of [{ type: 'x'.repeat(81) }, { type: 5 }]) {
    const data = { streamPlan: { names: [], split: { L1: [typed.streamPlan.split.L1[0], { id: 'L1-2', m2: 10, ...wrong }] } } };
    const res = await sp.call('PUT', '/api/state', { changes: { streams: { baseVersion: base + 2, data } } });
    assert.ok((res.data.invalid || []).some(x => x.section === 'streams'), JSON.stringify(wrong));
  }
  const after = await sp.call('GET', '/api/state');
  assert.strictEqual(after.data.sections.streams.data.streamPlan.split.L1[1].type, 'Floor 10-20');
});

test('NCA: Shell Plan logs the actual NCA, and the first save of a never-saved NCA sets its history', async () => {
  const sp = await signedInUser('shellplan.nca@example.com', ['SHELLPLAN']);
  const finance = await signedInUser('finance.ncalog@example.com', ['FINANCE']);
  const v1 = { version: 1, ref: 'NCA v1', date: '2026-11-18', qty: 850, reason: 'Original BD figure', status: 'APPROVED' };
  const v2 = { version: 2, ref: 'NCA-REV-2', date: '2026-11-20', qty: 950, reason: 'Shell Plan: line 1 split', status: 'APPROVED', savedAt: Date.now(), by: 'Shell Plan', auto: true };
  assert.deepStrictEqual((await finance.call('PUT', '/api/state', { changes: { 'nca@P7': { baseVersion: 0, data: { ncaVersions: [v1, v2] } } } })).data.denied, ['nca@P7']);
  assert.deepStrictEqual((await sp.call('PUT', '/api/state', { changes: { 'nca@P7': { baseVersion: 0, data: { ncaVersions: [v1, v2] } } } })).data.saved, ['nca@P7']);
  // Within 10 minutes the same revision can take the next figure
  const v2b = { ...v2, qty: 975 };
  assert.deepStrictEqual((await sp.call('PUT', '/api/state', { changes: { 'nca@P7': { baseVersion: 1, data: { ncaVersions: [v1, v2b] } } } })).data.saved, ['nca@P7']);
});

test('documents: each department attaches and removes only its own, and only safe files of up to 3 MB', async () => {
  const finance = await signedInUser('finance.files@example.com', ['FINANCE']);
  const bd = await signedInUser('bd.files@example.com', ['BD']);
  const pdf = Buffer.from('%PDF-1.4 slip').toString('base64');
  const up = await finance.call('POST', '/api/files', { project: 'P1', dept: 'FINANCE', kind: 'payment', name: 'slip.pdf', data: pdf });
  assert.strictEqual(up.status, 200);
  assert.match(up.data.file.id, /^f-[a-f0-9]{24}$/);
  assert.strictEqual((await bd.call('POST', '/api/files', { project: 'P1', dept: 'FINANCE', kind: 'payment', name: 'x.pdf', data: pdf })).status, 403);
  assert.strictEqual((await finance.call('POST', '/api/files', { project: 'P1', dept: 'FINANCE', kind: 'payment', name: 'page.html', data: pdf })).status, 400);
  assert.strictEqual((await finance.call('POST', '/api/files', { project: 'P1', dept: 'FINANCE', kind: 'payment', name: 'big.pdf', data: Buffer.alloc(3 * 1024 * 1024 + 1).toString('base64') })).status, 413);
  // Anyone signed in may download, always as a file, never as a page
  const res = await fetch(`${base}/api/files/${up.data.file.id}`, { headers: { Cookie: bd.cookie } });
  assert.strictEqual(res.status, 200);
  assert.match(res.headers.get('content-disposition'), /^attachment;/);
  assert.strictEqual(res.headers.get('content-type'), 'application/octet-stream');
  assert.strictEqual(await res.text(), '%PDF-1.4 slip');
  // The list of documents: a department cannot add or remove another's entry
  const entry = { id: up.data.file.id, dept: 'FINANCE', kind: 'payment', name: 'slip.pdf', size: 13, type: 'application/pdf', by: 'x', at: '2026-12-03' };
  assert.deepStrictEqual((await finance.call('PUT', '/api/state', { changes: { 'attachments@P9': { baseVersion: 0, data: { attachFiles: [entry] } } } })).data.saved, ['attachments@P9']);
  const fake = await bd.call('PUT', '/api/state', { changes: { 'attachments@P9': { baseVersion: 1, data: { attachFiles: [entry, { ...entry, id: `f-${'b'.repeat(24)}` }] } } } });
  assert.ok((fake.data.invalid || []).some(x => x.section === 'attachments@P9'));
  const removed = await bd.call('PUT', '/api/state', { changes: { 'attachments@P9': { baseVersion: 1, data: { attachFiles: [] } } } });
  assert.ok((removed.data.invalid || []).some(x => x.section === 'attachments@P9'));
  assert.strictEqual((await bd.call('DELETE', `/api/files/${up.data.file.id}`)).status, 403);
  assert.strictEqual((await finance.call('DELETE', `/api/files/${up.data.file.id}`)).status, 200);
  assert.strictEqual((await fetch(`${base}/api/files/${up.data.file.id}`, { headers: { Cookie: bd.cookie } })).status, 404);
});

test('meeting requests: POs, Planning records, Site Status and packaging follow their departments and refuse bad data', async () => {
  const finance = await signedInUser('finance.pos@example.com', ['FINANCE']);
  const planning = await signedInUser('planning.rec@example.com', ['PLANNING']);
  const site = await signedInUser('site.status@example.com', ['SITE']);
  const bd = await signedInUser('bd.meeting@example.com', ['BD']);
  const dispatch = await signedInUser('dispatch.pack@example.com', ['DISPATCH']);
  const po = { id: 'po-1', no: 'PO-1', date: '2026-12-01', amount: 1000, note: '' };
  assert.deepStrictEqual((await finance.call('PUT', '/api/state', { changes: { 'finance@P8': { baseVersion: 0, data: { purchaseOrders: [po] } } } })).data.saved, ['finance@P8']);
  const badPo = await finance.call('PUT', '/api/state', { changes: { 'finance@P8': { baseVersion: 1, data: { purchaseOrders: [{ ...po, amount: -5 }] } } } });
  assert.ok((badPo.data.invalid || []).length);
  const rec = { planProduction: { P8: { state: 'released', date: '2026-12-03', by: 'P' } }, planPast: {}, poChecks: { 'P8:po-1': { date: '2026-12-03', by: 'P' } },
    planningProjects: [{ id: 'PL-1', name: 'Annex', customer: '', country: '', pic: '', formwork: '', product: 'MFE New', shortName: 'AX', remarks: '', m2: 100, months: [{ month: '2026-12', m2: 50 }] }] };
  assert.deepStrictEqual((await bd.call('PUT', '/api/state', { changes: { planning: { baseVersion: 0, data: rec } } })).data.denied, ['planning']);
  assert.deepStrictEqual((await planning.call('PUT', '/api/state', { changes: { planning: { baseVersion: 0, data: rec } } })).data.saved, ['planning']);
  const badPlan = await planning.call('PUT', '/api/state', { changes: { planning: { baseVersion: 1, data: { ...rec, planningProjects: [{ ...rec.planningProjects[0], id: 'P1' }] } } } });
  assert.ok((badPlan.data.invalid || []).length);
  const item = { id: 'si-1', project: 'P8', customer: 'C', name: 'N', country: 'MY', pic: 'A', item: 'Panels L5', needed: '2026-12-10', status: 'Waiting', note: '' };
  assert.deepStrictEqual((await bd.call('PUT', '/api/state', { changes: { siteStatus: { baseVersion: 0, data: { siteItems: [item] } } } })).data.denied, ['siteStatus']);
  assert.deepStrictEqual((await site.call('PUT', '/api/state', { changes: { siteStatus: { baseVersion: 0, data: { siteItems: [item] } } } })).data.saved, ['siteStatus']);
  const badItem = await site.call('PUT', '/api/state', { changes: { siteStatus: { baseVersion: 1, data: { siteItems: [{ ...item, status: 'Lost' }] } } } });
  assert.ok((badItem.data.invalid || []).length);
  assert.deepStrictEqual((await dispatch.call('PUT', '/api/state', { changes: { 'logistics@P8': { baseVersion: 0, data: { packLog: [{ id: 'pk-1', date: '2026-12-03', m2: 120, packs: 6, note: '', by: 'D' }] } } } })).data.saved, ['logistics@P8']);
  const badPack = await dispatch.call('PUT', '/api/state', { changes: { 'logistics@P8': { baseVersion: 1, data: { packLog: [{ id: 'pk-1', date: 'today', m2: 120 }] } } } });
  assert.ok((badPack.data.invalid || []).length);
  // BD's lines carry the four supply ticks and the blocks' NCA
  const lines = { mr11Lines: [{ id: 'L1', m2: 100, props: true, propsRate: 2, supply: { props: true, wpb: false, waler: true, acc: false } }], blockNca: [{ id: 'b-1', block: 'Block A', est: 100, actual: null }] };
  assert.deepStrictEqual((await bd.call('PUT', '/api/state', { changes: { 'lines@P8': { baseVersion: 0, data: lines } } })).data.saved, ['lines@P8']);
  const badSupply = await bd.call('PUT', '/api/state', { changes: { 'lines@P8': { baseVersion: 1, data: { ...lines, mr11Lines: [{ ...lines.mr11Lines[0], supply: { props: 'yes' } }] } } } });
  assert.ok((badSupply.data.invalid || []).length);
});

test('Dispatch follow-up: the lorry log takes local or outstation lorries, and only Dispatch keeps the containers', async () => {
  const dispatch = await signedInUser('dispatch.ct@example.com', ['DISPATCH']);
  const bd = await signedInUser('bd.ct@example.com', ['BD']);
  const lorry = { id: 'LORRY-07', date: '2026-12-04', kind: 'Outstation', ref: 'JHB 1234', dest: 'Penang site', cap: 450, row: 'LIVE', m2: 300, status: 'Departed', by: 'D' };
  assert.deepStrictEqual((await dispatch.call('PUT', '/api/state', { changes: { 'logistics@P9': { baseVersion: 0, data: { lorries: [lorry] } } } })).data.saved, ['logistics@P9']);
  const badKind = await dispatch.call('PUT', '/api/state', { changes: { 'logistics@P9': { baseVersion: 1, data: { lorries: [{ ...lorry, kind: 'Overseas' }] } } } });
  assert.ok((badKind.data.invalid || []).length);
  const ct = { id: 'ct-1', project: 'P9', name: 'Harbour Tower', booking: 'MAERSK-1', container: 'MSKU1234567', size: '40ft', m2: 220, vessel: 'V1', pod: 'Chennai', etd: '2026-12-10', note: '', by: 'D' };
  assert.deepStrictEqual((await bd.call('PUT', '/api/state', { changes: { containers: { baseVersion: 0, data: { containers: [ct] } } } })).data.denied, ['containers']);
  assert.deepStrictEqual((await dispatch.call('PUT', '/api/state', { changes: { containers: { baseVersion: 0, data: { containers: [ct] } } } })).data.saved, ['containers']);
  // Containers on a line (23 Dec 2026): a local container needs no freight booking; it cannot sail before it leaves the warehouse
  const local = { ...ct, id: 'ct-2', mode: 'Local', booking: '', line: 'L1', lineName: 'Stream 1', sent: '2026-12-11', atd: '', delivered: '2026-12-12', haulier: 'KL Haulage', truck: 'WXY 1234', dest: 'Harbour Tower site' };
  const linked = { ...ct, mode: 'Overseas', line: 'L1', sent: '2026-12-09', atd: '2026-12-12' };
  assert.deepStrictEqual((await dispatch.call('PUT', '/api/state', { changes: { containers: { baseVersion: 1, data: { containers: [linked, local] } } } })).data.saved, ['containers']);
  for (const bad of [{ size: '10ft' }, { booking: '' }, { m2: -1 }, { etd: 'soon' }, { container: 'x'.repeat(41) }, { mode: 'Air' }, { sent: 'today' }, { sent: '2026-12-13' }, { sent: '' }, { delivered: '2026-12-12' }, { truck: 'x'.repeat(41) }]) {
    const res = await dispatch.call('PUT', '/api/state', { changes: { containers: { baseVersion: 2, data: { containers: [{ ...linked, ...bad }] } } } });
    assert.ok((res.data.invalid || []).length, JSON.stringify(bad));
  }
  const state = await dispatch.call('GET', '/api/state');
  assert.strictEqual(state.data.sections.containers.data.containers[0].booking, 'MAERSK-1');
});

test('Finance update: POs link to shipments in any mix, and a PO document names its PO', async () => {
  const finance = await signedInUser('finance.ship@example.com', ['FINANCE']);
  const bd = await signedInUser('bd.ship@example.com', ['BD']);
  // 2 POs in 1 shipment, and PO-B split over 2 shipments
  const pos = [{ id: 'po-a', no: 'PO-A', date: '', amount: null, note: '', shipments: ['MAERSK-1'] }, { id: 'po-b', no: 'PO-B', date: '', amount: 10, note: '', shipments: ['MAERSK-1', 'LORRY-03'] }];
  assert.deepStrictEqual((await finance.call('PUT', '/api/state', { changes: { 'finance@P7': { baseVersion: 0, data: { purchaseOrders: pos } } } })).data.saved, ['finance@P7']);
  for (const shipments of [['MAERSK-1', 'MAERSK-1'], [''], 'MAERSK-1', ['x'.repeat(81)]]) {
    const res = await finance.call('PUT', '/api/state', { changes: { 'finance@P7': { baseVersion: 1, data: { purchaseOrders: [{ ...pos[0], shipments }] } } } });
    assert.ok((res.data.invalid || []).length, JSON.stringify(shipments));
  }
  const file = { id: 'f-' + 'a'.repeat(24), dept: 'FINANCE', kind: 'po', po: 'po-a', name: 'PO-A.pdf', size: 100, type: 'application/pdf', by: 'F', at: '2026-12-08T10:00:00', note: '' };
  const denied = await bd.call('PUT', '/api/state', { changes: { 'attachments@P7': { baseVersion: 0, data: { attachFiles: [file] } } } });
  assert.ok(!(denied.data.saved || []).length);
  assert.deepStrictEqual((await finance.call('PUT', '/api/state', { changes: { 'attachments@P7': { baseVersion: 0, data: { attachFiles: [file] } } } })).data.saved, ['attachments@P7']);
  const bad = await finance.call('PUT', '/api/state', { changes: { 'attachments@P7': { baseVersion: 1, data: { attachFiles: [{ ...file, po: 'bad key!' }] } } } });
  assert.ok((bad.data.invalid || []).length);
});

test('Short names: Planning sets them and BD may change them, up to 5 letters or numbers and never twice', async () => {
  const planning = await signedInUser('planning.sn@example.com', ['PLANNING']);
  const bd = await signedInUser('bd.sn@example.com', ['BD']);
  const production = await signedInUser('production.sn@example.com', ['PRODUCTION']);
  const put = (who, version, shortNames) => who.call('PUT', '/api/state', { changes: { shortNames: { baseVersion: version, data: { shortNames } } } });
  assert.deepStrictEqual((await production.call('PUT', '/api/state', { changes: { shortNames: { baseVersion: 0, data: { shortNames: { P1: 'ST2' } } } } })).data.denied, ['shortNames']);
  assert.deepStrictEqual((await put(planning, 0, { P1: 'ST2' })).data.saved, ['shortNames']);
  assert.deepStrictEqual((await put(bd, 1, { P1: 'STP2' })).data.saved, ['shortNames']);
  for (const bad of [{ P1: 'TOOLONG' }, { P1: 'st2' }, { P1: 'A B' }, { P1: 'AB', P2: 'AB' }, { 'bad key!': 'AB' }]) {
    assert.ok(((await put(planning, 2, bad)).data.invalid || []).length, JSON.stringify(bad));
  }
  // Blank is allowed (not set yet), also for more than one project
  assert.deepStrictEqual((await put(planning, 2, { P1: 'STP2', P2: '', P3: '' })).data.saved, ['shortNames']);
  const state = await bd.call('GET', '/api/state');
  assert.strictEqual(state.data.sections.shortNames.data.shortNames.P1, 'STP2');
});

test('Other currency: BD picks it for a project, Finance may not, and only three-letter codes are kept', async () => {
  const bd = await signedInUser('bd.cur@example.com', ['BD']);
  const finance = await signedInUser('finance.cur@example.com', ['FINANCE']);
  const put = (who, version, priceCurrencies) => who.call('PUT', '/api/state', { changes: { priceCurrencies: { baseVersion: version, data: { priceCurrencies } } } });
  assert.deepStrictEqual((await put(finance, 0, { P1: 'SGD' })).data.denied, ['priceCurrencies']);
  assert.deepStrictEqual((await put(bd, 0, { P1: 'SGD' })).data.saved, ['priceCurrencies']);
  for (const bad of [{ P1: 'sgd' }, { P1: 'DOLLAR' }, { P1: 5 }, { 'bad key!': 'SGD' }, []]) assert.ok(((await put(bd, 1, bad)).data.invalid || []).length, JSON.stringify(bad));
  assert.strictEqual((await finance.call('GET', '/api/state')).data.sections.priceCurrencies.data.priceCurrencies.P1, 'SGD');
});

test('Viacron choices: Production remembers where unmatched short names and units go', async () => {
  const production = await signedInUser('production.vc@example.com', ['PRODUCTION']);
  const planning = await signedInUser('planning.vc@example.com', ['PLANNING']);
  const put = (who, version, viacronMap) => who.call('PUT', '/api/state', { changes: { viacronMap: { baseVersion: version, data: { viacronMap } } } });
  const good = { projects: { MON: 'P1', STK1: '__skip' }, lines: { 'MON|X-1': 'L3', '25H|A': '__skip' } };
  assert.deepStrictEqual((await put(planning, 0, good)).data.denied, ['viacronMap']);
  assert.deepStrictEqual((await put(production, 0, good)).data.saved, ['viacronMap']);
  for (const bad of [{ projects: { mon: 'P1' } }, { projects: { MON: 'P 1' } }, { lines: { 'MON-X': 'L1' } }, { other: {} }, { projects: [] }]) {
    assert.ok(((await put(production, 1, bad)).data.invalid || []).length, JSON.stringify(bad));
  }
  const state = await production.call('GET', '/api/state');
  assert.strictEqual(state.data.sections.viacronMap.data.viacronMap.projects.MON, 'P1');
});

test('exchange rates: signed-in people get the day\'s rates', async () => {
  assert.strictEqual((await new Client().call('GET', '/api/fx')).status, 401);
  assert.deepStrictEqual((await admin.call('GET', '/api/fx')).data, { rates: { USD: 1, MYR: 4.1, EUR: 0.86 }, date: '2026-12-16' });
});

test('BD lines: several towers may share a formwork and product, with a contract LME each and long comments', async () => {
  const bd = await signedInUser('bd.towers@example.com', ['BD']);
  const line = { id: 'L1', stream: 'Stream 1', blocks: 'Tower A', formwork: 'MIVAN/MONOLITIC FORMWORK', product: 'MFE New', m2: 600, label: 'c'.repeat(500) };
  const data = { mr11Lines: [line, { ...line, id: 'L2', blocks: 'Tower B' }], towerLme: { 'Tower A': 2600, 'Tower B': null } };
  const put = (version, d) => bd.call('PUT', '/api/state', { changes: { 'lines@TOWER1': { baseVersion: version, data: d } } });
  assert.deepStrictEqual((await put(0, data)).data.saved, ['lines@TOWER1']);
  for (const wrong of [{ towerLme: { 'Tower A': -1 } }, { towerLme: { 'Tower A': '2600' } }, { towerLme: [] }, { mr11Lines: [line, line] }, { mr11Lines: [{ ...line, label: 'c'.repeat(501) }] }]) {
    assert.ok(((await put(1, { ...data, ...wrong })).data.invalid || []).length, JSON.stringify(wrong).slice(0, 80));
  }
});

test('Finance: part payments and issued invoices are saved by Finance, and bad ones are refused', async () => {
  const finance = await signedInUser('finance.part@example.com', ['FINANCE']);
  const bd = await signedInUser('bd.part@example.com', ['BD']);
  const r = { id: 'pr-1', idx: 1, amount: 1000, local: 4100, currency: 'MYR', rate: 4.1, date: '2026-12-16', note: '', by: 'F' };
  const inv = { currency: 'MYR', rate: 4.1, usd: 5000, date: '2026-12-16', by: 'F' };
  const data = { payReceipts: [r, { ...r, id: 'pr-2' }], payInvoices: { 1: inv }, purchaseOrders: [{ id: 'po-1', no: 'PO-1', date: '', amount: 10, note: '', m2: 250 }] };
  const put = (who, version, d) => who.call('PUT', '/api/state', { changes: { 'finance@PART1': { baseVersion: version, data: d } } });
  assert.deepStrictEqual((await put(bd, 0, data)).data.denied, ['finance@PART1']);
  assert.deepStrictEqual((await put(finance, 0, data)).data.saved, ['finance@PART1']);
  for (const wrong of [{ payReceipts: [r, r] }, { payReceipts: [{ ...r, amount: -1 }] }, { payReceipts: [{ ...r, currency: 'XXX' }] }, { payReceipts: [{ ...r, date: 'today' }] },
    { payInvoices: { 1: { ...inv, rate: 0 } } }, { payInvoices: { x: inv } }, { purchaseOrders: [{ ...data.purchaseOrders[0], m2: -1 }] }]) {
    assert.ok(((await put(finance, 1, { ...data, ...wrong })).data.invalid || []).length, JSON.stringify(wrong));
  }
});

test('Shell plans: streams are approved on their own, and an approved revision is frozen for everyone', async () => {
  const sp = await signedInUser('shellplan.rev@example.com', ['SHELLPLAN']);
  const bd = await signedInUser('bd.rev@example.com', ['BD']);
  const open = { rev: 'A', status: 'To Be Approved', date: '2026-12-20', remarks: '', by: 'S' };
  const a = { ...open, status: 'Approved', date: '2026-12-16' };
  const b = { rev: 'B', status: 'Submitted', date: '', remarks: 'Customer change', by: 'S' };
  const one = revs => ({ id: 'sp-1', stream: 'Stream 1', type: 'Typical floor', revs });
  const two = { id: 'sp-2', stream: 'Stream 2', type: 'Podium', revs: [open] };
  const put = (who, version, shellPlans) => who.call('PUT', '/api/state', { changes: { 'shell@REV1': { baseVersion: version, data: { shellRevisions: [], levels: [], shellPlans } } } });
  const refused = async (who, version, plans) => assert.ok(((await put(who, version, plans)).data.invalid || []).length, JSON.stringify(plans));
  const who = (c, version, plans) => put(c, version, plans);
  assert.deepStrictEqual((await put(bd, 0, [one([open]), two])).data.denied, ['shell@REV1']);
  assert.deepStrictEqual((await put(sp, 0, [one([open]), two])).data.saved, ['shell@REV1']);
  // Letters in order, a real status, an approval with a date, and no next letter before approval
  for (const revs of [[], [{ ...open, rev: 'B' }], [{ ...open, rev: 0 }], [{ ...open, status: 'Done' }], [{ ...a, date: '' }], [open, b]]) await refused(sp, 1, [one(revs), two]);
  // Stream 1 only is approved; Stream 2 stays open
  assert.deepStrictEqual((await put(sp, 1, [one([a]), two])).data.saved, ['shell@REV1']);
  // A is frozen, for an administrator too: not reopened, re-dated, renamed or removed
  for (const who of [sp, admin]) {
    for (const plans of [[one([open]), two], [one([{ ...a, date: '2026-12-15' }]), two], [{ ...one([a]), type: 'Other' }, two], [two], []]) await refused(who, 2, plans);
  }
  // A customer change adds B and keeps A (plans saved before 18 Dec 2026)
  assert.deepStrictEqual((await put(sp, 2, [one([a, b]), two])).data.saved, ['shell@REV1']);
  // Revision letters from 18 Dec 2026: not approved and resubmitted is the next letter, changes after
  // approval add a second letter, and a rejected two-letter revision moves its second letter
  const no = rev => ({ rev, status: 'Not Approved', date: '', remarks: '', by: 'S', sent: true });
  const ok = rev => ({ rev, status: 'Approved', date: '2026-12-17', remarks: '', by: 'S', sent: true });
  const sub = rev => ({ rev, status: 'Submitted', date: '', remarks: '', by: 'S', sent: true });
  const tbs = rev => ({ rev, status: 'To Be Submitted', date: '', remarks: '', by: 'S' });
  const part = (n, revs) => ({ id: `sp-x${n}`, stream: '', type: `Part ${n}`, revs });
  const kept = [one([a, b]), two];
  let v = 3;
  for (const [n, revs] of [[tbs('A')], [no('A'), sub('B')], [no('A'), ok('B'), tbs('BA')], [no('A'), ok('B'), no('BA'), sub('BB')], [ok('A'), ok('AA'), sub('AB')]].entries()) {
    kept.push(part(n, revs));
    assert.deepStrictEqual((await who(sp, v, kept)).data.saved, ['shell@REV1'], JSON.stringify(revs));
    v++;
  }
  // Wrong letters, an open revision before the newest, Not Approved as the newest and a bad status are refused
  for (const revs of [[no('A'), sub('C')], [ok('A'), sub('B'), sub('C')], [ok('A'), sub('AA'), sub('AB')], [no('A')], [no('A'), sub('BA')], [ok('A'), { ...sub('AA'), status: 'Done' }]]) await refused(sp, v, [...kept, part(9, revs)]);
  // A rejected revision is frozen like an approved one
  await refused(sp, v, kept.map((p, i) => (i === 3 ? part(1, [{ ...no('A'), remarks: 'Changed' }, sub('B')]) : p)));
});

test('signing out ends that session on the server, and no other', async () => {
  const phone = await signedInUser('signout@example.com', ['SITE']);
  const desk = new Client();
  assert.strictEqual((await desk.call('POST', '/api/login', { email: 'signout@example.com', password: USER_NEW })).status, 200);
  const copied = new Client();
  copied.cookie = phone.cookie;
  assert.strictEqual((await copied.call('GET', '/api/me')).status, 200);
  assert.strictEqual((await phone.call('POST', '/api/logout', {})).status, 200);
  copied.cookie = copied.cookie || 'x';
  assert.strictEqual((await copied.call('GET', '/api/me')).status, 401, 'a copied cookie stops working');
  assert.strictEqual((await desk.call('GET', '/api/me')).status, 200, 'another device stays signed in');
  assert.strictEqual((await new Client().call('POST', '/api/logout', {})).status, 200);
  // Kept only until the session would have run out anyway
  await store.endSession('run-out', Date.now() - 1000);
  await store.endSession('later', Date.now() + 60000);
  assert.strictEqual(await store.isSessionEnded('run-out'), false);
  assert.strictEqual(await store.isSessionEnded('later'), true);
});
