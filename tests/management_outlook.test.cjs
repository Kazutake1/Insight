'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const { project } = require('../insight_management_outlook_v1.js');

const DAY = 86_400_000;
const END = Date.parse('2026-05-14');
const READINESS = { confirmed: true, pending: false, held: false, conflict: false, dirty: false };
const date = ms => new Date(ms).toISOString().slice(0, 10);
const metric = (q, name = 'salesYen', store = 0) => project(q).stores[store].metrics[name];

function fixture(ids = ['a']) {
  const q = {
    snapshot: { stores: Object.fromEntries(ids.map(id => [id, { years: [2025, 2026], data: {} }])) },
    readiness: { ...READINESS }, nowMs: Date.parse('2026-05-15T00:00:00+09:00'),
    storeIds: ids, explicitZeros: {}, targets: {},
  };
  for (const id of ids) for (let n = 83; n >= 0; n--) put(q, END - n * DAY, {}, id);
  return q;
}
function collection(q, time, id = 'a') {
  const [year, month] = date(time).split('-');
  const years = q.snapshot.stores[id].data[year] ??= {};
  return years[Number(month) + '月'] ??= [];
}
function put(q, time, data = {}, id = 'a') {
  const d = Number(date(time).slice(-2));
  collection(q, time, id).push({ d, 売上: 100, 客数: 200, 廃棄金額: 1500, ...data });
}
function row(q, time, id = 'a') {
  return collection(q, time, id).find(r => r.d === Number(date(time).slice(-2)));
}

test('converts sales to yen and forecasts the remaining JST dates only', () => {
  const q = fixture();
  const result = project(q);
  assert.deepEqual([result.month, result.throughDate, result.forecastFrom, result.forecastTo],
    ['2026-05', '2026-05-14', '2026-05-15', '2026-05-31']);
  const s = result.stores[0].metrics.salesYen;
  assert.equal(s.actualTotal, 1_400_000);
  assert.equal(s.forecastDays.length, 17);
  assert.deepEqual(s.forecastDays[0], { date: '2026-05-15', estimate: 100000, low: 100000, high: 100000, sampleDays: 12 });
  assert.deepEqual(s.monthEnd, { estimate: 3_100_000, low: 3_100_000, high: 3_100_000 });
  assert.equal(result.stores[0].metrics.customers.monthEnd.estimate, 6200);
  assert.equal(result.stores[0].metrics.wasteYen.monthEnd.estimate, 46500);
});

test('current-day and future entries, including duplicates, never affect predictions', () => {
  const q = fixture();
  const original = project(q);
  put(q, END + DAY, { 売上: 999999 });
  put(q, END + DAY, { 売上: 888888 });
  put(q, END + 30 * DAY, { 売上: 999999 });
  assert.deepEqual(project(q), original);
});

test('uses same-weekday median and observed endpoints, without counting them as probabilities', () => {
  const q = fixture();
  for (let d = END - 6 * DAY; d >= END - 83 * DAY; d -= 7 * DAY) row(q, d).売上 = 150;
  row(q, END - 6 * DAY).売上 = 180;
  const r = project(q);
  const fri = r.stores[0].metrics.salesYen.forecastDays[0];
  assert.deepEqual([fri.estimate, fri.low, fri.high], [150000, 150000, 180000]);
  assert.equal(r.rangeKind, 'observedWeekdayScenario');
});

test('holds missing, malformed, and duplicate elapsed rows without hiding valid other metrics', () => {
  for (const bad of ['', null, false, '11e2', -1, 9007199254740991]) {
    const q = fixture();
    row(q, END).売上 = bad;
    assert.equal(metric(q).reason, 'incompleteMonthActuals');
    assert.equal(metric(q, 'customers').status, 'estimated');
  }
  const q = fixture();
  put(q, END);
  assert.equal(metric(q).progress.observedDays, 13);
  assert.equal(metric(q, 'customers').monthEnd, null);
});

test('an explicit zero is actual data; a default zero is not', () => {
  const q = fixture();
  row(q, END).売上 = 0;
  assert.equal(metric(q).reason, 'incompleteMonthActuals');
  q.explicitZeros.a = { [date(END)]: { salesYen: true } };
  const s = metric(q);
  assert.equal(s.status, 'estimated');
  assert.equal(s.actualTotal, 1_300_000);
});

test('holds a weekday with too little recent history despite sufficient overall samples', () => {
  const q = fixture();
  row(q, END - 20 * DAY).売上 = null;
  row(q, END - 27 * DAY).売上 = null;
  const s = metric(q);
  assert.equal(s.reason, 'weekdayCoverage');
  assert.ok(s.coverage.some(c => c.days === 10 && c.recentDays === 2));
});

test('does not infer a registered year or mix waste definitions', () => {
  const q = fixture();
  q.snapshot.stores.a.years = [2025];
  assert.equal(metric(q).reason, 'incompleteMonthActuals');
  q.snapshot.stores.a.years.push(2026);
  row(q, END).haiki = Object.fromEntries(['米飯', '調理パン', '麺類・その他', 'デリカテッセン',
    'スイーツ', 'FF', 'その他デイリー', 'パン・ペストリー'].map(k => [k, 100]));
  assert.equal(metric(q, 'wasteYen').reason, 'definitionMismatch');
  delete row(q, END).haiki.FF;
  assert.equal(metric(q, 'wasteYen').reason, 'incompleteMonthActuals');
});

test('includes complete same-definition prior-year totals, not partial prior-year data', () => {
  const q = fixture();
  for (let i = 1; i <= 31; i++) put(q, Date.UTC(2025, 4, i), { 売上: 80 });
  const s = metric(q);
  assert.equal(s.priorYearTotal, 2_480_000);
  assert.equal(s.priorYearChangePercent, 25);
  row(q, Date.UTC(2025, 4, 1)).売上 = null;
  assert.equal(metric(q).priorYearTotal, null);
  assert.equal(metric(q).priorYearChangePercent, null);
});

