'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {evaluate} = require('../insight_trend_reliability_v1.js');
const DAY = 86400000;
const normal = {holiday:false, sale:'noRegistration', event:'noRegistration'};
const day = (base, i) => new Date(Date.parse(base) + i * DAY).toISOString().slice(0,10);
function fixture(ids=['a']) {
  return {snapshot:{stores:Object.fromEntries(ids.map(id=>[id,{years:['2026','2027','2028'],data:{},salesCounts:{}}])),
    salesCountManagement:{categories:[{id:'x',activeTrips:[true,true,true]}]}},
    calendar:Object.fromEntries(ids.map(id=>[id,{}])), storeIds:ids, categoryIds:['x'],
    nowMs:Date.parse('2028-03-01T00:00:00+09:00'),
    readiness:{confirmed:true,dirty:false,pending:false,held:false,conflict:false}};
}
function add(q,id,date,weather,sales,evidence=normal) {
  const [year,m,d]=date.split('-'), shop=q.snapshot.stores[id];
  const rows=(shop.data[year]??={})[Number(m)+'月']??=[];
  rows.push({d:Number(d),weather,売上:sales});
  shop.salesCounts[date]={x:{trips:[0,1,2].map(()=>({delivery:10,sales}))}};
  q.calendar[id][date]={...evidence};
}
function fortnight(q,base,diff,id='a',days=7,evidence=normal) {
  for(let i=0;i<days;i++){
    add(q,id,day(base,i),'快晴',20,evidence);
    add(q,id,day(base,i+7),'大雨',20+diff,evidence);
  }
}
function result(q,metric='salesYen',id='a'){
  return evaluate(q).stores.find(s=>s.id===id).evaluations.find(e=>e.candidate.metric===metric&&e.candidate.condition==='weather');
}
test('fixed selection, signed magnitude, category scope, JST leap boundary and separate store outcomes',()=>{
  const q=fixture(['a','b']);
  for(const id of q.storeIds) {
    fortnight(q,'2027-02-01',1,id);
    fortnight(q,'2028-02-07',id==='a'?1:-1,id);
  }
  const before=structuredClone(q), report=evaluate(q);
  assert.deepEqual(q,before);
  for(const [index,s] of report.stores.entries()){
    assert.ok(s.evaluations.length<=3);
    for(const ev of s.evaluations){
      assert.equal(ev.status,index?'一致せず':'同傾向');
      assert.equal(ev.candidate.storeId,s.id);
      assert.equal(ev.previous.baselineDays,7);
      assert.equal(ev.recent.targetDays,7);
      assert.equal(ev.previous.endDate,'2027-02-28');
      assert.equal(ev.recent.endDate,'2028-02-29');
      if(ev.candidate.metric==='categorySales'){
        assert.equal(ev.candidate.categoryId,'x');assert.equal(ev.previous.startDate,'2026-03-01');
        assert.equal(ev.recent.startDate,'2027-03-01');assert.equal(ev.previous.difference,3);
      }else{
        assert.equal(ev.previous.startDate,'2026-12-07');assert.equal(ev.recent.startDate,'2027-12-08');
        assert.equal(ev.previous.difference,1000);
      }
    }
  }
  assert.deepEqual(report.stores[0].evaluations.map(e=>e.candidate.metric),['salesYen','categorySales']);
  const oldSelection=report.stores.map(s=>s.evaluations.map(e=>e.candidate));
  for(const row of q.snapshot.stores.a.data['2028']['2月'])row.売上=20;
  q.snapshot.stores.a.salesCounts['2028-02-07'].x.trips[0].sales=null;
  q.snapshot.stores.a.tripHistoryOverrides={version:1,categories:{x:{'2028-02':{3:'inactive'}}}};
  const updated=evaluate(q);
  assert.deepEqual(updated.stores.map(s=>s.evaluations.map(e=>e.candidate)),oldSelection);
  assert.equal(result(q).status,'一致せず');assert.equal(result(q).recent.difference,0);
});
test('shared strata require six days per arm; false calendar matches and missing rows do not count',()=>{
  const q=fixture();fortnight(q,'2027-02-01',1);
  fortnight(q,'2028-02-07',1,'a',6);
  assert.equal(result(q).status,'同傾向');
  q.snapshot.stores.a.data['2028']['2月'][0].売上=null;
  assert.equal(result(q).status,'データ不足');assert.equal(result(q).recent.baselineDays,5);
  for(const d of Object.keys(q.calendar.a).filter(d=>d.startsWith('2028')))q.calendar.a[d].holiday=true;
  assert.equal(result(q).reason,'noCommonStrata');assert.equal(result(q).previous.baselineDays,0);
  for(const flag of ['dirty','pending','held','conflict']){
    assert.deepEqual(evaluate({...q,readiness:{...q.readiness,[flag]:true}}),{status:'unavailableSnapshot'});
  }
});
test('old discovery direction must survive restriction to the validation strata',()=>{
  const q=fixture();
  fortnight(q,'2027-02-01',10);
  const event={...normal,event:'registered',eventKeys:['shared']};
  fortnight(q,'2027-02-15',-1,'a',7,event);
  fortnight(q,'2028-02-07',-2,'a',7,event);
  const e=result(q);
  assert.ok(e.candidate.difference>0);
  assert.equal(e.previous.difference,-1000);assert.equal(e.recent.difference,-2000);
  assert.equal(e.status,'一致せず');
});
test('a partial historical month uses dated observations; later sales and current settings cannot change selection',()=>{
  const q=fixture();
  q.nowMs=Date.parse('2028-02-17T00:00:00+09:00');
  fortnight(q,'2027-02-01',1);fortnight(q,'2028-02-01',1);
  const old=result(q,'categorySales').candidate;
  q.snapshot.salesCountManagement.categories[0].activeTrips=[false,false,false];
  q.snapshot.stores.a.salesCounts['2027-02-17']={x:{trips:'invalid'}};
  assert.deepEqual(result(q,'categorySales').candidate,old);
  delete q.snapshot.stores.a.salesCounts['2027-02-01'].x.trips[2].sales;
  const partial=result(q,'categorySales');
  assert.equal(partial.candidate.baselineDays,6);
});
test('leap day as exclusive boundary and January year transition',()=>{
  const q=fixture();
  q.nowMs=Date.parse('2028-02-29T00:00:00+09:00');
  fortnight(q,'2027-02-01',1);fortnight(q,'2028-02-07',1);
  const cat=result(q,'categorySales');
  assert.equal(cat.previous.endDate,'2027-02-27');assert.equal(cat.recent.startDate,'2027-02-28');
  const jan=fixture();jan.nowMs=Date.parse('2028-01-01T00:00:00+09:00');
  fortnight(jan,'2026-12-07',1);fortnight(jan,'2027-12-06',1);
  assert.equal(result(jan).recent.endDate,'2027-12-31');
  assert.equal(result(jan,'categorySales').previous.endDate,'2026-12-31');
});

