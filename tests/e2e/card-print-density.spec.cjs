const {test,expect}=require('@playwright/test');
require('./helpers/verified-chart.cjs')(test);

for(const landscape of [false,true]){
test(`A4とJIS B5の${landscape?'横':'縦'}向きで異なるカテゴリーの各段が1ページに収まる`,async({page,browserName})=>{
  if(browserName==='webkit')await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');
  await page.locator('#navSalesCount').waitFor();
  const names=landscape?['おにぎり','サンドイッチ','麺類','パン']:['おにぎり','サンドイッチ','麺類','パン','デザート'];
  const columns=landscape?7:5;
  const cardCount=names.length*columns;
  await page.evaluate(({names,columns})=>{
    const ids=names.map((_,i)=>['cat_onigiri','cat_sandwich','cat_noodles','cat_fixture_bread','cat_fixture_dessert'][i]);
    allStores.salesCountManagement.categories=ids.map((id,i)=>({
      id,name:names[i],hidden:false,aliases:[],activeTrips:[true,true,true]
    }));
    store.name='見本店（架空）';
    store.salesCounts={};
    for(let day=1;day<=columns;day++){
      const date='2026-01-0'+day;
      store.salesCounts[date]=Object.fromEntries(ids.map((id,i)=>[
        id,{trips:[0,1,2].map(j=>({delivery:15+day+i-j,sales:12+day+i-j}))}
      ]));
    }
    return InsightStorage.writeSnapshot(allStores);
  },{names,columns});
  await page.reload();
  await page.locator('#navSalesCount').click();
  await page.evaluate(()=>window.print=()=>{});
  await page.getByRole('button',{name:'カードを印刷'}).click();
  const dialog=page.getByRole('dialog',{name:'納品・販売・廃棄カード'});
  await dialog.getByLabel('開始日').fill('2026-01-01');
  await dialog.getByLabel('終了日').fill('2026-01-0'+columns);
  for(const name of names)await dialog.getByRole('checkbox',{name,exact:true}).check();
  await expect(dialog.locator('.sc-print-preview .sc-day')).toHaveCount(cardCount);
  await dialog.getByRole('button',{name:'印刷',exact:true}).click();
  const visible=page.locator('#scPrintSheet > .sc-print-sheet:visible');
  const formats=landscape?[{width:1039,height:711},{width:888,height:605}]:[{width:711,height:1039},{width:605,height:888}];
  for(const [i,{width,height}] of formats.entries()){
    await page.setViewportSize({width,height});
    await page.emulateMedia({media:'print'});
    const printPage=visible.locator('.sc-print-page');
    await expect(printPage).toHaveCount(1);
    await expect(printPage.locator('.sc-print-store')).toHaveText('見本店（架空）');
    await expect(printPage.locator('.sc-print-period')).toHaveText('2026/01/01 ～ 2026/01/0'+columns);
    await expect(printPage.locator('h2')).toHaveText(names);
    await expect(printPage.locator('.sc-print-row')).toHaveCount(names.length);
    await expect(printPage.locator('.sc-day')).toHaveCount(cardCount);
    const layout=await printPage.evaluate(node=>({
      bottom:node.getBoundingClientRect().bottom,
      perRow:[...node.querySelectorAll('.sc-print-row')].map(row=>row.children.length),
      headingsClear:[...node.querySelectorAll('.sc-print-start')].every(group=>
        group.querySelector('h2').getBoundingClientRect().bottom<=
        group.querySelector('.sc-print-row').getBoundingClientRect().top),
      categoryGap:parseFloat(getComputedStyle(node.querySelectorAll('.sc-print-category')[1]).marginTop),
      rowGap:parseFloat(getComputedStyle(node.querySelector('.sc-print-row')).marginTop),
      cardGap:parseFloat(getComputedStyle(node.querySelector('.sc-print-row')).columnGap),
      clip:[...node.querySelectorAll('.sc-day,.sc-print-value')].some(card=>
        card.scrollWidth>card.clientWidth+1||card.scrollHeight>card.clientHeight+1)
    }));
    expect(layout.perRow).toEqual(names.map(()=>columns));
    const expectedGaps=landscape?
      (i===0?{card:9,category:3*96/25.4,row:7}:{card:8,category:4,row:5}):
      (i===0?{card:7,category:3.3*96/25.4,row:8}:{card:9,category:8,row:7});
    expect(layout.cardGap).toBe(expectedGaps.card);
    expect(layout.categoryGap).toBeCloseTo(expectedGaps.category,1);
    expect(layout.rowGap).toBe(expectedGaps.row);
    expect(layout.headingsClear).toBe(true);
    expect(layout.clip).toBe(false);
    expect(layout.bottom).toBeLessThan(height);
  }
});
}
