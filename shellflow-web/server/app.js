const path = require('path');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const { createStore } = require('./store');
const { ALERT_RULES, alertRuleDepts } = require('./alert-rules');
const { createMailer } = require('./mailer');
const { handleReport, sendDigest } = require('./alert-mail');
const lmePrice = require('./lme');
const { MERGED_LISTS, ATTACH_DEPTS, PROJECT_SCOPED, canWrite, validateSection, newEntries, mergeList, mergeComments } = require('./sections');
const changeLog = require('./change-log');
// Documents a department may attach: PDF, pictures, Office files, CSV and drawings, up to 3 MB each
const FILE_TYPES = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword',
  csv: 'text/csv', dwg: 'application/acad', dxf: 'application/dxf', zip: 'application/zip'
};
const FILE_MAX = 3 * 1024 * 1024;

// What a person may open and change. On screen these are "departments" (CEO shows as Management) and
// ADMIN is "Full admin"; the code keeps the name roles. A person's "role" on screen is their title:
// free text that gives no access.
const ROLES = ['ADMIN', 'CEO', 'BD', 'FINANCE', 'SHELLPLAN', 'DESIGN', 'PLANNING', 'PRODUCTION', 'DISPATCH', 'SITE'];
// Every role except ADMIN is a department, and a department can have any number of heads. A head
// sees the people in the departments they head; only administrators manage accounts.
const DEPARTMENTS = ROLES.filter(r => r !== 'ADMIN');
const COOKIE = 'sf_session';
const SESSION_HOURS = 12;
const MAX_FAILED_LOGINS = 10;
const LOCK_MINUTES = 15;
const MIN_PASSWORD = 8;
const BCRYPT_COST = 12;
// Compared when an email is unknown, so a wrong email takes as long as a wrong password
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), BCRYPT_COST);

const publicUser = u => ({ id: u.id, name: u.name, email: u.email, roles: u.roles, active: u.active, isProtected: u.isProtected, mustChangePassword: u.mustChangePassword, title: u.title || '', headOf: u.headOf || [], alertsOff: u.alertsOff || [] });
// What a person gets about themselves: also the alerts they have marked seen
const selfUser = u => ({ ...publicUser(u), alertsSeen: u.alertsSeen || [] });
const ALERT_ID = /^[A-Za-z0-9_:. -]{1,120}$/;
const SEEN_KEPT = 400;
const cleanEmail = v => String(v || '').trim().toLowerCase();
const validEmail = v => /^[^@\s'"<>]+@[^@\s'"<>]+\.[^@\s'"<>]+$/.test(v) && v.length <= 200;
const validRoles = r => Array.isArray(r) && r.length > 0 && r.length <= ROLES.length && r.every(x => ROLES.includes(x));
const validName = v => typeof v === 'string' && v.trim().length > 0 && v.trim().length <= 120;
const validTitle = v => typeof v === 'string' && v.trim().length <= 80 && !/[<>]/.test(v);
// The departments someone heads: departments they are in, each once
const validHeadOf = (h, roles) => Array.isArray(h) && h.every(d => DEPARTMENTS.includes(d) && roles.includes(d)) && new Set(h).size === h.length;

// The currencies read each day: RM and EUR for Finance's invoices, the rest for MR11's other-currency price
const FX_CODES = ['MYR', 'EUR', 'SGD', 'INR', 'GBP', 'AUD', 'NZD', 'THB', 'IDR', 'PHP', 'HKD', 'CNY', 'KRW', 'JPY'];

