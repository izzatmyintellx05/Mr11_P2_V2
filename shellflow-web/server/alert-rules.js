// Every kind of alert the site raises and which departments get it.
// The server uses this to check which alerts a head of department may switch on or off for a person,
// and the page (src/index.html includes this file) uses it to work out who each alert is for.
//
// depts: the departments that get it. '*' means the department it is about (a reminder's department,
// or whoever entered an update). An empty list means full admins only.
// high: it can be a high alert. Management (CEO) gets every high alert as well.
// (The dispatch gate, 4-way check, site receiving and field payment alerts were removed on 18 Dec 2026)
const ALERT_RULES = {
  PRODUCTION_OVER_CAPACITY: { name: 'Plant over capacity in a month', depts: ['BD', 'PLANNING'], high: true },
  DESIGN_OVER_CAPACITY: { name: 'Design over capacity in a month', depts: ['DESIGN', 'SHELLPLAN'] },
  REMINDER_OVERDUE: { name: 'A reminder is overdue', depts: '*' },
  REMINDER_SOON: { name: 'A reminder is due soon', depts: '*' },
  PAYMENT_HOLD: { name: 'Manufactured stock waiting on the advance', depts: ['FINANCE'] },
  PAYMENT_OVERDUE: { name: 'The advance is overdue', depts: ['FINANCE'], high: true },
  DISPATCH_BEFORE_SHELLPLAN: { name: 'Dispatched with no shell-plan approval date', depts: ['SHELLPLAN'], high: true },
  ACCESSORY_SLA: { name: 'An accessory is past its SLA', depts: ['PRODUCTION', 'DISPATCH'], high: true },
  NCA_CHANGED: { name: 'A new NCA version was saved', depts: ['DESIGN', 'SHELLPLAN', 'PLANNING', 'PRODUCTION', 'DISPATCH'], high: true },
  LME_STALE: { name: "The LME cash price is not today's", depts: [] },
  LME_NO_RATE: { name: 'Variable LME with no contract LME rate', depts: ['BD'] },
  EVIDENCE_MISSING: { name: 'An update has no source', depts: '*' },
  URGENT_INPUT: { name: 'An urgent update was entered', depts: ['FINANCE'], high: true }
};
const ALERT_DEPTS = ['BD', 'FINANCE', 'SHELLPLAN', 'DESIGN', 'PLANNING', 'PRODUCTION', 'DISPATCH', 'SITE'];

// The departments whose people can get this kind of alert (so whose heads can switch it on or off)
function alertRuleDepts(rule) {
  const r = ALERT_RULES[rule];
  if (!r) return [];
  const depts = r.depts === '*' ? ALERT_DEPTS.slice() : r.depts.slice();
  if (r.high && r.depts.length) depts.push('CEO');
  return depts;
}

if (typeof module !== 'undefined' && module.exports) module.exports = { ALERT_RULES, ALERT_DEPTS, alertRuleDepts };
