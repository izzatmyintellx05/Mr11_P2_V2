// Where users and shared data live: PostgreSQL when DATABASE_URL is set, otherwise a JSON file.
const fs = require('fs');
const path = require('path');

const userColumns = {
  name: 'name', email: 'email', passwordHash: 'password_hash', roles: 'roles', mustChangePassword: 'must_change_password',
  active: 'active', isProtected: 'is_protected', sessionVersion: 'session_version', failedLogins: 'failed_logins', lockedUntil: 'locked_until',
  title: 'title', headOf: 'head_of', alertsOff: 'alerts_off', alertsSeen: 'alerts_seen'
};

class FileStore {
  constructor(dir) {
    this.file = path.join(dir, 'store.json');
    fs.mkdirSync(dir, { recursive: true });
    this.data = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : { users: [], sections: {} };
    this.queue = Promise.resolve();
  }
  init() { return Promise.resolve(); }
  flush() {
    const temp = `${this.file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(this.data));
    fs.renameSync(temp, this.file);
  }
  // Runs one change at a time, so two requests cannot overwrite each other
  locked(fn) {
    const run = this.queue.then(fn);
    this.queue = run.catch(() => {});
    return run;
  }
  async listUsers() { return this.data.users.map(u => ({ ...u })); }
  async countUsers() { return this.data.users.length; }
  async getUserById(id) { const u = this.data.users.find(x => x.id === id); return u ? { ...u } : null; }
  async getUserByEmail(email) { const u = this.data.users.find(x => x.email === email); return u ? { ...u } : null; }
  createUser(user) {
    return this.locked(() => {
      if (this.data.users.some(u => u.email === user.email)) { const e = new Error('duplicate'); e.code = 'DUPLICATE'; throw e; }
      this.data.users.push(user);
      this.flush();
      return { ...user };
    });
  }
  updateUser(id, patch) {
    return this.locked(() => {
      const u = this.data.users.find(x => x.id === id);
      if (!u) return null;
      Object.assign(u, patch);
      this.flush();
      return { ...u };
    });
  }
  deleteUser(id) {
    return this.locked(() => {
      this.data.users = this.data.users.filter(u => u.id !== id);
      this.flush();
    });
  }
  // Sessions ended by signing out, kept until they would have run out anyway
  endSession(key, until) {
    return this.locked(() => {
      const ended = Object.entries(this.data.ended || {}).filter(([, t]) => t > Date.now());
      this.data.ended = Object.fromEntries([...ended, [key, until]]);
      this.flush();
    });
  }
  async isSessionEnded(key) { return !!(this.data.ended || {})[key]; }
  async getSections() { return JSON.parse(JSON.stringify(this.data.sections)); }
  // fn receives the current sections and returns { name: { data } } to save; each saved section's version goes up
  updateSections(fn) {
    return this.locked(async () => {
      const current = JSON.parse(JSON.stringify(this.data.sections));
      const { changes, result, log = [] } = await fn(current);
      Object.entries(changes).forEach(([name, data]) => {
        this.data.sections[name] = { data, version: (this.data.sections[name]?.version || 0) + 1 };
      });
      this.pushLog(log);
      if (Object.keys(changes).length) this.flush();
      return { result, sections: JSON.parse(JSON.stringify(this.data.sections)) };
    });
  }
  // A project deleted for good: its own sections and its documents
  deleteProjectData(names, project) {
    return this.locked(() => {
      names.forEach(n => { delete this.data.sections[n]; });
      Object.keys(this.data.files || {}).forEach(id => { if (this.data.files[id].project === project) delete this.data.files[id]; });
      this.flush();
    });
  }
  clearSections() {
    return this.locked(() => {
      this.data.sections = {};
      this.flush();
    });
  }
  // The department log only ever grows
  pushLog(rows) {
    if (!rows.length) return;
    const log = this.data.log = this.data.log || [];
    const seen = new Set(log.map(r => r.key));
    rows.forEach(r => { if (!seen.has(r.key)) { seen.add(r.key); log.push({ ...r }); } });
  }
  addLog(rows) { return this.locked(() => { this.pushLog(rows); this.flush(); }); }
  async logIsEmpty() { return !(this.data.log || []).length; }
  async listLog(from, to, limit) {
    const log = this.data.log || [];
    const rows = log.map((r, i) => [r, i]).filter(([r]) => r.day >= from && r.day <= to).sort((a, b) => b[0].at - a[0].at || b[1] - a[1]).slice(0, limit);
    return { rows: rows.map(([{ key, at, ...r }]) => r), first: log.reduce((a, r) => (!a || r.day < a ? r.day : a), '') };
  }
  // Attached documents, kept apart from the shared data so loading the page stays quick
  putFile(file) { return this.locked(() => { (this.data.files = this.data.files || {})[file.id] = { ...file }; this.flush(); }); }
  async getFile(id) { const f = (this.data.files || {})[id]; return f ? { ...f } : null; }
  deleteFile(id) { return this.locked(() => { if (this.data.files) delete this.data.files[id]; this.flush(); }); }
  // Open alerts, as last reported by a page of that project. Returns the ones that were not open before.
  setOpenAlerts(project, alerts) {
    return this.locked(() => {
      const all = this.data.alerts = this.data.alerts || {};
      const keep = new Set(alerts.map(a => a.key));
      Object.keys(all).forEach(k => { if (all[k].project === project && !keep.has(k)) delete all[k]; });
      const opened = [];
      alerts.forEach(a => {
        if (all[a.key]) Object.assign(all[a.key], { severity: a.severity, depts: a.depts, message: a.message, projectName: a.projectName });
        else { all[a.key] = { ...a, openedAt: Date.now() }; opened.push({ ...all[a.key] }); }
      });
      this.flush();
      return opened;
    });
  }
  async listOpenAlerts() { return Object.values(this.data.alerts || {}).map(a => ({ ...a })); }
  // Who has been emailed about what: true only for the first claim, so nobody gets the same email twice
  claimMail(key, userId) {
    return this.locked(() => {
      const mail = this.data.alertMail = this.data.alertMail || {};
      const k = `${key}\u0000${userId}`;
      if (mail[k]) return false;
      mail[k] = Date.now();
      this.flush();
      return true;
    });
  }
  // Which of these alerts were already emailed to whom, as a set of key + NUL + user id
  async mailedFor(keys) { const mail = this.data.alertMail || {}; return new Set(Object.keys(mail).filter(k => keys.includes(k.split('\u0000')[0]))); }
  releaseMail(key, userId) { return this.locked(() => { if (this.data.alertMail) delete this.data.alertMail[`${key}\u0000${userId}`]; this.flush(); }); }
  pruneMail(days) {
    return this.locked(() => {
      const cut = Date.now() - days * 86400000;
      const mail = this.data.alertMail || {};
      Object.keys(mail).forEach(k => { if (mail[k] < cut) delete mail[k]; });
      this.flush();
    });
  }
}

class PgStore {
  constructor(url) {
    const { Pool } = require('pg');
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    // Hosted Postgres such as Supabase needs TLS; DATABASE_CA_CERT turns on full certificate checks
    const ca = process.env.DATABASE_CA_CERT;
    const clean = url.replace(/([?&])sslmode=[^&]*&?/, '$1').replace(/[?&]$/, '');
    this.pool = new Pool({
      connectionString: clean,
      max: Number(process.env.DATABASE_POOL_SIZE) || 3,
      ssl: local ? false : ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false }
    });
  }
  async init() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS sf_users (
        id text PRIMARY KEY,
        name text NOT NULL,
        email text NOT NULL UNIQUE,
        password_hash text NOT NULL,
        roles jsonb NOT NULL,
        must_change_password boolean NOT NULL DEFAULT true,
        active boolean NOT NULL DEFAULT true,
        is_protected boolean NOT NULL DEFAULT false,
        session_version integer NOT NULL DEFAULT 1,
        failed_logins integer NOT NULL DEFAULT 0,
        locked_until bigint NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      -- Added 14 Dec 2026: a person's role (a job title, free text) and the departments they head
      ALTER TABLE sf_users ADD COLUMN IF NOT EXISTS title text NOT NULL DEFAULT '';
      ALTER TABLE sf_users ADD COLUMN IF NOT EXISTS head_of jsonb NOT NULL DEFAULT '[]';
      -- Added 14 Dec 2026: the kinds of alert a head switched off for this person, and the alerts this person has seen
      ALTER TABLE sf_users ADD COLUMN IF NOT EXISTS alerts_off jsonb NOT NULL DEFAULT '[]';
      ALTER TABLE sf_users ADD COLUMN IF NOT EXISTS alerts_seen jsonb NOT NULL DEFAULT '[]';
      -- The first try at department admins (one department each) was replaced by head_of before it was used
      ALTER TABLE sf_users DROP COLUMN IF EXISTS department;
      ALTER TABLE sf_users DROP COLUMN IF EXISTS dept_admin;
      CREATE TABLE IF NOT EXISTS sf_sections (
        name text PRIMARY KEY,
        data jsonb NOT NULL,
        version integer NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      -- Added 14 Dec 2026 for alert emails: the open alerts pages last reported, and who was emailed about what
      CREATE TABLE IF NOT EXISTS sf_alerts (
        key text PRIMARY KEY,
        project text NOT NULL,
        data jsonb NOT NULL,
        opened_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS sf_alert_mail (
        key text NOT NULL,
        user_id text NOT NULL,
        sent_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (key, user_id)
      );
      CREATE TABLE IF NOT EXISTS sf_files (
        id text PRIMARY KEY,
        project text NOT NULL,
        dept text NOT NULL,
        name text NOT NULL,
        type text NOT NULL,
        size integer NOT NULL,
        data bytea NOT NULL,
        by_name text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      -- Added 23 Dec 2026: the department log, every logged change with its department and day
      CREATE TABLE IF NOT EXISTS sf_log (
        id bigserial PRIMARY KEY,
        key text NOT NULL UNIQUE,
        at timestamptz NOT NULL,
        day text NOT NULL,
        time text NOT NULL,
        dept text NOT NULL,
        who text NOT NULL,
        project text NOT NULL,
        what text NOT NULL
      );
      CREATE INDEX IF NOT EXISTS sf_log_day ON sf_log (day);
      -- Added 23 Dec 2026: sessions ended by signing out, kept until they would have run out anyway
      CREATE TABLE IF NOT EXISTS sf_ended_sessions (
        key text PRIMARY KEY,
        until bigint NOT NULL
      );`);
  }
  async addLog(rows, client = this.pool) {
    await client.query(
      `INSERT INTO sf_log (key, at, day, time, dept, who, project, what)
       SELECT key, to_timestamp(at / 1000.0), day, time, dept, who, project, what
       FROM jsonb_to_recordset($1::jsonb) AS r(key text, at double precision, day text, time text, dept text, who text, project text, what text)
       ON CONFLICT (key) DO NOTHING`, [JSON.stringify(rows)]);
  }
  async logIsEmpty() { return !(await this.pool.query('SELECT 1 FROM sf_log LIMIT 1')).rowCount; }
  async listLog(from, to, limit) {
    const { rows } = await this.pool.query('SELECT day, time, dept, who, project, what FROM sf_log WHERE day BETWEEN $1 AND $2 ORDER BY at DESC, id DESC LIMIT $3', [from, to, limit]);
    const first = (await this.pool.query('SELECT min(day) AS first FROM sf_log')).rows[0].first || '';
    return { rows, first };
  }
  async putFile(f) {
    await this.pool.query('INSERT INTO sf_files (id, project, dept, name, type, size, data, by_name) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [f.id, f.project, f.dept, f.name, f.type, f.size, Buffer.from(f.data, 'base64'), f.by]);
  }
  async getFile(id) {
    const r = (await this.pool.query('SELECT * FROM sf_files WHERE id = $1', [id])).rows[0];
    return r ? { id: r.id, project: r.project, dept: r.dept, name: r.name, type: r.type, size: r.size, data: r.data.toString('base64'), by: r.by_name } : null;
  }
  async deleteFile(id) { await this.pool.query('DELETE FROM sf_files WHERE id = $1', [id]); }
  row(r) {
    return r && {
      id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, roles: r.roles, mustChangePassword: r.must_change_password,
      active: r.active, isProtected: r.is_protected, sessionVersion: r.session_version, failedLogins: r.failed_logins, lockedUntil: Number(r.locked_until),
      title: r.title || '', headOf: Array.isArray(r.head_of) ? r.head_of : [],
      alertsOff: Array.isArray(r.alerts_off) ? r.alerts_off : [], alertsSeen: Array.isArray(r.alerts_seen) ? r.alerts_seen : []
    };
  }
  async listUsers() { return (await this.pool.query('SELECT * FROM sf_users ORDER BY created_at, email')).rows.map(r => this.row(r)); }
  async countUsers() { return (await this.pool.query('SELECT count(*)::int AS n FROM sf_users')).rows[0].n; }
  async getUserById(id) { return this.row((await this.pool.query('SELECT * FROM sf_users WHERE id = $1', [id])).rows[0]) || null; }
  async getUserByEmail(email) { return this.row((await this.pool.query('SELECT * FROM sf_users WHERE email = $1', [email])).rows[0]) || null; }
  async createUser(u) {
    try {
      const { rows } = await this.pool.query(
        `INSERT INTO sf_users (id, name, email, password_hash, roles, must_change_password, active, is_protected, session_version, failed_logins, locked_until, title, head_of)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
        [u.id, u.name, u.email, u.passwordHash, JSON.stringify(u.roles), u.mustChangePassword, u.active, u.isProtected, u.sessionVersion, u.failedLogins, u.lockedUntil, u.title || '', JSON.stringify(u.headOf || [])]
      );
      return this.row(rows[0]);
    } catch (err) {
      if (err.code === '23505') { const e = new Error('duplicate'); e.code = 'DUPLICATE'; throw e; }
      throw err;
    }
  }
  async updateUser(id, patch) {
    const keys = Object.keys(patch).filter(k => userColumns[k]);
    if (!keys.length) return this.getUserById(id);
    const sets = keys.map((k, i) => `${userColumns[k]} = $${i + 2}`).join(', ');
    const values = keys.map(k => (['roles', 'headOf', 'alertsOff', 'alertsSeen'].includes(k) ? JSON.stringify(patch[k]) : patch[k]));
    const { rows } = await this.pool.query(`UPDATE sf_users SET ${sets} WHERE id = $1 RETURNING *`, [id, ...values]);
    return this.row(rows[0]) || null;
  }
  async deleteUser(id) { await this.pool.query('DELETE FROM sf_users WHERE id = $1', [id]); }
  async endSession(key, until) {
    await this.pool.query('DELETE FROM sf_ended_sessions WHERE until < $1', [Date.now()]);
    await this.pool.query('INSERT INTO sf_ended_sessions (key, until) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', [key, until]);
  }
  async isSessionEnded(key) { return !!(await this.pool.query('SELECT 1 FROM sf_ended_sessions WHERE key = $1', [key])).rowCount; }
  async getSections() {
    const { rows } = await this.pool.query('SELECT name, data, version FROM sf_sections');
    return Object.fromEntries(rows.map(r => [r.name, { data: r.data, version: r.version }]));
  }
  async updateSections(fn) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // A single lock per save keeps merges correct when several server instances run at once
      await client.query('SELECT pg_advisory_xact_lock(727001)');
      const { rows } = await client.query('SELECT name, data, version FROM sf_sections');
      const current = Object.fromEntries(rows.map(r => [r.name, { data: r.data, version: r.version }]));
      const { changes, result, log = [] } = await fn(JSON.parse(JSON.stringify(current)));
      for (const [name, data] of Object.entries(changes)) {
        const version = (current[name]?.version || 0) + 1;
        await client.query(
          `INSERT INTO sf_sections (name, data, version, updated_at) VALUES ($1, $2, $3, now())
           ON CONFLICT (name) DO UPDATE SET data = EXCLUDED.data, version = EXCLUDED.version, updated_at = now()`,
          [name, JSON.stringify(data), version]
        );
        current[name] = { data, version };
      }
      // In the same transaction, so a change and its log entry are saved together or not at all
      if (log.length) await this.addLog(log, client);
      await client.query('COMMIT');
      return { result, sections: current };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
  async clearSections() { await this.pool.query('DELETE FROM sf_sections'); }
  // A project deleted for good: its own sections and its documents
  async deleteProjectData(names, project) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM sf_sections WHERE name = ANY($1::text[])', [names]);
      await client.query('DELETE FROM sf_files WHERE project = $1', [project]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
  async setOpenAlerts(project, alerts) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM sf_alerts WHERE project = $1 AND NOT (key = ANY($2::text[]))', [project, alerts.map(a => a.key)]);
      const opened = [];
      for (const a of alerts) {
        // xmax = 0 only for a row this statement inserted, so it tells new alerts from ones already open
        const { rows } = await client.query(
          `INSERT INTO sf_alerts (key, project, data) VALUES ($1, $2, $3)
           ON CONFLICT (key) DO UPDATE SET data = sf_alerts.data || EXCLUDED.data - 'by'
           RETURNING data, (xmax = 0) AS inserted, extract(epoch from opened_at) * 1000 AS opened`,
          [a.key, project, JSON.stringify(a)]);
        if (rows[0].inserted) opened.push({ ...rows[0].data, openedAt: Number(rows[0].opened) });
      }
      await client.query('COMMIT');
      return opened;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
  async listOpenAlerts() {
    const { rows } = await this.pool.query('SELECT data, extract(epoch from opened_at) * 1000 AS opened FROM sf_alerts');
    return rows.map(r => ({ ...r.data, openedAt: Number(r.opened) }));
  }
  async claimMail(key, userId) {
    const { rowCount } = await this.pool.query('INSERT INTO sf_alert_mail (key, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [key, userId]);
    return rowCount === 1;
  }
  async mailedFor(keys) {
    const { rows } = await this.pool.query('SELECT key, user_id FROM sf_alert_mail WHERE key = ANY($1::text[])', [keys]);
    return new Set(rows.map(r => `${r.key}\u0000${r.user_id}`));
  }
  async releaseMail(key, userId) { await this.pool.query('DELETE FROM sf_alert_mail WHERE key = $1 AND user_id = $2', [key, userId]); }
  async pruneMail(days) { await this.pool.query("DELETE FROM sf_alert_mail WHERE sent_at < now() - make_interval(days => $1)", [days]); }
  close() { return this.pool.end(); }
}

function createStore(env = process.env) {
  const url = env.DATABASE_URL || env.POSTGRES_URL;
  if (url) return new PgStore(url);
  return new FileStore(env.DATA_DIR || path.join(__dirname, '..', 'data'));
}

module.exports = { createStore, FileStore, PgStore };
