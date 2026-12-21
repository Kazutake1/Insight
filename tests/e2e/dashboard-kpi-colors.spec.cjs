const {test,expect}=require('@playwright/test');
require('./helpers/verified-chart.cjs')(test);

for(const dark of [false,true]){
  test(`ダッシュボードの通常数値は客単価・廃棄率と同じ色（${dark?'ダーク':'ライト'}）`,async({page,browserName})=>{
    await page.setViewportSize({width:1194,height:834});
    await page.clock.setFixedTime(new Date(2026,11,21,12));
    await page.addInitScript(value=>localStorage.setItem('insight_dark',value?'1':'0'),dark);
    if(browserName==='webkit')await page.route('**/Index.html*',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
    });
    await page.goto('/Index.html');
    await page.waitForFunction(()=>window.InsightDashboardKPISync&&window.InsightDarkTheme);
    await page.locator('#nav1').click();
    await page.evaluate(()=>{
      store.years=['2025','2026'];
      store.data={'2025':blankYearData('2025'),'2026':blankYearData('2026')};
      Object.assign(store.data['2025']['11月'][0],{売上:100,客数:100,買上点数:200,廃棄金額:1000});
      Object.assign(store.data['2026']['11月'][0],{売上:125,客数:125,買上点数:250,廃棄金額:1250});
      baseYear='2026';cmpYear='2025';selMonth='11月';
      refreshDash();
    });
    const row=page.locator('#pageDash #kpiRow');
    const ink=dark?'rgb(226, 226, 234)':'rgb(26, 26, 26)';
    for(const label of ['客単価','廃棄率','人件費','粗利率']){
      const value=row.locator('.kpi-card').filter({has:page.locator('.kpi-label',{hasText:label})}).locator('.kpi-value');
      await expect(value).toHaveCSS('color',ink);
    }
    for(const key of ['売上','客数','買上点数','廃棄金額']){
      const card=row.locator(`.kpi-card[data-key="${key}"]`);
      await expect(card.locator('.kpi-badge')).toHaveText('▲ +25.0%');
      await expect(card.locator('.kpi-value')).toHaveClass(/insight-kpi-value-normal/);
      await expect(card.locator('.kpi-value')).toHaveCSS('color',ink);
    }
    await page.evaluate(()=>{store.data['2026']['11月'][0].売上=75;refreshDash();});
    const sales=row.locator('.kpi-card[data-key="売上"]');
    await expect(sales.locator('.kpi-badge')).toHaveText('▼ -25.0%');
    await expect(sales.locator('.kpi-value')).toHaveCSS('color','rgb(220, 38, 38)');
    await page.evaluate(()=>{cmpYear=null;refreshDash();});
    await expect(sales.locator('.kpi-badge')).toHaveCount(0);
    await expect(sales.locator('.kpi-value')).toHaveCSS('color',ink);
  });
}
