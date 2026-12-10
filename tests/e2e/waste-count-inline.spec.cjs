const {test,expect}=require('@playwright/test');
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
  const print=dialog.getByRole('button',{name:'PDFを開く',exact:true});
  await expect(dialog.getByRole('button',{name:'プレビュー'})).toHaveCount(0);
  await expect(dialog.getByRole('combobox')).toHaveCount(1);
  await expect(dialog.getByRole('combobox',{name:'PDFの用紙',exact:true}).locator('option')).toHaveCount(6);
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
  await expect(dialog.locator('.sc-print-status').and(dialog.getByRole('status'))).toHaveText('期間を確認してください。');
  await expect(print).toBeDisabled();

  await to.fill('2026-02-05');
  const sheet=dialog.locator('.sc-print-sheet'),cards=sheet.locator('.sc-day');
  await expect(sheet.locator('h2')).toHaveText(['おにぎり']);
  await expect(sheet.locator('.sc-print-store')).toHaveText('架空店舗A');
  await expect(sheet.locator('.sc-print-period')).toHaveText('2026/01/31 ～ 2026/02/05');
  await expect(cards.locator('.sc-day-num')).toHaveText([
    /^1\/31/,/^2\/1/,/^2\/2/,/^2\/3/,/^2\/4/,/^2\/5/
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
  await expect(sections.nth(1).locator('.sc-day-num')).toHaveText(/^1\/31/);
  await expect(sections.nth(1).locator('.sc-delivery-row .sc-print-value').first()).toHaveText('77');
  await expect(sections.nth(1)).not.toContainText('1234');

  const originalViewport=page.viewportSize();
  async function checkPrintPalette(container){
    const first=container.locator('.sc-day').first();
    const wasteZero=first.locator('.sc-waste-row .sc-print-value').first();
    const delivery=first.locator('.sc-delivery-row .sc-print-value').first();
    const sandwichCard=container.locator('.sc-print-category').nth(1).locator('.sc-day').first();
    const inactive=sandwichCard.locator('.sc-delivery-row .sc-print-value').nth(1);
    const unverified=sandwichCard.locator('.sc-waste-row .sc-print-value').nth(2);
    await expect(inactive).toHaveText('／');
    await expect(unverified).toHaveText('ー');
    await expect(wasteZero).toHaveText('0');
    await expect(first.locator('.sc-waste-row .sc-print-value').nth(2)).toHaveText('—');
    const printHeight=await delivery.evaluate(node=>node.getBoundingClientRect().height);
    {
      await expect(first.locator('.sc-sales-row')).toHaveCSS('background-color','rgb(237, 237, 237)');
      await expect(first.locator('.sc-total-sales')).toHaveCSS('background-color','rgb(237, 237, 237)');
      await expect(delivery).toHaveCSS('border-top-width','0px');
      await expect(first.locator('.sc-total-sales')).toHaveCSS('color','rgb(17, 59, 97)');
      const totalFont=await first.locator('.sc-total-delivery').evaluate(node=>getComputedStyle(node).fontSize);
      await expect(first.locator('.sc-total-sales')).toHaveCSS('font-size',totalFont);
      await expect(first.locator('.sc-total-waste')).toHaveCSS('font-size',totalFont);
    }
    expect(printHeight).toBeGreaterThanOrEqual(15);
    expect(printHeight).toBeLessThan(20);
    const lineHeight=parseFloat(await delivery.evaluate(node=>getComputedStyle(node).lineHeight));
    expect(printHeight).toBeGreaterThanOrEqual(lineHeight);
    expect(parseFloat(await delivery.evaluate(node=>getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(9);
  }
  async function checkCardColors(container,expected){
    const days=await container.locator('.sc-day').evaluateAll(cards=>Object.fromEntries(cards.map(card=>{
      const title=card.querySelector('.sc-day-num');
      const style=getComputedStyle(card);
      return [title.textContent.split(/（| \(/)[0],[
        getComputedStyle(title).color,...['Top','Right','Bottom','Left'].map(side=>style['border'+side+'Color']),
        style.backgroundColor,getComputedStyle(card.querySelector('.sc-print-value')).color
      ]];
    })));
    for(const [date,ink,edge] of expected){
      const key=date.replace(/^\d{4}\//,'');
      expect(days[key],date).toEqual([ink,edge,edge,edge,edge,'rgb(255, 255, 255)','rgb(35, 55, 76)']);
    }
  }
  async function checkHolidayAlignment(container,columns){
    for(const date of ['3/20 (土)','2/11 (水)']){
      const row=container.locator('.sc-print-row').filter({has:page.getByText(date,{exact:true})});
      await expect(row.locator('.sc-day')).toHaveCount(columns);
      await expect(row.locator('.sc-day-title small')).toHaveCount(0);
      const holiday=row.locator('.sc-day').filter({has:page.getByText(date,{exact:true})});
      await expect(holiday).toHaveCount(1);
      await expect(holiday.locator('.sc-day-num')).toHaveCSS('color','rgb(185, 28, 28)');
      await expect(holiday).toHaveCSS('border-top-color','rgb(220, 129, 129)');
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
        item.tops.every((top,index)=>Math.abs(top-layout[0].tops[index])<1)),
        `Date and numeric-row alignment for ${date}, ${columns} columns: ${JSON.stringify(layout)}`).toBe(true);
    }
  }
  const blue='rgb(29, 78, 216)',red='rgb(185, 28, 28)';
  const shortColors=[['2026/1/31',blue,'rgb(120, 152, 239)'],['2026/2/1',red,'rgb(220, 129, 129)'],['2026/2/2','rgb(17, 17, 17)','rgb(174, 189, 202)']];
  for(const dark of [false,true]){
    await page.evaluate(value=>document.documentElement.classList.toggle('dark',value),dark);
    await checkCardColors(sheet,shortColors);
    await checkPrintPalette(sheet);
  }
  await page.evaluate(()=>document.documentElement.classList.remove('dark'));
  await from.fill('2021-03-20');
  await to.fill('2026-04-20');
  await page.setViewportSize({width:1194,height:834});
  await expect(cards.locator('.sc-day-num').first()).toHaveText(/^3\/20/);
  for(const dark of [false,true]){
    await page.evaluate(value=>document.documentElement.classList.toggle('dark',value),dark);
    await checkHolidayAlignment(sheet,5);
  }
  await page.evaluate(()=>document.documentElement.classList.remove('dark'));
  await page.evaluate(()=>{window.open=()=>null;});
  await print.click();
  const pdf=dialog.getByRole('link',{name:'作成済みPDFを開く'});
  await expect(pdf).toBeVisible();
  await expect(pdf).toHaveAttribute('href',/^blob:/);
  await expect(page.locator('#scPrintSheet')).toHaveCount(0);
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
  await expect(dialog.locator('.sc-print-status').and(dialog.getByRole('status'))).toHaveText('保存済みのカードのみ表示');
  await from.fill('2026-05-01');
  await to.fill('2026-05-01');
  await expect(print).toBeDisabled();
  await expect(dialog.locator('.sc-print-status').and(dialog.getByRole('status'))).toHaveText('選択した期間に保存済みのカードはありません。');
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
  await expect(dialog.getByRole('combobox')).toHaveCount(1);
  await expect(dialog.getByRole('combobox',{name:'PDFの用紙',exact:true}).locator('option')).toHaveCount(6);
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
  await expect(dialog.getByRole('combobox')).toHaveCount(1);
  await expect(dialog.getByRole('combobox',{name:'PDFの用紙',exact:true}).locator('option')).toHaveCount(6);
  await from.fill('2026-01-31');
  await to.fill('2026-01-31');
  await expect(print).toBeEnabled();
  expect(await page.evaluate(()=>[window.legacyPrintAccesses,window.oldPrintValue()])).toEqual([[],legacy]);
  await dialog.getByRole('button',{name:'閉じる'}).click();
});
