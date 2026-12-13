'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {analyze,calendarFor,readConfirmed,wasteChatSummary}=require('../insight_management_workspace_v1.js');
const now=Date.parse('2026-05-15T00:00:00+09:00');
const dates=id=>[id,'2026-05-01','2026-05-03'];
const eventsApi=entries=>({validate(){},list(){return entries;}});
const make=()=>({current:'a',stores:{a:{haikibudget:{total:9000}},b:{haikibudget:{total:20}}},
  salesCountManagement:{categories:[{id:'rice',name:'米飯',aliases:['おにぎり']},{id:'bread',name:'パン'},{id:'retired',hidden:true}]}});
const registered=(id,type,sale)=>({id,type,startDate:'2026-05-01',endDate:'2026-05-03',snapshot:{sale}});

test('retains calendar provenance and period boundaries, without extrapolating holidays',()=>{
  const d=calendarFor(make(),'a',now,eventsApi([])).a;
  assert.deepEqual(d['2026-05-06'],{holiday:true,event:'noRegistration',sale:'noRegistration'});
  assert.equal(d['2026-05-14'].holiday,false);
  assert.equal(d['2026-05-15'],undefined);
  const earlier=calendarFor(make(),'a',Date.parse('2026-01-01T00:00:00+09:00'),eventsApi([])).a;
  assert.equal(earlier['2023-12-30'].holiday,undefined);
});
test('map sale to explicit category aliases and use registration identities on covered dates',()=>{
  const a=calendarFor(make(),'a',now,eventsApi([
    registered('sale-1','sale',{category:'おにぎり'}),
    registered('sale-2','sale',{categoryId:'bread'}),
    registered('fair','nearby'),
  ])).a;
  for(const date of dates('2026-05-02')){
    assert.deepEqual(a[date].saleKeysByCategory,{rice:['sale-1'],bread:['sale-2']});
    assert.deepEqual(a[date].eventKeys,['fair']);
  }
  assert.equal(a['2026-05-04'].sale,'noRegistration');
});
test('ambiguous or obsolete sale category stays unknown without changing store registration',()=>{
  const s=make();
  s.salesCountManagement.categories[1].aliases=['おにぎり'];
  for(const sale of [{category:'おにぎり'},{categoryId:'obsolete',category:'米飯'}]){
    const cal=calendarFor(s,'a',now,eventsApi([registered('sale-unknown','sale',sale)])).a;
    assert.equal(cal['2026-05-02'].sale,'registered');
    assert.equal(cal['2026-05-02'].saleCategoryIds,undefined);
    assert.equal(cal['2026-05-02'].saleKeysByCategory,undefined);
  }
  const bad=calendarFor(s,'a',now,{validate(){throw Error('bad data');}}).a;
  assert.equal(bad['2026-05-02'].sale,undefined);
  assert.equal(bad['2026-05-02'].holiday,false);
});
test('single committed store is passed to all five modules with a scoped waste budget and no fabricated zero evidence',()=>{
  const s=make(),copy=structuredClone(s),hits=[];
  const stub=name=>input=>{
    hits.push(name);
    assert.equal(input.snapshot,s);
    assert.deepEqual(input.storeIds,['a']);
    assert.deepEqual(Object.keys(input.calendar),['a']);
    assert.deepEqual(input.categoryIds,['rice','bread']);
    assert.equal(input.explicitZeros,undefined);
    assert.deepEqual(input.readiness,{confirmed:true,pending:false,held:false,conflict:false,dirty:false});
    if(name==='outlook')assert.deepEqual(input.targets,{a:{'2026-05':{wasteBudgetYen:279000}}});
    return {status:name};
  };
  const res=analyze(s,'a',now,{events:eventsApi([]),kpi:{compare:stub('kpi')},category:{compare:stub('category')},
    discovery:{discover:stub('discovery')},reliability:{evaluate:stub('reliability')},outlook:{project:stub('outlook')}});
  assert.deepEqual(hits,['kpi','category','discovery','reliability','outlook']);
  for(const key of hits)assert.equal(res[key].status,key);
  assert.deepEqual(s,copy);
});
test('daily waste budget becomes the selected JST calendar month target',()=>{
  const snapshot=make();
  snapshot.stores.b.haikibudget.total='10000';
  const capture=(id,when)=>analyze(snapshot,id,Date.parse(when),{
    events:eventsApi([]),outlook:{project:({targets})=>targets},
  }).outlook;
  for(const [when,month,budget] of [
    ['2026-02-15T12:00:00Z','2026-02',280000],
    ['2028-02-15T12:00:00Z','2028-02',290000],
    ['2026-04-15T12:00:00Z','2026-04',300000],
    ['2026-05-15T12:00:00Z','2026-05',310000],
    ['2026-12-31T14:59:59Z','2026-12',310000],
    ['2026-12-31T15:00:00Z','2027-01',310000],
    ['2027-01-31T15:00:00Z','2027-02',280000],
  ]) assert.deepEqual(capture('b',when),{b:{[month]:{wasteBudgetYen:budget}}});
  assert.deepEqual(capture('a','2026-04-15T12:00:00Z'),{a:{'2026-04':{wasteBudgetYen:270000}}});
});
test('unset, invalid and overflowing daily waste budgets do not become targets',()=>{
  const snapshot=make();
  for(const value of [undefined,null,'',0,'0',-1,1.5,NaN,Infinity,'1e5','2.5','1,000',
    '9007199254740992',Number.MAX_SAFE_INTEGER,Math.floor(Number.MAX_SAFE_INTEGER/31)+1]){
    snapshot.stores.a.haikibudget.total=value;
    const {outlook}=analyze(snapshot,'a',now,{events:eventsApi([]),outlook:{project:({targets})=>targets}});
    assert.deepEqual(outlook,{},String(value));
  }
});
test('individual module failures do not hide usable outlooks',()=>{
  const r=analyze(make(),'a',now,{outlook:{project:()=>({status:'evaluated'})}});
  assert.equal(r.analysisState,'partial');
  assert.equal(r.category,null);
  assert.equal(r.reliability,null);
  assert.equal(r.outlook.status,'evaluated');
});
test('localStorage source requires a stable revision and no holds, pending operations or conflict',async()=>{
  const snapshot=make();let n=1,read=0;
  const state={revision:1,pending:0,held:false,conflict:false};
  const env={localStorage:{getItem:()=>null},InsightStorage:{reportState:()=>({...state}),snapshotWritesHeld:()=>false,
    readSnapshot(){read++; if(n>1)state.revision++;return snapshot;}}};
  assert.equal(await readConfirmed(env),snapshot);
  for(const v of [{pending:1},{held:true},{conflict:true}]){
    Object.assign(state,v);
    await assert.rejects(readConfirmed(env),/analysis_source/);
    assert.equal(read,1);
    for(const key of Object.keys(v))state[key]=key==='pending'?0:false;
  }
  n=2;
  await assert.rejects(readConfirmed(env),/analysis_source/);
  assert.equal(read,2);
});
test('IndexedDB reader never falls back to legacy, even when adoption is unresolved',async()=>{
  const s=make(),env={localStorage:{getItem:()=>'{adoption}'},InsightStorage:{readSnapshot(){assert.fail('legacy');}}};
  await assert.rejects(readConfirmed(env),/analysis_source/);
  env.InsightIndexedDBCandidateV1={isAdopted:()=>true};
  await assert.rejects(readConfirmed(env),/analysis_source/);
  env.InsightIndexedDBSalesInputPreviewV1={readCommittedView:async()=>({snapshot:s})};
  assert.equal(await readConfirmed(env),s);
  env.InsightIndexedDBSalesInputPreviewV1.readCommittedView=async()=>{throw Error('changed');};
  await assert.rejects(readConfirmed(env),/changed/);
});

