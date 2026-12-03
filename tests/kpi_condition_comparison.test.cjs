'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const { compare } = require('../insight_kpi_condition_comparison_v1.js');

const DAY = 86400000;
const BASE = Date.parse('2026-04-06');
const day = offset => new Date(BASE + offset * DAY).toISOString().slice(0, 10);
const READINESS = { confirmed: true, pending: false, held: false, conflict: false, dirty: false };
const NORMAL = { holiday: false, event: 'noRegistration', sale: 'noRegistration' };

function fixture(ids = ['a']) {
  return {
    snapshot: { stores: Object.fromEntries(ids.map(id => [id, { years: ['2026'], data: {} }])) },
    readiness: { ...READINESS }, storeIds: ids,
    condition: 'weather', baseline: '晴', target: '雨',
    startDate: day(0), endDate: day(41), nowMs: Date.parse('2026-06-01T00:00:00+09:00'),
    calendar: {}, explicitZeros: {},
  };
}

function add(query, offset, row = {}, evidence = NORMAL, id = 'a') {
  const date = typeof offset === 'number' ? day(offset) : offset;
  const [year, month, dateOfMonth] = date.split('-');
  const store = query.snapshot.stores[id];
  const months = store.data[year] ??= {};
  const rows = months[Number(month) + '月'] ??= [];
  rows.push({
    d: Number(dateOfMonth), 売上: 100, 客数: 100, 買上点数: 52.5,
    廃棄金額: 2000, weather: '晴', ...row,
  });
  (query.calendar[id] ??= {})[date] = { ...evidence };
}

function six(query, baseline = {}, target = {}, id = 'a') {
  [0, 7, 14].forEach(d => add(query, d, baseline, NORMAL, id));
  [21, 28, 35].forEach(d => add(query, d, { weather: '雨', ...target }, NORMAL, id));
}

test('matches common strata with equal weights, retaining unadjusted paired KPI values', () => {
  const q = fixture();
  six(q, { 売上: 100, 客数: 20 }, { 売上: 150, 客数: 30 });
  add(q, 1, { 売上: 200, 客数: 100 });
  [8, 15].forEach(d => add(q, d, { weather: '雨', 売上: 300, 客数: 100 }));
  add(q, 2, { 売上: 999 });
  const { metrics } = compare(q).stores[0];
  assert.equal(metrics.salesYen.matchedStrata, 2);
  assert.equal(metrics.salesYen.counts.baseline.excluded, 1);
  assert.equal(metrics.salesYen.baseline.value, 150000);
  assert.equal(metrics.salesYen.baseline.observedValue, 125000);
  assert.equal(metrics.salesYen.target.value, 225000);
  assert.equal(metrics.salesYen.percentChange, 50);
  assert.equal(metrics.customerUnitPrice.baseline.value, 2500);
  assert.equal(metrics.customerUnitPrice.baseline.observedValue, 3125);
  assert.equal(metrics.wasteRate.percentChange, null);
  assert.equal(metrics.items.baseline.value, 52.5);
});

test('keeps null, blank, invalid numbers and unconfirmed zero out of paired ratios', () => {
  const q = fixture();
  six(q);
  add(q, 1, { 売上: null });
  add(q, 8, { 売上: '', 客数: ' ' });
  add(q, 15, { 売上: false });
  add(q, 22, { 売上: 0 });
  add(q, 29, { 売上: 0, 客数: 0 });
  add(q, 36, { weather: '雨', 売上: 20 });
  q.explicitZeros.a = { [day(29)]: { salesYen: true } };
  const { metrics } = compare(q).stores[0];
  const sales = metrics.salesYen.counts.baseline;
  assert.deepEqual(sales, { valid: 4, missing: 2, unknownZero: 1, invalid: 1, excluded: 0, matched: 4 });
  assert.equal(metrics.customerUnitPrice.baseline.days, 3);
  assert.equal(metrics.customerUnitPrice.counts.baseline.unknownZero, 2);
});

