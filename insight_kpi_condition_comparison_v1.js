(function (root) {
'use strict';

const DAY = 86_400_000;
const JST_OFFSET = 9 * 3_600_000;
const WASTE_CATEGORIES = [
  '米飯', '調理パン', '麺類・その他', 'デリカテッセン',
  'スイーツ', 'FF', 'その他デイリー', 'パン・ペストリー',
];
const KPI = {
  salesYen: { fields: ['salesYen'] },
  customers: { fields: ['customers'] },
  wasteYen: { fields: ['wasteYen'] },
  items: { fields: ['items'] },
  customerUnitPrice: { fields: ['salesYen', 'customers'] },
  wasteRate: { fields: ['wasteYen', 'salesYen'], percent: true },
};
const MATCHING_FIELDS = ['weekday', 'season', 'holiday', 'event', 'sale'];
const TEMPERATURE_FIELDS = ['tempMaxC', 'tempMinC', 'tempMaxChangeC', 'tempMinChangeC'];
const CONDITION_FIELDS = [...MATCHING_FIELDS, ...TEMPERATURE_FIELDS, 'weather', 'consecutiveHoliday'];

function dateNumber(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return NaN;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && iso(timestamp) === value ? timestamp : NaN;
}

function iso(timestamp) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

function numeric(raw, allowNegative = false) {
  if (raw == null || (typeof raw === 'string' && !raw.trim())) return { state: 'missing' };
  const value = typeof raw === 'string' && /^[+-]?\d+(?:\.\d+)?$/.test(raw.trim())
    ? Number(raw) : raw;
  if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER ||
      (!allowNegative && value < 0)) return { state: 'invalid' };
  return { state: 'valid', value };
}

function metricValue(raw, explicitZero, scale = 1, integer = true) {
  const parsed = numeric(raw);
  if (parsed.state !== 'valid') return parsed;
  const scaled = parsed.value * scale;
  if (scaled > Number.MAX_SAFE_INTEGER) return { state: 'invalid' };
  const value = Math.round(scaled);
  if (integer && (!Number.isSafeInteger(value) || Math.abs(value - scaled) > 1e-7)) {
    return { state: 'invalid' };
  }
  if (scaled === 0 && !explicitZero) return { state: 'unknownZero' };
  return { state: 'valid', value: integer ? value : scaled };
}

function wasteValue(row, evidence) {
  const parts = WASTE_CATEGORIES.map(category => numeric(row.haiki?.[category]));
  if (parts.some(part => part.state === 'invalid' ||
      (part.state === 'valid' && !Number.isSafeInteger(part.value)))) return { state: 'invalid' };
  const sum = parts.reduce((total, part) => total + (part.value ?? 0), 0);
  if (!Number.isSafeInteger(sum)) return { state: 'invalid' };
  // Mirror the existing precedence for positive category totals and legacy fallback.
  // Exclude an incomplete breakdown rather than compare a known partial total.
  if (sum > 0) {
    return parts.every(part => part.state === 'valid')
      ? { state: 'valid', value: sum, definition: 'categories' }
      : { state: 'missing' };
  }
  const legacy = metricValue(row.廃棄金額, evidence?.wasteYen === 'legacy');
  if (legacy.state === 'valid' && legacy.value > 0) return { ...legacy, definition: 'legacy' };
  if (legacy.state === 'invalid') return legacy;
  if (evidence?.wasteYen === 'categories' &&
      parts.every(part => part.state === 'valid')) {
    return { state: 'valid', value: 0, definition: 'categories' };
  }
  return legacy.state === 'valid' ? { ...legacy, definition: 'legacy' } : legacy;
}

function dailyMetrics(row, zero) {
  return {
    salesYen: metricValue(row.売上, zero?.salesYen === true, 1000),
    customers: metricValue(row.客数, zero?.customers === true),
    items: metricValue(row.買上点数, zero?.items === true, 1, false),
    wasteYen: wasteValue(row, zero),
  };
}

function readRows(store, years, start, end) {
  const rows = new Map();
  const duplicates = new Set();
  let invalidDates = 0;
  for (const day = new Date(start); day.getTime() <= end; day.setUTCMonth(day.getUTCMonth() + 1)) {
    const year = day.getUTCFullYear();
    const month = day.getUTCMonth() + 1;
    day.setUTCDate(1);
    if (!years.has(String(year))) continue;
    const monthRows = store.data[year]?.[month + '月'];
    if (!Array.isArray(monthRows)) continue;
    for (const row of monthRows) {
      if (row == null) continue;
      const dayValue = String(row.d ?? row.日 ?? '');
      const date = year + '-' + String(month).padStart(2, '0') + '-' + dayValue.padStart(2, '0');
      const timestamp = dateNumber(date);
      if (!Number.isFinite(timestamp)) {
        invalidDates++;
        continue;
      }
      if (timestamp < start || timestamp > end) continue;
      if (rows.has(date)) duplicates.add(date);
      rows.set(date, row);
    }
  }
  for (const date of duplicates) rows.delete(date);
  return { rows, duplicates, invalidDates };
}

function knownRegistration(value) {
  return value === 'registered' || value === 'noRegistration' ? value : null;
}

function holidayAt(calendar, timestamp) {
  const value = calendar?.[iso(timestamp)]?.holiday;
  return typeof value === 'boolean' ? value : null;
}

// Calendar days off are not store closures. Weekends are known from the
// date itself; a weekday with no confirmed holiday evidence stays unknown.
function calendarDayOff(calendar, timestamp) {
  const weekday = new Date(timestamp).getUTCDay();
  return weekday === 0 || weekday === 6 ? true : holidayAt(calendar, timestamp);
}

function temperatures(row) {
  const max = numeric(row?.tempMaxC, true).value ?? null;
  const min = numeric(row?.tempMinC, true).value ?? null;
  return max !== null && min !== null && max < min ? [null, null] : [max, min];
}

function dailyConditions(row, previousRow, calendar, timestamp, cutoff) {
  const date = new Date(timestamp);
  const entry = calendar?.[iso(timestamp)];
  const holiday = holidayAt(calendar, timestamp);
  const dayOff = calendarDayOff(calendar, timestamp);
  const adjoining = [calendarDayOff(calendar, timestamp - DAY),
    timestamp < cutoff ? calendarDayOff(calendar, timestamp + DAY) : null];
  const [max, min] = temperatures(row);
  const [previousMax, previousMin] = temperatures(previousRow);
  return {
    weekday: date.getUTCDay(),
    season: ['winter', 'spring', 'summer', 'autumn'][Math.floor((date.getUTCMonth() + 1) % 12 / 3)],
    holiday,
    consecutiveHoliday: dayOff === false ? false : dayOff === null ? null
      : adjoining.includes(true) ? true : adjoining.includes(null) ? null : false,
    event: knownRegistration(entry?.event),
    sale: knownRegistration(entry?.sale),
    weather: typeof row.weather === 'string' ? row.weather.trim() || null : null,
    tempMaxC: max,
    tempMinC: min,
    tempMaxChangeC: max === null || previousMax === null ? null : max - previousMax,
    tempMinChangeC: min === null || previousMin === null ? null : min - previousMin,
  };
}

function validGroup(condition, value) {
  if (TEMPERATURE_FIELDS.includes(condition)) {
    return value != null && Number.isFinite(value.min) && Number.isFinite(value.max) &&
      value.min < value.max;
  }
  if (condition === 'holiday' || condition === 'consecutiveHoliday') return typeof value === 'boolean';
  if (condition === 'weekday') return Number.isInteger(value) && value >= 0 && value <= 6;
  if (condition === 'season') return ['spring', 'summer', 'autumn', 'winter'].includes(value);
  if (condition === 'event' || condition === 'sale') return knownRegistration(value) !== null;
  return typeof value === 'string' && value.trim() === value && value.length > 0;
}

function inGroup(value, group, isTemperature) {
  return isTemperature ? value >= group.min && value < group.max : value === group;
}

function emptyTally() {
  return { valid: 0, missing: 0, unknownZero: 0, invalid: 0, excluded: 0, matched: 0 };
}

function pairedValues(metrics, fields) {
  const entries = fields.map(field => metrics[field]);
  const state = ['invalid', 'unknownZero', 'missing'].find(reason =>
    entries.some(entry => entry.state === reason));
  return state ? { state } : {
    state: 'valid',
    values: entries.map(entry => entry.value),
    definition: metrics.wasteYen.definition,
  };
}

function groupKpi(strata, spec, group) {
  let numerator = 0;
  let denominator = 0;
  let rawNumerator = 0;
  let rawDenominator = 0;
  let days = 0;
  for (const stratum of strata) {
    const rows = stratum[group];
    const sum = rows.reduce((total, row) => total + row.values[0], 0);
    const divisor = rows.reduce((total, row) => total + (row.values[1] ?? 0), 0);
    numerator += sum / rows.length;
    denominator += divisor / rows.length;
    rawNumerator += sum;
    rawDenominator += divisor;
    days += rows.length;
  }
  // Both groups receive equal weight across the same set of strata.
  // Ratio KPIs use the same eligible dates for both components.
  const scale = spec.percent ? 100 : 1;
  const ratio = spec.fields.length === 2;
  return {
    value: ratio ? (denominator > 0 ? numerator / denominator * scale : null) : numerator / strata.length,
    observedValue: ratio ? (rawDenominator > 0 ? rawNumerator / rawDenominator * scale : null)
      : rawNumerator / days,
    days,
  };
}

function compareKpi(days, spec, captureStrata) {
  const strata = new Map();
  const tally = { baseline: emptyTally(), target: emptyTally() };
  for (const day of days) {
    const sample = pairedValues(day.metrics, spec.fields);
    const counts = tally[day.group];
    counts[sample.state]++;
    if (sample.state !== 'valid') continue;
    if (day.stratum === null) {
      counts.excluded++;
      continue;
    }
    if (!strata.has(day.stratum)) strata.set(day.stratum, { baseline: [], target: [] });
    strata.get(day.stratum)[day.group].push(sample);
  }
  const shared = [];
  const matchedConditions = [];
  for (const [key, stratum] of strata) {
    if (stratum.baseline.length && stratum.target.length) {
      shared.push(stratum);
      matchedConditions.push(key);
      tally.baseline.matched += stratum.baseline.length;
      tally.target.matched += stratum.target.length;
    } else {
      tally.baseline.excluded += stratum.baseline.length;
      tally.target.excluded += stratum.target.length;
    }
  }
  const result = { counts: tally, matchedStrata: shared.length,
    matchedConditions: matchedConditions.sort().map(key => JSON.parse(key)) };
  if (captureStrata) {
    result.strata = [];
    for (const [key, stratum] of strata) {
      if (!stratum.baseline.length || !stratum.target.length) continue;
      const baseline = groupKpi([stratum], spec, 'baseline');
      const target = groupKpi([stratum], spec, 'target');
      const definitions = spec.fields.includes('wasteYen') ? [...new Set(
        stratum.baseline.concat(stratum.target).map(row => row.definition))] : [];
      result.strata.push({key, definitions, baselineDays: baseline.days, targetDays: target.days,
        baseline: baseline.value, target: target.value});
    }
  }
  if (tally.baseline.matched < 3 || tally.target.matched < 3) {
    return { ...result, status: 'insufficient' };
  }
  const definitions = new Set(shared.flatMap(stratum =>
    stratum.baseline.concat(stratum.target).map(row => row.definition)));
  if (spec.fields.includes('wasteYen') && definitions.size > 1) {
    return { ...result, status: 'definitionMismatch' };
  }
  const baseline = groupKpi(shared, spec, 'baseline');
  const target = groupKpi(shared, spec, 'target');
  if (baseline.value === null || target.value === null) {
    return { ...result, baseline, target, status: 'zeroDenominator' };
  }
  const difference = target.value - baseline.value;
  return {
    ...result, status: 'descriptive', baseline, target, difference,
    percentChange: !spec.percent && baseline.value > 0 ? difference / baseline.value * 100 : null,
    percentagePointChange: spec.percent ? difference : null,
    targetToBaseline: baseline.value > 0 ? target.value / baseline.value : null,
    ...(spec.fields.includes('wasteYen') ? { wasteDefinition: [...definitions][0] } : {}),
  };
}

function matchingCondition(field, conditions, entry) {
  if (!['event', 'sale'].includes(field) || conditions[field] !== 'registered') {
    return conditions[field];
  }
  const ids = entry?.[field + 'Keys'];
  if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== 'string' || !id.trim())) {
    return null;
  }
  return [...new Set(ids)].sort();
}

