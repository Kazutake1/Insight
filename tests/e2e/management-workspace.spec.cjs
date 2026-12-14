const {test,expect}=require('@playwright/test');
require('./helpers/verified-chart.cjs')(test);

test('FICTIONAL management workspace uses committed data and follows the selected store',async({page,browserName})=>{
  await page.setViewportSize({width:1194,height:834});
  await page.clock.setFixedTime(new Date('2026-05-15T03:00:00Z'));
  if(browserName==='webkit')await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{async writeText(text){
      if(window.rejectManagementClipboard)throw Error('fixture blocked');
      window.copiedManagementText=text;
    }}});
  });
  await page.goto('/Index.html');
  await page.waitForFunction(()=>window.InsightManagementWorkspace&&document.getElementById('aiManagementWorkspace'));
  await page.evaluate(()=>{
    store.years=['2025','2026'];
    store.data={'2025':blankYearData('2025'),'2026':blankYearData('2026')};
    store.haikibudget={total:10000,cats:{}};
    for(const month of ['2月','3月','4月','5月']){
      for(const row of store.data['2026'][month]){
        row.売上=100;row.客数=200;row.廃棄金額=1500;
        row.weather=row.d%2===0?'晴':'雨';
      }
    }
    // A separate committed store and a differing unsaved live value.
    const peer=structuredClone(store);peer.name='架空店舗B';
    peer.haikibudget.total=1000; // 31,000円 per May; waste projects to 46,500円.
    for(const month of ['2月','3月','4月','5月']){
      for(const row of peer.data['2026'][month])row.売上=80;
    }
    allStores.stores.fictionalManagementPeer=peer;
    InsightStorage.persistCurrent(allStores);
    renderStoreSel();
    store.data['2026']['5月'][0].売上=999;
    window.managementBefore=localStorage.getItem('insight_v11');
  });
  await page.locator('#aiAnalysisToggle').click();
  const card=page.locator('#aiManagementWorkspace');
  const analyze=card.getByRole('button',{name:'保存済みデータを分析'});
  await expect(card.getByRole('heading',{name:'経営の傾向・見通し'})).toBeVisible();
  await expect(card.getByText(/選択中の店舗の保存済み実績/)).toBeVisible();
  await analyze.click();
  await expect(card.locator('.imw-status')).toHaveText('分析を更新しました。');
  await expect(card.locator('.imw-status')).toBeVisible();
  await expect(card.getByText(/曜日別の参考見込みです/)).toBeVisible();
  const sales=card.locator('[data-metric="salesYen"]');
  await expect(card.locator('.imw-metric')).toHaveCount(3);
  await expect(sales.locator('dt')).toHaveText('売上');
  await expect(sales.locator('.imw-metric-value')).toHaveText('3,100,000円');
  const comparison=card.getByText('晴系と雨系の比較（1日平均）',{exact:true});
  const comparisonDetails=comparison.locator('..');
  await expect(comparisonDetails).not.toHaveAttribute('open','');
  await comparison.click();
  await expect(comparisonDetails).toHaveAttribute('open','');
  await comparison.click();
  await expect(comparisonDetails).not.toHaveAttribute('open','');
  await page.setViewportSize({width:768,height:834});
  await expect(sales.locator('.imw-metric-value')).toBeVisible();
  expect(await card.locator('.imw-metric').evaluateAll(items=>items.every(e=>e.scrollWidth<=e.clientWidth+1))).toBe(true);
  await page.setViewportSize({width:1194,height:834});
  // 10,000円 per day is a 310,000円 May budget, so 46,500円 is not an overrun.
  await expect(card.locator('[data-metric="wasteYen"] .imw-metric-value')).toHaveText('46,500円');
  await expect(card.locator('.imw-notice')).toHaveCount(0);
  await expect(card.getByText(/3,999,000円/)).toHaveCount(0);
  const copy=card.getByRole('button',{name:'Chat用の集計をコピー'});
  const copyState=card.getByRole('status',{name:'コピー状況'});
  await copy.click();
  await expect(copyState).toHaveText('コピーしました。Chatに貼り付けられます。');
  expect(await page.evaluate(()=>window.copiedManagementText)).toBe([
    '廃棄の月末見通し（Insight）','対象月：2026-05','実績の締め日：2026-05-14',
    '予算：100％','月末見込み：15.0％','参考幅：15.0％〜15.0％',
    '参考幅は曜日別の実績に基づく目安で、確率ではありません。',
  ].join('\n'));
  await page.setViewportSize({width:768,height:834});
  expect(await copy.evaluate(e=>e.getBoundingClientRect().height>=44&&e.parentElement.scrollWidth<=e.parentElement.clientWidth+1)).toBe(true);
  await page.setViewportSize({width:1194,height:834});
  const unchanged=await page.evaluate(()=>localStorage.getItem('insight_v11')===window.managementBefore);
  expect(unchanged).toBe(true);

  await page.locator('#storeSel').selectOption('fictionalManagementPeer');
  await expect(card.getByText(/3,100,000円/)).toHaveCount(0);
  await expect(copy).toHaveCount(0);
  await analyze.click();
  const peerSalesValue=sales.locator('.imw-metric-value');
  await expect(peerSalesValue).toBeVisible();
  await expect(peerSalesValue).toHaveText('2,480,000円');
  await expect(card.getByText(/廃棄予算超過のおそれ/)).toBeVisible();
  await expect(card.locator('.imw-notice')).toContainText('31,000円');
  await page.evaluate(()=>{window.rejectManagementClipboard=true});
  await copy.click();
  const manual=card.getByRole('textbox',{name:'手動でコピーするChat用集計'});
  await expect(manual).toBeVisible();
  await expect(manual).toBeFocused();
  await expect(manual).toHaveValue(/月末見込み：150\.0％/);
  const fallback=await manual.inputValue();
  expect(fallback).not.toMatch(/架空店舗B|fictionalManagementPeer|31,000|46,500|2,480,000/);
  expect(await card.locator('.imw-notice').evaluate(n=>Boolean(n.compareDocumentPosition(
    n.parentElement.querySelector('.imw-metrics')) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  const status=card.locator('.imw-status');
  await page.evaluate(()=>{
    const snapshotUnavailable=()=>({status:'unavailableSnapshot'});
    window.originalAnalysis={
      InsightManagementOutlook,InsightKpiConditionComparison,InsightCategoryConditionComparison,
      InsightTrendDiscovery,InsightTrendReliability
    };
    window.InsightKpiConditionComparison={...InsightKpiConditionComparison,compare:snapshotUnavailable};
  });
  await analyze.click();
  await expect(status).toContainText('一部の分析ができませんでした');
  await expect(peerSalesValue).toHaveText('2,480,000円');
  await expect(comparisonDetails).toContainText('売上：分析できませんでした');

  await page.evaluate(()=>{
    const unavailable=()=>({status:'unavailableSnapshot'});
    window.InsightManagementOutlook={project:unavailable};
    window.InsightCategoryConditionComparison={compare:unavailable};
    window.InsightTrendDiscovery={discover:unavailable};
    window.InsightTrendReliability={evaluate:unavailable};
  });
  await analyze.click();
  await expect(status).toHaveText('分析できませんでした。もう一度お試しください。');
  await expect(card.locator('.imw-metric')).toHaveCount(0);
  await expect(copy).toHaveCount(0);
  await expect(analyze).toBeEnabled();

  await page.evaluate(()=>{
    Object.assign(window,window.originalAnalysis);
    const missing={status:'insufficientData',reason:'tooEarlyInMonth'};
    window.InsightManagementOutlook={project:()=>({status:'evaluated',stores:[{
      metrics:{salesYen:missing,customers:missing,wasteYen:missing}
    }]})};
  });
  await analyze.click();
  await expect(status).toHaveText('分析を更新しました。');
  await expect(card.locator('.imw-metric-value')).toHaveText(Array(3).fill('データ不足'));

  // A failed forecast must not be mistaken for missing input.
  await page.evaluate(()=>{
    window.InsightManagementOutlook={project(){throw Error('fixture');}};
    window.InsightKpiConditionComparison={...window.originalAnalysis.InsightKpiConditionComparison,
      compare:()=>({status:'descriptive',stores:[{metrics:{salesYen:{
        status:'descriptive',difference:1234,counts:{baseline:{matched:4},target:{matched:5}}
      }}}]})};
  });
  await analyze.click();
  await expect(card.locator('.imw-status')).toContainText('一部の分析ができませんでした');
  await expect(card.locator('.imw-metric-value')).toHaveText(Array(3).fill('分析できませんでした'));
  await expect(copy).toHaveCount(0);
  await expect(comparisonDetails).toContainText('売上：+1,234円');
  await page.evaluate(()=>Object.assign(window,window.originalAnalysis));
  await analyze.click();
  await expect(status).toHaveText('分析を更新しました。');
  await expect(peerSalesValue).toHaveText('2,480,000円');
  await expect(copy).toBeVisible();
  await page.locator('.ai-workspace-close').click();
  await expect(card.locator('.imw-metric')).toHaveCount(0);
  await expect(manual).toHaveCount(0);
  await expect(card.locator('.imw-status')).toBeEmpty();
});

test('Chart loading failure allows manual retry without starting the app prematurely',async({page,browserName})=>{
  // Stage the first document with an unavailable Chart.js URL, then serve the original on reload.
  let firstNavigation=true;
  await page.route('**/Index.html',async route=>{
    if(!firstNavigation&&browserName!=='webkit')return route.continue();
    const response=await route.fetch();
    let body=await response.text();
    if(browserName==='webkit')body=body.replace(/;?\s*upgrade-insecure-requests/g,'');
    if(firstNavigation){
      firstNavigation=false;
      const chartPath='./vendor/chartjs-4.4.1/chart.umd.min.js';
      expect(body).toContain(chartPath);
      body=body.replace(chartPath,'./vendor/chartjs-4.4.1/unavailable-chart.test.js');
    }
    await route.fulfill({response,body});
  });
  await page.goto('/Index.html');
  const retry=page.getByRole('button',{name:'再読み込み',exact:true});
  await expect(retry).toBeVisible();
  await expect(page.locator('#aiManagementWorkspace')).toHaveCount(0);
  await retry.click();
  await expect(page.locator('#aiManagementWorkspace')).toHaveCount(1);
  await expect(retry).toHaveCount(0);
});
