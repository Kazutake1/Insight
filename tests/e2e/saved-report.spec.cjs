'use strict';
const {test,expect}=require('@playwright/test');
const {reportFixture}=require('../report_fixture.cjs');
require('./helpers/verified-chart.cjs')(test);
async function boot(page,snapshot=reportFixture(),now='2026-10-21T03:00:00Z'){
  await page.clock.setFixedTime(new Date(now));
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.addInitScript(snapshot=>localStorage.setItem('insight_v11',JSON.stringify(snapshot)),snapshot);
  await page.goto('/Index.html',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#insightReportOpen')).toBeAttached();
  await page.waitForFunction(()=>window.InsightTripHistoryResolver&&window.InsightStorage&&window.InsightReportPreview);
  return errors;
}

async function checkReportSpacing(page){
  const layout=await page.locator('#insightReportDialog').evaluate(dialog=>{
    const bounds=n=>n.getBoundingClientRect(),control=id=>dialog.querySelector('#irp-'+id);
    const pairs=[['start','end'],['referenceStart','referenceEnd'],['quantityStart','quantityEnd']].map(ids=>{
      const controls=ids.map(control),a=bounds(controls[0]),b=bounds(controls[1]);
      return {gap:b.left-a.right,aligned:Math.abs(a.top-b.top),
        contained:controls.every(n=>{const r=bounds(n),p=bounds(n.parentElement);return r.left>=p.left-1&&r.right<=p.right+1;})};
    });
    const rows=[['store'],['start','end'],['referenceStart','referenceEnd'],['category','quantityDay'],['quantityStart','quantityEnd']]
      .map(ids=>ids.map(id=>bounds(control(id).parentElement)));
    const vertical=rows.slice(1).map((row,i)=>Math.min(...row.map(r=>r.top))-Math.max(...rows[i].map(r=>r.bottom)));
    const labels=[...dialog.querySelectorAll('.irp-field')].map(label=>{
      return bounds(label.querySelector('input,select')).top-bounds(label.querySelector('span')).bottom;
    });
    return {pairs,vertical,labels,groups:dialog.querySelectorAll('.irp-group[role=group]').length,
      buttonGap:bounds(dialog.querySelector('#insightReportGenerate')).top-bounds(control('quantityEnd')).bottom};
  });
  expect(layout.groups).toBe(2);
  expect(layout.pairs).toHaveLength(3);
  for(const pair of layout.pairs){expect(pair.gap).toBeGreaterThanOrEqual(23);expect(pair.aligned).toBeLessThanOrEqual(1);expect(pair.contained).toBe(true);}
  for(const gap of layout.vertical)expect(gap).toBeGreaterThanOrEqual(23);
  for(const gap of layout.labels)expect(gap).toBeGreaterThanOrEqual(7);
  expect(layout.buttonGap).toBeGreaterThanOrEqual(23);
}

async function checkReportTheme(page){
  const differences=await page.locator('#insightReportDialog').evaluate(dialog=>{
    // Compare with the actual existing event-dialog rules, not another report-only palette.
    const reference=document.createElement('dialog');reference.className='ie-dialog';reference.hidden=true;
    const heading=document.createElement('h2'),input=document.createElement('input'),secondary=document.createElement('button'),
      primary=document.createElement('button');input.type='date';primary.className='ie-primary';
    reference.append(heading,input,secondary,primary);document.body.append(reference);
    try{
      const pairs=[
        [dialog,reference,['backgroundColor','color','borderColor','borderRadius','boxShadow','fontFamily','fontSize']],
        [dialog.querySelector('h2'),heading,['fontSize','fontWeight','color']],
        [dialog.querySelector('input'),input,['backgroundColor','color','borderColor','borderRadius','fontFamily','fontSize']],
        [dialog.querySelector('.irp-head button'),secondary,['backgroundColor','color','borderColor','borderRadius','fontFamily','fontSize']],
        [dialog.querySelector('#insightReportGenerate'),primary,['backgroundColor','color','borderColor','borderRadius','fontFamily','fontSize']]
      ];
      return pairs.flatMap(([actual,expected,properties],index)=>{
        const a=getComputedStyle(actual),b=getComputedStyle(expected);
        return properties.filter(key=>a[key]!==b[key]).map(key=>({index,key,actual:a[key],expected:b[key]}));
      });
    }finally{reference.remove();}
  });
  expect(differences).toEqual([]);
}

async function open(page){
  await page.locator('#insightReportOpen').click();await expect(page.locator('#insightReportDialog')).toBeVisible();
  await expect.poll(()=>page.locator('#insightReportDialog').evaluate(dialog=>{
    const r=dialog.getBoundingClientRect();return Math.max(Math.abs(r.left+r.width/2-innerWidth/2),Math.abs(r.top+r.height/2-innerHeight/2));
  })).toBeLessThanOrEqual(1);
}
test('保存済み報告の条件を店舗全体と販売数に分け、狭幅でも同じ順に操作できる',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await boot(page);
  await expect(page.getByRole('button',{name:'実績報告',exact:true})).toBeVisible();
  await open(page);
  const dialog=page.getByRole('dialog',{name:'実績報告',exact:true});
  await expect(dialog.getByText('未保存の入力は含めず',{exact:false})).toHaveCount(1);
  await expect(dialog.locator('#insightReportStatus')).toBeEmpty();
  const totals=dialog.getByRole('group',{name:'店舗全体の実績比較'});
  const quantities=dialog.getByRole('group',{name:'カテゴリー別の販売数'});
  await expect(totals.getByRole('combobox',{name:'対象店舗',exact:true})).toBeVisible();
  await expect(totals.getByLabel('比較期間・終了',{exact:true})).toBeVisible();
  await expect(totals.getByRole('combobox',{name:'販売数のカテゴリー',exact:true})).toHaveCount(0);
  await expect(quantities.getByRole('combobox',{name:'対象店舗',exact:true})).toHaveCount(0);
  await expect(quantities.getByRole('combobox',{name:'販売数のカテゴリー',exact:true})).toBeVisible();
  await expect(quantities.getByLabel('参照する日付',{exact:true})).toBeVisible();
  await expect(quantities.getByLabel('通常平日の平均販売数・開始日',{exact:true})).toBeVisible();
  await expect(quantities.getByLabel('通常平日の平均販売数・終了日',{exact:true})).toBeVisible();
  const fits=await dialog.evaluate(d=>{
    const r=d.getBoundingClientRect();
    const controls=[...d.querySelectorAll('.irp-field input,.irp-field select')];
    const bounds=controls.map(c=>c.getBoundingClientRect());
    return bounds.length===9&&bounds.every((b,i)=>b.left>=r.left&&b.right<=r.right&&(!i||b.top>=bounds[i-1].bottom+23));
  });
  expect(fits).toBe(true);
  await conditions(page);await generate(page);
});