test('warns conservatively against explicit targets and attaches only review suggestions', () => {
  const q = fixture();
  q.targets.a = { '2026-05': { salesGoalYen: 3_500_000, customerGoal: 6200, wasteBudgetYen: 40000 } };
  const s = metric(q);
  assert.equal(s.alert.code, 'goalShortfallRisk');
  assert.equal(s.alert.minimumGap, 400000);
  assert.match(s.alert.proposal, /確認/);
  assert.equal(metric(q, 'customers').alert.status, 'withinScenarioRange');
  assert.equal(metric(q, 'wasteYen').alert.minimumGap, 6500);
  assert.equal(metric(q, 'wasteYen').alert.code, 'budgetOverrunRisk');

  row(q, END - 6 * DAY).売上 = 500;
  q.targets.a['2026-05'].salesGoalYen = 3_600_000;
  assert.deepEqual(metric(q).alert, { status: 'uncertain', target: 3600000 });
  row(q, END).売上 = null;
  assert.deepEqual(metric(q).alert, { status: 'insufficientData', target: 3600000 });
});

test('keeps stores, months, and explicit target units separate and does not borrow data', () => {
  const q = fixture(['a', 'b']);
  q.targets = { a: { '2026-05': { salesGoalYen: '3500000' }, '2026-06': { customerGoal: 99999 } } };
  q.snapshot.stores.b.data = {};
  assert.equal(metric(q).alert.status, 'invalidTarget');
  assert.equal(metric(q, 'customers').alert.status, 'noTarget');
  assert.equal(metric(q, 'salesYen', 1).reason, 'incompleteMonthActuals');
  assert.equal(metric(q, 'salesYen', 1).alert.status, 'noTarget');
  assert.throws(() => project({ ...q, storeIds: ['a', 'a'] }), /Invalid store scope/);
  assert.throws(() => project({ ...q, storeIds: ['toString'] }), /Invalid store scope/);
});

test('handles JST midnight and early-month forecasts without filling missing actuals', () => {
  const q = fixture();
  q.nowMs = Date.parse('2026-05-01T14:59:59.999Z');
  assert.equal(project(q).forecastFrom, '2026-05-01');
  assert.equal(metric(q).reason, 'tooEarlyInMonth');
  q.nowMs += 1;
  assert.equal(project(q).throughDate, '2026-05-01');
  assert.equal(metric(q).actualTotal, 100000);
});

test('confirmed readiness is required and read-only calls make no changes', () => {
  for (const field of ['confirmed', 'pending', 'held', 'conflict', 'dirty']) {
    const q = fixture();
    q.readiness[field] = !q.readiness[field];
    assert.deepEqual(project(q), { status: 'unavailableSnapshot', stores: [] });
  }
  const q = fixture();
  const before = structuredClone(q);
  const freeze = obj => { for (const val of Object.values(obj)) if (val && typeof val === 'object') freeze(val); Object.freeze(obj); };
  freeze(q);
  assert.equal(metric(q).status, 'estimated');
  assert.deepEqual(q, before);
});

test('browser-oriented export stays dormant and returns the same forecast without browser APIs', () => {
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('../insight_management_outlook_v1.js'), 'utf8'), ctx);
  const raw = JSON.stringify(fixture());
  assert.match(JSON.stringify(vm.runInContext('InsightManagementOutlook.project(' + raw + ')', ctx)), /unavailableDependency/);
  vm.runInContext(fs.readFileSync(require.resolve('../insight_kpi_condition_comparison_v1.js'), 'utf8'), ctx);
  assert.equal(JSON.stringify(vm.runInContext('InsightManagementOutlook.project(' + raw + ')', ctx)),
    JSON.stringify(project(fixture())));
});

test('holds estimates which cannot be represented in exact whole units', () => {
  const q = fixture();
  for (let i = 0; i < 84; i++) row(q, END - i * DAY).売上 = 500_000_000_000;
  assert.equal(metric(q).reason, 'numericRange');
  assert.equal(metric(q, 'customers').status, 'estimated');
});

test('a synthetic month with repeatable weekday seasonality is recovered without seeing its future', () => {
  const q = fixture();
  const profile = [110, 80, 95, 90, 100, 120, 140];
  for (let i = 0; i < 84; i++) {
    const day = END - i * DAY;
    row(q, day).売上 = profile[new Date(day).getUTCDay()];
  }
  const expected = Array.from({ length: 31 }, (_, i) =>
    profile[new Date(Date.UTC(2026, 4, i + 1)).getUTCDay()] * 1000).reduce((a, b) => a + b);
  for (let d = Date.UTC(2026, 4, 15); d <= Date.UTC(2026, 4, 31); d += DAY) put(q, d, { 売上: 999 });
  assert.equal(metric(q).monthEnd.estimate, expected);
});

test('handles Leap Day and previous calendar-year training without a thirty-day assumption', () => {
  const q = fixture();
  q.snapshot.stores.a = { years: [2023, 2024], data: {} };
  q.nowMs = Date.parse('2024-02-21T00:00:00+09:00');
  const end = Date.UTC(2024, 1, 20);
  for (let n = 83; n >= 0; n--) put(q, end - n * DAY);
  for (let n = 1; n <= 28; n++) put(q, Date.UTC(2023, 1, n));
  const r = project(q), s = r.stores[0].metrics.salesYen;
  assert.equal(r.forecastTo, '2024-02-29');
  assert.equal(s.forecastDays.length, 9);
  assert.equal(s.monthEnd.estimate, 2_900_000);
  assert.equal(s.priorYearTotal, 2_800_000);
});
