const {test,expect}=require('@playwright/test');
require('./helpers/verified-chart.cjs')(test);

const names=['おにぎり','サンドイッチ','麺類','パン','デザート'];

async function setupPdf({page,browserName}){
  if(browserName==='webkit')await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html');
  await page.locator('#navSalesCount').waitFor();
  await page.evaluate(names=>{
    const ids=names.map((_,i)=>'pdf-fixture-'+i);
    allStores.salesCountManagement.categories=ids.map((id,i)=>({id,name:names[i],hidden:false,aliases:[],activeTrips:[true,true,true]}));
    store.name='見本店（架空）';
    store.salesCounts={};store.wasteCounts={};
    for(let j=1;j<=29;j++){
      const date='2026-11-'+String(j).padStart(2,'0');
      Object.assign(store.data['2026']['11月'][j-1],{weather:'小雨',tempMaxC:-12,tempMinC:-21});
      store.salesCounts[date]=Object.fromEntries(ids.map((id,i)=>[id,{trips:[0,1,2].map(n=>({delivery:4471+j+i+n,sales:4312+j+i+n}))}]));
      store.wasteCounts[date]=Object.fromEntries(ids.map(id=>[id,{trips:[2,3,1]}]));
    }
    for(const date of ['2025-12-29','2025-12-30','2025-12-31','2026-01-01','2026-01-02','2026-01-03','2026-01-04','2026-01-05']){
      store.salesCounts[date]={[ids[0]]:{trips:[{delivery:25,sales:20},{delivery:10,sales:8},{delivery:5,sales:3}]}};
    }
    return InsightStorage.writeSnapshot(allStores);
  },names);
  await page.reload();
  await page.locator('#navSalesCount').click();
  await page.evaluate(()=>{
    window.open=()=>null;
    window.cardPdfFixture=[];
    const originalCreate=URL.createObjectURL;
    URL.createObjectURL=function(blob){
      const href=originalCreate.call(URL,blob);
      if(blob.type==='application/pdf')window.cardPdfBlob={href,blob};
      return href;
    };
    const calls=new WeakMap(),iconPaths=new WeakMap(),borders=new WeakMap();
    const captureBorder=ctx=>{
      // Record the card frames separately from the horizontal dividers.
      const frames=borders.get(ctx.canvas)||[];
      frames.push({color:ctx.strokeStyle,width:Number(ctx.lineWidth.toFixed(2))});
      borders.set(ctx.canvas,frames);
    };
    const rounded=new WeakSet();
    const roundRect=CanvasRenderingContext2D.prototype.roundRect;
    if(roundRect)CanvasRenderingContext2D.prototype.roundRect=function(...args){
      rounded.add(this);
      return roundRect.apply(this,args);
    };
    const strokeRect=CanvasRenderingContext2D.prototype.strokeRect;
    CanvasRenderingContext2D.prototype.strokeRect=function(...args){
      captureBorder(this);
      return strokeRect.apply(this,args);
    };
    const stroke=CanvasRenderingContext2D.prototype.stroke;
    CanvasRenderingContext2D.prototype.stroke=function(...args){
      if(rounded.delete(this))captureBorder(this);
      if(args[0] instanceof Path2D)iconPaths.set(this.canvas,(iconPaths.get(this.canvas)||0)+1);
      return stroke.apply(this,args);
    };
    const fill=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,x,y,max){
      if(this.canvas.width>=1300){
        let data=calls.get(this.canvas);
        if(!data)calls.set(this.canvas,data=[]);
        data.push({text,x,y,max,align:this.textAlign,color:this.fillStyle});
      }
      return fill.call(this,text,x,y,max);
    };
    const encode=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(...args){
      if(args[1]==='image/jpeg'){
        window.cardPdfFixture.push({width:this.width,height:this.height,iconPaths:iconPaths.get(this)||0,text:calls.get(this)?.splice(0)||[],borders:borders.get(this)?.splice(0)||[]});
        iconPaths.delete(this);
      }
      return encode.apply(this,args);
    };
    window.cardNativePrint=0;
    window.print=()=>{window.cardNativePrint++;};
  });
  await page.getByRole('button',{name:'カードを印刷'}).click();
  const dialog=page.getByRole('dialog',{name:'納品・販売・廃棄カード'});
  const prepare=dialog.getByRole('button',{name:'PDFを開く',exact:true});
  const open=dialog.getByRole('link',{name:'作成済みPDFを開く'});
  const select=dialog.getByLabel('PDFの用紙');
  await expect(select.locator('option')).toHaveCount(6);
  return {dialog,prepare,open,select};
}