async function conditions(page,store='store_a'){
  await page.locator('#irp-store').selectOption(store);await page.locator('#irp-category').selectOption('food');
  for(const [id,value] of Object.entries({start:'2026-10-19',end:'2026-10-19',referenceStart:'2026-10-12',referenceEnd:'2026-10-12',
    quantityDay:'2026-10-19',quantityStart:'2026-09-28',quantityEnd:'2026-09-29'}))
    await page.locator('#irp-'+id).fill(value);
}
async function generate(page){
  await page.locator('#insightReportGenerate').click();
  await expect(page.locator('#insightReportText')).toContainText('対象期間：2026-10-19');
  await expect(page.locator('#insightReportText')).toContainText('比較条件の確認（同条件での比較は未確認）');
}
test('明示カテゴリーで保存済み報告を生成し、通信・保存・未保存live混入を起こさない',async({page})=>{
  const errors=await boot(page);
  const before=await page.evaluate(()=>localStorage.getItem('insight_v11'));
  await open(page);await expect(page.locator('#irp-category')).toHaveValue('');
  await page.locator('#insightReportGenerate').click();await expect(page.locator('#insightReportText')).toBeEmpty();
  await conditions(page);
  const counters=await page.evaluate(()=>{
    const originalWrite=Storage.prototype.setItem,originalFetch=window.fetch;let writes=0,requests=0;
    allStores.stores.store_a.data['2026']['10月'][18].売上=1;
    Storage.prototype.setItem=function(){writes++;throw Error('report_must_not_write');};
    window.fetch=function(){requests++;throw Error('report_must_not_fetch');};
    try{document.getElementById('insightReportConditions').requestSubmit();return {writes,requests};}
    finally{Storage.prototype.setItem=originalWrite;window.fetch=originalFetch;}
  });
  expect(counters).toEqual({writes:0,requests:0});
  const output=page.locator('#insightReportText');
  await expect(output).toContainText('80000円');await expect(output).toContainText('日合計0個で確定');
  await expect(output).toContainText('保存値0');await expect(output).toContainText('判定できません');
  await expect(output).not.toContainText('1000円');await expect(output).toContainText('確認情報（非選択も全件保持）');
  await expect(output).toContainText('不足情報（非選択も全件保持）');
  expect(await page.evaluate(()=>localStorage.getItem('insight_v11'))).toBe(before);
  expect(errors).toEqual([]);
});
test('店舗・期間・カテゴリーの変更で消去し店舗を混同しない',async({page})=>{
  const errors=await boot(page);await open(page);await conditions(page);await generate(page);
  await page.locator('#irp-store').selectOption('store_b');await expect(page.locator('#insightReportText')).toBeEmpty();
  await generate(page);await expect(page.locator('#insightReportText')).toContainText('架空店舗B');
  await expect(page.locator('#insightReportText')).toContainText('40000円');
  await expect(page.locator('#insightReportText')).not.toContainText('80000円');
  await page.locator('#irp-end').fill('2026-10-20');await expect(page.locator('#insightReportText')).toBeEmpty();
  await conditions(page);await generate(page);await page.locator('#irp-category').selectOption('');
  await expect(page.locator('#insightReportText')).toBeEmpty();expect(errors).toEqual([]);
});
test('private writerからapply完了まで報告を消し完了後の保存値を読む',async({page})=>{
  const errors=await boot(page);await open(page);await conditions(page);await generate(page);
  const result=await page.evaluate(()=>{
    const original=Storage.prototype.setItem;let duringWrite=false,duringApply=false,blocked=false;
    Storage.prototype.setItem=function(key,value){
      if(key==='insight_v11'){
        duringWrite=document.getElementById('insightReportText').textContent===''&&InsightStorage.reportState().pending>0;
        document.getElementById('insightReportConditions').requestSubmit();
        blocked=document.getElementById('insightReportText').textContent==='';
      }
      return original.call(this,key,value);
    };
    try{
      InsightStorage.transaction(allStores,next=>{next.stores.store_a.data['2026']['10月'][18].売上=70;},null,next=>{
        duringApply=document.getElementById('insightReportText').textContent===''&&InsightStorage.reportState().pending>0;
        allStores=next;
      });
      return {duringWrite,duringApply,blocked,pending:InsightStorage.reportState().pending};
    }finally{Storage.prototype.setItem=original;}
  });
  expect(result).toEqual({duringWrite:true,duringApply:true,blocked:true,pending:0});
  await expect(page.locator('#insightReportText')).toBeEmpty();
  await generate(page);await expect(page.locator('#insightReportText')).toContainText('70000円');
  expect(errors).toEqual([]);
});
test('保存失敗後は閉じて開き直しても生成せず保存内容を保持する',async({page})=>{
  const errors=await boot(page);await open(page);await conditions(page);await generate(page);
  const outcome=await page.evaluate(()=>{
    const before=localStorage.getItem('insight_v11'),original=Storage.prototype.setItem;let caught=false;
    Storage.prototype.setItem=function(key,value){if(key==='insight_v11')throw Error('fictional quota');return original.call(this,key,value);};
    try{allStores.stores.store_a.data['2026']['10月'][18].売上=70;InsightStorage.persistCurrent(allStores);}catch(_){caught=true;}
    finally{Storage.prototype.setItem=original;}
    return {caught,held:InsightStorage.reportState().held,unchanged:localStorage.getItem('insight_v11')===before};
  });
  expect(outcome).toEqual({caught:true,held:true,unchanged:true});
  await expect(page.locator('#insightReportText')).toBeEmpty();
  await page.locator('#insightReportDialog').getByRole('button',{name:'閉じる',exact:true}).click();
  await open(page);await expect(page.locator('#insightReportGenerate')).toBeDisabled();
  await expect(page.locator('#insightReportText')).toBeEmpty();
  await expect(page.locator('#insightReportStatus')).toContainText('保存');
  expect(errors).toEqual([]);
});
test('別タブ更新とpageshow通知で旧本文を保持しない',async({page})=>{
  const errors=await boot(page);await open(page);await conditions(page);await generate(page);
  await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
  await expect(page.locator('#insightReportText')).toBeEmpty();await generate(page);
  await page.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'insight_v11',newValue:null})));
  await expect(page.locator('#insightReportText')).toBeEmpty();
  await page.locator('#insightReportGenerate').click();await expect(page.locator('#insightReportText')).toBeEmpty();
  expect(errors).toEqual([]);
});
test('通常の保存で旧報告を消し、閉じると既存分析AIを操作できる',async({page})=>{
  const errors=await boot(page);await open(page);await conditions(page);await generate(page);
  await page.evaluate(()=>InsightStorage.persistCurrent(allStores));
  await expect(page.locator('#insightReportText')).toBeEmpty();await generate(page);
  await page.locator('#insightReportDialog').getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(page.locator('#insightReportDialog')).not.toBeVisible();
  await expect(page.locator('#insightReportText')).toBeEmpty();
  await page.locator('#aiAnalysisToggle').click();
  await expect(page.locator('#aiAnalysisToggle')).toHaveAttribute('aria-expanded','true');
  await page.locator('#aiAnalysisToggle').click();
  await expect(page.locator('#aiAnalysisToggle')).toHaveAttribute('aria-expanded','false');
  expect(errors).toEqual([]);
});
test('HTML風店舗名を文字として表示し、iPad相当のライトとダークで中央に収まり見切れない',async({page})=>{
  await page.setViewportSize({width:1194,height:834});const errors=await boot(page);
  await page.evaluate(()=>{
    const next=InsightStorage.readSnapshot();next.stores.store_a.name='<img src=x onerror=alert(1)>架空店舗A';
    InsightStorage.writeSnapshot(next);
  });
  await open(page);await conditions(page);await generate(page);
  const output=page.locator('#insightReportText');
  await expect(output).toContainText('<img src=x onerror=alert(1)>架空店舗A');
  await expect(output.locator('img,script,iframe')).toHaveCount(0);
  for(const dark of [false,true]){
    await page.evaluate(value=>document.documentElement.classList.toggle('dark',value),dark);
    for(const viewport of [{width:1194,height:834},{width:834,height:1194}]){
      await page.setViewportSize(viewport);
      const bounds=await page.locator('#insightReportDialog').evaluate(dialog=>{
        const rect=dialog.getBoundingClientRect();
        return {centerX:Math.abs(rect.left+rect.width/2-innerWidth/2),centerY:Math.abs(rect.top+rect.height/2-innerHeight/2),
          inside:rect.left>=0&&rect.right<=innerWidth&&rect.top>=0&&rect.bottom<=innerHeight,overflow:dialog.scrollWidth>dialog.clientWidth,
          inputs:[...dialog.querySelectorAll('input,select,button')].every(n=>n.getBoundingClientRect().height>=44)};
      });
      await checkReportSpacing(page);await checkReportTheme(page);
      expect(bounds.centerX).toBeLessThanOrEqual(1);expect(bounds.centerY).toBeLessThanOrEqual(1);
      expect(bounds.inside).toBe(true);expect(bounds.overflow).toBe(false);expect(bounds.inputs).toBe(true);
    }
  }
  expect(errors).toEqual([]);
});