test('blocks ratios when the denominator is explicitly zero on all matched days', () => {
  const q = fixture();
  six(q, { 客数: 0 });
  q.explicitZeros.a = Object.fromEntries([0, 7, 14].map(d => [day(d), { customers: true }]));
  const { metrics } = compare(q).stores[0];
  assert.equal(metrics.customers.baseline.value, 0);
  assert.equal(metrics.customerUnitPrice.status, 'zeroDenominator');
  assert.equal(metrics.customerUnitPrice.baseline.value, null);
});

test('preserves waste fallback precedence and holds comparisons across definitions', () => {
  const q = fixture();
  const haiki = Object.fromEntries(
    ['米飯', '調理パン', '麺類・その他', 'デリカテッセン',
      'スイーツ', 'FF', 'その他デイリー', 'パン・ペストリー'].map(key => [key, 0]),
  );
  six(q, { haiki }, { haiki: { ...haiki, 米飯: 500 } });
  let metrics = compare(q).stores[0].metrics;
  assert.equal(metrics.wasteYen.status, 'definitionMismatch');
  assert.equal(metrics.wasteRate.status, 'definitionMismatch');
  assert.equal(metrics.salesYen.status, 'descriptive');
  for (const rows of Object.values(q.snapshot.stores.a.data[2026])) {
    for (const row of rows) row.haiki = { ...haiki, 米飯: 500 };
  }
  metrics = compare(q).stores[0].metrics;
  assert.equal(metrics.wasteYen.baseline.value, 500);
  assert.equal(metrics.wasteYen.wasteDefinition, 'categories');
});

test('requires actual registration coverage and matching registered event identities', () => {
  const q = fixture();
  six(q);
  q.calendar.a[day(0)].event = undefined;
  Object.assign(q.calendar.a[day(7)], { event: 'registered', eventKeys: ['fair-x'] });
  Object.assign(q.calendar.a[day(21)], { event: 'registered', eventKeys: ['fair-y'] });
  q.calendar.a[day(28)].sale = 'registered';
  const { exclusions, metrics } = compare(q).stores[0];
  assert.equal(exclusions.unavailableMatching, 2);
  assert.equal(metrics.salesYen.counts.baseline.matched, 1);
  assert.equal(metrics.salesYen.status, 'insufficient');
});

test('analyzes holiday and seasonal groups without matching away the target condition', () => {
  const q = fixture();
  six(q);
  q.condition = 'holiday';
  q.baseline = false;
  q.target = true;
  for (const d of [21, 28, 35]) q.calendar.a[day(d)].holiday = true;
  let result = compare(q);
  assert.ok(!result.matching.includes('holiday'));
  assert.equal(result.stores[0].metrics.salesYen.status, 'descriptive');
  q.condition = 'season';
  q.baseline = 'spring';
  q.target = 'summer';
  q.endDate = '2026-07-27';
  q.nowMs = Date.parse('2026-07-28T00:00:00+09:00');
  for (const date of ['2026-07-06', '2026-07-13', '2026-07-20']) add(q, date, { 売上: 150 });
  result = compare(q);
  assert.ok(!result.matching.includes('season'));
  assert.equal(result.stores[0].metrics.salesYen.baseline.value, 100000);
  assert.equal(result.stores[0].metrics.salesYen.target.value, 150000);
});

test('treats a missing consecutive-holiday neighbor as unknown', () => {
  const q = fixture();
  six(q);
  q.condition = 'consecutiveHoliday';
  q.baseline = false;
  q.target = true;
  for (const d of [21, 28, 35]) q.calendar.a[day(d)].holiday = true;
  // Mondays after Sundays are consecutive days off even without Sunday
  // holiday metadata. Use Wednesday for the missing-neighbor case instead.
  const w = fixture();
  w.condition = 'consecutiveHoliday';
  w.baseline = false;
  w.target = true;
  for (const d of [2, 9, 16]) add(w, d);
  for (const d of [23, 30, 37]) add(w, d, {}, { ...NORMAL, holiday: true });
  for (const d of [22, 29]) w.calendar.a[day(d)] = { ...NORMAL, holiday: true };
  const result = compare(w).stores[0];
  assert.equal(result.exclusions.unavailableCondition, 1);
  assert.equal(result.metrics.salesYen.counts.target.matched, 2);
  assert.equal(compare(q).stores[0].metrics.salesYen.counts.target.matched, 3);
});

