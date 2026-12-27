'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {compare}=require('../insight_category_condition_comparison_v1.js');
const ready={confirmed:true,pending:false,held:false,conflict:false,dirty:false};
const normal={holiday:false,event:'noRegistration',sale:'noRegistration'};
const day=n=>new Date(Date.UTC(2026,10,2+n)).toISOString().slice(0,10);
function fixture(){
  return {snapshot:{stores:{a:{years:['2026'],data:{},salesCounts:{},wasteCounts:{}},b:{years:['2026'],data:{},salesCounts:{},wasteCounts:{}}},
    salesCountManagement:{categories:[{id:'cat_onigiri',name:'fictional',activeTrips:[true,true,true]},{id:'y',hidden:true,activeTrips:[true,true,true]}]}},
    readiness:{...ready},storeIds:['a'],categoryIds:['cat_onigiri'],condition:'weather',baseline:'晴',target:'雨',
    startDate:day(0),endDate:day(27),nowMs:Date.parse('2026-11-30T00:00:00+09:00'),
    calendar:{a:{},b:{}}};
}
function add(q,n,weather,sales,delivery,waste=0,id='a',cat='cat_onigiri',e=normal){
  const d=typeof n==='string'?n:day(n),s=q.snapshot.stores[id],y=d.slice(0,4),m=Number(d.slice(5,7)),dd=Number(d.slice(8,10));
  const rows=(s.data[y]??={})[m+'月']??=[];
  if(!rows.some(r=>r.d===dd))rows.push({d:dd,weather});
  (s.salesCounts[d]??={})[cat]={trips:[0,1,2].map(()=>({sales,delivery}))};
  (s.wasteCounts[d]??={})[cat]={trips:[waste,waste,waste]};
  q.calendar[id][d]={...e};
}
function six(q,id='a',cat='cat_onigiri'){
  // Three matched weekdays in each condition, within the current month.
  for(const n of [0,1,2])add(q,n,'晴',10+n,20+n,0,id,cat);
  for(const n of [7,8,9])add(q,n,'雨',20+n-7,30+n-7,1,id,cat);
}
function result(q){return compare(q).stores[0].categories[0];}
test('matches category and trip counts, daily totals and paired delivery/sales without mutating input',()=>{
  const q=fixture();six(q);const before=JSON.stringify(q),r=result(q);
  assert.equal(r.daily.sales.status,'descriptive');
  assert.equal(r.daily.sales.baseline.average,33);
  assert.equal(r.daily.sales.target.average,63);
  assert.equal(r.trips[0].metrics.sales.baseline.average,11);
  assert.equal(r.daily.waste.baseline.average,0);
  assert.equal(r.daily.waste.percentChange,null);
  assert.equal(r.daily.deliverySales.baseline.deliveryAverage,63);
  assert.equal(r.daily.deliverySales.baseline.salesAverage,33);
  assert.ok(Math.abs(r.daily.deliverySales.baseline.correlation-1)<1e-10);
  assert.equal(JSON.stringify(q),before);
});
test('missing and invalid counts are not zero; paired and complete totals require the same eligible data',()=>{
  const q=fixture();six(q);
  q.snapshot.stores.a.salesCounts[day(0)].cat_onigiri.trips[1].sales=null;
  q.snapshot.stores.a.salesCounts[day(1)].cat_onigiri.trips[1].sales=false;
  const r=result(q);
  assert.equal(r.daily.sales.counts.baseline.missing,1);
  assert.equal(r.daily.sales.counts.baseline.invalid,1);
  assert.equal(r.daily.sales.status,'insufficient');
  assert.equal(r.daily.delivery.status,'descriptive');
  assert.equal(r.daily.deliverySales.status,'insufficient');
  assert.equal(r.trips[0].metrics.sales.status,'descriptive');
});
test('category identity and explicit store selection isolate results, including hidden categories',()=>{
  const q=fixture();six(q);six(q,'b');six(q,'a','y');
  q.snapshot.stores.b.salesCounts[day(7)].cat_onigiri.trips[0].sales=500;
  q.storeIds=['a','b'];q.categoryIds=['cat_onigiri','y'];const r=compare(q);
  assert.equal(r.stores[0].categories[0].daily.sales.target.average,63);
  assert.equal(r.stores[0].categories[1].hidden,true);
  assert.ok(r.stores[1].categories[0].daily.sales.target.average>63);
  assert.equal(r.stores[1].categories[1].daily.sales.status,'insufficient');
});
test('does not infer historical inactive trips from current settings, even for daily totals',()=>{
  const q=fixture();six(q);q.snapshot.salesCountManagement.categories[0].activeTrips=[true,true,false];
  for(const rec of Object.values(q.snapshot.stores.a.salesCounts))rec.cat_onigiri.trips[2]={delivery:null,sales:null};
  for(const rec of Object.values(q.snapshot.stores.a.wasteCounts))rec.cat_onigiri.trips[2]=null;
  const r=result(q);
  assert.equal(r.daily.sales.status,'insufficient');
  assert.equal(r.daily.sales.counts.baseline.unverifiedTrip,3);
  assert.equal(r.trips[0].metrics.sales.status,'descriptive');
});
test('uses registered years only, never stored rows to infer registration',()=>{
  const q=fixture();six(q);delete q.snapshot.stores.a.years;
  assert.equal(result(q).exclusions.unregisteredDate,28);
  assert.equal(result(q).daily.sales.status,'insufficient');
});
test('JST yesterday, one calendar year default, three calendar years maximum including leap days',()=>{
  const q=fixture();q.startDate=undefined;q.endDate=undefined;q.nowMs=Date.parse('2028-03-01T00:00:00+09:00');
  let r=compare(q);
  assert.equal(r.startDate,'2027-03-01');assert.equal(r.endDate,'2028-02-29');
  assert.equal(r.earliestAllowedDate,'2025-03-01');
  r=compare({...q,startDate:'2025-03-01'});
  assert.equal(r.startDate,'2025-03-01');
  assert.throws(()=>compare({...q,startDate:'2025-02-28'}),RangeError);
  assert.throws(()=>compare({...q,endDate:'2028-03-01'}),RangeError);
});
test('matches event identity and treats unverified sale targeting as unknown',()=>{
  const q=fixture();six(q);
  q.calendar.a[day(0)]={...normal,event:'registered',eventKeys:['a']};
  q.calendar.a[day(7)]={...normal,event:'registered',eventKeys:['b']};
  q.calendar.a[day(8)]={...normal,sale:'registered'};
  const r=result(q);
  assert.equal(r.exclusions.unavailableMatching,1);
  assert.equal(r.daily.sales.status,'insufficient');
});
test('compares category-targeted sale versus confirmed no category-targeted sale',()=>{
  const q=fixture();six(q);q.condition='sale';q.baseline='noRegistration';q.target='registered';
  for(const n of [7,8,9])q.calendar.a[day(n)]={...normal,sale:'registered',saleCategoryIds:['cat_onigiri']};
  assert.equal(result(q).daily.sales.status,'descriptive');
  q.calendar.a[day(9)].saleCategoryIds=['y'];
  assert.equal(result(q).daily.sales.status,'insufficient');
});
test('rejects non-confirmed snapshots and invalid scope; no browser or network access in comparison',()=>{
  const q=fixture();
  for(const f of ['pending','held','conflict','dirty'])assert.deepEqual(compare({...q,readiness:{...ready,[f]:true}}),{status:'unavailableSnapshot'});
  assert.throws(()=>compare({...q,categoryIds:['unknown']}),TypeError);
  assert.throws(()=>compare({...q,storeIds:['a','a']}),TypeError);
  const prev=globalThis.fetch;
  try{globalThis.fetch=()=>{throw Error('unexpected network');};six(q);assert.equal(result(q).daily.sales.status,'descriptive');}
  finally{globalThis.fetch=prev;}
});

