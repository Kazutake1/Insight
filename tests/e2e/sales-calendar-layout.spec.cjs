const {test,expect}=require('@playwright/test');
require('./helpers/verified-chart.cjs')(test);

test('売上入力カレンダーを表示し、日付ごとの売上・買上点数・天気を保存する',async({page})=>{
  await page.setViewportSize({width:1194,height:834});
  await page.clock.setFixedTime(new Date(2026,1,20,12));
  await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');
  await expect(page.locator('#nav2')).toBeVisible();
  await page.waitForFunction(()=>window.InsightInputDayNav&&document.getElementById('insightDayNav-sales'));
  const beforeFrame=await page.evaluate(async()=>{
    const raf=window.requestAnimationFrame,queued=[];
    window.requestAnimationFrame=callback=>queued.push(callback);
    try{
      document.getElementById('nav2').click();
      await new Promise(resolve=>queueMicrotask(resolve));
      const state=()=>[InsightInputDayNav.getSelectedIso('sales'),
        document.querySelector('#insightDayNav-sales input').value,salesSelDay,
        Number(document.getElementById('sf_売上').closest('[data-sales-day]').dataset.salesDay)];
      const initial=state();
      selectSalesCalendarDay(1);
      InsightInputDayNav.select('sales','2026-02-20');
      return [initial,state()];
    }finally{
      window.requestAnimationFrame=raf;
      queued.forEach(callback=>raf.call(window,callback));
    }
  });
  const expectedSelection=['2026-02-20','2026-02-20',20,20];
  expect(beforeFrame).toEqual([expectedSelection,expectedSelection]);
  const calendar=page.locator('#salesForm');
  const card=day=>calendar.locator('[data-sales-day="'+day+'"]');
  const sales=day=>card(day).getByRole('textbox',{name:day+'日 売上（千円）'});
  const items=day=>card(day).getByRole('textbox',{name:day+'日 買上点数（点）'});
  const reference=page.locator('#salesReference');
  const field=name=>reference.locator('[data-sales-reference="'+name+'"]');
  await expect(card(20)).toHaveClass(/insight-day-selected/);
  await expect(reference).toBeVisible();
  await expect(field('date')).toHaveText('2月20日（金）');
  await expect(field('price')).toHaveText('—');
  await expect(field('high')).toHaveText('—');
  await expect(field('low')).toHaveText('—');
  await expect(calendar.locator('.kyaku-day-header')).toHaveText(['日','月','火','水','木','金','土']);
  await expect(calendar.locator('.sales-day-card')).toHaveCount(28);
  expect(await calendar.evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length)).toBe(7);
  await expect(card(11)).toHaveClass(/sun-card/);
  await expect(card(7)).toHaveClass(/sat-card/);
  await expect(card(8)).toHaveClass(/sun-card/);
  await expect(calendar.getByText('祝日',{exact:true})).toHaveCount(0);
  await expect(page.locator('#salesChartCard')).toBeVisible();
  await expect(page.locator('#pageSales #issRow')).toHaveCount(0);
  for(const dark of [false,true]){
    await page.evaluate(enabled=>{
      document.documentElement.classList.toggle('dark',enabled);
      document.body.classList.toggle('dark',enabled);
    },dark);
    const size=await card(11).evaluate(node=>{
      const [first,second]=node.querySelectorAll('input');
      const sales=first.getBoundingClientRect(),items=second.getBoundingClientRect();
      return {height:sales.height,width:sales.width,ordered:items.top>sales.bottom,
        fits:node.closest('.sales-calendar-scroll').scrollWidth<=node.closest('.sales-calendar-scroll').clientWidth};
    });
    expect(size.height).toBeGreaterThanOrEqual(44);
    expect(size.width).toBeGreaterThan(75);
    expect(size).toMatchObject({ordered:true,fits:true});
    await expect(card(11).locator('.sales-day-number')).toHaveCSS('color',dark?'rgb(252, 165, 165)':'rgb(220, 38, 38)');
    await expect(card(7).locator('.sales-day-number')).toHaveCSS('color',dark?'rgb(147, 197, 253)':'rgb(59, 130, 246)');
    await expect(field('high')).toHaveCSS('color',dark?'rgb(252, 165, 165)':'rgb(185, 28, 28)');
    await expect(field('low')).toHaveCSS('color',dark?'rgb(147, 197, 253)':'rgb(29, 78, 216)');
    const fits=await reference.evaluate(node=>{
      const boxes=[...node.children].map(child=>child.getBoundingClientRect());
      return node.scrollWidth<=node.clientWidth+1&&boxes.every((box,index)=>
        Math.abs(box.top-boxes[0].top)<1&&(index===0||box.left>=boxes[index-1].right));
    });
    expect(fits).toBe(true);
  }

  const savedBefore=await page.evaluate(()=>{
    const values={客数:100,tempMaxC:12.9,tempMinC:-2.7};
    Object.assign(drafts.sales[10],values);
    Object.assign(store.data[editYear.sales][editMonth.sales][10],values);
    drafts.sales[11].tempMinC=0;
    store.data[editYear.sales][editMonth.sales][11].tempMinC=0;
    return InsightStorage.writeSnapshot(allStores);
  });
  await expect(sales(12)).toHaveValue('');
  await sales(11).fill('2000');
  await expect(field('price')).toHaveText('¥20,000');
  await items(11).fill('3.25');
  await expect(sales(11)).toHaveValue('2,000');
  await sales(11).click({position:{x:4,y:6}});
  expect(await sales(11).evaluate(node=>node.selectionStart===node.value.length)).toBe(true);
  await sales(12).fill('42');
  await items(12).fill('2.5');
  await card(11).getByRole('button',{name:'11日を選択'}).click();
  await expect(page.locator('#sf_売上')).toHaveValue('2,000');
  await expect(page.locator('#sf_買上点数')).toHaveValue('3.25');
  await expect(items(12)).toHaveValue('2.50');
  await expect(field('date')).toHaveText('2月11日（水）');
  await expect(field('price')).toHaveText('¥20,000');
  await expect(field('high')).toHaveText('12℃');
  await expect(field('low')).toHaveText('-2℃');
  await card(12).getByRole('button',{name:'12日を選択'}).click();
  await expect(field('date')).toHaveText('2月12日（木）');
  await expect(field('price')).toHaveText('—');
  await expect(field('high')).toHaveText('—');
  await expect(field('low')).toHaveText('0℃');
  await card(11).getByRole('button',{name:/11日 天気を変更/}).click();
  const dialog=page.locator('#salesWeatherDialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button',{name:'晴',exact:true}).click();
  await expect(dialog).not.toBeVisible();
  await expect(card(11).getByRole('button',{name:'11日 天気を変更（晴）'})).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem('insight_v11'))).toBe(savedBefore);

  await items(13).fill('20000');
  page.once('dialog',async confirmation=>{
    expect(confirmation.message()).toContain('非常に多い値');
    await confirmation.dismiss();
  });
  await items(13).blur();
  await expect(items(13)).toHaveValue('');
  await sales(13).fill('0');
  await sales(13).blur();
  await expect(sales(13)).toHaveValue('');
  expect(await page.evaluate(()=>[drafts.sales[12].売上,drafts.sales[12].買上点数])).toEqual([0,0]);

  await page.locator('#salesSaveBtn').click();
  const state=()=>page.evaluate(()=>{
    const rows=JSON.parse(localStorage.getItem('insight_v11')).stores[allStores.current].data[editYear.sales][editMonth.sales];
    return rows.slice(10,12).map(row=>[row.売上,row.買上点数,row.客数,row.weather]);
  });
  expect(await state()).toEqual([[2000,3.25,100,'晴'],[42,2.5,0,'']]);
  await page.reload();
  await page.waitForFunction(()=>window.InsightInputDayNav&&document.getElementById('insightDayNav-sales'));
  await page.locator('#nav2').click();
  await expect(sales(11)).toHaveValue('2,000');
  await expect(items(12)).toHaveValue('2.50');
  // Other dates remain unsaved while the selected date is cleared.
  await sales(12).click();
  await sales(12).fill('43');
  await items(12).click();
  await items(12).fill('2.75');
  await items(12).blur();
  await expect(sales(12)).toHaveValue('43');
  await expect(items(12)).toHaveValue('2.75');
  await card(12).getByRole('button',{name:/12日 天気を変更/}).click();
  await page.locator('#salesWeatherDialog').getByRole('button',{name:'雨',exact:true}).click();
  const expectOtherDraft=async()=>{
    await expect(sales(12)).toHaveValue('43');
    await expect(items(12)).toHaveValue('2.75');
    await expect(card(12).getByRole('button',{name:'12日 天気を変更（雨）'})).toBeVisible();
    expect(await page.evaluate(()=>[drafts.sales[11].売上,drafts.sales[11].買上点数,drafts.sales[11].weather])).toEqual([43,2.75,'雨']);
  };
  await card(11).getByRole('button',{name:'11日を選択'}).click();
  page.once('dialog',dialog=>dialog.dismiss());
  await page.locator('#salesClearBtn').click();
  expect(await state()).toEqual([[2000,3.25,100,'晴'],[42,2.5,0,'']]);
  await expectOtherDraft();
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#salesClearBtn').click();
  expect(await state()).toEqual([[0,0,100,'晴'],[42,2.5,0,'']]);
  await expectOtherDraft();
  await page.locator('#salesSaveBtn').click();
  expect(await state()).toEqual([[0,0,100,'晴'],[43,2.75,0,'雨']]);
});