test('初回表示でも既存イベント画面のデザインに揃い、期間枠と項目・ボタンに余白がある',async({page})=>{
  const errors=await boot(page);await open(page);
  for(const dark of [false,true]){
    await page.evaluate(value=>document.documentElement.classList.toggle('dark',value),dark);
    for(const viewport of [{width:1194,height:834},{width:834,height:1194}]){
      await page.setViewportSize(viewport);await checkReportSpacing(page);await checkReportTheme(page);
    }
  }
  expect(errors).toEqual([]);
});


function confirmedHistoryFixture(){
  const snapshot=reportFixture();
  snapshot.stores.store_a.tripHistoryOverrides={version:1,categories:{food:{'2026-09':{'1':'active','2':'inactive','3':'inactive'}}}};
  return snapshot;
}
test('同梱暦で参考平日平均を確定し、比較と状態不明0は保留する',async({page})=>{
  const errors=await boot(page,confirmedHistoryFixture());await open(page);await conditions(page);await generate(page);
  const output=page.locator('#insightReportText');
  await expect(output).toContainText('平日平均は15個');await expect(output).toContainText('確定日数2日');
  await expect(output).toContainText('比較条件が確認済みではない');await expect(output).toContainText('保存値0');
  await expect(output).toContainText('日合計0個で確定');expect(errors).toEqual([]);
});
test('祝日と土日を除外し、報告時に通信も保存も追加しない',async({page})=>{
  const snapshot=confirmedHistoryFixture();
  for(const [i,n]of [90,50,70,10,20,900,800].entries()){
    const record=JSON.parse(JSON.stringify(snapshot.stores.store_a.salesCounts['2026-10-19']));
    record.food.trips[0]={sales:n,delivery:n};snapshot.stores.store_a.salesCounts['2026-09-'+(21+i)]=record;
  }
  const errors=await boot(page,snapshot);await open(page);await conditions(page);
  await page.locator('#irp-quantityStart').fill('2026-09-21');await page.locator('#irp-quantityEnd').fill('2026-09-27');
  const before=await page.evaluate(()=>localStorage.getItem('insight_v11'));
  const counts=await page.evaluate(()=>{
    const write=Storage.prototype.setItem,fetch=window.fetch;let writes=0,requests=0;
    Storage.prototype.setItem=()=>{writes++;throw Error('report_must_not_write');};
    window.fetch=()=>{requests++;throw Error('report_must_not_fetch');};
    try{document.getElementById('insightReportConditions').requestSubmit();return {writes,requests};}
    finally{Storage.prototype.setItem=write;window.fetch=fetch;}
  });
  expect(counts).toEqual({writes:0,requests:0});
  await expect(page.locator('#insightReportText')).toContainText('平日平均は15個');
  await expect(page.locator('#insightReportText')).toContainText('確定日数2日');
  expect(await page.evaluate(()=>localStorage.getItem('insight_v11'))).toBe(before);expect(errors).toEqual([]);
});
test('暦確認日前の要求では参考平均を確定しない',async({page})=>{
  const errors=await boot(page,confirmedHistoryFixture(),'2026-10-20T03:00:00Z');
  await open(page);await conditions(page);await generate(page);
  await expect(page.locator('#insightReportText')).not.toContainText('平日平均は15個');
  await expect(page.locator('#insightReportText')).toContainText('80000円');expect(errors).toEqual([]);
});
for(const missing of ['history','events']){
  test('暦があっても'+missing+'が未確認なら平均を確定しない',async({page})=>{
    const snapshot=confirmedHistoryFixture();
    if(missing==='history')delete snapshot.stores.store_a.tripHistoryOverrides;
    else delete snapshot.eventManagement;
    const errors=await boot(page,snapshot);await open(page);await conditions(page);await generate(page);
    await expect(page.locator('#insightReportText')).not.toContainText('平日平均は15個');
    await expect(page.locator('#insightReportText')).toContainText('日合計0個で確定');expect(errors).toEqual([]);
  });
}

