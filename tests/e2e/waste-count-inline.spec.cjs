const {test,expect}=require('@playwright/test');
const {inflateSync}=require('node:zlib');
require('./helpers/verified-chart.cjs')(test);

test('販売数入力の納品・販売・廃棄欄は先頭のゼロを除去し保存後も数値を維持する',async({page})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');
  await expect(page.locator('#navSalesCount')).toBeVisible();
  await page.locator('#navSalesCount').click();
  const card=page.locator('#scCalendar .sc-day:not(.empty)').first();
  const delivery=card.locator('.sc-delivery-row input').first();
  const sales=card.locator('.sc-sales-row input').first();
  const waste=card.locator('.sc-waste-row input').first();
  const blank=card.locator('.sc-delivery-row input').nth(1);
  const zeroWaste=card.locator('.sc-waste-row input').nth(1);

  await delivery.fill('00');
  await expect(delivery).toHaveValue('0');
  await sales.fill('010');
  await expect(sales).toHaveValue('10');
  await waste.fill('00025');
  await expect(waste).toHaveValue('25');
  await zeroWaste.fill('000');
  await expect(zeroWaste).toHaveValue('0');
  await blank.fill('00');
  await expect(blank).toHaveValue('0');
  await blank.fill('');
  await expect(blank).toHaveValue('');
  await expect(card.locator('.sc-total-delivery')).toHaveText('0');
  await expect(card.locator('.sc-total-sales')).toHaveText('10');
  await expect(card.locator('.sc-total-waste')).toHaveText('25※');

  const key=await page.evaluate(()=>{
    const period=InsightSalesCount.getPeriod();
    return {
      date:String(period.year)+'-'+String(period.month).padStart(2,'0')+'-01',
      categoryId:document.querySelector('#scCategory').value,
      storeId:allStores.current
    };
  });
  await expect(page.locator('#scSave')).toBeEnabled();
  await page.locator('#scSave').click();
  await expect(page.locator('#scSave')).toBeDisabled();
  const saved=await page.evaluate(({date,categoryId,storeId})=>{
    const store=allStores.stores[storeId];
    return {
      delivery:store.salesCounts[date][categoryId].trips.map(v=>v.delivery),
      sales:store.salesCounts[date][categoryId].trips.map(v=>v.sales),
      waste:store.wasteCounts[date][categoryId].trips
    };
  },key);
  expect(saved.delivery).toEqual([0,null,null]);
  expect(saved.sales).toEqual([10,null,null]);
  expect(saved.waste).toEqual([25,0,null]);

  await page.reload();
  await expect(page.locator('#navSalesCount')).toBeVisible();
  await page.locator('#navSalesCount').click();
  const again=page.locator('#scCalendar .sc-day:not(.empty)').first();
  await expect(again.locator('.sc-delivery-row input').first()).toHaveValue('0');
  await expect(again.locator('.sc-delivery-row input').nth(1)).toHaveValue('');
  await expect(again.locator('.sc-sales-row input').first()).toHaveValue('10');
  await expect(again.locator('.sc-waste-row input').first()).toHaveValue('25');
  await expect(again.locator('.sc-waste-row input').nth(1)).toHaveValue('0');
  expect(errors).toEqual([]);
});

test('納品・販売・廃棄を同じ日付カードから一括保存し再表示できる',async({page})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  // ローカルHTTPでのWebKit/Chromium検証ではHTTPS強制だけを除外する。
  await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');
  await expect(page.locator('#navSalesCount')).toBeVisible();
  await page.locator('#navSalesCount').click();
  await expect(page.locator('#pageSalesCount')).toHaveClass(/show/);

  const card=page.locator('#scCalendar .sc-day:not(.empty)').first();
  await expect(card.locator('.sc-trip')).toHaveCount(3);
  await expect(card.locator('.sc-waste-row input')).toHaveCount(3);
  await expect(card.locator('.sc-total-waste')).toHaveText('—');
  await expect(card.locator('.sc-total-waste')).not.toHaveClass(/has-val/);
  await expect(page.locator('.sc-average-card .sc-waste-row')).toHaveCount(0);
  const initial=await page.evaluate(()=>{
    const store=allStores.stores[allStores.current];
    return {sales:JSON.stringify(store.salesCounts),daily:JSON.stringify(store.data),haiki:JSON.stringify(store.haikibudget||null)};
  });
  const key=await page.evaluate(()=>{
    const p=InsightSalesCount.getPeriod();
    return {date:String(p.year)+'-'+String(p.month).padStart(2,'0')+'-01',categoryId:document.getElementById('scCategory').value,storeId:allStores.current};
  });

  await card.locator('.sc-delivery-row input').first().fill('12');
  await card.locator('.sc-sales-row input').first().fill('8');
  await card.locator('.sc-waste-row input').first().fill('0');
  await card.locator('.sc-waste-row input').nth(1).fill('3');
  await expect(card.locator('.sc-total-waste')).toHaveText('3※');
  await expect(card.locator('.sc-total-waste')).toHaveClass(/has-val/);
  await page.evaluate(()=>{
    document.documentElement.classList.remove('dark');
    document.body.classList.remove('dark');
  });
  // The input transitions its foreground for 150ms after entry and theme changes.
  const expectedBlue='rgb(37, 99, 235)';
  await expect.poll(()=>card.evaluate((node,blue)=>{
    const color=el=>getComputedStyle(el).color;
    const [zero,positive]=node.querySelectorAll('.sc-waste-row input');
    return {
      zero:color(zero),
      positive:color(positive),
      total:color(node.querySelector('.sc-total-waste')),
      deliveryIsDifferent:color(node.querySelector('.sc-total-delivery'))!==blue,
      salesIsDifferent:color(node.querySelector('.sc-total-sales'))!==blue,
    };
  },expectedBlue)).toEqual({
    zero:expectedBlue,positive:expectedBlue,total:expectedBlue,deliveryIsDifferent:true,salesIsDifferent:true
  });
  await expect(page.locator('#scSave')).toBeEnabled();
  await page.locator('#scSave').click();
  await expect(page.locator('#scSave')).toBeDisabled();

  const saved=await page.evaluate(({storeId,date,categoryId})=>{
    const store=allStores.stores[storeId];
    return {daily:JSON.stringify(store.data),haiki:JSON.stringify(store.haikibudget||null),
      sale:store.salesCounts[date][categoryId].trips[0],
      waste:store.wasteCounts[date][categoryId].trips};
  },key);
  expect(saved.daily).toBe(initial.daily);
  expect(saved.haiki).toBe(initial.haiki);
  expect(saved.sale.delivery).toBe(12);
  expect(saved.sale.sales).toBe(8);
  expect(saved.waste).toEqual([0,3,null]);

  // 販売のみ再編集しても保存済み廃棄数は消えない。
  await card.locator('.sc-sales-row input').first().fill('9');
  await page.locator('#scSave').click();
  await expect(page.locator('#scSave')).toBeDisabled();
  expect(await page.evaluate(({storeId,date,categoryId})=>
    allStores.stores[storeId].wasteCounts[date][categoryId].trips,key)).toEqual([0,3,null]);

  await page.reload();
  await expect(page.locator('#navSalesCount')).toBeVisible();
  await page.locator('#navSalesCount').click();
  await expect(page.locator('#scCalendar .sc-waste-row input').first()).toHaveValue('0');
  await expect(page.locator('#scCalendar .sc-waste-row input').nth(1)).toHaveValue('3');
  expect(errors).toEqual([]);
});

