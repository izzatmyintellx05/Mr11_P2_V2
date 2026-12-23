// The department log: every logged change, kept for good with its department and its day in Malaysia.
// The page keeps only the newest 500 entries of its activity list; this is the full record behind
// the Department Log page. Nothing here edits or removes an entry.
const crypto = require('crypto');

const DEPTS = ['BD', 'FINANCE', 'SHELLPLAN', 'DESIGN', 'PLANNING', 'PRODUCTION', 'DISPATCH', 'SITE', 'CEO'];
const MAX_ROWS = 20000;

// The day and time in Malaysia (UTC+8, no daylight saving)
const malaysia = ms => { const t = new Date(ms + 8 * 3600000).toISOString(); return { day: t.slice(0, 10), time: t.slice(11, 16) }; };
const text = (v, max) => String(v === undefined || v === null ? '' : v).slice(0, max);

// What an entry says about its own department, for entries that carry none
function deptFromText(what) {
  if (/^shell plan\b|^design: .*shell plan/i.test(what)) return 'SHELLPLAN';
  const m = /^(Design|Production|Planning|Dispatch|Finance)\b[^:]{0,30}:/.exec(what);
  if (m) return m[1].toUpperCase();
  if (/^(Containers:|Packaging output)/.test(what)) return 'DISPATCH';
  if (/^(Payment of|Invoice (issued|of)|Added PO|Removed PO)/.test(what)) return 'FINANCE';
  return '';
}
// The page says which department's page a change was made on. That only counts when the person
// belongs to it (administrators work on every page); otherwise the entry goes to their own department.
function deptFor(entry, user) {
  const admin = user.roles.includes('ADMIN');
  const allowed = d => DEPTS.includes(d) && (admin || user.roles.includes(d));
  if (allowed(entry.dept)) return entry.dept;
  const said = deptFromText(entry.what);
  if (allowed(said)) return said;
  return user.roles.find(r => DEPTS.includes(r)) || 'ADMIN';
}

// An evidence entry (Update Log) reads as one sentence
function sentence(kind, e) {
  if (kind !== 'updates') return text(e.what, 2000);
  const label = { PRODUCED: 'Manufactured', PROCESSED: 'Processed', NOTE: 'Note' }[e.kind] || text(e.kind, 40).toLowerCase().replace(/^./, c => c.toUpperCase());
  return text(`${label}: ${text(e.detail, 1500)}${e.ref ? ` (source: ${[e.sourceType, e.ref].filter(Boolean).join(' ')})` : ''}`, 2000);
}
// The same entry sent twice gets the same key, so it is kept once
const keyOf = (kind, e) => {
  const { who, ...rest } = e;
  const sorted = Object.keys(rest).sort().map(k => [k, rest[k]]);
  return crypto.createHash('sha256').update(JSON.stringify([kind, sorted])).digest('hex');
};

// Entries just accepted from a signed-in person; the time is the server's
function rowsFor(kind, entries, user, now = Date.now()) {
  return entries.map(e => {
    const what = sentence(kind, e);
    return { key: keyOf(kind, e), at: now, ...malaysia(now), dept: deptFor({ dept: e.dept, what }, user), who: user.name, project: text(kind === 'updates' ? e.row : e.project, 200), what };
  }).filter(r => r.what).reverse(); // oldest first, as they are kept
}

// The entries kept before this log existed. Their department is only filled in when the text says so
// or the person has exactly one; otherwise it stays blank instead of being guessed.
function oldRows(kind, entries, users) {
  return (entries || []).map(e => {
    const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})$/.exec(String(e.when || ''));
    const at = m ? Date.parse(`${m[1]}T${m[2]}:00+08:00`) : NaN;
    if (!Number.isFinite(at)) return null;
    const what = sentence(kind, e);
    const same = users.filter(u => u.name === e.who);
    const own = same.length === 1 ? same[0].roles : [];
    const dept = deptFromText(what) || (own.length === 1 && DEPTS.includes(own[0]) ? own[0] : '');
    return { key: keyOf(kind, e), at, day: m[1], time: m[2], dept, who: text(e.who, 200), project: text(kind === 'updates' ? e.row : '', 200), what };
  }).filter(r => r && r.what).sort((a, b) => a.at - b.at);
}

// First start with this log: bring in what the page still had
async function importOld(store) {
  if (!(await store.logIsEmpty())) return;
  const sections = await store.getSections();
  const users = await store.listUsers();
  const rows = ['activity', 'updates'].flatMap(k => oldRows(k, sections[k]?.data?.[k], users)).sort((a, b) => a.at - b.at);
  if (rows.length) await store.addLog(rows);
}

module.exports = { DEPTS, MAX_ROWS, malaysia, rowsFor, oldRows, importOld };
