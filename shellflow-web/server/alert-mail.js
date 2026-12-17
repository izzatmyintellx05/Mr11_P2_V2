// Alert emails. Alerts are worked out in the browser, so each page reports its project's open alerts
// (POST /api/alerts/report). The server checks them against alert-rules.js, keeps the open list, and:
//   - emails a new HIGH alert straight away to each person it is for, once
//   - once a day (Vercel Cron, GET /api/cron/digest) emails each person a summary of their open alerts
// Who an alert is for follows the bell: the people in its departments, minus the kinds switched off for
// them; Management gets every high alert. Full admins are emailed high alerts only.
const { ALERT_RULES, ALERT_DEPTS } = require('./alert-rules');

const MAX_ALERTS = 300;
const MAX_SENDS = 20; // per request, to stay inside the serverless time limit; the rest go next time
const SEVERITIES = ['HIGH', 'MEDIUM', 'LOW'];
const ALERT_ID = /^[A-Za-z0-9_:. -]{1,120}$/;
const PROJECT = /^[A-Za-z0-9][A-Za-z0-9-]{0,40}$/;
const NOT_REAL = /@[^@]*\.(test|demo|invalid|localhost)$/i;

const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DEPT_NAMES = { CEO: 'Management', BD: 'BD', FINANCE: 'Finance', SHELLPLAN: 'Shell Plan', DESIGN: 'Design', PLANNING: 'Planning', PRODUCTION: 'Production', DISPATCH: 'Dispatch', SITE: 'Site' };

// Checks what a page reported. The departments come from alert-rules.js, not from the page,
// except for kinds that belong to whichever department they are about (reminders, updates).
function cleanReport(body, reporter) {
  const project = body && body.project;
  if (typeof project !== 'string' || !PROJECT.test(project)) return { error: 'Choose a project.' };
  if (!Array.isArray(body.alerts) || body.alerts.length > MAX_ALERTS) return { error: 'That alert list could not be read.' };
  const projectName = clean(body.projectName, 120) || project;
  const seen = new Set();
  const alerts = [];
  for (const a of body.alerts) {
    const rule = a && ALERT_RULES[a.rule];
    if (!rule || typeof a.id !== 'string' || !ALERT_ID.test(a.id) || !a.id.startsWith(`${a.rule}:`) || seen.has(a.id)) return { error: 'That alert list could not be read.' };
    seen.add(a.id);
    let depts = rule.depts === '*' ? (Array.isArray(a.depts) ? a.depts.filter(d => ALERT_DEPTS.includes(d)).slice(0, 3) : []) : rule.depts.slice();
    const severity = SEVERITIES.includes(a.severity) && (a.severity !== 'HIGH' || rule.high) ? a.severity : 'MEDIUM';
    if (severity === 'HIGH' && depts.length) depts = [...depts, 'CEO'];
    alerts.push({ key: `${project}|${a.id}`, project, projectName, id: a.id, rule: a.rule, severity, depts: [...new Set(depts)], message: clean(a.message, 300), by: reporter });
  }
  return { project, alerts };
}

function isFor(user, alert) {
  if (!user.active || NOT_REAL.test(user.email)) return false;
  if (user.roles.includes('ADMIN')) return alert.severity === 'HIGH';
  return !(user.alertsOff || []).includes(alert.rule) && alert.depts.some(d => user.roles.includes(d));
}

const forWhom = alert => (alert.depts.length ? alert.depts.map(d => DEPT_NAMES[d] || d).join(', ') : 'Administrators');
const footer = site => ({
  text: `\n\nOpen MR11: ${site}\nYou get this because of your departments. Your head of department can change which alerts you get.`,
  html: `<p style="margin-top:20px"><a href="${esc(site)}" style="background:#047857;color:#fff;padding:8px 14px;border-radius:6px;text-decoration:none;font-weight:600">Open MR11</a></p>
    <p style="color:#64748b;font-size:12px;margin-top:20px">You get this because of your departments. Your head of department can change which alerts you get.</p>`
});
const wrap = inner => `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;color:#0f172a;max-width:600px">${inner}</div>`;

function highEmail(alert, site) {
  const name = ALERT_RULES[alert.rule].name;
  const f = footer(site);
  return {
    subject: `[MR11] High alert: ${name} (${alert.projectName})`,
    text: `High alert on ${alert.projectName}\n\n${alert.message}\n\nKind: ${name}\nFor: ${forWhom(alert)}${f.text}`,
    html: wrap(`<p style="margin:0 0 6px"><span style="background:#ffe4e6;color:#be123c;font-weight:700;padding:2px 8px;border-radius:4px;font-size:12px">HIGH</span> <strong>${esc(alert.projectName)}</strong></p>
      <p style="font-size:15px;margin:10px 0">${esc(alert.message)}</p>
      <p style="color:#475569;font-size:13px;margin:0">${esc(name)} · for ${esc(forWhom(alert))}</p>${f.html}`)
  };
}

