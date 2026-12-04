const {test,expect}=require('@playwright/test');
require('./helpers/verified-chart.cjs')(test);

test('A4とJIS B5横向きで見出しの異なる4段28枚が1ページに収まる',async({page,browserName})=>{
  if(browserName==='webkit')await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');
  await page.locator('#navSalesCount').waitFor();
  const names=['おにぎり','サンドイッチ','麺類','パン'];
  await page.evaluate(names=>{
    const ids=['cat_onigiri','cat_sandwich','cat_noodles','cat_fixture_bread'];
    allStores.salesCountManagement.categories=ids.map((id,i)=>({
      id,name:names[i],hidden:false,aliases:[],activeTrips:[true,true,true]
    }));
    store.name='見本店（架空）';
    store.salesCounts={};
    for(let day=1;day<=7;day++){
      const date='2026-01-0'+day;
      store.salesCounts[date]=Object.fromEntries(ids.map((id,i)=>[
        id,{trips:[0,1,2].map(j=>({delivery:15+day+i-j,sales:12+day+i-j}))}
      ]));
    }
    return InsightStorage.writeSnapshot(allStores);
  },names);
  await page.reload();
  await page.locator('#navSalesCount').click();
  await page.evaluate(()=>window.print=()=>{});
  await page.getByRole('button',{name:'カードを印刷'}).click();
  const dialog=page.getByRole('dialog',{name:'納品・販売・廃棄カード'});
  await dialog.getByLabel('開始日').fill('2026-01-01');
  await dialog.getByLabel('終了日').fill('2026-01-07');
  for(const name of names)await dialog.getByRole('checkbox',{name,exact:true}).check();
  await expect(dialog.locator('.sc-print-preview .sc-day')).toHaveCount(28);
  await dialog.getByRole('button',{name:'印刷',exact:true}).click();
  const visible=page.locator('#scPrintSheet > .sc-print-sheet:visible');
  for(const {width,height} of [{width:1047,height:718},{width:896,height:612}]){
    await page.setViewportSize({width,height});
    await page.emulateMedia({media:'print'});
    const printPage=visible.locator('.sc-print-page');
    await expect(printPage).toHaveCount(1);
    await expect(printPage.locator('.sc-print-store')).toHaveText('見本店（架空）');
    await expect(printPage.locator('.sc-print-period')).toHaveText('2026/01/01 ～ 2026/01/07');
    await expect(printPage.locator('h2')).toHaveText(names);
    await expect(printPage.locator('.sc-print-row')).toHaveCount(4);
    await expect(printPage.locator('.sc-day')).toHaveCount(28);
    const layout=await printPage.evaluate(node=>({
      bottom:node.getBoundingClientRect().bottom,
      perRow:[...node.querySelectorAll('.sc-print-row')].map(row=>row.children.length),
      headingsClear:[...node.querySelectorAll('.sc-print-start')].every(group=>
        group.querySelector('h2').getBoundingClientRect().bottom<=
        group.querySelector('.sc-print-row').getBoundingClientRect().top),
      clip:[...node.querySelectorAll('.sc-day,.sc-print-value')].some(card=>
        card.scrollWidth>card.clientWidth+1||card.scrollHeight>card.clientHeight+1)
    }));
    expect(layout.perRow).toEqual([7,7,7,7]);
    expect(layout.headingsClear).toBe(true);
    expect(layout.clip).toBe(false);
    expect(layout.bottom).toBeLessThan(height);
  }
});
