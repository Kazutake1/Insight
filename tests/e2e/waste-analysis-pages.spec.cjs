const {test,expect}=require('@playwright/test');
require('./helpers/verified-chart.cjs')(test);

async function visitWasteInput(page,action){
  await page.locator('.ai-workspace-close').click();
  await action();
  await page.locator('#aiAnalysisToggle').click();
}
require('./helpers/verified-chart.cjs')(test);
test.use({hasTouch:true});

async function budgetLayout(panel){
  return panel.evaluate(node=>{
    const bounds=node.getBoundingClientRect();
    const grid=node.querySelector('.iwc-forecast-metrics');
    const gridBounds=grid.getBoundingClientRect();
    const items=[...grid.children];
    const boxes=items.map(item=>item.getBoundingClientRect());
    const dots=node.closest('.iwc-card').querySelector('.iwc-page-dots').getBoundingClientRect();
    return {
      bottomGap:Math.round(bounds.bottom-gridBounds.bottom),
      cardToDots:Math.round(dots.top-node.closest('.iwc-card').getBoundingClientRect().top),
      fillsThirdRow:Math.abs(boxes[2].width-gridBounds.width)<1,
      fillsUsageRow:Math.abs(boxes.at(-1).width-gridBounds.width)<1,
      fits:node.scrollHeight<=node.clientHeight+1&&node.scrollWidth<=node.clientWidth+1,
      noOverlap:boxes.every((box,index)=>boxes.slice(index+1).every(other=>
        box.right<=other.left+1||other.right<=box.left+1||box.bottom<=other.top+1||other.bottom<=box.top+1)),
      contentsFit:items.every((item,index)=>[...item.querySelectorAll('dt,dd,progress,.iwc-budget-usage-value,.iwc-budget-usage-track')]
        .filter(part=>getComputedStyle(part).display!=='contents')
        .every(part=>{
          const rect=part.getBoundingClientRect(), box=boxes[index];
          return rect.top>=box.top&&rect.bottom<=box.bottom&&rect.left>=box.left&&rect.right<=box.right;
        }))
    };
  });
}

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
  await page.locator('#aiAnalysisToggle').click();
  const card=page.locator('#iwcRow .iwc-analysis-pages');
  const [actual,forecast,weekdays]=['実績','月末予測','カテゴリー・曜日別']
    .map(name=>card.getByRole('button',{name,exact:true}));
  await expect(actual).toHaveAttribute('aria-current','true');
  const legend=page.locator('#iwcLegend');
  const total=legend.locator('.iwc-total strong');
  await expect(page.locator('#iwcMonth')).toHaveText('昨日まで（保存済み）');
  await expect(total).toHaveText('¥200');
  await expect(page.locator('#iwcWasteAmount')).toHaveText('¥200');
  await expect(card.locator('#iwcShare .iwc-rank-value')).toHaveText(['50.0%','50.0%']);
  await expect.poll(()=>page.locator('#iwcDonut').evaluate(canvas=>Chart.getChart(canvas)?.data.datasets[0].data.slice(0,2))).toEqual([100,100]);
  await page.locator('#iwcRow').getByRole('button',{name:'割合',exact:true}).click();
  await expect(legend.locator('.donut-val')).toHaveText(['50.0%','50.0%']);
  const initial=await card.boundingBox();
  const dotsTop=await card.locator('.iwc-page-dots').evaluate(dots=>Math.round(dots.getBoundingClientRect().top-dots.parentElement.getBoundingClientRect().top));
  const shareTab=card.getByRole('tab',{name:'構成比 上位3カテゴリー',exact:true});
  const increaseTab=card.getByRole('tab',{name:'廃棄額増加 上位3カテゴリー',exact:true});
  for(const viewport of [{width:834,height:1194},{width:1194,height:834}]){
    await page.setViewportSize(viewport);
    await expect(shareTab).toHaveAttribute('aria-selected','true');
    await expect(increaseTab).toBeVisible();
    for(const tab of [shareTab,increaseTab]){
      expect(await tab.evaluate(node=>node.scrollWidth<=node.clientWidth+1&&node.scrollHeight<=node.clientHeight+1)).toBe(true);
    }
  }
  await expect(card.locator('#iwcSharePanel .iwc-rank-title')).toHaveCount(0);
  await card.getByRole('tab',{name:'廃棄額増加 上位3カテゴリー'}).click();
  await expect(card.getByRole('tab',{name:'廃棄額増加 上位3カテゴリー'})).toHaveAttribute('aria-selected','true');
  await forecast.click();
  await expect(card.locator('#iwcForecast')).toContainText('¥1,400');
  const budgetTitle=card.getByRole('heading',{name:'廃棄予算',exact:true});
  await expect(budgetTitle).toBeVisible();
  const forecastLabels=card.locator('#iwcForecast dt');
  async function checkForecastLabelStyle(){
    const expected=await forecastLabels.evaluateAll(labels=>{
      const color=document.createElement('canvas').getContext('2d');
      return labels.map(label=>{
        const style=getComputedStyle(label);
        color.fillStyle=style.color;
        const computedColor=color.fillStyle;
        color.fillStyle=style.getPropertyValue('--text3').trim();
        return {fontSize:style.fontSize,usesSecondaryColor:computedColor===color.fillStyle};
      });
    });
    expect(expected).toEqual(Array.from({length:5},()=>({fontSize:'13px',usesSecondaryColor:true})));
  }
  await checkForecastLabelStyle();
  const budgetPanel=card.locator('#iwcForecast');
  const currentLayout=await budgetLayout(budgetPanel);
  expect(currentLayout).toMatchObject({cardToDots:dotsTop,fillsThirdRow:false,fillsUsageRow:true,
    fits:true,noOverlap:true,contentsFit:true});
  expect(currentLayout.bottomGap).toBeGreaterThanOrEqual(0);
  expect(currentLayout.bottomGap).toBeLessThanOrEqual(3);
  const forecastValues=card.locator('#iwcForecast dd');
  await expect(forecastValues).toHaveText(['¥1,400','¥28,000','¥-26,600','¥1,158','0.7%']);
  await expect(forecastValues.nth(2)).not.toHaveClass(/iwc-budget-over/);
  await expect(forecastValues.nth(3)).not.toHaveClass(/iwc-budget-over/);
  await expect(card.locator('#iwcForecast')).toContainText('月末予測（未入力は0円扱い）');
  await expect(card.locator('#iwcForecast .iwc-panel-note')).toHaveCount(0);
  await expect(card.locator('#iwcActual')).toHaveAttribute('inert','');
  await expect(card.getByRole('tab',{name:'廃棄額増加 上位3カテゴリー'})).toHaveCount(0);

  await forecast.press('ArrowRight');
  await expect(weekdays).toHaveAttribute('aria-current','true');
  const table=card.getByRole('table',{name:'曜日別平均（円・未入力は0円扱い）'});
  await expect(table.getByRole('row')).toHaveCount(9);
  await expect(card.locator('#iwcWeekdays .iwc-panel-note')).toHaveCount(0);
  await expect(table.getByRole('row',{name:/米飯/})).toContainText('100');
  expect((await card.boundingBox()).height).toBe(initial.height);
  expect((await card.boundingBox()).width).toBe(initial.width);
  const tableLayout=await card.locator('#iwcWeekdays').evaluate(pane=>({
    verticalOverflow:pane.scrollHeight-pane.clientHeight,
    horizontalOverflow:pane.scrollWidth-pane.clientWidth
  }));
  expect(tableLayout).toEqual({verticalOverflow:0,horizontalOverflow:0});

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
  await expect(card.getByRole('tab',{name:'廃棄額増加 上位3カテゴリー'})).toHaveAttribute('aria-selected','true');

  await forecast.click();
  await visitWasteInput(page,()=>page.getByLabel('廃棄入力の日付を選択').fill('2026-03-01'));
  await expect(card.locator('#iwcForecast')).toContainText('未来月');
  await visitWasteInput(page,()=>page.getByLabel('廃棄入力の日付を選択').fill('2026-02-05'));
  await expect(card.locator('#iwcForecast')).toContainText('¥1,400');
  await visitWasteInput(page,async()=>{
    await page.getByLabel('廃棄入力の日付を選択').fill('2026-02-04');
    const waste=page.locator('[id="hf_米飯"]');
    await waste.fill('200');
    await waste.blur();
  });
  await expect(card.locator('#iwcForecast')).toContainText('¥1,400');
  await visitWasteInput(page,()=>page.locator('#haikiSaveBtn').click());
  await expect(card.locator('#iwcForecast')).toContainText('¥2,800');
  await expect(total).toHaveText('¥400');
  await visitWasteInput(page,async()=>{
    await page.getByLabel('廃棄入力の日付を選択').fill('2026-02-05');
    const waste=page.locator('[id="hf_米飯"]');
    await waste.fill('300');
    await waste.blur();
  });
  await expect(total).toHaveText('¥400');
  await visitWasteInput(page,()=>page.locator('#haikiSaveBtn').click());
  await expect(total).toHaveText('¥400');
  await expect(card.locator('#iwcForecast')).toContainText('¥2,800');

  // Use committed amounts and the same ¥28,000 monthly budget at each boundary.
  await page.setViewportSize({width:740,height:850});
  const usage=card.locator('.iwc-budget-usage');
  await page.evaluate(()=>document.documentElement.classList.add('dark'));
  await checkForecastLabelStyle();
  await expect(budgetTitle).toBeVisible();
  const narrowCurrentLayout=await budgetLayout(budgetPanel);
  expect(narrowCurrentLayout).toMatchObject({fillsThirdRow:false,fillsUsageRow:true,fits:true,noOverlap:true,contentsFit:true});
  expect(narrowCurrentLayout.bottomGap).toBeLessThanOrEqual(3);
  for(const [amount,tone,shown] of [[22372,'green','79.9%'],[22400,'orange','80.0%'],
    [27972,'orange','99.9%'],[28000,'red','100.0%'],[29400,'red','105.0%']]){
    await page.evaluate(amount=>{
      const rows=store.data['2026']['2月'];
      for(const row of rows.slice(0,4)){
        row.haiki=blankHaiki();
        row.廃棄金額=0;
      }
      rows[0].haiki[HAIKI_CATS[0]]=amount;
      rows[0].廃棄金額=amount;
      InsightStorage.persistCurrent(allStores);
      InsightWasteInsights.refreshBreakdown();
    },amount);
    await expect(usage).toHaveAttribute('data-tone',tone);
    const bar=usage.getByRole('progressbar',{name:'予算消化率'});
    await expect(bar).toBeInViewport();
    await expect(bar).toHaveAttribute('aria-valuetext',shown);
    await expect.poll(()=>bar.evaluate(node=>node.value)).toBe(Math.min(amount/28000*100,100));
    await expect(usage.locator('.iwc-budget-usage-value')).toHaveText(shown);
    if(amount>=28000){
      await expect(usage.locator('.iwc-budget-usage-value')).toHaveCSS('color','rgb(252, 165, 165)');
      await expect(forecastValues.nth(3)).toHaveText('¥0');
      if(amount===28000)await expect(forecastValues.nth(3)).not.toHaveClass(/iwc-budget-over/);
      else await expect(forecastValues.nth(3)).toHaveCSS('color','rgb(252, 165, 165)');
    }
  }
  await page.setViewportSize({width:740,height:850});
  await weekdays.click();
  await expect(table).toBeVisible();
  await expect(weekdays).toBeInViewport();
});