function registeredYearsOf(store) {
  // Missing registration metadata must not promote historical rows to
  // registered years. Use only explicit, valid calendar-year identifiers.
  return new Set((Array.isArray(store.years) ? store.years : [])
    .filter(year => (typeof year === 'string' || typeof year === 'number') &&
      /^[1-9]\d{3}$/.test(String(year))).map(String));
}

// Reuse the comparison module's exact KPI units, zero evidence and waste-source rules.
function readDailyKpis(store, startDate, endDate, explicitZeros = {}) {
  const start = dateNumber(startDate);
  const end = dateNumber(endDate);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end ||
      (end - start) / DAY >= 366) throw new RangeError('Invalid KPI reading period');
  const { rows } = readRows(store, registeredYearsOf(store), start, end);
  return new Map([...rows].map(([date, row]) => [
    date, dailyMetrics(row, Object.hasOwn(explicitZeros, date) ? explicitZeros[date] : undefined),
  ]));
}

function compareStore(store, calendar, zeros, query) {
  const { start, end, cutoff, condition, baseline, target, isTemperature, matching } = query;
  const registeredYears = registeredYearsOf(store);
  const data = readRows(store, registeredYears, start - (condition.endsWith('ChangeC') ? DAY : 0), end);
  const exclusions = { unregisteredDate: 0, duplicateDate: 0, missingDate: 0,
    invalidDateRows: data.invalidDates, unavailableCondition: 0, outsideGroups: 0, unavailableMatching: 0 };
  const days = [];
  const years = new Set();
  for (let timestamp = start; timestamp <= end; timestamp += DAY) {
    const date = iso(timestamp);
    const year = date.slice(0, 4);
    if (!registeredYears.has(year)) {
      exclusions.unregisteredDate++;
      continue;
    }
    years.add(year);
    if (data.duplicates.has(date)) {
      exclusions.duplicateDate++;
      continue;
    }
    const row = data.rows.get(date);
    if (!row) {
      exclusions.missingDate++;
      continue;
    }
    const previousDate = iso(timestamp - DAY);
    const conditions = dailyConditions(row, data.rows.get(previousDate), calendar, timestamp, cutoff);
    if (query.commonWeekday !== undefined && conditions.weekday !== query.commonWeekday) {
      exclusions.outsideGroups++;
      continue;
    }
    let value = conditions[condition];
    if (condition === 'weather' && query.weatherLabels) {
      value = Object.hasOwn(query.weatherLabels, value) ? query.weatherLabels[value] : null;
    }
    if (value === null) {
      exclusions.unavailableCondition++;
      continue;
    }
    const group = inGroup(value, baseline, isTemperature) ? 'baseline'
      : inGroup(value, target, isTemperature) ? 'target' : null;
    if (group === null) {
      exclusions.outsideGroups++;
      continue;
    }
    const factors = matching.map(field => matchingCondition(field, conditions, calendar?.[date]));
    const stratum = factors.includes(null) ? null : JSON.stringify(factors);
    if (stratum === null) exclusions.unavailableMatching++;
    days.push({ group, stratum, metrics: dailyMetrics(row, zeros?.[date]) });
  }
  return {
    years: [...years], exclusions,
    metrics: Object.fromEntries(Object.entries(KPI).map(([metric, spec]) =>
      [metric, compareKpi(days, spec, query.captureStrata && ['salesYen', 'customers', 'wasteYen'].includes(metric))])),
  };
}

