// STEP4 compares observed daily outcomes on a caller-confirmed snapshot.
(function (root) {
'use strict';
const node = typeof module !== 'undefined' && module.exports;
const kpi = node ? require('./insight_kpi_condition_comparison_v1.js') : root.InsightKpiConditionComparison;
const category = node ? require('./insight_category_condition_comparison_v1.js') : root.InsightCategoryConditionComparison;

// Baseline → target. Earlier entries win exact ties within a metric/category.
const weatherLabels = Object.freeze({'快晴': '晴系', '晴': '晴系', '小雨': '雨系', '雨': '雨系', '大雨': '雨系'});
const weather = {condition: 'weather', baseline: '晴系', target: '雨系', weatherLabels};
const comparisons = [
  weather,
  {...weather, commonWeekday: 6},
  {condition: 'weekday', baseline: 1, target: 6},
  {condition: 'tempMaxC', baseline: {min: 20, max: 25}, target: {min: 25, max: 30}},
  {condition: 'holiday', baseline: false, target: true},
  {condition: 'consecutiveHoliday', baseline: false, target: true},
  {condition: 'sale', baseline: 'noRegistration', target: 'registered'},
];
// Fixed round-robin order. Absolute differences are compared only within one metric.
const units = {salesYen: '円', customers: '人', categorySales: '個', wasteYen: '円'};

function collect(bucket, result, report, metric, storeId, categoryId) {
  if (result.status !== 'descriptive' || !Number.isFinite(result.difference) || result.difference === 0) return;
  const baselineDays = result.counts.baseline.matched;
  const targetDays = result.counts.target.matched;
  if (Math.min(baselineDays, targetDays) < 6) return;
  bucket.push({storeId, metric, ...(categoryId === undefined ? {} : {categoryId}),
    startDate: report.startDate, endDate: report.endDate, condition: report.condition,
    baseline: report.baseline, target: report.target,
    ...(report.condition === 'weather' ? {weatherLabels: {...weatherLabels}} : {}),
    ...(report.commonWeekday === undefined ? {} : {commonWeekday: report.commonWeekday}),
    difference: result.difference, unit: units[metric], baselineDays, targetDays});
  bucket.sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference));
  if (bucket.length > 3) bucket.pop();
}

function discover(input) {
  return selectCandidates(input);
}

function selectCandidates({snapshot, readiness, storeIds, categoryIds, nowMs, calendar, explicitZeros} = {}, windows) {
  const input = {snapshot, readiness, storeIds, categoryIds, nowMs, calendar, explicitZeros};
  const byStore = new Map();
  for (const comparison of comparisons) {
    const query = {...input, ...comparison};
    const totals = kpi.compare({...query, ...windows?.kpi});
    if (totals.status !== 'descriptive') return totals;
    const counts = category.compare({...query, ...windows?.category});
    for (const store of totals.stores) {
      if (!byStore.has(store.id)) byStore.set(store.id,
        Object.fromEntries(Object.keys(units).map(metric => [metric, []])));
      const buckets = byStore.get(store.id);
      for (const metric of ['salesYen', 'customers', 'wasteYen'])
        collect(buckets[metric], store.metrics[metric], totals, metric, store.id);
    }
    for (const store of counts.stores) {
      // Canonical category order also resolves ties independent of caller selection order.
      for (const item of store.categories.slice().sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        collect(byStore.get(store.id).categorySales, item.daily.sales, counts, 'categorySales', store.id, item.id);
    }
  }
  const stores = [];
  for (const [id, buckets] of byStore) {
    const candidates = [];
    for (let rank = 0; rank < 3; rank++) {
      for (const bucket of Object.values(buckets)) {
        if (bucket[rank] && candidates.length < 3) candidates.push(bucket[rank]);
      }
    }
    stores.push({id, candidates});
  }
  return {status: 'descriptive', stores};
}
const api = Object.freeze({discover, selectCandidates});
if (node) module.exports = api;
else root.InsightTrendDiscovery = api;
})(globalThis);