function historicalOctober(q){
  q.startDate='2026-10-05';
  for(const [kind,dates] of [['晴',['05','06','07']],['雨',['12','13','14']]]){
    for(const date of dates){
      const d='2026-10-'+date;
      add(q,d,kind,kind==='晴'?10:20,30);
      const shop=q.snapshot.stores.a;
      shop.salesCounts[d].cat_onigiri.trips[2]={delivery:null,sales:null};
      shop.wasteCounts[d].cat_onigiri.trips[2]=null;
    }
  }
}

function setOctoberThirdTripInactive(q){
  q.snapshot.stores.a.tripHistoryOverrides={version:1,categories:{cat_onigiri:{'2026-10':{3:'inactive'}}}};
}

test('historical manual inactivity permits like-for-like daily totals and excludes the inactive trip',()=>{
  const q=fixture();historicalOctober(q);setOctoberThirdTripInactive(q);
  const before=JSON.stringify(q),r=result(q);
  assert.equal(r.daily.sales.status,'descriptive');
  assert.equal(r.daily.sales.baseline.average,20);
  assert.equal(r.daily.sales.target.average,40);
  assert.deepEqual(r.daily.sales.matchedConditions.map(([,mask])=>mask),Array(3).fill([true,true,false]));
  assert.equal(r.trips[2].metrics.sales.counts.baseline.inactiveTrip,3);
  assert.equal(r.trips[2].metrics.sales.counts.target.inactiveTrip,3);
  assert.equal(r.daily.deliverySales.baseline.deliveryAverage,60);
  assert.equal(JSON.stringify(q),before);
});