function digestEmail(user, alerts, site, date) {
  const order = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  const list = alerts.slice().sort((a, b) => order[a.severity] - order[b.severity] || a.projectName.localeCompare(b.projectName));
  const high = list.filter(a => a.severity === 'HIGH').length;
  const f = footer(site);
  const tone = { HIGH: ['#ffe4e6', '#be123c'], MEDIUM: ['#fef3c7', '#b45309'], LOW: ['#f1f5f9', '#475569'] };
  const rows = list.map(a => `<tr><td style="padding:6px 8px;border-top:1px solid #e2e8f0;vertical-align:top"><span style="background:${tone[a.severity][0]};color:${tone[a.severity][1]};font-weight:700;padding:1px 6px;border-radius:4px;font-size:11px">${a.severity}</span></td>
      <td style="padding:6px 8px;border-top:1px solid #e2e8f0"><strong>${esc(a.projectName)}</strong><br>${esc(a.message)}<br><span style="color:#64748b;font-size:12px">${esc(ALERT_RULES[a.rule].name)}</span></td></tr>`).join('');
  return {
    subject: `[MR11] ${list.length} open alert${list.length === 1 ? '' : 's'}${high ? `, ${high} high` : ''} (${date})`,
    text: `Hello ${user.name},\n\nYour open MR11 alerts on ${date}:\n\n${list.map(a => `- ${a.severity} · ${a.projectName}: ${a.message}`).join('\n')}${f.text}`,
    html: wrap(`<p>Hello ${esc(user.name)},</p><p>Your open MR11 alerts on ${esc(date)}:</p><table style="border-collapse:collapse;width:100%">${rows}</table>${f.html}`)
  };
}

// Sends one email per person, at most once per key. A failed send is released, so it is tried again later.
async function sendOnce({ store, mailer, key, user, mail, budget }) {
  if (mailer.mode === 'off') { await mailer.send({ to: user.email, ...mail }); return 'off'; }
  if (budget.left <= 0) return 'later';
  if (!(await store.claimMail(key, user.id))) return 'done';
  budget.left -= 1;
  try { return await mailer.send({ to: user.email, ...mail }); } catch (err) {
    await store.releaseMail(key, user.id);
    console.error('[shellflow] Email failed:', err.message);
    return 'failed';
  }
}

async function handleReport({ store, mailer, body, reporter, site }) {
  const report = cleanReport(body, reporter);
  if (report.error) return report;
  const highs = report.alerts.filter(a => a.severity === 'HIGH');
  // Off (a preview, or no SMTP): nothing is stored, so the live site still emails these later
  if (mailer.mode === 'off') {
    if (highs.length) console.log(`[shellflow] Email is off (${mailer.why}): ${highs.length} high alert(s) on ${report.project} not emailed`);
    return { open: report.alerts.length, emails: { off: highs.length } };
  }
  await store.setOpenAlerts(report.project, report.alerts);
  const counts = {};
  if (highs.length) {
    const users = await store.listUsers();
    const done = await store.mailedFor(highs.map(a => a.key));
    const budget = { left: MAX_SENDS };
    for (const alert of highs) {
      for (const user of users.filter(u => isFor(u, alert) && !done.has(`${alert.key}\u0000${u.id}`))) {
        const r = await sendOnce({ store, mailer, key: alert.key, user, mail: highEmail(alert, site), budget });
        counts[r] = (counts[r] || 0) + 1;
      }
    }
  }
  return { open: report.alerts.length, emails: counts };
}

async function sendDigest({ store, mailer, site, today }) {
  if (mailer.mode === 'off') return { emails: { off: 1 } };
  const [users, alerts] = await Promise.all([store.listUsers(), store.listOpenAlerts()]);
  const budget = { left: 100 };
  const counts = {};
  for (const user of users) {
    const seen = user.alertsSeen || [];
    const mine = alerts.filter(a => ALERT_RULES[a.rule] && isFor(user, a) && !seen.includes(a.id));
    if (!mine.length) continue;
    const r = await sendOnce({ store, mailer, key: `digest:${today}`, user, mail: digestEmail(user, mine, site, today), budget });
    counts[r] = (counts[r] || 0) + 1;
  }
  await store.pruneMail(60);
  return { emails: counts };
}

module.exports = { cleanReport, isFor, handleReport, sendDigest, highEmail, digestEmail };
