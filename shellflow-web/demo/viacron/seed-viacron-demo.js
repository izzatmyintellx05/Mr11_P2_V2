// Adds made-up demo projects to a LOCAL ShellFlow site, so the Viacron upload (Production page)
// can be tried with the sample files in this folder. See README.md here for the steps.
//
// Each project is created through the app's own flows, signed in with quick login like the
// departments: BD adds the project, its lines (streams) and its short name; Planning releases it
// to Production (one is held back). The names are made up; the sample files use the same ones.
//
// Safety: it only talks to a local address, and it refuses to run when .env has DATABASE_URL or
// POSTGRES_URL, because that database may be the live site's (the preview and live site share one).
// It backs up data/store.json once to data/store.before-viacron-demo.json before it changes anything.
// Running it twice is harmless: projects that already exist (same name) are skipped.
const fs = require('fs');
const os = require('os');
const path = require('path');
let puppeteer;
try { puppeteer = require('puppeteer-core'); } catch {
  console.error('puppeteer-core is not installed. In shellflow-web, run:  npm install --no-save puppeteer-core');
  process.exit(1);
}

const APP = path.resolve(__dirname, '..', '..');
const ENV = Object.fromEntries((fs.existsSync(path.join(APP, '.env')) ? fs.readFileSync(path.join(APP, '.env'), 'utf8') : '')
  .split(/\r?\n/).map(l => /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(l)).filter(Boolean).map(m => [m[1], m[2].replace(/^["']|["']$/g, '')]));
const SITE = process.env.SITE || `http://localhost:${ENV.PORT || 3000}`;
const STORE = path.join(APP, 'data', 'store.json');
const BACKUP = path.join(APP, 'data', 'store.before-viacron-demo.json');
const CHROME = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
].find(p => fs.existsSync(p));

const line = (id, stream, blocks, formwork, product, m2) => ({ id, stream, blocks, formwork, product, m2, price: null, needsPrice: true });
const MIVAN = 'MIVAN/MONOLITIC FORMWORK', DECK = 'QUICK DECK / LIGHTDECK', VERT = 'VERTICAL FORMWORK / VERTIPRO';
// case: what it shows in the upload dialog
const PROJECTS = [
  { name: 'Harbour Point Residences', short: 'ITPL', no: '260201', country: 'India', pic: 'Alex Tan', release: true,
    case: 'Exact match, one line: everything goes on it',
    lines: [line('L1', 'Stream 1', 'Tower 1', MIVAN, 'MFE New', 2400)] },
  { name: 'Megah Central Towers', short: 'MEG', no: '260211', country: 'India', pic: 'Alex Tan', release: true,
    case: 'Exact match, two streams: S1 goes to Stream 1, S2 to Stream 2',
    lines: [line('L1', 'Stream 1', 'Block A', MIVAN, 'MFE New', 1200), line('L2', 'Stream 2', 'Block B', MIVAN, 'MFE New', 3000)] },
  { name: 'Celestia Park Residences', short: 'TCP', no: '260223', country: 'India', pic: 'Alex Tan', release: true,
    case: 'Exact match, but Viacron has S5 and MR11 has no Stream 5: asks once for the line',
    lines: [line('L1', 'Stream 3', 'Block C', MIVAN, 'MFE New', 900), line('L2', 'Stream 4', 'Block D', DECK, 'MFE New', 400)] },
  { name: 'Arte Kepong', short: 'ARTEK', no: '260231', country: 'Malaysia (MY)', pic: 'Alex Tan', release: true,
    case: 'Exact match, two lines on Stream 1: asks which one for S1; S2 goes by itself',
    lines: [line('L1', 'Stream 1', 'Podium', MIVAN, 'MFE New', 500), line('L2', 'Stream 1', 'Podium', VERT, 'MFE New', 200), line('L3', 'Stream 2', 'Tower', MIVAN, 'MFE New', 800)] },
  { name: 'Montaire Heights', short: 'MTR', no: '260241', country: 'India', pic: 'Alex Tan', release: true,
    case: 'Mismatch: MR11 says MTR, Viacron says MON. Pick it once, then it is remembered (blue box)',
    lines: [line('L1', 'Stream 1', 'Tower A', MIVAN, 'MFE New', 5000)] },
  { name: 'Quarter Life Suites', short: 'TFH', no: '260251', country: 'Malaysia (MY)', pic: 'Alex Tan', release: true,
    case: 'Mismatch: MR11 says TFH, Viacron says 25H. Once picked, its S2 goes to Stream 2',
    lines: [line('L1', 'Stream 1', 'Block A', MIVAN, 'MFE New', 300), line('L2', 'Stream 2', 'Block B', MIVAN, 'MFE New', 300)] },
  { name: 'Sentosa Lakeside Villas', short: '', no: '260261', country: 'Malaysia (MY)', pic: 'Alex Tan', release: true,
    case: 'No short name yet: shows as "(no short name yet)" in the project list',
    lines: [line('L1', 'Stream 1', 'Villas', MIVAN, 'MFE New', 1500)] },
  { name: 'Kenanga Nagar Homes', short: 'KN', no: '260274', country: 'India', pic: 'Alex Tan', release: false,
    case: 'Exact match but not released to Production: saved, with a note that it is not shown yet',
    lines: [line('L1', 'Stream 4', 'Phase 1', MIVAN, 'MFE New', 600), line('L2', 'Stream 5', 'Phase 2', MIVAN, 'MFE New', 1800)] }
];

const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  // Only a local site with its data in data/store.json, never a database that may be the live one
  if (ENV.DATABASE_URL || ENV.POSTGRES_URL) { console.error('Refused: .env has DATABASE_URL or POSTGRES_URL. That database may be the live site\'s. Blank them in .env (data is then kept in data/store.json), restart npm run dev and run this again.'); process.exit(1); }
  if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(SITE)) { console.error(`Refused: ${SITE} is not a local address.`); process.exit(1); }
  if (!CHROME) { console.error('No Chrome or Edge found. Set CHROME_PATH to your browser and run this again.'); process.exit(1); }
  try { await fetch(SITE); } catch { console.error(`No ShellFlow server at ${SITE}. In shellflow-web, start it with npm run dev, then run this again.`); process.exit(1); }
  if (fs.existsSync(STORE) && !fs.existsSync(BACKUP)) { fs.copyFileSync(STORE, BACKUP); console.log(`Backed up the local data to ${BACKUP}`); }

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-seed-'));
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, userDataDir: profile, args: ['--no-first-run', '--window-size=1400,1000'] });
  const page = await browser.newPage();
  page.on('pageerror', e => console.warn('page error:', e.message));
  page.on('dialog', d => d.dismiss());
  const ready = async () => { await page.waitForFunction("typeof appState !== 'undefined' && typeof window.mr11SwitchProject === 'function' && Array.isArray(window.MR11_PROJECTS)", { timeout: 30000 }); await wait(1500); };
  const save = async () => { await page.evaluate(async () => { await window.mr11SaveNow(); }); await wait(800); await page.evaluate(async () => { await window.mr11SaveNow(); }); await wait(500); };
  // Signs in as a department with quick login, as people do on the demo site
  const loginAs = async role => {
    const status = await page.evaluate(async role => {
      await fetch('/api/logout', { method: 'POST' });
      return (await fetch('/api/demo-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }) })).status;
    }, role);
    if (status !== 200) throw new Error(`Quick login as ${role} was refused. Is DEMO_QUICK_LOGIN=true in .env?`);
    await page.reload({ waitUntil: 'networkidle2' });
    await ready();
  };
  // What the server really holds, so nothing is reported as done when it was not saved
  const serverProjects = () => page.evaluate(async () => {
    const j = await (await fetch('/api/state')).json();
    const secs = (j.data || j).sections || {};
    return { list: secs.projects?.data?.projects || [], planning: secs.planning?.data?.planProduction || {}, shortNames: secs.shortNames?.data?.shortNames || {}, saved: Object.keys(secs) };
  });
  try {
    await page.goto(SITE, { waitUntil: 'networkidle2' });
    // BD adds the projects, their lines and their short names
    await loginAs('BD');
    const startId = await page.evaluate(() => window.MR11_ACTIVE_PROJECT);
    const made = [];

    for (const p of PROJECTS) {
      const existing = (await serverProjects()).list.find(x => x.name === p.name);
      if (existing) { console.log(`= ${p.name} already exists (${existing.id}), skipped`); made.push({ p, id: existing.id }); continue; }
      // The "Add project" dialog's steps, then the switch to the new project (the page reloads)
      const id = await page.evaluate(p => {
        const list = (window.MR11_PROJECTS || []).slice();
        const active = window.MR11_ACTIVE_PROJECT;
        if (!list.some(x => x.id === 'P1')) list.unshift({ id: 'P1', name: active === 'P1' ? appState.projectName : 'Project 1', createdAt: '' });
        if (!list.some(x => x.id === active)) list.push({ id: active, name: appState.projectName, createdAt: '' });
        const id = `P${Date.now().toString(36).toUpperCase()}`;
        list.push({ id, name: p.name, createdAt: DEMO_TODAY });
        window.MR11_PROJECTS = list;
        sessionStorage.setItem('mr11.newProject', JSON.stringify({ name: p.name, nca: p.lines.reduce((a, l) => a + l.m2, 0) }));
        logActivity(`Added project "${p.name}" (demo data for the Viacron upload)`);
        return id;
      }, p);
      await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle2' }), page.evaluate(id => { window.mr11SwitchProject(id, { page: 1 }); }, id)]);
      await ready();
      // BD's details and the lines (with their streams)
      await page.evaluate(p => {
        const set = (id, v) => { const el = document.getElementById(id); if (el) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } };
        set('bd-project-no', p.no); set('bd-country-name', p.country); set('bd-pic-name', p.pic); set('bd-status', 'Confirmed');
        set('bd-streams-input', [...new Set(p.lines.map(l => l.stream))].join(', '));
        set('bd-blocks-input', [...new Set(p.lines.map(l => l.blocks))].join(', '));
        appState.mr11Lines = p.lines.map(l => ({ ...l }));
        propagateBDData();
        refreshAll();
      }, p);
      await save();
      if (p.short) {
        const ok = await page.evaluate((id, p) => window.setProjectShortName(id, p.short, p.name), id, p);
        if (!ok) console.warn(`! ${p.name}: the short name ${p.short} was refused`);
        await save();
      }
      made.push({ p, id });
      console.log(`+ ${p.name} (${id}) ${p.short || '(no short name)'}, ${p.lines.length} line${p.lines.length === 1 ? '' : 's'}`);
    }
    // Back to the project that was open before, so the summaries are all saved
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle2' }), page.evaluate(id => { window.mr11SwitchProject(id); }, startId)]);
    await ready();

    // Planning releases them to Production, or holds one back
    await loginAs('PLANNING');
    await page.evaluate(made => {
      const next = { ...appState.planProduction };
      made.forEach(({ p, id }) => { next[id] = { state: p.release ? 'released' : 'held', date: DEMO_TODAY, by: 'Demo data' }; });
      appState.planProduction = next;
      logActivity('Released the demo projects to Production (demo data for the Viacron upload)');
      refreshAll();
    }, made);
    await save();

    // Check what the server holds, then show what Production sees
    const server = await serverProjects();
    const problems = made.filter(({ p, id }) => !server.list.some(x => x.id === id) || !server.saved.includes(`summary@${id}`) || (p.short && server.shortNames[id] !== p.short) || server.planning[id]?.state !== (p.release ? 'released' : 'held'));
    if (problems.length) throw new Error(`Not everything was saved: ${problems.map(x => x.p.name).join(', ')}`);
    await loginAs('PRODUCTION');
    const check = await page.evaluate(() => window.sfProductionSheet.lines().map(r => `${r.customerProject.trim()} | ${r.shortName || '-'} | ${r._line.stream} ${r._line.blocks || ''} | ${window.sfProductionSheet.shown(r) ? 'in Production' : 'held back'}`));
    console.log('\nSaved and checked on the server. The Production sheet has these lines:\n  ' + [...new Set(check)].join('\n  '));
    console.log('\nWhat each project shows in the upload:\n  ' + made.map(({ p }) => `${p.short || '(none)'} ${p.name}: ${p.case}`).join('\n  '));
  } finally {
    await browser.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch(e => { console.error('SEED FAILED:', e.message); process.exit(1); });