test('過去月の廃棄実績は選択店舗の保存済み現行予算と比較する',async({page,browserName})=>{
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
  await page.waitForFunction(()=>window.InsightWasteInsights&&window.InsightInputDayNav);
  await page.evaluate(()=>{
    store.years=['2026'];
    store.data={'2026':blankYearData('2026')};
    const january=store.data['2026']['1月'][0];
    january.haiki[HAIKI_CATS[0]]=620;
    january.廃棄金額=620;
    store.haikibudget={total:1000,cats:blankHaiki()};
    const peer=structuredClone(store);
    peer.name='架空の別店舗';
    peer.data['2026']['1月'][0].haiki[HAIKI_CATS[0]]=350;
    peer.data['2026']['1月'][0].廃棄金額=350;
    peer.haikibudget.total=500;
    allStores.stores['waste-budget-other-shop']=peer;
    InsightStorage.persistCurrent(allStores);
    renderStoreSel();
  });
  await page.locator('#nav4').click();
  await page.locator('#aiAnalysisToggle').click();
  const card=page.locator('#iwcRow .iwc-analysis-pages');
  const picker=page.getByLabel('廃棄入力の日付を選択');
  const panel=card.locator('#iwcForecast');
  const metrics=panel.locator('dt');
  const values=panel.locator('dd');
  const budgetModal=page.locator('#budgetModalBg');
  const dailyLimit=page.locator('#haikiForm .hf-budget-total-row .hf-budget-limit');
  const editBudget=async value=>{
    await page.locator('#haikiBudgetEditBtn').click();
    const input=budgetModal.locator('#be_total');
    await input.fill('');
    await input.fill(value);
    await expect(input).toHaveValue(value);
  };

  await visitWasteInput(page,()=>picker.fill('2026-01-05'));
  await card.getByRole('button',{name:'月末予測',exact:true}).click();
  await expect(metrics).toHaveText(['月間実績','月間予算','予算との差','予算消化率']);
  await expect(dailyLimit).toHaveText('/ ¥1,000');
  await expect(values).toHaveText(['¥620','¥31,000','¥-30,380','2.0%']);
  await expect(page.locator('#iwcMonth')).toHaveText('1月 月合計（保存済み）');
  await expect(page.locator('#iwcLegend .iwc-total strong')).toHaveText('¥620');
  const pastLayout=await budgetLayout(panel);
  expect(pastLayout).toMatchObject({fillsThirdRow:true,fillsUsageRow:true,fits:true,noOverlap:true,contentsFit:true});
  expect(pastLayout.bottomGap).toBeGreaterThanOrEqual(0);
  expect(pastLayout.bottomGap).toBeLessThanOrEqual(3);
  expect(await panel.locator('.iwc-forecast-metrics').evaluate(grid=>
    getComputedStyle(grid).gridTemplateColumns.split(' ').length)).toBe(2);
  await visitWasteInput(page,async()=>{
    await editBudget('500');
    await expect(values).toHaveText(['¥620','¥31,000','¥-30,380','2.0%']);
    await budgetModal.getByRole('button',{name:'キャンセル'}).click();
  });
  await expect(values).toHaveText(['¥620','¥31,000','¥-30,380','2.0%']);
  for(const [budget,expected] of [
    ['10',['¥620','¥310','¥310','200.0%']],
    ['20',['¥620','¥620','¥0','100.0%']],
    ['0',['¥620','—','—','—']]
  ]){
    await visitWasteInput(page,async()=>{
      await editBudget(budget);
      await budgetModal.getByRole('button',{name:'保存する'}).click();
    });
    await expect(values).toHaveText(expected);
    if(budget==='0')await expect(dailyLimit).toHaveCount(0);
    else await expect(dailyLimit).toHaveText('/ ¥'+budget);
    if(budget==='10')await expect(values.nth(2)).toHaveCSS('color','rgb(180, 35, 24)');
    else await expect(values.nth(2)).not.toHaveClass(/iwc-budget-over/);
  }

  await visitWasteInput(page,async()=>{
    await page.locator('#storeSel').selectOption('waste-budget-other-shop');
    await picker.fill('2026-01-05');
  });
  await expect(values).toHaveText(['¥350','¥15,500','¥-15,150','2.3%']);
  await expect(dailyLimit).toHaveText('/ ¥500');
  await page.setViewportSize({width:740,height:850});
  await page.evaluate(()=>document.documentElement.classList.add('dark'));
  await expect(panel.getByText('月間予算',{exact:true})).toBeVisible();
  const narrowLayout=await budgetLayout(panel);
  expect(narrowLayout).toMatchObject({fillsThirdRow:true,fillsUsageRow:true,fits:true,noOverlap:true,contentsFit:true});
  expect(narrowLayout.bottomGap).toBeLessThanOrEqual(3);
  await page.evaluate(()=>{
    const rows=store.data['2026']['1月'];
    rows[0].haiki[HAIKI_CATS[0]]=123456789012;
    store.haikibudget.total=987654321012;
    InsightStorage.persistCurrent(allStores);
    InsightWasteInsights.refreshBreakdown();
  });
  await expect(values).toHaveText(['¥123,456,789,012','¥30,617,283,951,372','¥-30,493,827,162,360','0.4%']);
  expect(await budgetLayout(panel)).toMatchObject({noOverlap:true,contentsFit:true});
  await page.evaluate(()=>{
    store.haikibudget.total=500;
    InsightStorage.persistCurrent(allStores);
    InsightWasteInsights.refreshBreakdown();
  });
  await visitWasteInput(page,()=>picker.fill('2026-02-05'));
  await expect(metrics).toHaveText(['月末予測','月間予算','予算との差','残り1日当たり予算','予算消化率']);
  await expect(values).toHaveText(['—','¥14,000','—','—','—']);
  await expect(panel.locator('.iwc-budget-usage')).toHaveAttribute('data-tone','unknown');
  await expect(panel.locator('.iwc-budget-usage-track')).toBeVisible();
  await expect(panel.getByRole('progressbar')).toHaveCount(0);
  await expect(panel.locator('.iwc-panel-note')).toHaveCount(0);
  await expect(panel.getByRole('heading',{name:'廃棄予算',exact:true})).toBeVisible();
  const weekdays=card.getByRole('button',{name:'カテゴリー・曜日別'});
  await weekdays.click();
  await expect(card.locator('#iwcWeekdays .iwc-panel-note')).toHaveCount(0);
  await expect(card.locator('#iwcWeekdays td').first()).toHaveText('—');
  await card.getByRole('button',{name:'月末予測',exact:true}).click();
  await visitWasteInput(page,()=>picker.fill('2026-03-01'));
  await expect(metrics).toHaveText(['月末予測']);
  await expect(panel.locator('.iwc-budget-usage')).toHaveCount(0);
  await expect(panel).toContainText('未来月');
  const budgetTitle=panel.getByRole('heading',{name:'廃棄予算',exact:true});
  await expect(budgetTitle).toBeVisible();

  await page.evaluate(()=>{
    const readSnapshot=InsightStorage.readSnapshot;
    try {
      InsightStorage.readSnapshot=()=>({stores:{}});
      InsightWasteInsights.refreshBreakdown();
    } finally {
      InsightStorage.readSnapshot=readSnapshot;
    }
  });
  await expect(panel).toContainText('保存データを確認できません');
  await expect(budgetTitle).toBeVisible();
  await expect(panel.locator('.iwc-forecast-title')).toHaveCount(1);

  // A legacy total remains in the KPI, and is never assigned to a category.
  await page.evaluate(()=>{
    const rows=store.data['2026']['2月'];
    rows[0].廃棄金額=500;
    rows[1].haiki[HAIKI_CATS[0]]=200;
    rows[1].廃棄金額=900;
    InsightStorage.persistCurrent(allStores);
  });
  await visitWasteInput(page,()=>picker.fill('2026-02-05'));
  await card.getByRole('button',{name:'実績',exact:true}).click();
  await expect(page.locator('#iwcLegend .iwc-total strong')).toHaveText('¥200');
  await expect(page.locator('#iwcWasteAmount')).toHaveText('¥700');
  await expect(card.locator('#iwcShare .iwc-rank-value')).toHaveText(['100.0%']);

  await page.clock.setFixedTime(new Date(2026,1,1,12));
  await page.evaluate(()=>renderTable('haiki'));
  await expect(page.locator('#iwcLegend')).toHaveText('データなし');
  await expect(card.locator('#iwcShare')).toHaveText('データなし');
  await expect(page.locator('#iwcWasteAmount')).toHaveText('¥0');
});