test('Chat copy contains only selected Outlook aggregates and rounds the band outward',()=>{
  const m={unit:'yen',status:'estimated',monthEnd:{low:10001,estimate:10349,high:11301},alert:{target:10000}};
  const outlook={status:'evaluated',rangeKind:'observedWeekdayScenario',month:'2026-12',throughDate:'2026-12-14',
    stores:[{id:'private-id',name:'非共有の店舗',metrics:{wasteYen:m,salesYen:{actualTotal:123456789}}}]};
  assert.equal(wasteChatSummary(outlook),[
    '廃棄の月末見通し（Insight）','対象月：2026-12','実績の締め日：2026-12-14',
    '予算：100％','月末見込み：103.5％','参考幅：100.0％〜113.1％',
    '参考幅は曜日別の実績に基づく目安で、確率ではありません。',
  ].join('\n'));
  assert.equal(wasteChatSummary({...outlook,stores:[outlook.stores[0],outlook.stores[0]]}),'');
  assert.equal(wasteChatSummary({...outlook,month:'2026-12\n店舗名'}),'');
  m.alert.target=0;
  assert.match(wasteChatSummary(outlook),/予算比：算出不可/);
  assert.doesNotMatch(wasteChatSummary(outlook),/円|10349|103\.5|11301/);
  m.status='insufficientData';
  assert.match(wasteChatSummary(outlook),/見通し：データ不足/);
  assert.doesNotMatch(wasteChatSummary(outlook),/100％|参考幅：/);
});

