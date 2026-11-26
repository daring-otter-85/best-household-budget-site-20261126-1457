// Hearth & Ledger — seed data for the Alvarez household (demo figures).
// Two months of real-looking household figures: income, spending by category,
// savings goals and recurring bills. The app stores edits in localStorage;
// "Reset demo data" in About restores these seeds.
//
// Figures are internally consistent: November 2026 income $8,340.00,
// spending $4,039.64, savings $450.00, left $3,850.36; October 2026 income
// $8,120.00, spending $4,161.44, savings $450.00, left $3,508.56. The
// six-month history below carries the same exact monthly totals.
(function () {
  'use strict';

  var CATEGORIES = ['Housing', 'Groceries', 'Transport', 'Dining', 'Kids', 'Utilities', 'Health', 'Fun', 'Income', 'Savings'];
  var COLORS = {
    Housing: '#6b4fa1', Groceries: '#2e7d4f', Transport: '#237a74', Dining: '#b7791f',
    Kids: '#a13a63', Utilities: '#33507e', Health: '#b3402e', Fun: '#7a5a17',
    Income: '#2e7d4f', Savings: '#2f5d8a'
  };

  // Month metadata: the single source of truth for labels and month lengths.
  // The app derives the month switcher, the "days left" math and the
  // safe-to-spend figure from this table, never from hardcoded values.
  var MONTH_META = {
    '2026-10': { label: 'October 2026', days: 31 },
    '2026-11': { label: 'November 2026', days: 30 }
  };

  // Monthly category budgets (November 2026 plan). Planned total $5,700
  // against $8,340 income leaves a $2,640 cushion before unplanned spending.
  var BUDGETS = {
    Housing: 1850, Groceries: 720, Transport: 380, Dining: 260,
    Utilities: 310, Health: 240, Fun: 200, Savings: 900, Kids: 840
  };

  // One honest line per category: why the plan is what it is. Shown on the
  // Budget page under each category so the numbers read as decisions, not
  // just amounts.
  var BUDGET_NOTES = {
    Housing: 'Rent is fixed at $1,850 — the one number that never moves.',
    Groceries: 'Four weekly shops plus Thanksgiving week, which runs higher.',
    Transport: 'One transit pass and about two tank fills a month.',
    Dining: 'Two takeout nights and one brunch — the flexible line.',
    Kids: 'Daycare is $210 a week; soccer fees land in winter league season.',
    Utilities: 'Power, water and broadband; power varies with the season.',
    Health: 'Pharmacy runs plus one checkup a month, on rotation.',
    Fun: 'Matinees, the library sale, small things the family does together.',
    Savings: 'Payday auto-transfer: $450 on the 1st and 15th, before spending.'
  };

  // November 2026 — income and spending. Amounts in USD.
  var TX_NOV = [
    { d: '2026-11-01', cat: 'Income', payee: 'Marta — salary (City Clinic)', amt: 3850, note: 'Biweekly pay, after tax' },
    { d: '2026-11-01', cat: 'Housing', payee: 'Maple Court Apartments — rent', amt: -1850, note: 'Nov rent, 2-bed' },
    { d: '2026-11-02', cat: 'Groceries', payee: 'GreenMart weekly shop', amt: -142.60, note: 'Produce, pantry, milk' },
    { d: '2026-11-03', cat: 'Transport', payee: 'Metro transit pass — Luis', amt: -98, note: 'Monthly pass' },
    { d: '2026-11-04', cat: 'Kids', payee: 'Sunny Steps daycare', amt: -210, note: 'Week 1, Sofia' },
    { d: '2026-11-05', cat: 'Utilities', payee: 'City Power & Light', amt: -118.40, note: 'Electric, Oct usage' },
    { d: '2026-11-06', cat: 'Dining', payee: 'Taco truck Friday', amt: -38.50, note: 'Family dinner out' },
    { d: '2026-11-07', cat: 'Groceries', payee: 'GreenMart top-up', amt: -64.25, note: 'Bread, eggs, fruit' },
    { d: '2026-11-08', cat: 'Fun', payee: 'Riverside cinema — matinee', amt: -46, note: '2 adults, 2 kids' },
    { d: '2026-11-09', cat: 'Health', payee: 'Corner Pharmacy', amt: -32.80, note: 'Allergy meds' },
    { d: '2026-11-10', cat: 'Transport', payee: 'Shell — gas', amt: -52.10, note: 'Tank fill, sedan' },
    { d: '2026-11-11', cat: 'Kids', payee: 'Sunny Steps daycare', amt: -210, note: 'Week 2, Sofia' },
    { d: '2026-11-12', cat: 'Groceries', payee: 'GreenMart weekly shop', amt: -158.90, note: 'Thanksgiving prep started' },
    { d: '2026-11-13', cat: 'Income', payee: 'Luis — freelance design invoice', amt: 640, note: 'Logo job, paid' },
    { d: '2026-11-14', cat: 'Dining', payee: 'Noodle House', amt: -54.75, note: 'Takeout, busy week' },
    { d: '2026-11-15', cat: 'Income', payee: 'Marta — salary (City Clinic)', amt: 3850, note: 'Biweekly pay, after tax' },
    { d: '2026-11-15', cat: 'Savings', payee: 'Auto-transfer — emergency fund', amt: -450, note: 'Payday auto-save' },
    { d: '2026-11-16', cat: 'Utilities', payee: 'Aqua City Water', amt: -64.20, note: 'Water + sewer' },
    { d: '2026-11-17', cat: 'Kids', payee: 'Kids’ soccer fees — Marco', amt: -85, note: 'Winter league' },
    { d: '2026-11-18', cat: 'Groceries', payee: 'GreenMart weekly shop', amt: -171.30, note: 'Thanksgiving groceries' },
    { d: '2026-11-19', cat: 'Transport', payee: 'Shell — gas', amt: -48.60, note: 'Tank fill' },
    { d: '2026-11-20', cat: 'Health', payee: 'Dental checkup — Marco', amt: -120, note: 'Cleaning + fluoride' },
    { d: '2026-11-21', cat: 'Fun', payee: 'Library book sale + board game', amt: -28.40, note: 'Family game night' },
    { d: '2026-11-22', cat: 'Dining', payee: 'Sunday brunch — Rosie’s', amt: -62.15, note: 'With grandparents' },
    { d: '2026-11-23', cat: 'Groceries', payee: 'GreenMart top-up', amt: -58.70, note: 'Milk, snacks, lunchboxes' },
    { d: '2026-11-24', cat: 'Kids', payee: 'Sunny Steps daycare', amt: -210, note: 'Week 3, Sofia' },
    { d: '2026-11-25', cat: 'Utilities', payee: 'NorthNet Internet', amt: -79.99, note: 'Monthly broadband' },
    { d: '2026-11-26', cat: 'Fun', payee: 'Thanksgiving potluck share', amt: -35, note: 'Dessert + drinks' }
  ];

  // October 2026 — the comparison month.
  var TX_OCT = [
    { d: '2026-10-01', cat: 'Income', payee: 'Marta — salary (City Clinic)', amt: 3850, note: '' },
    { d: '2026-10-01', cat: 'Housing', payee: 'Maple Court Apartments — rent', amt: -1850, note: '' },
    { d: '2026-10-02', cat: 'Groceries', payee: 'GreenMart weekly shop', amt: -151.20, note: '' },
    { d: '2026-10-03', cat: 'Transport', payee: 'Metro transit pass — Luis', amt: -98, note: '' },
    { d: '2026-10-05', cat: 'Utilities', payee: 'City Power & Light', amt: -132.75, note: '' },
    { d: '2026-10-06', cat: 'Kids', payee: 'Sunny Steps daycare', amt: -840, note: '4 weeks, Sofia' },
    { d: '2026-10-08', cat: 'Groceries', payee: 'GreenMart weekly shop', amt: -168.40, note: '' },
    { d: '2026-10-10', cat: 'Dining', payee: 'Pizza night', amt: -44.90, note: '' },
    { d: '2026-10-12', cat: 'Health', payee: 'Eye exam — Luis', amt: -95, note: '' },
    { d: '2026-10-14', cat: 'Transport', payee: 'Shell — gas', amt: -55.30, note: '' },
    { d: '2026-10-15', cat: 'Income', payee: 'Marta — salary (City Clinic)', amt: 3850, note: '' },
    { d: '2026-10-15', cat: 'Savings', payee: 'Auto-transfer — emergency fund', amt: -450, note: '' },
    { d: '2026-10-16', cat: 'Groceries', payee: 'GreenMart weekly shop', amt: -139.80, note: '' },
    { d: '2026-10-18', cat: 'Fun', payee: 'Zoo tickets', amt: -68, note: '' },
    { d: '2026-10-20', cat: 'Utilities', payee: 'Aqua City Water', amt: -61.10, note: '' },
    { d: '2026-10-22', cat: 'Groceries', payee: 'GreenMart weekly shop', amt: -162.55, note: '' },
    { d: '2026-10-24', cat: 'Dining', payee: 'Noodle House', amt: -58.20, note: '' },
    { d: '2026-10-25', cat: 'Utilities', payee: 'NorthNet Internet', amt: -79.99, note: '' },
    { d: '2026-10-27', cat: 'Transport', payee: 'Shell — gas', amt: -49.75, note: '' },
    { d: '2026-10-29', cat: 'Income', payee: 'Luis — freelance design invoice', amt: 420, note: '' },
    { d: '2026-10-30', cat: 'Kids', payee: 'Halloween costumes', amt: -74.50, note: 'Sofia + Marco' },
    { d: '2026-10-31', cat: 'Fun', payee: 'Pumpkin patch', amt: -32, note: '' }
  ];

  var GOALS = [
    { id: 'g1', name: 'Emergency fund', target: 12000, saved: 8450, deadline: '2027-06-30', note: '6 months of essentials, for peace of mind.' },
    { id: 'g2', name: 'Family vacation — coast trip', target: 2400, saved: 1320, deadline: '2027-07-15', note: 'A week at the coast next summer.' },
    { id: 'g3', name: 'Replace the old sedan', target: 9000, saved: 2760, deadline: '2028-01-31', note: 'Reliable used car, cash, no loan.' },
    { id: 'g4', name: 'Kids’ college starter', target: 5000, saved: 1150, deadline: '2029-09-01', note: 'Small monthly habit, started 2025.' }
  ];

  var BILLS = [
    { name: 'Rent — Maple Court', amt: 1850, day: 1, cat: 'Housing', status: 'Paid Nov 1' },
    { name: 'City Power & Light', amt: 118.40, day: 5, cat: 'Utilities', status: 'Paid Nov 5' },
    { name: 'Sunny Steps daycare', amt: 840, day: 4, cat: 'Kids', status: 'Paid weekly' },
    { name: 'NorthNet Internet', amt: 79.99, day: 25, cat: 'Utilities', status: 'Paid Nov 25' },
    { name: 'Aqua City Water', amt: 64.20, day: 16, cat: 'Utilities', status: 'Paid Nov 16' },
    { name: 'Auto insurance', amt: 142, day: 28, cat: 'Transport', status: 'Due Nov 28' }
  ];

  // Six-month spending history for the reports chart (Jun–Nov 2026).
  // October and November carry the exact totals of the ledgers above;
  // earlier months are the household's own rounded records.
  var HISTORY = [
    { m: 'Jun', income: 7980, spent: 5240 }, { m: 'Jul', income: 8120, spent: 5480 },
    { m: 'Aug', income: 7860, spent: 5310 }, { m: 'Sep', income: 8340, spent: 5660 },
    { m: 'Oct', income: 8120, spent: 4161.44 }, { m: 'Nov', income: 8340, spent: 4039.64 }
  ];

  window.HL = {
    CURRENCY: 'USD',
    CATEGORIES: CATEGORIES, COLORS: COLORS, BUDGETS: BUDGETS,
    BUDGET_NOTES: BUDGET_NOTES, MONTH_META: MONTH_META,
    seedTx: { '2026-11': TX_NOV, '2026-10': TX_OCT },
    seedGoals: GOALS, seedBills: BILLS, history: HISTORY,
    months: ['2026-10', '2026-11']
  };
})();