test('比較条件の詳細は複数理由を保持し、同じ曜日でも祝日の違いを示す',async({page})=>{
  const errors=await boot(page);await open(page);await conditions(page);await generate(page);
  const output=page.locator('#insightReportText');
  await expect(output).toContainText('当期の保存値0は1日分の入力状態が不明');
  await expect(output).toContainText('曜日構成：一致。当期 月曜1日／比較期間 月曜1日');
  await expect(output).toContainText('祝日構成（曜日別）：違いあり。当期 該当日なし／比較期間 月曜1日');
  await expect(output).toContainText('イベント登録：当期 登録なし／比較期間 登録なし');
  await expect(output).toContainText('実際の開催有無や登録条件の同等性は未確認');
  await expect(output).toContainText('集計定義：未確認');
  await expect(output).not.toContainText('変化率の絶対値は');expect(errors).toEqual([]);
});
test('イベント資料がない場合は登録なしと表示しない',async({page})=>{
  const snapshot=reportFixture();delete snapshot.eventManagement;
  const errors=await boot(page,snapshot);await open(page);await conditions(page);await generate(page);
  await expect(page.locator('#insightReportText')).toContainText('イベント登録：未確認');
  await expect(page.locator('#insightReportText')).not.toContainText('イベント登録：当期 登録なし');
  expect(errors).toEqual([]);
});
test('暦資料対象外の比較期間を未確認として表示し条件変更で詳細も消す',async({page})=>{
  const snapshot=reportFixture();Object.values(snapshot.stores).forEach(store=>store.years.push('2025'));
  const errors=await boot(page,snapshot);await open(page);await conditions(page);
  await page.locator('#irp-referenceStart').fill('2025-10-13');await page.locator('#irp-referenceEnd').fill('2025-10-13');
  await generate(page);
  await expect(page.locator('#insightReportText')).toContainText('祝日構成：未確認。当期 資料確認済み／比較期間 資料の確認範囲外');
  await page.locator('#irp-referenceStart').fill('2025-10-14');
  await expect(page.locator('#insightReportText')).toBeEmpty();expect(errors).toEqual([]);
});

