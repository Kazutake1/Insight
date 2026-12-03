'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {compare}=require('../insight_category_condition_comparison_v1.js');
const ready={confirmed:true,pending:false,held:false,conflict:false,dirty:false};
const normal={holiday:false,event:'noRegistration',sale:'noRegistration'};
const day=n=>new Date(Date.UTC(2026,10,2+n)).toISOString().slice(0,10);
function fixture(){
  return {snapshot:{stores:{a:{years:['2026'],data:{},salesCounts:{},wasteCounts:{}},b:{years:['2026'],data:{},salesCounts:{},wasteCounts:{}}},
    salesCountManagement:{categories:[{id:'x',name:'fictional',activeTrips:[true,true,true]},{id:'y',hidden:true,activeTrips:[true,true,true]}]}},
    readiness:{...ready},storeIds:['a'],categoryIds:['x'],condition:'weather',baseline:'晴',target:'雨',
    startDate:day(0),endDate:day(27),nowMs:Date.parse('2026-11-30T00:00:00+09:00'),
    calendar:{a:{},b:{}}};
}
function add(q,n,weather,sales,delivery,waste=0,id='a',cat='x',e=normal){
  const d=typeof n==='string'?n:day(n),s=q.snapshot.stores[id],y=d.slice(0,4),m=Number(d.slice(5,7)),dd=Number(d.slice(8,10));
  const rows=(s.data[y]??={})[m+'月']??=[];
  if(!rows.some(r=>r.d===dd))rows.push({d:dd,weather});
  (s.salesCounts[d]??={})[cat]={trips:[0,1,2].map(()=>({sales,delivery}))};
  (s.wasteCounts[d]??={})[cat]={trips:[waste,waste,waste]};
  q.calendar[id][d]={...e};
}
function six(q,id='a',cat='x'){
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
  q.snapshot.stores.a.salesCounts[day(0)].x.trips[1].sales=null;
  q.snapshot.stores.a.salesCounts[day(1)].x.trips[1].sales=false;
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
  q.snapshot.stores.b.salesCounts[day(7)].x.trips[0].sales=500;
  q.storeIds=['a','b'];q.categoryIds=['x','y'];const r=compare(q);
  assert.equal(r.stores[0].categories[0].daily.sales.target.average,63);
  assert.equal(r.stores[0].categories[1].hidden,true);
  assert.ok(r.stores[1].categories[0].daily.sales.target.average>63);
  assert.equal(r.stores[1].categories[1].daily.sales.status,'insufficient');
});
test('does not infer historical inactive trips from current settings, even for daily totals',()=>{
  const q=fixture();six(q);q.snapshot.salesCountManagement.categories[0].activeTrips=[true,true,false];
  for(const rec of Object.values(q.snapshot.stores.a.salesCounts))rec.x.trips[2]={delivery:null,sales:null};
  for(const rec of Object.values(q.snapshot.stores.a.wasteCounts))rec.x.trips[2]=null;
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
  for(const n of [7,8,9])q.calendar.a[day(n)]={...normal,sale:'registered',saleCategoryIds:['x']};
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
