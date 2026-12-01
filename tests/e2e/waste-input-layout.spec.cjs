const {test,expect}=require('@playwright/test');
require('./helpers/verified-chart.cjs')(test);

test('廃棄入力の8分類は今日の入力のデザインを使い、式入力と合計表示を維持する',async({page,browserName})=>{
  await page.setViewportSize({width:1194,height:834});
  if(browserName==='webkit'){
    await page.route('**/Index.html*',async route=>{
      const response=await route.fetch();
      const body=(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'');
      await route.fulfill({response,body});
    });
  }
  await page.goto('/Index.html');
  const field=page.locator('[id="hf_米飯"]');
  const quick=page.locator('[id="qi_h_米飯"]');
  const dark=enabled=>page.evaluate(darkMode=>{
    document.documentElement.classList.toggle('dark',darkMode);
    document.body.classList.toggle('dark',darkMode);
  },enabled);
  const styles=locator=>locator.evaluate(node=>{
    const style=getComputedStyle(node);
    return ['borderRadius','borderTopWidth','borderTopColor','fontSize','fontWeight','color','backgroundColor',
      'paddingTop','paddingRight','textAlign','height'].map(name=>style[name]);
  });
  const labelStyles=locator=>locator.locator('..').locator('.qs-label').evaluate(label=>{
    const style=getComputedStyle(label);
    return [label.textContent,style.fontSize,style.fontWeight,style.color];
  });
  const settle=locator=>locator.evaluate(async node=>Promise.all(node.getAnimations().map(animation=>animation.finished)));

  await page.locator('#nav0').click();
  await expect(quick).toBeVisible();
  const lightQuick=await styles(quick);
  const quickLabel=await labelStyles(quick);
  await dark(true);
  await settle(quick);
  const darkQuick=await styles(quick);
  await quick.focus();
  await settle(quick);
  const focusQuick=await styles(quick);

  await page.locator('#nav4').click();
  await expect(field).toBeVisible();
  await expect.poll(()=>styles(field)).toEqual(darkQuick);
  await field.focus();
  await settle(field);
  await expect.poll(()=>styles(field)).toEqual(focusQuick);
  await field.blur();
  await dark(false);
  await settle(field);
  await expect.poll(()=>styles(field)).toEqual(lightQuick);
  expect(await labelStyles(field)).toEqual(quickLabel);
  await expect(page.locator('#haikiForm .hf-waste-grid input')).toHaveCount(8);
  await expect(page.locator('#haikiForm')).not.toContainText('廃棄内訳（円）');
  await expect(page.locator('#hfTotalVal')).toHaveText('0円');
  await expect(page.locator('#haikiBudgetEditBtn')).toBeVisible();

  await field.fill('1000+234');
  await field.blur();
  await expect(field).toHaveValue('1,234');
  await expect(page.locator('#hfTotalVal')).toHaveText('1,234円');
  await page.locator('#haikiSaveBtn').click();
  await page.reload();
  await page.locator('#nav4').click();
  await expect(field).toHaveValue('1,234');
  await expect(page.locator('#hfTotalVal')).toHaveText('1,234円');

  for(const width of [1194,740]){
    await page.setViewportSize({width,height:850});
    await expect.poll(()=>page.locator('#haikiForm .hf-waste-grid').evaluate(grid=>{
      const inputs=Array.from(grid.querySelectorAll('input'));
      if(!grid.isConnected||inputs.length!==8||!grid.checkVisibility({visibilityProperty:true}))return null;
      const fields=inputs.map(input=>input.getBoundingClientRect());
      const rect=grid.getBoundingClientRect();
      return {columns:[...new Set(fields.map(field=>Math.round(field.right)))].length,
        fit:fields.every(field=>field.width>25&&field.left>=rect.left&&field.right<=rect.right+1)};
    })).toEqual({columns:2,fit:true});
  }
});
