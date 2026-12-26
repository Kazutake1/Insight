const {test,expect}=require('@playwright/test');
require('./helpers/verified-chart.cjs')(test);

for(const dark of [false,true]){
  test(`今日の入力下部の3カードと既存操作（${dark?'ダーク':'ライト'}）`,async({page,browserName})=>{
    await page.setViewportSize({width:1194,height:834});
    await page.clock.setFixedTime(new Date(2026,11,1,12));
    await page.addInitScript(isDark=>localStorage.setItem('insight_dark',isDark?'1':'0'),dark);
    if(browserName==='webkit')await page.route('**/Index.html*',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
    });
    await page.goto('/Index.html',{waitUntil:'domcontentloaded'});

    const host=page.locator('#quickGrid #opsDailyWrap');
    const memo=host.locator('#qi_storeMemo');
    const hourly=host.locator('#hourlyCustomersQuick').getByRole('button',{name:'入力',exact:true});
    const event=host.locator('#insightEvents').getByRole('button',{name:'＋イベントを追加'});
    await expect(event).toBeVisible();
    const layout=await host.evaluate(node=>{
      const cards=[...node.querySelectorAll('.ops-field-card,#insightEvents')];
      const bounds=cards.map(card=>card.getBoundingClientRect());
      const titles=cards.map(card=>card.querySelector('.ops-field-title,.ie-head > strong'));
      const buttons=node.querySelectorAll('.hourly-quick-button,#insightEvents .ie-head > button');
      const style=element=>getComputedStyle(element);
      return {
        titles:titles.map(title=>title.textContent),
        titleStyles:titles.map(title=>[style(title).color,style(title).fontSize,style(title).fontWeight]),
        backgrounds:cards.map(card=>style(card).backgroundColor),
        borders:cards.map(card=>[style(card).borderTopWidth,style(card).borderTopStyle,style(card).borderTopColor]),
        radii:cards.map(card=>style(card).borderTopLeftRadius),
        padding:cards.map(card=>style(card).padding),
        buttons:[...buttons].map(button=>[style(button).height,style(button).fontSize,style(button).fontWeight,style(button).borderRadius]),
        aligned:bounds.every(box=>Math.abs(box.left-bounds[0].left)<1&&Math.abs(box.right-bounds[0].right)<1),
        gaps:bounds.slice(1).map((box,index)=>box.top-bounds[index].bottom),
        overflow:node.scrollWidth-node.clientWidth
      };
    });
    expect(layout.titles).toEqual(['店舗メモ','時間帯別客数','店舗イベント']);
    expect(new Set(layout.titleStyles.map(value=>JSON.stringify(value))).size).toBe(1);
    if(dark)await expect(host.locator('.ops-field-title').first()).toHaveCSS('color',await host.evaluate(node=>{
      const probe=document.createElement('span');
      probe.className='ops-field-title';
      node.parentElement.append(probe);
      const color=getComputedStyle(probe).color;
      probe.remove();
      return color;
    }));
    else expect(layout.titleStyles[0][0]).toBe('rgb(85, 85, 90)');
    expect(new Set(layout.backgrounds).size).toBe(1);
    expect(new Set(layout.borders.map(value=>JSON.stringify(value))).size).toBe(1);
    expect(layout.borders[0].slice(0,2)).toEqual(['1px','solid']);
    expect(layout.radii).toEqual(['8px','8px','8px']);
    expect(layout.padding).toEqual(['12px','12px','12px']);
    expect(layout.buttons).toEqual(Array(2).fill(['34px','13px','700','8px']));
    expect(layout.aligned).toBe(true);
    expect(layout.gaps).toEqual([10,10]);
    expect(layout.overflow).toBeLessThanOrEqual(1);

    await hourly.click();
    const hourlyDialog=page.locator('.hourly-dialog');
    await expect(hourlyDialog).toBeVisible();
    await hourlyDialog.getByRole('button',{name:'キャンセル'}).click();
    await event.click();
    const eventDialog=page.locator('.ie-dialog.ie-event-add');
    await expect(eventDialog).toBeVisible();
    await eventDialog.getByRole('button',{name:'閉じる'}).click();

    const quickBar=page.locator('#pageQuick > .payload-quick-actions');
    const save=quickBar.getByRole('button',{name:'保存する',exact:true});
    const state=quickBar.locator('#quickSaveState');
    const clear=quickBar.getByRole('button',{name:'クリア',exact:true});
    await expect(state).toHaveText('保存済み');
    if(dark)await expect(state).toHaveCSS('color','rgb(134, 239, 172)');
    for(const size of [{width:1194,height:834},{width:834,height:1194},{width:1440,height:900},{width:1024,height:650},{width:1117,height:747}]){
      await page.setViewportSize(size);
      const box=await quickBar.evaluate(bar=>{
        const grid=document.getElementById('quickGrid');
        grid.scrollTop=grid.scrollHeight;
        const last=document.getElementById('insightEvents');
        const [state,clear,save]=Array.from(bar.children,element=>element.getBoundingClientRect());
        const bounds=bar.getBoundingClientRect(),card=last.getBoundingClientRect();
        const sidebar=document.getElementById('sidebar').getBoundingClientRect();
        const memo=document.getElementById('qi_storeMemo').getBoundingClientRect();
        const css=element=>getComputedStyle(element);
        const pageBounds=document.getElementById('pageQuick').getBoundingClientRect();
        const mainBounds=document.getElementById('main').getBoundingClientRect();
        const bottomPoint=document.elementFromPoint(bounds.left+bounds.width/2,bounds.bottom-1);
        const innerLeft=document.elementFromPoint(bounds.left+10,bounds.bottom-1);
        const innerRight=document.elementFromPoint(bounds.right-10,bounds.bottom-1);
        return {
          aligned:Math.abs(bounds.left-card.left)<=1&&Math.abs(bounds.right-card.right)<=1,
          matched:css(bar).backgroundColor===css(last).backgroundColor&&
            css(bar).borderTopColor===css(last).borderTopColor,
          gap:bounds.top-card.bottom,
          bottomDelta:Math.abs(bounds.bottom-sidebar.bottom),memoHeight:memo.height,
          fullyContained:bounds.bottom<=pageBounds.bottom+0.1&&bounds.bottom<=mainBounds.bottom+0.1,
          bottomBorderHit:[bottomPoint,innerLeft,innerRight].every(element=>element&&bar.contains(element)),
          paddingTop:save.top-bounds.top,paddingBottom:bounds.bottom-save.bottom,
          bottomRadii:[css(bar).borderBottomLeftRadius,css(bar).borderBottomRightRadius],
          height:bounds.height,saveWidth:save.width,saveHeight:save.height,clearHeight:clear.height,
          left:state.left-bounds.left,between:save.left-clear.right,right:bounds.right-save.right,
          separated:state.right<clear.left,visible:bounds.bottom<=innerHeight,
          centers:[state,clear,save].map(b=>b.top+b.height/2-bounds.top)
        };
      });
      expect(box.aligned&&box.matched&&box.separated&&box.visible).toBe(true);
      expect(box.bottomDelta).toBeLessThanOrEqual(1);
      expect(box.fullyContained&&box.bottomBorderHit).toBe(true);
      expect(box.bottomRadii).toEqual(['8px','8px']);
      expect(box.paddingTop).toBeGreaterThanOrEqual(8);
      expect(box.paddingBottom).toBeGreaterThanOrEqual(8);
      expect(Math.abs(box.paddingTop-box.paddingBottom)).toBeLessThanOrEqual(1);
      expect(box.memoHeight).toBeGreaterThanOrEqual(84);
      expect(Math.abs(box.gap-10)).toBeLessThanOrEqual(1);
      expect(box.height).toBeLessThanOrEqual(68);
      expect(box.saveWidth).toBe(124);
      expect([box.saveHeight,box.clearHeight]).toEqual([44,44]);
      expect([box.left,box.between,box.right]).toEqual([13,12,13]);
      expect(Math.max(...box.centers)-Math.min(...box.centers)).toBeLessThanOrEqual(1);
    }
    await page.setViewportSize({width:1194,height:834});
    await memo.fill('架空の店舗メモ');
    await expect(state).toHaveText('未保存');
    if(dark)await expect(state).toHaveCSS('color','rgb(253, 186, 116)');
    await save.click();
    await expect(page.locator('#quickSaveBtn')).toHaveText('✓ 保存しました');
    await page.reload({waitUntil:'domcontentloaded'});
    await expect(memo).toHaveValue('架空の店舗メモ');
    page.once('dialog',dialog=>dialog.dismiss());
    await clear.click();
    await expect(memo).toHaveValue('架空の店舗メモ');
    page.once('dialog',dialog=>dialog.accept());
    await clear.click();
    await expect(memo).toHaveValue('');
    await page.reload({waitUntil:'domcontentloaded'});
    await expect(memo).toHaveValue('');
  });
}