test('does not bridge a missing calendar day when calculating temperature changes', () => {
  const q = fixture();
  q.condition = 'tempMaxChangeC';
  q.baseline = { min: -10, max: 0 };
  q.target = { min: 0, max: 10 };
  six(q, { tempMaxC: 17 }, { tempMaxC: 24 });
  for (const d of [-1, 6, 13, 20, 27]) add(q, d, { tempMaxC: 20 });
  add(q, 33, { tempMaxC: 20 });
  const result = compare(q).stores[0];
  assert.equal(result.metrics.salesYen.counts.baseline.matched, 3);
  assert.equal(result.metrics.salesYen.counts.target.matched, 2);
  assert.equal(result.metrics.salesYen.status, 'insufficient');
  assert.ok(result.exclusions.unavailableCondition > 0);
});

test('validates dates, separates duplicates, and respects registered and leap years', () => {
  const q = fixture();
  q.snapshot.stores.a.years = ['2024', '2025'];
  q.startDate = '2024-02-28';
  q.endDate = '2025-02-27';
  add(q, '2024-02-29');
  add(q, '2024-02-30');
  add(q, '2025-01-02');
  add(q, '2025-01-02');
  const r = compare(q).stores[0];
  assert.deepEqual(r.years, ['2024', '2025']);
  assert.equal(r.exclusions.duplicateDate, 1);
  assert.equal(r.exclusions.invalidDateRows, 1);
  assert.equal(r.metrics.salesYen.counts.baseline.valid, 1);
  q.snapshot.stores.a.years = ['2024'];
  assert.equal(compare(q).stores[0].exclusions.unregisteredDate, 58);
  assert.throws(() => compare({ ...q, startDate: '2024-02-01' }), RangeError);
  assert.throws(() => compare({ ...q, startDate: '2025-02-29' }), RangeError);
});

test('uses JST yesterday and defaults to exactly 84 calendar days', () => {
  const q = fixture();
  const opts = { ...q, startDate: undefined, endDate: undefined,
    nowMs: Date.parse('2026-06-01T15:01:00Z') };
  const result = compare(opts);
  assert.equal(result.endDate, '2026-06-01');
  assert.equal((Date.parse(result.endDate) - Date.parse(result.startDate)) / DAY, 83);
  assert.throws(() => compare({ ...opts, endDate: '2026-06-02' }), RangeError);
});

test('isolates stores and compares their local baseline indices on shared strata', () => {
  const q = fixture(['a', 'b']);
  six(q, { 売上: 100 }, { 売上: 125 }, 'a');
  six(q, { 売上: 200 }, { 売上: 300 }, 'b');
  const result = compare(q);
  assert.equal(result.stores[0].metrics.salesYen.targetToBaseline, 1.25);
  assert.equal(result.stores[1].metrics.salesYen.targetToBaseline, 1.5);
  assert.equal(result.storeComparison.salesYen, 25);
  assert.throws(() => compare({ ...q, storeIds: ['a', 'a'] }), TypeError);
});

test('fails closed on non-confirmed data and rejects overlapping temperature bands', () => {
  const q = fixture();
  for (const flag of ['pending', 'held', 'conflict', 'dirty']) {
    assert.deepEqual(compare({ ...q, readiness: { ...READINESS, [flag]: true } }),
      { status: 'unavailableSnapshot' });
  }
  assert.deepEqual(compare({ ...q, readiness: undefined }), { status: 'unavailableSnapshot' });
  assert.throws(() => compare({ ...q, condition: 'tempMinC',
    baseline: { min: 0, max: 10 }, target: { min: 9, max: 20 } }), TypeError);
});

test('browser entry performs the same comparison without storage writes or network calls', () => {
  const source = fs.readFileSync(require.resolve('../insight_kpi_condition_comparison_v1.js'), 'utf8');
  const denied = () => { throw new Error('External access'); };
  const sandbox = { fetch: denied, indexedDB: { open: denied },
    localStorage: { getItem: denied, setItem: denied } };
  vm.runInNewContext(source, sandbox);
  const q = fixture();
  six(q);
  const before = JSON.stringify(q);
  assert.equal(JSON.stringify(sandbox.InsightKpiConditionComparison.compare(q)),
    JSON.stringify(compare(q)));
  assert.equal(JSON.stringify(q), before);
});

