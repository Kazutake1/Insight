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