test('販売カード印刷の期間とPDF操作は幅に応じて並ぶ',async({page,browserName})=>{
  const {dialog}=await setupPdf({page,browserName});
  const viewport=page.viewportSize();
  for(const [width,height] of [[1194,834],[834,1194],[390,844]]){
    await page.setViewportSize({width,height});
    for(const dark of [false,true]){
      await page.evaluate(d=>document.documentElement.classList.toggle('dark',d),dark);
      const layout=await dialog.evaluate(d=>{
        const toolbar=d.querySelector('.sc-print-toolbar');
        const frames=[...toolbar.querySelectorAll('.sc-print-date-frame')];
        const [start,end,paper,open]=Array.from(toolbar.querySelectorAll('.sc-print-date-frame,select,button'),el=>el.getBoundingClientRect());
        const normalized=frames.map(f=>{
          const i=f.querySelector('input[type=date]'),b=i.getBoundingClientRect(),r=f.getBoundingClientRect();
          const input=getComputedStyle(i),frame=getComputedStyle(f);
          return input.appearance==='none'&&input.paddingTop==='0px'&&input.paddingBottom==='0px'&&
            input.backgroundColor==='rgba(0, 0, 0, 0)'&&input.borderTopWidth==='0px'&&
            frame.borderTopWidth==='1px'&&frame.overflow==='hidden'&&
            b.top>=r.top&&b.bottom<=r.bottom&&b.height>=16&&Math.abs(b.top+b.bottom-r.top-r.bottom)<1;
        });
        const group=d.querySelector('.sc-print-categories').getBoundingClientRect();
        const area=toolbar.getBoundingClientRect();
        const heights=[start,end,paper,open].map(r=>r.height);
        return {heights,normalized,oneRow:Math.max(start.bottom,end.bottom,paper.bottom,open.bottom)-Math.min(start.bottom,end.bottom,paper.bottom,open.bottom)<3,
          ordered:start.right+4<=end.left&&end.right+4<=paper.left&&paper.right+4<=open.left,
          inBounds:[start,end,paper,open].every(r=>r.left>=area.left-1&&r.right<=area.right+1&&r.height>=43),
          wrapped:paper.top>=end.bottom+4, roomBelow:group.top>=area.bottom+8};
      });
      expect(layout.normalized).toEqual([true,true]);
      expect(layout.heights).toEqual([44,44,44,44]);
      expect(layout.inBounds).toBe(true);
      expect(layout.roomBelow).toBe(true);
      if(width>=834)expect(layout).toMatchObject({oneRow:true,ordered:true});
      else expect(layout.wrapped).toBe(true);
    }
  }
  await page.evaluate(()=>document.documentElement.classList.remove('dark'));
  await page.setViewportSize(viewport);
  await expect(dialog.getByRole('button',{name:'印刷',exact:true})).toHaveCount(0);
  const dateFrame=dialog.locator('.sc-print-date-frame').first();
  // Click inside the visible frame but above the centered native date editor.
  await dateFrame.click({position:{x:10,y:5}});
  await expect(dialog.getByLabel('開始日')).toBeFocused();
  await expect(dateFrame).toHaveCSS('outline-style','solid');
  if(process.env.INSIGHT_TOOLBAR_SAMPLE)await dialog.screenshot({path:process.env.INSIGHT_TOOLBAR_SAMPLE,animations:'disabled'});
});

