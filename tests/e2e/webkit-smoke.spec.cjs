const {test,expect}=require('@playwright/test');
async function openInsight(page){
  // Production is HTTPS. The local test server is HTTP, so remove only the
  // upgrade-insecure-requests directive to stop WebKit upgrading localhost to HTTPS.
  await page.route('**/Index.html*',async route=>{
    const response=await route.fetch();
    const body=(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'');
    await route.fulfill({response,body});
  });
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/Index.html',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#nav1')).toBeVisible();
  await page.waitForFunction(()=>
    window.InsightDateContext&&
    window.InsightPagePeriodSync&&
    window.InsightSalesCount&&
    window.InsightYearControlsLayout&&
    document.getElementById('navSalesCount')
  );
  return errors;
}

test('WebKitで起動し主要入力ページを移動できる',async({page})=>{
  const errors=await openInsight(page);
  await expect.poll(()=>page.evaluate(()=>!!(window.persist&&window.persist.__insightPersistGuard))).toBe(true);

  await page.locator('#nav1').click();
  await expect(page.locator('#pageDash')).toHaveClass(/show/);

  await page.locator('#nav2').click();
  await expect(page.locator('#pageSales')).toHaveClass(/show/);

  await page.locator('#nav3').click();
  await expect(page.locator('#pageKyaku')).toHaveClass(/show/);

  await page.locator('#nav4').click();
  await expect(page.locator('#pageHaiki')).toHaveClass(/show/);

  await page.locator('#navSalesCount').click();
  await expect(page.locator('#pageSalesCount')).toHaveClass(/show/);
  await expect(page.locator('#scCalendar .sc-day:not(.empty)').first().locator('.sc-trip')).toHaveCount(3);

  expect(errors).toEqual([]);
});