test('詳細作成中に条件が失効した場合は旧報告も詳細も公開しない',async({page})=>{
  const errors=await boot(page);await open(page);await conditions(page);
  const result=await page.evaluate(()=>{
    const original=window.InsightReport;let calls=0;
    window.InsightReport=Object.assign({},original,{selectCalendar(...args){
      const selected=original.selectCalendar(...args);
      if(++calls===2)document.getElementById('irp-start').dispatchEvent(new Event('input',{bubbles:true}));
      return selected;
    }});
    try{
      document.getElementById('insightReportConditions').requestSubmit();
      return {calls,text:document.getElementById('insightReportText').textContent,
        heading:document.getElementById('insightReportCapturedAt').textContent};
    }finally{window.InsightReport=original;}
  });
  expect(result.calls).toBe(3);expect(result.text).toBe('');expect(result.heading).toBe('');
  await expect(page.locator('#insightReportStatus')).toContainText('報告を生成できません');
  await generate(page);expect(errors).toEqual([]);
});

test('完全な1日分は保存値の単純差を示し、同条件比較の保留と祝日差を区別する',async({page})=>{
  const errors=await boot(page);await open(page);await conditions(page);await generate(page);
  const output=page.locator('#insightReportText');
  await expect(output).toContainText('保存値の単純比較（条件差の調整なし）');
  await expect(output).toContainText('売上：当期80000円／比較期間100000円。差 -20000円（減少）、増減率 -20%');
  await expect(output).toContainText('客数：当期80人／比較期間100人。差 -20人（減少）、増減率 -20%');
  await expect(output).toContainText('売上の同条件比較は保留します');
  await expect(output).not.toContainText('売上の増減は判定できません');
  await expect(output).toContainText('祝日構成（曜日別）：違いあり');
  await expect(output).toContainText('廃棄金額：保留。当期の保存値0の入力状態が不明');
  await expect(output).not.toContainText('差 -3000円');expect(errors).toEqual([]);
});
test('入力不足と日数差では単純差を表示せず、揃った条件へ戻した時だけ表示する',async({page})=>{
  const errors=await boot(page);await open(page);await conditions(page);
  await page.locator('#irp-end').fill('2026-10-20');await generate(page);
  const output=page.locator('#insightReportText');
  await expect(output).toContainText('売上：保留。');
  await expect(output).toContainText('対象日数が異なる');await expect(output).not.toContainText('差 -20000円');
  await page.locator('#irp-end').fill('2026-10-19');await expect(output).toBeEmpty();
  await generate(page);await expect(output).toContainText('差 -20000円');expect(errors).toEqual([]);
});
test('対象店舗とイベント条件が変わっても保存値だけを比較し、保存も送信もしない',async({page})=>{
  const snapshot=reportFixture();
  snapshot.eventManagement.events.push({id:'current-sale',scope:'global',type:'sale',startDate:'2026-10-19',endDate:'2026-10-19'});
  const errors=await boot(page,snapshot);await open(page);await conditions(page,'store_b');
  const before=await page.evaluate(()=>localStorage.getItem('insight_v11'));
  const counters=await page.evaluate(()=>{
    const write=Storage.prototype.setItem,fetch=window.fetch;let writes=0,requests=0;
    Storage.prototype.setItem=()=>{writes++;throw Error('must_not_write');};
    window.fetch=()=>{requests++;throw Error('must_not_send');};
    try{document.getElementById('insightReportConditions').requestSubmit();return {writes,requests};}
    finally{Storage.prototype.setItem=write;window.fetch=fetch;}
  });
  expect(counters).toEqual({writes:0,requests:0});
  const output=page.locator('#insightReportText');
  await expect(output).toContainText('架空店舗B');
  await expect(output).toContainText('売上：当期40000円／比較期間100000円。差 -60000円（減少）、増減率 -60%');
  await expect(output).toContainText('イベント登録：当期 1件の登録あり／比較期間 登録なし');
  await expect(output).toContainText('条件差は調整していません');
  expect(await page.evaluate(()=>localStorage.getItem('insight_v11'))).toBe(before);expect(errors).toEqual([]);
});

