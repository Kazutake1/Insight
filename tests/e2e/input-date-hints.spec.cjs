const {test,expect}=require('@playwright/test');
require('./helpers/verified-chart.cjs')(test);

test('入力5ページは日付の補助文を省き、日付選択と前後移動を維持する',async({page,browserName})=>{
  await page.setViewportSize({width:1194,height:834});
  await page.clock.setFixedTime(new Date(2026,1,10,12));
  if(browserName==='webkit'){
    await page.route('**/Index.html*',async route=>{
      const response=await route.fetch();
      const body=(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'');
      await route.fulfill({response,body});
    });
  }
  await page.goto('/Index.html');
  await page.waitForFunction(()=>window.InsightInputDayNav);

  const panels=[
    ['#nav0','#qNavRow','入力する日付を選択'],
    ['#nav2','#insightDayNav-sales','売上入力の日付を選択'],
    ['#nav3','#insightDayNav-kyaku','客数入力の日付を選択'],
    ['#nav4','#insightDayNav-haiki','廃棄入力の日付を選択'],
    ['#navSalesCount','#insightDayNav-salesCounts','販売数入力の日付を選択'],
  ];
  for(const [link,selector,pickerLabel] of panels){
    await page.locator(link).click();
    const nav=page.locator(selector);
    const picker=nav.getByLabel(pickerLabel,{exact:true});
    const date=nav.locator('.iqd-date-main');
    await expect(nav.locator('.iqd-date-sub')).toHaveCount(0);
    await expect(date).toBeVisible();
    await picker.fill('2026-02-07');
    await expect(date).toContainText('2月7日');
    await nav.getByRole('button',{name:'翌日へ'}).click();
    await expect(picker).toHaveValue('2026-02-08');
    await nav.getByRole('button',{name:'前日へ'}).click();
    await expect(picker).toHaveValue('2026-02-07');
    await nav.getByRole('button',{name:'今日に戻る'}).click();
    await expect(picker).toHaveValue('2026-02-10');
  }
  await page.setViewportSize({width:740,height:850});
  await page.evaluate(()=>document.documentElement.classList.add('dark'));
  for(const [link,selector] of panels){
    await page.locator(link).click();
    const nav=page.locator(selector);
    await expect(nav.locator('.iqd-date-main')).toBeVisible();
    await expect(nav.locator('.iqd-date-sub')).toHaveCount(0);
  }
});

for(const dark of [false,true]){
  test(`月次入力のクリア・保存は折り返さず、確認表示でも位置を維持（${dark?'ダーク':'ライト'}）`,async({page,browserName})=>{
    await page.clock.setFixedTime(new Date(2026,11,4,12));
    await page.addInitScript(value=>localStorage.setItem('insight_dark',value?'1':'0'),dark);
    if(browserName==='webkit')await page.route('**/Index.html*',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
    });
    await page.goto('/Index.html');
    await page.waitForFunction(()=>window.InsightInputDayNav);
    for(const [route,kind] of [[2,'Sales'],[3,'Kyaku'],[4,'Haiki']]){
      await page.locator('#nav'+route).click();
      const header=page.locator('#page'+kind+' > .page-header');
      const clear=header.getByRole('button',{name:'クリア',exact:true}),save=header.getByRole('button',{name:'保存する',exact:true});
      const status=header.locator('.input-save-state'),message=header.locator('.saved-msg');
      for(const viewport of [{width:1194,height:834},{width:834,height:1194},{width:507,height:834}]){
        await page.setViewportSize(viewport);
        const layout=await header.evaluate(node=>{
          const box=e=>e.getBoundingClientRect().toJSON();
          const title=box(node.querySelector('.page-title'));
          const clear=box(node.querySelector('.clear-btn')),save=box(node.querySelector('.save-btn'));
          const status=box(node.querySelector('.input-save-state')),header=box(node);
          const disjoint=title.bottom<=clear.top||title.right<=clear.left;
          return {clear,save,status,disjoint,inside:clear.left>=header.left&&save.right<=header.right+1};
        });
        expect(layout.disjoint&&layout.inside).toBe(true);
        expect([layout.clear.height,layout.save.height]).toEqual([36,36]);
        expect(layout.clear.y).toBe(layout.save.y);
        expect(layout.clear.right+8).toBeCloseTo(layout.status.left,0);
        expect(layout.status.right+8).toBeCloseTo(layout.save.left,0);
        await expect(clear).toHaveCSS('white-space','nowrap');
        await expect(save).toHaveCSS('white-space','nowrap');
        await expect(status).toHaveText('保存済み');
        await message.evaluate(node=>node.classList.add('is-visible'));
        await expect(message).toBeVisible();
        expect(await clear.boundingBox()).toMatchObject({x:layout.clear.x,y:layout.clear.y,height:36});
        expect(await save.boundingBox()).toMatchObject({x:layout.save.x,y:layout.save.y,height:36});
        await message.evaluate(node=>node.classList.remove('is-visible'));
      }
    }
  });
}

for(const dark of [false,true]){
  test(`4つの入力ページの保存するボタンは同じ寸法（${dark?'ダーク':'ライト'}）`,async({page,browserName})=>{
    await page.addInitScript(value=>localStorage.setItem('insight_dark',value?'1':'0'),dark);
    if(browserName==='webkit')await page.route('**/Index.html*',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
    });
    await page.goto('/Index.html');
    const screens=[['#nav2','#pageSales'],['#nav3','#pageKyaku'],['#nav4','#pageHaiki'],['#navSalesCount','#pageSalesCount']];
    for(const viewport of [{width:1194,height:834},{width:834,height:1194},{width:507,height:834}]){
      await page.setViewportSize(viewport);
      for(const [nav,screen] of screens){
        await page.locator(nav).click();
        const header=page.locator(screen+' > .page-header');
        const save=header.getByRole('button',{name:'保存する',exact:true});
        await expect(save).toHaveCSS('font-size','13px');
        await expect(save).toHaveCSS('white-space','nowrap');
        const actual=await save.boundingBox(), bounds=await header.boundingBox();
        const status=await header.getByText('保存済み',{exact:true}).boundingBox();
        expect([actual.width,actual.height],`${screen} at ${viewport.width}px`).toEqual([viewport.width<=720?82:92,36]);
        expect(actual.x+actual.width).toBeLessThanOrEqual(bounds.x+bounds.width+1);
        expect(status.x+status.width).toBeLessThan(actual.x);
        if(screen==='#pageSalesCount')await expect(save).toBeDisabled();
      }
    }
  });
}