test('11インチ相当の画面幅でカレンダーカードの3入力行が切れない',async({page})=>{
  await page.setViewportSize({width:1194,height:834});
  await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');
  await page.locator('#navSalesCount').click();
  const geometry=await page.locator('#scCalendar').evaluate(grid=>{
    const card=grid.querySelector('.sc-day:not(.empty)');
    const total=card.querySelector('.sc-total-waste');
    const r=card.getBoundingClientRect(),t=total.getBoundingClientRect();
    return {height:r.height,visible:t.bottom<=r.bottom+1,scrollDiff:grid.scrollWidth-grid.clientWidth};
  });
  expect(geometry.height).toBeGreaterThanOrEqual(240);
  expect(geometry.visible).toBe(true);
  expect(geometry.scrollDiff).toBeLessThanOrEqual(3);
});


test('対象便を外すと過去日も廃棄は編集不可で保存済みの値は残る',async({page})=>{
  await page.clock.setFixedTime(new Date('2026-10-11T12:00:00'));
  await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');
  await page.locator('#navSalesCount').click();
  const key=await page.evaluate(()=>{
    const categoryId=document.getElementById('scCategory').value;
    const storeId=allStores.current,p=InsightSalesCount.getPeriod(),date=p.year+'-'+String(p.month).padStart(2,'0')+'-01';
    allStores.salesCountManagement.categories.find(c=>c.id===categoryId).activeTrips=[true,false,true];
    const store=allStores.stores[storeId];
    store.wasteCounts=store.wasteCounts||{};
    store.wasteCounts[date]=store.wasteCounts[date]||{};
    store.wasteCounts[date][categoryId]={trips:[null,4,null]};
    InsightSalesCount.reloadFromStore();
    return {storeId,categoryId,date};
  });
  const first=page.locator('#scCalendar .sc-day:not(.empty)').first();
  const second=first.locator('.sc-waste-row input').nth(1);
  await expect(second).toHaveValue('4');
  await expect(second).toHaveAttribute('readonly','');
  await expect(second).toHaveAttribute('aria-label',/保存済み・編集不可/);
  await expect(first.locator('.sc-delivery-row input').nth(1)).toHaveValue('／');
  await expect(first.locator('.sc-sales-row input').nth(1)).toHaveValue('／');
  await expect(first.locator('.sc-waste-row input').first()).toBeEditable();
  const next=page.locator('#scCalendar .sc-day:not(.empty)').nth(1).locator('.sc-waste-row input').nth(1);
  await expect(next).toHaveValue('／');
  await expect(next).toHaveAttribute('readonly','');
  await first.locator('.sc-waste-row input').first().fill('2');
  await page.locator('#scSave').click();
  await expect(page.locator('#scSave')).toBeDisabled();
  expect(await page.evaluate(({storeId,date,categoryId})=>
    allStores.stores[storeId].wasteCounts[date][categoryId].trips,key)).toEqual([2,4,null]);
  await page.evaluate(()=>{
    const id=document.getElementById('scCategory').value;
    allStores.salesCountManagement.categories.find(c=>c.id===id).activeTrips=[true,true,true];
    InsightSalesCount.reloadFromStore();
  });
  await expect(first.locator('.sc-waste-row input').nth(1)).toBeEditable();
  await expect(first.locator('.sc-waste-row input').nth(1)).toHaveValue('4');
});

test('保存後の廃棄入力編集履歴を消し、販売数だけの再保存で別の廃棄数を上書きしない',async({page})=>{
  await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');await page.locator('#navSalesCount').click();
  const card=page.locator('#scCalendar .sc-day:not(.empty)').first();
  const key=await page.evaluate(()=>{
    const p=InsightSalesCount.getPeriod();
    return {date:p.year+'-'+String(p.month).padStart(2,'0')+'-01',storeId:allStores.current,categoryId:document.getElementById('scCategory').value};
  });
  await card.locator('.sc-waste-row input').first().fill('0');
  await page.locator('#scSave').click();
  await expect(page.locator('#scSave')).toBeDisabled();
  await page.evaluate(({date,storeId,categoryId})=>{
    allStores.stores[storeId].wasteCounts[date][categoryId].trips[1]=5;
    InsightStorage.writeSnapshot(allStores);
  },key);
  await card.locator('.sc-sales-row input').first().fill('7');
  await page.locator('#scSave').click();
  await expect(page.locator('#scSave')).toBeDisabled();
  expect(await page.evaluate(({date,storeId,categoryId})=>
    allStores.stores[storeId].wasteCounts[date][categoryId].trips,key)).toEqual([0,5,null]);
});


