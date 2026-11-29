const {test,expect}=require('@playwright/test');
require('./helpers/verified-chart.cjs')(test);
test.use({hasTouch:true});

test('廃棄分析の3面は保存済み実績を読み込み、カード寸法とランキング操作を維持する',async({page,browserName})=>{
  await page.setViewportSize({width:1194,height:834});
  await page.clock.setFixedTime(new Date(2026,1,5,12));
  if(browserName==='webkit'){
    await page.route('**/Index.html*',async route=>{
      const response=await route.fetch();
      const body=(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'');
      await route.fulfill({response,body});
    });
  }
  await page.goto('/Index.html');
  await page.waitForFunction(()=>window.InsightWasteInsights&&window.InsightStorage);
  await page.evaluate(()=>{
    const rows=blankYearData('2026');
    rows['2月'][0].haiki[HAIKI_CATS[0]]=100;
    rows['2月'][0].廃棄金額=100;
    rows['2月'][2].haiki[HAIKI_CATS[1]]=100;
    rows['2月'][2].廃棄金額=100;
    rows['2月'][4].haiki[HAIKI_CATS[0]]=9999;
    store.years=['2026'];
    store.data={'2026':rows};
    store.haikibudget={total:1000,cats:blankHaiki()};
    InsightStorage.persistCurrent(allStores);
  });
  await page.locator('#nav4').click();
  const card=page.getByRole('region',{name:'廃棄分析',exact:true});
  const [actual,forecast,weekdays]=['実績','月末予測','カテゴリー・曜日別']
    .map(name=>card.getByRole('button',{name,exact:true}));
  await expect(actual).toHaveAttribute('aria-current','true');
  const initial=await card.boundingBox();
  await expect(card.locator('#iwcSharePanel .iwc-rank-title')).toHaveCount(0);
  await card.getByRole('tab',{name:'廃棄額増加 上位3'}).click();
  await expect(card.getByRole('tab',{name:'廃棄額増加 上位3'})).toHaveAttribute('aria-selected','true');
  await forecast.click();
  await expect(card.locator('#iwcForecast')).toContainText('¥1,400');
  await expect(card.locator('#iwcForecast')).toContainText('月末予測（未入力は0円扱い）');
  await expect(card.locator('#iwcForecast .iwc-panel-note')).toHaveCount(0);
  await expect(card.locator('#iwcActual')).toHaveAttribute('inert','');
  await expect(card.getByRole('tab',{name:'廃棄額増加 上位3'})).toHaveCount(0);

  await forecast.press('ArrowRight');
  await expect(weekdays).toHaveAttribute('aria-current','true');
  const table=card.getByRole('table',{name:'曜日別平均（円・未入力は0円扱い）'});
  await expect(table.getByRole('row')).toHaveCount(9);
  await expect(card.locator('#iwcWeekdays .iwc-panel-note')).toHaveCount(0);
  await expect(table.getByRole('row',{name:/米飯/})).toContainText('100');
  expect((await card.boundingBox()).height).toBe(initial.height);
  expect((await card.boundingBox()).width).toBe(initial.width);
  expect(await card.locator('#iwcWeekdays').evaluate(pane=>pane.scrollHeight>pane.clientHeight)).toBe(true);

  const client=browserName==='chromium'?await page.context().newCDPSession(page):null;
  async function swipe(dx,dy){
    if(client){
      const surface=card.locator('.iwc-slide-window');
      await surface.scrollIntoViewIfNeeded();
      const bounds=await surface.boundingBox();
      const x=bounds.x+bounds.width/2,y=bounds.y+45;
      await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      for(let i=1;i<=5;i++){
        await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/5,y:y+dy*i/5}]});
      }
      await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      return;
    }
    await card.locator('.iwc-slide-window').evaluate((panel,{dx,dy})=>{
      const start={pointerId:1,pointerType:'touch',isPrimary:true,button:0,bubbles:true,clientX:120,clientY:120};
      panel.dispatchEvent(new PointerEvent('pointerdown',start));
      panel.dispatchEvent(new PointerEvent('pointerup',{...start,clientX:120+dx,clientY:120+dy}));
    },{dx,dy});
  }
  await swipe(-90,0); // End of the deck.
  await swipe(15,80); // Vertical gesture does not switch pages.
  await expect(weekdays).toHaveAttribute('aria-current','true');
  await swipe(90,5);
  await expect(forecast).toHaveAttribute('aria-current','true');
  await swipe(95,0);
  await expect(actual).toHaveAttribute('aria-current','true');
  await expect(card.getByRole('tab',{name:'廃棄額増加 上位3'})).toHaveAttribute('aria-selected','true');

  await forecast.click();
  await page.getByLabel('廃棄入力の日付を選択').fill('2026-03-01');
  await expect(card.locator('#iwcForecast')).toContainText('未来月');
  await page.getByLabel('廃棄入力の日付を選択').fill('2026-02-05');
  await expect(card.locator('#iwcForecast')).toContainText('¥1,400');
  await page.getByLabel('廃棄入力の日付を選択').fill('2026-02-04');
  const waste=page.locator('[id="hf_米飯"]');
  await waste.fill('200');
  await waste.blur();
  await expect(card.locator('#iwcForecast')).toContainText('¥1,400');
  await page.locator('#haikiSaveBtn').click();
  await expect(card.locator('#iwcForecast')).toContainText('¥2,800');
  await page.evaluate(()=>document.documentElement.classList.add('dark'));
  await page.setViewportSize({width:740,height:850});
  await weekdays.click();
  await expect(table).toBeVisible();
  await expect(weekdays).toBeInViewport();
});
