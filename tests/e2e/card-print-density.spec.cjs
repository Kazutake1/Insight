const {test,expect}=require('@playwright/test');
require('./helpers/verified-chart.cjs')(test);

for(const {landscape,stress,five,fill} of [{landscape:false,stress:false},{landscape:false,stress:true,fill:true},{landscape:true,stress:false},{landscape:true,stress:true},{landscape:true,stress:true,five:true}]){
test(`A4とJIS B5の${landscape?'横':'縦'}向きで異なるカテゴリーの各段が1ページに収まる${fill?'（A4の印刷可能範囲まで均等に拡張）':five?'（B5の5カテゴリー・短い印刷範囲）':stress?'（長い店名と5桁の合計）':''}`,async({page,browserName},testInfo)=>{
  if(browserName==='webkit')await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');
  await page.locator('#navSalesCount').waitFor();
  const names=landscape&&!five?['おにぎり','サンドイッチ','麺類','パン']:['おにぎり','サンドイッチ','麺類','パン','デザート'];
  const columns=landscape?7:5;
  const cardCount=names.length*columns;
  const storeName=landscape?'見本店（架空）'+'長い店名と支店名を表示'.repeat(7):'見本店（架空）'+'店舗名の文字数が長いケース'.repeat(4);
  await page.evaluate(({names,columns,storeName,stress})=>{
    const ids=names.map((_,i)=>['cat_onigiri','cat_sandwich','cat_noodles','cat_fixture_bread','cat_fixture_dessert'][i]);
    allStores.salesCountManagement.categories=ids.map((id,i)=>({
      id,name:names[i],hidden:false,aliases:[],activeTrips:[true,true,true]
    }));
    store.name=storeName;
    store.salesCounts={};
    store.wasteCounts={};
    const weather=store.data['2026']['11月'];
    for(let day=1;day<=columns;day++){
      const date='2026-11-'+(20+day);
      Object.assign(weather[19+day],{weather:['快晴','雪','小雨'][(day-1)%3],tempMaxC:-12,tempMinC:-21});
      const amountBase=stress?4500:450;
      store.salesCounts[date]=Object.fromEntries(ids.map((id,i)=>[
        id,{trips:[0,1,2].map(j=>({delivery:amountBase+day+i-j,sales:amountBase-3+day+i-j}))}
      ]));
      store.wasteCounts[date]=Object.fromEntries(ids.map(id=>[id,{trips:[0,3,2]}]));
    }
    return InsightStorage.writeSnapshot(allStores);
  },{names,columns,storeName,stress});
  await page.reload();
  await page.locator('#navSalesCount').click();
  await page.evaluate(()=>window.print=()=>{});
  await page.getByRole('button',{name:'カードを印刷'}).click();
  const dialog=page.getByRole('dialog',{name:'納品・販売・廃棄カード'});
  await dialog.getByLabel('開始日').fill('2026-11-21');
  await dialog.getByLabel('終了日').fill('2026-11-'+(20+columns));
  await dialog.getByRole('button',{name:'全選択',exact:true}).click();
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
  if(fill)await page.evaluate(()=>{
    // Reproduce a compact portrait measurement that breaks at four rows
    // (as observed with the CI WebKit font metrics). A4 must not inherit it.
    const css=[...document.styleSheets].find(s=>s.href?.includes('/insight_payload_core_v1.css?'));
    css.insertRule('.sc-print-measure:not(.sc-print-landscape):not(.sc-print-a4-portrait) .sc-day{min-height:160px!important}',css.cssRules.length);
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
  if(fill){
    await expect(page.locator('#scPrintSheet>.sc-print-sheet:not(.sc-print-landscape):not(.sc-print-a4-portrait) .sc-print-page')).toHaveCount(2);
    if(browserName==='chromium')await page.evaluate(()=>{
      document.querySelectorAll('#scPrintSheet>.sc-print-a4-portrait .sc-day').forEach((card,i)=>{
        const anchor=document.createElement('a'),date=card.querySelector('.sc-day-num');
        anchor.href='https://example.invalid/insight-a4/card-'+i;
        anchor.style.cssText='color:inherit;text-decoration:none';
        anchor.append(...date.childNodes);
        date.append(anchor);
      });
    });
    for(const [block,inline] of [[11,11],[17,17],[20,20],[15,22],[26,12]]){
      const width=Math.round((210-inline*2)*96/25.4),height=Math.round((297-block*2)*96/25.4);
      await page.setViewportSize({width,height});
      await page.emulateMedia({media:'print'});
      const printPage=visible.locator('.sc-print-page');
      await expect(visible).toHaveClass(/sc-print-a4-portrait/);
      await expect(printPage).toHaveCount(1);
      await expect(printPage.locator('h2')).toHaveText(names);
      await expect(printPage.locator('.sc-day')).toHaveCount(25);
      const fit=await printPage.evaluate(node=>{
        const box=el=>el.getBoundingClientRect();
        return {
          last:[...node.querySelectorAll('.sc-print-row')].at(-1).getBoundingClientRect().bottom,
          rows:[...node.querySelectorAll('.sc-print-row')].map(row=>row.children.length),
          shortestDateWeather:Math.min(...[...node.querySelectorAll('.sc-print-date-weather')].map(el=>box(el).height)),
          clip:[...node.querySelectorAll('.sc-day')].flatMap((card,index)=>
            [card,...card.children].filter(child=>box(child).bottom>box(card).bottom+1||
              child.scrollWidth>child.clientWidth+1||child.scrollHeight>child.clientHeight+1)
              .map(child=>({index,kind:child.className,width:child.clientWidth,scrollWidth:child.scrollWidth,
                height:child.clientHeight,scrollHeight:child.scrollHeight,excessBottom:box(child).bottom-box(card).bottom})))
        };
      });
      expect(fit.rows).toEqual([5,5,5,5,5]);
      expect(fit.shortestDateWeather).toBeGreaterThanOrEqual(30);
      expect(fit.clip,JSON.stringify({block,inline,fit})).toEqual([]);
      expect(height-fit.last).toBeGreaterThan(7);
      expect(height-fit.last).toBeLessThan(21);
      if(browserName==='chromium'){
        const rule=await page.evaluate(({block,inline})=>{
          const css=[...document.styleSheets].find(s=>s.href?.includes('/insight_payload_core_v1.css?'));
          return css.insertRule('@page insightSalesCards{size:auto;margin:'+block+'mm '+inline+'mm}',css.cssRules.length);
        },{block,inline});
        try{
          const pdf=await page.pdf({width:'210mm',height:'297mm',preferCSSPageSize:true,printBackground:true});
          const bytes=pdf.toString('latin1');
          expect(bytes.match(/\/Type\s*\/Page\b/g),`A4 portrait margins ${block}/${inline}`).toHaveLength(1);
          expect([...new Set([...bytes.matchAll(/example\.invalid\/insight-a4\/card-(\d+)/g)].map(m=>Number(m[1])))].sort((a,b)=>a-b))
            .toEqual(Array.from({length:25},(_,i)=>i));
          if(process.env.INSIGHT_PRINT_SAMPLE_DIR)require('node:fs').writeFileSync(
            process.env.INSIGHT_PRINT_SAMPLE_DIR+`/A4-portrait-fill-${block}-${inline}.pdf`,pdf);
        }finally{
          await page.evaluate(i=>[...document.styleSheets].find(s=>s.href?.includes('/insight_payload_core_v1.css?')).deleteRule(i),rule);
        }
      }
    }
    return;
  }
  if(five){
    const cases=[
      {name:'ISO B5',mm:[250,176],block:20,inline:20},
      {name:'ISO B5',mm:[250,176],block:24,inline:24},
      {name:'JIS B5',mm:[257,182],block:24,inline:24},
      {name:'JIS B5',mm:[257,182],block:30,inline:11}
    ];
    for(const {name,mm,block,inline} of cases){
      const width=Math.round((mm[0]-inline*2)*96/25.4),height=Math.round((mm[1]-block*2)*96/25.4);
      await page.setViewportSize({width,height});
      await page.emulateMedia({media:'print'});
      await expect(visible).toHaveCount(1);
      await expect(visible).toHaveClass(/sc-print-landscape/);
      const pages=visible.locator('.sc-print-page');
      await expect(pages).toHaveCount(2);
      await expect(pages.first().locator('h2')).toHaveText(names.slice(0,4));
      await expect(pages.last().locator('h2')).toHaveText(names.slice(4));
      await expect(pages.first().locator('.sc-print-row')).toHaveCount(4);
      await expect(pages.first().locator('.sc-day')).toHaveCount(28);
      await expect(pages.last().locator('.sc-print-row')).toHaveCount(1);
      await expect(pages.last().locator('.sc-day')).toHaveCount(7);
      const layout=await pages.evaluateAll(nodes=>nodes.map(node=>{
        const box=node.getBoundingClientRect();
        return {height:box.height,overlap:[...node.querySelectorAll('.sc-day')].some(card=>{
          const meta=card.querySelector('.sc-print-date-weather');
          const date=meta.querySelector('.sc-day-title').getBoundingClientRect();
          const weather=meta.querySelector('.sc-history-weather').getBoundingClientRect();
          const bounds=meta.getBoundingClientRect();
          const fits=[...card.querySelectorAll('.sc-print-total-value')].every(value=>{
            const range=document.createRange();range.selectNodeContents(value);
            const b=value.getBoundingClientRect();
            return [...range.getClientRects()].every(r=>r.left>=b.left-0.75&&r.right<=b.right+0.75);
          });
          return ((date.right>weather.left+0.75&&date.bottom>weather.top+0.75)
            || weather.right>bounds.right+0.75 || !fits);
        })};
      }));
      for(const pageLayout of layout){
        expect(pageLayout.height,`${name} margins ${block}/${inline}: ${JSON.stringify(layout)}`).toBeLessThan(height);
        expect(pageLayout.overlap,`${name} margins ${block}/${inline}`).toBe(false);
      }
      if(browserName==='chromium'){
        const rule=await visible.evaluate((sheet,[block,inline])=>{
          const style=[...document.styleSheets].find(css=>css.href?.includes('/insight_payload_core_v1.css?'));
          [...sheet.querySelectorAll('.sc-print-start')].forEach((group,index)=>{
            for(const [selector,label] of [['h2','title'],['.sc-print-row .sc-day:first-child .sc-day-num','first'],['.sc-print-row .sc-day:last-child .sc-print-total-value','last']]){
              const target=group.querySelector(selector);
              if(target.firstElementChild?.tagName==='A')continue;
              const a=document.createElement('a');
              a.href='https://example.invalid/insight-b5/'+index+'-'+label;
              a.append(...target.childNodes);target.append(a);
            }
          });
          return style.insertRule('@page insightSalesCards{size:auto;margin:'+block+'mm '+inline+'mm}',style.cssRules.length);
        },[block,inline]);
        try{
          const pdf=await page.pdf({width:mm[0]+'mm',height:mm[1]+'mm',preferCSSPageSize:true});
          const objects=new Map([...pdf.toString('latin1').matchAll(/\b(\d+) 0 obj\s+([\s\S]*?)\s+endobj/g)].map(m=>[m[1],m[2]]));
          const physical=[...objects.values()].filter(obj=>/\/Type\s*\/Page\b/.test(obj));
          expect(physical,`${name} margins ${block}/${inline}`).toHaveLength(2);
          const markers=physical.map(obj=>new Set([...(obj.match(/\/Annots\s*\[([^\]]*)\]/)?.[1]??'').matchAll(/(\d+) 0 R/g)]
            .map(m=>objects.get(m[1])?.match(/example\.invalid\/insight-b5\/(\d+-(?:title|first|last))/)?.[1]).filter(Boolean)));
          const expected=[0,1,2,3,4].map(i=>['title','first','last'].map(key=>i+'-'+key));
          expect([...markers[0]].sort()).toEqual(expected.slice(0,4).flat().sort());
          expect([...markers[1]].sort()).toEqual(expected[4].sort());
        }finally{
          await page.evaluate(index=>[...document.styleSheets].find(css=>css.href?.includes('/insight_payload_core_v1.css?')).deleteRule(index),rule);
        }
      }
    }
    return;
  }

  const formats=landscape
    ? [{width:1039,height:711,mm:[297,210]},{width:888,height:605,mm:[257,182]},
       {width:862,height:582,mm:[250,176]},{width:824,height:575,mm:[257,182],constrained:true}]
    : [{width:711,height:1039,mm:[210,297]},{width:605,height:888,mm:[182,257]},
       {width:582,height:862,mm:[176,250]},{width:532,height:854,mm:[182,257],constrained:true}];
  for(const [i,{width,height,mm,constrained}] of formats.entries()){
    await page.setViewportSize({width,height});
    await page.emulateMedia({media:'print'});
    const printPage=visible.locator('.sc-print-page');
    await expect(printPage).toHaveCount(1);
    if(landscape&&i===0){
      await expect(visible).toHaveClass(/sc-print-landscape-a4/);
      // An A4 job must not inherit B5's fit or break decisions.
      await expect(printPage).not.toHaveClass(/sc-print-fit-/);
    }
    await expect(printPage.locator('.sc-print-store')).toHaveText(storeName);
    await expect(printPage.locator('.sc-print-period')).toHaveText('2026/11/21 ～ 2026/11/'+(20+columns));
    await expect(printPage.locator('h2')).toHaveText(names);
    await expect(printPage.locator('.sc-print-row')).toHaveCount(names.length);
    await expect(printPage.locator('.sc-day')).toHaveCount(cardCount);
    const layout=await printPage.evaluate(node=>({
      bottom:node.getBoundingClientRect().bottom,
      rows:[...node.querySelectorAll('.sc-print-row')].map(row=>row.getBoundingClientRect().height),
      card:[...node.querySelector('.sc-day').children].map(child=>[child.className,child.getBoundingClientRect().width,child.getBoundingClientRect().height]),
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
      (i===0?{card:9,category:7,row:4}:{card:8,category:3,row:3}):
      (i===0?{card:7,category:3.3*96/25.4,row:2}:constrained?{card:7,category:4,row:5}:{card:9,category:8,row:7});
    expect(layout.cardGap).toBeCloseTo(expectedGaps.card,1);
    expect(layout.categoryGap).toBeCloseTo(expectedGaps.category,1);
    expect(layout.rowGap).toBeCloseTo(expectedGaps.row,1);
    expect(layout.headingsClear).toBe(true);
    expect(layout.clip).toBe(false);
    expect(layout.bottom,JSON.stringify(layout)).toBeLessThan(height);
    if(!landscape&&i===0){
      expect(layout.bottom).toBeGreaterThan(1020);
      expect(layout.bottom).toBeLessThan(1033);
    }
    if(browserName==='chromium'&&!constrained){
      const [mmWidth,mmHeight]=mm;
      const pdf=await page.pdf({width:mmWidth+'mm',height:mmHeight+'mm',preferCSSPageSize:true});
      expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
      if(process.env.INSIGHT_PRINT_SAMPLE_DIR)require('node:fs').writeFileSync(
        process.env.INSIGHT_PRINT_SAMPLE_DIR+'/'+(i===0?'A4':i===1?'B5-JIS':'B5-ISO')+(landscape?'-landscape':'-portrait')+(stress?'-stress':'')+'.pdf',pdf);
      if(i===1||(stress&&i===0)){
        const assertPDFRows=async margin=>{
          const output=await page.pdf({width:mmWidth+'mm',height:mmHeight+'mm',preferCSSPageSize:true});
          expect(output.toString('latin1').match(/\/Type\s*\/Page\b/g),`${i===0?'A4':'JIS B5'} at ${margin}mm margin`).toHaveLength(1);
          if(process.env.INSIGHT_PRINT_SAMPLE_DIR)require('node:fs').writeFileSync(
            process.env.INSIGHT_PRINT_SAMPLE_DIR+'/'+(i===0?'A4':'B5-JIS')+'-'+(landscape?'landscape':'portrait')+'-wide-margin'+(stress?'-stress':'')+'.pdf',output);
        };
        // Replace only the page-margin style in this synthetic test. Leave all app print code active.
        const extraRule=await page.evaluate(()=>{
          const css=[...document.styleSheets].find(sheet=>sheet.href?.includes('/insight_payload_core_v1.css?'));
          return css.insertRule('@page insightSalesCards{size:auto;margin:17mm}',css.cssRules.length);
        });
        try{await assertPDFRows(17);}
        finally{
          await page.evaluate(index=>[...document.styleSheets].find(sheet=>sheet.href?.includes('/insight_payload_core_v1.css?')).deleteRule(index),extraRule);
        }
      }
    }
    {
      await expect(printPage.locator('.sc-print-date-weather')).toHaveCount(cardCount);
      await expect(printPage.locator('.sc-print-total-value')).toHaveCount(cardCount*3);
      await expect(printPage.locator('.sc-total-delivery .sc-print-total-value').first()).toHaveText(stress?'13500':'1350');
      await expect(printPage.locator('.sc-total-sales .sc-print-total-value').first()).toHaveText(stress?'13491':'1341');
      await expect(printPage.locator('.sc-total-waste .sc-print-total-value').first()).toHaveText('5');
      await expect(printPage.locator('.sc-print-date-weather .sc-day-num').first()).toHaveText('11/21 (土)');
      await expect(printPage.locator('.sc-print-date-weather .sc-history-low').first()).toHaveText('-21°');
      const sameGrid=await printPage.locator('.sc-day').evaluateAll((cards,{constrained,expectedTotalHeight,stress})=>{
        const rect=e=>e.getBoundingClientRect(),mid=e=>{const r=rect(e);return (r.left+r.right)/2;};
        return cards.map((card,index)=>{
          const head=card.querySelectorAll('.sc-col-head span');
          const rows=card.querySelectorAll('.sc-trip');
          const totals=[...card.querySelectorAll('.sc-totals b')];
          const columns=[...rows].map(row=>[...row.children].slice(1)).concat([totals]);
          const exact=columns.every(row=>row.every((cell,j)=>Math.abs(mid(cell)-mid(head[j]))<0.5));
          const level=totals.every(cell=>Math.abs(rect(cell).top-rect(totals[0]).top)<0.5);
          const sameSize=totals.every(cell=>getComputedStyle(cell).fontSize===getComputedStyle(totals[0]).fontSize);
          const textFits=(elm, bounds)=>{
            const range=document.createRange();
            range.selectNodeContents(elm);
            return [...range.getClientRects()].every(box=>box.left>=bounds.left-0.75&&box.right<=bounds.right+0.75);
          };
          const valuesFit=totals.every(cell=>{
            const value=cell.querySelector('.sc-print-total-value');
            const page=card.closest('.sc-print-page');
            const scale=parseFloat(getComputedStyle(page).zoom)||1;
            const height=rect(value).height;
            return textFits(value,rect(value))&&(stress||constrained||Math.abs(height-expectedTotalHeight*scale)<0.75);
          });
          const captionsFit=totals.every(cell=>textFits(cell.querySelector('.sc-print-total-caption'),rect(cell)));
          const labels=[...card.querySelectorAll('.sc-print-label')].every(n=>getComputedStyle(n).fontSize===getComputedStyle(head[0]).fontSize);
          const date=rect(card.querySelector('.sc-print-date-weather .sc-day-title'));
          const weather=rect(card.querySelector('.sc-print-date-weather .sc-history-weather'));
          const sales=getComputedStyle(card.querySelector('.sc-sales-row')).backgroundColor;
          const totalSales=getComputedStyle(card.querySelector('.sc-total-sales')).backgroundColor;
          const bounds=rect(card.querySelector('.sc-print-date-weather'));
          const metadataClear=(date.right<=weather.left+0.75||date.bottom<=weather.top+0.75)
            &&date.left>=bounds.left-0.75&&weather.right<=bounds.right+0.75;
          const checks={exact,level,sameSize,valuesFit,captionsFit,labels,metadataClear,palette:sales==='rgb(237, 237, 237)'&&totalSales===sales};
          return {index,failures:Object.keys(checks).filter(key=>!checks[key])};
        }).filter(card=>card.failures.length);
      },{constrained:Boolean(constrained),expectedTotalHeight:landscape&&i>0?12:14,stress});
      expect(sameGrid,`Card alignment at ${width} × ${height}`).toEqual([]);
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
    await dialog.getByRole('button',{name:'全解除',exact:true}).click();
    await dialog.getByRole('checkbox',{name:names[0],exact:true}).check();
    await expect(dialog.locator('.sc-print-preview .sc-day')).toHaveCount(columns);
    await dialog.getByRole('button',{name:'印刷',exact:true}).click();
    await page.setViewportSize({width:711,height:1039});
    await page.emulateMedia({media:'print'});
    await expect(visible.locator('.sc-print-row')).toHaveCount(1);
    await expect(visible.locator('.sc-print-a4-roomy,.sc-print-five-rows')).toHaveCount(0);
  }
});
}

test('販売カード印刷用PDFは全6形式の用紙寸法と各段を出力前に固定する',async({page,browserName},testInfo)=>{
  if(browserName==='webkit')await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');
  await page.locator('#navSalesCount').waitFor();
  const names=['おにぎり','サンドイッチ','麺類','パン','デザート'];
  await page.evaluate(names=>{
    const ids=names.map((_,i)=>'pdf-fixture-'+i);
    allStores.salesCountManagement.categories=ids.map((id,i)=>({id,name:names[i],hidden:false,aliases:[],activeTrips:[true,true,true]}));
    store.name='見本店（架空）';
    store.salesCounts={};store.wasteCounts={};
    for(let j=1;j<=7;j++){
      const date='2026-11-'+(20+j);
      Object.assign(store.data['2026']['11月'][19+j],{weather:'小雨',tempMaxC:-12,tempMinC:-21});
      store.salesCounts[date]=Object.fromEntries(ids.map((id,i)=>[id,{trips:[0,1,2].map(n=>({delivery:4471+j+i+n,sales:4312+j+i+n}))}]));
      store.wasteCounts[date]=Object.fromEntries(ids.map(id=>[id,{trips:[2,3,1]}]));
    }
    return InsightStorage.writeSnapshot(allStores);
  },names);
  await page.reload();
  await page.locator('#navSalesCount').click();
  await page.evaluate(()=>{
    window.cardPdfFixture=[];
    const originalCreate=URL.createObjectURL;
    URL.createObjectURL=function(blob){
      const href=originalCreate.call(URL,blob);
      if(blob.type==='application/pdf')window.cardPdfBlob={href,blob};
      return href;
    };
    const calls=new WeakMap(),iconPaths=new WeakMap();
    const stroke=CanvasRenderingContext2D.prototype.stroke;
    CanvasRenderingContext2D.prototype.stroke=function(...args){
      if(args[0] instanceof Path2D)iconPaths.set(this.canvas,(iconPaths.get(this.canvas)||0)+1);
      return stroke.apply(this,args);
    };
    const fill=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,x,y,max){
      if(this.canvas.width>=1300){
        let data=calls.get(this.canvas);
        if(!data)calls.set(this.canvas,data=[]);
        data.push({text,x,y,max,align:this.textAlign});
      }
      return fill.call(this,text,x,y,max);
    };
    const encode=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(...args){
      if(args[1]==='image/jpeg'){
        window.cardPdfFixture.push({width:this.width,height:this.height,iconPaths:iconPaths.get(this)||0,text:calls.get(this)?.splice(0)||[]});
        iconPaths.delete(this);
      }
      return encode.apply(this,args);
    };
    window.cardNativePrint=0;
    window.print=()=>{window.cardNativePrint++;};
  });
  await page.getByRole('button',{name:'カードを印刷'}).click();
  const dialog=page.getByRole('dialog',{name:'納品・販売・廃棄カード'});
  const prepare=dialog.getByRole('button',{name:'PDFを作成'});
  const open=dialog.getByRole('link',{name:'PDFを開く'});
  const select=dialog.getByLabel('PDFの用紙');
  await expect(select.locator('option')).toHaveCount(6);
  await dialog.getByLabel('開始日').fill('2026-11-21');
  await dialog.getByRole('button',{name:'全選択',exact:true}).click();
  for(const [format,w,h,cols,perPage] of [
    ['a4-p',210,297,5,[5]],['a4-l',297,210,7,[4,1]],
    ['jis-p',182,257,5,[5]],['jis-l',257,182,7,[4,1]],
    ['iso-p',176,250,5,[5]],['iso-l',250,176,7,[4,1]]
  ]){
    await select.selectOption(format);
    await dialog.getByLabel('終了日').fill('2026-11-'+(20+cols));
    await expect(dialog.locator('.sc-print-preview .sc-day')).toHaveCount(5*cols);
    await expect(open).toBeHidden();
    await expect(prepare).toBeEnabled();
    await page.evaluate(()=>{window.cardPdfFixture=[];});
    await prepare.click();
    await expect(open).toBeVisible();
    await expect(open).toHaveAttribute('target','_blank');
    const href=await open.getAttribute('href');
    expect(href).toMatch(/^blob:/);
    const result=await open.evaluate(async a=>{
      const {href,blob}=window.cardPdfBlob;
      if(href!==a.href)throw new Error('PDF link is not the generated Blob');
      const bytes=new Uint8Array(await blob.arrayBuffer());
      let binary='';
      for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
      return {binary,contentType:blob.type,drawn:window.cardPdfFixture};
    });
    const {binary,contentType,drawn}=result;
    expect(contentType).toBe('application/pdf');
    expect(binary).toMatch(/^%PDF-1\.4/);
    const xref=Number(binary.match(/startxref\n(\d+)\n%%EOF/)?.[1]);
    expect(binary.slice(xref,xref+5)).toBe('xref\n');
    const boxes=[...binary.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)];
    expect(boxes).toHaveLength(perPage.length);
    for(const box of boxes){
      expect(Number(box[1])*25.4/72).toBeCloseTo(w,2);
      expect(Number(box[2])*25.4/72).toBeCloseTo(h,2);
    }
    expect(drawn).toHaveLength(perPage.length);
    expect(drawn.map(frame=>frame.text.filter(x=>/^11\/\d+ \(/.test(x.text)).length)).toEqual(perPage.map(n=>n*cols));
    expect(drawn.map(frame=>frame.text.filter(x=>names.includes(x.text)).map(x=>x.text)))
      .toEqual(cols===5?[names]:[names.slice(0,4),names.slice(4)]);
    for(const frame of drawn){
      expect(frame.width).toBe(Math.round(w*200/25.4));
      expect(frame.height).toBe(Math.round(h*200/25.4));
      expect(frame.text.some(x=>x.text==='見本店（架空）')).toBe(true);
      expect(frame.text.some(x=>x.text==='-12°/-21°')).toBe(true);
      expect(frame.iconPaths).toBe(2*frame.text.filter(x=>/^11\/\d+ \(/.test(x.text)).length);
      expect(frame.text.some(x=>x.text==='販売計')).toBe(true);
      for(const t of frame.text){
        const left=t.align==='right'?t.x-t.max:t.align==='center'?t.x-t.max/2:t.x;
        const right=t.align==='right'?t.x:t.align==='center'?t.x+t.max/2:t.x+t.max;
        expect(left).toBeGreaterThanOrEqual(9.9);
        expect(right).toBeLessThanOrEqual(w-9.9);
        expect(t.y).toBeGreaterThan(10);
        expect(t.y).toBeLessThan(h-10);
      }
    }
    if(process.env.INSIGHT_PRINT_SAMPLE_DIR)require('node:fs').writeFileSync(
      process.env.INSIGHT_PRINT_SAMPLE_DIR+'/販売カード-'+format+'-'+browserName+'.pdf',Buffer.from(binary,'latin1'));
  }
  expect(await page.evaluate(()=>window.cardNativePrint)).toBe(0);
  await dialog.getByRole('button',{name:'印刷',exact:true}).click();
  expect(await page.evaluate(()=>window.cardNativePrint)).toBe(1);
  await dialog.getByRole('button',{name:'全解除',exact:true}).click();
  await expect(prepare).toBeDisabled();
  await expect(open).toBeHidden();
});
