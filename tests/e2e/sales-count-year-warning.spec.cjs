const {test,expect}=require('@playwright/test');
require('./helpers/verified-chart.cjs')(test);

test('販売数入力への反復移動で年度追加の誤警告を表示せず未登録年度だけ保護する',async({page})=>{
  // Local HTTP and WebKit: disable only the production HTTPS-upgrade directive.
  await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    const body=(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'');
    await route.fulfill({response,body});
  });
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/Index.html',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#navSalesCount')).toBeVisible();
  await page.waitForFunction(()=>window.InsightSalesCount&&
    typeof window.InsightSalesCount.setPeriod==='function'&&
    window.InsightPagePeriodSync&&
    window.InsightYearManager&&
    typeof window.InsightYearManager.promoteCurrent==='function');

  const registered=await page.evaluate(()=>{
    const current=allStores.stores[allStores.current];
    const year=String(current.years[current.years.length-1]);
    const month=InsightSalesCount.getPeriod().month;
    if(!InsightSalesCount.setPeriod(year,month))throw new Error('registered year initialization failed');
    baseYear=year;
    selMonth=String(month)+'月';
    InsightPagePeriodSync.setTarget({year,month,source:'dashboard'});
    // Simulate an unavailable year-manager feature: viewing an already
    // registered period must work, while adding an unregistered year must not.
    window.__yearManagerForTest=window.InsightYearManager;
    window.InsightYearManager=undefined;
    window.__yearWarnings=[];
    window.alert=message=>window.__yearWarnings.push(String(message));
    return {year,month};
  });

  for(let i=0;i<3;i++){
    await page.locator('#nav1').click();
    await page.locator('#navSalesCount').click();
    await expect(page.locator('#pageSalesCount')).toHaveClass(/show/);
    expect(await page.evaluate(()=>window.__yearWarnings)).toEqual([]);
  }
  const result=await page.evaluate(({year,month})=>{
    const same=InsightSalesCount.setPeriod(year,month);
    const anotherMonth=month===12?11:month+1;
    const registeredSwitch=InsightSalesCount.setPeriod(year,anotherMonth);
    const unregistered=InsightSalesCount.setPeriod(2099,anotherMonth);
    return {same,registeredSwitch,unregistered,
      warnings:window.__yearWarnings.slice(),
      years:allStores.stores[allStores.current].years.map(String)};
  },registered);
  expect(result.same).toBe(true);
  expect(result.registeredSwitch).toBe(true);
  expect(result.unregistered).toBe(false);
  expect(result.warnings).toEqual(['この年度を追加する機能を使用できません。']);
  expect(result.years).toContain(registered.year);
  expect(result.years).not.toContain('2099');
  expect(errors).toEqual([]);
});

test('販売数入力の祝日は色を維持しカレンダーカードの祝日表記だけを省く',async({page})=>{
  await page.setViewportSize({width:1194,height:834});
  await page.clock.setFixedTime(new Date(2026,1,20,12));
  await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    const body=(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'');
    await route.fulfill({response,body});
  });
  await page.goto('/Index.html');
  await page.locator('#navSalesCount').click();
  expect(await page.evaluate(()=>{
    const original=isHoliday;
    isHoliday=(year,month,day)=>(year===2026&&month===2&&day===14)||original(year,month,day);
    return InsightSalesCount.setPeriod('2026',2);
  })).toBe(true);

  const grid=page.locator('#scCalendar');
  const day=n=>grid.locator('.sc-day').filter({has:page.locator('.sc-day-num',{hasText:new RegExp('^'+n+'$')})});
  const palette=card=>card.evaluate(node=>[
    getComputedStyle(node.querySelector('.sc-day-num')).color,
    getComputedStyle(node).borderTopColor
  ]);
  const dimensions=card=>card.evaluate(node=>{
    const header=node.querySelector('.sc-day-title').getBoundingClientRect();
    const box=node.getBoundingClientRect();
    return [box.width,box.height,header.height];
  });

  await expect(grid.getByText('祝日',{exact:true})).toHaveCount(0);
  await expect(day(11)).toHaveClass(/sun-card/);
  await expect(day(14)).toHaveClass(/sat-card/);
  await expect(day(11).locator('.sc-day-title > span')).toBeEmpty();
  await expect(day(14).locator('.sc-day-title > span')).toBeEmpty();
  for(const dark of [false,true]){
    await page.evaluate(enabled=>{
      document.documentElement.classList.toggle('dark',enabled);
      document.body.classList.toggle('dark',enabled);
    },dark);
    expect(await palette(day(11))).toEqual(await palette(day(8)));
    expect(await palette(day(14))).toEqual(await palette(day(7)));
    const size=await dimensions(day(10));
    for(const n of [7,8,11,14]){
      const actual=await dimensions(day(n));
      actual.forEach((value,i)=>expect(Math.abs(value-size[i])).toBeLessThan(1));
    }
  }
  await expect(day(11).locator('.sc-col-head span')).toHaveText(['1便','2便','3便']);
  const deliveries=day(11).locator('.sc-delivery-row input');
  await deliveries.nth(0).fill('10');
  await deliveries.nth(1).fill('20');
  await deliveries.nth(2).fill('30');
  await expect(day(11).locator('.sc-total-delivery')).toHaveText('60');
  await expect(page.getByRole('heading',{name:'日曜日・祝日平均',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>{
    const date='2026-02-11',api=InsightSalesCount;
    const shared=api.createReadOnlyDayCard(date,null);
    const print=api.createReadOnlyDayCard(date,null,null,null,null,{forPrint:true});
    return [shared.querySelector('.sc-day-title small')?.textContent,
      print.querySelector('.sc-day-title small')===null];
  })).toEqual(['祝日',true]);
});