function focusReadyFixture(values={sales:80,waste:6000,customers:80}){
  const snapshot=confirmedHistoryFixture();
  Object.assign(snapshot.stores.store_a.data['2026']['10月'][18],
    {売上:values.sales,廃棄金額:values.waste,客数:values.customers,weather:'晴'});
  return snapshot;
}
async function focusSection(page){
  return (await page.locator('#insightReportText').textContent()).split('確認情報（非選択も全件保持）')[0];
}
test('冒頭の注目項目に保存値の3指標の変化を並べ、同条件比較の未確認は本文へ保持する',async({page})=>{
  const errors=await boot(page,focusReadyFixture());await open(page);await conditions(page);await generate(page);
  const summary=await focusSection(page);
  expect(summary).toContain('保存値の単純差を含みます');
  const rows=summary.split('\n').filter(l=>l.startsWith('・'));
  expect(rows).toHaveLength(3);
  expect(rows[0]).toContain('売上：当期80000円');expect(rows[1]).toContain('廃棄金額：当期6000円');expect(rows[2]).toContain('客数：当期80人');
  expect(summary).not.toContain('同条件比較は保留');
  await expect(page.locator('#insightReportText')).toContainText('売上の同条件比較は保留します');
  await expect(page.locator('#insightReportText')).toContainText('祝日構成（曜日別）：違いあり');expect(errors).toEqual([]);
});
test('入力状態不明と資料不足は変化より優先し、非選択の客数変化も残す',async({page})=>{
  const snapshot=confirmedHistoryFixture(),errors=await boot(page,snapshot);
  await open(page);await conditions(page);await generate(page);
  const rows=(await focusSection(page)).split('\n').filter(l=>l.startsWith('・'));
  expect(rows).toHaveLength(3);expect(rows[0]).toContain('廃棄金額の増減は判定できません');
  expect(rows[1]).toContain('天候資料は未提供');expect(rows[2]).toContain('売上：当期80000円');
  await expect(page.locator('#insightReportText')).toContainText('客数：当期80人／比較期間100人。差 -20人');
  expect(errors).toEqual([]);
});
test('保存値が同じなら変化なしを示し、注目項目を数合わせしない',async({page})=>{
  const errors=await boot(page,focusReadyFixture({sales:100,waste:3000,customers:100}));
  await open(page);await conditions(page);await generate(page);
  const summary=await focusSection(page);
  expect(summary).toContain('状態：保存値の単純比較で3指標は差なし');
  expect(summary).toContain('注目候補なし。数合わせの項目は作成していません');
  expect(summary.split('\n').filter(l=>l.startsWith('・'))).toHaveLength(0);
  await expect(page.locator('#insightReportText')).toContainText('当期100000円／比較期間100000円');
  expect(errors).toEqual([]);
});
test('小さな変化を変化なしとは表示せず、全件の差と率を保持する',async({page})=>{
  const errors=await boot(page,focusReadyFixture({sales:99,waste:2990,customers:99}));
  await open(page);await conditions(page);await generate(page);
  const summary=await focusSection(page);
  expect(summary).toContain('状態：保存値の変化は実験用閾値未満');
  expect(summary).not.toContain('3指標は差なし');
  await expect(page.locator('#insightReportText')).toContainText('差 -1000円（減少）、増減率 -1%');
  expect(errors).toEqual([]);
});