test('calendar consecutive holidays include weekends, adjoining holidays and isolated holidays', () => {
  const q = fixture();
  q.condition = 'consecutiveHoliday';
  q.baseline = false;
  q.target = true;
  // Saturday/Sunday are known without national-holiday flags.
  add(q, 5, {}, { ...NORMAL, holiday: undefined });
  add(q, 6, {}, { ...NORMAL, holiday: undefined });
  add(q, 7, {}, { ...NORMAL, holiday: true });
  add(q, 11, {}, { ...NORMAL, holiday: true }); // Friday before Saturday
  add(q, 16, {}, { ...NORMAL, holiday: true }); // isolated Wednesday
  q.calendar.a[day(15)] = NORMAL;
  q.calendar.a[day(17)] = NORMAL;
  add(q, 23, {}, { ...NORMAL, holiday: undefined }); // unknown weekday
  const r = compare(q).stores[0];
  assert.equal(r.metrics.salesYen.counts.target.valid, 4);
  assert.equal(r.metrics.salesYen.counts.baseline.valid, 1);
  assert.equal(r.exclusions.unavailableCondition, 1);
  // National holiday comparison retains its original meaning.
  q.condition = 'holiday';
  assert.equal(compare(q).stores[0].metrics.salesYen.counts.target.valid, 3);
});

test('calendar consecutive holidays respect year boundaries and the JST cutoff', () => {
  const q = fixture();
  q.condition = 'consecutiveHoliday';
  q.baseline = false;
  q.target = true;
  q.snapshot.stores.a.years = ['2026', '2027'];
  q.startDate = '2026-12-31';
  q.endDate = '2027-01-02';
  q.nowMs = Date.parse('2027-01-03T00:00:00+09:00');
  add(q, '2026-12-31', {}, { ...NORMAL, holiday: true });
  add(q, '2027-01-01', {}, { ...NORMAL, holiday: true });
  add(q, '2027-01-02', {}, { ...NORMAL, holiday: undefined });
  assert.equal(compare(q).stores[0].metrics.salesYen.counts.target.valid, 3);
  const cutoff = fixture();
  cutoff.condition = 'consecutiveHoliday';
  cutoff.baseline = false;
  cutoff.target = true;
  cutoff.startDate = cutoff.endDate = day(2); // Wednesday
  cutoff.nowMs = Date.parse(day(3) + 'T00:00:00+09:00');
  add(cutoff, 2, {}, { ...NORMAL, holiday: true });
  cutoff.calendar.a[day(1)] = NORMAL;
  cutoff.calendar.a[day(3)] = { ...NORMAL, holiday: true };
  assert.equal(compare(cutoff).stores[0].exclusions.unavailableCondition, 1);
});

test('never infers registered years from stored rows or malformed registration metadata', () => {
  const q = fixture();
  six(q);
  const shop = q.snapshot.stores.a;
  for (const registration of [undefined, null, {}, '2026', [], ['2025'], ['2026 ', ['2026'], {}, true, null]]) {
    shop.years = registration;
    const r = compare(q).stores[0];
    assert.deepEqual(r.years, []);
    assert.equal(r.exclusions.unregisteredDate, 42);
    assert.equal(r.metrics.salesYen.counts.baseline.valid, 0);
    assert.equal(r.metrics.salesYen.status, 'insufficient');
  }
  shop.years = [2026];
  assert.equal(compare(q).stores[0].metrics.salesYen.status, 'descriptive');
});

test('common weekday retains prior-day temperature evidence before the reporting period',()=>{
  const q=fixture();
  q.startDate=day(0);q.endDate=day(35);
  for(let i=0;i<6;i++){
    add(q,i*7-1,{tempMaxC:20});
    add(q,i*7,{tempMaxC:i<3?19:22});
  }
  const result=compare({...q,commonWeekday:1,condition:'tempMaxChangeC',
    baseline:{min:-2,max:0},target:{min:1,max:3}});
  assert.equal(result.stores[0].metrics.salesYen.counts.baseline.matched,3);
  assert.equal(result.stores[0].metrics.salesYen.counts.target.matched,3);
});