/**
 * Reads an explicitly confirmed Insight snapshot with stores[id].data[year][month].
 * Readiness is asserted by the snapshot owner; the function does not read live stores or storage.
 * Calendar evidence is store/date scoped. For event and sale, noRegistration means no record
 * in the inspected registry, and an omitted value means unknown coverage.
 * Registered event/sale matching needs confirmed eventKeys/saleKeys for that date.
 * Legacy waste fallback and category totals are never mixed in one comparison.
 * Explicit zero evidence is optional because older day rows have numeric zero placeholders.
 * Temperature group ranges are half-open. All returned rates are descriptive.
 */
function compare({
  snapshot, readiness, storeIds, condition, baseline, target, startDate, endDate,
  nowMs, calendar = {}, explicitZeros = {}, commonWeekday, weatherLabels, captureStrata,
} = {}) {
  if (readiness?.confirmed !== true || readiness.pending !== false ||
      readiness.conflict !== false || readiness.held !== false || readiness.dirty !== false) {
    return { status: 'unavailableSnapshot' };
  }
  if (!Number.isFinite(nowMs)) throw new TypeError('A valid reference time is required');
  const cutoff = Math.floor((nowMs + JST_OFFSET) / DAY) * DAY - DAY;
  const end = endDate === undefined ? cutoff : dateNumber(endDate);
  const start = startDate === undefined ? end - 83 * DAY : dateNumber(startDate);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end ||
      end > cutoff || (end - start) / DAY >= 366) throw new RangeError('Invalid comparison period');
  if (!CONDITION_FIELDS.includes(condition) || !validGroup(condition, baseline) ||
      !validGroup(condition, target)) throw new TypeError('Invalid comparison groups');
  const isTemperature = TEMPERATURE_FIELDS.includes(condition);
  if (isTemperature ? baseline.min < target.max && target.min < baseline.max : baseline === target) {
    throw new TypeError('Comparison groups must be disjoint');
  }
  if (!Array.isArray(storeIds) || storeIds.length < 1 || storeIds.length > 2 ||
      new Set(storeIds).size !== storeIds.length || !snapshot?.stores ||
      storeIds.some(id => typeof id !== 'string' || !Object.hasOwn(snapshot.stores, id) ||
        !snapshot.stores[id]?.data || typeof snapshot.stores[id].data !== 'object')) {
    throw new TypeError('Invalid store scope');
  }
  if (commonWeekday !== undefined && (condition === 'weekday' || !validGroup('weekday', commonWeekday))) {
    throw new TypeError('Invalid common weekday');
  }
  const matching = MATCHING_FIELDS.filter(field => field !== condition &&
    !(condition === 'consecutiveHoliday' && field === 'holiday'));
  const query = { start, end, cutoff, condition, baseline, target, isTemperature, matching, commonWeekday, weatherLabels, captureStrata };
  const stores = storeIds.map(id => ({
    id, ...compareStore(snapshot.stores[id], calendar[id], explicitZeros[id], query),
  }));
  const storeComparison = stores.length === 2 ? Object.fromEntries(Object.keys(KPI).map(metric => {
    const [first, second] = stores.map(store => store.metrics[metric]);
    const a = first.targetToBaseline;
    const b = second.targetToBaseline;
    const comparable = a != null && b != null && first.wasteDefinition === second.wasteDefinition &&
      JSON.stringify(first.matchedConditions) === JSON.stringify(second.matchedConditions);
    return [metric, comparable ? (b - a) * 100 : null];
  })) : null;
  return {
    status: 'descriptive', startDate: iso(start), endDate: iso(end), condition,
    baseline: isTemperature ? { min: baseline.min, max: baseline.max } : baseline,
    target: isTemperature ? { min: target.min, max: target.max } : target,
    ...(commonWeekday === undefined ? {} : { commonWeekday }), matching, stores,
    // Index-point difference of the second store versus the first.
    storeComparison,
  };
}

const model = Object.freeze({ compare, readDailyKpis });
if (typeof module !== 'undefined' && module.exports) module.exports = model;
else root.InsightKpiConditionComparison = model;
})(globalThis);