function createApp(options = {}) {
  const env = options.env || process.env;
  const fxSource = options.fxSource || (async () => {
    const r = await fetch(`https://api.frankfurter.dev/v1/latest?base=USD&symbols=${FX_CODES.join(',')}`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(`answered ${r.status}`);
    return r.json();
  });
  // The LME aluminium cash price (server/lme.js); tests pass their own
  const lmeSource = options.lmeSource || lmePrice.fetchLme;
  const production = env.NODE_ENV === 'production';
  const onVercel = !!env.VERCEL;

  const databaseUrl = env.DATABASE_URL || env.POSTGRES_URL || '';
  // On Vercel with a connected database, the session key can come from the database's own secret
  // (a one-way hash of it), so nobody has to type a JWT_SECRET. JWT_SECRET still wins when it is set.
  const derivedSecret = !env.JWT_SECRET && onVercel && databaseUrl
    ? crypto.createHmac('sha256', databaseUrl).update('shellflow-session-key-v1').digest('hex') : '';
  if (production && !env.JWT_SECRET && !derivedSecret) throw new Error('JWT_SECRET must be set in production');
  if (env.JWT_SECRET && env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  if (onVercel && !databaseUrl) throw new Error('DATABASE_URL must be set on Vercel, because its disk does not last between requests');
  const secret = env.JWT_SECRET || derivedSecret || crypto.randomBytes(48).toString('hex');
  if (!env.JWT_SECRET) console.warn('[shellflow] JWT_SECRET is not set: using a temporary one, so everyone is signed out when the server restarts.');
  // Demo quick login: one click signs in as the main administrator. Only for a demonstration on your
  // own computer: it must be switched on, it is refused in production, and only this computer may use it.
  const demoQuickLogin = !production && String(env.DEMO_QUICK_LOGIN || '').toLowerCase() === 'true';
  // A live demonstration can open quick login to everyone, but only until a set date (at most 60 days
  // ahead): DEMO_QUICK_LOGIN_PUBLIC_UNTIL=YYYY-MM-DD. After that day it switches itself off.
  const publicUntil = /^\d{4}-\d{2}-\d{2}$/.test(env.DEMO_QUICK_LOGIN_PUBLIC_UNTIL || '') ? env.DEMO_QUICK_LOGIN_PUBLIC_UNTIL : '';
  const latestAllowed = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
  const publicQuickLogin = () => publicUntil !== '' && publicUntil <= latestAllowed && new Date().toISOString().slice(0, 10) <= publicUntil;
  if (publicUntil && publicUntil > latestAllowed) console.warn(`[shellflow] DEMO_QUICK_LOGIN_PUBLIC_UNTIL is more than 60 days away (${publicUntil}), so public quick login stays off.`);
  else if (publicQuickLogin()) console.warn(`[shellflow] Public quick login is on until ${publicUntil}: anyone with the link can sign in as any department, including Administrator.`);
  if (demoQuickLogin) console.warn('[shellflow] DEMO_QUICK_LOGIN is on: anyone using this computer can sign in as the main administrator with one click. Switch it off before sharing the site.');

  const store = options.store || createStore(env);

  // The first start creates the main administrator, who must change the password on first sign-in
  let readyPromise = null;
  const ready = () => {
    if (!readyPromise) {
      readyPromise = (async () => {
        await store.init();
        await changeLog.importOld(store);
        if ((await store.countUsers()) > 0) return;
        // During a live demonstration with public quick login, the first administrator can be made
        // without an email or password: a random password nobody knows, reached only by quick login.
        const demoAdmin = publicQuickLogin() && !env.ADMIN_PASSWORD;
        const email = cleanEmail(env.ADMIN_EMAIL) || (demoAdmin ? 'admin@shellflow.demo' : '');
        let password = env.ADMIN_PASSWORD;
        if (!validEmail(email)) throw new Error('Set ADMIN_EMAIL to create the first administrator');
        if (!password && demoAdmin) {
          password = crypto.randomBytes(32).toString('hex');
          console.warn(`[shellflow] First administrator ${email} was made for the live demonstration; sign in with quick login, and add real administrators before ${publicUntil}.`);
        } else if (!password) {
          if (production) throw new Error('Set ADMIN_PASSWORD to create the first administrator');
          password = crypto.randomBytes(9).toString('base64url');
          console.log(`[shellflow] First administrator: ${email}  Temporary password: ${password}`);
        }
        if (password.length < MIN_PASSWORD) throw new Error(`ADMIN_PASSWORD must be at least ${MIN_PASSWORD} characters`);
        await store.createUser({
          id: crypto.randomUUID(), name: 'Main Administrator', email, passwordHash: await bcrypt.hash(password, BCRYPT_COST), roles: ['ADMIN'],
          // The live-demo administrator's password is random and unknown, so it cannot be asked to change it
          mustChangePassword: !(demoAdmin && !env.ADMIN_PASSWORD), active: true, isProtected: true, sessionVersion: 1, failedLogins: 0, lockedUntil: 0,
          title: '', headOf: []
        }).catch(err => { if (err.code !== 'DUPLICATE') throw err; });
      })().catch(err => { readyPromise = null; throw err; });
    }
    return readyPromise;
  };

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  // Pages and API answers go out compressed (the page is about 80% smaller)
  app.use(compression());
  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        // Tailwind and the icons are built into the page; the Excel library is this site's own copy
        scriptSrc: ["'self'", "'unsafe-inline'"],
        scriptSrcAttr: ["'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"]
      }
    },
    strictTransportSecurity: production ? undefined : false
  }));

  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  // Optional fixed date for demonstrations on the sample data; blank means the real date
  app.get('/config.js', (req, res) => {
    const demoDate = /^\d{4}-\d{2}-\d{2}$/.test(env.DEMO_DATE || '') ? `${env.DEMO_DATE}T09:00:00` : '';
    res.type('application/javascript').set('Cache-Control', 'no-store').send(`window.SHELLFLOW_HOSTED = true;${demoDate ? ` window.SHELLFLOW_NOW = ${JSON.stringify(demoDate)};` : ' window.SHELLFLOW_NOW = new Date().toISOString();'}${demoQuickLogin || publicQuickLogin() ? ' window.SHELLFLOW_DEMO_LOGIN = true;' : ''}`);
  });

  const api = express.Router();
  api.use(cookieParser());
  api.use(express.json({ limit: '6mb' }));
  // Sign-in cookies cannot be used from other sites: state-changing calls must be JSON from this site
  api.use((req, res, next) => {
    if (['GET', 'HEAD'].includes(req.method)) return next();
    if (req.method !== 'DELETE' && !req.is('application/json')) return res.status(415).json({ error: 'Send JSON.' });
    const origin = req.get('origin');
    let sameSite = true;
    try { sameSite = !origin || new URL(origin).host === req.get('host'); } catch { sameSite = false; }
    if (!sameSite) return res.status(403).json({ error: 'This request came from another site.' });
    return next();
  });
  api.use((req, res, next) => ready().then(() => next(), next));

  const setSession = (res, user) => {
    // jti makes every sign-in its own session, so signing out ends only that one
    const token = jwt.sign({ sub: user.id, sv: user.sessionVersion, jti: crypto.randomUUID() }, secret, { expiresIn: `${SESSION_HOURS}h` });
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: production, maxAge: SESSION_HOURS * 3600 * 1000, path: '/' });
  };

  const sessionKey = token => crypto.createHash('sha256').update(token).digest('hex');

  // Reads the person from the store on every request, so role changes and removals apply at once
  const authenticate = async (req, res, next) => {
    try {
      const payload = jwt.verify(req.cookies[COOKIE] || '', secret);
      const [user, ended] = await Promise.all([store.getUserById(payload.sub), store.isSessionEnded(sessionKey(req.cookies[COOKIE]))]);
      if (ended || !user || !user.active || user.sessionVersion !== payload.sv) throw new Error('session');
      req.user = user;
      return next();
    } catch {
      res.clearCookie(COOKIE, { path: '/' });
      return res.status(401).json({ error: 'Please sign in.', code: 'AUTH_REQUIRED' });
    }
  };
  const requirePasswordChanged = (req, res, next) => {
    if (req.user.mustChangePassword) return res.status(403).json({ error: 'Please change your password first.', code: 'PASSWORD_CHANGE_REQUIRED' });
    return next();
  };
  const requireAdmin = (req, res, next) => {
    if (!req.user.roles.includes('ADMIN')) return res.status(403).json({ error: 'Only an administrator can do this.', code: 'ACCESS_DENIED' });
    return next();
  };
  // A head of department: an administrator made them head of at least one department
  const requireHead = (req, res, next) => {
    if (!(req.user.headOf || []).length) return res.status(403).json({ error: 'Only a head of department can do this.', code: 'ACCESS_DENIED' });
    return next();
  };
  const signedIn = [authenticate, requirePasswordChanged];

  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: options.loginLimit || 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many sign-in attempts. Please wait and try again.' } });

  api.post('/login', loginLimiter, async (req, res, next) => {
    try {
      const email = cleanEmail(req.body.email);
      const password = String(req.body.password || '');
      const bad = () => res.status(401).json({ error: 'Email or password is incorrect.', code: 'BAD_CREDENTIALS' });
      if (!email || !password) return res.status(400).json({ error: 'Enter your email and password.' });
      const user = await store.getUserByEmail(email);
      const matches = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
      if (!user) return bad();
      if (user.lockedUntil > Date.now()) return res.status(429).json({ error: `Too many failed attempts. Try again in ${LOCK_MINUTES} minutes.`, code: 'LOCKED' });
      if (!matches) {
        const failed = user.failedLogins + 1;
        await store.updateUser(user.id, failed >= MAX_FAILED_LOGINS ? { failedLogins: 0, lockedUntil: Date.now() + LOCK_MINUTES * 60000 } : { failedLogins: failed });
        return bad();
      }
      if (!user.active) return res.status(403).json({ error: 'This account is suspended. Ask your administrator.', code: 'SUSPENDED' });
      const fresh = await store.updateUser(user.id, { failedLogins: 0, lockedUntil: 0 });
      setSession(res, fresh);
      return res.json({ user: selfUser(fresh) });
    } catch (err) { return next(err); }
  });

  // Demo quick login (see DEMO_QUICK_LOGIN above): signs in the protected main administrator
  const fromThisComputer = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  api.post('/demo-login', loginLimiter, async (req, res, next) => {
    try {
      if (!((demoQuickLogin && fromThisComputer(req)) || publicQuickLogin())) return res.status(404).json({ error: 'Not found.' });
      const role = String((req.body && req.body.role) || 'ADMIN');
      if (!ROLES.includes(role)) return res.status(400).json({ error: 'Choose a valid role.' });
      let account;
      if (role === 'ADMIN') {
        account = (await store.listUsers()).find(u => u.isProtected && u.roles.includes('ADMIN') && u.active);
        if (!account) return res.status(404).json({ error: 'There is no main administrator yet.' });
      } else {
        // One demo account per department, made the first time it is used. Its password is random
        // and never shown, so it can only be reached through this quick login.
        const email = `demo.${role.toLowerCase()}@shellflow.test`;
        account = await store.getUserByEmail(email);
        if (!account) {
          const name = `${role.charAt(0)}${role.slice(1).toLowerCase()} demo`.replace('Bd demo', 'BD demo').replace('Ceo demo', 'CEO demo').replace('Shellplan demo', 'Shell Plan demo');
          account = await store.createUser({
            id: crypto.randomUUID(), name, email, passwordHash: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), BCRYPT_COST), roles: [role],
            mustChangePassword: false, active: true, isProtected: false, sessionVersion: 1, failedLogins: 0, lockedUntil: 0, title: '', headOf: []
          }).catch(async err => { if (err.code === 'DUPLICATE') return store.getUserByEmail(email); throw err; });
        }
        if (!account.active) return res.status(403).json({ error: 'An administrator has switched this demo account off.' });
      }
      const demoAdminAccount = account.email === 'admin@shellflow.demo' && publicQuickLogin();
      const fresh = await store.updateUser(account.id, { failedLogins: 0, lockedUntil: 0, ...(demoAdminAccount ? { mustChangePassword: false } : {}) });
      setSession(res, fresh);
      console.warn(`[shellflow] Demo quick login used for ${fresh.email}`);
      return res.json({ user: selfUser(fresh) });
    } catch (err) { return next(err); }
  });

  // Signing out ends this session on the server too, so a copy of its cookie stops working. Other
  // devices, and other people on a shared demo account, stay signed in.
  api.post('/logout', async (req, res, next) => {
    res.clearCookie(COOKIE, { path: '/' });
    const token = req.cookies[COOKIE] || '';
    let payload = null;
    try { payload = jwt.verify(token, secret); } catch { /* already ended or never signed in */ }
    try {
      if (payload) await store.endSession(sessionKey(token), payload.exp * 1000);
      return res.json({ ok: true });
    } catch (err) { return next(err); }
  });

  api.get('/me', authenticate, (req, res) => res.json({ user: selfUser(req.user) }));

  // Seen is each person's own: marking an alert seen does not hide it from anyone else
  api.post('/me/alerts-seen', signedIn, async (req, res, next) => {
    try {
      const { id, seen } = req.body || {};
      if (typeof id !== 'string' || !ALERT_ID.test(id) || typeof seen !== 'boolean') return res.status(400).json({ error: 'That alert could not be marked.' });
      const list = (req.user.alertsSeen || []).filter(x => x !== id);
      if (seen) list.unshift(id);
      const fresh = await store.updateUser(req.user.id, { alertsSeen: list.slice(0, SEEN_KEPT) });
      return res.json({ alertsSeen: fresh.alertsSeen });
    } catch (err) { return next(err); }
  });

  api.post('/change-password', authenticate, async (req, res, next) => {
    try {
      const current = String(req.body.current || '');
      const next_ = String(req.body.next || '');
      if (!(await bcrypt.compare(current, req.user.passwordHash))) return res.status(400).json({ error: 'Your current password is not correct.' });
      if (next_.length < MIN_PASSWORD) return res.status(400).json({ error: `Your new password needs at least ${MIN_PASSWORD} characters.` });
      if (next_.length > 200) return res.status(400).json({ error: 'That password is too long.' });
      if (next_ === current) return res.status(400).json({ error: 'It cannot be the same as your current password.' });
      const fresh = await store.updateUser(req.user.id, { passwordHash: await bcrypt.hash(next_, BCRYPT_COST), mustChangePassword: false, sessionVersion: req.user.sessionVersion + 1 });
      setSession(res, fresh);
      return res.json({ user: selfUser(fresh) });
    } catch (err) { return next(err); }
  });

  // ----- Admin Permissions: who can sign in and what they can open -----
  const adminOnly = [...signedIn, requireAdmin];

  api.get('/users', adminOnly, async (req, res, next) => {
    try { res.json({ users: (await store.listUsers()).map(publicUser) }); } catch (err) { next(err); }
  });

  api.post('/users', adminOnly, async (req, res, next) => {
    try {
      const { name, password, roles } = req.body;
      const title = req.body.title === undefined ? '' : req.body.title;
      const headOf = req.body.headOf === undefined ? [] : req.body.headOf;
      const email = cleanEmail(req.body.email);
      if (!validName(name)) return res.status(400).json({ error: "Enter the person's full name." });
      if (!validEmail(email)) return res.status(400).json({ error: 'Enter a valid corporate email address.' });
      if (typeof password !== 'string' || password.length < MIN_PASSWORD || password.length > 200) return res.status(400).json({ error: `The temporary password needs at least ${MIN_PASSWORD} characters.` });
      if (!validRoles(roles)) return res.status(400).json({ error: 'Choose at least one department, or full admin.' });
      if (!validTitle(title)) return res.status(400).json({ error: 'The role can be up to 80 characters.' });
      if (!validHeadOf(headOf, roles)) return res.status(400).json({ error: 'A person can only head departments they are in.' });
      const user = await store.createUser({
        id: crypto.randomUUID(), name: name.trim(), email, passwordHash: await bcrypt.hash(password, BCRYPT_COST), roles,
        mustChangePassword: true, active: true, isProtected: false, sessionVersion: 1, failedLogins: 0, lockedUntil: 0, title: title.trim(), headOf
      });
      return res.status(201).json({ user: publicUser(user) });
    } catch (err) {
      if (err.code === 'DUPLICATE') return res.status(409).json({ error: 'That email address already has an account.' });
      return next(err);
    }
  });

  api.patch('/users/:id', adminOnly, async (req, res, next) => {
    try {
      const target = await store.getUserById(req.params.id);
      if (!target) return res.status(404).json({ error: 'That user no longer exists.' });
      const patch = {};
      const { name, roles, active, password, title, headOf } = req.body;
      if (name !== undefined) {
        if (!validName(name)) return res.status(400).json({ error: "Enter the person's full name." });
        patch.name = name.trim();
      }
      if (roles !== undefined) {
        if (!validRoles(roles)) return res.status(400).json({ error: 'A person needs at least one department, or full admin.' });
        if (target.isProtected && !roles.includes('ADMIN')) return res.status(400).json({ error: 'The main administrator must keep the administrator role.' });
        if (target.id === req.user.id && !roles.includes('ADMIN')) return res.status(400).json({ error: 'You cannot remove your own administrator role.' });
        patch.roles = roles;
      }
      if (active !== undefined) {
        if (typeof active !== 'boolean') return res.status(400).json({ error: 'Active must be true or false.' });
        if (target.isProtected && !active) return res.status(400).json({ error: 'The main administrator cannot be suspended.' });
        if (target.id === req.user.id && !active) return res.status(400).json({ error: 'You cannot suspend your own account.' });
        patch.active = active;
      }
      if (title !== undefined) {
        if (!validTitle(title)) return res.status(400).json({ error: 'The role can be up to 80 characters.' });
        patch.title = title.trim();
      }
      // Heads only of departments the person is in: leaving a department also ends heading it
      const nextRoles = patch.roles || target.roles;
      if (headOf !== undefined) {
        if (!validHeadOf(headOf, nextRoles)) return res.status(400).json({ error: 'A person can only head departments they are in.' });
        patch.headOf = headOf;
      } else if (patch.roles) patch.headOf = (target.headOf || []).filter(d => nextRoles.includes(d));
      if (password !== undefined) {
        if (typeof password !== 'string' || password.length < MIN_PASSWORD || password.length > 200) return res.status(400).json({ error: `The temporary password needs at least ${MIN_PASSWORD} characters.` });
        patch.passwordHash = await bcrypt.hash(password, BCRYPT_COST);
        patch.mustChangePassword = true;
        patch.sessionVersion = target.sessionVersion + 1;
        patch.failedLogins = 0;
        patch.lockedUntil = 0;
      }
      return res.json({ user: publicUser(await store.updateUser(target.id, patch)) });
    } catch (err) { return next(err); }
  });

  api.delete('/users/:id', adminOnly, async (req, res, next) => {
    try {
      const target = await store.getUserById(req.params.id);
      if (!target) return res.status(404).json({ error: 'That user no longer exists.' });
      if (target.isProtected) return res.status(400).json({ error: 'The main administrator cannot be deleted.' });
      if (target.id === req.user.id) return res.status(400).json({ error: 'You cannot delete your own account.' });
      await store.deleteUser(target.id);
      return res.json({ ok: true });
    } catch (err) { return next(err); }
  });

  // ----- Heads of department: the people in the departments they head -----
  api.get('/department/users', [...signedIn, requireHead], async (req, res, next) => {
    try {
      const everyone = await store.listUsers();
      const departments = req.user.headOf.map(code => ({ code, users: everyone.filter(u => u.roles.includes(code)).map(publicUser) }));
      res.json({ departments });
    } catch (err) { next(err); }
  });

  // Which kinds of alert a person gets. Everyone in a department gets its alerts unless switched off here.
  // A full admin can change any of them; a head only the alerts of departments they head and the person is in.
  api.put('/department/users/:id/alerts', signedIn, async (req, res, next) => {
    try {
      const admin = req.user.roles.includes('ADMIN');
      if (!admin && !(req.user.headOf || []).length) return res.status(403).json({ error: 'Only a head of department can do this.', code: 'ACCESS_DENIED' });
      const target = await store.getUserById(req.params.id);
      if (!target) return res.status(404).json({ error: 'That user no longer exists.' });
      const shared = admin ? null : req.user.headOf.filter(d => target.roles.includes(d));
      if (shared && !shared.length) return res.status(403).json({ error: 'That person is not in a department you head.', code: 'ACCESS_DENIED' });
      const off = req.body && req.body.off;
      if (!Array.isArray(off) || !off.every(r => typeof r === 'string' && ALERT_RULES[r]) || new Set(off).size !== off.length) return res.status(400).json({ error: 'Choose alerts from the list.' });
      const mayChange = rule => admin || alertRuleDepts(rule).some(d => shared.includes(d));
      const current = (target.alertsOff || []).filter(r => ALERT_RULES[r]);
      const changed = [...off.filter(r => !current.includes(r)), ...current.filter(r => !off.includes(r))];
      if (!changed.every(mayChange)) return res.status(403).json({ error: 'You can only change the alerts of the departments you head.', code: 'ACCESS_DENIED' });
      const fresh = await store.updateUser(target.id, { alertsOff: off });
      return res.json({ user: publicUser(fresh) });
    } catch (err) { return next(err); }
  });

  // ----- Alert emails (server/alert-mail.js) -----
  const mailer = options.mailer || createMailer(env);
  const siteUrl = req => env.SITE_URL || `${production || onVercel ? 'https' : req.protocol}://${req.get('x-forwarded-host') || req.get('host')}`;
  const reportLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: options.reportLimit || 120, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many alert reports. Please wait a little.' } });
  // Each page reports its project's open alerts; new high alerts are emailed straight away
  api.post('/alerts/report', reportLimiter, signedIn, async (req, res, next) => {
    try {
      const result = await handleReport({ store, mailer, body: req.body, reporter: req.user.name, site: siteUrl(req) });
      if (result.error) return res.status(400).json({ error: result.error });
      return res.json(result);
    } catch (err) { return next(err); }
  });
  // The daily summary. Vercel Cron calls this with "Authorization: Bearer <CRON_SECRET>" (see vercel.json)
  api.get('/cron/digest', async (req, res, next) => {
    try {
      const expected = Buffer.from(`Bearer ${env.CRON_SECRET || ''}`);
      const given = Buffer.from(String(req.get('authorization') || ''));
      if (!env.CRON_SECRET || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return res.status(401).json({ error: 'Not allowed.' });
      // The day in Malaysia (UTC+8)
      const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
      return res.json(await sendDigest({ store, mailer, site: siteUrl(req), today }));
    } catch (err) { return next(err); }
  });

  // ----- Shared data -----
  const versionsOf = sections => Object.fromEntries(Object.entries(sections).map(([n, s]) => [n, s.version]));

  // The latest exchange rates for Finance and MR11: how much 1 USD buys. The European Central Bank's daily rates,
  // read from a free public service; nothing about a project is sent. Kept for 6 hours
  let fx = { at: 0, tried: 0, rates: null, date: '' };
  api.get('/fx', signedIn, async (req, res) => {
    const now = Date.now();
    if (now - fx.at > 6 * 3600000 && now - fx.tried > 60000) {
      fx.tried = now;
      try {
        const data = await fxSource();
        const ok = data && /^\d{4}-\d{2}-\d{2}$/.test(String(data.date)) && ['MYR', 'EUR'].every(c => Number(data.rates?.[c]) > 0);
        if (ok) fx = { at: now, tried: now, date: data.date, rates: { USD: 1, ...Object.fromEntries(FX_CODES.filter(c => Number(data.rates[c]) > 0).map(c => [c, Number(data.rates[c])])) } };
      } catch (err) { console.warn('[shellflow] The exchange rates could not be read:', err.message); }
    }
    res.json({ rates: fx.rates, date: fx.date });
  });
  // The LME aluminium cash price, read for everyone: a page asks now and then, the table is read at
  // most once an hour, and a newer price is saved into the rules section (where an administrator's
  // override also goes). Pages pick it up with their usual check for changes. { revert: true } from
  // an administrator drops the override and puts the LME price back.
  let lme = { at: 0, tried: 0, read: null };
  api.post('/lme/refresh', signedIn, async (req, res, next) => {
    try {
      const now = Date.now();
      if (now - lme.at > 3600000 && now - lme.tried > 5 * 60000) {
        lme.tried = now;
        try {
          const read = await lmeSource();
          if (read && /^\d{4}-\d{2}-\d{2}$/.test(String(read.date)) && read.cash > 0) lme = { at: now, tried: now, read };
        } catch (err) { console.warn('[shellflow] The LME price could not be read:', err.message); }
      }
      const revert = !!(req.body && req.body.revert);
      if (revert && !canWrite('rules', req.user)) return res.status(403).json({ error: 'Only an administrator can change the LME price.' });
      if (!lme.read) return revert ? res.status(503).json({ error: 'The LME price could not be read just now. Please try again in a few minutes.' }) : res.json({ ok: false });
      const today = changeLog.malaysia(now).day;
      const outcome = await store.updateSections(current => {
        const stored = (current.rules && current.rules.data) || {};
        const next = lmePrice.mergeLme(revert ? null : stored.lmeCash, lme.read, today);
        return { changes: next ? { rules: { ...stored, lmeCash: next } } : {}, result: { changed: !!next } };
      });
      // The rules section as saved, so the page can take it in at once (hosted.js sfTakeSection)
      return res.json({ ok: true, changed: outcome.result.changed, date: lme.read.date, rules: outcome.sections.rules || null });
    } catch (err) { return next(err); }
  });
  api.get('/state', signedIn, async (req, res, next) => {
    try {
      const sections = await store.getSections();
      res.set('Cache-Control', 'no-store').json({ sections });
    } catch (err) { next(err); }
  });

  api.get('/state/versions', signedIn, async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store').json({ versions: versionsOf(await store.getSections()) });
    } catch (err) { next(err); }
  });

  api.put('/state', signedIn, async (req, res, next) => {
    try {
      const changes = req.body.changes;
      if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return res.status(400).json({ error: 'Nothing to save.' });
      const author = req.user.name;
      const outcome = await store.updateSections(current => {
        const accepted = {};
        const denied = [];
        const conflicts = [];
        const invalid = [];
        const log = [];
        Object.entries(changes).forEach(([name, change]) => {
          if (!canWrite(name, req.user)) { denied.push(name); return; }
          if (!change || typeof change !== 'object') { invalid.push({ section: name, error: 'Nothing to save.' }); return; }
          const stored = current[name];
          let data = change && change.data;
          try {
            if (MERGED_LISTS[name]) {
              const key = name === 'activity' ? 'activity' : name;
              validateSection(name, data, stored?.data, req.user);
              // The list keeps the newest entries; the department log keeps them all
              if (name !== 'notes') log.push(...changeLog.rowsFor(name, newEntries(stored?.data?.[key], data[key], author), req.user));
              data = { [key]: mergeList(stored?.data?.[key], data[key], author, MERGED_LISTS[name]) };
            } else if (name === 'comments') {
              validateSection(name, data, stored?.data, req.user);
              data = { comments: mergeComments(stored?.data?.comments, data.comments, author) };
            } else {
              if ((stored?.version || 0) !== (change.baseVersion || 0)) { conflicts.push(name); return; }
              validateSection(name, data, stored?.data, req.user);
            }
            accepted[name] = data;
          } catch (err) {
            if (!err.invalid) throw err;
            invalid.push({ section: name, error: err.message });
          }
        });
        return { changes: accepted, log, result: { denied, conflicts, invalid, saved: Object.keys(accepted) } };
      });
      const { denied, conflicts, invalid, saved } = outcome.result;
      const touched = [...saved, ...conflicts];
      return res.json({
        denied, conflicts, invalid, saved,
        sections: Object.fromEntries(touched.filter(n => outcome.sections[n]).map(n => [n, outcome.sections[n]])),
        versions: versionsOf(outcome.sections)
      });
    } catch (err) { return next(err); }
  });

  // ----- The department log -----
  // Every logged change between two days (at most a year), newest first. Read only: there is no way to edit it
  api.get('/log', signedIn, async (req, res, next) => {
    try {
      const { from, to } = req.query;
      const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
      if (!day(from) || !day(to) || from > to || Date.parse(to) - Date.parse(from) > 366 * 86400000) return res.status(400).json({ error: 'Pick a valid period of up to a year.' });
      const { rows, first } = await store.listLog(from, to, changeLog.MAX_ROWS + 1);
      return res.set('Cache-Control', 'no-store').json({ entries: rows.slice(0, changeLog.MAX_ROWS), more: rows.length > changeLog.MAX_ROWS, first, today: changeLog.malaysia(Date.now()).day });
    } catch (err) { return next(err); }
  });

  // ----- Attached documents -----
  // The file is kept here; the page keeps the list of a project's documents in its "attachments" section
  const mayAttach = (user, dept) => user.roles.includes('ADMIN') || (ATTACH_DEPTS[dept] || []).some(r => user.roles.includes(r));
  api.post('/files', signedIn, async (req, res, next) => {
    try {
      const { project, dept, name, data } = req.body || {};
      if (!ATTACH_DEPTS[dept]) return res.status(400).json({ error: 'Choose a department.' });
      if (!mayAttach(req.user, dept)) return res.status(403).json({ error: 'Only that department can add its documents.', code: 'ACCESS_DENIED' });
      if (typeof project !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9-]{0,40}$/.test(project)) return res.status(400).json({ error: 'Choose a project.' });
      const clean = String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 160);
      const ext = (clean.split('.').pop() || '').toLowerCase();
      if (!clean || !FILE_TYPES[ext]) return res.status(400).json({ error: 'That kind of file cannot be attached. Use PDF, a picture, Excel, Word, CSV, DWG, DXF or ZIP.' });
      if (typeof data !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) return res.status(400).json({ error: 'That file could not be read.' });
      const size = Buffer.byteLength(data, 'base64');
      if (size === 0) return res.status(400).json({ error: 'That file is empty.' });
      if (size > FILE_MAX) return res.status(413).json({ error: 'A file can be at most 3 MB.' });
      const file = { id: `f-${crypto.randomBytes(12).toString('hex')}`, project, dept, name: clean, type: FILE_TYPES[ext], size, data, by: req.user.name };
      await store.putFile(file);
      return res.json({ file: { id: file.id, dept, name: clean, type: file.type, size, by: file.by } });
    } catch (err) { return next(err); }
  });
  api.get('/files/:id', signedIn, async (req, res, next) => {
    try {
      if (!/^f-[a-f0-9]{24}$/.test(req.params.id)) return res.status(404).json({ error: 'Not found.' });
      const f = await store.getFile(req.params.id);
      if (!f) return res.status(404).json({ error: 'That file is no longer here.' });
      // Always a download, never shown as a page, so a file cannot run anything on this site
      res.set({ 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'Cache-Control': 'private, no-store' });
      return res.send(Buffer.from(f.data, 'base64'));
    } catch (err) { return next(err); }
  });
  api.delete('/files/:id', signedIn, async (req, res, next) => {
    try {
      if (!/^f-[a-f0-9]{24}$/.test(req.params.id)) return res.status(404).json({ error: 'Not found.' });
      const f = await store.getFile(req.params.id);
      if (!f) return res.json({ ok: true });
      if (!mayAttach(req.user, f.dept)) return res.status(403).json({ error: 'Only that department can remove its documents.', code: 'ACCESS_DENIED' });
      await store.deleteFile(f.id);
      return res.json({ ok: true });
    } catch (err) { return next(err); }
  });

  // ----- Recycle bin: delete a project for good (administrators only, 18 Dec 2026) -----
  // Only a project already in the recycle bin. Its id joins the purged list in the project list first,
  // so no page shows or opens it again, then its own sections (name@id; the first project's plain
  // names) and its documents are removed. This cannot be undone.
  api.post('/projects/:id/purge', adminOnly, async (req, res, next) => {
    try {
      const id = String(req.params.id || '');
      if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,40}$/.test(id)) return res.status(404).json({ error: 'Not found.' });
      const outcome = await store.updateSections(current => {
        const data = (current.projects && current.projects.data) || {};
        if (!data.deleted || !data.deleted[id]) return { changes: {}, result: { error: 'Only a project in the recycle bin can be deleted for good.' } };
        const deleted = { ...data.deleted };
        delete deleted[id];
        const next = { ...data, projects: (data.projects || []).filter(p => p.id !== id), deleted, purged: [...new Set([...(data.purged || []), id])] };
        const names = Object.keys(current).filter(n => {
          const m = /^([A-Za-z_]+)@(.+)$/.exec(n);
          return m ? m[2] === id && PROJECT_SCOPED.has(m[1]) : id === 'P1' && PROJECT_SCOPED.has(n);
        });
        return { changes: { projects: next }, result: { names } };
      });
      if (outcome.result.error) return res.status(400).json({ error: outcome.result.error });
      await store.deleteProjectData(outcome.result.names, id);
      await store.setOpenAlerts(id, []);
      return res.json({ ok: true, projects: outcome.sections.projects });
    } catch (err) { return next(err); }
  });

  // Goes back to the sample data; users, passwords and the department log are not touched
  api.delete('/state', adminOnly, async (req, res, next) => {
    try { await store.clearSections(); res.json({ ok: true }); } catch (err) { next(err); }
  });

  api.use((req, res) => res.status(404).json({ error: 'Not found.' }));
  // Errors are logged here and never shown in detail to the browser
  api.use((err, req, res, next) => {
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That is too large to save.' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'That request could not be read.' });
    console.error('[shellflow]', err.message);
    return res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
  });

  app.use('/api', api);
  app.use(express.static(path.join(__dirname, '..', 'public'), { etag: true, setHeaders: res => res.set('Cache-Control', 'no-cache') }));
  app.locals.store = store;
  app.locals.ready = ready;
  return app;
}

module.exports = { createApp, ROLES };
