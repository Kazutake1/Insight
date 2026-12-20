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
    for(const size of [{width:1194,height:834},{width:834,height:1194}]){
      await page.setViewportSize(size);
      const box=await quickBar.evaluate(bar=>{
        const grid=document.getElementById('quickGrid');
        grid.scrollTop=grid.scrollHeight;
        const last=document.getElementById('insightEvents');
        const [state,clear,save]=Array.from(bar.children,element=>element.getBoundingClientRect());
        const bounds=bar.getBoundingClientRect(),card=last.getBoundingClientRect();
        const css=element=>getComputedStyle(element);
        return {
          aligned:Math.abs(bounds.left-card.left)<=1&&Math.abs(bounds.right-card.right)<=1,
          matched:css(bar).backgroundColor===css(last).backgroundColor&&
            css(bar).borderTopColor===css(last).borderTopColor,
          gap:bounds.top-card.bottom,
          height:bounds.height,saveWidth:save.width,saveHeight:save.height,clearHeight:clear.height,
          left:state.left-bounds.left,between:save.left-clear.right,right:bounds.right-save.right,
          separated:state.right<clear.left,visible:bounds.bottom<=innerHeight,
          centers:[state,clear,save].map(b=>b.top+b.height/2-bounds.top)
        };
      });
      expect(box.aligned&&box.matched&&box.separated&&box.visible).toBe(true);
      expect(box.gap).toBeGreaterThanOrEqual(10);
      expect(box.gap).toBeLessThanOrEqual(18);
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
