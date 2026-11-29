const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const window={};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../insight_waste_insights_v1.js'),'utf8'),{
  window,Date,getWeekday:(year,month,day)=>new Date(Number(year),month,day).getDay()
});
const {summarize}=window.InsightWasteInsights;
const categories=['米飯','調理パン'];
const row=(day,first,second=0)=>({d:String(day),haiki:{米飯:first,調理パン:second}});

test('forecast uses only completed dates, calendar days, eight-category amounts and total budget',()=>{
  const result=summarize([row(1,100,200),row(3,100),row(5,9999),row(29,9999)],categories,2024,1,2000,new Date(2024,1,5));
  assert.equal(result.total,400);
  assert.equal(result.throughDay,4);
  assert.equal(result.forecast,2900);
  assert.equal(result.gap,900);
  assert.equal(result.used,20);
  assert.equal(result.remaining,64);
  assert.equal(result.averages[0][3],100); // Feb 1 was Thursday.
  assert.equal(result.averages[0][4],0);
  assert.equal(result.averages[0][0],null);
  assert.equal(result.averages[1][3],200);
});

test('month start, all-zero values, future month and missing budgets have no inferred ratios',()=>{
  const first=new Date(2026,1,1);
  const last=new Date(2026,1,28);
  const monthStart=summarize([row(1,100)],categories,2026,1,54,first);
  assert.equal(monthStart.forecast,null);
  assert.equal(monthStart.used,null);
  const empty=summarize([row(1,0)],categories,2026,1,0,last);
  assert.equal(empty.forecast,null);
  assert.ok(empty.averages.flat().every(value=>value===null));
  const future=summarize([row(1,500)],categories,2026,2,999,last);
  assert.equal(future.total,0);
  assert.equal(future.forecast,null);
  assert.equal(future.budget,null);
  const noBudget=summarize([row(1,100)],categories,2026,1,0,last);
  assert.equal(noBudget.gap,null);
  assert.equal(noBudget.remaining,null);
  assert.equal(noBudget.forecast,100/27*28);
  const over=summarize([row(1,100)],categories,2026,1,50,last);
  assert.equal(over.remaining,-50);
  assert.equal(over.used,200);
});

test('past periods compare saved actuals with the selected store’s current budget',()=>{
  const result=summarize([row(1,60),row(8,40),row(29,25),row(30,999)],categories,2024,1,1000,new Date(2025,1,3));
  assert.equal(result.throughDay,29);
  assert.equal(result.total,125);
  assert.equal(result.budget,1000);
  assert.equal(result.gap,-875);
  assert.equal(result.used,12.5);
  assert.equal(result.remaining,null);
  assert.equal(result.forecast,null);
  assert.equal(result.averages[0][3],25);
  assert.equal(result.averages[1][3],0);
});

test('past budget differences cover exact and exceeded limits and require a confirmed amount and budget',()=>{
  const past=(rows,budget)=>summarize(rows,categories,2026,0,budget,new Date(2026,1,5));
  for(const [budget,gap,used] of [[250,0,100],[200,50,125],[0,null,null],[undefined,null,null],[Infinity,null,null]]){
    const result=past([row(1,250)],budget);
    assert.equal(result.gap,gap);
    assert.equal(result.used,used);
    assert.equal(result.remaining,null);
  }
  for(const rows of [undefined,[row(1,0)]]){
    const result=past(rows,200);
    assert.equal(result.budget,200);
    assert.equal(result.gap,null);
    assert.equal(result.used,null);
  }
});