test('セール・イベント・発注予測が共有する読み取りカードは廃棄0と未入力を区別する',async({page})=>{
  await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');
  await expect(page.locator('#navSalesCount')).toBeVisible();
  await page.locator('#navSalesCount').click();
  const before=await page.evaluate(()=>{
    const id=allStores.current,store=allStores.stores[id];
    return JSON.stringify(store.wasteCounts||{});
  });
  await page.evaluate(()=>{
    const category=allStores.salesCountManagement.categories.find(c=>!c.hidden);
    const date='2026-10-11',id=allStores.current,store=allStores.stores[id];
    store.wasteCounts=store.wasteCounts||{};
    store.wasteCounts[date]=store.wasteCounts[date]||{};
    store.wasteCounts[date][category.id]={trips:[null,0,3]};
    const raw=store.salesCounts&&store.salesCounts[date]&&store.salesCounts[date][category.id];
    const card=InsightSalesCount.createReadOnlyDayCard(date,raw,category,InsightSalesCount.wasteRecordAt(allStores,id,date,category.id));
    card.id='wasteReadOnlyE2E';document.body.append(card);
  });
  const card=page.locator('#wasteReadOnlyE2E');
  await expect(card.locator('.sc-waste-row input')).toHaveCount(3);
  await expect(card.locator('.sc-waste-row input').nth(0)).toHaveValue('');
  await expect(card.locator('.sc-waste-row input').nth(1)).toHaveValue('0');
  await expect(card.locator('.sc-waste-row input').nth(2)).toHaveValue('3');
  await expect(card.locator('.sc-total-waste')).toHaveText('3※');
  await expect(card.locator('.sc-total-waste')).toHaveAttribute('aria-label',/一部未入力/);
  await expect(page.locator('.sc-average-card .sc-waste-row')).toHaveCount(0);
  const original=await page.evaluate(()=>JSON.stringify(allStores.stores[allStores.current].wasteCounts||{}));
  await page.locator('#navSaleResults').click();
  await expect(page.locator('#pageSaleResults')).toHaveClass(/show/);
  await page.locator('#navOrderForecast').click();
  await expect(page.locator('#pageOrderForecast')).toHaveClass(/show/);
  expect(await page.evaluate(()=>JSON.stringify(allStores.stores[allStores.current].wasteCounts||{}))).toBe(original);
  expect(before).not.toBe(original);
});


test('カテゴリー管理で対象便を解除すると廃棄の入力も即座にロックされる',async({page})=>{
  await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');
  await page.locator('#navSalesCount').click();
  const card=page.locator('#scCalendar .sc-day:not(.empty)').first();
  const before=await page.evaluate(()=>JSON.stringify(allStores.stores[allStores.current].wasteCounts||{}));
  await page.locator('#scManage').click();
  const dialog=page.locator('dialog.sc-dialog');
  await expect(dialog).toBeVisible();
  const row=dialog.locator('.sc-category-row').first();
  const second=row.locator('.sc-category-trips input[type=checkbox]').nth(1);
  await expect(second).toBeChecked();
  await second.uncheck();
  await dialog.locator('[data-save]').click();
  await expect(dialog).toHaveCount(0);
  for(const selector of ['.sc-delivery-row','.sc-sales-row','.sc-waste-row']){
    const input=card.locator(selector+' input').nth(1);
    await expect(input).toHaveValue('／');
    await expect(input).toHaveAttribute('readonly','');
  }
  await expect(card.locator('.sc-waste-row input').first()).toBeEditable();
  expect(await page.evaluate(()=>JSON.stringify(allStores.stores[allStores.current].wasteCounts||{}))).toBe(before);
});


test('対象便のチェック解除後も納品・販売・廃棄の保存済み数値を表示し編集不可にする',async({page})=>{
  await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');
  await page.locator('#navSalesCount').click();
  const dates=page.locator('#scCalendar .sc-day:not(.empty)');
  const first=dates.nth(0),second=dates.nth(1),third=dates.nth(2);
  const key=await page.evaluate(()=>{
    const p=InsightSalesCount.getPeriod(),prefix=p.year+'-'+String(p.month).padStart(2,'0');
    return {storeId:allStores.current,categoryId:document.getElementById('scCategory').value,dates:[prefix+'-01',prefix+'-02']};
  });
  await first.locator('.sc-delivery-row input').nth(1).fill('12');
  await first.locator('.sc-sales-row input').nth(1).fill('0');
  await first.locator('.sc-waste-row input').nth(1).fill('4');
  await second.locator('.sc-delivery-row input').nth(1).fill('0');
  await second.locator('.sc-sales-row input').nth(1).fill('7');
  await second.locator('.sc-waste-row input').nth(1).fill('0');
  await page.locator('#scSave').click();
  await expect(page.locator('#scSave')).toBeDisabled();
  const saved=await page.evaluate(({storeId,categoryId,dates})=>{
    const store=allStores.stores[storeId];
    return dates.map(date=>({
      delivery:store.salesCounts[date][categoryId].trips[1].delivery,
      sales:store.salesCounts[date][categoryId].trips[1].sales,
      waste:store.wasteCounts[date][categoryId].trips[1]
    }));
  },key);
  expect(saved).toEqual([{delivery:12,sales:0,waste:4},{delivery:0,sales:7,waste:0}]);
  const manage=async(check)=>{
    await page.locator('#scManage').click();
    const dialog=page.locator('dialog.sc-dialog');
    const box=dialog.locator('.sc-category-row').first().locator('.sc-category-trips input[type=checkbox]').nth(1);
    if(check)await box.check();else await box.uncheck();
    await dialog.locator('[data-save]').click();
    await expect(dialog).toHaveCount(0);
  };
  await manage(false);
  for(const [day,values] of [[first,['12','0','4']],[second,['0','7','0']]]){
    for(const [i,selector] of ['.sc-delivery-row','.sc-sales-row','.sc-waste-row'].entries()){
      const input=day.locator(selector+' input').nth(1);
      await expect(input).toHaveValue(values[i]);
      await expect(input).toHaveAttribute('readonly','');
      await expect(input).toHaveAttribute('aria-readonly','true');
      await expect(input).toHaveAttribute('aria-label',/対象外.*保存済み・編集不可/);
    }
  }
  for(const selector of ['.sc-delivery-row','.sc-sales-row','.sc-waste-row']){
    const input=third.locator(selector+' input').nth(1);
    await expect(input).toHaveValue('／');
    await expect(input).toHaveAttribute('readonly','');
  }
  await first.locator('.sc-delivery-row input').nth(0).fill('8');
  await page.locator('#scSave').click();
  await expect(page.locator('#scSave')).toBeDisabled();
  expect(await page.evaluate(({storeId,categoryId,dates})=>{
    const store=allStores.stores[storeId];
    return dates.map(date=>({
      delivery:store.salesCounts[date][categoryId].trips[1].delivery,
      sales:store.salesCounts[date][categoryId].trips[1].sales,
      waste:store.wasteCounts[date][categoryId].trips[1]
    }));
  },key)).toEqual(saved);
  await page.reload();
  await page.locator('#navSalesCount').click();
  for(const [selector,value] of [['.sc-delivery-row','12'],['.sc-sales-row','0'],['.sc-waste-row','4']]){
    const input=page.locator('#scCalendar .sc-day:not(.empty)').first().locator(selector+' input').nth(1);
    await expect(input).toHaveValue(value);
    await expect(input).toHaveAttribute('readonly','');
  }
  await manage(true);
  for(const [selector,value] of [['.sc-delivery-row','12'],['.sc-sales-row','0'],['.sc-waste-row','4']]){
    const input=page.locator('#scCalendar .sc-day:not(.empty)').first().locator(selector+' input').nth(1);
    await expect(input).toHaveValue(value);
    await expect(input).toBeEditable();
  }
});