test.describe('iPad相当のタッチ操作',()=>{
  test.use({hasTouch:true});
  test('WebKitで数字入力後にカテゴリー管理を開きチェック・保存を指のタップ位置で操作できる',async({page})=>{
    const errors=await openInsight(page);
    await page.setViewportSize({width:1194,height:834});
    await page.locator('#navSalesCount').click();
    const number=page.locator('#scCalendar .sc-day:not(.empty) .sc-sales-row input[inputmode="numeric"]:not([readonly])').first();
    await number.fill('19');
    await expect(number).toBeFocused();
    const tap=async locator=>{
      const bounds=await locator.boundingBox();
      expect(bounds).not.toBeNull();
      await page.touchscreen.tap(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
    };
    await tap(page.locator('#scManage'));
    const dialog=page.locator('dialog.sc-dialog');
    await expect(dialog).toBeVisible();
    await expect(number).not.toBeFocused();

    // Keep the first trip active so the earlier sales value stays visible.
    const label=dialog.locator('.sc-category-row').first().locator('.sc-category-trips label').nth(1);
    const checkbox=label.locator('input[type="checkbox"]');
    const original=await checkbox.isChecked();
    await tap(label);
    if(original)await expect(checkbox).not.toBeChecked();
    else await expect(checkbox).toBeChecked();
    const save=dialog.locator('[data-save]');
    await save.scrollIntoViewIfNeeded();
    await tap(save);
    await expect(dialog).toHaveCount(0);
    await expect(number).toHaveValue('19');
    await expect(page.locator('#scSave')).toBeEnabled();

    await tap(page.locator('#scManage'));
    await expect(dialog).toBeVisible();
    await tap(dialog.locator('header button'));
    await expect(dialog).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test('WebKitでダッシュボード選択月の黒枠とページ間の月維持を確認する',async({page})=>{
  const errors=await openInsight(page);
  await page.locator('#nav1').click();
  await page.waitForFunction(()=>window.InsightYearControlsLayout.getState().monthsInline);

  const september=page.locator('#pageDash .insight-dashboard-inline-months').getByRole('button',{name:'9月',exact:true});
  await expect(september).toBeVisible();
  await september.click();
  await expect.poll(()=>page.evaluate(()=>selMonth)).toBe('9月');

  const selected=page.locator('#pageDash .insight-dashboard-selected-month');
  await expect(selected).toHaveCount(1);
  await expect(selected).toHaveText('9月');
  await expect.poll(()=>selected.evaluate(node=>getComputedStyle(node).borderColor)).toBe('rgb(0, 0, 0)');
  const border=await selected.evaluate(node=>({
    width:getComputedStyle(node).borderWidth,
    style:getComputedStyle(node).borderStyle
  }));
  expect(border).toEqual({width:'2px',style:'solid'});

  await page.locator('#nav2').click();
  await expect.poll(()=>page.evaluate(()=>editMonth.sales)).toBe('9月');
  await page.locator('#nav3').click();
  await expect.poll(()=>page.evaluate(()=>editMonth.kyaku)).toBe('9月');
  await page.locator('#nav4').click();
  await expect.poll(()=>page.evaluate(()=>editMonth.haiki)).toBe('9月');

  await page.locator('#nav1').click();
  await expect.poll(()=>page.evaluate(()=>selMonth)).toBe('9月');
  expect(errors).toEqual([]);
});

test('WebKitで日付の年月変更後も日付入力要素を維持する',async({page})=>{
  const errors=await openInsight(page);
  await page.locator('#nav0').click();
  await expect(page.locator('#iqdDateInput')).toBeAttached();

  const before=await page.evaluate(()=>window.InsightDateContext.getSelectedIso());
  const target=await page.evaluate(iso=>{
    const year=Number(iso.slice(0,4));
    const month=Number(iso.slice(5,7));
    const day=Math.min(Number(iso.slice(8,10)),28);
    const targetMonth=month===12?11:month+1;
    return year+'-'+String(targetMonth).padStart(2,'0')+'-'+String(day).padStart(2,'0');
  },before);

  await page.locator('#iqdDateInput').evaluate((input,value)=>{
    input.__webkitPickerIdentity='preserved';
    input.value=value;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  },target);

  await expect.poll(()=>page.evaluate(()=>window.InsightDateContext.getSelectedIso())).toBe(target);
  const state=await page.locator('#iqdDateInput').evaluate(input=>({
    identity:input.__webkitPickerIdentity,
    value:input.value,
    label:document.querySelector('#qNavRow .iqd-date-main').textContent
  }));
  expect(state.identity).toBe('preserved');
  expect(state.value).toBe(target);
  expect(state.label).toContain(target.slice(0,4)+'年'+Number(target.slice(5,7))+'月');
  expect(errors).toEqual([]);
});

test('WebKitで販売数を保存し再読込後も保持する',async({page})=>{
  const errors=await openInsight(page);
  await page.locator('#navSalesCount').click();
  await expect(page.locator('#pageSalesCount')).toHaveClass(/show/);

  const input=page.locator('#scCalendar input[inputmode="numeric"]:not([readonly])').first();
  await expect(input).toBeVisible();
  const label=await input.getAttribute('aria-label');
  expect(label).toBeTruthy();

  await input.fill('321');
  await expect(page.locator('#scSave')).toBeEnabled();
  await page.locator('#scSave').click();
  await expect(page.locator('#scSave')).toBeDisabled();

  const rawBefore=await page.evaluate(()=>localStorage.getItem('insight_v11'));
  expect(rawBefore).toContain('321');

  await page.reload({waitUntil:'domcontentloaded'});
  await expect(page.locator('#nav1')).toBeVisible();
  await page.waitForFunction(()=>window.InsightSalesCount&&document.getElementById('navSalesCount'));
  await page.locator('#navSalesCount').click();

  const restored=page.getByLabel(label,{exact:true});
  await expect(restored).toHaveValue('321');
  expect(errors).toEqual([]);
});

test('WebKitで分析AIの左側をスクロールして末尾まで確認できる',async({page})=>{
  const errors=await openInsight(page);
  await page.setViewportSize({width:1194,height:834});
  await page.locator('#aiAnalysisToggle').click();
  await expect(page.locator('body')).toHaveClass(/ai-analysis-open/);
  const result=await page.evaluate(()=>{
    const host=document.getElementById('aiAnalysisSummary');
    host.replaceChildren();
    for(let i=0;i<70;i++){
      const p=document.createElement('p');
      p.textContent='スクロール確認用の長い分析コメント '+i;
      p.className='ai-analysis-comment';
      host.appendChild(p);
    }
    const scroller=document.querySelector('.ai-workspace-main-scroll');
    const question=document.querySelector('.ai-workspace-question-dock');
    const questionBefore=question.getBoundingClientRect().top;
    scroller.scrollTop=scroller.scrollHeight;
    const bounds=scroller.getBoundingClientRect();
    const last=host.lastElementChild.getBoundingClientRect();
    return {
      scrollable:scroller.scrollHeight>scroller.clientHeight,
      scrolled:scroller.scrollTop>0,
      endVisible:last.bottom<=bounds.bottom+1&&last.top>=bounds.top-1,
      dockFixed:Math.abs(questionBefore-question.getBoundingClientRect().top)<=1
    };
  });
  expect(result).toEqual({scrollable:true,scrolled:true,endVisible:true,dockFixed:true});
  expect(errors).toEqual([]);
});


test('WebKitで対象外便の廃棄入力はロックされ保存済み値が維持される',async({page})=>{
  const errors=await openInsight(page);
  await page.setViewportSize({width:1194,height:834});
  await page.locator('#navSalesCount').click();
  const before=await page.evaluate(()=>{
    const categoryId=document.getElementById('scCategory').value;
    const storeId=allStores.current,p=InsightSalesCount.getPeriod();
    const date=p.year+'-'+String(p.month).padStart(2,'0')+'-01';
    allStores.salesCountManagement.categories.find(c=>c.id===categoryId).activeTrips=[true,false,true];
    const store=allStores.stores[storeId];
    store.wasteCounts=store.wasteCounts||{};
    store.wasteCounts[date]=store.wasteCounts[date]||{};
    store.wasteCounts[date][categoryId]={trips:[0,7,null]};
    InsightSalesCount.reloadFromStore();
    return {storeId,date,categoryId};
  });
  const card=page.locator('#scCalendar .sc-day:not(.empty)').first();
  await expect(card.locator('.sc-waste-row input').nth(1)).toHaveValue('7');
  await expect(card.locator('.sc-waste-row input').nth(1)).toHaveAttribute('readonly','');
  await expect(card.locator('.sc-delivery-row input').nth(1)).toHaveValue('／');
  await expect(card.locator('.sc-sales-row input').nth(1)).toHaveValue('／');
  await expect(card.locator('.sc-waste-row input').first()).toBeEditable();
  await card.locator('.sc-waste-row input').first().fill('3');
  await page.locator('#scSave').click();
  await expect(page.locator('#scSave')).toBeDisabled();
  expect(await page.evaluate(({storeId,date,categoryId})=>
    allStores.stores[storeId].wasteCounts[date][categoryId].trips,before)).toEqual([3,7,null]);
  expect(errors).toEqual([]);
});


test('WebKit 11インチiPadの縦横とライト・ダークで主要ページの枠とタイトルを維持する',async({page})=>{
  test.setTimeout(90000);
  const errors=await openInsight(page);
  const toggle=page.locator('.insight-theme-switch-track');
  const pages=[
    ['#nav1','#pageDash'],
    ['#nav2','#pageSales'],
    ['#nav3','#pageKyaku'],
    ['#nav4','#pageHaiki'],
    ['#navSalesCount','#pageSalesCount'],
    ['#navSaleResults','#pageSaleResults'],
    ['#navEventResults','#pageEventResults'],
    ['#navSettings','#pageSettings']
  ];
  const surfaces=[];
  for(const dark of [false,true]){
    const initial=await page.evaluate(()=>document.documentElement.classList.contains('dark')||document.body.classList.contains('dark'));
    if(initial!==dark){
      await toggle.click();
      await page.waitForFunction(expected=>(
        document.documentElement.classList.contains('dark')||document.body.classList.contains('dark')
      )===expected,dark);
    }
    surfaces.push(await page.evaluate(()=>getComputedStyle(document.body).getPropertyValue('--surface').trim()));
    for(const viewport of [{width:1194,height:834},{width:834,height:1194}]){
      await page.setViewportSize(viewport);
      for(const [nav,rootSelector] of pages){
        await page.locator(nav).click();
        const root=page.locator(rootSelector);
        await expect(root).toHaveClass(/show/);
        const layout=await root.evaluate(node=>{
          const rect=node.getBoundingClientRect();
          const main=document.getElementById('main').getBoundingClientRect();
          const heading=node.querySelector(':scope > .page-header > .page-title');
          const h=heading?heading.getBoundingClientRect():null;
          return {
            left:rect.left,right:rect.right,width:rect.width,display:getComputedStyle(node).display,
            mainLeft:main.left,mainRight:main.right,
            heading:h?{left:h.left,right:h.right,width:h.width}:null,
            viewportWidth:window.innerWidth,
            dark:document.documentElement.classList.contains('dark')||document.body.classList.contains('dark')
          };
        });
        const context=nav+' / '+viewport.width+'x'+viewport.height+' / dark='+dark;
        expect(layout.dark,context+' theme').toBe(dark);
        expect(layout.display,context+' display').not.toBe('none');
        expect(layout.width,context+' page width').toBeGreaterThan(0);
        expect(layout.left,context+' left edge').toBeGreaterThanOrEqual(layout.mainLeft-1);
        expect(layout.right,context+' right edge').toBeLessThanOrEqual(layout.mainRight+1);
        if(layout.heading){
          expect(layout.heading.width,context+' heading width').toBeGreaterThan(0);
          expect(layout.heading.left,context+' heading left').toBeGreaterThanOrEqual(layout.left-1);
          expect(layout.heading.right,context+' heading right').toBeLessThanOrEqual(layout.right+1);
        }
      }
    }
  }
  expect(surfaces.every(Boolean)).toBe(true);
  expect(surfaces[0]).not.toBe(surfaces[1]);
  expect(errors).toEqual([]);
});


test('分析AIの開閉はページ別に滑らかで重い月次分析はスライド後に更新する',async({page})=>{
  test.setTimeout(90000);
  const errors=await openInsight(page);
  await page.setViewportSize({width:1194,height:834});
  const cases=[
    ['今日の入力','#nav0'],
    ['販売数入力','#navSalesCount'],
    ['ダッシュボード','#nav1'],
    ['売上入力','#nav2'],
    ['客数入力','#nav3'],
    ['廃棄入力','#nav4'],
    ['イベント・催事','#navEventResults']
  ];
  for(const [label,nav] of cases){
    await page.locator(nav).click();
    const result=await page.evaluate(async()=>{
      const panel=document.getElementById('aiAnalysisPanel');
      const toggle=document.getElementById('aiAnalysisToggle');
      const close=document.querySelector('.ai-workspace-close');
      async function trace(button){
        const started=performance.now(),events=[],samples=[],renders=[];
        const originalRender=window.renderAIAnalysisPanel;
        window.renderAIAnalysisPanel=function(){
          renders.push(Math.round(performance.now()-started));
          return originalRender.apply(this,arguments);
        };
        const listen=e=>{
          if(e.target===panel&&e.propertyName==='transform'){
            events.push({type:e.type,time:Math.round(performance.now()-started)});
          }
        };
        for(const kind of ['transitionrun','transitionstart','transitionend'])panel.addEventListener(kind,listen);
        let running=true;
        function frame(){
          if(!running)return;
          samples.push({t:Math.round(performance.now()-started),x:Math.round(panel.getBoundingClientRect().x)});
          requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
        button.click();
        const clickMs=Math.round(performance.now()-started);
        await new Promise(resolve=>setTimeout(resolve,490));
        running=false;
        window.renderAIAnalysisPanel=originalRender;
        for(const kind of ['transitionrun','transitionstart','transitionend'])panel.removeEventListener(kind,listen);
        const uniqueXs=[...new Set(samples.map(x=>x.x))];
        return {clickMs,events,renders,frames:samples.length,distinctX:uniqueXs.length,
          firstXs:samples.slice(0,5),lastXs:samples.slice(-3),
          state:document.body.classList.contains('ai-analysis-open')};
      }
      return {open:await trace(toggle),close:await trace(close)};
    });
    console.log('AI_ANIMATION_DIAGNOSTIC '+JSON.stringify({page:label,...result}));
    expect(result.open.state,label+' opens').toBe(true);
    expect(result.close.state,label+' closes').toBe(false);
    expect(result.open.events.some(e=>e.type==='transitionend'),label+' slide finishes').toBe(true);
    expect(result.open.renders.length,label+' analysis renders').toBeGreaterThan(0);
    if(label!=='今日の入力'&&label!=='販売数入力'){
      const finish=result.open.events.find(e=>e.type==='transitionend');
      expect(result.open.renders[0],label+' must not block opening frames').toBeGreaterThanOrEqual(finish.time);
      // Headless WebKit frame sampling is variable even on known-smooth pages.
      // Require actual movement, but verify the deterministic render/transition ordering.
      expect(result.open.distinctX,label+' moves across the screen').toBeGreaterThanOrEqual(2);
    }
  }
  // A rapid close must cancel a delayed report; it must never update closed content.
  await page.locator('#nav2').click();
  const cancelled=await page.evaluate(async()=>{
    const original=window.renderAIAnalysisPanel;
    let calls=0;
    window.renderAIAnalysisPanel=function(){calls++;return original.apply(this,arguments);};
    window.openAIAnalysisPanel();
    window.closeAIAnalysisPanel();
    await new Promise(resolve=>setTimeout(resolve,480));
    window.renderAIAnalysisPanel=original;
    return {calls,open:document.body.classList.contains('ai-analysis-open')};
  });
  expect(cancelled).toEqual({calls:0,open:false});
  expect(errors).toEqual([]);
});

test('店舗メニューは項目を選ばず閉じられ、保存内容が変わらない',async({page})=>{
  const errors=await openInsight(page);
  const trigger=page.locator('#storeMenuBtn'),menu=page.locator('#storeMenu');
  const snapshot=()=>page.evaluate(()=>({stored:localStorage.getItem('insight_v11'),id:allStores.current}));
  const before=await snapshot();
  const openIcon=trigger.locator('.store-menu-open-icon'),closeIcon=trigger.locator('.store-menu-close-icon');
  await expect(openIcon).toBeVisible();
  await expect(closeIcon).toBeHidden();
  for(const viewport of [{width:1194,height:834},{width:834,height:1194}]){
    await page.setViewportSize(viewport);
    await trigger.click();
    await expect(menu).toBeVisible();
    await expect(openIcon).toBeHidden();
    await expect(closeIcon).toBeVisible();
    const [button,panel]=await Promise.all([trigger.boundingBox(),menu.boundingBox()]);
    expect(panel.y).toBeGreaterThanOrEqual(button.y+button.height+5);
    await trigger.click();
    await expect(openIcon).toBeVisible();
    await expect(closeIcon).toBeHidden();
  }
  await trigger.click();
  await expect(menu.getByRole('button',{name:/天気地点/})).toBeVisible();
  await expect(menu.getByRole('button',{name:/店舗名を変更/})).toBeVisible();
  await menu.click({position:{x:3,y:3}});
  await expect(menu).toBeVisible();
  await page.locator('#main').click({position:{x:220,y:200}});
  await expect(menu).toBeHidden();
  await trigger.click();
  await trigger.click();
  await expect(menu).toBeHidden();
  await trigger.click();
  const rename=menu.getByRole('button',{name:/店舗名を変更/});
  await rename.focus();
  await rename.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  // Four quick toggles must not install delayed/duplicate dismissal listeners.
  await trigger.evaluate(el=>{for(let n=0;n<4;n++)el.click();});
  await expect(menu).toBeHidden();
  await trigger.click();
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  expect(await snapshot()).toEqual(before);
  expect(errors).toEqual([]);
});

test('カード印刷のカテゴリーは横一列で、キーボード操作と自動プレビューに対応する',async({page})=>{
  const errors=await openInsight(page);
  await page.evaluate(()=>{
    const categories=allStores.salesCountManagement.categories;
    for(let i=0;i<9;i++)categories.push({...categories[0],id:'fictional_print_category_'+i,name:'架空カテゴリー・'+i+'・長い名称'});
    InsightStorage.writeSnapshot(allStores);
  });
  await page.reload();
  await page.locator('#navSalesCount').click();
  await page.getByRole('button',{name:'カードを印刷'}).press('Enter');
  const dialog=page.getByRole('dialog',{name:'納品・販売・廃棄カード'});
  const chips=dialog.locator('.sc-print-category-options');
  const all=dialog.getByRole('button',{name:'全選択'}),none=dialog.getByRole('button',{name:'全解除'});
  await expect(chips).toHaveCSS('flex-wrap','nowrap');
  await expect.poll(()=>chips.evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
  await chips.evaluate(el=>{el.scrollLeft=el.scrollWidth;});
  await expect.poll(()=>chips.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
  await all.click();
  await expect(dialog.getByRole('checkbox',{checked:false})).toHaveCount(0);
  await none.click();
  await expect(dialog.getByText('0件選択',{exact:true})).toBeVisible();
  await expect(dialog.getByRole('button',{name:'PDFを開く',exact:true})).toBeDisabled();
  await expect(dialog.locator('.sc-print-status').and(dialog.getByRole('status'))).toHaveText('カテゴリーを選択してください。');
  const last=dialog.getByRole('checkbox',{name:/架空カテゴリー・8/});
  const measureChip=()=>last.evaluate(input=>{
    const chip=input.parentElement,name=chip.querySelector('.sc-print-chip-name');
    const a=chip.getBoundingClientRect(),b=name.getBoundingClientRect();
    return {
      width:a.width,height:a.height,
      centerError:Math.max(Math.abs(a.left+a.width/2-b.left-b.width/2),Math.abs(a.top+a.height/2-b.top-b.height/2)),
      onlyName:chip.children.length===2&&input.nextElementSibling===name
    };
  });
  const before=await measureChip();
  expect(before.centerError).toBeLessThan(1);
  expect(before.onlyName).toBe(true);
  await last.press('Space');
  await expect(last).toBeChecked();
  const after=await measureChip();
  expect(after.centerError).toBeLessThan(1);
  expect(after.onlyName).toBe(true);
  expect(after.width).toBeCloseTo(before.width);
  expect(after.height).toBeCloseTo(before.height);
  await expect(last.locator('..')).toHaveCSS('background-color','rgb(29, 78, 216)');
  await expect(last.locator('..')).toHaveCSS('color','rgb(255, 255, 255)');
  await expect(dialog.getByText('1件選択',{exact:true})).toBeVisible();
  await expect(dialog.locator('.sc-print-status').and(dialog.getByRole('status'))).toHaveText('選択した期間に保存済みのカードはありません。');
  await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
  await expect(dialog).toBeHidden();
  expect(errors).toEqual([]);
});


test('明細の見出しと印刷ヘッダーを分け、長い店舗名と指定期間が重ならない',async({page})=>{
  const errors=await openInsight(page);
  const storeName='架空店舗'.repeat(17);
  await page.evaluate(name=>{
    store.name=name;
    const data={cat_onigiri:{trips:[
      {delivery:10,sales:8},{delivery:null,sales:null},{delivery:null,sales:null}
    ]}};
    store.salesCounts=Object.fromEntries(Array.from({length:62},(_,i)=>{
      const date=new Date(Date.UTC(2026,0,7+i)).toISOString().slice(0,10);
      return [date,data];
    }));
    InsightStorage.writeSnapshot(allStores);
  },storeName);
  await page.reload();
  await page.locator('#navSalesCount').click();
  await page.getByRole('button',{name:'カードを印刷'}).click();
  const dialog=page.getByRole('dialog',{name:'納品・販売・廃棄カード'});
  await dialog.getByLabel('開始日').fill('2026-01-01');
  await dialog.getByLabel('終了日').fill('2026-03-31');
  await expect(dialog.getByRole('combobox')).toHaveCount(1);
  await expect(dialog.getByRole('combobox',{name:'PDFの用紙',exact:true}).locator('option')).toHaveCount(6);
  const sheet=dialog.locator('.sc-print-sheet');
  await expect(sheet.locator('.sc-print-store')).toHaveText(storeName);
  await expect(sheet.locator('.sc-print-period')).toHaveText('2026/01/01 ～ 2026/03/31');
  await expect(sheet.locator('h2')).toHaveText('おにぎり');
  await expect(sheet.locator('.sc-day-num').first()).toHaveText(/^1\/7/);
  await expect(sheet.locator('.sc-day-num')).toHaveCount(62);
  const separated=()=>sheet.locator('.sc-print-document-header').evaluate(header=>{
    const [name,period]=Array.from(header.children,el=>el.getBoundingClientRect());
    const row=header.parentElement.querySelector('.sc-print-row').getBoundingClientRect();
    return name.right<period.left&&header.getBoundingClientRect().bottom<row.top;
  });
  expect(await separated()).toBe(true);
  const create=dialog.getByRole('button',{name:'PDFを開く',exact:true});
  const open=dialog.getByRole('link',{name:'作成済みPDFを開く'});
  await page.context().route('**/fictional-pdf-handoff-214',route=>route.fulfill({
    contentType:'text/plain; charset=utf-8',body:'PDF handoff verified'
  }));
  await page.evaluate(()=>{
    const createObjectURL=URL.createObjectURL;
    URL.createObjectURL=function(blob){
      if(blob.type!=='application/pdf')return createObjectURL.call(this,blob);
      window.testPdfBlob=blob;
      return new URL('./fictional-pdf-handoff-214',location.href).href;
    };
    const toBlob=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(callback,...args){
      if(args[0]==='image/jpeg'&&!window.continuePdfEncoding){
        const canvas=this;
        window.continuePdfEncoding=()=>toBlob.call(canvas,callback,...args);
        return;
      }
      return toBlob.call(this,callback,...args);
    };
  });
  const [popup]=await Promise.all([page.waitForEvent('popup'),create.click()]);
  await expect(popup.locator('body')).toHaveText('PDFを準備しています…');
  expect(await popup.evaluate(()=>window.opener)).toBeNull();
  await expect(create).toBeDisabled();
  await page.evaluate(()=>window.continuePdfEncoding());
  await expect(popup.locator('body')).toHaveText('PDF handoff verified');
  await expect(open).toBeHidden();
  await expect(dialog.getByRole('status').filter({hasText:'3ページ'})).toBeVisible();
  expect(await page.evaluate(async()=>new TextDecoder().decode((await window.testPdfBlob.arrayBuffer()).slice(0,8)))).toBe('%PDF-1.4');
  await popup.close();
  await page.evaluate(()=>{window.continuePdfEncoding=null;window.testPdfBlob=null;});
  const [cancelled]=await Promise.all([page.waitForEvent('popup'),create.click()]);
  await expect(cancelled.locator('body')).toHaveText('PDFを準備しています…');
  await page.waitForFunction(()=>typeof window.continuePdfEncoding==='function');
  await Promise.all([cancelled.waitForEvent('close'),dialog.getByLabel('終了日').fill('2026-01-31')]);
  await page.evaluate(()=>window.continuePdfEncoding());
  expect(await page.evaluate(()=>window.testPdfBlob)).toBeNull();
  await expect(open).toBeHidden();
  await expect(sheet.locator('.sc-print-period')).toHaveText('2026/01/01 ～ 2026/01/31');
  expect(await separated()).toBe(true);
  await page.evaluate(()=>{window.open=()=>null;});
  await create.click();
  await expect(open).toBeVisible();
  await expect(dialog.getByRole('status').filter({hasText:'PDFを自動で開けませんでした。'})).toBeVisible();
  await dialog.getByRole('button',{name:'閉じる'}).click();
  await expect(page.locator('#scPrintSheet')).toHaveCount(0);
  expect(errors).toEqual([]);
});
