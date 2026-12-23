// The LME aluminium cash price, read automatically. The LME publishes its official prices once per
// trading day; Westmetall's table of them is freely readable without a key (the source Phase 1 used).
// Nothing about a project is sent. An administrator can still key a price in (Rules page or the
// Master Schedule strip), and a price keyed in for the same day or later is never replaced.
const LME_URL = 'https://www.westmetall.com/en/markdaten.php?action=table&field=LME_Al_cash';
const LME_SOURCE = 'LME official price (Westmetall)';
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const price = s => {
  const n = Number(String(s || '').replace(/,/g, '').trim());
  return Number.isFinite(n) && n > 0 && n <= 100000 ? n : null;
};

// The newest two rows of the table (date, cash settlement, 3-month): the latest cash price, the one
// the trading day before, and the trading day of the latest
function parseWestmetall(html) {
  const rows = [];
  const rowRe = /<tr>\s*<td[^>]*>([^<]+)<\/td>\s*<td[^>]*>([^<]*)<\/td>\s*<td[^>]*>([^<]*)<\/td>/g;
  let m;
  while ((m = rowRe.exec(String(html || ''))) && rows.length < 2) {
    const date = new Date(`${m[1].replace('.', '')} UTC`);
    const cash = price(m[2]);
    if (Number.isNaN(date.getTime()) || cash === null) continue;
    rows.push({ date: date.toISOString().slice(0, 10), cash });
  }
  if (!rows.length) throw new Error('no LME aluminium price in the table');
  return { cash: rows[0].cash, prev: rows[1] ? rows[1].cash : null, date: rows[0].date };
}

async function fetchLme() {
  const res = await fetch(LME_URL, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Mozilla/5.0 (MR11 System)' } });
  if (!res.ok) throw new Error(`answered ${res.status}`);
  return parseWestmetall(await res.text());
}

// What the stored LME price becomes after a reading, or null when nothing changes. A newer reading
// replaces it; otherwise the stored one stays and only "checked" moves to today, so the page knows
// the price is still the latest. An administrator's override stays until the LME publishes a price
// newer than the one it replaced (basis); one from before overrides had a basis stays while it is
// for the same day as the reading or later.
function mergeLme(stored, read, today) {
  const s = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : null;
  if (!read || !DAY.test(String(read.date)) || !(read.cash > 0)) return null;
  const holds = s && (DAY.test(String(s.basis)) ? s.basis >= read.date : DAY.test(String(s.date)) && s.date >= read.date);
  if (holds) return s.checked === today ? null : { ...s, checked: today };
  return {
    value: read.cash,
    prev: Number.isFinite(read.prev) ? read.prev : (s && Number.isFinite(s.value) ? s.value : null),
    date: read.date,
    by: LME_SOURCE,
    auto: true,
    checked: today
  };
}

module.exports = { parseWestmetall, fetchLme, mergeLme, LME_SOURCE };
