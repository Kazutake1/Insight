// STEP5: validate previously selected descriptive comparisons on separate, completed days.
(function (root) {
'use strict';
const node = typeof module !== 'undefined' && module.exports;
const discovery = node ? require('./insight_trend_discovery_v1.js') : root.InsightTrendDiscovery;
const kpi = node ? require('./insight_kpi_condition_comparison_v1.js') : root.InsightKpiConditionComparison;
const category = node ? require('./insight_category_condition_comparison_v1.js') : root.InsightCategoryConditionComparison;
const DAY = 86400000, JST = 9 * 3600000;
const iso = t => new Date(t).toISOString().slice(0, 10);
const record = obj => obj !== null && typeof obj === 'object' && !Array.isArray(obj);

function priorYear(t) {
  const d = new Date(t), year = d.getUTCFullYear() - 1, month = d.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(d.getUTCDate(), lastDay));
}

function window(start, end) {
  // Each comparison's virtual JST clock also caps adjoining-day calendar evidence.
  return {startDate: iso(start), endDate: iso(end), nowMs: end + DAY - JST};
}

// The historical resolver inspects an entire month and validates the override registry.
// Give it only dated evidence that belongs to this cutoff, retaining pre-window history.
function historyThrough(snapshot, ids, endDate) {
  const stores = Object.fromEntries(ids.map(id => {
    const shop = snapshot.stores[id];
    const copy = {...shop};
    if (record(shop.salesCounts)) {
      copy.salesCounts = Object.fromEntries(Object.keys(shop.salesCounts)
        .filter(date => date <= endDate).map(date => [date, shop.salesCounts[date]]));
    }
    const overrides = shop.tripHistoryOverrides;
    if (record(overrides?.categories)) {
      const cutoffMonth = endDate.slice(0, 7);
      copy.tripHistoryOverrides = {...overrides, categories: Object.fromEntries(
        Object.entries(overrides.categories).map(([id, months]) => [id, record(months)
          ? Object.fromEntries(Object.entries(months).filter(([month]) => month <= cutoffMonth))
          : months]))};
    }
    return [id, copy];
  }));
  return {...snapshot, stores};
}

function categoryWindow(input, start, end) {
  const period = window(start, end);
  return {...period, historicalWindow: true, snapshot: historyThrough(input.snapshot, input.storeIds, period.endDate)};
}

function evidence(input, period, candidate) {
  const {condition, baseline, target, weatherLabels, commonWeekday, storeId, categoryId, metric} = candidate;
  const query = {...input, ...period, condition, baseline, target, weatherLabels, commonWeekday,
    storeIds: [storeId], captureStrata: true};
  const report = metric === 'categorySales'
    ? category.compare({...query, categoryIds: [categoryId]}).stores[0].categories[0].daily.sales
    : kpi.compare(query).stores[0].metrics[metric];
  return report.strata;
}

function summarize(period, strata) {
  const summary = {startDate: period.startDate, endDate: period.endDate,
    baselineDays: 0, targetDays: 0, difference: null};
  let total = 0;
  for (const s of strata) {
    summary.baselineDays += s.baselineDays - (s.conflicts?.baseline ?? 0);
    summary.targetDays += s.targetDays - (s.conflicts?.target ?? 0);
    total += s.target - s.baseline;
  }
  if (!strata.some(s => s.conflicts) && Math.min(summary.baselineDays, summary.targetDays) >= 6) summary.difference = total / strata.length;
  return summary;
}

function evaluateCandidate(input, windows, candidate) {
  const kind = candidate.metric === 'categorySales' ? 'category' : 'kpi';
  const oldPeriod = windows.previous[kind], newPeriod = windows.recent[kind];
  const previous = evidence(input, oldPeriod, candidate);
  const recent = new Map(evidence(input, newPeriod, candidate).map(s => [s.key, s]));
  const oldShared = [], newShared = [];
  let differentDefinition = false;
  for (const old of previous) {
    const current = recent.get(old.key);
    if (!current) continue;
    if (candidate.metric === 'wasteYen' && (current.definitions.length !== 1 ||
        old.definitions.length !== 1 || old.definitions[0] !== current.definitions[0])) {
      differentDefinition = true;
      continue;
    }
    oldShared.push(old);
    newShared.push(current);
  }
  const old = summarize(oldPeriod, oldShared), current = summarize(newPeriod, newShared);
  const reason = !oldShared.length ? (differentDefinition ? 'wasteDefinitionMismatch' : 'noCommonStrata')
    : oldShared.some(s => s.conflicts) || newShared.some(s => s.conflicts) ? 'tripOverrideConflict'
    : old.difference === null || current.difference === null ? 'insufficientMatchedDays' : null;
  const sign = Math.sign(candidate.difference);
  const same = Math.sign(old.difference) === sign && Math.sign(current.difference) === sign;
  return {candidate, previous: old, recent: current, commonStrata: oldShared.length,
    status: reason ? 'データ不足' : same ? '同傾向' : '一致せず', reason};
}

function evaluate(input = {}) {
  const {readiness, nowMs, storeIds, snapshot} = input;
  if (readiness?.confirmed !== true || ['pending','held','conflict','dirty'].some(k => readiness[k] !== false))
    return {status: 'unavailableSnapshot'};
  if (!Number.isFinite(nowMs)) throw new TypeError('Reference time required');
  if (!Array.isArray(storeIds) || !storeIds.length || storeIds.length > 2 ||
      storeIds.some(id => !Object.hasOwn(snapshot?.stores ?? {}, id) || !record(snapshot.stores[id])))
    throw new TypeError('Invalid store scope');
  const today = Math.floor((nowMs + JST) / DAY) * DAY, end = today - DAY;
  const oldEnd = priorYear(end), split = priorYear(today);
  const previous = {kpi: window(oldEnd - 83 * DAY, oldEnd),
    category: categoryWindow(input, priorYear(split), split - DAY)};
  const selected = discovery.selectCandidates(input, previous);
  const recent = {kpi: window(end - 83 * DAY, end), category: categoryWindow(input, split, end)};
  return {status: 'descriptive', stores: selected.stores.map(({id, candidates}) => ({
    id, evaluations: candidates.map(c => evaluateCandidate(input, {previous, recent}, c))}))};
}
const api = Object.freeze({evaluate});
if (node) module.exports = api;
else root.InsightTrendReliability = api;
})(globalThis);