test('赤線指定の見出しを削除して日別の売上月計と前年比、年度選択を維持する',async({page,browserName})=>{
  await page.setViewportSize({width:1194,height:834});
  await page.clock.setFixedTime(new Date(2026,1,15,12));
  if(browserName==='webkit'){
    await page.route('**/Index.html*',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
    });
  }
  await page.goto('/Index.html');
  await page.waitForFunction(()=>window.InsightYearControlsLayout);
  await page.evaluate(()=>{
    store.years=['2025','2026'];
    for(const [year,sales] of [['2025',100],['2026',200]]){
      store.data[year]=blankYearData(year);
      store.data[year]['2月'][0].売上=sales;
    }
    InsightStorage.persistCurrent(allStores);
  });
  await page.locator('#nav0').click();
  const quick=page.locator('#pageQuick');
  for(const heading of ['売上・点数','客数','店舗状況']){
    await expect(quick.locator('.qs-title').filter({hasText:new RegExp('^'+heading+'$')})).toHaveCount(0);
  }
  for(const label of ['売上','買上点数','客数','廃棄内訳（円）','店舗メモ']){
    await expect(quick.getByText(label,{exact:true}).first()).toBeVisible();
  }
  await page.locator('#nav1').click();
  await expect(page.locator('#pageDash .insight-dashboard-inline-months > button')).toHaveCount(12);
  await expect(page.locator('#pageDash .year-sel-label')).toHaveCount(0);
  await page.getByRole('combobox',{name:'基準年',exact:true}).selectOption('2026');
  await page.getByRole('combobox',{name:'比較年',exact:true}).selectOption('2025');
  await page.locator('#pageDash').getByRole('button',{name:'2月',exact:true}).click();
  const subtitle=page.locator('#chartSub');
  await page.locator('#tabDay').click();
  await expect(subtitle).toContainText('売上月計');
  await expect(subtitle).toContainText('前年比');
  await expect(subtitle).not.toContainText('売上（棒）');
  await page.evaluate(()=>document.documentElement.classList.add('dark'));
  await page.locator('#tabMonth').click();
  await expect(subtitle).toBeHidden();

  await page.locator('#nav4').click();
  await expect(page.locator('#haikiChartSub')).toHaveCount(0);
  await expect(page.locator('#haikiChartTitle')).toBeVisible();
});