test('iPhone幅で保存全体が上限超過でも、選択範囲から報告する',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const snapshot=reportFixture();
  snapshot.stores.store_b.fixturePadding='架'.repeat(2000001);
  await boot(page,snapshot);
  const before=await page.evaluate(()=>localStorage.getItem('insight_v11'));
  const requests=[];page.on('request',req=>requests.push(req.url()));
  await open(page);await conditions(page);
  await generate(page);
  await expect(page.locator('#insightReportText')).toContainText('80000円');
  expect(await page.evaluate(()=>localStorage.getItem('insight_v11'))).toBe(before);
  expect(requests).toEqual([]);
});

test('店舗名やカテゴリー名の変更後は古い候補で報告を生成しない',async({page})=>{
  await boot(page);await open(page);await conditions(page);
  await page.evaluate(()=>{
    const next=InsightStorage.readSnapshot();
    next.salesCountManagement.categories.find(c=>c.id==='food').name='架空の改名';
    InsightStorage.writeSnapshot(next);
  });
  await page.locator('#insightReportGenerate').click();
  await expect(page.locator('#insightReportStatus')).toContainText('登録内容が変わりました');
  await expect(page.locator('#insightReportText')).toBeEmpty();
});

test('実績報告は狭幅でも増減率と実績を先に表示し、文章は詳細に収める',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const errors=await boot(page,confirmedHistoryFixture());
  await open(page);
  const result=page.locator('#insightReportResult');
  await expect(result).toBeHidden();
  await conditions(page);
  await generate(page);
  await expect(result).toBeVisible();
  await expect(result.getByRole('heading',{name:'結果',exact:true})).toBeFocused();
  await expect(result.locator('.irp-metrics dd')).toHaveText(['-20%','-20%','比較不可','0個','15個']);
  const table=result.getByRole('table',{name:'期間別の実績'});
  await expect(table.getByRole('row').filter({hasText:'売上'}).getByRole('cell')).toHaveText(['80,000円','100,000円']);
  await expect(table.getByRole('row').filter({hasText:'廃棄金額'}).getByRole('cell')).toHaveText(['未確定','3,000円']);
  await expect(result.getByText('架空米飯',{exact:true})).toBeVisible();
  await expect(result.getByText('保存値の増減率（条件差の調整なし）')).toBeVisible();
  const details=result.locator('details');
  await expect(details).toHaveJSProperty('open',false);
  await expect(result.locator('pre')).toBeHidden();
  expect(await result.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
  await details.locator('summary').press('Enter');
  await expect(details).toHaveJSProperty('open',true);
  await expect(result.locator('pre')).toBeVisible();
  await page.locator('#irp-store').selectOption('store_b');
  await expect(result).toBeHidden();
  await expect(details).toHaveJSProperty('open',false);
  await expect(result.locator('.irp-metrics dd')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('実績報告が生成できない項目を特定し、条件を直すと生成できる',async({page})=>{
  const errors=await boot(page);
  await open(page);await conditions(page);
  const status=page.locator('#insightReportStatus');
  const result=page.locator('#insightReportResult');
  await generate(page);
  for(const [field,value,text] of [
    ['quantityDay','2026-10-21','「参照する日付」は対象期間内の日付を選んでください。'],
    ['quantityEnd','2026-10-20','「通常平日の平均販売数・終了日」は、対象期間の開始日より前にしてください。'],
    ['referenceEnd','2026-10-19','比較期間の終了日は、対象期間の開始日より前にしてください。'],
    ['referenceStart','2026-10-13','比較期間の終了日は開始日以降にしてください。'],
    ['end','2026-10-22','対象期間の終了日は今日以前にしてください。'],
    ['start','','対象期間・開始日に有効な日付を入力してください。'],
    ['category','','販売数のカテゴリーを選んでください。']
  ]){
    const control=page.locator('#irp-'+field);
    if(field==='category')await control.selectOption(value);
    else await control.fill(value);
    await page.locator('#insightReportGenerate').click();
    await expect(status).toHaveText(text);
    await expect(result).toBeHidden();
    await expect(page.locator('#insightReportText')).toBeEmpty();
    await conditions(page);
  }
  await page.locator('#irp-referenceStart').fill('2025-10-12');
  await page.locator('#irp-referenceEnd').fill('2025-10-12');
  await page.locator('#insightReportGenerate').click();
  await expect(status).toContainText('比較期間に、選択した店舗で登録されていない年');
  await conditions(page);await generate(page);await expect(result).toBeVisible();
  expect(errors).toEqual([]);
});
