// Every kind of alert the site raises and which departments get it.
// The server uses this to check which alerts a head of department may switch on or off for a person,
// and the page (src/index.html includes this file) uses it to work out who each alert is for.
//
// depts: the departments that get it. '*' means the department it is about (a reminder's department,
// or whoever entered an update). An empty list means full admins only.
// high: it can be a high alert. Management (CEO) gets every high alert as well.
const ALERT_RULES = {
  PRODUCTION_OVER_CAPACITY: { name: 'Plant over capacity in a month', depts: ['BD', 'PLANNING'], high: true },
  DESIGN_OVER_CAPACITY: { name: 'Design over capacity in a month', depts: ['DESIGN', 'SHELLPLAN'] },
  REMINDER_OVERDUE: { name: 'A reminder is overdue', depts: '*' },
  REMINDER_SOON: { name: 'A reminder is due soon', depts: '*' },
  LORRY_LATE: { name: 'A lorry is late leaving', depts: ['DISPATCH'] },
  LORRY_GATE: { name: 'A lorry is booked on a row that is no longer green', depts: ['DISPATCH'], high: true },
  LORRY_OVERLOAD: { name: 'A lorry is loaded over capacity', depts: ['DISPATCH'] },
  DISPATCH_NOT_READY: { name: 'Dispatched while the gate is not green', depts: ['DISPATCH'], high: true },
  LORRY_STOCK_SHORT: { name: 'Booked loads exceed produced stock', depts: ['DISPATCH'], high: true },
  PAYMENT_HOLD: { name: 'Produced stock waiting on the advance', depts: ['FINANCE'] },
  PAYMENT_OVERDUE: { name: 'The advance is overdue', depts: ['FINANCE'], high: true },
  RECON_VARIANCE: { name: 'The 4-way reconciliation does not match', depts: ['PLANNING', 'DISPATCH'], high: true },
  DISPATCH_BEFORE_SHELLPLAN: { name: 'Dispatched with no shell-plan approval date', depts: ['SHELLPLAN'], high: true },
  SITE_DISPATCH_MISMATCH: { name: 'Site progress is ahead of what was shipped', depts: ['DISPATCH', 'SITE'], high: true },
  PAYMENT_REPORTED: { name: 'A payment was reported from the field', depts: ['FINANCE'], high: true },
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