test('店舗イベントの種別・名称・補足・操作は1行に揃い、長文は詳細で確認できる',async({page,browserName})=>{
  await page.setViewportSize({width:1194,height:834});
  await page.clock.setFixedTime(new Date(2026,11,26,12));
  if(browserName==='webkit')await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'')});
  });
  await page.goto('/Index.html',{waitUntil:'domcontentloaded'});
  const create=page.getByRole('button',{name:'＋イベントを追加'});
  const add=async(title,note)=>{
    await create.click();
    const dialog=page.locator('.ie-dialog.ie-event-add');
    await dialog.getByLabel('イベント種別').selectOption('bulk');
    await dialog.getByLabel('イベント名',{exact:true}).fill(title);
    await dialog.getByLabel('補足（任意）').fill(note);
    await dialog.getByRole('button',{name:'登録する'}).click();
    await expect(dialog).toHaveCount(0);
  };
  const short='商品A ×32個', shortNote='架空の団体予約';
  const long='長い商品名と数量'.repeat(12), longNote='長い補足情報'.repeat(25)+'\n続きの情報';
  await add(short,shortNote);
  await add(long,longNote);
  const chips=page.locator('#insightEvents .ie-chip');
  await expect(chips).toHaveCount(2);
  for(const size of [{width:1194,height:834},{width:834,height:1194},{width:600,height:850}]){
    await page.setViewportSize(size);
    for(const [index,chip] of [[0,chips.first()],[1,chips.last()]]){
      const layout=await chip.evaluate(node=>{
        const fields=[...node.querySelectorAll('small,.ie-summary,.ie-note,.ie-edit,button[aria-label$="を削除"]')];
        const bounds=fields.map(el=>el.getBoundingClientRect());
        const textFields=fields.slice(0,4);
        // Chromium may return separate rectangles for the text and its ellipsis on the same line.
        const lineCounts=textFields.map(el=>{
          const range=document.createRange();range.selectNodeContents(el);
          const centers=[];
          for(const rect of range.getClientRects()){
            if(rect.height<=0)continue;
            const center=rect.top+rect.height/2;
            if(!centers.some(y=>Math.abs(y-center)<=2))centers.push(center);
          }
          return centers.length;
        });
        const card=node.getBoundingClientRect();
        return {lineCounts,centers:bounds.map(b=>b.top+b.height/2),widths:bounds.map(b=>b.width),
          contained:bounds.every(b=>b.left>=card.left-1&&b.right<=card.right+1),
          noOverlap:[...bounds].sort((a,b)=>a.left-b.left).every((b,i,a)=>i===0||b.left>=a[i-1].right-1),
          clipping:textFields.map(el=>el.scrollWidth>el.clientWidth+1)};
      });
      expect(layout.lineCounts,JSON.stringify({size,index,layout})).toEqual([1,1,1,1]);
      expect(Math.max(...layout.centers)-Math.min(...layout.centers)).toBeLessThanOrEqual(1);
      expect(layout.contained&&layout.noOverlap).toBe(true);
      expect(layout.widths.every(w=>w>0)).toBe(true);
      if(index===0&&size.width===1194)expect(layout.clipping).toEqual([false,false,false,false]);
    }
  }
  await chips.last().locator('.ie-summary').click();
  const details=page.locator('.ie-dialog');
  await expect(details.getByText(long,{exact:true})).toBeVisible();
  await expect(details.locator('.ie-note-prewrap')).toHaveText(longNote);
  await details.getByRole('button',{name:'閉じる'}).click();
  await chips.first().locator('.ie-edit').click();
  await expect(page.locator('.ie-event-add').getByLabel('イベント名',{exact:true})).toHaveValue(short);
  await page.locator('.ie-event-add').getByRole('button',{name:'閉じる'}).click();
  await page.setViewportSize({width:1024,height:650});
  // Multiple rows must remain scrollable, with the action bar still fully visible.
  for(let n=0;n<6;n++)await add('架空イベント'+n,'');
  const scrolled=await page.locator('#quickGrid').evaluate(grid=>{
    grid.scrollTop=grid.scrollHeight;
    const last=document.getElementById('insightEvents').getBoundingClientRect();
    const footer=document.querySelector('.payload-quick-actions').getBoundingClientRect();
    const sidebar=document.getElementById('sidebar').getBoundingClientRect();
    return {overflow:grid.scrollHeight>grid.clientHeight, gap:footer.top-last.bottom,
      bottomDelta:Math.abs(footer.bottom-sidebar.bottom),visible:footer.bottom<=innerHeight};
  });
  expect(scrolled.overflow&&scrolled.visible).toBe(true);
  expect(scrolled.bottomDelta).toBeLessThanOrEqual(1);
  expect(Math.abs(scrolled.gap-10)).toBeLessThanOrEqual(1);
  await page.reload({waitUntil:'domcontentloaded'});
  await expect(chips).toHaveCount(8);
  await expect(chips.filter({hasText:short}).locator('.ie-note')).toHaveText('補足：'+shortNote);
});