test('カード印刷は店舗と期間とカテゴリーを絞り込み保存済みの実績だけを使う',async({page})=>{
  await page.setViewportSize({width:1194,height:834});
  await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');
  await page.locator('#navSalesCount').click();
  const raw=await page.evaluate(()=>{
    const record=n=>({trips:[{delivery:n,sales:0},{delivery:null,sales:null},{delivery:null,sales:null}]});
    store.name='架空店舗A';
    allStores.salesCountManagement.categories.find(category=>category.id==='cat_sandwich').activeTrips=[true,true,false];
    InsightTripOverrides.put(allStores,allStores.current,'cat_sandwich','2026-01',2,'inactive',{todayMonth:'2026-02'});
    store.salesCounts={
      '2021-03-20':{cat_onigiri:record(31)},
      '2026-01-30':{cat_onigiri:record(66)},
      '2026-01-31':{cat_onigiri:{trips:[record(1234).trips[0],{delivery:0,sales:0},{delivery:0,sales:0}]},cat_sandwich:record(77)},
      '2026-02-02':{cat_onigiri:record(21),cat_noodles:record(55)},
      '2026-02-03':{cat_onigiri:record(22)},
      '2026-02-04':{cat_onigiri:record(23)},
      '2026-02-05':{cat_onigiri:record(24)}
    };
    for(let offset=0;offset<65;offset++){
      const date=new Date(Date.UTC(2026,1,6+offset)).toISOString().slice(0,10);
      store.salesCounts[date]={cat_onigiri:record(45)};
    }
    store.wasteCounts={
      '2026-01-31':{cat_onigiri:{trips:[0,7,null]}},
      '2026-02-01':{cat_onigiri:{trips:[0,null,null]}}
    };
    allStores.stores['fixture-peer']={...structuredClone(store),name:'架空店舗B',
      salesCounts:{'2026-02-01':{cat_onigiri:record(88)}}};
    return InsightStorage.writeSnapshot(allStores);
  });
  await page.reload();
  await page.locator('#navSalesCount').click();
  const inputDate=page.getByLabel('販売数入力の日付を選択');
  const originalDate=await inputDate.inputValue();
  await inputDate.fill('2026-01-31');
  await page.evaluate(()=>{
    document.documentElement.classList.remove('dark');
    document.body.classList.remove('dark');
  });
  const normalCard=page.locator('#scCalendar .sc-day').filter({
    has:page.locator('.sc-day-num').filter({hasText:/^31$/})
  });
  const normalFields=normalCard.locator('.sc-trip input');
  await expect(normalFields.first()).toHaveValue('1234');
  await expect(normalFields.nth(6)).toHaveCSS('color','rgb(37, 99, 235)');
  async function paint(fields){
    return fields.evaluateAll(nodes=>nodes.map(node=>{
      const style=getComputedStyle(node);
      return {fill:style.backgroundColor,border:style.borderTopColor,borderStyle:style.borderTopStyle,
        radius:style.borderTopLeftRadius,ink:style.color,weight:style.fontWeight,alignment:style.textAlign};
    }));
  }
  const normalPaint=await paint(normalFields);
  await inputDate.fill(originalDate);
  const draft=page.locator('#scCalendar .sc-day:not(.empty) .sc-delivery-row input').first();
  await draft.fill('99');
  const launch=page.getByRole('button',{name:'カードを印刷'});
  await expect(launch).toHaveText('');
  await expect(launch).toHaveAttribute('title','カードを印刷');
  await expect(launch.locator('svg')).toHaveAttribute('aria-hidden','true');
  await expect.poll(()=>launch.evaluate(button=>{
    const box=button.getBoundingClientRect(),peer=button.previousElementSibling.getBoundingClientRect();
    return Math.max(Math.abs(box.width-box.height),Math.abs(box.height-peer.height));
  })).toBeLessThan(1);
  await launch.click();
  const dialog=page.getByRole('dialog',{name:'納品・販売・廃棄カード'});
  const from=dialog.getByLabel('開始日'),to=dialog.getByLabel('終了日');
  const onigiri=dialog.getByRole('checkbox',{name:'おにぎり'});
  const sandwich=dialog.getByRole('checkbox',{name:'サンドイッチ'});
  const noodles=dialog.getByRole('checkbox',{name:'麺類'});
  const print=dialog.getByRole('button',{name:'印刷',exact:true});
  await expect(dialog.getByRole('button',{name:'プレビュー'})).toHaveCount(0);
  await expect(dialog.getByRole('combobox')).toHaveCount(0);
  await expect(onigiri).toBeChecked();
  await expect(sandwich).not.toBeChecked();
  await expect(onigiri.locator('..')).toHaveCSS('background-color','rgb(29, 78, 216)');
  await expect(sandwich.locator('..')).not.toHaveCSS('background-color','rgb(29, 78, 216)');
  await expect(dialog.locator('.sc-print-category-options')).toHaveCSS('flex-wrap','nowrap');
  await expect(dialog.getByText('1件選択',{exact:true})).toBeVisible();
  await dialog.getByRole('button',{name:'全選択'}).click();
  await expect(dialog.getByText('3件選択',{exact:true})).toBeVisible();
  await expect(dialog.getByRole('checkbox',{checked:true})).toHaveCount(3);
  await dialog.getByRole('button',{name:'全解除'}).click();
  await expect(dialog.getByText('0件選択',{exact:true})).toBeVisible();
  await expect(print).toBeDisabled();
  await onigiri.check();
  await from.fill('2026-01-31');
  await to.fill('2026-01-30');
  await expect(dialog.getByRole('status')).toHaveText('期間を確認してください。');
  await expect(print).toBeDisabled();

  await to.fill('2026-02-05');
  const sheet=dialog.locator('.sc-print-sheet'),cards=sheet.locator('.sc-day');
  await expect(sheet.locator('h2')).toHaveText(['おにぎり']);
  await expect(sheet.locator('.sc-print-store')).toHaveText('架空店舗A');
  await expect(sheet.locator('.sc-print-period')).toHaveText('2026/01/31 ～ 2026/02/05');
  await expect(cards.locator('.sc-day-num')).toHaveText([
    /^2026\/1\/31/,/^2026\/2\/1/,/^2026\/2\/2/,/^2026\/2\/3/,/^2026\/2\/4/,/^2026\/2\/5/
  ]);
  const rows=sheet.locator('.sc-print-row');
  await expect(rows.first().locator('.sc-day')).toHaveCount(5);
  await expect(rows.last().locator('.sc-day')).toHaveCount(1);
  expect(await rows.first().evaluate(row=>getComputedStyle(row).gridTemplateColumns.split(' ').length)).toBe(5);
  await expect(cards.nth(0).locator('.sc-delivery-row .sc-print-value').first()).toHaveText('1234');
  await expect(cards.nth(0).locator('.sc-sales-row .sc-print-value').first()).toHaveText('0');
  await expect(cards.nth(1).locator('.sc-waste-row .sc-print-value').first()).toHaveText('0');
  await expect(cards.first().locator('.sc-print-label')).toHaveText(['納品','販売','廃棄']);
  await expect(cards.first().locator('.sc-print-total-caption')).toHaveText(['納品計','販売計','廃棄計']);
  await expect(cards.first().locator('.sc-print-label').first()).toHaveCSS('border-top-width','0px');
  await expect(cards.first().locator('.sc-history-weather')).toBeVisible();
  await expect(sheet).not.toContainText(/55|66|77|88|99/);
  await sandwich.check();
  await expect(print).toBeDisabled();
  await expect(sheet).toHaveCount(0);
  const sections=sheet.locator('.sc-print-category');
  await expect(sections.locator('h2')).toHaveText(['おにぎり','サンドイッチ']);
  await expect(sections.nth(0).locator('.sc-day')).toHaveCount(6);
  await expect(sections.nth(1).locator('.sc-day-num')).toHaveText(/^2026\/1\/31/);
  await expect(sections.nth(1).locator('.sc-delivery-row .sc-print-value').first()).toHaveText('77');
  await expect(sections.nth(1)).not.toContainText('1234');

  await page.evaluate(()=>{window.print=()=>{window.fixturePrintCalled=true;};});
  const originalViewport=page.viewportSize();
  const printRoot=page.locator('#scPrintSheet');
  const printed=printRoot.locator(':scope > .sc-print-sheet:visible');
  async function checkPrintPalette(container){
    const first=container.locator('.sc-day').first();
    const wasteZero=first.locator('.sc-waste-row .sc-print-value').first();
    const delivery=first.locator('.sc-delivery-row .sc-print-value').first();
    const landscape=await first.evaluate(node=>Boolean(node.closest('.sc-print-landscape')));
    if(!landscape)expect(await paint(first.locator('.sc-print-value'))).toEqual(normalPaint);
    const sandwichCard=container.locator('.sc-print-category').nth(1).locator('.sc-day').first();
    const inactive=sandwichCard.locator('.sc-delivery-row .sc-print-value').nth(1);
    const unverified=sandwichCard.locator('.sc-waste-row .sc-print-value').nth(2);
    await expect(inactive).toHaveText('／');
    await expect(unverified).toHaveText('ー');
    const statusPaint=await paint(sandwichCard.locator(
      '.sc-delivery-row .sc-print-value.sc-not-applicable, .sc-waste-row .sc-print-value.sc-waste-unverified'));
    if(!landscape)expect(statusPaint).toEqual(['solid','dashed'].map(borderStyle=>({
      fill:'rgb(245, 245, 247)',border:'rgb(232, 232, 232)',borderStyle,radius:'8px',
      ink:'rgb(136, 136, 136)',weight:'700',alignment:'center'
    })));
    await expect(wasteZero).toHaveText('0');
    await expect(first.locator('.sc-waste-row .sc-print-value').nth(2)).toHaveText('—');
    const printHeight=await delivery.evaluate(node=>node.getBoundingClientRect().height);
    if(landscape){
      await expect(first.locator('.sc-sales-row')).toHaveCSS('background-color','rgb(237, 237, 237)');
      await expect(first.locator('.sc-total-sales')).toHaveCSS('background-color','rgb(237, 237, 237)');
      await expect(delivery).toHaveCSS('border-top-width','0px');
      await expect(first.locator('.sc-total-sales')).toHaveCSS('color','rgb(17, 59, 97)');
      const totalFont=await first.locator('.sc-total-delivery').evaluate(node=>getComputedStyle(node).fontSize);
      await expect(first.locator('.sc-total-sales')).toHaveCSS('font-size',totalFont);
      await expect(first.locator('.sc-total-waste')).toHaveCSS('font-size',totalFont);
    }
    expect(printHeight).toBeGreaterThan(landscape?14.5:18.5);
    expect(printHeight).toBeLessThan(landscape?20:24);
    expect(parseFloat(await delivery.evaluate(node=>getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(9);
    if(landscape)return;
    await expect(first.locator('.sc-total-delivery')).toHaveCSS('color','rgb(21, 128, 61)');
    await expect(first.locator('.sc-total-sales')).toHaveCSS('color','rgb(194, 65, 12)');
    await expect(container.locator('.sc-day').nth(1).locator('.sc-total-waste')).toHaveCSS('color','rgb(37, 99, 235)');
    await expect(first.locator('.sc-print-total-caption').first()).toHaveCSS('color','rgb(102, 102, 102)');
  }
  async function checkCardColors(container,expected){
    const landscape=await container.evaluate(node=>node.classList.contains('sc-print-landscape'));
    const short=landscape&&!(await container.evaluate(node=>node.classList.contains('sc-print-cross-year')));
    const days=await container.locator('.sc-day').evaluateAll(cards=>Object.fromEntries(cards.map(card=>{
      const title=card.querySelector('.sc-day-num');
      const style=getComputedStyle(card);
      return [title.textContent.split(/（| \(/)[0],[
        getComputedStyle(title).color,...['Top','Right','Bottom','Left'].map(side=>style['border'+side+'Color']),
        style.backgroundColor,getComputedStyle(card.querySelector('.sc-print-value')).color
      ]];
    })));
    for(const [date,ink,border] of expected){
      const edge=landscape?'rgb(174, 189, 202)':border;
      const key=short?date.replace(/^\d{4}\//,''):date;
      expect(days[key],date).toEqual([ink,edge,edge,edge,edge,'rgb(255, 255, 255)',landscape?'rgb(35, 55, 76)':'rgb(26, 26, 26)']);
    }
  }
  async function checkHolidayAlignment(container,columns){
    for(const date of ['2021/3/20','2026/2/11']){
      const row=container.locator('.sc-print-row').filter({has:page.locator('.sc-day-num').filter({hasText:date})});
      await expect(row.locator('.sc-day')).toHaveCount(columns);
      await expect(row.locator('.sc-day-title small')).toHaveCount(0);
      const layout=await row.locator('.sc-day').evaluateAll(cards=>cards.map(card=>{
        const heading=card.querySelector('.sc-day-title'),title=heading.querySelector('.sc-day-num');
        const dateRange=document.createRange();
        dateRange.selectNodeContents(title);
        const rect=heading.getBoundingClientRect(),text=dateRange.getBoundingClientRect();
        return {
          dateFits:dateRange.getClientRects().length===1&&text.right<=rect.right+1,
          overflow:card.scrollWidth>card.clientWidth+1,
          tops:[heading,...card.querySelectorAll('.sc-col-head,.sc-trip,.sc-totals')].map(node=>node.getBoundingClientRect().top)
        };
      }));
      expect(layout.every(item=>item.dateFits&&!item.overflow&&
        item.tops.every((top,index)=>Math.abs(top-layout[0].tops[index])<1))).toBe(true);
    }
  }
  const blue='rgb(29, 78, 216)',red='rgb(185, 28, 28)';
  const shortColors=[['2026/1/31',blue,blue],['2026/2/1',red,red],['2026/2/2','rgb(17, 17, 17)','rgb(170, 170, 170)']];
  async function checkPDFPages(paperSize,pageCount){
    // Link annotations locate the actual printed positions without depending on font encoding.
    // These markers are added to the isolated print copy only.
    const expected=await printed.evaluate(sheet=>{
      function mark(node,key){
        const link=document.createElement('a');
        link.href='https://example.invalid/insight-print/'+key;
        link.style.color='inherit'; // PDF markers must not replace the text colour under test.
        link.append(...node.childNodes);
        node.append(link);
      }
      const rows=[...sheet.querySelectorAll('.sc-print-row')];
      rows.forEach((row,index)=>{
        mark(row.querySelector('.sc-day-num'),'row-'+index+'-start');
        mark(row.querySelector('.sc-day:last-child .sc-total-waste span'),'row-'+index+'-end');
      });
      const printedPages=[...sheet.querySelectorAll(':scope > .sc-print-page')];
      printedPages.forEach((page,index)=>{
        mark(page.querySelector('.sc-print-store'),'header-store-'+index);
        mark(page.querySelector('.sc-print-period'),'header-period-'+index);
      });
      const starts=[...sheet.querySelectorAll('.sc-print-start')];
      starts.forEach((start,index)=>mark(start.querySelector('h2'),'category-'+index));
      return {pageCount:printedPages.length,rowCount:rows.length,firstRows:starts.map(start=>rows.indexOf(start.querySelector('.sc-print-row')))};
    });
    const pdf=(await page.pdf({width:paperSize[0]+'mm',height:paperSize[1]+'mm',preferCSSPageSize:true})).toString('latin1');
    const objects=new Map([...pdf.matchAll(/\b(\d+) 0 obj\s+([\s\S]*?)\s+endobj/g)].map(match=>[match[1],match[2]]));
    const pages=[...objects.values()].filter(object=>/\/Type\s*\/Page\b/.test(object));
    for(const object of pages){
      const mediaBox=object.match(/\/MediaBox\s*\[0\s+0\s+([\d.]+)\s+([\d.]+)\]/);
      expect(mediaBox).not.toBeNull();
      for(let axis=0;axis<2;axis++)expect(Math.abs(Number(mediaBox[axis+1])-paperSize[axis]*72/25.4)).toBeLessThan(1.5);
    }
    const inks=new Set();
    for(const object of objects.values()){
      const stream=object.match(/^<<([^]*?)>>\s*stream\r?\n/);
      if(!stream||!/\/Filter\s*\/FlateDecode\b/.test(stream[1]))continue;
      const length=Number(stream[1].match(/\/Length\s+(\d+)\s*(?:\/|$)/)?.[1]);
      if(!Number.isFinite(length))continue;
      const bytes=object.slice(stream[0].length,stream[0].length+length);
      const operators=inflateSync(Buffer.from(bytes,'latin1')).toString('latin1');
      for(const [,r,g,b] of operators.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) (?:rg|RG)\b/g)){
        inks.add([r,g,b].map(channel=>Math.round(Number(channel)*255)).join(','));
      }
    }
    const palette=paperSize[0]>paperSize[1]?['29,78,216','185,28,28','237,237,237']:
      ['29,78,216','185,28,28','220,252,231','255,237,213','255,228,230','37,99,235'];
    expect([...inks]).toEqual(expect.arrayContaining(palette));
    if(pageCount===1)expect(pages).toHaveLength(1);
    else expect(pages.length).toBeGreaterThan(1);
    expect(pages).toHaveLength(expected.pageCount);
    const markerPages=new Map();
    const marksByPage=pages.map(()=>[]);
    pages.forEach((pageObject,index)=>{
      const refs=pageObject.match(/\/Annots\s*\[([^\]]*)\]/)?.[1]??'';
      for(const [,id] of refs.matchAll(/(\d+) 0 R/g)){
        const annotation=objects.get(id);
        const marker=annotation?.match(/example\.invalid\/insight-print\/([a-z0-9-]+)/)?.[1];
        if(marker){
          markerPages.set(marker,index);
          const rect=annotation.match(/\/Rect\s*\[([^\]]+)\]/)?.[1].trim().split(/\s+/).map(Number);
          expect(rect,marker).toHaveLength(4);
          marksByPage[index].push({marker,rect});
        }
      }
    });
    marksByPage.forEach((marks,index)=>{
      const store=marks.find(mark=>mark.marker==='header-store-'+index);
      const period=marks.find(mark=>mark.marker==='header-period-'+index);
      const rows=marks.filter(mark=>/^row-\d+-start$/.test(mark.marker));
      expect(store,'店舗名 page '+(index+1)).toBeDefined();
      expect(period,'期間 page '+(index+1)).toBeDefined();
      expect(rows.length,'カードのない余白ページ').toBeGreaterThan(0);
      expect(store.rect[2]).toBeLessThan(period.rect[0]);
      const rowTop=Math.max(...rows.map(({rect})=>rect[3]));
      expect(Math.min(store.rect[1],period.rect[1])).toBeGreaterThan(rowTop);
    });
    const pageOf=marker=>{
      const result=markerPages.get(marker);
      expect(result,marker).toBeDefined();
      return result;
    };
    for(let row=0;row<expected.rowCount;row++){
      expect(pageOf('row-'+row+'-start')).toBe(pageOf('row-'+row+'-end'));
    }
    expected.firstRows.forEach((row,index)=>expect(pageOf('category-'+index)).toBe(pageOf('row-'+row+'-start')));
  }
  const layouts=[
    {width:711,mm:[210,297],columns:5},
    {width:605,mm:[182,257],columns:5},
    {width:1039,mm:[297,210],columns:7},
    {width:888,mm:[257,182],columns:7}
  ];
  for(const {width,mm,columns} of layouts){
    await expect(print).toBeEnabled();
    await expect(cards).toHaveCount(7);
    await expect(rows.first().locator('.sc-day')).toHaveCount(5);
    for(const dark of [false,true]){
      await page.evaluate(value=>document.documentElement.classList.toggle('dark',value),dark);
      await checkCardColors(sheet,shortColors);
      await checkPrintPalette(sheet);
    }
    await page.evaluate(()=>document.documentElement.classList.remove('dark'));
    await print.click();
    expect(await page.evaluate(()=>window.fixturePrintCalled)).toBe(true);
    // A4 and JIS B5 with 11mm side margins, in CSS pixels.
    await page.setViewportSize({width,height:1046});
    await page.emulateMedia({media:'print'});
    await expect(printed.locator('.sc-day')).toHaveCount(7);
    await expect(printed).toBeVisible();
    await expect(printed).toHaveCount(1);
    const printLayout=await printed.evaluate(sheet=>{
      const rows=[...sheet.querySelectorAll('.sc-print-row')];
      const sections=[...sheet.querySelectorAll('.sc-print-category')];
      const name=getComputedStyle(sheet.parentElement).getPropertyValue('page');
      const style=[...document.styleSheets].find(item=>item.href?.includes('/insight_payload_core_v1.css?'));
      const pageRule=[...style.cssRules].find(rule=>rule.type===CSSRule.PAGE_RULE&&rule.selectorText===name);
      const headers=[...sheet.querySelector('.sc-col-head').children];
      const values=[...sheet.querySelector('.sc-delivery-row').querySelectorAll('.sc-print-value')];
      const number=sheet.querySelector('.sc-delivery-row .sc-print-value');
      const digitRange=document.createRange();
      digitRange.selectNodeContents(number);
      return {
        name,size:pageRule?.style.getPropertyValue('size'),margin:pageRule?.style.getPropertyValue('margin'),
        columns:getComputedStyle(rows[0]).gridTemplateColumns.split(' ').length,
        tripLabels:headers.map(header=>header.textContent),
        aligned:headers.length===values.length&&headers.every((header,index)=>
          Math.abs(header.getBoundingClientRect().left-values[index].getBoundingClientRect().left)<1),
        categoryStarts:sections.map(section=>getComputedStyle(section).breakBefore),
        keepRows:rows.every(row=>getComputedStyle(row).breakInside==='avoid'),
        keepHeadings:[...sheet.querySelectorAll('.sc-print-start')].every(group=>
          getComputedStyle(group).breakInside==='avoid'&&group.querySelector('h2 + .sc-print-row')),
        wrapped:digitRange.getClientRects().length!==1,
        fits:sheet.scrollWidth<=sheet.clientWidth
      };
    });
    expect(printLayout).toMatchObject({
      name:'insightSalesCards',size:'auto',margin:'11mm',columns,categoryStarts:['auto','auto'],keepRows:true,keepHeadings:true,
      tripLabels:['1便','2便','3便'],aligned:true,wrapped:false,fits:true
    });
    await expect(page.locator('#app')).toBeHidden();
    await checkCardColors(printed,shortColors);
    await checkPrintPalette(printed);
    await checkPDFPages(mm,1);
    await page.evaluate(()=>{window.fixturePrintCalled=false;window.dispatchEvent(new Event('afterprint'));});
    await expect(printRoot).toHaveCount(1);
    await expect(printed).toHaveCount(1);
    await expect(page.locator('#app')).toBeHidden();
    await page.emulateMedia({media:'screen'});
    await expect(printRoot).toBeHidden();
    await page.setViewportSize(originalViewport);
  }

  await from.fill('2021-03-20');
  await expect(printRoot).toHaveCount(0);
  await to.fill('2026-04-20');
  await page.setViewportSize({width:1194,height:834});
  await expect(cards.locator('.sc-day-num').first()).toHaveText(/^2021\/3\/20/);
  const recordedOrder=await cards.locator('.sc-day-num').allTextContents();
  for(const {width,mm,columns} of layouts){
    await expect(cards.locator('.sc-day-num')).toHaveText(recordedOrder);
    for(const dark of [false,true]){
      await page.evaluate(value=>document.documentElement.classList.toggle('dark',value),dark);
      await checkHolidayAlignment(sheet,5);
    }
    await page.evaluate(()=>document.documentElement.classList.remove('dark'));
    await print.click();
    await page.setViewportSize({width,height:1046});
    await page.emulateMedia({media:'print'});
    await expect(printed).toBeVisible();
    const maxRows=columns===7?4:5;
    const rowsPerPage=await printed.locator('.sc-print-page').evaluateAll(
      pages=>pages.map(printPage=>printPage.querySelectorAll('.sc-print-row').length));
    expect(Math.max(...rowsPerPage)).toBe(maxRows);
    expect(rowsPerPage.every(count=>count>=1&&count<=maxRows)).toBe(true);
    await expect(printed.locator('.sc-day-num')).toHaveText(recordedOrder);
    await checkCardColors(printed,[['2021/3/20',red,red],['2026/2/11',red,red]]);
    await checkHolidayAlignment(printed,columns);
    const longHeadingFits=await printed.locator('h2').last().evaluate(heading=>{
      // Probe wrapping without invalidating the already measured print copy.
      const extra=document.createTextNode(' 長いカテゴリー名'.repeat(10));
      heading.append(extra);
      try{
        const range=document.createRange();
        range.selectNodeContents(heading);
        const box=heading.getBoundingClientRect(),lines=[...range.getClientRects()];
        return lines.length>1&&lines.every(line=>line.left>=box.left&&line.right<=box.right+1);
      }finally{extra.remove();}
    });
    expect(longHeadingFits).toBe(true);
    await checkPDFPages(mm);
    await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
    await expect(printRoot).toHaveCount(1);
    await expect(printed).toHaveCount(1);
    await expect(page.locator('#app')).toBeHidden();
    await page.emulateMedia({media:'screen'});
    await expect(printRoot).toBeHidden();
    await page.setViewportSize({width:1194,height:834});
  }
  await page.setViewportSize({width:600,height:834});
  const narrowPreview=dialog.locator('.sc-print-preview');
  await expect.poll(()=>narrowPreview.evaluate(node=>node.scrollWidth>node.clientWidth)).toBe(true);
  await expect(rows.first().locator('.sc-day')).toHaveCount(5);
  await page.setViewportSize(originalViewport);
  await expect.poll(()=>dialog.evaluate(node=>{
    node.scrollTop=node.scrollHeight;
    const header=node.querySelector('.sc-print-header').getBoundingClientRect();
    return node.scrollTop>0&&Math.abs(header.top-node.getBoundingClientRect().top)<=2;
  })).toBe(true);

  // Contiguous print groups omit selected categories with no cards in the period.
  await from.fill('2026-01-31');
  await to.fill('2026-02-01');
  await noodles.check();
  await expect(sections.locator('h2')).toHaveText(['おにぎり','サンドイッチ']);
  await expect(dialog.getByRole('status')).toHaveText('保存済みのカードのみ表示');
  await from.fill('2026-05-01');
  await to.fill('2026-05-01');
  await expect(print).toBeDisabled();
  await expect(dialog.getByRole('status')).toHaveText('選択した期間に保存済みのカードはありません。');
  await from.fill('');
  await dialog.getByRole('button',{name:'閉じる'}).click();
  await expect(draft).toHaveValue('99');
  expect(await page.evaluate(()=>localStorage.getItem('insight_v11'))).toBe(raw);
  await page.locator('#scSave').click();
  await expect(page.locator('#scSave')).toBeDisabled();
  await expect(draft).toHaveValue('99');
  await page.reload();
  await page.locator('#navSalesCount').click();
  await page.getByRole('button',{name:'カードを印刷'}).click();
  await expect(dialog.getByRole('combobox')).toHaveCount(0);
  await dialog.getByRole('button',{name:'閉じる'}).click();

  // An old app-side setting is neither read nor overwritten.
  const settingsKey='insight.ui.salesCountPrint.v1';
  const legacy=JSON.stringify({paper:'b5',orientation:'landscape'});
  await page.evaluate(({settingsKey,legacy})=>{
    localStorage.setItem(settingsKey,legacy);
    const original=Storage.prototype.getItem;
    const originalWrite=Storage.prototype.setItem;
    window.legacyPrintAccesses=[];
    window.oldPrintValue=()=>original.call(localStorage,settingsKey);
    Storage.prototype.getItem=function(name,...args){
      if(name===settingsKey)window.legacyPrintAccesses.push('read');
      return original.call(this,name,...args);
    };
    Storage.prototype.setItem=function(name,...args){
      if(name===settingsKey)window.legacyPrintAccesses.push('write');
      return originalWrite.call(this,name,...args);
    };
  },{settingsKey,legacy});
  await page.getByRole('button',{name:'カードを印刷'}).click();
  await expect(dialog.getByRole('combobox')).toHaveCount(0);
  await from.fill('2026-01-31');
  await to.fill('2026-01-31');
  await expect(print).toBeEnabled();
  expect(await page.evaluate(()=>[window.legacyPrintAccesses,window.oldPrintValue()])).toEqual([[],legacy]);
  await dialog.getByRole('button',{name:'閉じる'}).click();
});