test('historically inferred inactivity does not establish a complete daily total',()=>{
  const q=fixture();historicalOctober(q);
  const extra='2026-10-19';
  add(q,extra,'くもり',10,30);
  q.snapshot.stores.a.salesCounts[extra].cat_onigiri.trips[2]={delivery:null,sales:null};
  q.snapshot.stores.a.wasteCounts[extra].cat_onigiri.trips[2]=null;
  const resolver=require('../insight_trip_history_resolver_v1.js');
  const decision=resolver.resolveDate(q.snapshot,'a','cat_onigiri','2026-10-05',{today:'2026-11-30'});
  assert.equal(decision.trips[2].status,'inactive');
  assert.equal(decision.trips[2].source,'inference');
  assert.equal(decision.trips[2].tentative,true);
  const r=result(q);
  assert.equal(r.daily.sales.status,'insufficient');
  assert.equal(r.daily.sales.counts.baseline.unverifiedTrip,3);
  assert.equal(r.trips[0].metrics.sales.status,'descriptive');
  assert.equal(r.trips[2].metrics.sales.counts.baseline.inactiveTrip,0);
});

test('a saved historical zero conflicting with a manual override requires review',()=>{
  const q=fixture();historicalOctober(q);setOctoberThirdTripInactive(q);
  q.snapshot.stores.a.salesCounts['2026-10-05'].cat_onigiri.trips[2].sales=0;
  const resolver=require('../insight_trip_history_resolver_v1.js');
  const decision=resolver.resolveDate(q.snapshot,'a','cat_onigiri','2026-10-05',{today:'2026-11-30'});
  assert.equal(decision.trips[2].conflict,true);
  const r=result(q);
  assert.equal(r.daily.sales.status,'insufficient');
  assert.equal(r.daily.sales.counts.baseline.unverifiedTrip,3);
  assert.equal(r.trips[2].metrics.sales.counts.baseline.valid,0);
  assert.equal(r.trips[0].metrics.sales.status,'descriptive');
});

test('different active trip masks exclude daily pairs but still allow comparisons for a shared trip',()=>{
  const q=fixture();historicalOctober(q);setOctoberThirdTripInactive(q);
  for(const d of [12,13,14]){
    q.snapshot.stores.a.data['2026']['10月'].find(row=>row.d===d).weather='くもり';
  }
  for(const n of [0,1,2])add(q,n,'雨',20,30);
  const r=result(q);
  assert.equal(r.daily.sales.status,'insufficient');
  assert.equal(r.daily.sales.counts.baseline.valid,3);
  assert.equal(r.daily.sales.counts.target.valid,3);
  assert.equal(r.daily.sales.counts.baseline.excluded,3);
  assert.equal(r.daily.sales.counts.target.excluded,3);
  assert.equal(r.daily.deliverySales.matchedStrata,0);
  assert.equal(r.trips[0].metrics.sales.status,'descriptive');
});

test('multi-year aggregation uses registered years and rejects rows from unregistered years',()=>{
  const q=fixture();six(q);
  q.startDate='2024-11-01';
  q.snapshot.stores.a.years=['2025','2026'];
  for(const d of ['03','04','05'])add(q,'2025-11-'+d,'晴',30,40);
  for(const d of ['10','11','12'])add(q,'2025-11-'+d,'雨',40,50);
  add(q,'2024-11-04','晴',1000,1000);
  const r=result(q);
  assert.equal(r.daily.sales.status,'descriptive');
  assert.equal(r.daily.sales.baseline.days,6);
  assert.equal(r.daily.sales.target.days,6);
  assert.equal(r.daily.sales.baseline.average,61.5);
  assert.equal(r.daily.sales.target.average,91.5);
  assert.ok(r.exclusions.unregisteredDate>0);
});

const {discover}=require('../insight_trend_discovery_v1.js');
test('STEP4 uses the confirmed snapshot, six matched dates, and bounded per-store allocation',()=>{
  const q=fixture();
  q.storeIds=['a','b'];
  for(const id of q.storeIds){
    for(let i=0;i<14;i++){
      const wet=i>=7, sign=id==='a'?1:-1;
      add(q,i,wet?'雨':'晴',10+(wet?2*sign:0),20,0,id);
      const row=q.snapshot.stores[id].data['2026']['11月'][i];
      Object.assign(row,{売上:100+(wet?sign:0),客数:20+(wet?sign:0),廃棄金額:100+(wet?sign:0)});
    }
  }
  const before=JSON.stringify(q);
  const r=discover(q);
  assert.deepEqual(r,discover(q));
  assert.equal(JSON.stringify(q),before);
  for(const [index,store] of r.stores.entries()){
    assert.deepEqual(store.candidates.map(c=>c.metric),['salesYen','customers','categorySales']);
    assert.deepEqual(store.candidates.map(c=>c.difference),[1000,1,6].map(x=>index?-x:x));
    for(const c of store.candidates){
      assert.equal(c.storeId,store.id);assert.equal(c.baselineDays,7);assert.equal(c.targetDays,7);
      assert.equal(c.condition,'weather');assert.equal(c.endDate,day(27));
    }
    assert.equal(store.candidates[2].categoryId,'cat_onigiri');
  }
  q.readiness.dirty=true;
  assert.deepEqual(discover(q),{status:'unavailableSnapshot'});
  q.readiness.dirty=false;
  for(const row of q.snapshot.stores.a.data['2026']['11月'].slice(0,2))row.weather='';
  assert.deepEqual(discover(q).stores[0].candidates,[]);
});