// Exercise the deployed IndexedDB entry path, not just the legacy localhost
// layout: it inserts the live event-save announcement that caused the gap.
test('公開相当の入力4ページはダッシュボードと同じ外周・下端と10pxの余白を維持する',async({page,context})=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:1363,height:936});
  const release='https://kazutake1.github.io/Insight/';
  const {resolve}=require('node:path');
  await page.clock.setFixedTime(new Date(2026,11,26,12));
  await context.route(release+'**',async route=>{
    const url=new URL(route.request().url());
    await route.fulfill({path:resolve(__dirname,'../..',url.pathname.slice('/Insight/'.length)||'Index.html')});
  });
  await page.goto(release+'Index.html');
  await expect(page.getByRole('heading',{name:'暗号化バックアップから復元'})).toBeVisible();
  await page.getByRole('checkbox',{name:'旧版のInsightをすべて閉じました'}).check();
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'スキップ',exact:true}).click();
  await page.waitForFunction(()=>window.InsightIndexedDBCandidateV1?.isAdopted()&&!document.body.inert);
  const status=page.locator('#insightEventSaveStatus');
  await expect(status).toHaveCount(1);
  await expect(status).toBeEmpty();
  // Verify the initial render before navigation: the existing quick-page renderer
  // rebuilds its grid on screen changes, including removing this initial node.
  const gapWithStatus=()=>page.locator('#pageQuick').evaluate(p=>{
    const grid=p.querySelector('#quickGrid');
    grid.scrollTop=grid.scrollHeight;
    const footer=p.querySelector('.payload-quick-actions').getBoundingClientRect();
    const event=p.querySelector('#insightEvents').getBoundingClientRect();
    return {gap:footer.top-event.bottom,delta:Math.abs(footer.bottom-document.getElementById('sidebar').getBoundingClientRect().bottom)};
  });
  const checkInitialGap=async()=>{const result=await gapWithStatus();expect(Math.abs(result.gap-10)).toBeLessThanOrEqual(1);expect(result.delta).toBeLessThanOrEqual(1);};
  await checkInitialGap();
  // A non-empty live announcement must remain visible and fully scrollable;
  // CSS hides only the layout footprint of the empty status.
  await status.evaluate(node=>node.textContent='架空の保存エラー');
  await expect(status).toBeVisible();
  await status.scrollIntoViewIfNeeded();
  expect(await status.evaluate(node=>{
    const box=node.getBoundingClientRect(),grid=node.parentElement.getBoundingClientRect();
    return getComputedStyle(node).position!=='absolute'&&
      box.height>0&&box.bottom<=grid.bottom+1&&box.left>=grid.left-1;
  })).toBe(true);
  await status.evaluate(node=>node.textContent='');
  await expect(status).toBeEmpty();
  await checkInitialGap();

  const screens=[
    ['#nav0','#pageQuick','.payload-quick-actions'],
    ['#nav2','#pageSales','.sales-calendar'],
    ['#nav3','#pageKyaku','#kyakuGridWrap'],
    ['#nav4','#pageHaiki','.table-card']
  ];
  for(const dark of [false,true]){
    await page.evaluate(enabled=>{
      document.documentElement.classList.toggle('dark',enabled);
      document.body.classList.toggle('dark',enabled);
    },dark);
    for(const size of [{width:1194,height:834},{width:834,height:1194},{width:1024,height:650},{width:1363,height:936}]){
      await page.setViewportSize(size);
      // Compare the sidebar and app shell against the unchanged dashboard and
      // sales-count views, not just the lower boxes within each input screen.
      const shellBounds=()=>page.locator('#app').evaluate(app=>{
        const rect=node=>node.getBoundingClientRect();
        const a=rect(app),s=rect(document.getElementById('sidebar')),m=rect(document.getElementById('main'));
        return [a.top,a.bottom,a.height,s.top,s.bottom,s.height,m.top,m.bottom,m.height];
      });
      await page.locator('#nav1').click();
      await expect(page.locator('#pageDash')).toBeVisible();
      const dashboard=await shellBounds();
      const checkShell=async(label)=>{
        const actual=await shellBounds();
        expect(actual.length).toBe(dashboard.length);
        actual.forEach((value,i)=>expect(Math.abs(value-dashboard[i]),label+' geometry '+i).toBeLessThanOrEqual(1));
      };
      await page.locator('#navSalesCount').click();
      await expect(page.locator('#pageSalesCount')).toBeVisible();
      await checkShell(JSON.stringify({dark,size,screen:'#pageSalesCount'}));
      for(const [nav,screen,selector] of screens){
        await page.locator(nav).click();
        const panel=page.locator(screen);
        await expect(panel).toBeVisible();
        const result=await panel.evaluate((p,selector)=>{
          const target=p.querySelector(selector);
          const grid=p.querySelector('#quickGrid');
          if(grid)grid.scrollTop=grid.scrollHeight;
          const box=target.getBoundingClientRect();
          const sidebar=document.getElementById('sidebar').getBoundingClientRect();
          const pageBox=p.getBoundingClientRect();
          const main=document.getElementById('main').getBoundingClientRect();
          const last=p.querySelector('#insightEvents');
          const e=document.elementFromPoint(box.left+box.width/2,box.bottom-1);
          return {delta:Math.abs(box.bottom-sidebar.bottom),height:box.height,
            inside:box.bottom<=Math.min(pageBox.bottom,main.bottom,innerHeight)+0.1,
            hit:!!e&&target.contains(e),gap:last?box.top-last.getBoundingClientRect().bottom:null};
        },selector);
        const label=JSON.stringify({dark,size,screen,result});
        await checkShell(label);
        expect(result.delta,label).toBeLessThanOrEqual(1);
        expect(result.height,label).toBeGreaterThan(0);
        expect(result.inside&&result.hit,label).toBe(true);
        if(screen==='#pageQuick')expect(Math.abs(result.gap-10),label).toBeLessThanOrEqual(1);
      }
    }
  }

});
