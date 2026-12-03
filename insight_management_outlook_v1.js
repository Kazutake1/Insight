/* STEP6: read-only business outlook. No live storage, network or screen integration. */
(function (root) {
'use strict';

const DAY = 86_400_000;
const JST = 9 * 3_600_000;
const METRICS = {
  salesYen: {
    unit: 'yen', target: 'salesGoalYen', limit: 'min',
    proposal: '売上が弱い曜日を確認し、客数と客単価のどちらが落ちているか切り分ける。',
  },
  customers: {
    unit: 'people', target: 'customerGoal', limit: 'min',
    proposal: '客数が弱い曜日・時間帯を確認し、近隣イベントや店頭施策の実績と照らし合わせる。',
  },
  wasteYen: {
    unit: 'yen', target: 'wasteBudgetYen', limit: 'max',
    proposal: '廃棄金額が大きいカテゴリーと曜日を確認し、直近の販売・納品実績と照らし合わせる。',
  },
};
const iso = day => new Date(day).toISOString().slice(0, 10);
const weekday = day => new Date(day).getUTCDay();
const record = item => item !== null && typeof item === 'object' && !Array.isArray(item);
const own = (item, key) => record(item) && Object.hasOwn(item, key) ? item[key] : undefined;
const dayRange = (start, end) => Array.from({ length: Math.max(0, (end - start) / DAY + 1) },
  (_, i) => start + i * DAY);
const valid = datum => datum?.state === 'valid';
const total = values => values.reduce((sum, v) => sum + v, 0);
const insufficient = (reason, fields = {}) =>
  ({ status: 'insufficientData', reason, monthEnd: null, ...fields });

function forecastMetric(metric, samples, elapsed, future, prior, read) {
  const actual = elapsed.map(day => read(day, metric));
  const observedDays = actual.filter(valid).length;
  const progress = { observedDays, elapsedDays: elapsed.length };
  if (observedDays !== elapsed.length) return insufficient('incompleteMonthActuals', { progress });
  const actualTotal = total(actual.map(({ value }) => value));
  if (!Number.isSafeInteger(actualTotal)) return insufficient('numericRange', { progress });
  if (elapsed.length < 7) return insufficient('tooEarlyInMonth', { progress, actualTotal });

  const requiredWeekdays = [...new Set(future.map(weekday))];
  const byWeekday = new Map();
  const definitions = new Set(actual.map(d => d.definition));
  const coverage = [];
  for (const w of requiredWeekdays) {
    const eligible = samples.filter(day => weekday(day) === w)
      .map(day => ({ day, datum: read(day, metric) })).filter(({ datum }) => valid(datum));
    const recent = eligible.filter(({ day }) => day > samples.at(-1) - 28 * DAY).length;
    coverage.push({ weekday: w, days: eligible.length, recentDays: recent });
    if (eligible.length < 8 || recent < 3) continue;
    for (const { datum } of eligible) definitions.add(datum.definition);
    const values = eligible.map(({ datum }) => datum.value).sort((a, b) => a - b);
    const center = values.length >> 1;
    const estimate = values.length % 2 ? values[center] :
      values[center - 1] + Math.round((values[center] - values[center - 1]) / 2);
    byWeekday.set(w, { estimate, low: values[0], high: values.at(-1), sampleDays: values.length });
  }
  const evidence = { progress, actualTotal, coverage };
  if (byWeekday.size !== requiredWeekdays.length) return insufficient('weekdayCoverage', evidence);
  if (definitions.size !== 1) return insufficient('definitionMismatch', evidence);

  const forecastDays = future.map(day => ({ date: iso(day), ...byWeekday.get(weekday(day)) }));
  const monthEnd = Object.fromEntries(['estimate', 'low', 'high'].map(key =>
    [key, actualTotal + total(forecastDays.map(day => day[key]))]));
  if (!Object.values(monthEnd).every(Number.isSafeInteger)) return insufficient('numericRange', evidence);

  const historical = prior.map(day => read(day, metric, true));
  const historyTotal = historical.length && historical.every(d => valid(d) && definitions.has(d.definition))
    ? total(historical.map(d => d.value)) : null;
  const priorYearTotal = Number.isSafeInteger(historyTotal) ? historyTotal : null;
  return {
    status: 'estimated', ...evidence, forecastDays, monthEnd, priorYearTotal,
    priorYearChangePercent: priorYearTotal > 0 ? (monthEnd.estimate / priorYearTotal - 1) * 100 : null,
    ...(metric === 'wasteYen' ? { wasteDefinition: [...definitions][0] } : {}),
  };
}

function assessTarget(metric, prediction, targets) {
  const { target, limit, proposal } = METRICS[metric];
  const value = own(targets, target);
  if (value == null) return { status: 'noTarget' };
  if (!Number.isSafeInteger(value) || value < 0) return { status: 'invalidTarget' };
  if (prediction.status !== 'estimated') return { status: 'insufficientData', target: value };
  // The low/high values are scenarios, not a probabilistic confidence interval.
  const { low, high } = prediction.monthEnd;
  const risk = limit === 'min' ? high < value : low > value;
  if (risk) return {
    status: 'warning', target: value, code: limit === 'min' ? 'goalShortfallRisk' : 'budgetOverrunRisk',
    minimumGap: limit === 'min' ? value - high : low - value, proposal,
  };
  const within = limit === 'min' ? low >= value : high <= value;
  return { status: within ? 'withinScenarioRange' : 'uncertain', target: value };
}

/**
 * Inputs follow STEP2's confirmed snapshot contract, with optional per-store monthly
 * targets keyed by YYYY-MM. All targets use yen or people, never thousands of yen.
 * The current JST day and anything later are never taken as actuals. Special dates,
 * weather, and events are not modeled; this is a weekday-based reference estimate.
 */
function project({
  snapshot, readiness, storeIds, nowMs, explicitZeros = {}, targets = {},
} = {}) {
  if (readiness?.confirmed !== true ||
      ['pending', 'held', 'conflict', 'dirty'].some(key => readiness[key] !== false)) {
    return { status: 'unavailableSnapshot', stores: [] };
  }
  if (!Number.isFinite(nowMs) || !Number.isFinite(new Date(nowMs).getTime())) {
    throw new TypeError('A valid reference time is required');
  }
  if (!Array.isArray(storeIds) || storeIds.length < 1 || storeIds.length > 2 ||
      new Set(storeIds).size !== storeIds.length ||
      storeIds.some(id => typeof id !== 'string' || !id || !record(own(snapshot?.stores, id)?.data))) {
    throw new TypeError('Invalid store scope');
  }
  const kpi = typeof module !== 'undefined' && module.exports
    ? require('./insight_kpi_condition_comparison_v1.js') : root.InsightKpiConditionComparison;
  if (typeof kpi?.readDailyKpis !== 'function') return { status: 'unavailableDependency', stores: [] };

  const today = Math.floor((nowMs + JST) / DAY) * DAY;
  const cutoff = today - DAY;
  const current = new Date(today);
  const year = current.getUTCFullYear(), month = current.getUTCMonth();
  if (year < 1002 || year > 9998) throw new RangeError('Reference time outside supported years');
  const monthStart = Date.UTC(year, month, 1);
  const monthEnd = Date.UTC(year, month + 1, 1) - DAY;
  const prevStart = Date.UTC(year - 1, month, 1);
  const prevEnd = Date.UTC(year - 1, month + 1, 1) - DAY;
  const monthId = iso(monthStart).slice(0, 7);
  const samples = dayRange(cutoff - 83 * DAY, cutoff);
  const elapsed = dayRange(monthStart, cutoff);
  const future = dayRange(today, monthEnd);
  const prior = dayRange(prevStart, prevEnd);
  const stores = storeIds.map(id => {
    const store = snapshot.stores[id];
    const zeros = own(explicitZeros, id) ?? {};
    const recent = kpi.readDailyKpis(store, iso(samples[0]), iso(cutoff), zeros);
    const previous = kpi.readDailyKpis(store, iso(prevStart), iso(prevEnd), zeros);
    const read = (day, metric, lastYear = false) => (lastYear ? previous : recent).get(iso(day))?.[metric];
    const monthTargets = own(own(targets, id), monthId);
    const metrics = Object.fromEntries(Object.keys(METRICS).map(metric => {
      const prediction = forecastMetric(metric, samples, elapsed, future, prior, read);
      return [metric, { ...prediction, unit: METRICS[metric].unit,
        alert: assessTarget(metric, prediction, monthTargets) }];
    }));
    return { id, metrics };
  });
  return { status: 'evaluated', month: monthId, throughDate: iso(cutoff),
    forecastFrom: iso(today), forecastTo: iso(monthEnd), method: 'recentSameWeekdayMedian',
    rangeKind: 'observedWeekdayScenario', trainingDays: samples.length, stores };
}

const model = Object.freeze({ project });
if (typeof module !== 'undefined' && module.exports) module.exports = model;
else root.InsightManagementOutlook = model;
})(globalThis);
