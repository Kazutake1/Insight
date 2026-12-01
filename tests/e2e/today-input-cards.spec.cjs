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
    await hourlyDialog.getByRole('button',{name:'閉じる'}).click();
    await event.click();
    const eventDialog=page.locator('.ie-dialog.ie-event-add');
    await expect(eventDialog).toBeVisible();
    await eventDialog.getByRole('button',{name:'閉じる'}).click();

    await memo.fill('架空の店舗メモ');
    await page.locator('#quickSaveBtn').click();
    await expect(page.locator('#quickSaveBtn')).toHaveText('✓ 保存しました');
    await page.reload({waitUntil:'domcontentloaded'});
    await expect(memo).toHaveValue('架空の店舗メモ');
    page.once('dialog',dialog=>dialog.accept());
    await page.locator('#quickClearBtn').click();
    await expect(memo).toHaveValue('');
    await page.reload({waitUntil:'domcontentloaded'});
    await expect(memo).toHaveValue('');
  });
}
