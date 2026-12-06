const {test,expect}=require('@playwright/test');
require('./helpers/verified-chart.cjs')(test);

for(const landscape of [false,true]){
test(`A4とJIS B5の${landscape?'横':'縦'}向きで異なるカテゴリーの各段が1ページに収まる`,async({page,browserName},testInfo)=>{
  if(browserName==='webkit')await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');
  await page.locator('#navSalesCount').waitFor();
  const names=['おにぎり','サンドイッチ','麺類','パン'];
  const fixtureNames=landscape?names:[...names,'デザート'];
  const columns=landscape?7:5;
  const cardCount=names.length*columns;
  await page.evaluate(({names,columns})=>{
    const ids=names.map((_,i)=>['cat_onigiri','cat_sandwich','cat_noodles','cat_fixture_bread','cat_fixture_dessert'][i]);
    allStores.salesCountManagement.categories=ids.map((id,i)=>({
      id,name:names[i],hidden:false,aliases:[],activeTrips:[true,true,true]
    }));
    store.name='見本店（架空）';
    store.salesCounts={};
    store.wasteCounts={};
    const weather=store.data['2026']['1月'];
    for(let day=1;day<=columns;day++){
      const date='2026-01-0'+day;
      Object.assign(weather[day-1],{weather:['快晴','雪','小雨'][(day-1)%3],tempMaxC:12,tempMinC:-11});
      const amountBase=450;
      store.salesCounts[date]=Object.fromEntries(ids.map((id,i)=>[
        id,{trips:[0,1,2].map(j=>({delivery:amountBase+day+i-j,sales:amountBase-3+day+i-j}))}
      ]));
      store.wasteCounts[date]=Object.fromEntries(ids.map(id=>[id,{trips:[0,3,2]}]));
    }
    return InsightStorage.writeSnapshot(allStores);
  },{names:fixtureNames,columns});
  await page.reload();
  await page.locator('#navSalesCount').click();
  await page.evaluate(()=>window.print=()=>{});
  await page.getByRole('button',{name:'カードを印刷'}).click();
  const dialog=page.getByRole('dialog',{name:'納品・販売・廃棄カード'});
  await dialog.getByLabel('開始日').fill('2026-01-01');
  await dialog.getByLabel('終了日').fill('2026-01-0'+columns);
  await dialog.getByRole('button',{name:'全選択',exact:true}).click();
  if(!landscape)await dialog.getByRole('checkbox',{name:'デザート',exact:true}).press('Space');
  await expect(dialog.getByRole('checkbox',{checked:true})).toHaveCount(names.length);
  for(const name of names)await expect(dialog.getByRole('checkbox',{name,exact:true})).toBeChecked();
  await expect(dialog.locator('.sc-print-preview .sc-day')).toHaveCount(cardCount);
  await expect(dialog.locator('.sc-print-preview .sc-sales-row').first()).toHaveCSS('background-color','rgb(237, 237, 237)');
  await page.evaluate(()=>{
    const original=Element.prototype.getBoundingClientRect;
    window.fixturePrintGeometry=[];
    Element.prototype.getBoundingClientRect=function(){
      const rect=original.call(this);
      if(this.matches('.sc-print-measure.sc-print-aligned .sc-print-page')){
        const sizes=selector=>[...this.querySelectorAll(selector)].slice(0,28).map(node=>{
          const box=original.call(node),css=getComputedStyle(node);
          return [box.width,box.height,css.marginBlockStart,css.marginBlockEnd,css.paddingBlockStart,css.paddingBlockEnd,css.fontSize,css.lineHeight];
        });
        window.fixturePrintGeometry.push({
          page:[rect.width,rect.height],headings:sizes('h2'),rows:sizes('.sc-print-row'),
          cards:sizes('.sc-day'),fields:sizes('.sc-trip'),meta:sizes('.sc-print-date-weather'),totals:sizes('.sc-totals'),
          totalBoxes:sizes('.sc-totals b'),totalValues:sizes('.sc-print-total-value')
        });
      }
      return rect;
    };
    window.fixtureRestorePrintGeometry=()=>{Element.prototype.getBoundingClientRect=original;};
  });
  await dialog.getByRole('button',{name:'印刷',exact:true}).click();
  {
    const sizes=await page.evaluate(()=>{
      window.fixtureRestorePrintGeometry();
      return window.fixturePrintGeometry;
    });
    await testInfo.attach('print-layout.json',{body:JSON.stringify(sizes),contentType:'application/json'});
    require('node:fs').writeFileSync(testInfo.outputPath('print-layout.json'),JSON.stringify(sizes));
  }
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
      (i===0?{card:9,category:7,row:4}:{card:8,category:7,row:4}):
      (i===0?{card:7,category:3.3*96/25.4,row:8}:{card:9,category:8,row:7});
    expect(layout.cardGap).toBe(expectedGaps.card);
    expect(layout.categoryGap).toBeCloseTo(expectedGaps.category,1);
    expect(layout.rowGap).toBe(expectedGaps.row);
    expect(layout.headingsClear).toBe(true);
    expect(layout.clip).toBe(false);
    expect(layout.bottom).toBeLessThan(height);
    if(browserName==='chromium'){
      const [mmWidth,mmHeight]=landscape?(i===0?[297,210]:[257,182]):(i===0?[210,297]:[182,257]);
      const pdf=await page.pdf({width:mmWidth+'mm',height:mmHeight+'mm',preferCSSPageSize:true});
      expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
      if(process.env.INSIGHT_PRINT_SAMPLE_DIR)require('node:fs').writeFileSync(
        process.env.INSIGHT_PRINT_SAMPLE_DIR+'/'+(i===0?'A4':'B5')+(landscape?'-landscape':'-portrait')+'.pdf',pdf);
    }
    {
      await expect(printPage.locator('.sc-print-date-weather')).toHaveCount(cardCount);
      await expect(printPage.locator('.sc-print-total-value')).toHaveCount(cardCount*3);
      await expect(printPage.locator('.sc-total-delivery .sc-print-total-value').first()).toHaveText('1350');
      await expect(printPage.locator('.sc-total-sales .sc-print-total-value').first()).toHaveText('1341');
      await expect(printPage.locator('.sc-total-waste .sc-print-total-value').first()).toHaveText('5');
      await expect(printPage.locator('.sc-print-date-weather .sc-day-num').first()).toHaveText('1/1 (木)');
      await expect(printPage.locator('.sc-print-date-weather .sc-history-low').first()).toHaveText('-11°');
      const sameGrid=await printPage.locator('.sc-day').evaluateAll(cards=>{
        const rect=e=>e.getBoundingClientRect(),mid=e=>{const r=rect(e);return (r.left+r.right)/2;};
        return cards.every(card=>{
          const head=card.querySelectorAll('.sc-col-head span');
          const rows=card.querySelectorAll('.sc-trip');
          const totals=[...card.querySelectorAll('.sc-totals b')];
          const columns=[...rows].map(row=>[...row.children].slice(1)).concat([totals]);
          const exact=columns.every(row=>row.every((cell,j)=>Math.abs(mid(cell)-mid(head[j]))<0.5));
          const level=totals.every(cell=>Math.abs(rect(cell).top-rect(totals[0]).top)<0.5);
          const sameSize=totals.every(cell=>getComputedStyle(cell).fontSize===getComputedStyle(totals[0]).fontSize);
          const valuesFit=totals.every(cell=>{
            const value=cell.querySelector('.sc-print-total-value'),range=document.createRange();
            range.selectNodeContents(value);
            return range.getClientRects().length===1&&range.getBoundingClientRect().width<=value.clientWidth+1&&rect(value).height===14;
          });
          const labels=[...card.querySelectorAll('.sc-print-label')].every(n=>getComputedStyle(n).fontSize===getComputedStyle(head[0]).fontSize);
          const date=rect(card.querySelector('.sc-print-date-weather .sc-day-title'));
          const weather=rect(card.querySelector('.sc-print-date-weather .sc-history-weather'));
          const sales=getComputedStyle(card.querySelector('.sc-sales-row')).backgroundColor;
          const totalSales=getComputedStyle(card.querySelector('.sc-total-sales')).backgroundColor;
          return exact&&level&&sameSize&&valuesFit&&labels&&date.right<=weather.left&&sales==='rgb(237, 237, 237)'&&totalSales===sales;
        });
      });
      expect(sameGrid).toBe(true);
    }
  }
  {
    await page.emulateMedia({media:'screen'});
    await dialog.getByLabel('開始日').fill('2025-12-31');
    await expect(dialog.locator('.sc-print-preview .sc-print-period')).toContainText('2025/12/31');
    await dialog.getByRole('button',{name:'印刷',exact:true}).click();
    await page.emulateMedia({media:'print'});
    await expect(visible).toHaveClass(/sc-print-cross-year/);
    await expect(visible.locator('.sc-day-num').first()).toContainText('2026/');
    await expect(visible.locator('.sc-day')).toHaveCount(cardCount);
  }
  if(!landscape){
    await page.emulateMedia({media:'screen'});
    await dialog.getByLabel('開始日').fill('2026-01-01');
    await dialog.getByRole('button',{name:'全選択',exact:true}).click();
    await expect(dialog.locator('.sc-print-preview .sc-day')).toHaveCount(25);
    await dialog.getByRole('button',{name:'印刷',exact:true}).click();
    await page.emulateMedia({media:'print'});
    const pages=visible.locator('.sc-print-page');
    await expect(pages).toHaveCount(2);
    await expect(pages.first().locator('h2')).toHaveText(names);
    await expect(pages.first().locator('.sc-day')).toHaveCount(20);
    await expect(pages.last().locator('h2')).toHaveText('デザート');
    await expect(pages.last().locator('.sc-day')).toHaveCount(5);
  }
});
}
