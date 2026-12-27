const {test,expect}=require('@playwright/test');
require('./helpers/verified-chart.cjs')(test);

for(const dark of [false,true]){
  test(`入力ページの月次カードを分析AIで切り替える（${dark?'ダーク':'ライト'}）`,async({page,browserName})=>{
    await page.setViewportSize({width:1194,height:834});
    await page.clock.setFixedTime(new Date(2026,1,15,12));
    await page.addInitScript(enabled=>localStorage.setItem('insight_dark',enabled?'1':'0'),dark);
    if(browserName==='webkit')await page.route('**/Index.html*',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
    });
    await page.goto('/Index.html');
    await page.waitForFunction(()=>window.InsightPagePeriodSync&&document.getElementById('aiInputAnalysisCards'));
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.evaluate(()=>{
      store.years=['2025','2026'];
      store.data={'2025':blankYearData('2025'),'2026':blankYearData('2026')};
      const previous=store.data['2025']['2月'][0];
      previous.売上=100;
      previous.客数=200;
      const current=store.data['2026']['2月'][0];
      current.売上=200;
      current.客数=300;
      store.data['2026']['2月'][1].客数=100;
      store.data['2026']['2月'][8].客数=300;
      store.data['2026']['2月'][22].客数=900;
      for(const category of HAIKI_CATS)current.haiki[category]=100;
      current.廃棄金額=800;
      const peer=structuredClone(store);
      peer.name='架空の別店舗';
      peer.data['2026']['2月'][0].売上=80;
      peer.data['2026']['2月'][0].客数=220;
      peer.data['2026']['2月'][1].客数=500;
      peer.data['2026']['2月'][8].客数=0;
      allStores.stores.fictionalAnalysisPeer=peer;
      InsightStorage.persistCurrent(allStores);
      renderStoreSel();
    });

    const host=page.locator('#aiInputAnalysisCards');
    const month=host.locator('#aiInputAnalysisMonth');
    const open=()=>page.locator('#aiAnalysisToggle').click();
    const close=()=>page.locator('.ai-workspace-close').click();
    const selectPeriod=name=>page.locator('.ai-workspace-period-tabs').getByRole('button',{name,exact:true}).click();
    await page.locator('#nav2').click();
    await expect(page.locator('#salesChartCard')).toBeVisible();
    await expect(page.locator('#salesWdChart')).toBeVisible();
    await expect(page.locator('#pageSales #issRow')).toHaveCount(0);
    await open();
    const panel=page.locator('#aiAnalysisPanel');
    const background=dark?'rgb(37, 27, 38)':'rgb(244, 246, 248)';
    const surface=dark?'rgb(47, 41, 66)':'rgb(255, 255, 255)';
    await expect(panel).toHaveCSS('background-color',background);
    for(const selector of ['.ai-workspace-header','.ai-workspace-right','.ai-workspace-close','.ai-analysis-card:visible']){
      await expect(panel.locator(selector).first()).toHaveCSS('background-color',surface);
    }
    await expect(panel.locator('.ai-workspace-title')).toHaveCSS('color',dark?'rgb(226, 226, 234)':'rgb(22, 40, 63)');
    await expect(panel.locator('.ai-workspace-period-btn.active')).toHaveCSS('color',dark?'rgb(17, 17, 17)':'rgb(255, 255, 255)');
    await expect(month).toHaveText('入力ページの集計　2026年2月');
    await expect(host.locator('#issYoy')).toHaveText('+100.0%');
    await expect(host.locator('#issRow')).toBeInViewport();
    const months=page.locator('#aiAnalysisMonthNav');
    const prev=months.getByRole('button',{name:'前月へ'}),next=months.getByRole('button',{name:'翌月へ'});
    await page.evaluate(()=>{
      const input=document.getElementById('sf_売上');
      input.value='987';
      input.dispatchEvent(new Event('input',{bubbles:true}));
    });
    page.once('dialog',dialog=>dialog.dismiss());
    await prev.click();
    await expect(month).toHaveText('入力ページの集計　2026年2月');
    await expect(page.locator('#sf_売上')).toHaveValue('987');
    page.once('dialog',dialog=>dialog.accept());
    await prev.click();
    await expect(month).toHaveText('入力ページの集計　2026年1月');
    await next.click();
    await expect(month).toHaveText('入力ページの集計　2026年2月');
    await selectPeriod('今週');
    await expect(host).toBeHidden();
    await selectPeriod('履歴');
    await expect(host).toBeHidden();
    await expect(page.locator('#aiHistoryToolbar')).toBeVisible();
    await expect(page.locator('#aiHistoryToolbar')).toHaveCSS('background-color',surface);
    await selectPeriod('今月');

    await page.locator('#nav3').click();
    await expect(page.locator('#kyakuChartCard')).toBeVisible();
    await expect(page.locator('#kyakuWdChart')).toBeVisible();
    await expect(host.locator('#issRow')).toBeHidden();
    await expect(host.locator('#ikyYoy')).toHaveText('+50.0%');
    await expect(host.locator('#ikyRow')).toBeVisible();
    const weekday=host.getByRole('table',{name:'曜日別平均',exact:true});
    await expect(weekday.getByRole('columnheader')).toHaveText(['項目','月','火','水','木','金','土','日']);
    const avg=weekday.locator('tbody tr').nth(0),counts=weekday.locator('tbody tr').nth(1);
    await expect(avg.locator('td').first()).toHaveText('200人');
    await expect(counts.locator('td').first()).toHaveText('2日');
    await expect(avg.locator('td').nth(1)).toHaveText('—');
    await selectPeriod('今週');await expect(weekday).toBeHidden();
    await selectPeriod('今月');await expect(weekday).toBeVisible();
    await page.locator('#storeSel').selectOption('fictionalAnalysisPeer');
    await expect(host.locator('#ikyYoy')).toHaveText('+10.0%');
    await expect(avg.locator('td').first()).toHaveText('500人');
    await expect(counts.locator('td').first()).toHaveText('1日');

    await prev.click();
    await expect(page.locator('#aiAnalysisPanel')).toHaveAttribute('aria-hidden','false');
    await expect(month).toHaveText('入力ページの集計　2026年1月');
    await expect(host.locator('#ikyYoy')).toHaveText('—');
    await expect(avg.locator('td').first()).toHaveText('—');
    await prev.click();
    await expect(month).toHaveText('入力ページの集計　2025年12月');
    await next.click();
    await next.click();
    await expect(month).toHaveText('入力ページの集計　2026年2月');
    await expect(host.locator('#ikyYoy')).toHaveText('+10.0%');
    await page.locator('#nav4').click();
    await expect(page.locator('#haikiChartCard')).toBeVisible();
    await expect(page.locator('#haikiWdChart')).toBeVisible();
    await expect(host.locator('#ikyRow')).toBeHidden();
    await expect(host.locator('#iwcRow')).toBeVisible();
    const donut=host.locator('#iwcDonut');
    await expect.poll(()=>donut.evaluate(canvas=>Chart.getChart(canvas)?.width??0)).toBeGreaterThan(0);
    const donutColors=()=>donut.evaluate(canvas=>{
      const chart=Chart.getChart(canvas),tooltip=chart.options.plugins.tooltip;
      return [chart.data.datasets[0].borderColor,tooltip.backgroundColor,tooltip.titleColor];
    });
    const darkDonut=['#2f2942','#3b324c','#e2e2ea'],lightDonut=['#fff','#fff','#111'];
    await expect.poll(donutColors).toEqual(dark?darkDonut:lightDonut);
    // Switch using the app's actual theme control while the analysis panel remains open.
    const toggle=page.locator('label.insight-theme-switch');
    await toggle.click();
    await expect(panel).toHaveCSS('background-color',dark?'rgb(244, 246, 248)':'rgb(37, 27, 38)');
    await expect.poll(donutColors).toEqual(dark?lightDonut:darkDonut);
    await toggle.click();
    await expect(panel).toHaveCSS('background-color',background);
    await expect.poll(donutColors).toEqual(dark?darkDonut:lightDonut);
    if(dark){
      await page.emulateMedia({media:'print'});
      await expect(panel).toHaveCSS('background-color','rgb(244, 246, 248)');
      await page.emulateMedia({media:'screen'});
    }
    const legend=host.locator('#iwcLegend');
    await expect(legend).toContainText('¥800');
    await expect(legend.locator('.donut-leg')).toHaveCount(8);
    for(const width of [1194,1600]){
      await page.setViewportSize({width,height:834});
      const dimensions=await host.locator('#iwcRow').evaluate(row=>{
        const bounds=row.getBoundingClientRect();
        const [breakdown,analysis]=[...row.children].map(card=>card.getBoundingClientRect());
        const donut=row.querySelector('.iwc-donut-wrap').getBoundingClientRect();
        const legend=row.querySelector('#iwcLegend');
        return {
          cardWidths:[breakdown.width,analysis.width],
          fullWidth:Math.abs(bounds.width-breakdown.width)<1&&Math.abs(bounds.width-analysis.width)<1,
          heights:[breakdown.height,analysis.height],
          gap:analysis.top-breakdown.bottom,
          donutWidth:donut.width,
          legendFits:legend.scrollHeight<=legend.clientHeight+1&&legend.scrollWidth<=legend.clientWidth+1
        };
      });
      expect(dimensions).toMatchObject({fullWidth:true,heights:[340,340],gap:16,legendFits:true});
      expect(dimensions.cardWidths[0]).toBeGreaterThan(480);
      expect(dimensions.donutWidth).toBeGreaterThanOrEqual(190);
    }
    await page.setViewportSize({width:1194,height:834});
    await host.getByRole('button',{name:'割合',exact:true}).click();
    await expect(legend.locator('.donut-val')).toHaveText(Array(8).fill('12.5%'));
    await host.getByRole('button',{name:'月末予測'}).click();
    await expect(host.locator('#iwcForecast')).toHaveAttribute('aria-hidden','false');
    await host.getByRole('button',{name:'カテゴリー・曜日別'}).click();
    await expect(host.locator('#iwcWeekdays')).toHaveAttribute('aria-hidden','false');
    const scrollSize=await host.evaluate(node=>{
      const scroll=node.closest('.ai-workspace-main-scroll');
      return {hasScroll:scroll.scrollHeight>scroll.clientHeight,horizontalOverflow:node.scrollWidth-node.clientWidth};
    });
    expect(scrollSize).toEqual({hasScroll:true,horizontalOverflow:0});
    await page.locator('#nav1').click();
    await expect(host).toBeHidden();
    const target=page.locator('#aiAnalysisTarget');
    await prev.click();
    await expect(target).toHaveText('分析対象：2026年1月');
    await expect(page.locator('#dashMonthBtns .active')).toHaveText('1月');
    await page.locator('#nav0').click();
    await next.click();
    await expect(target).toHaveText('分析対象：2026年2月');
    await expect(page.locator('#iqdDateInput')).toHaveValue(/^2026-02-/);
    await page.locator('#navSalesCount').click();
    await prev.click();
    await expect(target).toHaveText('分析対象：2026年1月');
    await expect(page.locator('#scPeriod')).toContainText('1月');
    await page.locator('#nav1').click();
    await expect(page.locator('#aiAnalysisQuestion')).toBeVisible();
    await page.locator('#aiAnalysisQuestion').fill('売上を確認したい');
    await page.getByRole('button',{name:'質問',exact:true}).click();
    await expect(page.locator('#aiAnalysisAnswer')).toBeVisible();
    for(const id of ['issRow','ikyRow','iwcRow'])await expect(page.locator('#'+id)).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}

test('分析AIはおにぎり以外を日別平均のみに切り替え、入力カードは便別のまま',async({page,browserName})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(2026,1,15,12));
  if(browserName==='webkit')await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');
  await page.waitForFunction(()=>window.InsightSalesCount&&window.InsightAIPageComments);

  await page.locator('#navSalesCount').click();
  await page.locator('#scCategory').selectOption('cat_sandwich');
  await page.evaluate(()=>{
    const api=InsightSalesCount,period=api.getPeriod();
    const prefix=period.year+'-'+String(period.month).padStart(2,'0');
    const shop=allStores.stores[allStores.current];
    shop.salesCounts[prefix+'-01']={cat_sandwich:{trips:[{delivery:0,sales:5},{delivery:12,sales:4},{delivery:3,sales:8}]}};
    shop.salesCounts[prefix+'-02']={cat_sandwich:{trips:[{delivery:100,sales:100},{delivery:null,sales:null},{delivery:0,sales:0}]}};
    api.reloadFromStore();
  });
  await page.locator('#aiAnalysisToggle').click();
  const summary=page.locator('#aiAnalysisSummary');
  await expect(summary.locator('table.ai-sales-daily-table')).toBeVisible();
  await expect(summary.locator('table.ai-sales-daily-table tbody tr')).toHaveCount(8);
  await expect(summary.locator('table.ai-sales-daily-table tbody tr').first().locator('td')).toHaveText(['15','17']);
  await expect(summary.locator('.sc-col-head')).toHaveCount(0);
  await expect(page.locator('#aiAnalysisChecks')).not.toContainText(/[123]便 納品/);
  await page.locator('.ai-workspace-close').click();
  await expect(page.locator('#scCalendar .sc-day:not(.empty)').first().locator('.sc-col-head')).toContainText('1便');
  await page.locator('#scCategory').selectOption('cat_onigiri');
  await page.locator('#aiAnalysisToggle').click();
  await expect(summary.locator('.ai-sales-count-overall .sc-day')).toHaveCount(1);
  await expect(summary.locator('table.ai-sales-daily-table')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('販売数入力の分析AI今週は過去の対象便変更による誤った需要増加を表示しない',async({page,browserName})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(2026,10,5,12));
  if(browserName==='webkit')await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');
  await page.waitForFunction(()=>window.InsightSalesCount&&window.InsightAIPageComments&&window.InsightTripHistoryResolver);
  await page.locator('#navSalesCount').click();
  await page.evaluate(()=>{
    const shop=allStores.stores[allStores.current];
    const category=allStores.salesCountManagement.categories.find(c=>c.id==='cat_noodles');
    const other=allStores.salesCountManagement.categories.find(c=>c.id==='cat_sandwich');
    category.activeTrips=[true,true,false];other.activeTrips=[true,true,false];
    for(let week=0;week<4;week++)for(let day=0;day<4;day++){
      const date=new Date(Date.UTC(2026,9,12+7*week+day)).toISOString().slice(0,10);
      const old=week!==3;
      const trips=(extra)=>[
        {delivery:30,sales:old?20:30+extra},
        {delivery:30,sales:30},
        {delivery:old?0:null,sales:old?10:null}
      ];
      shop.salesCounts[date]={cat_noodles:{trips:trips(0)},cat_sandwich:{trips:trips(6)}};
    }
    InsightSalesCount.reloadFromStore();
  });
  await page.locator('#scCategory').selectOption('cat_noodles');
  await page.locator('#aiAnalysisToggle').click();
  await page.locator('.ai-workspace-period-tabs').getByRole('button',{name:'今週',exact:true}).click();
  const summary=page.locator('#aiAnalysisSummary');
  await expect(summary).toContainText('サンドイッチ 需要増加候補');
  await expect(summary).toContainText('販売 +10.0%');
  await expect(summary).not.toContainText('麺類 需要増加候補');
  const totals=await page.evaluate(()=>{
    const review=InsightWeeklyReview.review('2026-11-05',allStores.current);
    return [review.current,review.previous].map(c=>c.salesCount.categories.find(x=>x.id==='cat_noodles').sales.total.average);
  });
  expect(totals).toEqual([60,60]);
  expect(errors).toEqual([]);
});