test('STEP4 respects category sale scope and explicit zero sales',()=>{
  const q=fixture();q.categoryIds=['y','cat_onigiri'];
  for(let i=0;i<14;i++){
    const sale=i>=7;
    const evidence=sale?{...normal,sale:'registered',saleCategoryIds:['cat_onigiri'],saleKeysByCategory:{cat_onigiri:['discount']}}:normal;
    for(const cat of q.categoryIds)add(q,i,'晴',sale?5:0,20,0,'a',cat,evidence);
  }
  const candidates=discover(q).stores[0].candidates;
  assert.equal(candidates.length,1);
  assert.deepEqual([candidates[0].condition,candidates[0].categoryId,candidates[0].difference],['sale','cat_onigiri',15]);
  delete q.snapshot.stores.a.years;
  assert.deepEqual(discover(q).stores[0].candidates,[]);
});

test('84 days: sunny and rainy Saturday families preserve exact labels and six days per group',()=>{
  const q=fixture();
  const start=Date.UTC(2026,2,1);
  q.startDate='2026-03-01';q.endDate='2026-05-23';q.nowMs=Date.UTC(2026,4,24);
  const sunny=['快晴','晴'],rainy=['小雨','雨','大雨'],excluded=['晴曇','雷雨','雪','不明'];
  const shop=q.snapshot.stores.a;
  for(let i=0;i<84;i++){
    const d=new Date(start+i*86400000),week=Math.floor(i/7),weekday=d.getUTCDay();
    const wet=week%2===1,labels=wet?rainy:sunny;
    const weather=weekday===2?excluded[week%4]:labels[Math.floor(week/2)%labels.length];
    const uplift=wet&&weekday===6?90:0;
    add(q,d.toISOString().slice(0,10),weather,10+uplift,110);
    shop.data['2026'][(d.getUTCMonth()+1)+'月'].at(-1).売上=100+uplift;
  }
  const before=JSON.stringify(q);
  const candidates=discover(q).stores[0].candidates;
  assert.equal(JSON.stringify(q),before);
  for(const [metric,difference] of [['salesYen',90000],['categorySales',270]]){
    const c=candidates.find(candidate=>candidate.metric===metric&&candidate.commonWeekday===6);
    assert.ok(c,metric);assert.equal(c.condition,'weather');
    assert.deepEqual([c.baseline,c.target,c.baselineDays,c.targetDays,c.difference],['晴系','雨系',6,6,difference]);
    assert.deepEqual(c.weatherLabels,{'快晴':'晴系','晴':'晴系','小雨':'雨系','雨':'雨系','大雨':'雨系'});
  }
  const exact={...q,commonWeekday:6};
  const kpi=require('../insight_kpi_condition_comparison_v1.js').compare(exact).stores[0].metrics.salesYen;
  for(const m of [kpi,compare(exact).stores[0].categories[0].daily.sales]){
    assert.equal(m.counts.baseline.matched,3);assert.equal(m.counts.target.matched,2);
  }
  // Replacing one eligible wet Saturday must drop both metrics below threshold.
  const saturday=shop.data['2026']['3月'].find(row=>row.d===14);
  assert.equal(saturday.weather,'小雨');
  for(const label of excluded){
    saturday.weather=label;
    assert.ok(discover(q).stores[0].candidates.every(c=>c.commonWeekday!==6),label);
  }
});

test('日別分析はおにぎり以外のカテゴリーに限定せず、便別結果をおにぎりだけに返す',()=>{
  const q=fixture();six(q);six(q,'a','y');q.categoryIds=['cat_onigiri','y'];
  const [onigiri,other]=compare(q).stores[0].categories;
  assert.equal(onigiri.trips.length,3);assert.deepEqual(other.trips,[]);
  assert.equal(other.daily.sales.baseline.average,33);assert.equal(other.daily.sales.target.average,63);
});