test('incompatible trip composition and waste definitions cannot validate a discovery',()=>{
  const q=fixture();fortnight(q,'2027-02-01',1);fortnight(q,'2028-02-07',1);
  const shop=q.snapshot.stores.a;
  for(const row of shop.data['2027']['2月'])row.廃棄金額=row.売上;
  const wasteKeys=['米飯','調理パン','麺類・その他','デリカテッセン','スイーツ','FF','その他デイリー','パン・ペストリー'];
  for(const row of shop.data['2028']['2月']){
    row.haiki=Object.fromEntries(wasteKeys.map(key=>[key,key==='米飯'?row.売上:0]));
  }
  for(const [d,entry] of Object.entries(shop.salesCounts)){
    if(d.startsWith('2028'))entry.x.trips[2]={sales:null,delivery:null};
  }
  shop.tripHistoryOverrides={version:1,categories:{x:{'2028-02':{3:'inactive'}}}};
  assert.equal(result(q,'categorySales').reason,'noCommonStrata');
  assert.equal(result(q,'wasteYen').reason,'wasteDefinitionMismatch');
});

test('common strata are equally weighted and a flat historical intersection is not confirmed',()=>{
  const q=fixture(),event={...normal,event:'registered',eventKeys:['fixture']};
  fortnight(q,'2027-02-01',2);fortnight(q,'2027-02-15',0,'a',7,event);
  fortnight(q,'2028-01-31',1);fortnight(q,'2028-02-14',5,'a',7,event);
  // Double the frequency of the normal strata in the recent window only.
  fortnight(q,'2028-01-10',1);
  const e=result(q);
  assert.equal(e.recent.difference,3000);assert.equal(e.previous.difference,1000);
  for(const [date,entry] of Object.entries(q.calendar.a))
    if(date.startsWith('2028')&&entry.event==='noRegistration')entry.event=undefined;
  const flat=result(q);
  assert.equal(flat.previous.difference,0);
  assert.equal(flat.status,'一致せず');
});

for(const [month,period] of [['2027-02','previous'],['2028-02','recent']]){
  test('partial-month inactive override affects only the matched category in '+period,()=>{
    const q=fixture(['a','b']);
    q.nowMs=Date.parse('2028-02-17T00:00:00+09:00');
    for(const id of q.storeIds){
      fortnight(q,'2027-02-01',1,id);
      fortnight(q,'2028-02-01',1,id);
      for(const entry of Object.values(q.snapshot.stores[id].salesCounts))entry.x.trips[2].sales=0;
    }
    const normal=evaluate(q);
    const shop=q.snapshot.stores.a;
    shop.tripHistoryOverrides={version:1,categories:{y:{[month]:{3:'inactive'}},x:{'2028-03':{3:'inactive'}}}};
    q.snapshot.salesCountManagement.categories[0].activeTrips=[false,false,false];
    assert.deepEqual(evaluate(q),normal);
    shop.tripHistoryOverrides.categories.x[month]={3:'inactive'};
    const actual=evaluate(q);
    assert.deepEqual(actual.stores[1],normal.stores[1]);
    const expected=structuredClone(normal.stores[0].evaluations);
    const cat=expected.find(e=>e.candidate.metric==='categorySales');
    assert.equal(cat.status,'同傾向');
    cat.status='データ不足';cat.reason='tripOverrideConflict';
    Object.assign(cat[period],{difference:null,baselineDays:0,targetDays:0});
    assert.deepEqual(actual.stores[0].evaluations,expected);
  });
}