test('forecast copy validates calendar days including first-day and leap-year cutoffs',()=>{
  const copy=(month,throughDate)=>wasteChatSummary({status:'evaluated',rangeKind:'observedWeekdayScenario',
    month,throughDate,stores:[{metrics:{wasteYen:{unit:'yen',status:'insufficientData'}}}]});
  for(const d of ['2026-02-29','2026-02-31','2026-01-30','2026-03-01'])assert.equal(copy('2026-02',d),'');
  assert.match(copy('2026-02','2026-01-31'),/2026-01-31/);
  assert.match(copy('2024-03','2024-02-29'),/2024-02-29/);
  assert.match(copy('2026-01','2025-12-31'),/2025-12-31/);
});

test('analysis distinguishes total failure from an ordinary lack of data',()=>{
  const s=make();
  s.salesCountManagement.categories=[];
  const api={events:eventsApi([]),kpi:{compare(){throw Error('fixture');}},outlook:{project:()=>({status:'unavailableDependency'})}};
  assert.equal(analyze(s,'a',now,api).analysisState,'failed');
  const insufficient=()=>({status:'insufficientData'});
  assert.equal(analyze(s,'a',now,{...api,kpi:{compare:insufficient},outlook:{project:insufficient}}).analysisState,'complete');
});

test('unavailable snapshots fail only the affected analyses and permit retry',()=>{
  const snapshot=make();
  const unavailable=()=>({status:'unavailableSnapshot'});
  const modules={kpi:'compare',category:'compare',discovery:'discover',reliability:'evaluate',outlook:'project'};
  const api={events:eventsApi([])};
  for(const [name,method] of Object.entries(modules))api[name]={[method]:unavailable};
  assert.equal(analyze(snapshot,'a',now,api).analysisState,'failed');
  for(const [name,method] of Object.entries(modules)) {
    const ok={status:name==='outlook'?'evaluated':'descriptive',stores:[]};
    api[name][method]=()=>ok;
    const partial=analyze(snapshot,'a',now,api);
    assert.equal(partial.analysisState,'partial');
    assert.equal(partial[name],ok);
    api[name][method]=unavailable;
  }
  snapshot.salesCountManagement.categories=[];
  api.kpi.compare=()=>({status:'descriptive',stores:[]});
  api.outlook.project=()=>({status:'evaluated',stores:[{metrics:{salesYen:{status:'insufficientData'}}}]});
  const retry=analyze(snapshot,'a',now,api);
  assert.equal(retry.analysisState,'complete');
  assert.equal(retry.hasCategories,false);
  assert.equal(retry.category,null);
});