for(const [format,w,h,cols,perPage] of [
  ['a4-p',210,297,5,[5]],['a4-l',297,210,7,[4,1]],
  ['jis-p',182,257,5,[5]],['jis-l',257,182,7,[4,1]],
  ['iso-p',176,250,5,[5]],['iso-l',250,176,7,[4,1]]
]){
  test('販売カードPDFの用紙寸法と各段を固定する: '+format,async({page,browserName})=>{
    const {dialog,prepare,open,select}=await setupPdf({page,browserName});
    await dialog.getByLabel('開始日').fill('2026-11-21');
    await dialog.getByLabel('終了日').fill('2026-11-'+(20+cols));
    // Let the date-driven preview settle before clicking: its height moves the centered dialog.
    const previewCards=dialog.locator('.sc-print-preview .sc-day');
    await expect(previewCards).toHaveCount(cols);
    await dialog.getByRole('button',{name:'全選択',exact:true}).click();
    await expect(dialog.getByRole('group',{name:'カテゴリー5件選択'})).toBeVisible();
    await expect(previewCards).toHaveCount(5*cols);
    await select.selectOption(format);
    // 11/21 is Saturday, 11/22 Sunday, and 11/23 a Monday holiday.
    // Only the outer border gets a lighter hue; date and paper stay unchanged.
    const preview=await dialog.locator('.sc-print-preview .sc-day').evaluateAll(cards=>cards.slice(0,4).map(card=>[
      getComputedStyle(card).borderTopColor,getComputedStyle(card.querySelector('.sc-day-num')).color,getComputedStyle(card).backgroundColor
    ]));
    expect(preview).toEqual([
      ['rgb(79, 115, 180)','rgb(29, 78, 216)','rgb(255, 255, 255)'],
      ['rgb(184, 89, 89)','rgb(185, 28, 28)','rgb(255, 255, 255)'],
      ['rgb(184, 89, 89)','rgb(185, 28, 28)','rgb(255, 255, 255)'],
      ['rgb(119, 131, 145)','rgb(17, 17, 17)','rgb(255, 255, 255)']
    ]);
    const firstCard=dialog.locator('.sc-print-preview .sc-day').first();
    await expect(firstCard.locator('.sc-col-head')).toHaveCSS('border-bottom-color','rgb(135, 148, 161)');
    await expect(firstCard.locator('.sc-totals')).toHaveCSS('border-top-color','rgb(104, 119, 134)');
    await expect(firstCard.locator('.sc-delivery-row .sc-print-value').first()).toHaveCSS('color','rgb(20, 28, 37)');
    await expect(open).toBeHidden();
    await expect(prepare).toBeEnabled();
    await page.evaluate(()=>{window.cardPdfFixture=[];});
    await prepare.click();
    await expect(open).toBeVisible({timeout:15000});
    await expect(prepare).toBeHidden();
    expect(await open.evaluate(a=>a.getBoundingClientRect().height)).toBe(44);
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
    const rowBorders=['#4f73b4','#b85959','#b85959',...Array(cols-3).fill('#778391')];
    expect(drawn.map(frame=>frame.borders)).toEqual(perPage.map(count=>Array.from({length:count},()=>rowBorders.map(color=>({color,width:.34}))).flat()));
    expect(drawn[0].text.filter(x=>/^11\/\d+ \(/.test(x.text)).slice(0,4).map(x=>x.color))
      .toEqual(['#1d4ed8','#b91c1c','#b91c1c','#183753']);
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
      expect(frame.text.find(x=>x.text==='販売計').color).toBe('#263747');
      expect(frame.text.find(x=>x.text==='納品').color).toBe('#141c25');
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
    await assertPdfOnly({page,dialog,open,prepare});
  });
}

test('販売カードPDFはJIS B5横で4カテゴリー28枚を1ページに収める',async({page,browserName})=>{
  const {dialog,prepare,open,select}=await setupPdf({page,browserName});
  const categories=names.slice(0,4);
  const dates=['11/21 (土)','11/22 (日)','11/23 (月)','11/24 (火)','11/25 (水)','11/26 (木)','11/27 (金)'];
  await dialog.getByRole('button',{name:'全解除',exact:true}).click();
  for(const name of categories)await dialog.getByRole('checkbox',{name,exact:true}).check();
  await select.selectOption('jis-l');
  await dialog.getByLabel('開始日').fill('2026-11-21');
  await dialog.getByLabel('終了日').fill('2026-11-27');
  await expect(dialog.locator('.sc-print-preview .sc-day')).toHaveCount(28);
  await expect(prepare).toBeEnabled();
  await page.evaluate(()=>{window.cardPdfFixture=[];});
  await prepare.click();
  await expect(open).toBeVisible({timeout:15000});
  const {binary,drawn}=await open.evaluate(async a=>{
    const {href,blob}=window.cardPdfBlob;
    if(href!==a.href||blob.type!=='application/pdf')throw new Error('PDF link is not the generated PDF');
    const bytes=new Uint8Array(await blob.arrayBuffer());
    let binary='';
    for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
    return {binary,drawn:window.cardPdfFixture};
  });

  // Check the completed Blob, not just canvas page counts or the HTML preview.
  expect(binary).toMatch(/^%PDF-1.4/);
  const pageTrees=[...binary.matchAll(/^<< \/Type \/Pages \/Kids \[([^\]]*)\] \/Count (\d+) >>$/gm)];
  expect(pageTrees).toHaveLength(1);
  expect(pageTrees[0][2]).toBe('1');
  expect(pageTrees[0][1]).toMatch(/^\d+ 0 R$/);
  const pages=[...binary.matchAll(/^(\d+) 0 obj\n<< \/Type \/Page \/Parent \d+ 0 R \/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/gm)];
  expect(pages).toHaveLength(1);
  expect(pageTrees[0][1]).toBe(pages[0][1]+' 0 R');
  expect(Number(pages[0][2])*25.4/72).toBeCloseTo(257,2);
  expect(Number(pages[0][3])*25.4/72).toBeCloseTo(182,2);

  expect(drawn).toHaveLength(1);
  expect(drawn[0].borders).toHaveLength(28);
  const headings=drawn[0].text.filter(x=>names.includes(x.text));
  const cardDates=drawn[0].text.filter(x=>/^11\/\d+ \(/.test(x.text));
  expect(headings.map(x=>x.text)).toEqual(categories);
  const rowY=[...new Set(cardDates.map(x=>x.y))];
  expect(rowY).toHaveLength(4);
  for(const [row,y] of rowY.entries()){
    const cards=cardDates.filter(x=>x.y===y);
    expect(cards.map(x=>x.text)).toEqual(dates);
    expect(new Set(cards.map(x=>x.x)).size).toBe(7);
    for(let i=1;i<cards.length;i++)expect(cards[i].x).toBeGreaterThan(cards[i-1].x);
    expect(headings[row].y).toBeLessThan(y);
    if(row>0)expect(headings[row].y).toBeGreaterThan(rowY[row-1]);
  }
  expect(drawn[0].text.filter(x=>x.text==='廃棄計')).toHaveLength(28);
  expect(Math.max(...drawn[0].text.map(x=>x.y))).toBeLessThan(172);

  if(process.env.INSIGHT_PRINT_SAMPLE_DIR)require('node:fs').writeFileSync(
    process.env.INSIGHT_PRINT_SAMPLE_DIR+'/販売カード-jis-l-28-'+browserName+'.pdf',Buffer.from(binary,'latin1'));
  await assertPdfOnly({page,dialog,open,prepare});
});

for(const [format,days,count] of [['a4-p',26,25],['jis-l',29,28]]){
  test('販売カードPDFは改ページ後に同じ見出しを繰り返さない: '+format,async({page,browserName})=>{
    const {dialog,prepare,open,select}=await setupPdf({page,browserName});
    await dialog.getByRole('button',{name:'全解除',exact:true}).click();
    await dialog.getByRole('checkbox',{name:names[0],exact:true}).check();
    await select.selectOption(format);
    await dialog.getByLabel('開始日').fill('2026-11-01');
    await dialog.getByLabel('終了日').fill('2026-11-'+days);
    await expect(dialog.locator('.sc-print-preview .sc-day')).toHaveCount(days);
    await expect(prepare).toBeEnabled();
    await page.evaluate(()=>{window.cardPdfFixture=[];});
    await prepare.click();
    await expect(open).toBeVisible({timeout:15000});
    const frames=await page.evaluate(()=>window.cardPdfFixture);
    const dates=frame=>frame.text.filter(x=>/^11\/\d+ \(/.test(x.text));
    const titles=frame=>frame.text.filter(x=>names.includes(x.text)).map(x=>x.text);
    expect(frames.map(frame=>dates(frame).length)).toEqual([count,1]);
    expect(frames.map(titles)).toEqual([[names[0]],[]]);
    await assertPdfOnly({page,dialog,open,prepare});
  });
}

test('年をまたいでもカードは月日と曜日、用紙右上は年を含む期間',async({page,browserName})=>{
  const {dialog,prepare,open,select}=await setupPdf({page,browserName});
  await dialog.getByRole('button',{name:'全解除',exact:true}).click();
  await dialog.getByRole('checkbox',{name:names[0],exact:true}).check();
  await dialog.getByLabel('開始日').fill('2025-12-29');
  await dialog.getByLabel('終了日').fill('2026-01-05');
  const period='2025/12/29 ～ 2026/01/05';
  const dates=['12/29 (月)','12/30 (火)','12/31 (水)','1/1 (木)','1/2 (金)','1/3 (土)','1/4 (日)','1/5 (月)'];
  await expect(dialog.locator('.sc-print-period')).toHaveText(period);
  await expect(dialog.locator('.sc-print-preview .sc-day-num')).toHaveText(dates);
  for(const format of ['a4-p','jis-l']){
    await select.selectOption(format);
    await expect(prepare).toBeEnabled();
    await page.evaluate(()=>{window.cardPdfFixture=[];});
    await prepare.click();
    await expect(open).toBeVisible({timeout:15000});
    const frames=await page.evaluate(()=>window.cardPdfFixture);
    expect(frames).toHaveLength(1);
    expect(frames[0].text.filter(x=>/^(?:[0-9]{4}\/)?[0-9]+\/[0-9]+(?: \([日月火水木金土]\)|（[日月火水木金土]）)$/.test(x.text)).map(x=>x.text)).toEqual(dates);
    expect(frames[0].text.find(x=>x.text===period)).toMatchObject({align:'right'});
  }
});

async function assertPdfOnly({page,dialog,open,prepare}){
  expect(await page.evaluate(()=>window.cardNativePrint)).toBe(0);
  await expect(page.locator('#scPrintSheet')).toHaveCount(0);
  await dialog.getByRole('button',{name:'全解除',exact:true}).click();
  await expect(prepare).toBeDisabled();
  await expect(open).toBeHidden();
}

test('PDF部品の取得失敗時も販売数入力を開いて編集できる',async({page,browserName})=>{
  if(browserName==='webkit')await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.route('**/insight_sales_card_pdf_v1.js*',route=>route.abort());
  await page.goto('/Index.html');
  await page.locator('#navSalesCount').click();
  await expect(page.getByRole('button',{name:'カードを印刷'})).toBeDisabled();
  const field=page.locator('#pageSalesCount .sc-calendar .sc-trip input[inputmode="numeric"]:not([readonly]):enabled').first();
  await field.fill('12');
  await expect(field).toHaveValue('12');
});
